/* ShiftWise v1 — calendar & rotations. Data lives in localStorage. */
/* TEST-mode Stripe Payment Links (ShiftWise sandbox). Swap to live links after account activation. See NOTES.md. */
const PAYMENT_LINKS = {
  proMonthly: "https://buy.stripe.com/test_5kQdR9g68693gZR8il4ko00", // Pro $4/month (TEST)
  proYearly: "https://buy.stripe.com/test_4gMbJ1bPSeFzaBtaqt4ko01", // Pro $29/year (TEST)
  lifetime: "https://buy.stripe.com/test_5kQbJ14nq7d76ldcyB4ko02", // Lifetime $12 (TEST)
};
const STORAGE_KEY = "shiftwise-data-v1";
const PRO_KEY = "shiftwise-pro";
const THEME_KEY = "shiftwise-theme";
const ONBOARD_KEY = "shiftwise-onboarded";
const COLORS = ["#e8a54b", "#6b8cff", "#5ecf9a", "#e07070", "#c48b6a", "#c989e5"];
const PRESETS = {
  "4-4": { cycle: ["on", "on", "on", "on", "off", "off", "off", "off"] },
  "2-2-4": { cycle: ["day", "day", "night", "night", "off", "off", "off", "off"] },
  "dupont": {
    cycle: [
      "night", "night", "night", "night",
      "off", "off", "off",
      "day", "day", "day",
      "off",
      "night", "night", "night",
      "off", "off", "off",
      "day", "day", "day", "day",
      "off", "off", "off", "off", "off", "off", "off",
    ],
  },
  "pitman": { cycle: ["on", "on", "off", "off", "on", "on", "on", "off", "off", "on", "on", "off", "off", "off"] },
  "24-48": { cycle: ["on24", "off", "off"] },
  "8h-day": { cycle: ["day8", "day8", "day8", "day8", "day8", "off", "off"] },
  "8h-swing": { cycle: ["swing8", "swing8", "swing8", "swing8", "swing8", "off", "off"] },
  "8h-grave": { cycle: ["grave8", "grave8", "grave8", "grave8", "grave8", "off", "off"] },
  "8h-rotate": {
    cycle: [
      "day8", "day8", "day8", "day8", "day8", "off", "off",
      "swing8", "swing8", "swing8", "swing8", "swing8", "off", "off",
      "grave8", "grave8", "grave8", "grave8", "grave8", "off", "off",
    ],
  },
  "5-2": { cycle: ["on", "on", "on", "on", "on", "off", "off"] },
  "4-3": { cycle: ["on", "on", "on", "on", "off", "off", "off"] },
};

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

function uid() {
  return crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2);
}

function toISODate(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function parseISODate(s) {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function addDays(iso, n) {
  const d = parseISODate(iso);
  d.setDate(d.getDate() + n);
  return toISODate(d);
}

function timeToMin(hhmm) {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

function isOvernight(shift) {
  if (shift.overnight) return true;
  if (!shift.start || !shift.end) return false;
  return timeToMin(shift.end) <= timeToMin(shift.start);
}

function durationMinutes(shift) {
  let end = timeToMin(shift.end);
  const start = timeToMin(shift.start);
  if (isOvernight(shift) || end <= start) end += 24 * 60;
  return end - start;
}

function formatDuration(mins) {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m ? `${h}h ${m}m` : `${h}h`;
}

function formatTime(hhmm) {
  const [h, m] = hhmm.split(":").map(Number);
  const d = new Date(2000, 0, 1, h, m);
  return d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

function formatDayLong(iso) {
  return parseISODate(iso).toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

function formatRange(shift) {
  const range = `${formatTime(shift.start)}–${formatTime(shift.end)}`;
  return isOvernight(shift) ? `${range} (+1)` : range;
}

function overlapMinutes(a0, a1, b0, b1) {
  return Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));
}

function nightMinutes(shift, nightStart, nightEnd) {
  if (!shift.start || !shift.end || !nightStart || !nightEnd) return 0;
  const start = timeToMin(shift.start);
  let end = timeToMin(shift.end);
  if (isOvernight(shift) || end <= start) end += 24 * 60;
  const ns = timeToMin(nightStart);
  const ne = timeToMin(nightEnd);
  const dur = ne <= ns ? ne + 24 * 60 - ns : ne - ns;
  if (dur <= 0) return 0;
  let total = 0;
  for (let d = -1; d <= 1; d++) {
    const wStart = d * 24 * 60 + ns;
    total += overlapMinutes(start, end, wStart, wStart + dur);
  }
  return total;
}

function defaultAnchorSunday(fromIso) {
  const d = parseISODate(fromIso || toISODate(new Date()));
  d.setDate(d.getDate() - d.getDay());
  return toISODate(d);
}

function periodLengthDays(payPeriod) {
  return payPeriod === "biweekly" ? 14 : 7;
}

function startOfPeriod(anchorIso, dateIso, lengthDays) {
  const anchor = parseISODate(anchorIso);
  const date = parseISODate(dateIso);
  const diff = Math.round((date - anchor) / 86400000);
  return addDays(anchorIso, Math.floor(diff / lengthDays) * lengthDays);
}

function normalizePaySettings(raw) {
  const s = raw || {};
  const rate = Number(s.hourlyRate);
  const weekly = Number(s.overtimeAfterHours);
  const daily = Number(s.dailyOvertimeAfter);
  const mult = Number(s.overtimeMultiplier);
  const night = Number(s.nightDifferential);
  return {
    hourlyRate: Number.isFinite(rate) && rate >= 0 ? rate : 0,
    overtimeAfterHours: Number.isFinite(weekly) && weekly > 0 ? weekly : 40,
    dailyOvertimeAfter: Number.isFinite(daily) && daily > 0 ? daily : 0,
    overtimeMultiplier: Number.isFinite(mult) && mult > 0 ? mult : 1.5,
    nightDifferential: Number.isFinite(night) && night > 0 ? night : 0,
    nightStart: s.nightStart || "22:00",
    nightEnd: s.nightEnd || "06:00",
    payPeriod: s.payPeriod === "biweekly" ? "biweekly" : "weekly",
    payPeriodStart: s.payPeriodStart || defaultAnchorSunday(),
  };
}

function computeWeek(shifts, s) {
  const byDate = new Map();
  let nightMins = 0;
  let totalMins = 0;
  for (const sh of shifts) {
    const dur = durationMinutes(sh);
    if (!Number.isFinite(dur) || dur <= 0) continue;
    totalMins += dur;
    nightMins += nightMinutes(sh, s.nightStart, s.nightEnd);
    byDate.set(sh.date, (byDate.get(sh.date) || 0) + dur);
  }
  let dailyOt = 0;
  if (s.dailyOvertimeAfter > 0) {
    const thresh = s.dailyOvertimeAfter * 60;
    for (const mins of byDate.values()) dailyOt += Math.max(0, mins - thresh);
  }
  const weeklyOt = Math.max(0, totalMins - dailyOt - s.overtimeAfterHours * 60);
  return { regularMins: totalMins - dailyOt - weeklyOt, otMins: dailyOt + weeklyOt, nightMins, totalMins };
}

function computePayPeriod(shifts, settings, periodStartIso) {
  const s = normalizePaySettings(settings);
  const length = periodLengthDays(s.payPeriod);
  const periodEndExclusive = addDays(periodStartIso, length);
  const inPeriod = (shifts || []).filter((sh) => sh.date >= periodStartIso && sh.date < periodEndExclusive);
  let regularMins = 0, otMins = 0, nightMins = 0, totalMins = 0;
  const weekCount = length / 7;
  for (let w = 0; w < weekCount; w++) {
    const weekStart = addDays(periodStartIso, w * 7);
    const weekEnd = addDays(weekStart, 7);
    const week = computeWeek(
      inPeriod.filter((sh) => sh.date >= weekStart && sh.date < weekEnd),
      s
    );
    regularMins += week.regularMins;
    otMins += week.otMins;
    nightMins += week.nightMins;
    totalMins += week.totalMins;
  }
  const rate = s.hourlyRate;
  const gross = (regularMins / 60) * rate + (otMins / 60) * rate * s.overtimeMultiplier + (nightMins / 60) * s.nightDifferential;
  return {
    periodStart: periodStartIso,
    periodEnd: addDays(periodStartIso, length - 1),
    periodEndExclusive,
    regularMins,
    otMins,
    nightMins,
    totalMins,
    gross,
    shiftCount: inPeriod.length,
    rate,
    multiplier: s.overtimeMultiplier,
    nightDifferential: s.nightDifferential,
  };
}

function listPayPeriodStarts(shifts, settings, throughIso) {
  const s = normalizePaySettings(settings);
  const length = periodLengthDays(s.payPeriod);
  const dates = (shifts || []).map((sh) => sh.date).filter(Boolean).sort();
  const current = startOfPeriod(s.payPeriodStart, throughIso, length);
  if (!dates.length) return [current];
  let first = startOfPeriod(s.payPeriodStart, dates[0], length);
  const lastDate = dates[dates.length - 1] > throughIso ? dates[dates.length - 1] : throughIso;
  const last = startOfPeriod(s.payPeriodStart, lastDate, length);
  if (first > current) first = current;
  const out = [];
  let cur = first;
  for (let i = 0; i < 260; i++) {
    out.push(cur);
    if (cur >= last && cur >= current) break;
    cur = addDays(cur, length);
  }
  return out;
}

function formatMoney(n) {
  if (!Number.isFinite(n)) return "—";
  return n.toLocaleString(undefined, { style: "currency", currency: "USD" });
}

function formatPeriodRange(startIso, endIso) {
  const a = parseISODate(startIso);
  const b = parseISODate(endIso);
  const opts = { month: "short", day: "numeric" };
  const left = a.toLocaleDateString(undefined, a.getFullYear() === b.getFullYear() ? opts : { ...opts, year: "numeric" });
  const right = b.toLocaleDateString(undefined, { ...opts, year: "numeric" });
  return `${left} – ${right}`;
}

function isPro() {
  try {
    return localStorage.getItem(PRO_KEY) === "1";
  } catch {
    return false;
  }
}

function markPro() {
  try {
    localStorage.setItem(PRO_KEY, "1");
  } catch {}
}

function applyTheme(theme) {
  const value = theme === "light" || theme === "dark" ? theme : "system";
  try {
    if (value === "system") localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, value);
  } catch {}
  if (value === "system") document.documentElement.removeAttribute("data-theme");
  else document.documentElement.setAttribute("data-theme", value);
  const dark = value === "dark" || (value === "system" && window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", dark || (value === "system" && window.matchMedia && !window.matchMedia("(prefers-color-scheme: light)").matches) ? "#12100e" : "#f6f1e8");
  const sel = $("#theme-select");
  if (sel && sel.value !== value) sel.value = value;
}

function currentTheme() {
  try {
    const t = localStorage.getItem(THEME_KEY);
    return t === "light" || t === "dark" ? t : "system";
  } catch {
    return "system";
  }
}

const VERIFY_URL = "https://shiftwise-api.vercel.app/api/verify";
const SESSION_ID_RE = /^cs_(test|live)_[A-Za-z0-9]+$/;

function clearUpgradeParams() {
  const params = new URLSearchParams(location.search);
  if (!params.has("upgraded") && !params.has("session_id")) return;
  params.delete("upgraded");
  params.delete("session_id");
  const q = params.toString();
  history.replaceState(null, "", location.pathname + (q ? "?" + q : "") + location.hash);
}

async function maybeUnlockProFromUrl() {
  const params = new URLSearchParams(location.search);
  const sessionId = params.get("session_id");
  if (!sessionId) {
    if (params.get("upgraded") === "1") {
      toast("We couldn't confirm that payment, so Pro wasn't unlocked. If you paid, use the return link from checkout or your receipt.");
      clearUpgradeParams();
    }
    return;
  }
  if (!SESSION_ID_RE.test(sessionId)) {
    toast("We couldn't confirm that payment, so Pro wasn't unlocked.");
    clearUpgradeParams();
    return;
  }
  try {
    const res = await fetch(VERIFY_URL + "?session_id=" + encodeURIComponent(sessionId));
    const body = await res.json().catch(() => ({}));
    if (body && body.paid) {
      markPro();
      toast("Thanks. Pro is unlocked (Pay, Energy, and Swap).");
    } else {
      toast("We couldn't confirm that payment, so Pro wasn't unlocked. Try again or use the link from your receipt.");
    }
  } catch {
    toast("We couldn't confirm that payment, so Pro wasn't unlocked. Check your connection and try again.");
  }
  clearUpgradeParams();
  render();
}

const ONBOARD_TEMPLATES = {
  8: [
    { preset: "8h-day", label: "Day, 7:00 AM–3:00 PM, 5 on / 2 off" },
    { preset: "8h-swing", label: "Swing, 3:00 PM–11:00 PM, 5 on / 2 off" },
    { preset: "8h-grave", label: "Grave, 11:00 PM–7:00 AM, 5 on / 2 off" },
    { preset: "8h-rotate", label: "Rotating: Day → Swing → Grave each week" },
  ],
  12: [
    { preset: "4-4", label: "4 on / 4 off, days 7:00 AM–7:00 PM" },
    { preset: "4-4-night", label: "4 on / 4 off, nights 7:00 PM–7:00 AM" },
    { preset: "2-2-4", label: "2 days / 2 nights / 4 off" },
    { preset: "dupont", label: "DuPont (4-week day/night cycle)" },
    { preset: "pitman", label: "Pitman 2-2-3" },
  ],
};

let onboard = { step: 1, length: 0, preset: "" };

function markOnboarded() {
  try { localStorage.setItem(ONBOARD_KEY, "1"); } catch {}
}

function shouldShowOnboard() {
  try {
    if (localStorage.getItem(ONBOARD_KEY) === "1") return false;
  } catch {}
  if (data.shifts && data.shifts.length) {
    markOnboarded();
    return false;
  }
  return true;
}

function showOnboardStep(step) {
  onboard.step = step;
  const title = $("#onboard-title");
  const progress = $("#onboard-progress");
  $("#onboard-step-1").hidden = step !== 1;
  $("#onboard-step-2").hidden = step !== 2;
  $("#onboard-step-3").hidden = step !== 3;
  if (progress) progress.textContent = `Step ${step} of 3`;
  if (step === 1 && title) title.textContent = "How long are your shifts?";
  if (step === 2) {
    if (title) title.textContent = "Pick a starting pattern";
    const wrap = $("#onboard-templates");
    wrap.replaceChildren();
    for (const item of ONBOARD_TEMPLATES[onboard.length] || []) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "primary wide";
      btn.dataset.onboardPreset = item.preset;
      btn.textContent = item.label;
      wrap.append(btn);
    }
    const back = document.createElement("button");
    back.type = "button";
    back.className = "ghost wide";
    back.dataset.onboardBack = "1";
    back.textContent = "Back";
    wrap.append(back);
  }
  if (step === 3 && title) title.textContent = "What's your hourly rate? (optional)";
}

function closeOnboard(flagDone) {
  if (flagDone) markOnboarded();
  const el = $("#onboard");
  if (el) el.hidden = true;
}

function onboardOpts(preset) {
  const weeks = 8;
  const startDate = todayIso;
  const base = {
    preset,
    startDate,
    weeks,
    onType: "day",
    onStart: "07:00",
    onEnd: "19:00",
    onLabel: "Day",
    dayStart: "07:00",
    dayEnd: "19:00",
    nightStart: "19:00",
    nightEnd: "07:00",
  };
  if (preset === "4-4-night") {
    return { ...base, preset: "4-4", onType: "night", onStart: "19:00", onEnd: "07:00", onLabel: "Night" };
  }
  if (preset === "8h-day") return { ...base, onStart: "07:00", onEnd: "15:00", onLabel: "Day" };
  if (preset === "8h-swing") return { ...base, onStart: "15:00", onEnd: "23:00", onLabel: "Swing" };
  if (preset === "8h-grave") return { ...base, onStart: "23:00", onEnd: "07:00", onLabel: "Grave" };
  return base;
}

function finishOnboard() {
  const opts = onboardOpts(onboard.preset);
  const created = buildRotationShifts(opts);
  if (created.length) data.shifts.push(...created);
  const rate = Number($("#onboard-rate").value);
  if (Number.isFinite(rate) && rate > 0) {
    data.settings = data.settings || {};
    data.settings.hourlyRate = rate;
  }
  save(data);
  closeOnboard(true);
  const d = parseISODate(opts.startDate);
  viewYear = d.getFullYear();
  viewMonth = d.getMonth();
  render();
  toast(created.length ? `Added ${created.length} shifts` : "You're all set");
}

function startOnboard() {
  const el = $("#onboard");
  if (!el) return;
  onboard = { step: 1, length: 0, preset: "" };
  showOnboardStep(1);
  el.hidden = false;
}

function onOnboardClick(e) {
  const len = e.target.closest("[data-onboard-len]");
  if (len) {
    onboard.length = Number(len.dataset.onboardLen);
    showOnboardStep(2);
    return;
  }
  if (e.target.closest("[data-onboard-back]")) {
    showOnboardStep(1);
    return;
  }
  const presetBtn = e.target.closest("[data-onboard-preset]");
  if (presetBtn) {
    onboard.preset = presetBtn.dataset.onboardPreset;
    showOnboardStep(3);
  }
}


const PREP_MINUTES = 45;
const CAFFEINE_LEAD_HOURS = 6;

function pad2(n) {
  return String(n).padStart(2, "0");
}

function timeFromDate(d) {
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

function dateTimeFrom(iso, hhmm, dayOffset = 0) {
  const d = parseISODate(iso);
  if (dayOffset) d.setDate(d.getDate() + dayOffset);
  const [h, m] = hhmm.split(":").map(Number);
  d.setHours(h, m, 0, 0);
  return d;
}

function addMinutesDate(d, mins) {
  return new Date(d.getTime() + mins * 60000);
}

function shiftDateTime(shift, which) {
  if (which === "end") {
    const overnight = isOvernight(shift) || timeToMin(shift.end) <= timeToMin(shift.start);
    return dateTimeFrom(shift.date, shift.end, overnight ? 1 : 0);
  }
  return dateTimeFrom(shift.date, shift.start, 0);
}

function shiftKind(shift) {
  if (isOvernight(shift) || timeToMin(shift.start) >= 18 * 60 || timeToMin(shift.start) < 6 * 60) return "night";
  if (timeToMin(shift.start) >= 12 * 60) return "swing";
  return "day";
}

function normalizeEnergySettings(raw) {
  const s = raw || {};
  const sleep = Number(s.sleepTargetHours);
  const commute = Number(s.commuteMinutes);
  return {
    sleepTargetHours: Number.isFinite(sleep) && sleep > 0 ? sleep : 7.5,
    commuteMinutes: Number.isFinite(commute) && commute >= 0 ? commute : 0,
  };
}

function findPreviousShift(shifts, shift) {
  const start = shiftDateTime(shift, "start").getTime();
  let best = null;
  let bestT = -Infinity;
  for (const s of shifts || []) {
    if (s === shift || (shift.id && s.id && s.id === shift.id)) continue;
    if (!s.date || !s.start || !s.end) continue;
    const t = shiftDateTime(s, "end").getTime();
    if (t <= start && t > bestT) {
      best = s;
      bestT = t;
    }
  }
  return best;
}

function buildEnergyPlan(shift, prev, settings) {
  const s = normalizeEnergySettings(settings);
  const sleepMin = Math.round(s.sleepTargetHours * 60);
  const commute = s.commuteMinutes;
  const kind = shiftKind(shift);
  const start = shiftDateTime(shift, "start");
  const end = shiftDateTime(shift, "end");
  const depart = addMinutesDate(start, -commute);
  const wake = addMinutesDate(start, -(commute + PREP_MINUTES));
  const prevKind = prev ? shiftKind(prev) : null;
  let transition = null;
  if (prevKind && kind === "night" && prevKind !== "night") transition = "day-to-night";
  else if (prevKind && kind !== "night" && prevKind === "night") transition = "night-to-day";

  let sleepEnd = wake;
  let sleepStart = addMinutesDate(sleepEnd, -sleepMin);
  let nap = null;
  let caffeineCutoff;
  let light;
  let advice;

  if (kind === "night") {
    const home = addMinutesDate(end, commute);
    caffeineCutoff = addMinutesDate(addMinutesDate(home, 30), -CAFFEINE_LEAD_HOURS * 60);
    if (transition === "day-to-night") {
      sleepEnd = addMinutesDate(depart, -4 * 60);
      sleepStart = addMinutesDate(sleepEnd, -sleepMin);
      nap = {
        start: addMinutesDate(depart, -180),
        end: addMinutesDate(depart, -90),
        note: "90-minute nap before this first night.",
      };
      advice = "You're switching from days to nights. Sleep later into the day, then take a 90-minute nap so you aren't awake for 24 hours.";
      light = "Get some afternoon light after you wake, then bright light at the start of the night shift. Wear sunglasses on the morning commute home.";
    } else {
      if (prev && prevKind === "night") {
        const earliest = addMinutesDate(addMinutesDate(shiftDateTime(prev, "end"), commute), 30);
        if (earliest > sleepStart && earliest < sleepEnd) sleepStart = earliest;
      }
      nap = {
        start: addMinutesDate(depart, -120),
        end: addMinutesDate(depart, -90),
        note: "Optional 20–30 minute nap if you woke early.",
      };
      advice = "Keep the bedroom dark and cool for daytime sleep. Use the short nap only if the main sleep was short.";
      light = "Use bright light at the start of the night shift. Wear sunglasses on the way home and block light in the bedroom.";
    }
  } else {
    caffeineCutoff = addMinutesDate(sleepStart, -CAFFEINE_LEAD_HOURS * 60);
    if (transition === "night-to-day") {
      const napStart = dateTimeFrom(shift.date, "14:00");
      if (end <= napStart) {
        nap = { start: napStart, end: addMinutesDate(napStart, 20), note: "Optional 20-minute nap only." };
      }
      advice = "You're switching from nights to days. After the last night shift, keep the morning sleep shorter (about 4 hours) so you can go to bed on time tonight. Get bright morning light.";
      light = "Get bright light as soon as you can in the morning. Avoid a long afternoon nap.";
    } else {
      advice = kind === "swing"
        ? "A swing shift can delay bedtime. Protect your sleep window and keep the same wake time when you can."
        : "Aim for a consistent bedtime so the next shift feels easier.";
      light = "Get bright light after you wake. Dim lights and screens in the hour before bed.";
    }
  }

  return { kind, transition, sleepStart, sleepEnd, nap, caffeineCutoff, light, advice, wake, depart };
}

function b64UrlEncode(str) {
  const b64 = typeof Buffer !== "undefined"
    ? Buffer.from(str, "utf8").toString("base64")
    : btoa(unescape(encodeURIComponent(str)));
  return b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function b64UrlDecode(str) {
  let b64 = String(str).replace(/-/g, "+").replace(/_/g, "/");
  while (b64.length % 4) b64 += "=";
  if (typeof Buffer !== "undefined") return Buffer.from(b64, "base64").toString("utf8");
  return decodeURIComponent(escape(atob(b64)));
}

function encodeSwapPayload(shift) {
  const payload = {
    v: 1,
    date: shift.date,
    start: shift.start,
    end: shift.end,
    overnight: !!(shift.overnight || isOvernight(shift)),
    label: (shift.label || "Shift").toString().slice(0, 40),
  };
  if (shift.color) payload.color = shift.color;
  return b64UrlEncode(JSON.stringify(payload));
}

function decodeSwapPayload(token) {
  try {
    const obj = JSON.parse(b64UrlDecode(token));
    if (!obj || obj.v !== 1) return null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(obj.date || "")) return null;
    if (!/^\d{2}:\d{2}$/.test(obj.start || "") || !/^\d{2}:\d{2}$/.test(obj.end || "")) return null;
    const color = typeof obj.color === "string" && /^#[0-9a-fA-F]{6}$/.test(obj.color) ? obj.color : "";
    return {
      date: obj.date,
      start: obj.start,
      end: obj.end,
      overnight: !!obj.overnight || timeToMin(obj.end) <= timeToMin(obj.start),
      label: (obj.label || "Shift").toString().slice(0, 40),
      color,
    };
  } catch {
    return null;
  }
}

function swapShareUrl(shift, base) {
  const root = base || (typeof location !== "undefined" ? location.origin + location.pathname : "https://ascillinois.github.io/shiftwise/");
  const url = new URL(root, "https://ascillinois.github.io/shiftwise/");
  url.searchParams.set("swap", encodeSwapPayload(shift));
  url.hash = "swap";
  return url.toString();
}

function swapShareText(shift, base) {
  const when = `${formatDayLong(shift.date)} · ${formatRange(shift)}`;
  return `Shift swap request\n${shift.label || "Shift"} — ${when}\n\nOpen this link in ShiftWise to add it to your calendar:\n${swapShareUrl(shift, base)}`;
}

function formatClockRange(a, b) {
  const sameDay = toISODate(a) === toISODate(b);
  const leftOpts = sameDay
    ? { weekday: "short", hour: "numeric", minute: "2-digit" }
    : { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" };
  const rightOpts = sameDay
    ? { hour: "numeric", minute: "2-digit" }
    : { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" };
  return `${a.toLocaleString(undefined, leftOpts)} – ${b.toLocaleString(undefined, rightOpts)}`;
}



function defaultData() {
  return { version: 1, settings: {}, shifts: [], swapLog: [], paychecks: {}, reminderSent: [] };
}

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultData();
    const data = JSON.parse(raw);
    if (!data || !Array.isArray(data.shifts)) return defaultData();
    return {
      version: 1,
      settings: data.settings || {},
      shifts: data.shifts,
      swapLog: Array.isArray(data.swapLog) ? data.swapLog : [],
      paychecks: data.paychecks && typeof data.paychecks === "object" && !Array.isArray(data.paychecks) ? data.paychecks : {},
      reminderSent: Array.isArray(data.reminderSent) ? data.reminderSent : [],
    };
  } catch {
    return defaultData();
  }
}

function save(data) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}

function indexShifts(shifts) {
  const map = new Map();
  const add = (date, entry) => {
    if (!map.has(date)) map.set(date, []);
    map.get(date).push(entry);
  };
  for (const s of shifts) {
    add(s.date, { shift: s, continuation: false });
    if (isOvernight(s)) add(addDays(s.date, 1), { shift: s, continuation: true });
  }
  for (const list of map.values()) {
    list.sort((a, b) => timeToMin(a.shift.start) - timeToMin(b.shift.start) || Number(a.continuation) - Number(b.continuation));
  }
  return map;
}

/* ---------- state & render ---------- */
const isBrowser = typeof document !== "undefined";
let data = isBrowser ? load() : defaultData();
let viewYear, viewMonth; // month is 0-based
const todayIso = toISODate(new Date());
{
  const t = new Date();
  viewYear = t.getFullYear();
  viewMonth = t.getMonth();
}

function render() {
  renderCalendar();
  renderUpcoming();
  if (isBrowser) {
    renderPay();
    renderEnergy();
    renderSwap();
  }
}

function monthCells(year, month) {
  const first = new Date(year, month, 1);
  const start = new Date(year, month, 1 - first.getDay());
  const cells = [];
  for (let i = 0; i < 42; i++) {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    cells.push(d);
  }
  const lastIsNext = cells[35].getMonth() !== month;
  return lastIsNext ? cells.slice(0, 35) : cells;
}

function renderCalendar() {
  const label = new Date(viewYear, viewMonth, 1).toLocaleDateString(undefined, {
    month: "long",
    year: "numeric",
  });
  $("#month-label").textContent = label;

  const byDate = indexShifts(data.shifts);
  const cal = $("#calendar");
  cal.replaceChildren();

  for (const d of monthCells(viewYear, viewMonth)) {
    const iso = toISODate(d);
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "day";
    btn.dataset.date = iso;
    if (d.getMonth() !== viewMonth) btn.classList.add("is-outside");
    if (iso === todayIso) btn.classList.add("is-today");
    btn.setAttribute("role", "gridcell");
    const entries = byDate.get(iso) || [];
    const names = entries.map((e) => e.shift.label || "Shift").join(", ");
    btn.setAttribute("aria-label", names ? `${d.getDate()} ${label}, ${names}` : `${d.getDate()} ${label}`);

    const num = document.createElement("span");
    num.className = "num";
    num.textContent = String(d.getDate());
    const pills = document.createElement("div");
    pills.className = "pills";
    for (const entry of entries.slice(0, 2)) {
      const p = document.createElement("span");
      p.className = "pill" + (entry.continuation ? " is-cont" : "");
      p.style.background = entry.shift.color || COLORS[0];
      p.textContent = entry.continuation ? "ends" : (entry.shift.label || "Shift");
      pills.appendChild(p);
    }
    if (entries.length > 2) {
      const more = document.createElement("span");
      more.className = "pill";
      more.style.background = "#9a8f80";
      more.textContent = `+${entries.length - 2}`;
      pills.appendChild(more);
    }
    btn.append(num, pills);
    btn.addEventListener("click", () => openDaySheet(iso));
    cal.appendChild(btn);
  }
}

function upcomingShifts() {
  return data.shifts
    .filter((s) => s.date >= todayIso || (isOvernight(s) && addDays(s.date, 1) >= todayIso))
    .sort((a, b) => a.date.localeCompare(b.date) || timeToMin(a.start) - timeToMin(b.start));
}

function shiftRow(shift, opts = {}) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "shift-row";
  const swatch = document.createElement("span");
  swatch.className = "swatch";
  swatch.style.background = shift.color || COLORS[0];
  const meta = document.createElement("div");
  meta.className = "meta";
  const title = document.createElement("div");
  title.className = "title";
  title.textContent = shift.label || "Shift";
  const sub = document.createElement("div");
  sub.className = "sub";
  const dayPart = opts.hideDate ? "" : `${formatDayLong(shift.date)} · `;
  sub.textContent = `${dayPart}${formatRange(shift)} · ${formatDuration(durationMinutes(shift))}`;
  meta.append(title, sub);
  btn.append(swatch, meta);
  btn.addEventListener("click", () => openShiftDialog(shift));
  return btn;
}

function renderUpcoming() {
  const list = $("#upcoming-list");
  list.replaceChildren();
  const items = upcomingShifts().slice(0, 20);
  if (!items.length) {
    const empty = document.createElement("li");
    empty.className = "empty";
    empty.textContent = "No upcoming shifts. Add one or generate a rotation.";
    list.appendChild(empty);
    return;
  }
  for (const s of items) {
    const li = document.createElement("li");
    li.appendChild(shiftRow(s));
    list.appendChild(li);
  }
}

/* ---------- day sheet ---------- */
function openDaySheet(iso) {
  const sheet = $("#day-sheet");
  $("#day-sheet-title").textContent = parseISODate(iso).toLocaleDateString(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
  });
  const list = $("#day-sheet-list");
  list.replaceChildren();
  const entries = (indexShifts(data.shifts).get(iso) || []).filter((e) => !e.continuation);
  if (!entries.length) {
    const empty = document.createElement("li");
    empty.className = "empty";
    empty.textContent = "No shifts on this day.";
    list.appendChild(empty);
  } else {
    for (const e of entries) {
      const li = document.createElement("li");
      li.appendChild(shiftRow(e.shift, { hideDate: true }));
      list.appendChild(li);
    }
  }
  $("#btn-add-on-day").onclick = () => {
    sheet.close();
    openShiftDialog({ date: iso });
  };
  sheet.showModal();
}

/* ---------- shift form ---------- */
function paintColors(selected) {
  const box = $("#color-picks");
  box.replaceChildren();
  for (const c of COLORS) {
    const b = document.createElement("button");
    b.type = "button";
    b.style.background = c;
    b.dataset.color = c;
    b.setAttribute("aria-label", `Color ${c}`);
    if (c === selected) b.classList.add("is-on");
    b.addEventListener("click", () => {
      $("[name=color]", $("#shift-form")).value = c;
      paintColors(c);
    });
    box.appendChild(b);
  }
}

function syncOvernightAndDuration() {
  const form = $("#shift-form");
  const start = form.start.value;
  const end = form.end.value;
  if (!start || !end) return;
  const auto = timeToMin(end) <= timeToMin(start);
  if (auto) form.overnight.checked = true;
  form.overnight.disabled = auto;
  const mins = durationMinutes({
    start,
    end,
    overnight: form.overnight.checked,
  });
  $("#shift-duration").textContent = `Length: ${formatDuration(mins)}`;
}

function openShiftDialog(shift = {}) {
  const dlg = $("#shift-dialog");
  const form = $("#shift-form");
  const editing = !!shift.id;
  $("#shift-dialog-title").textContent = editing ? "Edit shift" : "Add shift";
  form.id.value = shift.id || "";
  form.date.value = shift.date || todayIso;
  form.start.value = shift.start || "07:00";
  form.end.value = shift.end || "19:00";
  form.overnight.checked = isOvernight(shift) && !!(shift.start || shift.overnight);
  if (!shift.start) form.overnight.checked = false;
  form.label.value = shift.label || "";
  form.color.value = shift.color || COLORS[0];
  paintColors(form.color.value);
  const del = $("#btn-delete");
  del.hidden = !editing;
  syncOvernightAndDuration();
  $$("#label-chips button").forEach((b) => {
    b.classList.toggle("is-on", b.dataset.label === form.label.value);
  });
  dlg.showModal();
  form.date.focus();
}

function closeShiftDialog() {
  $("#shift-dialog").close();
}

function saveShiftFromForm(e) {
  e.preventDefault();
  const form = $("#shift-form");
  const id = form.id.value || uid();
  const idx = data.shifts.findIndex((s) => s.id === id);
  const prev = idx >= 0 ? data.shifts[idx] : null;
  const shift = {
    id,
    date: form.date.value,
    start: form.start.value,
    end: form.end.value,
    overnight: form.overnight.checked || timeToMin(form.end.value) <= timeToMin(form.start.value),
    label: (form.label.value || "Shift").trim(),
    color: form.color.value || COLORS[0],
    source: prev && prev.source,
    offered: !!(prev && prev.offered),
  };
  if (idx >= 0) data.shifts[idx] = shift;
  else data.shifts.push(shift);
  save(data);
  closeShiftDialog();
  const dayDlg = $("#day-sheet");
  if (dayDlg.open) dayDlg.close();
  render();
  toast(idx >= 0 ? "Shift updated" : "Shift added");
}

function deleteCurrentShift() {
  const id = $("#shift-form").id.value;
  if (!id) return;
  if (!confirm("Delete this shift?")) return;
  data.shifts = data.shifts.filter((s) => s.id !== id);
  save(data);
  closeShiftDialog();
  const dayDlg = $("#day-sheet");
  if (dayDlg.open) dayDlg.close();
  render();
  toast("Shift deleted");
}


function addHoursToTime(hhmm, hours) {
  const mins = ((timeToMin(hhmm) + Math.round(hours * 60)) % (24 * 60) + 24 * 60) % (24 * 60);
  return `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`;
}

function specFor8h(step) {
  if (step === "day8") return { label: "Day", color: COLORS[0], start: "07:00", end: "15:00" };
  if (step === "swing8") return { label: "Swing", color: COLORS[2], start: "15:00", end: "23:00" };
  if (step === "grave8") return { label: "Grave", color: COLORS[1], start: "23:00", end: "07:00" };
  return null;
}

function labelFor8hTimes(start, end) {
  if (start === "07:00" && end === "15:00") return "Day";
  if (start === "15:00" && end === "23:00") return "Swing";
  if (start === "23:00" && end === "07:00") return "Grave";
  return "Shift";
}

function colorFor8hLabel(label) {
  if (label === "Swing") return COLORS[2];
  if (label === "Grave" || label === "Night") return COLORS[1];
  return COLORS[0];
}

function buildCustom8hShifts(opts) {
  const selected = (opts.weekdays && opts.weekdays.length ? opts.weekdays : []).map(Number);
  const weekdaySet = new Set(selected);
  const rotateEvery = Math.max(0, Number(opts.rotateEvery) || 0);
  const baseStart = opts.onStart || "07:00";
  const baseEnd = opts.onEnd || addHoursToTime(baseStart, 8);
  const start = parseISODate(opts.startDate);
  const end = new Date(start);
  end.setDate(end.getDate() + opts.weeks * 7);
  const created = [];
  for (let d = new Date(start); d < end; d.setDate(d.getDate() + 1)) {
    if (!weekdaySet.has(d.getDay())) continue;
    const weekIndex = Math.floor(Math.round((d - start) / 86400000) / 7);
    const rot = rotateEvery > 0 ? Math.floor(weekIndex / rotateEvery) % 3 : 0;
    const startT = addHoursToTime(baseStart, rot * 8);
    const endT = addHoursToTime(baseEnd, rot * 8);
    const label = rot ? labelFor8hTimes(startT, endT) : (opts.onLabel || labelFor8hTimes(startT, endT));
    created.push({
      id: uid(),
      date: toISODate(d),
      start: startT,
      end: endT,
      overnight: timeToMin(endT) <= timeToMin(startT),
      label,
      color: colorFor8hLabel(label),
      source: "rotation",
    });
  }
  return created;
}

/* ---------- rotations ---------- */
function rotationCycle(preset, onDays, offDays) {
  if (preset === "custom") {
    return Array(Math.max(1, onDays)).fill("on").concat(Array(Math.max(1, offDays)).fill("off"));
  }
  return (PRESETS[preset] || PRESETS["4-4"]).cycle;
}

function buildRotationShifts(opts) {
  if (opts.preset === "8h-custom") return buildCustom8hShifts(opts);
  const cycle = rotationCycle(opts.preset, opts.onDays, opts.offDays);
  const start = parseISODate(opts.startDate);
  const end = new Date(start);
  end.setDate(end.getDate() + opts.weeks * 7);
  const created = [];
  let dayIndex = 0;
  for (let d = new Date(start); d < end; d.setDate(d.getDate() + 1), dayIndex++) {
    const iso = toISODate(d);
    const step = cycle[dayIndex % cycle.length];
    if (step === "off") continue;
    const dual = opts.preset === "2-2-4" || opts.preset === "dupont";
    let label, color, startT, endT, overnight;
    if (step === "on24") {
      label = opts.onLabel || "24h";
      color = COLORS[5];
      startT = opts.onStart;
      endT = opts.onStart;
      overnight = true;
    } else if (specFor8h(step)) {
      const spec = specFor8h(step);
      label = spec.label;
      color = spec.color;
      startT = spec.start;
      endT = spec.end;
      overnight = timeToMin(endT) <= timeToMin(startT);
    } else if (step === "day" || (step === "on" && opts.onType === "day")) {
      label = dual || step === "day" ? "Day" : opts.onLabel || "Day";
      color = COLORS[0];
      startT = dual ? opts.dayStart : opts.onStart;
      endT = dual ? opts.dayEnd : opts.onEnd;
      overnight = timeToMin(endT) <= timeToMin(startT);
    } else if (step === "night" || (step === "on" && opts.onType === "night")) {
      label = dual || step === "night" ? "Night" : opts.onLabel || "Night";
      color = COLORS[1];
      startT = dual ? opts.nightStart : opts.onStart;
      endT = dual ? opts.nightEnd : opts.onEnd;
      overnight = timeToMin(endT) <= timeToMin(startT);
    } else {
      continue;
    }
    created.push({
      id: uid(),
      date: iso,
      start: startT,
      end: endT,
      overnight,
      label,
      color,
      source: "rotation",
    });
  }
  return created;
}

function updateRotationSummary() {
  const form = $("#rotation-form");
  if (!form.startDate.value || !form.weeks.value) {
    $("#rotation-summary").textContent = "";
    return;
  }
  const created = buildRotationShifts(readRotationForm());
  const weeks = Number(form.weeks.value);
  $("#rotation-summary").textContent = `This will add ${created.length} shift${created.length === 1 ? "" : "s"} over ${weeks} week${weeks === 1 ? "" : "s"}.`;
}

function readRotationForm() {
  const form = $("#rotation-form");
  return {
    preset: form.preset.value,
    onDays: Number(form.onDays.value) || 4,
    offDays: Number(form.offDays.value) || 4,
    startDate: form.startDate.value,
    weeks: Math.min(52, Math.max(1, Number(form.weeks.value) || 8)),
    onType: form.onType.value,
    onStart: form.onStart.value,
    onEnd: form.onEnd.value,
    onLabel: (form.onLabel.value || (form.onType.value === "night" ? "Night" : "Day")).trim(),
    dayStart: form.dayStart.value,
    dayEnd: form.dayEnd.value,
    nightStart: form.nightStart.value,
    nightEnd: form.nightEnd.value,
    overwrite: form.overwrite.checked,
    weekdays: $$("#weekday-picks input[name='weekday']:checked").map((el) => Number(el.value)),
    rotateEvery: Math.max(0, Number(form.rotateEvery && form.rotateEvery.value) || 0),
  };
}

function syncRotationFields() {
  const preset = $("#rotation-preset").value;
  const dual = preset === "2-2-4" || preset === "dupont";
  const fixed8 = preset === "8h-day" || preset === "8h-swing" || preset === "8h-grave" || preset === "8h-rotate";
  const custom8 = preset === "8h-custom";
  $("#custom-counts").hidden = preset !== "custom";
  $("#dual-shift-fields").hidden = !dual;
  $("#custom-8h-fields").hidden = !custom8;
  $("#single-shift-fields").hidden = dual || fixed8;
  const typeWrap = $("#on-type") && $("#on-type").closest("label");
  if (typeWrap) typeWrap.hidden = custom8;
  const hint = $("#rotation-preset-hint");
  if (hint) {
    if (preset === "24-48") hint.textContent = "Each on-day is a 24-hour shift, ending the next day at the same start time.";
    else if (preset === "8h-day") hint.textContent = "Fixed 8-hour Day, 7:00 AM–3:00 PM, 5 on / 2 off from the start date.";
    else if (preset === "8h-swing") hint.textContent = "Fixed 8-hour Swing, 3:00 PM–11:00 PM, 5 on / 2 off from the start date.";
    else if (preset === "8h-grave") hint.textContent = "Fixed 8-hour Grave, 11:00 PM–7:00 AM, 5 on / 2 off from the start date.";
    else if (preset === "8h-rotate") hint.textContent = "8-hour rotation: 5 on / 2 off, changing every week from Day (7a–3p) to Swing (3p–11p) to Grave (11p–7a).";
    else if (custom8) hint.textContent = "Pick the weekdays you work. End time fills in 8 hours after start and stays editable.";
    else hint.textContent = "";
  }
  if (preset === "24-48") {
    const form = $("#rotation-form");
    form.onEnd.value = form.onStart.value || "07:00";
  }
  $$("#rotation-templates [data-template]").forEach((b) => {
    b.classList.toggle("is-on", b.dataset.template === preset);
  });
  updateRotationSummary();
}

function applyOnTypeDefaults() {
  const form = $("#rotation-form");
  if (form.onType.value === "night") {
    form.onStart.value = "19:00";
    form.onEnd.value = "07:00";
    if (!form.onLabel.value || form.onLabel.value === "Day") form.onLabel.value = "Night";
  } else {
    form.onStart.value = "07:00";
    form.onEnd.value = "19:00";
    if (!form.onLabel.value || form.onLabel.value === "Night") form.onLabel.value = "Day";
  }
  updateRotationSummary();
}

function openRotationDialog() {
  const form = $("#rotation-form");
  form.startDate.value = todayIso;
  form.weeks.value = 8;
  form.overwrite.checked = false;
  syncRotationFields();
  $("#rotation-dialog").showModal();
}

function generateRotation(e) {
  e.preventDefault();
  const opts = readRotationForm();
  const created = buildRotationShifts(opts);
  if (!created.length) {
    toast("That pattern produced no shifts");
    return;
  }
  const start = opts.startDate;
  const end = addDays(start, opts.weeks * 7);
  if (opts.overwrite) {
    data.shifts = data.shifts.filter((s) => s.date < start || s.date >= end);
  } else {
    const taken = new Set(data.shifts.map((s) => s.date));
    const skipped = created.filter((s) => taken.has(s.date)).length;
    const kept = created.filter((s) => !taken.has(s.date));
    data.shifts.push(...kept);
    save(data);
    $("#rotation-dialog").close();
    const d = parseISODate(start);
    viewYear = d.getFullYear();
    viewMonth = d.getMonth();
    render();
    toast(skipped ? `Added ${kept.length} shifts, skipped ${skipped} existing` : `Added ${kept.length} shifts`);
    return;
  }
  data.shifts.push(...created);
  save(data);
  $("#rotation-dialog").close();
  const d = parseISODate(start);
  viewYear = d.getFullYear();
  viewMonth = d.getMonth();
  render();
  toast(`Added ${created.length} shifts`);
}

/* ---------- backup ---------- */
function csvEscape(value) {
  const s = value == null ? "" : String(value);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function toCsv(rows) {
  return rows.map((row) => row.map(csvEscape).join(",")).join("\n") + "\n";
}

function shiftsToCsv(shifts) {
  const rows = [["date", "start", "end", "overnight", "label", "hours", "offered"]];
  const list = [...(shifts || [])].sort((a, b) => a.date.localeCompare(b.date) || timeToMin(a.start) - timeToMin(b.start));
  for (const s of list) {
    rows.push([
      s.date,
      s.start,
      s.end,
      isOvernight(s) ? "yes" : "no",
      s.label || "Shift",
      (durationMinutes(s) / 60).toFixed(2),
      s.offered ? "yes" : "no",
    ]);
  }
  return toCsv(rows);
}

function payPeriodsToCsv(shifts, settings, paychecks, throughIso) {
  const rows = [["periodStart", "periodEnd", "regularHours", "overtimeHours", "nightHours", "estimatedGross", "actualGross", "actualNet", "difference"]];
  const starts = listPayPeriodStarts(shifts, settings, throughIso);
  for (const start of starts) {
    const row = computePayPeriod(shifts, settings, start);
    const rec = (paychecks || {})[start] || {};
    const hasGross = rec.gross !== "" && rec.gross != null && Number.isFinite(Number(rec.gross));
    const actual = hasGross ? Number(rec.gross) : "";
    const hasNet = rec.net !== "" && rec.net != null && Number.isFinite(Number(rec.net));
    const diff = hasGross ? (Math.round((row.gross - actual) * 100) / 100).toFixed(2) : "";
    rows.push([
      row.periodStart,
      row.periodEnd,
      (row.regularMins / 60).toFixed(2),
      (row.otMins / 60).toFixed(2),
      (row.nightMins / 60).toFixed(2),
      row.gross.toFixed(2),
      hasGross ? actual.toFixed(2) : "",
      hasNet ? Number(rec.net).toFixed(2) : "",
      diff,
    ]);
  }
  return toCsv(rows);
}

function downloadText(filename, text, mime) {
  const blob = new Blob([text], { type: mime || "text/plain" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

function collectAppStorage() {
  const out = {};
  if (typeof localStorage === "undefined") return out;
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key && key.startsWith("shiftwise-")) out[key] = localStorage.getItem(key);
  }
  return out;
}

function exportBackup() {
  const payload = {
    app: "shiftwise",
    version: 2,
    exported: todayIso,
    localStorage: collectAppStorage(),
    data,
  };
  downloadText(`shiftwise-backup-${todayIso}.json`, JSON.stringify(payload, null, 2), "application/json");
  toast("Backup downloaded");
}

function exportShiftsCsv() {
  downloadText(`shiftwise-shifts-${todayIso}.csv`, shiftsToCsv(data.shifts), "text/csv");
  toast("Shifts CSV downloaded");
}

function exportPayCsv() {
  downloadText(
    `shiftwise-pay-periods-${todayIso}.csv`,
    payPeriodsToCsv(data.shifts, data.settings, data.paychecks, todayIso),
    "text/csv"
  );
  toast("Pay periods CSV downloaded");
}

function isValidBackup(obj) {
  if (!obj || typeof obj !== "object") return false;
  if (obj.app === "shiftwise" && obj.localStorage && typeof obj.localStorage === "object") return true;
  return Array.isArray(obj.shifts) && obj.shifts.every((s) => s && typeof s.date === "string" && typeof s.start === "string" && typeof s.end === "string");
}

function applyLoadedData(obj) {
  data = {
    version: 1,
    settings: obj.settings && typeof obj.settings === "object" ? obj.settings : {},
    swapLog: Array.isArray(obj.swapLog) ? obj.swapLog : [],
    paychecks: obj.paychecks && typeof obj.paychecks === "object" && !Array.isArray(obj.paychecks) ? obj.paychecks : {},
    reminderSent: Array.isArray(obj.reminderSent) ? obj.reminderSent : [],
    shifts: (obj.shifts || []).map((s) => ({
      id: s.id || uid(),
      date: s.date,
      start: s.start,
      end: s.end,
      overnight: !!s.overnight || timeToMin(s.end) <= timeToMin(s.start),
      label: (s.label || "Shift").toString().slice(0, 40),
      color: COLORS.includes(s.color) || /^#[0-9a-fA-F]{6}$/.test(s.color || "") ? s.color : COLORS[0],
      source: s.source,
      offered: !!s.offered,
    })),
  };
  save(data);
}

function importBackup(file) {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const obj = JSON.parse(reader.result);
      if (!isValidBackup(obj)) {
        toast("That file is not a ShiftWise backup");
        return;
      }
      if (!confirm("Replace all ShiftWise data on this device with this backup? This cannot be undone.")) return;
      if (obj.localStorage && typeof obj.localStorage === "object") {
        const existing = [];
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          if (key && key.startsWith("shiftwise-")) existing.push(key);
        }
        existing.forEach((key) => localStorage.removeItem(key));
        for (const [key, value] of Object.entries(obj.localStorage)) {
          if (key.startsWith("shiftwise-") && typeof value === "string") localStorage.setItem(key, value);
        }
        data = load();
        if (!data.shifts.length && obj.data && Array.isArray(obj.data.shifts)) applyLoadedData(obj.data);
      } else {
        applyLoadedData(obj);
      }
      render();
      toast("Backup restored");
    } catch {
      toast("Could not read that file");
    }
  };
  reader.readAsText(file);
}

function dueReminders(shifts, settings, sent, now) {
  const s = settings || {};
  const eveOn = s.remindNightBefore !== false;
  const hourOn = s.remindHourBefore !== false;
  const sentSet = new Set(sent || []);
  const out = [];
  for (const shift of shifts || []) {
    if (!shift.date || !shift.start) continue;
    const start = shiftDateTime(shift, "start");
    if (start <= now) continue;
    const id = shift.id || `${shift.date}-${shift.start}`;
    if (eveOn) {
      const at = dateTimeFrom(addDays(shift.date, -1), "20:00");
      const key = `${id}:eve`;
      if (!sentSet.has(key) && at <= now) {
        out.push({
          key,
          at,
          title: "Shift tomorrow",
          body: `${shift.label || "Shift"} ${formatDayLong(shift.date)} · ${formatRange(shift)}`,
        });
      }
    }
    if (hourOn) {
      const at = addMinutesDate(start, -60);
      const key = `${id}:hour`;
      if (!sentSet.has(key) && at <= now) {
        out.push({
          key,
          at,
          title: "Shift in 1 hour",
          body: `${shift.label || "Shift"} starts at ${formatTime(shift.start)}`,
        });
      }
    }
  }
  return out;
}

/* ---------- pay tracker ---------- */
let payPeriodCursor = null;
let payFormReady = false;

function rawPayFormDefaults() {
  const s = data.settings || {};
  return {
    hourlyRate: s.hourlyRate != null && s.hourlyRate !== "" ? String(s.hourlyRate) : "",
    overtimeAfterHours: s.overtimeAfterHours != null && s.overtimeAfterHours !== "" ? String(s.overtimeAfterHours) : "40",
    dailyOvertimeAfter: s.dailyOvertimeAfter != null && s.dailyOvertimeAfter !== "" ? String(s.dailyOvertimeAfter) : "",
    overtimeMultiplier: s.overtimeMultiplier != null && s.overtimeMultiplier !== "" ? String(s.overtimeMultiplier) : "1.5",
    nightDifferential: s.nightDifferential != null && s.nightDifferential !== "" ? String(s.nightDifferential) : "",
    nightStart: s.nightStart || "22:00",
    nightEnd: s.nightEnd || "06:00",
    payPeriod: s.payPeriod === "biweekly" ? "biweekly" : "weekly",
    payPeriodStart: s.payPeriodStart || defaultAnchorSunday(todayIso),
  };
}

function fillPayForm() {
  const form = $("#pay-form");
  if (!form) return;
  const s = rawPayFormDefaults();
  for (const [key, value] of Object.entries(s)) {
    if (form[key]) form[key].value = value;
  }
  payFormReady = true;
}

function savePaySettingsFromForm() {
  const form = $("#pay-form");
  if (!form || !payFormReady) return;
  data.settings = data.settings || {};
  const rate = form.hourlyRate.value;
  const night = form.nightDifferential.value;
  data.settings.hourlyRate = rate === "" ? "" : Number(rate);
  data.settings.overtimeAfterHours = Number(form.overtimeAfterHours.value) || 40;
  data.settings.dailyOvertimeAfter = form.dailyOvertimeAfter.value;
  data.settings.overtimeMultiplier = Number(form.overtimeMultiplier.value) || 1.5;
  data.settings.nightDifferential = night === "" ? "" : Number(night);
  data.settings.nightStart = form.nightStart.value || "22:00";
  data.settings.nightEnd = form.nightEnd.value || "06:00";
  const prevPeriod = data.settings.payPeriod;
  const prevStart = data.settings.payPeriodStart;
  data.settings.payPeriod = form.payPeriod.value === "biweekly" ? "biweekly" : "weekly";
  data.settings.payPeriodStart = form.payPeriodStart.value || defaultAnchorSunday(todayIso);
  if (data.settings.payPeriod !== prevPeriod || data.settings.payPeriodStart !== prevStart) {
    payPeriodCursor = startOfPeriod(data.settings.payPeriodStart, todayIso, periodLengthDays(data.settings.payPeriod));
  }
  save(data);
  renderPay();
}

function stepPayPeriod(dir) {
  const s = normalizePaySettings(data.settings);
  const length = periodLengthDays(s.payPeriod);
  const cursor = payPeriodCursor || startOfPeriod(s.payPeriodStart, todayIso, length);
  payPeriodCursor = addDays(cursor, dir * length);
  renderPay();
}

function renderPay() {
  const form = $("#pay-form");
  if (!form) return;
  if (!payFormReady) fillPayForm();
  const banner = $("#pay-preview-banner");
  if (banner) banner.hidden = isPro();
  const s = normalizePaySettings(data.settings);
  const length = periodLengthDays(s.payPeriod);
  const currentStart = startOfPeriod(s.payPeriodStart, todayIso, length);
  if (!payPeriodCursor) payPeriodCursor = currentStart;
  const summary = computePayPeriod(data.shifts, data.settings, payPeriodCursor);
  $("#pay-period-label").textContent = formatPeriodRange(summary.periodStart, summary.periodEnd);
  const meta = $("#pay-period-meta");
  if (payPeriodCursor === currentStart) meta.textContent = "Current period";
  else if (payPeriodCursor < currentStart) meta.textContent = "Past period";
  else meta.textContent = "Upcoming period";
  const hasRate = Number(data.settings && data.settings.hourlyRate) > 0;
  $("#pay-gross").textContent = hasRate ? formatMoney(summary.gross) : "—";
  $("#pay-reg").textContent = formatDuration(summary.regularMins);
  $("#pay-ot").textContent = formatDuration(summary.otMins);
  $("#pay-night").textContent = formatDuration(summary.nightMins);
  const parts = [];
  if (!summary.shiftCount) parts.push("No shifts in this period.");
  else if (!hasRate) parts.push("Set an hourly rate to estimate gross pay.");
  else {
    if (summary.regularMins) parts.push(`${formatDuration(summary.regularMins)} × ${formatMoney(summary.rate)}`);
    if (summary.otMins) parts.push(`${formatDuration(summary.otMins)} OT × ${formatMoney(summary.rate * summary.multiplier)}`);
    if (summary.nightMins && summary.nightDifferential) {
      parts.push(`${formatDuration(summary.nightMins)} night × ${formatMoney(summary.nightDifferential)}`);
    }
  }
  $("#pay-breakdown").textContent = parts.join(" + ");
  const payForm = $("#paycheck-form");
  const rec = (data.paychecks || {})[payPeriodCursor] || {};
  if (payForm) {
    if (document.activeElement !== payForm.actualGross && document.activeElement !== payForm.actualNet) {
      payForm.actualGross.value = rec.gross != null && rec.gross !== "" ? rec.gross : "";
      payForm.actualNet.value = rec.net != null && rec.net !== "" ? rec.net : "";
    }
  }
  const result = $("#paycheck-result");
  if (result) {
    result.classList.remove("is-warn");
    const actual = rec.gross !== "" && rec.gross != null ? Number(rec.gross) : NaN;
    if (!hasRate) {
      result.textContent = "Set an hourly rate and save a paycheck to compare.";
    } else if (!Number.isFinite(actual)) {
      result.textContent = "Enter the gross (and optional net) from your paycheck to compare it with the estimate.";
    } else {
      const diff = Math.round((summary.gross - actual) * 100) / 100;
      if (diff > 5) {
        result.classList.add("is-warn");
        result.textContent = `This period's estimate is ${formatMoney(diff)} more than the gross you entered. That may be an underpayment.`;
      } else if (diff < -5) {
        result.textContent = `Received gross is ${formatMoney(-diff)} more than the estimate (${formatMoney(actual)} vs ${formatMoney(summary.gross)}).`;
      } else {
        result.textContent = `Received gross is close to the estimate (${formatMoney(actual)} vs ${formatMoney(summary.gross)}).`;
      }
    }
  }
  const history = $("#pay-history");
  const starts = listPayPeriodStarts(data.shifts, data.settings, todayIso).filter((start) => start < currentStart);
  history.replaceChildren();
  if (!starts.length) {
    const empty = document.createElement("p");
    empty.className = "pay-empty";
    empty.textContent = "Past periods will show up here once you have earlier shifts.";
    history.append(empty);
    return;
  }
  for (const start of starts.reverse()) {
    const row = computePayPeriod(data.shifts, data.settings, start);
    const li = document.createElement("li");
    const btn = document.createElement("button");
    btn.type = "button";
    btn.dataset.period = start;
    if (start === payPeriodCursor) btn.classList.add("is-on");
    const when = document.createElement("span");
    when.className = "when";
    when.textContent = formatPeriodRange(row.periodStart, row.periodEnd);
    const amt = document.createElement("span");
    amt.className = "amt";
    const hours = formatDuration(row.totalMins);
    amt.textContent = hasRate && row.totalMins ? `${hours} · ${formatMoney(row.gross)}` : hours;
    btn.append(when, amt);
    li.append(btn);
    history.append(li);
  }
}

/* ---------- energy planner ---------- */
let energyFormReady = false;

function fillEnergyForm() {
  const form = $("#energy-form");
  if (!form) return;
  const s = data.settings || {};
  form.sleepTargetHours.value = s.sleepTargetHours != null && s.sleepTargetHours !== "" ? s.sleepTargetHours : 7.5;
  form.commuteMinutes.value = s.commuteMinutes != null && s.commuteMinutes !== "" ? s.commuteMinutes : 0;
  energyFormReady = true;
}

function saveEnergySettingsFromForm() {
  const form = $("#energy-form");
  if (!form || !energyFormReady) return;
  data.settings = data.settings || {};
  data.settings.sleepTargetHours = Number(form.sleepTargetHours.value) || 7.5;
  data.settings.commuteMinutes = Math.max(0, Number(form.commuteMinutes.value) || 0);
  save(data);
  renderEnergy();
}

function renderEnergy() {
  const form = $("#energy-form");
  if (!form) return;
  if (!energyFormReady) fillEnergyForm();
  const banner = $("#energy-preview-banner");
  if (banner) banner.hidden = isPro();
  const wrap = $("#energy-plans");
  wrap.replaceChildren();
  const upcoming = upcomingShifts().filter((s) => s.date >= todayIso).slice(0, 14);
  if (!upcoming.length) {
    const empty = document.createElement("p");
    empty.className = "pay-empty";
    empty.textContent = "No upcoming shifts. Add some on the calendar to get a plan.";
    wrap.append(empty);
    return;
  }
  for (const shift of upcoming) {
    const plan = buildEnergyPlan(shift, findPreviousShift(data.shifts, shift), data.settings);
    const card = document.createElement("article");
    card.className = "energy-card";
    const h = document.createElement("h3");
    const kindLabel = plan.kind === "night" ? "Night" : plan.kind === "swing" ? "Swing" : "Day";
    h.textContent = `${shift.label || kindLabel} · ${formatDayLong(shift.date)}`;
    const meta = document.createElement("p");
    meta.className = "shift-meta";
    meta.textContent = `${formatRange(shift)} · ${formatDuration(durationMinutes(shift))}`;
    const dl = document.createElement("dl");
    const addRow = (label, value) => {
      const row = document.createElement("div");
      row.className = "row-item";
      const dt = document.createElement("dt");
      dt.textContent = label;
      const dd = document.createElement("dd");
      dd.textContent = value;
      row.append(dt, dd);
      dl.append(row);
    };
    addRow("Sleep", formatClockRange(plan.sleepStart, plan.sleepEnd));
    if (plan.nap && plan.nap.start && plan.nap.end) {
      addRow("Nap", `${formatClockRange(plan.nap.start, plan.nap.end)}${plan.nap.note ? ` · ${plan.nap.note}` : ""}`);
    }
    const caffNote = plan.kind === "night" ? " (before sleep after the shift)" : " (6 hours before bed)";
    addRow("Caffeine cutoff", `${plan.caffeineCutoff.toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" })}${caffNote}`);
    addRow("Light", plan.light);
    card.append(h, meta, dl);
    if (plan.advice) {
      const tip = document.createElement("p");
      tip.className = "advice";
      tip.textContent = plan.advice;
      card.append(tip);
    }
    wrap.append(card);
  }
}

/* ---------- shift swap ---------- */
let incomingSwap = null;

function captureIncomingSwap() {
  if (typeof location === "undefined") return null;
  const fromQuery = new URLSearchParams(location.search).get("swap");
  const hash = location.hash.slice(1);
  const fromHash = hash.startsWith("swap=") ? hash.slice(5) : null;
  const token = fromQuery || fromHash;
  const parsed = token ? decodeSwapPayload(token) : null;
  if (parsed && fromHash && !fromQuery) {
    const params = new URLSearchParams(location.search);
    params.set("swap", fromHash);
    history.replaceState(null, "", location.pathname + "?" + params.toString() + "#swap");
  }
  return parsed;
}

function clearIncomingSwapUrl() {
  const params = new URLSearchParams(location.search);
  params.delete("swap");
  const q = params.toString();
  history.replaceState(null, "", location.pathname + (q ? "?" + q : "") + "#swap");
}

function appendSwapLog(entry) {
  data.swapLog = data.swapLog || [];
  data.swapLog.unshift({ id: uid(), at: new Date().toISOString(), ...entry });
  if (data.swapLog.length > 50) data.swapLog.length = 50;
}

function copyText(text) {
  const ok = () => toast("Copied");
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(ok).catch(() => fallbackCopy(text));
  } else fallbackCopy(text);
}

function fallbackCopy(text) {
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.setAttribute("readonly", "");
  ta.style.position = "fixed";
  ta.style.left = "-9999px";
  document.body.appendChild(ta);
  ta.select();
  try {
    document.execCommand("copy");
    toast("Copied");
  } catch {
    toast("Could not copy");
  }
  ta.remove();
}

function sameShiftSlot(a, b) {
  return a.date === b.date && a.start === b.start && a.end === b.end;
}

function acceptIncomingSwap() {
  if (!incomingSwap) return;
  if (data.shifts.some((s) => sameShiftSlot(s, incomingSwap))) {
    toast("That shift is already on your calendar");
    return;
  }
  const shift = {
    id: uid(),
    date: incomingSwap.date,
    start: incomingSwap.start,
    end: incomingSwap.end,
    overnight: !!incomingSwap.overnight,
    label: incomingSwap.label || "Shift",
    color: incomingSwap.color || COLORS[1],
    source: "swap",
  };
  data.shifts.push(shift);
  appendSwapLog({
    status: "accepted",
    date: shift.date,
    start: shift.start,
    end: shift.end,
    label: shift.label,
    shiftId: shift.id,
  });
  save(data);
  incomingSwap = null;
  clearIncomingSwapUrl();
  render();
  toast("Shift added to your calendar");
}

function offerShiftById(id) {
  const shift = data.shifts.find((s) => s.id === id);
  if (!shift) return;
  shift.offered = true;
  appendSwapLog({
    status: "offered",
    date: shift.date,
    start: shift.start,
    end: shift.end,
    label: shift.label || "Shift",
    shiftId: shift.id,
  });
  save(data);
  renderSwap();
  copyText(swapShareText(shift));
}

function withdrawOffer(id) {
  const shift = data.shifts.find((s) => s.id === id);
  if (!shift) return;
  shift.offered = false;
  save(data);
  renderSwap();
  toast("Offer withdrawn");
}

function completeOffer(id) {
  const shift = data.shifts.find((s) => s.id === id);
  if (!shift) return;
  shift.offered = false;
  appendSwapLog({
    status: "completed",
    date: shift.date,
    start: shift.start,
    end: shift.end,
    label: shift.label || "Shift",
    shiftId: shift.id,
  });
  save(data);
  renderSwap();
  toast("Marked completed. If you gave the shift away, delete it from your calendar.");
}

function renderSwap() {
  const list = $("#swap-shift-list");
  if (!list) return;
  const banner = $("#swap-preview-banner");
  if (banner) banner.hidden = isPro();

  const incoming = $("#swap-incoming");
  incoming.replaceChildren();
  if (incomingSwap) {
    incoming.hidden = false;
    const h = document.createElement("h3");
    h.textContent = "Incoming swap offer";
    const meta = document.createElement("p");
    meta.className = "shift-meta";
    meta.textContent = `${incomingSwap.label || "Shift"} · ${formatDayLong(incomingSwap.date)} · ${formatRange(incomingSwap)}`;
    const actions = document.createElement("div");
    actions.className = "form-actions";
    const accept = document.createElement("button");
    accept.type = "button";
    accept.className = "primary";
    accept.dataset.swapAct = "accept-incoming";
    accept.textContent = "Accept into calendar";
    const dismiss = document.createElement("button");
    dismiss.type = "button";
    dismiss.className = "ghost";
    dismiss.dataset.swapAct = "dismiss-incoming";
    dismiss.textContent = "Dismiss";
    actions.append(accept, dismiss);
    incoming.append(h, meta, actions);
  } else {
    incoming.hidden = true;
  }

  const upcoming = upcomingShifts();
  const offeredPast = data.shifts.filter((s) => s.offered && !upcoming.some((u) => u.id === s.id));
  const rows = [...offeredPast, ...upcoming];
  list.replaceChildren();
  if (!rows.length) {
    const empty = document.createElement("p");
    empty.className = "pay-empty";
    empty.textContent = "No shifts to offer. Add some on the calendar first.";
    list.append(empty);
  } else {
    for (const shift of rows) {
      const li = document.createElement("li");
      li.className = "swap-item" + (shift.offered ? " is-offered" : "");
      const title = document.createElement("div");
      title.className = "title";
      title.textContent = `${shift.label || "Shift"}${shift.offered ? " · Offered" : ""}`;
      const sub = document.createElement("div");
      sub.className = "sub";
      sub.textContent = `${formatDayLong(shift.date)} · ${formatRange(shift)} · ${formatDuration(durationMinutes(shift))}`;
      const actions = document.createElement("div");
      actions.className = "swap-actions";
      const addBtn = (label, act, cls) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = cls;
        b.dataset.swapAct = act;
        b.dataset.id = shift.id;
        b.textContent = label;
        actions.append(b);
      };
      if (!shift.offered) addBtn("Offer for swap", "offer", "primary");
      else {
        addBtn("Copy link", "copy-link", "primary");
        addBtn("Copy text", "copy-text", "ghost");
        addBtn("Mark completed", "complete", "ghost");
        addBtn("Withdraw", "withdraw", "ghost");
      }
      li.append(title, sub, actions);
      list.append(li);
    }
  }

  const log = $("#swap-log");
  log.replaceChildren();
  const entries = data.swapLog || [];
  if (!entries.length) {
    const empty = document.createElement("p");
    empty.className = "pay-empty";
    empty.textContent = "Offers, accepts, and completed swaps will show up here.";
    log.append(empty);
    return;
  }
  for (const entry of entries) {
    const li = document.createElement("li");
    li.className = "swap-log-item";
    const status = entry.status === "accepted" ? "Accepted" : entry.status === "completed" ? "Completed" : "Offered";
    const label = document.createElement("span");
    label.textContent = `${status}: ${entry.label || "Shift"} · ${entry.date ? formatDayLong(entry.date) : ""} · ${entry.start && entry.end ? formatRange(entry) : ""}`.replace(/ · $/, "");
    const when = document.createElement("span");
    when.className = "when";
    when.textContent = entry.at
      ? new Date(entry.at).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })
      : "";
    li.append(label, when);
    log.append(li);
  }
}

function onSwapClick(e) {
  const btn = e.target.closest("[data-swap-act]");
  if (!btn) return;
  const act = btn.dataset.swapAct;
  const id = btn.dataset.id;
  if (act === "accept-incoming") acceptIncomingSwap();
  else if (act === "dismiss-incoming") {
    incomingSwap = null;
    clearIncomingSwapUrl();
    renderSwap();
  } else if (act === "offer") offerShiftById(id);
  else if (act === "copy-link") {
    const shift = data.shifts.find((s) => s.id === id);
    if (shift) copyText(swapShareUrl(shift));
  } else if (act === "copy-text") {
    const shift = data.shifts.find((s) => s.id === id);
    if (shift) copyText(swapShareText(shift));
  } else if (act === "complete") completeOffer(id);
  else if (act === "withdraw") withdrawOffer(id);
}

/* ---------- settings, install, reminders ---------- */
let deferredInstall = null;

function isStandalone() {
  return window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
}

function isIosDevice() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent || "") || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

function updateInstallUi() {
  const btn = $("#btn-install");
  const ios = $("#install-ios-hint");
  const other = $("#install-other-hint");
  const done = $("#install-done");
  if (!btn) return;
  if (isStandalone()) {
    btn.hidden = true;
    if (ios) ios.hidden = true;
    if (other) other.hidden = true;
    if (done) done.hidden = false;
    return;
  }
  if (done) done.hidden = true;
  if (deferredInstall) {
    btn.hidden = false;
    if (ios) ios.hidden = true;
    if (other) other.hidden = true;
  } else if (isIosDevice()) {
    btn.hidden = true;
    if (ios) ios.hidden = false;
    if (other) other.hidden = true;
  } else {
    btn.hidden = true;
    if (ios) ios.hidden = true;
    if (other) other.hidden = false;
  }
}

async function promptInstall() {
  if (!deferredInstall) return;
  deferredInstall.prompt();
  await deferredInstall.userChoice;
  deferredInstall = null;
  updateInstallUi();
}

function reminderPermission() {
  if (typeof Notification === "undefined") return "unsupported";
  return Notification.permission;
}

function renderReminderUi() {
  const eve = $("#remind-eve");
  const hour = $("#remind-hour");
  const status = $("#remind-status");
  const s = data.settings || {};
  if (eve) eve.checked = s.remindNightBefore !== false;
  if (hour) hour.checked = s.remindHourBefore !== false;
  if (!status) return;
  const perm = reminderPermission();
  if (perm === "unsupported") status.textContent = "This browser does not support notifications.";
  else if (perm === "granted") status.textContent = "Notifications are allowed.";
  else if (perm === "denied") status.textContent = "Notifications are blocked in this browser. You can change that in the site settings.";
  else status.textContent = "Notifications are off until you allow them.";
}

function renderSettings() {
  updateInstallUi();
  renderReminderUi();
  const sel = $("#theme-select");
  if (sel) sel.value = currentTheme();
}

function saveReminderToggles() {
  data.settings = data.settings || {};
  data.settings.remindNightBefore = $("#remind-eve").checked;
  data.settings.remindHourBefore = $("#remind-hour").checked;
  save(data);
  renderReminderUi();
}

async function requestReminderPermission() {
  if (typeof Notification === "undefined") {
    toast("Notifications are not supported in this browser");
    renderReminderUi();
    return;
  }
  const perm = await Notification.requestPermission();
  if (perm === "granted") {
    saveReminderToggles();
    toast("Notifications allowed");
    tickReminders();
  } else {
    toast("Notifications were not allowed");
  }
  renderReminderUi();
}

function showReminder(job) {
  const payload = { type: "notify", title: job.title, body: job.body, tag: job.key };
  if (navigator.serviceWorker && navigator.serviceWorker.ready) {
    navigator.serviceWorker.ready.then((reg) => {
      if (reg.active) reg.active.postMessage(payload);
      else if (reg.showNotification) {
        return reg.showNotification(job.title, { body: job.body, icon: "./icon-192.png", tag: job.key, data: "./" });
      }
    }).catch(() => {
      try { new Notification(job.title, { body: job.body, tag: job.key }); } catch {}
    });
  } else {
    try { new Notification(job.title, { body: job.body, tag: job.key }); } catch {}
  }
}

function tickReminders() {
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
  const s = data.settings || {};
  if (s.remindNightBefore === false && s.remindHourBefore === false) return;
  const due = dueReminders(data.shifts, s, data.reminderSent || [], new Date());
  if (!due.length) return;
  data.reminderSent = data.reminderSent || [];
  for (const job of due) {
    showReminder(job);
    data.reminderSent.push(job.key);
  }
  if (data.reminderSent.length > 200) data.reminderSent = data.reminderSent.slice(-200);
  save(data);
}

function savePaycheckFromForm(e) {
  if (e) e.preventDefault();
  const form = $("#paycheck-form");
  if (!form || !payPeriodCursor) return;
  data.paychecks = data.paychecks || {};
  const gross = form.actualGross.value;
  const net = form.actualNet.value;
  if (gross === "" && net === "") delete data.paychecks[payPeriodCursor];
  else {
    data.paychecks[payPeriodCursor] = {
      gross: gross === "" ? "" : Number(gross),
      net: net === "" ? "" : Number(net),
    };
  }
  save(data);
  renderPay();
  toast("Paycheck saved");
}

function applyRotationTemplate(preset) {
  const form = $("#rotation-form");
  form.preset.value = preset;
  if (preset === "24-48") {
    form.onStart.value = form.onStart.value || "07:00";
    form.onEnd.value = form.onStart.value;
    if (!form.onLabel.value || form.onLabel.value === "Day" || form.onLabel.value === "Night") form.onLabel.value = "24h";
  } else if (preset === "8h-day" || preset === "8h-custom") {
    form.onType.value = "day";
    form.onStart.value = "07:00";
    form.onEnd.value = "15:00";
    form.onLabel.value = "Day";
  } else if (preset === "8h-swing") {
    form.onStart.value = "15:00";
    form.onEnd.value = "23:00";
    form.onLabel.value = "Swing";
  } else if (preset === "8h-grave") {
    form.onStart.value = "23:00";
    form.onEnd.value = "07:00";
    form.onLabel.value = "Grave";
  } else if (form.onLabel.value === "24h") {
    form.onType.value = "day";
    applyOnTypeDefaults();
  }
  syncRotationFields();
}

/* ---------- nav, menu, toast, sw ---------- */
function showView(name) {
  const allowed = ["calendar", "energy", "pay", "swap", "pricing", "settings"];
  if (!allowed.includes(name)) name = "calendar";
  $$(".view").forEach((v) => {
    v.hidden = v.id !== "view-" + name;
  });
  $$(".nav-btn").forEach((b) => {
    const on = b.dataset.view === name;
    b.classList.toggle("is-active", on);
    if (on) b.setAttribute("aria-current", "page");
    else b.removeAttribute("aria-current");
  });
  const hash = "#" + name;
  if (location.hash !== hash) history.replaceState(null, "", hash);
  if (name === "pay") renderPay();
  if (name === "energy") renderEnergy();
  if (name === "swap") renderSwap();
  if (name === "settings") renderSettings();
}

function openPricing() {
  closeMenu();
  showView("pricing");
  const soon = $("#pay-soon");
  if (soon) soon.hidden = true;
}

function startCheckout(plan) {
  const url = PAYMENT_LINKS[plan];
  const soon = $("#pay-soon");
  if (url) {
    if (soon) soon.hidden = true;
    window.open(url, "_blank", "noopener");
    return;
  }
  if (soon) soon.hidden = false;
  toast("Payments launching soon");
}

function toast(msg) {
  const el = $("#toast");
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => {
    el.hidden = true;
  }, 2600);
}

function closeMenu() {
  $("#menu").hidden = true;
  $("#btn-menu").setAttribute("aria-expanded", "false");
}

function init() {
  $$(".nav-btn").forEach((b) => b.addEventListener("click", () => showView(b.dataset.view)));
  incomingSwap = captureIncomingSwap();
  const startView = incomingSwap ? "swap" : (location.hash || "#calendar").slice(1);
  showView(["calendar", "energy", "pay", "swap", "pricing", "settings"].includes(startView) ? startView : "calendar");

  $("#btn-prev").addEventListener("click", () => {
    viewMonth -= 1;
    if (viewMonth < 0) {
      viewMonth = 11;
      viewYear -= 1;
    }
    renderCalendar();
  });
  $("#btn-next").addEventListener("click", () => {
    viewMonth += 1;
    if (viewMonth > 11) {
      viewMonth = 0;
      viewYear += 1;
    }
    renderCalendar();
  });
  $("#btn-today").addEventListener("click", () => {
    const t = new Date();
    viewYear = t.getFullYear();
    viewMonth = t.getMonth();
    renderCalendar();
  });

  $("#btn-add").addEventListener("click", () => openShiftDialog());
  $("#btn-shift-cancel").addEventListener("click", closeShiftDialog);
  $("#shift-form").addEventListener("submit", saveShiftFromForm);
  $("#btn-delete").addEventListener("click", deleteCurrentShift);
  $("#shift-form").start.addEventListener("input", syncOvernightAndDuration);
  $("#shift-form").end.addEventListener("input", syncOvernightAndDuration);
  $("#shift-form").overnight.addEventListener("change", syncOvernightAndDuration);
  $$("#label-chips button").forEach((b) => {
    b.addEventListener("click", () => {
      const form = $("#shift-form");
      form.label.value = b.dataset.label;
      form.color.value = b.dataset.color;
      form.start.value = b.dataset.start;
      form.end.value = b.dataset.end;
      paintColors(form.color.value);
      $$("#label-chips button").forEach((x) => x.classList.toggle("is-on", x === b));
      syncOvernightAndDuration();
    });
  });

  $("#btn-menu").addEventListener("click", (e) => {
    e.stopPropagation();
    const menu = $("#menu");
    const open = menu.hidden;
    menu.hidden = !open;
    $("#btn-menu").setAttribute("aria-expanded", String(open));
  });
  document.addEventListener("click", (e) => {
    if (!$("#menu").hidden && !e.target.closest("#menu") && e.target !== $("#btn-menu")) closeMenu();
  });
  $("#menu-settings").addEventListener("click", () => {
    closeMenu();
    showView("settings");
  });
  $("#menu-rotation").addEventListener("click", () => {
    closeMenu();
    openRotationDialog();
  });
  $("#menu-export").addEventListener("click", () => {
    closeMenu();
    exportBackup();
  });
  $("#menu-import").addEventListener("click", () => {
    closeMenu();
    $("#import-file").click();
  });
  $("#menu-upgrade").addEventListener("click", openPricing);
  document.addEventListener("click", (e) => {
    const pricingBtn = e.target.closest("[data-open-pricing]");
    if (pricingBtn) openPricing();
    const planBtn = e.target.closest("[data-plan]");
    if (planBtn) startCheckout(planBtn.dataset.plan);
  });
  $("#import-file").addEventListener("change", (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = "";
    if (file) importBackup(file);
  });

  $("#pay-form").addEventListener("submit", (e) => {
    e.preventDefault();
    savePaySettingsFromForm();
    toast("Pay settings saved");
  });
  $("#pay-form").addEventListener("change", savePaySettingsFromForm);
  $("#paycheck-form").addEventListener("submit", savePaycheckFromForm);
  $("#btn-backup-export").addEventListener("click", exportBackup);
  $("#btn-backup-import").addEventListener("click", () => $("#import-file").click());
  $("#btn-csv-shifts").addEventListener("click", exportShiftsCsv);
  $("#btn-csv-pay").addEventListener("click", exportPayCsv);
  $("#btn-install").addEventListener("click", promptInstall);
  $("#btn-remind-permission").addEventListener("click", requestReminderPermission);
  $("#remind-eve").addEventListener("change", saveReminderToggles);
  $("#remind-hour").addEventListener("change", saveReminderToggles);
  $("#rotation-templates").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-template]");
    if (btn) applyRotationTemplate(btn.dataset.template);
  });
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredInstall = e;
    updateInstallUi();
  });
  window.addEventListener("appinstalled", () => {
    deferredInstall = null;
    updateInstallUi();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") tickReminders();
  });
  $("#pay-prev").addEventListener("click", () => stepPayPeriod(-1));
  $("#pay-next").addEventListener("click", () => stepPayPeriod(1));
  $("#pay-history").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-period]");
    if (!btn) return;
    payPeriodCursor = btn.dataset.period;
    renderPay();
  });

  $("#energy-form").addEventListener("submit", (e) => {
    e.preventDefault();
    saveEnergySettingsFromForm();
    toast("Energy settings saved");
  });
  $("#energy-form").addEventListener("change", saveEnergySettingsFromForm);
  $("#view-swap").addEventListener("click", onSwapClick);

  $("#rotation-preset").addEventListener("change", syncRotationFields);
  $("#on-type").addEventListener("change", applyOnTypeDefaults);
  $("#rotation-form").addEventListener("input", (e) => {
    const form = $("#rotation-form");
    if (form.preset.value === "24-48") form.onEnd.value = form.onStart.value;
    else if (form.preset.value === "8h-custom" && e.target && e.target.name === "onStart" && form.onStart.value) {
      form.onEnd.value = addHoursToTime(form.onStart.value, 8);
    }
    updateRotationSummary();
  });
  $("#rotation-form").addEventListener("submit", generateRotation);
  $("#btn-rotation-cancel").addEventListener("click", () => $("#rotation-dialog").close());

  render();
  updateInstallUi();
  tickReminders();
  setInterval(tickReminders, 60000);

  maybeUnlockProFromUrl();
  const themeSel = $("#theme-select");
  if (themeSel) {
    themeSel.value = currentTheme();
    themeSel.addEventListener("change", () => applyTheme(themeSel.value));
  }
  applyTheme(currentTheme());
  const onboardEl = $("#onboard");
  if (onboardEl) {
    onboardEl.addEventListener("click", onOnboardClick);
    $("#onboard-skip").addEventListener("click", () => closeOnboard(true));
    $("#onboard-back").addEventListener("click", () => showOnboardStep(2));
    $("#onboard-finish").addEventListener("click", finishOnboard);
    if (shouldShowOnboard() && !incomingSwap) startOnboard();
  }

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js", { scope: "./" }).catch(() => {});
    });
  }
}

if (isBrowser) init();

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    timeToMin,
    isOvernight,
    durationMinutes,
    nightMinutes,
    startOfPeriod,
    periodLengthDays,
    normalizePaySettings,
    computePayPeriod,
    listPayPeriodStarts,
    addDays,
    toISODate,
    parseISODate,
    defaultAnchorSunday,
    shiftKind,
    buildEnergyPlan,
    findPreviousShift,
    timeFromDate,
    encodeSwapPayload,
    decodeSwapPayload,
    swapShareUrl,
    swapShareText,
    PRESETS,
    buildRotationShifts,
    buildCustom8hShifts,
    addHoursToTime,
    rotationCycle,
    shiftsToCsv,
    payPeriodsToCsv,
    dueReminders,
  };
}
