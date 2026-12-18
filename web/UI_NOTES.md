# UI notes

Working notes for the interface: how the visual check runs, and the decisions
taken where a brief left a choice open. Product decisions live in the plan and
in `REDESIGN_NOTES.md`; this file is about the tooling around the screens.

## The visual and accessibility check

`web/qa` walks every screen the shell can open, at three widths, in both
languages, in both skins, and for each combination it takes a full-page
screenshot, runs axe, and checks that the page does not scroll sideways.

```powershell
npm run qa:ui           # check the app against the recorded baseline
npm run qa:ui:update    # rewrite the screenshots and the baseline
npm run qa:ui -- --grep permits    # one screen while working on it
```

Both scripts call `web/qa/run.mjs`, which starts Playwright with
`web/playwright.config.ts`. Playwright starts the Vite dev server itself (the
same command as `npm run dev:web`) and the app runs in mock mode (`?mock=1`), so
the suite needs no database, no API and no sign-in.

What it walks:

- every screen in `web/src/nav.ts`, for the admin capability set, and for the
  storekeeper and viewer sets (`web/qa/screens.ts` mirrors `NAV_ENTRIES` in
  `App.tsx` and the role matrix in `src/lib/capabilities.ts`);
- 360x740, 768x1024 and 1366x800;
- Arabic and English, light and dark skin.

That is 540 combinations (22 admin screens, 13 storekeeper, 10 viewer).

For each one:

- a full-page screenshot into `web/qa/screenshots/<screen>-<width>-<lang>-<skin>.png`;
- axe with every rule enabled, failing on `serious` and `critical` impact;
- a sideways-scroll check: `document.documentElement.scrollWidth` may not exceed
  `window.innerWidth`, and any element that sticks out of the viewport outside a
  deliberate scroll container is named in the failure.

A deliberate scroll container is an element whose computed `overflow-x` is
`auto` or `scroll` (that is what `.table-scroll` is), or any element marked
`data-qa-scroll`. Content that is meant to be wider than the phone lives in one
of those; everything else must fit.

### The baseline

The first run is the baseline. `npm run qa:ui:update` writes what it found to
`web/qa/baseline.json` (the file the suite reads back) and `web/qa/BASELINE.md`
(the same list for a person). `npm run qa:ui` then fails only on a finding that
is not in that list, so today's debt is written down rather than fixed in the
same change, and a regression fails the run.

The list is known debt, not permission: fix a finding, run `qa:ui:update`, and
it leaves both files.

### What it does not cover

- Only mock mode: real data, real empty states and the sign-in screen are not
  walked.
- Only the top of each screen: dialogs, the More sheet, the scan screen and the
  printed documents are not opened.
- No colour-contrast measurement of the print sheets (`print.css`).

## Decisions taken while building it

- **The dependencies and the two npm scripts live in the root `package.json`.**
  The repository has one `package.json` and the web app builds through it, so a
  second manifest under `web/` would have split the install. All the QA code,
  the config and the output stay under `web/`.
- **`web/playwright.config.ts`, not the repository root.** The config sits with
  the app it tests; the `webServer` command still runs from the repository root
  because `web/vite.config.ts` sets `root: 'web'` relative to the working
  directory.
- **Screenshots are not committed** (`web/qa/screenshots/` is in `.gitignore`).
  They are evidence on the machine that ran them; 540 full-page PNGs would add
  roughly 100 MB to a public repository. `baseline.json` and `BASELINE.md` are
  committed, because they are the part that makes the suite mean something.
- **`run.mjs` between the npm script and Playwright**, so the same script works
  in PowerShell and in a POSIX shell (`QA_UI_UPDATE=1 …` is not a thing in
  PowerShell).
- **A role in the screenshot name for the two non-admin roles**
  (`storekeeper-home-360x740-ar-light.png`): the brief's pattern has no room for
  the role, and a storekeeper's Home would otherwise overwrite the admin's.
- **The baseline is keyed by screen and rule for axe, and by screen and width
  for a sideways scroll.** A contrast defect is one defect wherever it shows; a
  sideways scroll is a property of a width.
- **`?mock=1&role=storekeeper|viewer` in `web/src/api.ts`.** The mock always
  answered as an admin, so the storekeeper and viewer screens could not be
  opened without a database. The mock now reads a role from the query string and
  answers with that role's capability set (copied from `src/lib/capabilities.ts`)
  and one chamber. Only the mock branch changed; `me()` still asks the server in
  the real app.
- **A mock for the item detail screen.** `fetchItemOverview` had no fixture, so
  `?tab=item` called the real API, got a 500 and drew the error state. It now
  answers from a fixture shaped like the server's response, so the screen can be
  screenshotted and read by axe. Mock branch only.
- **The suite fails when a deep link silently lands on Home.** The shell falls
  back to Home for a tab the role may not open, which would make a wrong
  screenshot look like a right one; the suite asserts the Home heading is not on
  screen for any other screen.
- **axe runs every rule**, including the best-practice ones, rather than only
  the WCAG tags: the impact filter already keeps only `serious` and `critical`,
  and the baseline records whatever that finds.

## Found while building the baseline (not fixed here)

- `Home`, at 360x740: the "أرقام مهمة" section is a two-column grid that does
  not collapse, so its heading takes a 160 px column and the four numbers stack
  in the other. It does not scroll sideways, so the suite passes it; it is a
  layout to fix when the responsive pass happens.
- `Home` prints two React warnings about a `<p>` inside a `<p>` in the attention
  list. The console is not part of the assertions yet.

## Typechecking the suite

`npm run typecheck:web` covers `web/src` only, as before. The suite has its own
config:

```powershell
npx tsc -p web/qa/tsconfig.json
```

## Navigation over the History API (2026-12-18)

The shell used to hold the open screen in `useState`, so Back left the app and a
refresh always started at Home. It now reads the address.

- `web/src/route.ts` is the whole router: `parseRoute`, `withRoute`, `withQuery`,
  `sameRoute`, `routeKey`, `listTabFor`, and the `TAB_IDS` list. Two pure
  functions over a query string, tested in `web/src/route.test.ts`.
- **No react-router.** The address is a query string the app already parses
  (`?tab=`), and a library would add a second source of truth for what is a
  fifty-line rule. It would also have to be taught to keep `?mock=1`, `?lang=`,
  `?role=` and `?demo=1`, which the address is edited in place to preserve.
- Every screen is `?tab=<tab>`; a screen showing one record adds `&id=<uuid>`
  (`?tab=item&id=it-1`, `?tab=permits&id=pm-1`).
- `pushState` for opening a screen and for opening a record, `replaceState` for
  the list filters and paging (`withQuery`). The existing `?tab=` deep links work
  unchanged, and every other parameter in the address survives a route change.
- **Layers own a history entry.** `useHistoryLayer` (in `web/src/history-guards.ts`)
  pushes an entry when a layer opens, so the phone's back gesture closes the
  More sheet, the user menu, the phone search or the scan screen before it
  changes screen, and Forward reopens it. The same hook is what the shared Dialog
  will use when the screens are migrated to it.
- **A sentinel entry under Home.** On the first load the shell rewrites the
  current entry and pushes one of its own, so the back gesture on Home asks
  ("Leave the app?") instead of dropping out of the app.
- **The route guard.** A screen the role may not open now says so
  (`nav.forbiddenTitle` / `nav.forbiddenBody`) instead of silently drawing Home,
  which is what it used to do. The idle lock and the forced password change are
  answered before routing, as before.
- **`useUnsavedGuard`** is in Permits (`creating`), Items (`creating` or an item
  open in the form), Users (the form is open) and Settings (a draft value typed
  and not saved). It covers three exits: the shell asks before an in-app
  navigation, the browser asks before a reload or a close, and a Back press that
  would leave the screen is answered by putting the screen back.
  `window.confirm` is the question today; the shared ConfirmDialog replaces it
  when the screens are migrated.
- **Scroll position is remembered per history entry** and restored on Back, after
  the screen has drawn its data (twice: immediately, then 150 ms later).
- **Permits** now reports the record it opened (`onOpened`), so its id lands in
  the address, and returns the address to the list when a new permit starts.
  The detail panel has no close button of its own, so Back from a permit returns
  the address to the list while the panel stays open until another permit is
  picked. That is a gap to close when the panel gets a proper close.
- List filters are **not** in the address yet, apart from the mechanism
  (`withQuery`) being in place: the lists adopt it in the "list state in the
  URL" task rather than in this one.

The visual suite gained `web/qa/history.spec.ts`: a screen change is a history
entry and Back returns, opening a record puts its id in the address and Back
returns to the list, a refresh keeps the screen and the record, the back gesture
closes the More sheet before it changes screen, and a screen the role may not
open is refused rather than drawn.

## The shared component library (2026-12-18)

`web/src/ui/` is the library; `web/src/ui.tsx` re-exports it (`export * from
'./ui/index'`) and keeps the helpers it always had, so every existing
`from './ui'` import keeps working and there is one place to look.

- `button.tsx` Button (primary, secondary, danger, ghost; `sm` and `md`; a
  `loading` state that disables the button and sets `aria-busy`; an optional
  leading icon) and IconButton, which requires a `label` because an icon has no
  text of its own.
- `field.tsx` Field, TextInput, NumberInput, Select, Textarea, Checkbox,
  Segmented. `Field` owns the ids: it gives the control `aria-describedby` for
  the hint and the error, `aria-invalid` when there is an error, and
  `aria-required`. Its children are a render prop
  (`{(control) => <TextInput {...control} />}`), which is how the attributes
  reach the control without cloning elements.
- `NumberInput` converts Arabic-Indic and extended Arabic-Indic digits, and the
  Arabic decimal separator, as they are typed (`ui/digits.ts`, tested).
- `dialog.tsx` Dialog (focus moves in, Tab is trapped, Esc closes, the focus goes
  back to the button that opened it, `aria-modal` and a labelled title, the page
  behind does not scroll, and it is a bottom sheet under 600px) and
  ConfirmDialog.
- `toast.tsx` ToastProvider and `useToast()`: `aria-live="polite"`, five seconds,
  an optional undo, stacked at the bottom above the bottom navigation on a
  phone. The provider is mounted in `main.tsx`, so every screen can use it.
- `data-table.tsx` DataTable: a thin wrapper over the existing `table-scroll` /
  `data-table` markup, with columns declared once. **Prompt 5 replaces this
  reading**: it asks for column priorities, a card list under 900px, sticky
  header and first column, and row actions, so the component will grow into that
  and the lists will move onto it then.
- `surfaces.tsx` PageHeader, Pill and Badge, Card, FormSection, EmptyState,
  ErrorState, Tabs, and `readableError`. PageHeader, Pill, EmptyState and
  ErrorState moved out of ui.tsx and are re-exported, so nothing that imports
  them changes.
- Every component renders the classes the app already has (`btn`, `btn-primary`,
  `field`, `inline-note`, `form-error`, `seg`, `pill`, `card`, `panel`, `dialog`,
  `data-table`, `table-scroll`). The only new CSS is in components.css and uses
  tokens: the loading button, the required mark, the form section, the phone
  dialog sheet, the toast stack, and `.sr-only`. No colour is written anywhere
  but tokens.css.
- **Import's two `window.confirm` calls are gone**, replaced by one ConfirmDialog
  that asks the same question in the app's own words and only then runs the undo
  or the delete.
- **The gallery** (`web/src/Gallery.tsx`, `?tab=gallery`) shows every component
  and every state. It is hidden: it is reachable only from a mock session with
  the admin capability, and no navigation entry points at it. It is a route
  (`route.ts`) and a tab (`nav.ts`) so it can be linked and refreshed, and it is
  in `web/qa/screens.ts`, so the visual suite screenshots it and runs axe on it
  at every width, language and skin.
- Tests: `ui/digits.test.ts` (9 cases) and `ui/toast.test.ts` (4 cases) in
  `node:test`; the behaviour a DOM is needed for is in `web/qa/gallery.spec.ts`
  (the gallery opens, a dialog traps the focus, closes on Esc and gives the focus
  back, a toast is announced and leaves after five seconds, undo runs). Both unit
  files are in `npm run test:web`.
