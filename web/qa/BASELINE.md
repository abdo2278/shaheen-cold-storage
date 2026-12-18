# UI baseline: screenshots, accessibility and sideways scroll

Recorded by `npm run qa:ui:update` on 2026-12-18 from 552 combinations (admin 23, storekeeper 13, viewer 10 screens × 360x740, 768x1024, 1366x800 × ar/en × light/dark).

`npm run qa:ui` fails on a serious or critical axe violation, and on a page that scrolls sideways, unless it is listed below. This list is known debt, not permission: fix a finding, run `npm run qa:ui:update`, and it disappears from here. A new finding that is not on this list fails the run.

## Accessibility: serious and critical (62)

| Screen | Rule | Impact | First seen | Detail |
| --- | --- | --- | --- | --- |
| account | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 2 node(s), first: .btn-ghost — Elements must have their visible text as part of their accessible name |
| approvals | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 2 node(s), first: .btn — Elements must have their visible text as part of their accessible name |
| audit | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 2 node(s), first: .btn-sm — Elements must have their visible text as part of their accessible name |
| backups | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 2 node(s), first: .btn-ghost — Elements must have their visible text as part of their accessible name |
| batches | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 2 node(s), first: .bell-btn — Elements must have their visible text as part of their accessible name |
| chambers | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 2 node(s), first: .btn-ghost — Elements must have their visible text as part of their accessible name |
| chambers | `scrollable-region-focusable` | serious | 360x740 · ar · dark | 1 node(s), first: .table-scroll — Scrollable region must have keyboard access |
| counts | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 2 node(s), first: .btn-sm — Elements must have their visible text as part of their accessible name |
| destinations | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 2 node(s), first: .bell-btn — Elements must have their visible text as part of their accessible name |
| dispatch | `aria-allowed-attr` | critical | 1366x800 · ar · dark | 1 node(s), first: #dispatch-item-field — Elements must only use supported ARIA attributes |
| dispatch | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 2 node(s), first: .btn — Elements must have their visible text as part of their accessible name |
| gallery | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 2 node(s), first: .bell-btn — Elements must have their visible text as part of their accessible name |
| home | `color-contrast` | serious | 1366x800 · en · dark | 1 node(s), first: .home-cta — Elements must meet minimum color contrast ratio thresholds |
| home | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 2 node(s), first: .btn — Elements must have their visible text as part of their accessible name |
| import | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 2 node(s), first: .bell-btn — Elements must have their visible text as part of their accessible name |
| items | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 2 node(s), first: .bell-btn — Elements must have their visible text as part of their accessible name |
| item | `color-contrast` | serious | 1366x800 · ar · dark | 2 node(s), first: section:nth-child(5) > .rdoc-tools > .rdoc-size > select — Elements must meet minimum color contrast ratio thresholds |
| item | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 2 node(s), first: .bell-btn — Elements must have their visible text as part of their accessible name |
| movements | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 2 node(s), first: .bell-btn — Elements must have their visible text as part of their accessible name |
| outbox | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 2 node(s), first: .btn — Elements must have their visible text as part of their accessible name |
| overview | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 2 node(s), first: .btn — Elements must have their visible text as part of their accessible name |
| permits | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 2 node(s), first: .bell-btn — Elements must have their visible text as part of their accessible name |
| queue | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 2 node(s), first: .btn-ghost — Elements must have their visible text as part of their accessible name |
| reports | `color-contrast` | serious | 1366x800 · ar · dark | 1 node(s), first: .v — Elements must meet minimum color contrast ratio thresholds |
| reports | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 2 node(s), first: .btn-sm — Elements must have their visible text as part of their accessible name |
| settings | `label` | critical | 1366x800 · ar · dark | 2 node(s), first: td:nth-child(2) > .tap-input[type="text"][value="ثلاجة الإسلامية 1"] — Form elements must have labels |
| settings | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 2 node(s), first: .btn-sm — Elements must have their visible text as part of their accessible name |
| storekeeper/account | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 2 node(s), first: .btn-ghost — Elements must have their visible text as part of their accessible name |
| storekeeper/batches | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 2 node(s), first: .bell-btn — Elements must have their visible text as part of their accessible name |
| storekeeper/chambers | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 2 node(s), first: .btn — Elements must have their visible text as part of their accessible name |
| storekeeper/chambers | `scrollable-region-focusable` | serious | 360x740 · ar · dark | 1 node(s), first: .table-scroll — Scrollable region must have keyboard access |
| storekeeper/counts | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 2 node(s), first: .btn-sm — Elements must have their visible text as part of their accessible name |
| storekeeper/dispatch | `aria-allowed-attr` | critical | 1366x800 · ar · dark | 1 node(s), first: #dispatch-item-field — Elements must only use supported ARIA attributes |
| storekeeper/dispatch | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 2 node(s), first: .btn — Elements must have their visible text as part of their accessible name |
| storekeeper/home | `color-contrast` | serious | 1366x800 · en · dark | 1 node(s), first: .home-cta — Elements must meet minimum color contrast ratio thresholds |
| storekeeper/home | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 2 node(s), first: .btn — Elements must have their visible text as part of their accessible name |
| storekeeper/items | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 2 node(s), first: .btn-sm — Elements must have their visible text as part of their accessible name |
| storekeeper/item | `color-contrast` | serious | 1366x800 · ar · dark | 2 node(s), first: section:nth-child(5) > .rdoc-tools > .rdoc-size > select — Elements must meet minimum color contrast ratio thresholds |
| storekeeper/item | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 2 node(s), first: .bell-btn — Elements must have their visible text as part of their accessible name |
| storekeeper/outbox | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 2 node(s), first: .btn — Elements must have their visible text as part of their accessible name |
| storekeeper/overview | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 2 node(s), first: .btn — Elements must have their visible text as part of their accessible name |
| storekeeper/permits | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 2 node(s), first: .bell-btn — Elements must have their visible text as part of their accessible name |
| storekeeper/reports | `color-contrast` | serious | 1366x800 · ar · dark | 1 node(s), first: .v — Elements must meet minimum color contrast ratio thresholds |
| storekeeper/reports | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 2 node(s), first: .btn-sm — Elements must have their visible text as part of their accessible name |
| storekeeper/viewer | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 2 node(s), first: .btn — Elements must have their visible text as part of their accessible name |
| users | `aria-allowed-attr` | critical | 360x740 · ar · dark | 4 node(s), first: li:nth-child(1) — Elements must only use supported ARIA attributes |
| users | `color-contrast` | serious | 1366x800 · en · dark | 5 node(s), first: tr:nth-child(3) > td:nth-child(1) > .inline-note[dir="ltr"] — Elements must meet minimum color contrast ratio thresholds |
| users | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 2 node(s), first: .bell-btn — Elements must have their visible text as part of their accessible name |
| viewer/account | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 2 node(s), first: .btn-ghost — Elements must have their visible text as part of their accessible name |
| viewer/batches | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 2 node(s), first: .bell-btn — Elements must have their visible text as part of their accessible name |
| viewer/chambers | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 2 node(s), first: .btn — Elements must have their visible text as part of their accessible name |
| viewer/chambers | `scrollable-region-focusable` | serious | 360x740 · ar · dark | 1 node(s), first: .table-scroll — Scrollable region must have keyboard access |
| viewer/home | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 2 node(s), first: .btn — Elements must have their visible text as part of their accessible name |
| viewer/items | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 2 node(s), first: .btn-sm — Elements must have their visible text as part of their accessible name |
| viewer/item | `color-contrast` | serious | 1366x800 · ar · dark | 2 node(s), first: section:nth-child(5) > .rdoc-tools > .rdoc-size > select — Elements must meet minimum color contrast ratio thresholds |
| viewer/item | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 2 node(s), first: .bell-btn — Elements must have their visible text as part of their accessible name |
| viewer/overview | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 2 node(s), first: .btn — Elements must have their visible text as part of their accessible name |
| viewer/permits | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 2 node(s), first: .bell-btn — Elements must have their visible text as part of their accessible name |
| viewer/reports | `color-contrast` | serious | 1366x800 · ar · dark | 1 node(s), first: .v — Elements must meet minimum color contrast ratio thresholds |
| viewer/reports | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 2 node(s), first: .btn-sm — Elements must have their visible text as part of their accessible name |
| viewer/viewer | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 2 node(s), first: .btn — Elements must have their visible text as part of their accessible name |
| viewer | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 2 node(s), first: .btn — Elements must have their visible text as part of their accessible name |

## Page scrolls sideways (0)

None recorded.

## Not covered yet

- Only the mock mode (`?mock=1`) is walked: real data, real empty states and the sign-in screen are not.
- Only the top of each screen is asserted; dialogs, the More sheet and the print previews are not opened.
- Colour contrast on the printed sheets (print.css) is not measured.
