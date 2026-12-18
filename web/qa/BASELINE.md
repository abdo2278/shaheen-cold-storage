# UI baseline: screenshots, accessibility and sideways scroll

Recorded by `npm run qa:ui:update` on 2026-12-18 from 756 combinations (admin 23, storekeeper 13, viewer 10 screens × 360x740, 768x1024, 1366x800 × ar/en × light/dark).

`npm run qa:ui` fails on a serious or critical axe violation, and on a page that scrolls sideways, unless it is listed below. This list is known debt, not permission: fix a finding, run `npm run qa:ui:update`, and it disappears from here. A new finding that is not on this list fails the run.

## Accessibility: serious and critical (87)

| Screen | Rule | Impact | First seen | Detail |
| --- | --- | --- | --- | --- |
| account | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 1 node(s), first: .usermenu-btn — Elements must have their visible text as part of their accessible name |
| approvals | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 1 node(s), first: .usermenu-btn — Elements must have their visible text as part of their accessible name |
| audit | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 1 node(s), first: .usermenu-btn — Elements must have their visible text as part of their accessible name |
| backups | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 1 node(s), first: .usermenu-btn — Elements must have their visible text as part of their accessible name |
| batches | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 1 node(s), first: .usermenu-btn — Elements must have their visible text as part of their accessible name |
| chambers | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 1 node(s), first: .usermenu-btn — Elements must have their visible text as part of their accessible name |
| counts | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 1 node(s), first: .usermenu-btn — Elements must have their visible text as part of their accessible name |
| destinations | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 1 node(s), first: .usermenu-btn — Elements must have their visible text as part of their accessible name |
| dispatch › batch | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 1 node(s), first: .usermenu-btn — Elements must have their visible text as part of their accessible name |
| dispatch | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 1 node(s), first: .usermenu-btn — Elements must have their visible text as part of their accessible name |
| gallery | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 1 node(s), first: .usermenu-btn — Elements must have their visible text as part of their accessible name |
| home | `color-contrast` | serious | 1366x800 · en · dark | 1 node(s), first: .home-cta — Elements must meet minimum color contrast ratio thresholds |
| home | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 1 node(s), first: .usermenu-btn — Elements must have their visible text as part of their accessible name |
| import | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 1 node(s), first: .usermenu-btn — Elements must have their visible text as part of their accessible name |
| items | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 1 node(s), first: .usermenu-btn — Elements must have their visible text as part of their accessible name |
| item | `color-contrast` | serious | 1366x800 · ar · dark | 2 node(s), first: section:nth-child(5) > .rdoc-tools > .rdoc-size > select — Elements must meet minimum color contrast ratio thresholds |
| item | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 1 node(s), first: .usermenu-btn — Elements must have their visible text as part of their accessible name |
| movements | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 1 node(s), first: .usermenu-btn — Elements must have their visible text as part of their accessible name |
| outbox | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 1 node(s), first: .usermenu-btn — Elements must have their visible text as part of their accessible name |
| overview | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 1 node(s), first: .usermenu-btn — Elements must have their visible text as part of their accessible name |
| permits | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 1 node(s), first: .usermenu-btn — Elements must have their visible text as part of their accessible name |
| queue | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 1 node(s), first: .usermenu-btn — Elements must have their visible text as part of their accessible name |
| reports › daily | `color-contrast` | serious | 1366x800 · ar · dark | 1 node(s), first: .v — Elements must meet minimum color contrast ratio thresholds |
| reports › daily | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 1 node(s), first: .usermenu-btn — Elements must have their visible text as part of their accessible name |
| reports › expiry | `color-contrast` | serious | 1366x800 · ar · dark | 2 node(s), first: .v — Elements must meet minimum color contrast ratio thresholds |
| reports › expiry | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 1 node(s), first: .usermenu-btn — Elements must have their visible text as part of their accessible name |
| reports › keeper | `color-contrast` | serious | 1366x800 · ar · dark | 1 node(s), first: .v — Elements must meet minimum color contrast ratio thresholds |
| reports › keeper | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 1 node(s), first: .usermenu-btn — Elements must have their visible text as part of their accessible name |
| reports › movements | `color-contrast` | serious | 1366x800 · ar · dark | 1 node(s), first: .v — Elements must meet minimum color contrast ratio thresholds |
| reports › movements | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 1 node(s), first: .usermenu-btn — Elements must have their visible text as part of their accessible name |
| reports › slow | `color-contrast` | serious | 1366x800 · ar · dark | 1 node(s), first: .v — Elements must meet minimum color contrast ratio thresholds |
| reports › slow | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 1 node(s), first: .usermenu-btn — Elements must have their visible text as part of their accessible name |
| reports › stock | `color-contrast` | serious | 1366x800 · ar · dark | 1 node(s), first: .v — Elements must meet minimum color contrast ratio thresholds |
| reports › stock | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 1 node(s), first: .usermenu-btn — Elements must have their visible text as part of their accessible name |
| settings | `label` | critical | 1366x800 · ar · dark | 2 node(s), first: input[type="text"] — Form elements must have labels |
| settings | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 1 node(s), first: .usermenu-btn — Elements must have their visible text as part of their accessible name |
| storekeeper/account | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 1 node(s), first: .usermenu-btn — Elements must have their visible text as part of their accessible name |
| storekeeper/batches | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 1 node(s), first: .usermenu-btn — Elements must have their visible text as part of their accessible name |
| storekeeper/chambers | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 1 node(s), first: .usermenu-btn — Elements must have their visible text as part of their accessible name |
| storekeeper/counts | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 1 node(s), first: .usermenu-btn — Elements must have their visible text as part of their accessible name |
| storekeeper/dispatch › batch | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 1 node(s), first: .usermenu-btn — Elements must have their visible text as part of their accessible name |
| storekeeper/dispatch | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 1 node(s), first: .usermenu-btn — Elements must have their visible text as part of their accessible name |
| storekeeper/home | `color-contrast` | serious | 1366x800 · en · dark | 1 node(s), first: .home-cta — Elements must meet minimum color contrast ratio thresholds |
| storekeeper/home | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 1 node(s), first: .usermenu-btn — Elements must have their visible text as part of their accessible name |
| storekeeper/items | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 1 node(s), first: .usermenu-btn — Elements must have their visible text as part of their accessible name |
| storekeeper/item | `color-contrast` | serious | 1366x800 · ar · dark | 2 node(s), first: section:nth-child(5) > .rdoc-tools > .rdoc-size > select — Elements must meet minimum color contrast ratio thresholds |
| storekeeper/item | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 1 node(s), first: .usermenu-btn — Elements must have their visible text as part of their accessible name |
| storekeeper/outbox | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 1 node(s), first: .usermenu-btn — Elements must have their visible text as part of their accessible name |
| storekeeper/overview | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 1 node(s), first: .usermenu-btn — Elements must have their visible text as part of their accessible name |
| storekeeper/permits | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 1 node(s), first: .usermenu-btn — Elements must have their visible text as part of their accessible name |
| storekeeper/reports › daily | `color-contrast` | serious | 1366x800 · ar · dark | 1 node(s), first: .v — Elements must meet minimum color contrast ratio thresholds |
| storekeeper/reports › daily | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 1 node(s), first: .usermenu-btn — Elements must have their visible text as part of their accessible name |
| storekeeper/reports › expiry | `color-contrast` | serious | 1366x800 · ar · dark | 2 node(s), first: .v — Elements must meet minimum color contrast ratio thresholds |
| storekeeper/reports › expiry | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 1 node(s), first: .usermenu-btn — Elements must have their visible text as part of their accessible name |
| storekeeper/reports › keeper | `color-contrast` | serious | 1366x800 · ar · dark | 1 node(s), first: .v — Elements must meet minimum color contrast ratio thresholds |
| storekeeper/reports › keeper | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 1 node(s), first: .usermenu-btn — Elements must have their visible text as part of their accessible name |
| storekeeper/reports › movements | `color-contrast` | serious | 1366x800 · ar · dark | 1 node(s), first: .v — Elements must meet minimum color contrast ratio thresholds |
| storekeeper/reports › movements | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 1 node(s), first: .usermenu-btn — Elements must have their visible text as part of their accessible name |
| storekeeper/reports › slow | `color-contrast` | serious | 1366x800 · ar · dark | 1 node(s), first: .v — Elements must meet minimum color contrast ratio thresholds |
| storekeeper/reports › slow | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 1 node(s), first: .usermenu-btn — Elements must have their visible text as part of their accessible name |
| storekeeper/reports › stock | `color-contrast` | serious | 1366x800 · ar · dark | 1 node(s), first: .v — Elements must meet minimum color contrast ratio thresholds |
| storekeeper/reports › stock | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 1 node(s), first: .usermenu-btn — Elements must have their visible text as part of their accessible name |
| storekeeper/viewer | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 1 node(s), first: .usermenu-btn — Elements must have their visible text as part of their accessible name |
| users | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 1 node(s), first: .usermenu-btn — Elements must have their visible text as part of their accessible name |
| viewer/account | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 1 node(s), first: .usermenu-btn — Elements must have their visible text as part of their accessible name |
| viewer/batches | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 1 node(s), first: .usermenu-btn — Elements must have their visible text as part of their accessible name |
| viewer/chambers | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 1 node(s), first: .usermenu-btn — Elements must have their visible text as part of their accessible name |
| viewer/home | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 1 node(s), first: .usermenu-btn — Elements must have their visible text as part of their accessible name |
| viewer/items | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 1 node(s), first: .usermenu-btn — Elements must have their visible text as part of their accessible name |
| viewer/item | `color-contrast` | serious | 1366x800 · ar · dark | 2 node(s), first: section:nth-child(5) > .rdoc-tools > .rdoc-size > select — Elements must meet minimum color contrast ratio thresholds |
| viewer/item | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 1 node(s), first: .usermenu-btn — Elements must have their visible text as part of their accessible name |
| viewer/overview | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 1 node(s), first: .usermenu-btn — Elements must have their visible text as part of their accessible name |
| viewer/permits | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 1 node(s), first: .usermenu-btn — Elements must have their visible text as part of their accessible name |
| viewer/reports › daily | `color-contrast` | serious | 1366x800 · ar · dark | 1 node(s), first: .v — Elements must meet minimum color contrast ratio thresholds |
| viewer/reports › daily | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 1 node(s), first: .usermenu-btn — Elements must have their visible text as part of their accessible name |
| viewer/reports › expiry | `color-contrast` | serious | 1366x800 · ar · dark | 2 node(s), first: .v — Elements must meet minimum color contrast ratio thresholds |
| viewer/reports › expiry | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 1 node(s), first: .usermenu-btn — Elements must have their visible text as part of their accessible name |
| viewer/reports › keeper | `color-contrast` | serious | 1366x800 · ar · dark | 1 node(s), first: .v — Elements must meet minimum color contrast ratio thresholds |
| viewer/reports › keeper | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 1 node(s), first: .usermenu-btn — Elements must have their visible text as part of their accessible name |
| viewer/reports › movements | `color-contrast` | serious | 1366x800 · ar · dark | 1 node(s), first: .v — Elements must meet minimum color contrast ratio thresholds |
| viewer/reports › movements | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 1 node(s), first: .usermenu-btn — Elements must have their visible text as part of their accessible name |
| viewer/reports › slow | `color-contrast` | serious | 1366x800 · ar · dark | 1 node(s), first: .v — Elements must meet minimum color contrast ratio thresholds |
| viewer/reports › slow | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 1 node(s), first: .usermenu-btn — Elements must have their visible text as part of their accessible name |
| viewer/reports › stock | `color-contrast` | serious | 1366x800 · ar · dark | 1 node(s), first: .v — Elements must meet minimum color contrast ratio thresholds |
| viewer/reports › stock | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 1 node(s), first: .usermenu-btn — Elements must have their visible text as part of their accessible name |
| viewer/viewer | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 1 node(s), first: .usermenu-btn — Elements must have their visible text as part of their accessible name |
| viewer | `label-content-name-mismatch` | serious | 1366x800 · en · dark | 1 node(s), first: .usermenu-btn — Elements must have their visible text as part of their accessible name |

## Page scrolls sideways (0)

None recorded.

## Not covered yet

- Only the mock mode (`?mock=1`) is walked: real data, real empty states and the sign-in screen are not.
- Only the top of each screen is asserted; dialogs, the More sheet and the print previews are not opened.
- Colour contrast on the printed sheets (print.css) is not measured.
