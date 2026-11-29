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
- Sections 2–4 are nav tabs that show “Coming soon”

## File structure

```
/workspace/shift-app/
  index.html      # shell, dialogs, nav
  styles.css      # dark theme, mobile layout
  app.js          # calendar, shifts, rotations, backup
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
- `settings` is an empty reserved object so later sections can add preferences without a messy migration.

### How sections 2–4 should read shifts

Treat `data.shifts` as the source of truth. Helper rules already used in `app.js`:

- A shift occupies `date` from `start` until `end`. If `overnight`, it ends on the next local calendar day.
- Duration in minutes: `endMinutes - startMinutes`, adding 24 hours when overnight.
- Upcoming / “happening today” queries should include an overnight shift from yesterday if it has not ended yet.

Suggested additions later (do not invent them in stored data until the feature ships):

- **Section 2 (energy):** `settings.sleepTargetHours`, `settings.caffeineCutoffHoursBeforeStart`, and optional `energyPlans` keyed by `shift.id` or date.
- **Section 3 (pay):** `settings.hourlyRate`, `settings.overtimeAfterHours`, `settings.overtimeMultiplier`. Hours can be derived from each shift’s duration; allow manual adjustments later.
- **Section 4 (swap):** will need identities and a backend; until then, a local “offer this shift” flag could hang off `shift.id`.

## Next steps

1. **Section 2 — Energy plan:** given a shift (especially nights / quick turnarounds), suggest a sleep window, meal times, and a caffeine cutoff.
2. **Section 3 — Hours & pay:** sum hours from the calendar, flag overtime, estimate pay from user-entered rates.
3. **Section 4 — Shift swap:** start local/manual (share a shift summary); real coworker swapping needs accounts later.
4. Monetization only after the core loop is useful (likely a cheap subscription once energy + pay are in).
5. Optional quality upgrades: mid-week start preference, notifications, cloud sync. Stay small.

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

After checkout, Stripe redirects to `https://ascillinois.github.io/shiftwise/?upgraded=1`. Pro features are not built yet, so that return does not unlock anything.

Stripe Tax was not enabled on these test products or links. Add tax later if you collect sales tax, VAT, or GST.
