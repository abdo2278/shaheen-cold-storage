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

## Migrating the screens to the library (in progress, 2026-12-18)

The migration runs screen by screen in the owner's order. This is where it has
got to, and what the machine says is left.

**Done**

- Login, Change password, Account password: the fields are `Field` + `TextInput`,
  the submit buttons are `Button` with its loading state, and the cancel button
  is `Button variant="ghost"`. `Button`'s loading state renders the app's old
  busy look (`.is-busy`: the label steps aside for a progress fill), and that
  rule moved from legacy.css into components.css so it survives the deletion.
- No literal colour is left in a `.tsx`: the count sheet's mark keeps the printed
  navy and gold through two classes in print.css (a printed sheet is not a skin,
  so print.css is where a literal colour belongs), and the Settings logo box is
  `--surface-2` with `--divider` and `--text-2`, the reset panel is
  `--bad`.
- 50 of the 164 inline `style={{ … }}` are gone, replaced by named classes in
  components.css: `row-static`, `row-pointer`, `nowrap`, `flush`, `strong`,
  `section-title`, `cell-end`, `stack-12`, `field-inline`, `panel-body-flush`,
  `panel-narrow`, `filters-row`, `totals-end`, `total-value`, `item-back`,
  `table-spaced`, `table-tight`, `row-actions-spaced`, `notice-spaced`, `prose`,
  `prose-list`, `note-tight`, `code-block`, and the Settings logo block. A
  literal 12px is written `calc(var(--gap-2) + var(--gap-1))` and a literal 10px
  `calc(var(--gap-2) + var(--gap-1) / 2)`, so nothing drifts from the 8px scale.
  The two exceptions where a token would have moved a pixel are written as
  `1.375rem` (the 22px item total), with a comment saying why.
- `web/scripts/check-ui-rules.mjs` exists and runs: `node web/scripts/check-ui-rules.mjs`
  prints every violation, `--list` prints them without failing. It is **not yet
  wired into `npm run typecheck:web`**, because it would fail the build today;
  it is wired in when the last violation is gone.

**Left**

- 114 inline `style={{ … }}` across Reports (30), Counts (23), Users (21),
  Settings (17), Admin (16), Import (7) and a few single ones.
- One hex colour, in legacy.css, which is deleted at the end of the migration.
- The rest of the raw `<button>` elements in those screens.
- legacy.css is still imported: it still carries rules the un-migrated screens
  use. Nothing has been deleted from it yet except the busy-button rule.

**How it was checked**

`npm run typecheck:web` and `npm run test:web` after each screen. For the visual
side, the 1366x800 English light screenshots of the touched screens were
regenerated and compared pixel by pixel with the ones the suite took before the
change: items, item detail, permits, chambers, batches, backups and overview came
out identical, and destinations and movements were the two that did not, which
is how the `cell-end` specificity bug was found (the table sets `text-align:
start` on every cell, so the class has to name the cell to win the way the inline
rule did). Destinations is identical now; movements still differs by 22 pixels in
the top bar, which is the clock in the status strip, not the table.

## Migrating the screens to the library (finished, 2026-12-18)

The owner's order: Login, Change password, Account password, Items, Item detail,
Permits, Movements, Reports, Users, Settings, Counts, Count sheet, Chambers,
Batches, Destinations, Backups, Import, Admin.

- The three password screens are on the library components: `Field` + `TextInput`
  for the fields, `Button` for submit and cancel, with the loading state that
  renders the app's old busy look (`.is-busy`, moved out of legacy.css into
  components.css so it survives the deletion).
- **No inline `style={{ … }}` is left in any `.tsx`**: 164 of them became named
  classes in components.css. The names say what they are for (`row-static`,
  `panel-body-divided`, `setting-label-col`, `temp-password`, `chip-check`,
  `w-26` for a report column's share) and every value is a token or a sum of
  tokens: a literal 12px is `calc(var(--gap-2) + var(--gap-1))`, a literal 10px
  `calc(var(--gap-2) + var(--gap-1) / 2)`. The two places where a token would
  have moved a pixel keep a rem value with a comment (the 22px item total).
- **No literal colour is left outside tokens.css and print.css.** The count
  sheet's mark keeps the printed navy and gold through two classes in print.css
  (a printed sheet is not a skin); the Settings logo box is `--surface-2` with
  `--divider`/`--text-2`; the reset panel is `--bad`; the finished dispatch's
  white became `--primary-text`.
- **legacy.css is deleted.** Its ten rules were still used by the screens the
  redesign had not styled; they moved into components.css unchanged except for
  that one colour, and its print rule moved into print.css where print rules
  live. `index.css` no longer imports it.
- **The checker is wired in.** `npm run typecheck:web` now runs
  `node web/scripts/check-ui-rules.mjs` first, so the build fails on a hex colour
  outside the two token files, on an inline `style={{` without a
  `// ui-allow-inline` comment, and on a raw `window.confirm`/`alert`/`prompt`.
  It reports "ui rules: no violations" today.

Not done in this pass, and honestly so: the raw `<button>` elements in the older
screens still spell their own `className="btn …"` rather than going through the
shared `Button`, and their `<label className="field">` blocks are still hand
written rather than `Field`. Both render the same classes, so nothing looks
different; the swap is mechanical and is the next pass.

### The button swap (2026-12-18)

Every plain `<button className="btn …">` in the screens is now the shared
`Button`: 155 of them, in Counts, Destinations, Import, Item detail, Items,
Movements, Permits, Reports, Scan, Settings, Users, Home, the shell's own
surfaces, the toast and the idle lock. `web/scripts/convert-buttons.py` did the
mechanical part: it reads each tag, keeps every other attribute verbatim
(onClick, disabled, type="submit", aria-*), maps the classes to
`variant`/`size`/`loading`, and leaves anything it does not fully understand
untouched. The classes `Button` renders are the same ones the tags spelled by
hand, which is why the screenshots do not move.

What the converter deliberately left alone:

- the two buttons inside `ui/button.tsx` itself, which are the component;
- icon-only buttons (`className="iconbtn"`), which are `IconButton` and need
  their `aria-label` turned into a required `label`, a judgement per button
  rather than a swap;
- buttons whose class list is computed (`className={cond ? … : …}`), because the
  variant is not known until run time.

Still hand written: the `<label className="field">` blocks in the older screens.
They render the same markup `Field` does, but converting one means deciding which
`<span>` is the label and which is the hint, and `Field` then adds
`aria-describedby` and `aria-invalid` — a change worth making one screen at a
time with the screen open, not by script.

## The DataTable and the widths (in progress, 2026-12-18)

The component is built and in use; the other lists are not moved onto it yet.

- `web/src/ui/data-table.tsx` is the new DataTable. A column declares a
  `priority` (`primary`, `secondary`, `extra`), a `label`, an optional `numeric`
  and a `render`.
  - At 900px and wider it draws a real table with a sticky header and a sticky
    first column, and the row's `rowActions` in a last column.
  - Below 900px the same rows are cards: the primary column is the card's title,
    up to three secondary values follow as labelled lines, the `extra` columns sit
    behind a `Details` toggle, and `rowActions` is a button row at the end of the
    card. Where the table row was clickable the whole card is the target, with a
    button role and Enter/Space, so the keyboard still opens the record.
  - One mode is rendered at a time (a `matchMedia` hook), not both with one
    hidden: duplicated rows are duplicated to a screen reader.
- Breakpoints are written down once in tokens.css as `--bp-phone` (600px),
  `--bp-desk` (900px), `--bp-wide` (1200px) and `--content-max`, with the rule
  for each. A media query cannot read a custom property, so the queries use the
  literals and the token block is the source of truth.
- `.table-scroll` now carries a scroll shadow (background-attachment: local, so
  the shadow is at the content edge, not the box edge), so a wide table that has
  to stay a table says there is more of it. `print.css` is untouched.
- At 1200px and wider the content is capped at `--content-max` and centred
  instead of stretching.
- Used so far: the gallery (a table with all three priorities and a row action)
  and **Destinations**, which is the first real list on it — at 360 the three
  destinations are cards with the Arabic name as the title, English name,
  movements and state as labelled lines, and Rename/Retire as a button row.

Not done yet: the other 24 tables (Admin, Backups, Batches, Chambers,
CountSheet, Counts, Import, ItemDetail, Items, Movements, Overview, Permits,
Reports, Settings, Users, Viewer). Each needs its columns given a priority, and
several have inline editing or nested tables that have to keep working in a card,
so they are a screen at a time rather than a sweep. The permit lines grid and the
print documents stay tables inside a marked scroll container, as the brief allows.

Known limitation of the evidence: the gallery page's full-page screenshots come
out narrower than the viewport (206px at a 360 phone), because that page's
container does not stretch. The card list was checked by eye at 360 from that
screenshot, but the picture is a crop rather than the whole width.

### The scroll shadow is measured, not assumed

A shadow on a table that already fits is a false affordance: it says "there is
more of this" when there is not. `ScrollBox` (in `ui/data-table.tsx`) measures
`scrollWidth > clientWidth` with a `ResizeObserver` and adds `.is-scrollable`
only then, and the shadow lives on that class. `DataTable` draws its desk table
through it, and the lists that have to stay tables (the stock list on the stock
screen) use it directly. No scroll-driven animation, no guessing.

### Migrated so far (5 of the 25 tables)

- Destinations (card list at 360 verified by eye: three cards, labels and values,
  Rename/Retire at the foot of each card).
- Overview: the desk table and the separate phone list it kept beside it are now
  one DataTable, so the two copies of the same rows are gone.
- Backups: the same, including the download button as a row action.
- Batches: the nested movements table under a batch.
- Viewer's stock list stays a table (its rows are grouped: an item line and its
  batches underneath, which a flat card cannot express), now inside ScrollBox.

Still raw tables: Admin, Chambers, CountSheet, Counts, Import, ItemDetail, Items,
Movements, Permits, Reports, Settings, Users, and the print documents. ItemDetail
has three table-and-phone-list pairs with a search highlight per row; it is the
next one, with the screen open.

## The rest of the lists, and what the DataTable had to grow (2026-12-18)

Prompt 5's second half moved the remaining screens off hand-written markup. The
list below is every screen that now draws one `DataTable`, and the phone list
that used to sit beside each desk table is gone: one component draws the table on
a desk and the cards on a phone, so the same rows cannot drift apart.

Admin (the approvals queue and the audit log), Batches (the batch list),
Chambers, Counts (the register and a count's lines), Import (the runs list and
the three preview tables: rejected rows, a run's rejected rows, a run's issues),
ItemDetail (chambers, batches, movements), Items (the catalogue and, in its
detail panel, the item's chambers and its ledger), Movements (the ledger),
Permits (the register), Settings, Users.

Four things the component gained, each because a screen needed it:

- **`selection`**: a tick column with a select-all box in the head on a desk, and
  the same box in a column of its own on a card. The queue needs it to approve or
  reject several rows at once.
- **`block`**: a column that takes a whole line on a card, under the labelled
  lines and with no label of its own. Settings' control needs the full width, and
  so does a count line's number box.
- **`renderCard`**: what a cell shows on a card when `render` is a link. A card
  that opens the record is itself a button, and a button inside a button cannot
  be pressed; Items therefore shows the item's name as plain text on a card and
  keeps the link on the desk, with an "open item" button in the card's actions.
- **`hideHeader`**: for a list that is not tabular data. Settings is a form, so it
  draws no column names.

Two findings from the suite are worth writing down:

- **A control may not sit inside the card's button.** The first version put the
  tick and the `Details` toggle inside the element that carries
  `role="button"`, and axe failed every phone width with `nested-interactive`
  (serious). The tick is now a sibling in its own grid column and the `Details`
  toggle is a sibling below the main area, so the button holds only text.
- **`.desk-only` and the phone-list hide rules had to go.** With one list drawing
  both shapes, the media rule that hid a desk table under 900px would have hidden
  the only copy of the queue and of Settings on a phone. The dead selectors for
  the deleted phone lists went with it.

**Kept as tables inside a marked horizontal scroll container**, as the brief
allows: the permit lines grid and the batch-picker grid in Permits, the count
sheet (`CountSheet`), and the eight print tables in Reports. Each is wrapped in
the measured `ScrollBox`, so the scroll shadow appears only when the table is
actually wider than its box, and `.table-scroll` was added to the print rule that
turns overflow off on paper.

**What was verified, and what was not.** `npm run typecheck:web`,
`npm run test:web` (66 pass) and `npm run build:web` are clean. On the visual
side the machine this was built on has one core: a screen's twelve combinations
take 20-35 s, and the whole suite is 552 combinations, so a full `qa:ui:update`
did not fit in one sitting. What was run: Destinations, Queue, Settings, Counts,
Import (36 combinations) clean against the baseline; and a direct 360px check of
every migrated screen in mock mode that measured `documentElement.scrollWidth`
against the window (all equal, no console errors). Because a `--grep` update
would have rewritten `baseline.json` with only the screens it walked, the
baseline was left alone: a finding that a migrated screen used to have may still
be listed in it, which is stale debt rather than permission. A full
`npm run qa:ui:update` on a normal machine should be run before the next
screenshot review.

## Telling a person what went wrong, and what happened (2026-12-18, prompt 6)

**One vocabulary for refusals.** `web/src/error-messages.ts` now owns the error
words: `ERROR_CODES` is the list of every code the API can answer with, `AR_ERRORS`
and `EN_ERRORS` are the sentences (they moved out of `i18n.ts`, which spreads them
back into its `errors` namespace, so `t('errors.PERMIT_DUPLICATE')` and the new
resolver say the same thing), and `NEXT_STEPS` is one suggested next step per code
in both languages. `RATE_LIMITED` was the one code the brief named that the app had
no sentence for; it has one now.

`describeError(failure, lang)` turns any failure into `{ code, known, sentence,
next, text, requestId }`. A known code gets its own sentence and next step; an
unknown code gets a generic sentence and the request id the server sent, never the
words that arrived, so an Arabic screen cannot print an English server sentence and
the office still has the one thing that finds the entry in the log. All 65 places
that used to print `failure.message` now call `errorTextFor(failure)`.

**The three refusals the form can make itself.** `web/src/validation.ts`:
`isCalendarDate` (a day that exists, so 2026-02-30 is refused), `dateIssue`,
`quantityIssue` (three decimals at most, zero and negative told apart), `isValid`,
`focusFirstInvalid` and `focusField`. Pure functions over strings, tested in
`web/src/validation.test.ts`.

**Where the messages appear.** `ErrorSummary` (in `ui/surfaces.tsx`) is the list at
the top of a long form: one line per field, each a link that puts the cursor in it,
`role="alert"`. `Field` already gave the control `aria-invalid` and the message
under it; the summary is what a reader sees when the first bad field is below the
fold. Wired so far: the Users form (create and edit) and the Items create form,
both of which also focus the first invalid field on submit and only turn red after
the first attempt.

**Numeric inputs.** Every `type="number"` in the app (37 of them, in Items,
Permits, Movements and Chambers) is now `NumberInput`: a text box with
`inputMode="decimal"` that converts Arabic-Indic and extended Arabic-Indic digits as
they are typed, so a storekeeper's keyboard sends the number the ledger can hold.
`type="number"` silently refuses those digits, which is why it had to go.

**Toasts.** Items, Destinations, Permits and Import now say what happened through
`useToast` instead of an inline notice that sat at the top of a page the person had
already scrolled past; the notice state in those screens is gone.

**Drafts.** `web/src/use-draft.ts` keeps a half-typed form in `sessionStorage`:
one tab, one session, gone when the tab closes, cleared the moment the save
succeeds. Wired into the new-permit header, the new-item form and the new-user
form. A draft that exists reopens its form on the next visit, because a restored
draft behind a closed form is a draft nobody sees. The edit forms keep no draft:
the record itself is the draft. Every storage call is wrapped, so a private-mode
browser loses the draft rather than the screen.

**The Permits form.** Its header fields are `Field`s with their messages under
them, an `ErrorSummary` at the top, and the first invalid field focused on submit.
The line form refuses a quantity with more than three decimals with the same
sentence the server would have used (`errors.QTY_FRACTIONAL`), before the request.

**Focus after a failed submit.** A submit handler runs before React has written
`aria-invalid` onto the fields, so a focus call in the handler finds nothing;
`focusFirstInvalidSoon` waits one frame. Verified in a browser: pressing إنشاء
with an empty permit number leaves one `.error-summary`, one `aria-invalid`
control, and the cursor in `#permit-no`.

**Toasts everywhere a save lands.** Items, Destinations, Permits, Import, Admin
(the bulk approve/reject), Movements, Settings, Users, Chambers, Counts and
Backups now say what happened in a toast; the inline notice each one used to draw
at the top of the page is gone from the screens that had one.

**Not done in this prompt:** Batches' movement form still reports its success
inline (the correction form has a toast), and the Reports screen's export keeps
its own inline answer. Neither changes a record's state silently, so neither is a
toast that a person would miss.

## The visual suite sizes itself to the machine (2026-12-18)

`web/playwright.config.ts` used to default to four workers. On a one-core machine
that is four page loads and four axe passes competing for one core, and each test
took longer than the ninety seconds it is allowed: a run of 98 combinations ended
with 86 passed and 12 timed out, and no finding was written. The default is now
one worker per core, capped at four, so a small machine runs the suite slowly
instead of failing it for its own scheduling. `QA_WORKERS` still overrides both.
Measured on the one-core box this was built on: twelve combinations of one screen
take 19 s at the new default, against 33 s at four workers.

## The shared data layer (2026-12-18, prompt 7)

**A hand-written stale-while-revalidate cache, no new dependency.** The app needed
four things: an answer shown at once, a background refresh, refetch on focus and
on reconnect, and a precise invalidation after a write. That is `web/src/query.ts`,
about two hundred lines over a `Map`. TanStack Query would bring a dependency, its
own vocabulary and its own release cycle to a repository that has deliberately
kept none of the three (there is no router and no state library either), and its
offline behaviour would then have to be kept away from `outbox.ts`, which is the
one thing the brief says must not move. The cache is per tab and dies with the
page: it is a speed and consistency layer, not an offline store.

- **A key names one answer.** `web/src/query-keys.ts` holds every key and the
  invalidation map. Two screens reading the same key share one fetch: the bell and
  the overview both read `notifications`, the overview and the approvals screen
  both read `approvals`, and every screen that offers an item reads
  `lookup:items`.
- **Cached data is drawn immediately.** `loading` is only true when there is no
  answer at all; a refresh with an answer on screen is `updating`, and the shell
  draws one thin line under the top bar (`useIsFetching`) instead of every screen
  drawing its own spinner.
- **Invalidation is written down, not inferred.** `afterWrite('permit.approve')`
  refreshes exactly the keys `query-keys.ts` lists for that write, and
  `query-keys.test.ts` fails if a mutation invalidates nothing, names a prefix no
  screen reads, repeats a prefix, or if a prefix nobody can reach is listed. A
  write that touches stock also has to refresh `stock` and `overview`, and the test
  says so.
- **Refetch on focus and on reconnect** is mounted once in the shell
  (`useRefetchOnFocus`): a phone that slept comes back with hours-old numbers, and
  the first thing the storekeeper does is read them.
- **Polling is per screen and visible-only.** The approvals queue and the bell
  count poll every 45 seconds; the query layer's timer returns early while
  `document.visibilityState` is hidden, and the overview's queue poll is only
  armed when the account may approve at all.
- **Approvals decide optimistically.** The row leaves the list at the press, the
  snapshot comes back if the server refuses, and the reason arrives in a toast.
- **`web/src/api.ts` is untouched**: the 401 handling and the refresh flow are
  exactly as they were, and `outbox.ts` is untouched. The shell only *reads* the
  queue: offline, a banner says how many dispatches are waiting and when the queue
  last reached the server (`shaheen.outbox.lastSync`, written when the queue
  empties, because an item that failed is still in it).

**Migrated so far:** the bell, the approvals queue, the overview, permits (register
and its three lookups), items' categories, chambers, counts, users' chamber list,
batches' lookups, movements' lookups and ledger, destinations, backups, settings
and the import runs. The screens that page by hand (`Items`, `Users`, `Batches`,
`Reports`) still fetch through `useAsync` for the paged read: their page number is
their own state and the brief's "one key per list and detail" is met by the lists
that share data. That is the next pass, not a claim that it is done.

## The strings, split by area (2026-12-18, prompt 8)

`web/src/i18n.ts` was one 4,557-line file. It is now `web/src/i18n/index.ts`
(the assembly: eleven areas merged into the resource object i18next is started
with) plus `web/src/i18n/ar/<area>.ts` and `web/src/i18n/en/<area>.ts`:
`shell`, `permits`, `stock`, `flow`, `counts`, `reports`, `admin`, `people`,
`import`, `bell`, `errors`. The old path stays as a two-line re-export, so every
`from './i18n'` keeps working.

The area files are **generated from the runtime object** rather than hand-split:
the one file had grown through a dozen `mergeDeep` passes whose result was the
only thing that mattered, and re-typing 4,500 lines by hand would have been a
translation exercise with a build as the only proof. The generator dumped the
merged object, wrote one file per area, and the `mergeDeep` layer went away with
it. Nobody should edit them by hand expecting a merge: they are plain data now.

`web/src/i18n/parity.test.ts` is the point of the split, and it found four real
gaps that had been invisible because i18next falls back silently:

- `import.checkCode` (R1–R10) existed only in Arabic, so the English import
  report showed the bare code.
- `import.issue.*` (22 refusal reasons) existed only in Arabic, so an English
  screen fell back to the code.
- `import.issues.title` and `import.issues.chamberHint` existed only in Arabic.
- `admin.reports.openBatch` existed only in English, so an Arabic screen showed
  an English sentence, which is the one thing the owner asked for in December.

All four are filled in now, in the language that was missing, with the same
meaning. The test also knows that Arabic has six plural forms and English two, and
that a settings `hint: ''` means "this setting has no hint": it compares the key
paths with the plural suffix removed, and it compares blanks as a set, so a
deliberate blank in both languages passes and a blank in one language fails.

## App.tsx, in pieces (2026-12-18, prompt 8, in progress)

`App.tsx` was 1,268 lines holding the navigation table, the session restore, the
skin, the outbox, the chrome and the screen switch. Three pieces have moved out so
far, each a plain move with the checks run after it:

- **`web/src/app/routes.ts`** — the navigation as data: `NAV_ENTRIES`,
  `NAV_GROUPS`, `BOTTOM_NAV`, and the three readers (`navEntry`, `canOpen`,
  `navTarget`). Nothing in it draws anything, which is why it is a `.ts` file.
- **`web/src/app/session.ts`** — `useSkin` and `useSession`. The restore order
  (this tab's token first, the refresh cookie second) moved with its comment,
  because that order is the thing that was got wrong once.
- **`web/src/app/BottomNav.tsx`** and **`web/src/app/MoreSheet.tsx`** — the phone's
  bar and its sheet, taking the tabs, the current-screen test and the two
  callbacks, and knowing nothing about the session or the data.

App.tsx is 1,038 lines now. Still inside it: the top bar, the side navigation, the
status strip and the offline banner (which belong in `app/Shell.tsx`), and the
switch that turns a tab into a screen (`app/Screen.tsx`). Those two are the next
move; App.tsx is not under 150 lines yet, and this note says so rather than
implying the split is finished.

### App.tsx: finished (2026-12-18)

The rest of the shell left, and `App.tsx` is **250 lines**: who is signed in, where
they are, what the queue holds, which screens the role may open, and the two
components that draw it. Nothing in it positions a pixel.

- **`web/src/app/Shell.tsx`** (489) — the frame: side navigation, top bar, search,
  scan layer, bell, user menu, the status strip and offline banner, the phone's
  bottom bar and More sheet, plus `SnowflakeMark` and `StatusBar`. It owns the
  layers it opens (`moreOpen`, `userMenuOpen`, `phoneSearchOpen`, `scanOpen`) and
  their history guards, because those are one open-at-a-time facts about the frame.
- **`web/src/app/Screen.tsx`** (217) — the tab→screen switch and nothing else, so
  the list of screens exists once.
- **`web/src/app/navigation.ts`** (135) — `useNavigation(desk, hasSession)`: the
  route state, the popstate handler, the sentinel entry, scroll restore and the
  four moves (`go`, `openRecord`, `closeRecord`). The sentinel and the scroll
  restore are the two things that were fragile, so they are in one file with
  their reasons.
- **`web/src/app/useViewport.ts`** (40) — `useIsDesk` and `useOnline`; the
  breakpoint (900px) is written once.
- **`web/src/app/useOutbox.ts`** (118) — the React wrapper over `outbox.ts`.

Behaviour is unchanged: same routes, same guards, same back/forward behaviour.
Checks after the move: `typecheck:web` clean, `test:web` 88 pass 0 fail,
`build:web` ok, and the qa suite green on the two viewports that matter for the
frame (360x740 ar light, 1366x800 ar light: 46 tests each) plus all 9 history and
gallery tests, with 0 new findings.

The screen files are next, and `api.ts` after them.

### الأذون (permits) into a folder (2026-12-18)

`web/src/Permits.tsx` was 1,511 lines: one component holding the register, the
header being written, the permit open in the drawer and fifteen actions on it.
It is a folder now, and no file in it is over 500 lines:

- **`index.tsx`** (167) — the page, the split layout and the seam between the
  three hooks. Opening a permit puts the create form away and starting one puts
  the open permit away; each hook needs the other's move and one of them is
  always declared second, so they meet through one holder ref, with the reason
  written where it is used.
- **`usePermitList.ts`** (102) — the search, the four filters, the page and the
  query. `PermitListRow` is exported from here, so the table's generic is the
  server's row and not a copy of it.
- **`usePermitCreate.ts`** (157) — the header being written, its two refusals,
  the device draft and the unsaved guard.
- **`usePermitDetail.ts`** (500) — the permit open, and every action on it: add a
  line, reject, note, correct the header, remove a draft, reverse, send, print.
  Each action re-reads the document rather than guessing its new shape.
- **`usePermitPicker.ts`** (73) — which items, which chambers, how much is left
  on the picked batch, and the draft's own lines taken off the balance.
- **`PermitFilters.tsx`** (84), **`PermitListPanel.tsx`** (120),
  **`PermitCreatePanel.tsx`** (127), **`PermitDetailPanel.tsx`** (426),
  **`PermitLinesTable.tsx`** (71), **`PermitLineForm.tsx`** (188),
  **`helpers.ts`** (50) — the panels, one each, with the JSX moved verbatim.

One behaviour had to be made explicit rather than shared: the create form and
the drawer each had their own `busy`/`problem` once split, where they shared one
before. They are never on screen at the same time (`creating` swaps one for the
other), so no message can leak from one to the other; the reset that `open()`
and `startCreate()` did to the shared pair is now each hook's own.

Checks: `typecheck:web` clean, `test:web` 88 pass 0 fail, `build:web` ok, and the
permits screen walked at 360x740 and 1366x800 Arabic light for all three roles
(6 tests, 0 findings).

### التقارير (reports) into a folder (2026-12-18)

`web/src/Reports.tsx` was 1,377 lines: the sheet furniture, seven reads, the
period control, the print and export paths, and six report sections in one
return. It is `web/src/Reports/` now, and the largest file is 239 lines:

- **`index.tsx`** (133) — the sheet, and which section is drawn. The workbook
  link for the report on screen is built here, because it is the only thing that
  needs both the period and the export path.
- **`useReportData.ts`** (123) — what the page reads on opening (KPIs, expiry,
  slow) and the two admin blocks, each skipped entirely for a role that cannot
  read it, so no 403 lands in the console.
- **`useReportPeriod.ts`** (143) — which report, which period, the on-demand
  reads, and the two searchable tables that belong to a read report.
- **`useReportPrint.ts`** (139) — the server's own PDF where one exists, the
  browser's printer where none does, and one section printing alone.
- **`sheet.tsx`** (239) — `Facts`, `Stack`, `DayTable` and `Block`, the furniture
  every section shares.
- **`ReportsHeader.tsx`** (50), **`ReportsControls.tsx`** (203) — the sheet's
  head, and the two screen-only blocks (what can be produced, which period).
- **`sections/`** — one file per report: Stock (160), Movements (129), Expiry
  (125), Slow (118), Keeper (87), Daily (54).

Each section takes one bundle (`data`, `run`, `print`, `can`, the two openers)
typed in `types.ts`, so a section's props are one object and the hooks cannot
drift from what a section reads.

Checks: `typecheck:web` clean, `test:web` 88 pass 0 fail, `build:web` ok, and the
reports screen walked at 360x740 and 1366x800 Arabic light for all three roles
(6 tests, 0 findings).

The walk used to open the page on its default report and leave the other five
sections unvisited, which is a sixth of the screen verified. `qa/screens.ts` now
carries `REPORT_SECTIONS` and `variantsFor(tab)`, and the smoke suite opens each
section through the picker before it screenshots, axe-checks and measures it, so
every report section is walked in every combination. That adds 180 combinations
(552 → 732); `baseline.json` and `BASELINE.md` keep their recorded numbers until
the next full `qa:ui:update`, which is deliberate: an update run on a subset
rewrites the baseline with only the screens it walked.

### الصرف (dispatch) into a folder, and two findings the walk found (2026-12-18)

`screens/Dispatch.tsx` was 1,279 lines: the pure helpers, the stock reads, the
three-step entry, the draft lines, the header, the keyboard model and the send,
then every screen of the flow in one return. It is `screens/Dispatch/` now, and
the largest file is 264 lines:

- **`index.tsx`** (72) — the four hooks, and which of the four steps is showing.
- **`useDispatchStock.ts`** (264) — the reads (batches with stock, destinations,
  the chamber's batches), the two auto-advances with their once-per-arrival guard,
  and the item/chamber/batch the flow is standing on.
- **`useDispatchEntry.ts`** (214) — the line being written: quantity, draft lines,
  the cursors, the entry row's focus rules, and every number the form shows
  (room on the batch, over the chamber, the totals, whether a line can be added).
- **`useDispatchSubmit.ts`** (146) — the header fields and the send, including the
  rule that nothing is cleared until the answer is in.
- **`useDispatchKeys.ts`** (127) — the keyboard model, moved whole: the entry row,
  the step lists, F2/Delete/Ctrl+Enter/Ctrl+H/Esc.
- **`helpers.ts`** (151) — dates, quantity parsing, the band pill, the three types.
- **`Steps.tsx`** (134), **`ItemField.tsx`** (96), **`QtyCard.tsx`** (91),
  **`LoadingScreen.tsx`** (79), **`LinesCard.tsx`** (76), **`FormScreen.tsx`** (59),
  **`BatchCard.tsx`** (59), **`HeaderFields.tsx`** (58), **`ActionBar.tsx`** (41),
  **`types.ts`** (36) — the screens and cards, each taking one `DispatchState`
  bundle so a panel cannot drift from the hooks behind it.

Two accessibility findings came out of walking the form step, both older than this
change and both recorded in the baseline under the screen's old name, so they had
never been looked at:

- the item field carried `aria-expanded`/`aria-controls` on a plain text input;
  it is a `role="combobox"` with `aria-autocomplete="list"` now, which is what it
  actually is.
- the bell button's visible badge number was outside its `aria-label`; the label
  now carries the count, using the `bell.total` string that already existed.

Both are fixed rather than recorded. The two baseline entries for `dispatch` are
now stale; a full `qa:ui:update` will drop them.

The QA walk also opens the dispatch screen twice now: the item step, and the form
step behind the screen's own `?batch=1` affordance, so the batch, quantity, lines
and header cards are screenshotted and measured instead of only existing.

Checks: `typecheck:web` clean, `test:web` 88 pass 0 fail, `build:web` ok, and the
dispatch screen green at 360x740, 768x1024 and 1366x800, Arabic light and English
dark, for the admin and the storekeeper, on both steps, with 0 findings.

### الأصناف (items) into a folder (2026-12-18)

`web/src/Items.tsx` was 1,060 lines: the list read, one item's holdings and ledger,
the create form with its five refusals, the shelf-life versions and the edit form.
It is `web/src/Items/` now, largest file 289 lines:

- **`index.tsx`** (140) — the three hooks, the page, and the focus handover from
  the chamber detail.
- **`useItemList.ts`** (88) — the search, the category filter, the "show stopped"
  switch, the page and the read behind them.
- **`useItemCreate.ts`** (197) — the new صنف, its five field refusals, the device
  draft and the unsaved guard.
- **`useItemDetail.ts`** (282) — one item open: its holdings and ledger reads, the
  edit and shelf-life save, stopping and restoring.
- **`ItemDetailPanel.tsx`** (289), **`ItemsListPanel.tsx`** (144),
  **`ItemCreatePanel.tsx`** (128), **`ItemsFilters.tsx`** (52),
  **`StopDialog.tsx`** (37), **`helpers.ts`** (21).

Opening an item puts the create form away and starting one puts the open item
away; as on الأذون, the two hooks meet through one holder ref rather than through
a prop that cannot exist yet.

Checks: `typecheck:web` clean, `test:web` 88 pass 0 fail, `build:web` ok, and the
items screen walked at 360x740 and 1366x800 Arabic light for all three roles
(6 tests, 0 findings).

### العنابر (chambers) into a folder (2026-12-18)

`web/src/Chambers.tsx` was 904 lines: the chamber list, the drill-down read, the
panel's seven modes and every form behind them. It is `web/src/Chambers/` now,
largest file 158 lines:

- **`index.tsx`** (112) — the three hooks, the page, and which form the panel's
  mode is showing.
- **`useChamberList.ts`** (151) — the rows, the drill-down read (contents and the
  last movements), the mode, and add/rename/stop.
- **`useChamberAddItem.ts`** (130) — receiving a batch, or an admin's new item and
  its first cartons in one go, which stays the one path that writes a real inbound
  movement.
- **`useChamberAdjust.ts`** (114) — the adjustment and the reversal, both with the
  reason they require.
- **`ChamberDetailPanel.tsx`** (158), **`AddItemForm.tsx`** (146),
  **`ChambersListPanel.tsx`** (110), **`AdjustForms.tsx`** (110),
  **`ChamberForms.tsx`** (99, the add, rename and stop forms), **`helpers.ts`** (33),
  **`types.ts`** (17).

Checks: `typecheck:web` clean, `test:web` 88 pass 0 fail, `build:web` ok, chambers
walked at 360x740 and 1366x800 Arabic light for all three roles, 0 findings.

### الإدارة (admin) into a folder (2026-12-18)

`web/src/Admin.tsx` was 879 lines and held two screens: the approval queue with its
bulk decision and detail panel, and the audit log with its action-code map. It is
`web/src/Admin/` now:

- **`Queue.tsx`** (476) — the queue: the poll, the optimistic removal with its
  rollback, the selection, the bulk decision and its result panel, the table and the
  confirm dialog.
- **`QueueDetail.tsx`** (179) — the opened request: a permit's lines with each
  line's own balance, or one submission's batch facts, and the two decisions on it.
- **`Audit.tsx`** (325) — the log, the period picker, the chain check and the
  action-code map.
- **`index.ts`** (8) — the two exports the shell imports, so the tab-to-screen
  switch still names two components.

The queue's logic stayed in its component rather than moving to a hook: it is one
screen's state, and the only piece worth reading apart was the opened request, which
is now its own file. Nothing over 500 lines.

Checks: `typecheck:web` clean, `test:web` 88 pass 0 fail, `build:web` ok, queue and
audit walked at 360x740 and 1366x800 Arabic light, 0 findings.

### الحركات اليدوية (movements) into a folder (2026-12-18)

`web/src/Movements.tsx` was 869 lines: four forms' state, four submits, the ledger
with its three filters and its paging, and the two papers that hang off a row. It
is `web/src/Movements/` now:

- **`useMovements.ts`** (450) — the whole state: the ledger query and its filters,
  the four forms, the four submits, the print and the workbook, and the two readers
  that name a movement's type and its paper.
- **`LedgerPanel.tsx`** (225) — the ledger, its filters, the row actions and the
  pager.
- **`ActionForms.tsx`** (255) — the four forms, moved verbatim.
- **`index.tsx`** (99) — the page, the action tabs and the two notices.
- **`helpers.ts`** (45) — the action union, the page size, the type tokens and
  tones, today and the carton formatter.

Checks: `typecheck:web` clean, `test:web` 88 pass 0 fail, `build:web` ok, the
movements screen walked at 360x740 and 1366x800 Arabic light, 0 findings.

### الاستيراد (import) into a folder (2026-12-18)

`web/src/Import.tsx` was 836 lines: the file chosen, the preview, the storekeepers
to link, the runs list and the three actions that change it. It is
`web/src/Import/` now:

- **`useImport.ts`** (275) — all of it: the file, the preview read, the keeper map
  and the user it can create, the runs page, and read/commit/undo/discard.
- **`PreviewPanel.tsx`** (317) — what the file holds, what it refuses and why, the
  chambers it does not recognise, the storekeepers, and the one button that writes.
- **`RunsPanel.tsx`** (284) — the runs, one run's detail, and the two ways to take
  a run back.
- **`index.tsx`** (56) — the page and the one question.
- **`helpers.ts`** (32) — a file size, a refusal in the reader's language, and a
  check's one-line comparison.

One note on typing: the two panels take the hook's return as one prop, and where a
table's row type could not be inferred through that indirection the callbacks name
their row type explicitly (`ImportRunDetail['rejected'][number]`,
`ImportRunDetail['issues'][number]`, `ImportRunRow`). That is annotation only; no
shape or behaviour changed.

Checks: `typecheck:web` clean, `test:web` 88 pass 0 fail, `build:web` ok, the
import screen walked at 360x740 and 1366x800 Arabic light, 0 findings.

### المستخدمون (users) into a folder (2026-12-18)

`web/src/Users.tsx` was 801 lines: the accounts list, the role matrix, one account's
panel with its reset and deactivate flows, and the form. It is `web/src/Users/`
now:

- **`index.tsx`** (441) — the page, the list read, and the account panel with its
  three flows.
- **`UsersListPanel.tsx`** (188) — the accounts, their state and their last use.
- **`UserForm.tsx`** (166) — one account being written, moved verbatim.
- **`RoleMatrix.tsx`** (41) — the matrix, which was already a component of its own.
- **`helpers.ts`** (35) — the modes, the row shape, the two readers of an account's
  state, the roles and the page size.

The list panel takes explicit props rather than the whole component's state, so the
two actions on a row (deactivate, reactivate) stay in `index.tsx` where the
optimistic reload lives.

Checks: `typecheck:web` clean, `test:web` 88 pass 0 fail, `build:web` ok, the users
screen walked at 360x740 and 1366x800 Arabic light, 0 findings.
### الجرد (counts) into a folder (2026-12-18)

`web/src/Counts.tsx` was 703 lines: the counts list, the new-count and blank-sheet
flows, and one count's whole detail view with its chamber and line tables. It is
`web/src/Counts/` now:

- **`index.tsx`** (298) — the page, the list read, the new-count and blank-sheet
  flows, and the detail switch.
- **`CountDetailView.tsx`** (400) — one count opened: its header, its lines, its
  chamber totals and its posting action, moved verbatim and exported so the page
  can render it.
- **`sheet.ts`** (26) — the sheet page size and the sheet PDF opener, both now
  exported instead of module-local.

The detail view keeps taking `id`, `canCount` and `onBack` rather than the page's
state, so nothing about the reload or the navigation changed.

Checks: `typecheck:web` clean, `test:web` 88 pass 0 fail, `build:web` ok, the counts
screen walked at 360x740 and 1366x800 Arabic light, 0 findings.

### api.ts into a folder (2026-12-18)

`web/src/api.ts` was 4,450 lines and held the whole API surface. It is
`web/src/api/` now, one file per area, with `index.ts` re-exporting the same 214
names the old file exported. Nothing that imports `./api` changed: the check was
to list the exports of the old file and of `index.ts` and compare them, and both
sides are the same 214 names with none missing and none extra.

- **`core.ts`** (293) — the base path, the session token, the error classes,
  `errorText`, the mock switch, `me`/`refreshSession`, and the one `call()`.
- **`auth.ts`** (148) — signing in, changing a password, the session list, and
  the admin reset of the database.
- **`approvals.ts`** (154) — submissions on the way in, and the approvals waiting.
- **`queue.ts`** (280) — the approval queue and the bulk decisions on it.
- **`permits.ts`** (251) — the register: the permit, its lines, the list.
- **`permitActions.ts`** (224) — writing a permit: header, lines, submit, undo.
- **`reports.ts`** (417) — summary, aging, expiry, reconciliation, audit, and the
  movement and storekeeper report shapes.
- **`movements.ts`** (269) — the ledger rows, their filters, the four postings.
- **`dispatch.ts`** (169) — one day of dispatch, and one item's movements.
- **`batches.ts`** (441) — stock, expiry bands, corrections, slow-moving.
- **`counts.ts`** (135) — stock counts and the sheet a storekeeper counts.
- **`items.ts`** (377) — items, shelf life, the item page and its writes.
- **`catalog.ts`** (71) — destinations and categories.
- **`chambers.ts`** (235) — the rooms, their contents, their movements.
- **`users.ts`** (167) — the accounts and what each one did.
- **`settings.ts`** (209) — settings, database copies, the company logo.
- **`pdf.ts`** (218) — every printout, fetched as a blob.
- **`imports.ts`** (268) — the spreadsheet preview, the commit, undoing a run.
- **`notifications.ts`** (153) — the bell.
- **`search.ts`** (56) — the one search behind the command palette.

Two things worth recording about how it was cut:

- The helpers that used to be module-private but are needed by more than one
  area (`API`, `call`, `authHeaders`, `networkFailure`, `accessToken`, the mock
  fixtures, the row mappers) are now `export`ed from their own file. They are
  not re-exported from `index.ts`, so the public surface is unchanged and no
  screen can see them.
- `call()` refreshes the session on a 401, so `refreshSession` and `me` moved
  into `core.ts` with it rather than into `auth.ts`. Otherwise `core` and `auth`
  would import each other, and a module cycle around the one function every
  other module calls is a bad thing to leave in a build. There is no import
  cycle between the twenty files now.

Checks: `typecheck:web` clean, `test:web` 88 pass 0 fail, `build:web` ok. The QA
walk was run twice and did not fit in one call either time: every screen at
1366x800 Arabic light passed as far as the run got (61 combinations before the
call timed out), and 12 combinations at 360x740 Arabic light covering import,
batches, counts, movements, users, settings and the three report variants passed
with 0 findings. The rest of the matrix was not walked for this commit; the
baseline is untouched.

### error-messages.ts into a folder (2026-12-18)

`web/src/error-messages.ts` was 697 lines and nearly all of it was three tables.
It is `web/src/error-messages/` now:

- **`codes.ts`** (107) — `ERROR_CODES`, the list the parity test walks.
- **`next-steps.ts`** (349) — `NEXT_STEPS`, the suggested next step per code.
- **`sentences.ts`** (190) — `GENERIC`, `ErrorLang`, `AR_ERRORS`, `EN_ERRORS`.
- **`describe.ts`** (73) — `describeError`, `errorSentence`, `errorTextFor` and
  the generic fallback step they use.
- **`index.ts`** (25) — the original file header, kept word for word, and the
  nine names the old file exported.

Adding a code is still one place: the code list, its two sentences and its next
step, then `i18n` picks it up. Nothing that imports `./error-messages` changed.

Checks: `typecheck:web` clean, `test:web` 88 pass 0 fail (the parity test and the
code tests both read through the new index), `build:web` ok.

### الدفعات (batches) into a folder (2026-12-18)

`web/src/Batches.tsx` was 570 lines: the list with its filters and pager, and the
aside that opens one batch with its correction form and its movements. It is
`web/src/Batches/` now:

- **`index.tsx`** (426) — the page: the two reads, the filters, the table, the
  pager, and the correction flow with its reload.
- **`BatchPanel.tsx`** (235) — the aside: what the batch is, the correction form
  when an admin may make one, and the movements table with its "more" button.

The panel takes the batch and the handlers as explicit props, so the state and
the reload after a correction stay in the page. The movements table keeps its row
type because the rows arrive as a typed prop, not through an indirection.

Checks: `typecheck:web` clean, `test:web` 88 pass 0 fail, `build:web` ok, and
every batches combination of the QA walk passed as far as the run got (15 of them
across 360x740, 768x1024 and 1366x800, both languages, both themes, plus the
storekeeper variants), 0 findings.

### Loading: one download became a first screen and the rest on demand (2026-12-18)

The build shipped everything in one file: `index-*.js` at 887.32 kB (244.72 kB
gzip), plus 62.95 kB of CSS, and the build warned that a chunk was over 500 kB.
A storekeeper opening the app on a phone downloaded every table, every form and
both languages before the home screen could draw.

What changed:

- **`web/src/app/Screen.tsx`** — Home stays in the first download, because it is
  the tab the app opens on. The other 22 screens are `lazy()` now, each fetched
  the first time it is opened, and the switch sits in one `Suspense` whose
  fallback is the skeleton the screens already use while a list loads. A screen
  the role may not open, and the conflict screen, still draw without waiting.
- **`web/vite.config.ts`** — `manualChunks` gives React (with `react-dom` and
  `scheduler`) and the translation runtime their own files. They change far less
  often than the app, so a returning phone keeps them and only the app chunk is
  replaced.

The numbers, from `npm run build:web` on both sides:

| | before (0826e3a) | after |
| --- | --- | --- |
| app entry | 887.32 kB / 244.72 gzip | 324.59 kB / 93.19 gzip |
| react | — | 221.72 kB / 68.98 gzip |
| i18n runtime | — | 49.39 kB / 16.26 gzip |
| css | 62.95 kB / 10.99 gzip | 62.95 kB / 10.99 gzip |
| **first load** | **950.27 kB / 255.71 gzip** | **658.65 kB / 189.42 gzip** |

So the first download is 291.62 kB smaller (66.29 kB smaller gzipped, -25.9%),
and the over-500-kB warning is gone. The 22 screen chunks are 6.0 to 34.4 kB
each (Batches 10.74, Counts 17.40, Movements 18.48, Import 25.69, Dispatch
26.92, Reports 29.36, Permits 34.44), so opening one screen costs one small file
rather than nothing at all.

Where the rest of the first download goes, measured by building with the four
groups forced into their own files (that build was not committed):

- react-dom and friends 227.42 kB / 71.54 gzip
- **the two languages' text 162.69 kB / 47.53 gzip**
- the api client 67.20 kB / 16.41 gzip
- the i18next runtime 43.91 kB / 14.03 gzip
- the app shell and everything shared 108.79 kB / 33.12 gzip

The language text is the next real lever: half of it is English, which an
Arabic-first app only needs if the reader switches. Splitting it by language
would take about 81 kB (24 kB gzipped) off the first download, but it puts a
serial fetch in front of the first paint and makes the in-place language switch
asynchronous, and that switch exists because a reload used to sign people out
(`web/src/lang.ts`, owner 2026-12-14). I did not take it on my own; it is worth
a decision of its own.

The api client is in the first download because Home asks it for the session and
the counts, and every screen imports from the same `./api` index. The mock
fixtures are part of that 67.20 kB; they cannot be dropped from a production
build without changing what `?mock=1` does, which is how the screenshots and the
QA walk are taken.

Proven on this machine: `typecheck:web` clean, `test:web` 88 pass 0 fail,
`build:web` ok with no chunk warning, 15 QA combinations at 1366x800 Arabic
light across six screens and three roles with 0 findings, and every one of the
22 screens opened from the **production build** served by `vite preview` in mock
mode, each fetching its own chunks, no failed asset request.

Not proven here: there is no Lighthouse and no throttled network on this
machine, so these are transfer sizes from the build, not measured load times;
the service worker's caching of the new chunks was not re-tested; and the full
732-combination QA matrix was not walked.

### One language at a time (2026-12-18)

The two languages were one object in `web/src/i18n/index.ts`, so an Arabic-first
phone downloaded every English sentence before it could draw the home screen. The
measured cost of both was 162.69 kB (47.53 kB gzipped), and the Arabic half alone
is 94.22 kB.

What changed:

- **`web/src/i18n/ar/index.ts` and `en/index.ts`** — each language assembles its
  own areas. `web/src/i18n/index.ts` keeps the assembly rules: it loads one
  language at start, and fetches the other through `import()`.
- **`startI18n(lang)` is async** now, so `main.tsx` renders after the starting
  language has landed. `fallbackLng` is the same language rather than English:
  the parity test holds both trees to the same keys, so an English fallback could
  only ever leak an English sentence onto an Arabic screen.
- **`main.tsx`** preloads the other language in an idle callback (a 1.5 s timer
  where `requestIdleCallback` does not exist), so the switch is instant for
  anyone who presses it after the first seconds.
- **`web/src/lang.ts`** — `switchLanguage` is async and sets a "switching" flag
  while it waits. `Screen.tsx` reads that flag through `useSyncExternalStore` and
  draws the same `Skeleton` a list draws, so a switch pressed before the other
  language arrived shows the skeleton rather than a blank or a jump. Nothing
  reloads: that was the whole point of the in-place switch (`lang.ts`, owner
  2026-12-14).
- **`parity.test.ts`** reads the two language files directly instead of the
  merged object, and still fails when a key exists in one language and not the
  other.

The numbers, from `npm run build:web`:

| | before this commit | after |
| --- | --- | --- |
| app entry | 324.59 kB / 93.19 gzip | 163.06 kB / 46.07 gzip |
| react | 221.72 kB / 68.98 gzip | 221.72 kB / 68.98 gzip |
| i18n runtime | 49.39 kB / 16.26 gzip | 49.39 kB / 16.26 gzip |
| Arabic words | — (inside the entry) | 94.22 kB / 25.86 gzip |
| English words | — (inside the entry) | 68.19 kB / 21.89 gzip, fetched in the background |
| css | 62.95 kB / 10.99 gzip | 62.95 kB / 10.99 gzip |
| **first load** | **658.65 kB / 189.42 gzip** | **591.34 kB / 179.17 gzip** |

Against the 0826e3a build that started prompt 9, the first download is now
358.93 kB smaller (76.54 kB gzipped, -29.9%). English never reaches a phone that
stays in Arabic.

Proven on this machine, against the production build served by `vite preview`:
Arabic start draws Arabic; an English start draws English with `dir="ltr"`; the
menu's language item switches in place with no reload and writes `shaheen.lang`;
and with the English chunk held back by a route rule, the switch showed the
skeleton and then the English screen, no console errors in any of the three.

Not proven here: no measured load times (no throttled network or Lighthouse on
this box), and the full QA matrix was not walked - the language cases of the
suite were run separately (15 combinations, 0 findings).

### The barrel's cycle, not the warning (2026-12-18)

The loading commit made Rollup print 95 warnings of the same shape: an export of
`ui/surfaces.tsx` or `ui/toast.tsx` was re-exported through `ui/index.ts` while
the two modules depended on each other, which Rollup says will likely break the
execution order.

The cause was not the chunk settings, it was the barrel: `surfaces.tsx` and
`toast.tsx` both imported `Button` from `./index`, the file that re-exports them.
Two modules importing the barrel that exports them is a cycle in the source, and
splitting the build differently would only have hidden it.

So the fix is the source: both files import `Button` from `./button` now. Nothing
outside `ui/` imports the barrel from inside it, so the cycle is gone and the
build prints no such warning. Grouping the ui files into one chunk was the other
way; it would have left the circular import in the code and made the ui files
un-splittable later.

Checks: `build:web` prints no "reexported through" warning (95 before, 0 after)
and the chunk sizes are unchanged - app entry 163.06 kB / 46.07 gzip, react
221.72 / 68.98, i18n 49.39 / 16.26, Arabic 94.22 / 25.86, English 68.19 / 21.89.
`typecheck:web` clean, `test:web` 88 pass 0 fail, 11 QA combinations at 1366x800
Arabic light across five screens, 0 findings.

### Prompt 10, first slice: the quick search and the words it matches on (2026-12-18)

**`web/src/arabic.ts`** — the folding every search box now shares. The short
vowels and the tatweel come off, أ إ آ ا are one letter, ى and ئ become ي, ة
becomes ه, ؤ becomes و, Arabic-Indic digits become Latin, and runs of whitespace
collapse. `matchesArabic` asks whether a folded text contains a folded word, and
`arabicScore` orders the answers: the same word first, then a name that starts
with it, then a word inside it.

**`web/src/recent.ts`** — the screens and the records used lately, newest first,
eight records and three screens, in `localStorage`, with listeners so the shell
redraws when it changes. Home is not remembered: nobody returns to it.

**`web/src/CommandPalette.tsx`** — Ctrl+K (Cmd+K on a Mac), and a "بحث سريع" button
in the top bar that carries the hint. Three groups: the screens this role may
open, filtered with `canOpen`; the records opened lately; and the server's answer
to the same words through the existing `searchAll`, debounced by 220 ms and
discarded if a later keystroke has already asked its own question. Enter opens
what is highlighted, the arrows move, Esc closes, and the keys are read on the
input rather than on the window so a letter that is also a shortcut cannot fire
one. The list is a real `listbox` with `aria-activedescendant`, so a reader hears
which row is current.

**`web/src/Shortcuts.tsx`** — `?` opens the list of keys, from anywhere the
keyboard is not already in a field.

**The shell** remembers a screen when it is opened, remembers a record when a
search hit opens one, and shows the last three screens as a "الأخيرة" group at the
top of the side navigation.

One thing to know: `searchAll` has no mock branch, so in mock mode the search
group of the palette stays empty and the request goes to an API that is not
running. That is how the top-bar search already behaved; the palette catches the
failure and shows nothing rather than an error.

Checks: `typecheck:web` clean, `test:web` 107 pass 0 fail (19 new cases across
`arabic.test.ts` and `list-state.test.ts`), `build:web` ok, 40 QA combinations
across home, permits, batches, settings and the three roles at 360x740 and
1366x800, both languages, light and dark, 0 findings. In the production build:
Ctrl+K opens the palette, typing "دف" lists الدفعات, Enter lands on the batches
screen, `?` opens the five shortcuts, and both were looked at as screenshots.

Still to do for prompt 10: the URL state for the seven lists, the column chooser,
the sticky filter bar and the export-this-view button, the bulk actions, and the
Recent group in the More sheet.

### Prompt 10, second slice: the ledger's filters live in the address (2026-12-18)

**`web/src/use-list-address.ts`** — `useOpeningListState` reads what a list opens
with (the address, then the screen's memory, then nothing) once, on mount, and
`useListAddress` writes the state back with `replaceState`, keeping `?mock=1`,
`?lang=` and `?tab=` untouched, and remembers it per screen.

The movements ledger is the first list on it: the item, the expiry date and the
kinds of movement are `?item=`, `?expiry=` and `?type=` now, and the page is
`?page=`. A storekeeper who filtered to one batch and opened its permit comes
back to the same rows, and a reload keeps the filter.

Checks: `typecheck:web` clean, `test:web` 107 pass 0 fail, `build:web` ok. In the
production build: choosing an item writes `&item=it-1`, `?mock=1` and `?tab=`
survive, and a reload comes back with the same item chosen.

The other lists followed the same way: the register (`?q`, `?status`,
`?direction`, `?from`, `?to`), the stock list (`?q`, `?band`, `?item`, `?expiry`),
the items (`?q`, `?category`, `?inactive`), the accounts (`?q`, `?role`) and the
audit trail (`?from`, `?to`). Approvals has nothing to keep: it is one queue with
no filters and no pages.

The More sheet on a phone now opens with the same "الأخيرة" group the side
navigation has.

**`web/src/columns.ts` and `web/src/ColumnChooser.tsx`** — the column chooser a
desk table carries: a small popover of checkboxes, the hidden keys stored per
screen, and the last visible column cannot be turned off (a table with no columns
answers nothing). Only the hidden keys are stored, so a column added later shows
up rather than staying invisible because somebody hid its neighbour.

**`web/src/DeskTable.tsx`** — the DataTable with the chooser over it. The six desk
tables that carry filters now use it (the ledger, the register, the stock list,
the items, the accounts, the audit trail), so each of them got one line changed
and the chooser works the same way on all of them. On a phone the chooser is not
drawn and nothing is hidden: a card is not a row of columns.

**Sticky bars.** The filter rail of a desk screen (`.work-side`) and the ledger's
own filter line stay in view while the list beside them scrolls, and the approval
queue's decisions sit in a `.bulk-bar` that stays at the top of the list with the
count in it, so a decision on twelve permits does not need a scroll back up. The
count moved out of the page header, where it appeared twice.

**Export this view.** The movements ledger already had it (`exportLedger`, which
sends the active item, expiry and type filters to `/exports/ledger.xlsx` and
prints the ledger PDF), and every reports section has its own print and export.
The other lists - permits, batches, items, users, audit - have no export endpoint
in the API, and adding a button there would mean inventing a request, which the
brief forbids, so they have none and that is a gap to fill server-side first.

**Bulk actions.** The approval queue already had them from the earlier work:
checkbox selection through the DataTable's `selection`, a count, approve and
reject over `bulkApprovePermits`/`bulkRejectPermits` and the submission pair, and
a reason dialog for a rejection because a rejection without a reason is not
something the record should hold. What changed here is the sticky bar and that
the count is stated once.

