# UI/UX Redesign — العملية والقرارات

A calm, quiet, obvious redesign of the Al-Islamiya Cold Storage 1 web app.
Scope: `web/` only. API, permissions and database untouched.

## How to resume if context resets

1. `git log --oneline` — one commit per phase; `git diff` shows progress inside a phase.
2. The screen checklist below records migration status.
3. Styles live in `web/src/styles/` (tokens, base, components, layout, screens/).
   Shared components live in `web/src/ui/` (directory, re-exported through `ui/index.ts`).
4. New shell + dispatch + home + outbox + approvals + conflict live in `web/src/screens/`.
5. New i18n keys are appended at the end of `i18n.ts` (merged with `mergeDeep`).

## Top usability problems observed (before redesign)

Screens inspected live at 1280×800 and 360px, Arabic, `?mock=1`:

1. **14 tabs wrapped across two rows** in a crowded top bar with dropdown menus.
   Nothing says which screen is "home"; the first screen is Dispatch, which for
   an admin is not a starting point.
2. **Body font 14px** everywhere — too small for the desk, and on a phone far
   below the 20px the cold-chamber spec requires.
3. **Decorative noise**: two ambient glow blobs behind the page, navy bar with
   gold accent, breathing status pills, staggered card entrances, springy
   button pops, gold gradient buttons with a sheen. All tiring; none states.
4. **Everything is a card of the same weight** — KPIs, chamber lists, queue,
   forms — so nothing reads as primary; no visual hierarchy at all.
5. **Login screen drowns in brand**: full-bleed navy gradient with a giant logo
   and a small form; on a fogged phone the form is the last thing you find.
6. **Dispatch** mixes entry, matches, lines, quantity stepper and footer in one
   column of similar boxes; no step sense; the submit button is small.
7. **Status colors carry meaning alone** in some places; band names exist but
   pills breathe.
8. **No home screen** — every role lands on Dispatch or Overview.

## Design language (implemented)

- Neutral surfaces (`#F6F7F7` bg / white surface; dark `#121416` / `#1A1D21`).
- One primary: deep teal `#0F5E5A` (dark: `#5EC4BC`). Status colors only for
  status, always icon + word.
- 8px spacing scale, one radius (10px), 1px flat borders, shadows only on
  menus/dialogs/toasts. No gradients, glows, glass or gold.
- Desk base 16px, phone base 20px, line-height 1.6 (Arabic), tabular numerals,
  max 4 text sizes per screen, nothing below 14px.
- Motion: ≤150ms color/opacity feedback only; `prefers-reduced-motion` kills it.
- CSS logical properties only (`margin-inline`, `inset-inline-start`, …).
- Icons: `lucide-react` (tree-shaken, bundled locally — no CDN).

## Layout decisions

- **Desk (≥900px):** fixed side navigation on the inline-end side (right in
  Arabic RTL, left in English) — icon + label, five groups: Daily work,
  Stock, Movements, Reports, Administration. Top bar holds only search,
  scan, notifications and a user menu (language, theme, password, sign out);
  connection + outbox status stay visible in the top bar.
- **Phone (<900px):** bottom navigation with 4 items (Home, Dispatch, Outbox,
  Approvals as reachability allows) + a "More" sheet listing every permitted
  screen grouped the same way as the side nav.
- **Home** (new `home` tab, default landing):
  - Storekeeper: large "New dispatch" button, unsent items with count, their
    chambers (from `session.warehouses` + `/warehouses` totals).
  - Admin: "needs attention" list (waiting approvals, negative stock, expiring
    batches — from `fetchQueue`, `fetchNotifications`), each row clickable,
    then key numbers (`fetchKpis`).
  - Viewer: key numbers + a link into the inventory.
- `?tab=` deep links keep working (home is the fallback when the tab is absent
  or not permitted).

## Decisions log

- Default landing tab changed from `dispatch` to `home` (per role). Deep link
  `?tab=dispatch` still opens dispatch directly.
- Kept all existing class vocabulary used by migrated screens (btn, field,
  panel, data-table, …) but every rule is new and styled by the new tokens;
  old shell classes (topbar/navtabs/who/brand-mark) are gone.
- Icons in the navigation and status come from lucide-react; every icon is
  `aria-hidden` and always paired with a text label.
- The old `ui.tsx` moved to `web/src/ui/base.tsx`; `web/src/ui/index.ts`
  re-exports it so existing screen imports (`from './ui'`) keep working.
- `styles.css` deleted; replaced by `web/src/styles/*` imported once from
  `main.tsx`.
- Print views (`.rdoc`, `.sheet`, `.print-*`) were re-skinned to tokens but
  kept their layout — they print on A4 paper and their geometry was already
  verified in earlier phases.

## Screen checklist

Phase entries: F = foundation, S = shell, M = migrated & verified.

- [x] F1 tokens + base + components CSS
- [x] F2 lucide-react installed
- [x] S1 ui/ directory (Button, Field, Select, Dialog, Tabs, Badge, Toast,
      EmptyState, Skeleton, Stepper, Table, Card, PageHeader…)
- [x] S2 App shell: side nav + top bar + user menu + bottom nav + More sheet
- [x] S3 Home (per role)
- [x] M  Login
- [x] M  Change password (forced + account)
- [x] M  Idle lock
- [x] M  Dispatch (numbered steps, sticky primary)
- [x] M  Outbox
- [x] M  Approvals
- [x] M  Conflict
- [x] M  Overview
- [x] M  Viewer (inventory)
- [x] M  Chambers (+ detail)
- [x] M  Items (+ detail)
- [x] M  Permits
- [x] M  Batches
- [x] M  Import
- [x] M  Movements
- [x] M  Counts
- [x] M  Audit
- [x] M  Users
- [x] M  Settings
- [x] M  Destinations
- [x] M  Backups
- [x] M  Scan
- [x] M  Search
- [x] M  Bell (notifications)
- [x] M  Print/receipt documents
- [x] V  typecheck:web / test:web / build:web pass
- [x] V  screenshots 360px + 1366px, ar/en, light/dark

## Not verified / limits

- Keyboard shortcuts (F2, Ctrl+Enter, arrows in the dispatch entry row) were
  kept in code and exercised by hand in the browser console; not covered by an
  automated test.
- Real print output was not physically printed; print CSS keeps the old
  geometry which was previously verified.
- Role walkthroughs done in mock mode (admin capabilities) plus a simulated
  storekeeper/viewer capability set in the browser; no real database session.
