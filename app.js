/* ShiftWise v1 — calendar & rotations. Data lives in localStorage. */
/* TEST-mode Stripe Payment Links (ShiftWise sandbox). Swap to live links after account activation. See NOTES.md. */
const PAYMENT_LINKS = {
  proMonthly: "https://buy.stripe.com/test_5kQdR9g68693gZR8il4ko00", // Pro $4/month (TEST)
  proYearly: "https://buy.stripe.com/test_4gMbJ1bPSeFzaBtaqt4ko01", // Pro $29/year (TEST)
  lifetime: "https://buy.stripe.com/test_5kQbJ14nq7d76ldcyB4ko02", // Lifetime $12 (TEST)
};
const STORAGE_KEY = "shiftwise-data-v1";
const COLORS = ["#e8a54b", "#6b8cff", "#5ecf9a", "#e07070", "#c48b6a", "#c989e5"];
const PRESETS = {
  "4-4": { cycle: ["on", "on", "on", "on", "off", "off", "off", "off"] },
  "2-2-4": { cycle: ["day", "day", "night", "night", "off", "off", "off", "off"] },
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

function defaultData() {
  return { version: 1, settings: {}, shifts: [] };
}

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultData();
    const data = JSON.parse(raw);
    if (!data || !Array.isArray(data.shifts)) return defaultData();
    return { version: 1, settings: data.settings || {}, shifts: data.shifts };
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
let data = load();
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
  const shift = {
    id,
    date: form.date.value,
    start: form.start.value,
    end: form.end.value,
    overnight: form.overnight.checked || timeToMin(form.end.value) <= timeToMin(form.start.value),
    label: (form.label.value || "Shift").trim(),
    color: form.color.value || COLORS[0],
  };
  const idx = data.shifts.findIndex((s) => s.id === id);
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

/* ---------- rotations ---------- */
function rotationCycle(preset, onDays, offDays) {
  if (preset === "custom") {
    return Array(Math.max(1, onDays)).fill("on").concat(Array(Math.max(1, offDays)).fill("off"));
  }
  return (PRESETS[preset] || PRESETS["4-4"]).cycle;
}

function buildRotationShifts(opts) {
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
    let label, color, startT, endT;
    if (step === "day" || (step === "on" && opts.onType === "day")) {
      label = opts.preset === "2-2-4" ? "Day" : opts.onLabel || "Day";
      color = COLORS[0];
      startT = opts.preset === "2-2-4" ? opts.dayStart : opts.onStart;
      endT = opts.preset === "2-2-4" ? opts.dayEnd : opts.onEnd;
    } else if (step === "night" || (step === "on" && opts.onType === "night")) {
      label = opts.preset === "2-2-4" ? "Night" : opts.onLabel || "Night";
      color = COLORS[1];
      startT = opts.preset === "2-2-4" ? opts.nightStart : opts.onStart;
      endT = opts.preset === "2-2-4" ? opts.nightEnd : opts.onEnd;
    } else {
      continue;
    }
    created.push({
      id: uid(),
      date: iso,
      start: startT,
      end: endT,
      overnight: timeToMin(endT) <= timeToMin(startT),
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
  };
}

function syncRotationFields() {
  const preset = $("#rotation-preset").value;
  $("#custom-counts").hidden = preset !== "custom";
  $("#dual-shift-fields").hidden = preset !== "2-2-4";
  $("#single-shift-fields").hidden = preset === "2-2-4";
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
function exportBackup() {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `shiftwise-backup-${todayIso}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
  toast("Backup downloaded");
}

function isValidBackup(obj) {
  return (
    obj &&
    typeof obj === "object" &&
    Array.isArray(obj.shifts) &&
    obj.shifts.every((s) => s && typeof s.date === "string" && typeof s.start === "string" && typeof s.end === "string")
  );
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
      if (!confirm(`Replace all current shifts with this backup (${obj.shifts.length} shifts)?`)) return;
      data = {
        version: 1,
        settings: obj.settings && typeof obj.settings === "object" ? obj.settings : {},
        shifts: obj.shifts.map((s) => ({
          id: s.id || uid(),
          date: s.date,
          start: s.start,
          end: s.end,
          overnight: !!s.overnight || timeToMin(s.end) <= timeToMin(s.start),
          label: (s.label || "Shift").toString().slice(0, 40),
          color: COLORS.includes(s.color) || /^#[0-9a-fA-F]{6}$/.test(s.color || "") ? s.color : COLORS[0],
          source: s.source,
        })),
      };
      save(data);
      render();
      toast("Backup restored");
    } catch {
      toast("Could not read that file");
    }
  };
  reader.readAsText(file);
}

/* ---------- nav, menu, toast, sw ---------- */
function showView(name) {
  const allowed = ["calendar", "energy", "pay", "swap", "pricing"];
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
  const startView = (location.hash || "#calendar").slice(1);
  showView(["calendar", "energy", "pay", "swap", "pricing"].includes(startView) ? startView : "calendar");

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

  $("#rotation-preset").addEventListener("change", syncRotationFields);
  $("#on-type").addEventListener("change", applyOnTypeDefaults);
  $("#rotation-form").addEventListener("input", updateRotationSummary);
  $("#rotation-form").addEventListener("submit", generateRotation);
  $("#btn-rotation-cancel").addEventListener("click", () => $("#rotation-dialog").close());

  render();

  if (new URLSearchParams(location.search).get("upgraded") === "1") {
    toast("Thanks. Pro features are still being built, so nothing new is unlocked yet.");
  }

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js", { scope: "./" }).catch(() => {});
    });
  }
}

init();
