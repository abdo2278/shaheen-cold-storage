# UI baseline: screenshots, accessibility and sideways scroll

Recorded by `npm run qa:ui:update` on 2026-12-18 from 720 combinations (admin 22, storekeeper 12, viewer 9 screens × 360x740, 768x1024, 1366x800 × ar/en × light/dark).

`npm run qa:ui` fails on a serious or critical axe violation, and on a page that scrolls sideways, unless it is listed below. This list is known debt, not permission: fix a finding, run `npm run qa:ui:update`, and it disappears from here. A new finding that is not on this list fails the run.

## Accessibility: serious and critical (0)

None recorded.

## Page scrolls sideways (0)

None recorded.

## Not covered yet

- Only the mock mode (`?mock=1`) is walked: real data, real empty states and the sign-in screen are not.
- Only the top of each screen is asserted; dialogs, the More sheet and the print previews are not opened.
- Colour contrast on the printed sheets (print.css) is not measured.
