# Changelog

## Unreleased

## 0.9.0 — 2026-12-30

### For whoever runs it

- **The data repository** takes two changed files,
  `schemas/quotes.schema.json` and `scripts/validate.ts`, before the App of
  this release writes to it: its validator refuses the two new fields of a
  quote without the first, and some quantities the App saves (`10000.005`)
  without the second. No migration and no other change.
- The API and the tools for agents refuse some writes they accepted before:
  `quote_frozen`, `payment_settled`, `value_follows_quote` and
  `currency_in_use`, all 409. The texts say what to do instead.
- **A sent or approved quote changes only as a new revision.** Whoever edited
  one in place finds its fields closed; the internal note and the acceptance
  of the terms stay open.

### Fixed

- **A quote already sent stays as it was sent.** A sent or approved quote
  could be edited in place, a superseded or cancelled one rewritten through
  the API and the tool `save_quote`, and any of them turned back into a draft
  in the list of quotes; all of it is refused now. Its print followed later
  changes of the supplier in Settings and of the contact; a quote that is no
  longer a draft now holds a copy of both (`supplier`, `contact`). One sent
  before this release gets its copy with its next save or change of status.
- Saving a quote no longer moves it to another deal or changes its status:
  the first left the old deal naming a quote it did not have, the second an
  approved quote without its day and without the deal following it.
- The new revision of a quote sets the deal's value even when its issue date is
  earlier than that of the one before it, or the one before it was approved.
- An amount whose mark does not part thousands is refused: `1,5` in English
  was read as 15.00 and `12,34` as 1,234.00, in a quote and in an import.
- The note of a month changed by somebody else during its editing is no longer
  overwritten: the page says so and the save is refused.
- The validator of the data repository no longer refuses a large quantity with
  three decimals that the App had saved.
- **An invoiced or paid payment is not lost.** Winning a deal again with new
  payments, reopening it, or editing its plan could drop the payment or move
  it under its invoice. Every write refuses that until the invoice is taken
  back, and the editor locks such a payment and the split of its plan.
- **A won deal has the value of its quote.** Closing it at another value is
  refused; before, the two differed and the forecast followed the wrong one.
- A cancelled or superseded quote no longer sets the value of a deal without
  another quote, as the App said when it cancelled one.
- A new deal, or another deal, is not given to a salesperson who left. They
  keep the deals they have.
- The currency cannot change while quotes are written in another one, and the
  editor of a quote shows the quote's own currency.
- A quote line whose price × quantity is more than an amount may be, or lines
  whose sum is, no longer break the editor: it marks the line or the total and
  does not save, and the API answers 422 `invalid_record` instead of 500.
- The tool `create_quote` writes the quote with its quantities and discounts
  at once; when they were refused, a quote with a quantity of one stayed.
- An import no longer creates the company or the salesperson of a row it
  refused, unless another row needs them. A CSV with a quote that never ends,
  or with text after a closing one, is refused with its row; it swallowed the
  rows after it.
- A quote line changed to another price list item takes that item's
  description, unless the person wrote their own.
- Preview and print saves unsaved changes of the quote first, and the change
  of the language asks before it drops unsaved settings.
- A split of a few hellers among many payments no longer ends below zero.
- `get_forecast` returns the overdue payments of every year (`overdue`), and
  the skill `weekly-pipeline-review` reads them there; those of last year were
  missing.
- Texts: the notice on a draft's print no longer asks to mark the quote as
  sent before it is, and the description of the App says what the forecast is.
  `docs/adoption.md` and Getting started no longer promise an import of the
  price list. The agent has no tool to write the settings, the salespeople and
  the price list, so their steps ask it to prepare them for the person to enter.

## 0.8.1 — 2026-12-30

### For whoever runs it

- Bun 1.5.0 instead of 1.4.4, which has a published advisory rated high
  (GHSA-p268-p2w7-qr8x, fixed in 1.4.5). The version stands only in
  `app/v3/package.json`; the CI reads it from there. The App does not change.
- The CI runs on Linux only. `.github/workflows/windows-portability.yml` is
  gone, and so is the test that every path checks out on Windows. An
  Organization that wants its App checked on Windows keeps that workflow as
  its own.
- **The data repository** takes two files of `templates/data-repo/` with this
  release: the new `package.json`, which names Bun 1.5.0 and nothing else, and
  `.github/workflows/validate.yml`, which reads the version from it. Take them
  together: the workflow fails without `package.json`.

## 0.8.0 — 2026-12-06

### For whoever runs it

- The stack profile release `app-data@2027.06` (with the changes of 2027.05):
  `@lazurio/module-kit` v0.10.0 instead of v0.7.0. On an Application host the
  App listens on the unix socket the host names
  (`LAZURIO_RUNTIME_LISTENER_APP_SOCKET`), which only its own account and root
  reach and only the gateway connects to; in an Environment it listens on host
  and port as before (`serveOptions`, in `app/v3/src/server/serve.ts`). On the
  socket its own origin is the external one alone, with no loopback page.
  Without this, a production App on module-kit 0.9.0 or later does not start
  on an Application host, which names only the socket.
- In production nobody on the server is the App's Admin without the gateway's
  statement (module-kit 0.9.0, `appAccess`): a request to the loopback, or a
  production runtime without an external origin, learns nothing (403) instead
  of reading as the Environment's own entry. Requests through the gateway
  count as before, on a socket or a port alike. **For the Admin taking this
  release:** anything on the Application host that called the App directly
  (a script, a cron job or a health check of its own on `127.0.0.1` or the
  socket) stops getting data and gets 403 `forbidden` for every API call;
  `/healthz` still answers. Such a caller has to go through the gateway with
  a person's or a sibling Module's sign-in instead.
- module-kit 0.10.0 lets whoever has the whole Environment view a STAGING or
  DEV version as an Application User (the cookie `lazurio-view=user`, set by
  the label of Lazurio's version frame). Deals gives an Application User and
  an Application Admin the same rights, so the view shows the same App; it is
  a view, never access control, and production ignores it.
- Taking this release in an Organization changes nothing in its data or its
  data repository.

### For whoever adopts it

- In a personal space Deals can use the person's own design system,
  adopted as the module `brand` (LazurioPlatform root decision 0261): the
  pin `git+ssh://git@github.com/<login>/brand.git#v<version>` passes the
  Module's design system test like an Organization's
  `<Org>/design-system.git`; `docs/adoption.md` says when to switch to it.

## 0.7.0 — 2026-12-06

### For whoever adopts it

- Deals can be adopted into a person's personal space as well as into an
  Organization (root decision 0261 of LazurioPlatform). It is one procedure
  in `docs/adoption.md`; in the personal space the person founds the module
  alone with `lazurio module create personalspace/deals --stack vite-react
  --data`, both repositories are private repositories of their own account,
  there are no Teams and no approvals by others, and it never runs in
  production. Nothing changes for an Organization's adoption or for a copy
  already adopted.

## 0.6.0 — 2026-12-04

People who take Deals are guided through making it their own.

### For whoever uses it

- **Getting started** at the top of the overview: your company, salespeople,
  price list, companies and deals, and mail with your agent. Each step says
  what to do, ticks itself off by the data (the company is no longer the
  placeholder, there is a salesperson, an item, a deal, an e-mail activity),
  opens its page and copies a sentence for your agent ("Zadat agentovi" /
  "Ask your agent"). It can be hidden and disappears when every step is done.

### For whoever takes it

- The steps live in `docs/getting-started.json`; the App reads them and
  `docs/adoption.md` ("Getting started with the person") has the agent walk
  the person through the same steps and invent nothing.
- The design system moves to `github:LazurioTemplates/design-system#v3.1.0`
  (the component `GettingStarted`).
- `bun run dev:demo cs empty` starts the demo from the empty start, as an
  adopted Module does.

## 0.5.0 — 2026-12-04

0.5.0 gives Deals Lazurio's own App look from the design system 3.0.0. The
data does not change: an Organization on 0.4.0 takes the release as a merge,
without a migration. An Organization on its own design system keeps its
brand: every colour still comes from the design system's tokens.

### For whoever uses it

- **The frame of Lazurio.** A grey column with the module's stone, the App's
  name and the Organization, and a simpler navigation: one item for deals,
  with All, Active, Won and Lost as chips on the list itself. Every page head
  is a title, a line of state and one action; a record shows where it sits
  above its title.
- **Changes waiting to be published** are a blue bar above every page that
  says how many and opens Draft & publish.
- **The overview** shows this month's forecast in the deep band with the next
  six months (invoiced and planned) and the open pipeline and what is on the
  way; the pipeline with chips by salesperson, a probability meter per stage
  and lifted cards (three per stage, the rest one click away); the deals
  closing soonest and the overdue payments as tables. The figures of the last
  90 days are on the statistics page.
- **Colour with a meaning.** Charts use the data colour (blue), an open stage
  shows its probability as a small meter, won and lost keep their result
  colours, overdue items carry an icon and a word, and no label is set in
  capitals. The dark theme is Grafit.

### For whoever takes it

- The design system moves to `github:LazurioTemplates/design-system#v3.0.0`.
  An Organization on its own design system takes its release 3.0.0 (or
  later) first: the App uses the frame, the band, the meter and the plain
  badges of 3.0.0.
- `src/ui/stone.png` is the module's stone, a Lazurio brand asset outside the
  MIT License (`NOTICE.md`). An Organization keeps it inside Lazurio or
  replaces it with its own mark.
- `styles/look.css` no longer overrides the design system's components; an
  Organization that changed it merges its own sizes on top of the new file.

## 0.4.0 — 2026-11-30

### For whoever runs it

- The stack profile release `app-data@2027.04`: `@lazurio/module-kit` v0.7.0
  instead of v0.6.0, which adds the DEV frame. `app/v3/bunfig.toml` registers
  `bunDevFramePlugin` (`app/v3/src/dev-frame.ts`) for the page Bun bundles in a
  development run, so a run an agent starts from a worktree with
  `LAZURIO_RUNTIME_SHELL_SCRIPT` wears Lazurio's blue DEV frame
  (`<lazurio-buddy version="dev">`); STAGING, production and the build get
  nothing. Nothing else changes.

## 0.3.0 — 2026-11-28

0.3.0 gives Deals a quieter, denser look and a round of UX fixes. The data
does not change: an Organization on 0.2.0 takes the release as a merge,
without a migration. An Organization on its own design system keeps its
brand: every colour still comes from the design system's tokens.

### For whoever uses it

- **A quieter, denser look.** Small type and two weights, grays in steps of
  the ink, hairlines instead of borders, dense table rows, tinted pills for
  stages and quote statuses (also where they are chosen in a row), the
  navigation with icons and counts on a gray frame and the page on a white
  panel set into it. A page starts with one quiet row: where it sits and its
  actions; a record's page adds its name as a large title. The board, the
  overview's pipeline, the tiles, the charts and the dialogs follow the same
  language, in the light and the dark theme.
- **The forecast by month is a column chart**: paid, invoiced, overdue and
  still planned stacked per month, the quarters under them. A column opens
  its month and still takes a won deal dragged onto it. The months under the
  chart are rows that open; the current month is open.
- **Quote lines as a compact table**: one row per line (item with its
  description and price-list code, quantity, unit, unit price, discount,
  total); on a narrow screen a line wraps to the item, then the numbers.
- **A new contact in a dialog**, from the contacts and from a company.
- **The language in the settings**: Czech, English or as in Lazurio, for the
  person in this browser only.
- **Statistics**: four main tiles (won, value won, conversion, pipeline) and
  the supporting four in a smaller row.
- **Unsaved changes** keep the save at the bottom of the screen on a deal, a
  company, a contact and a salesperson.
- **A closed deal** shows one button, „Upravit uzavření“; turning a won deal
  into a lost one, or back, is inside that dialog. The closing buttons say
  what they do („Označit jako vyhraný“, „Označit jako ztracený“).
- **Quieter pages**: the overview's pipeline cards carry no stage select, the
  deals table no quote dot, page subtitles are one short line or none.
- **Phones**: the navigation folds behind a Menu button, tables keep one line
  per row and scroll sideways, tiles fit at 320 px, dialogs open as a sheet
  from the bottom.

### For whoever changes it

- **The look layer** `app/v3/src/ui/styles/look.css` (see
  [`docs/extending.md`](docs/extending.md), "The look of the App"): sizes and
  density on top of the design system (`--deals-*`); colours stay its
  `--ds-*` tokens. The App's CSS is its layout plus this layer (`AGENTS.md`).
- **The language** comes from `?lang`, then the person's choice
  (`readLocaleChoice` in `src/ui/locale.ts`, kept in the browser), then the
  Lazurio profile, then Czech.
- `useRecordForm` tells whether a form has unsaved values (`touched`).

## 0.2.0 — 2026-11-26

0.2.0 brings Deals to the structure of a mature sales pipeline: salespeople
as records, a price list, quotes with revisions, a forecast that is the
payment plans of won deals, statistics against the previous period, a record
of commercial terms and a CSV import. The data changes shape; an Organization
on 0.1.x migrates it (below).

### For whoever runs it

- **Salespeople are records.** `salespeople` (`S-0001`): name, role,
  contacts and whether still active. A deal names its salesperson by id
  (`ownerId`) instead of a free name; somebody who left stays, inactive, and
  an open deal of theirs is a warning.
- **The settings grow** (`deals.settings.v2`): deal types, the billing
  entities that issue quotes and invoices, what a new quote starts with (VAT
  rate, validity, sections, units, the texts of the terms, the version and
  address of the commercial terms) and the days an invoice is due; a company
  may have its own.
- **Deals** (`deals.deal.v2`) carry a deal type, a billing entity, the quote
  their value follows and, once won, a payment plan.
- **The price list** (`pricebook`, `I-0001`): items with a code, a unit, a
  price without VAT and a quote section; an item no longer sold stays,
  inactive.
- **Quotes** (`quotes`): a quote of a deal from the price list and the
  settings, with lines in sections, quantities to three decimals, discounts,
  one VAT rate or reverse charge, a reserve for changes and the customer
  copied as it was. Every revision is a record of its own
  (`Q-2026-0001-r2`), so what was sent never changes; statuses draft,
  active (sent), approved, superseded and cancelled. A line is rounded half
  up once, the VAT once per quote. While a deal has a quote with lines, its
  value follows its primary quote (the one it names, else the approved one,
  else the newest live revision), saved in the same write. A print view
  makes the PDF; the App sends nothing.
- **A record of the commercial terms** on a quote: business or consumer, the
  version and address of the terms, when and how the customer accepted them,
  and per area whether the standard terms apply. Never the legal text.
- **The forecast is the payment plans of won deals**, no longer a weighted
  pipeline: each payment planned, invoiced, overdue or paid, by month and
  quarter of a year, with what is invoiced, paid, overdue and on the way,
  grouped and filtered by salesperson, deal type and billing entity, plus
  manual rows (`forecastEntries`) and notes on a month (`forecastNotes`). A
  won deal without a plan waits among the unassigned. Winning a deal plans
  its payments or leaves it unassigned; a plan adds up exactly to the value,
  a split by shares gives the last payment what is left.
- **Statistics against the previous period** of the same length: won, lost,
  new deals and quotes, conversion, average win and cycle, the open
  pipeline, a leaderboard of the salespeople, charts by week or month, the
  won value day by day, every number with the deals behind it; period
  presets from today to last year; filters by salesperson and deal type.
- **A CSV import** of companies, contacts and deals with a preview row by
  row, written as one draft.
- **The App**: a navigation in sections, the deals as a table with sortable,
  movable and resizable columns kept per viewer or as a board by stage with
  drag and drop, and pages for the quotes, the price list, the salespeople,
  the forecast, the statistics and the import.
- **The storage port** gains generic `list`, `get`, `save`, `saveAll` and
  `remove`: a write of several records of any collections is checked whole
  and written whole or not at all, and a removal is refused while another
  record names the record. The shared contract suite covers them.
- **New rules across records**: a salesperson, a deal type, a billing entity
  and a quote a record names exist; only a won deal has a payment plan and
  a planned one adds up to the value; an invoice's due date and payment are
  not before it; a quote's id, sections and lines agree. Warnings: a value
  that differs from the quote, two approved quotes of a deal, approved terms
  without evidence of their acceptance.
- **Tools for agents**: `list_salespeople`, `list_pricebook`, `list_quotes`,
  `get_quote`, `create_quote`, `save_quote`, `set_quote_status`,
  `revise_quote`, `plan_payments`, `mark_payment` and
  `create_forecast_entry`; `get_forecast` takes a year and filters,
  `get_stats` filters, and the deal tools take `owner_id`. Every one of them
  writes a draft or only reads; `publish_draft` stays the one publication.
- **Skills**: a new `prepare-quote` prepares a quote from a message or a call
  note as a draft, from the price list where it fits, never inventing a
  price and never sending it; `create-deal-from-message` names the
  salesperson by id; `weekly-pipeline-review` reads the payment-plan
  forecast, what is overdue and what is unassigned; `close-deal` plans the
  payments of a won deal or leaves it unassigned.
- **The starts** carry the new collections; the `sample` has three
  salespeople, a price list, quotes in every status but cancelled, payment
  plans in every state and manual forecast rows, fictional only.

### For whoever adopts it

- **The data must be migrated.** The App of 0.2.0 does not read 0.1 data:
  `bun run migrate <data directory> [--lang cs|en] [--write]` turns the
  names of the salespeople into records, moves the deals to `ownerId`, keeps
  a 0.1 quote reference in the description, gives the settings what a new
  quote starts with and leaves every won deal unassigned in the forecast. It
  stamps every record it writes and is idempotent.
- **The data repository** takes the release's `schemas/` (five new, three
  changed) and `scripts/validate.ts`, which now checks the shapes the quotes
  use.
- **The order**: the Module's pull request, then in its worktree the
  schemas, the migration and both validations in the data checkout, the
  review and the publication of that draft in the App, and the merge of the
  Module right after, all on the person's word (`docs/adoption.md`, "Taking
  0.2.0"). Afterwards the person checks the salespeople it created, fills
  the deal types, the billing entities and the price list, and plans the
  payments of the won deals that should count in the forecast.

## 0.1.2 — 2026-11-26

### For whoever adopts it

From the first adoption tried end to end, in an example Organization:

- **What GitHub enforces, and what the Organization requires.** On GitHub
  Free, private repositories have no rulesets or branch protection and
  GitHub answers 403 "Upgrade to GitHub Team"; the adoption now reads the
  plan first and no longer takes that for a missing right. It reports per
  pull request what GitHub enforces and, separately, what the
  Organization's own working rules require, since a review agreed there
  holds where GitHub enforces nothing. Where missing rights keep it from the
  rules, it prepares a request to someone who has them, and never invents
  the rules.
- **The default Team first.** It recommends the Team the root marks as
  default and says what a Team is here.
- **A private design system** may install in the Module's CI after all; the
  guide no longer says it cannot.
- **The last step in the handoff.** The access of Teams in Přehled
  Organizace is named as the step that stays open.

## 0.1.1 — 2026-11-25

### For whoever adopts it

- **An existing pipeline first.** Before the plan, the adoption looks for a
  Module that already keeps the Organization's deals, customers or pipeline,
  under any name, and asks the person whether Deals goes beside it, replaces
  it (without touching it) or serves only as a pattern; without an answer it
  adopts nothing (`docs/adoption.md`, step 1.4).
- **The scaffold's own files go.** After the merge of the release, the
  adoption removes every file under `app/v3/` the release does not have, by
  one loop over `git ls-files`, instead of a fixed list that missed what
  `lazurio module create --data` adds today (`src/server.ts`,
  `src/app-server.ts`, `src/agent-tools.ts`, `tests/store-contract.test.ts`
  and their tests); left behind, they failed the Module's checks. A test runs
  the loop.
- **Teams the command accepts.** The adoption offers only Teams the root's
  `lazurio.organization.json` declares, that GitHub has under their bound
  slug and, where the binding names an id, with that id (every page of
  the list), and stops before the plan when none is, instead of meeting
  `unknown_team`, `team-not-on-github` or `team-binding-mismatch` at the
  command.
- **Who approves, said up front.** For each of the three pull requests
  (the root's default branch, the new Module's `main`, the data's `v3`) the
  adoption reads the rulesets, the Organization's rulesets that reach new
  repositories and the branch protection, and the plan says what each
  requires and who could approve, or that it cannot be established yet;
  when the person is the only one who could, it says so before anything is
  created, never proposing a bypass (step 1.7).

## 0.1.0 — 2026-11-25

The first release of Deals, a sales pipeline for a Lazurio Organization, on
the stack profile `app-data@2027.03` (Bun 1.4.4, `@lazurio/repository-db`
v3.4.0, `@lazurio/module-kit` v0.6.0) and the design system v2.2.0.

### For whoever runs it

- **The data.** Settings with the stages of the pipeline (exactly one won and
  one lost stage), loss reasons, salespeople, the currency and the ARES
  switch; companies, contacts, deals and activities as Zod schemas in
  `app/v3/src/domain/`, with their JSON Schemas generated into
  `templates/data-repo/schemas/`. The Organization's data repository is
  `deals-data`, branch `v3`, checked out as `db/`.
- **Rules across records**, in Czech and English: references that exist, what
  a won and a lost deal need, an IČO checked modulo 11 and used once, a stage
  or a reason a deal uses kept in the settings. An error stops a save and a
  publication, a warning only shows.
- **The forecast and the statistics** as pure functions: the weighted forecast
  by month of the expected close with a bucket for deals without a date or
  past it, won deals by month, and for a period the conversion, the average
  win, the average sales cycle, counts by stage and losses by reason. Amounts
  are whole haléře; weighted amounts are rounded half up once per sum.
- **The storage port** over repository-db and in memory, with the shared
  contract suite: every write stores a new `record.revision`, `updatedAt` and
  `updatedBy`, a stale save is refused with `record_changed` and the revision
  stored now, and Draft & Publish publishes exactly the draft shown.
- **The App**: one Bun process with the HTTP API, health, the client built by
  Vite and an ARES lookup asked only by the server (IČO checked first, 5 s,
  24 h cache, 30 calls a minute). The React interface on the design system
  speaks Czech and English, works at a phone's width, in light and dark, and
  loads nothing from another origin. Who came is read through `appAccess` on
  every request; a copy writes only with `LAZURIO_RUNTIME_DATA_WRITER=true`.
- **Tools for agents** on `/mcp` and as WebMCP tools of the page: reading,
  writing as a draft, and `publish_draft`, the one publication, which an agent
  calls only on the person's instruction. Three skills: create a deal from a
  message, review the pipeline for the week, close a deal.
- **The starts** `empty` and `sample` in Czech and English, fictional only;
  `bun run dev:demo` serves the sample in memory.
- **CI** runs `bun run check` and `bun run build` on Linux, the check on
  Windows, and `lazurio module readiness`, which must say `ready-for-live`.
