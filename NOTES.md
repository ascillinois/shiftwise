# ShiftWise — build notes

Working name: **ShiftWise** (placeholder). This is a personal shift-worker tool, unrelated to any employer or security company.

## What step 1 includes

A mobile-first Progressive Web App (plain HTML/CSS/vanilla JS, no build step, no frameworks). Data is stored in `localStorage`. The app is installable via `manifest.json` and a small service worker.

Built now:

- Base shell: dark night-friendly theme, bottom nav, installable PWA
- **Section 1 — Shift calendar & rotation tracker**
  - Add / edit / delete shifts (date, start, end, label, color)
  - Overnight shifts that cross midnight (shown on the start date, with a muted “ends” mark on the next day)
  - Month calendar + upcoming-shifts list
  - Rotation generator (4 on / 4 off, 2 days / 2 nights / 4 off, 5 on / 2 off, 4 on / 3 off, or custom on/off counts) for N weeks
  - JSON export / import backup
- **Section 2 — Energy plan** and **Section 3 — Hours & pay** and **Section 4 — Shift swap** are built (Pro preview).

## File structure

```
/workspace/shift-app/
  index.html      # shell, dialogs, nav
  styles.css      # dark theme, mobile layout
  app.js          # calendar, shifts, rotations, backup, pay, energy, swap
  manifest.json   # PWA manifest
  sw.js           # cache-first app-shell service worker
  icon.svg
  icon-192.png
  icon-512.png
  NOTES.md        # this file
```

Serve from this folder (`python3 -m http.server`) so relative PWA paths resolve.

## Data model

Storage key: `shiftwise-data-v1`

```json
{
  "version": 1,
  "settings": {},
  "shifts": [
    {
      "id": "uuid",
      "date": "YYYY-MM-DD",
      "start": "HH:MM",
      "end": "HH:MM",
      "overnight": true,
      "label": "Night",
      "color": "#6b8cff",
      "source": "rotation"
    }
  ]
}
```

- `date` is the calendar day the shift **starts**, in the device’s local timezone. Never stored as a UTC timestamp.
- `start` / `end` are 24-hour `HH:MM` strings.
- `overnight` is true when the shift crosses midnight (also inferred when `end` is earlier than or equal to `start`; equal times are treated as 24 hours).
- `source` is optional (`"rotation"` when generated). It does not affect reads.
- `settings` holds pay-tracker preferences once the user saves them:
  - `hourlyRate`, `overtimeAfterHours` (weekly, default 40), `dailyOvertimeAfter` (`""` / `8` / `12`), `overtimeMultiplier` (default 1.5)
  - optional `nightDifferential` ($/hour), `nightStart` (default 22:00), `nightEnd` (default 06:00)
  - `payPeriod` (`weekly` / `biweekly`), `payPeriodStart` (anchor date)
- A Pro flag is stored separately in `localStorage` key `shiftwise-pro` (`"1"`), set only after `/api/verify` confirms a paid Stripe Checkout Session from `?session_id=`. `?upgraded=1` alone does not unlock Pro.

### How sections 2–4 should read shifts

Treat `data.shifts` as the source of truth. Helper rules already used in `app.js`:

- A shift occupies `date` from `start` until `end`. If `overnight`, it ends on the next local calendar day.
- Duration in minutes: `endMinutes - startMinutes`, adding 24 hours when overnight.
- Upcoming / “happening today” queries should include an overnight shift from yesterday if it has not ended yet.

Suggested additions later (do not invent them in stored data until the feature ships):

- **Section 2 (energy):** shipped. `settings.sleepTargetHours` (default 7.5) and `settings.commuteMinutes`. Plans are rule-based from upcoming shifts (sleep window, nap before nights, caffeine cutoff 6 hours before planned sleep, light tips, and day↔night transition advice).
- **Section 3 (pay):** shipped. Hours come from each shift’s duration; overtime is weekly (default over 40h) with optional daily OT; night hours use the configured window (default 10pm–6am). Overnight shifts are attributed to their start date. Manual punch adjustments can come later.
- **Section 4 (swap):** shipped local-first. `shift.offered` marks a swap offer; `swapLog` stores offered/accepted/completed entries. Share links use `?swap=` (base64url JSON) plus `#swap`. Team sync is still coming with the Team plan.

## Next steps

1. Monetization: Pro features are in preview until Stripe live links replace the test checkout.
2. Team plan: shared schedules and live coworker swap sync.
3. Optional quality upgrades: mid-week start preference, notifications, cloud sync. Stay small.

## Limitations (step 1)

- Data stays on this device. Switching phones requires Export / Import.
- No accounts, sync, or multi-user features.
- Rotations place one shift per calendar day. Overlapping existing dates are skipped unless “Overwrite” is checked.
- A generated set is not a linked series; editing one day does not update the rest of the pattern.
- The week grid starts on Sunday.
- No push notifications or time-clock punches yet.


## Hosting path

The live site is meant to be served from GitHub Pages at `/shiftwise/` (for example `https://ascillinois.github.io/shiftwise/`). Asset links, the web manifest `start_url` / `scope`, and the service worker are all relative (`./`) so they work both at that path and when the folder is served from `/` locally. A `.nojekyll` file is included so Pages does not process the site as a Jekyll project.

## Payments (TEST mode)

Checkout buttons in `app.js` (`PAYMENT_LINKS`) open Stripe Payment Links in a new tab. These links are **TEST mode** on the ShiftWise sandbox account (`acct_1Uh4H7DIiKnlPqPD`). They will not take real payments. After the Stripe account is activated, create live Payment Links and replace the test URLs below.

```js
const PAYMENT_LINKS = {
  proMonthly: "https://buy.stripe.com/test_5kQdR9g68693gZR8il4ko00", // $4/month
  proYearly: "https://buy.stripe.com/test_4gMbJ1bPSeFzaBtaqt4ko01",  // $29/year
  lifetime: "https://buy.stripe.com/test_5kQbJ14nq7d76ldcyB4ko02",  // $12 one-time
};
```

If a link is empty, the button still shows “Payments launching soon” and does not charge. Team ($3/worker/month) stays “Coming soon.” Do not put secret Stripe keys in this frontend.

Sandbox catalog (test mode only):

- Product **ShiftWise Pro** `prod_ViXKS9xZ6tvLlO`
  - Monthly $4: `price_1Uh6FnDIiKnlPqPDlaBcjIpw` — Payment Link `plink_1Uh6FsDIiKnlPqPDsE7rPMW9`
  - Yearly $29: `price_1Uh6FoDIiKnlPqPDw7hdzA7U` — Payment Link `plink_1Uh6FvDIiKnlPqPDIBzVgudc`
- Product **ShiftWise Pro Lifetime** `prod_ViXKmCDmgpyxRS`
  - One-time $12: `price_1Uh6FpDIiKnlPqPD2TqLgT6f` — Payment Link `plink_1Uh6FwDIiKnlPqPDnt3lwmQh`

After checkout, Stripe should redirect to `https://ascillinois.github.io/shiftwise/?upgraded=1&session_id={CHECKOUT_SESSION_ID}`. The app unlocks Pro only when `https://shiftwise-api.vercel.app/api/verify?session_id=` reports `{ paid: true }` for that session (Stripe `checkout.sessions.retrieve` on the ShiftWise API). `?upgraded=1` alone no longer unlocks. The verify function needs `STRIPE_SECRET_KEY` (test or restricted key with Checkout Session read access) in Vercel env. Pro tools still work as a preview without the flag. First-run onboarding (shift length, template, optional rate) is skippable and stored in `shiftwise-onboarded`. Theme is `system` / `light` / `dark` in `shiftwise-theme`, and follows the system by default. Service worker cache name is `shiftwise-v9`.

## Settings, templates, and extras

The Settings & data screen (from the ⋯ menu) has JSON backup/restore of all `shiftwise-*` localStorage keys (legacy shift-only backups still import), CSV downloads for shifts and pay periods, an Add to Home Screen button (`beforeinstallprompt`, with an iOS Share hint), and optional shift reminders (8:00 PM the night before and 1 hour before a shift). Reminders use the Notification API and `registration.showNotification` via the service worker; they work best when the app is open or installed, and background delivery is not guaranteed.

Rotation templates (one-tap in the rotation dialog): 4 on / 4 off, DuPont (28-day: 4 nights, 3 off, 3 days, 1 off, 3 nights, 3 off, 4 days, 7 off), Pitman 2-2-3 (14-day: 2 on, 2 off, 3 on, 2 off, 2 on, 3 off), 24/48 (24-hour shifts), fixed 8-hour 5-on-2-off Day (7a–3p) / Swing (3p–11p) / Grave (11p–7a), a weekly 8h Day→Swing→Grave rotation, and Custom 8-hour (choose weekdays, start time with end auto +8h, optional rotate every N weeks). The add-shift dialog includes 8h Day, 8h Swing, and 8h Grave presets. Pay periods can store an actual gross/net paycheck and flag an underpayment when the estimate is more than $5 above the entered gross.


Stripe Tax was not enabled on these test products or links. Add tax later if you collect sales tax, VAT, or GST.
