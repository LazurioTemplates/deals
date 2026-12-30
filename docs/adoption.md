# Adopting Deals into an Organization or a personal space

This is the procedure an agent follows when a person chooses "Přidat do
Organizace" or "Přidat do osobního prostoru" for Deals in the Lazurio
Marketplace, or asks for it in Chat. It
follows LazurioPlatform
[`docs/marketplace.md`](https://github.com/Lazurio/LazurioPlatform/blob/main/docs/marketplace.md)
and the [Module Standard](https://github.com/Lazurio/LazurioPlatform/blob/main/docs/module-standard.md).

The brief names the **release** (tag and full commit, as the Marketplace
registry records them), the **target Organization**, the **start** (`empty`:
the settings with a ready pipeline and loss reasons, no records; `sample`:
fictional salespeople, companies, contacts, deals across the pipeline,
activities, a price list, quotes, payment plans and forecast rows) and the
**language** of the start (`cs` or `en`). An Organization that already runs
Deals 0.1.x takes 0.2.0 as an update, not as an adoption: see "Taking 0.2.0"
at the end. When the brief does not name the
language, take the person's (the `locale` of the Folder's profile, the
language you speak with them); when it does not name the start, ask.

The target is an **Organization** or the **personal space** of the person
(their Personalspace, root decision
[0261](https://github.com/Lazurio/LazurioPlatform/blob/main/docs/decision-register.md)),
for example a freelancer's or a small business's own pipeline before it
grows into an Organization. It is one procedure: the steps below hold for
both, and a paragraph **In the personal space** says where the personal
space differs. It differs only in who acts, who owns the repositories and
what runs: the person founds the module alone, both repositories are private
repositories of their own GitHub account, there are no Teams and no
approvals by others, and the App runs only in the person's Environment,
never in production.

**Nothing is merged, published, granted, started or sent without the
person's explicit instruction.** The agent prepares pull requests and
requests; every merge, every publish of data and every access change is the
person's Publication. Where the person's rights do not reach, the agent
prepares a request for whoever may do it and goes on with the rest.

## 1. Check rights, name and compatibility

Do all of this live, before showing a plan.

1. **Who acts.** `gh api user --jq .login` is the person's login. Creating an
   Organization's Module needs an active Owner of the Organization:
   `gh api orgs/<Org>/memberships/<login> --jq .role` is `admin`. Otherwise
   prepare a request for an Owner
   (`gh api --paginate "orgs/<Org>/members?role=admin" --jq '.[].login'`): an issue in
   the Organization's root repository with the plan below, assigned to them.

   **In the personal space** the person founds it alone: `lazurio module list
   personalspace --json` lists the personal space without a reason only when
   this Environment's GitHub account holds it. Anything else (no personal
   space here, or another account's) stops the adoption; never adopt into
   someone else's personal space.
2. **The release.** Compare it with the brief. Releases are annotated tags,
   so ask for the commit the tag points to, its peeled ref:
   `git ls-remote https://github.com/LazurioTemplates/deals 'refs/tags/<tag>^{}'`
   must print the recorded commit (asking for `refs/tags/<tag>` alone gives
   the tag object, not the commit). A mismatch, or no line, stops the
   adoption.
3. **Name collision.** The slug is `deals`. Look in the Organization's
   `modules.manifest.json` for a slot with that slug or path, and on GitHub for
   `<Org>/deals` and `<Org>/deals-data`.
   **In the personal space** look in `lazurio module list personalspace
   --json` and on GitHub for `<login>/deals` and `<login>/deals-data`; the
   cases below hold the same, and a slug agreed with the person is used for
   `<slug>` below, everywhere the personal space names it.
   - Nothing there: go on with the slug `deals`.
   - The Organization already runs Deals (an adoption of this template): this
     is not a new adoption. Take the release as an update
     ([`extending.md`](extending.md), "Taking a template release") and tell
     the person.
   - An unrelated Module or repository has the name (an Organization's own
     CRM or pipeline): tell the person what exists and agree another slug
     with them (for example `obchod`); use it below for the Module and
     its `<slug>-data` repository. Never overwrite or merge into it.
4. **An existing pipeline under another name.** A collision of the slug
   is not the only overlap: the Organization may already keep its deals in a
   Module of its own, a CRM, a pipeline or a sales tracker, under any name.
   Read its `modules.manifest.json` (each slot's name, title and
   description) and every one of its repositories on GitHub, all pages
   (`gh repo list` stops at 30 unless told otherwise):

   ```bash
   gh api --paginate orgs/<Org>/repos --jq '.[] | [.name, (.description // "")] | @tsv'
   ```

   Look for one that keeps deals, customers or a sales pipeline. When there is one, stop before the plan and ask the person,
   naming it with its link, which they want:
   - **beside it:** Deals as a second, separate Module; say that the two do
     not share data and that their people will keep deals in two places;
   - **instead of it:** Deals replaces it; this adoption only adds Deals,
     never touches, migrates or archives the existing Module, and moving its
     data over is a plan of its own with the person;
   - **only as a pattern:** nothing is adopted; the existing Module takes
     what it wants from this release (its skills, its tools for agents, its
     forecast) by its own pull requests, and this adoption ends here.

   Go on only with their answer; without one, adopt nothing.
   **In the personal space** read the person's own modules the same way
   (`lazurio module list personalspace --json`) and their repositories
   (`gh repo list <login> --limit 1000 --json name,description`), and ask
   the same question. A CRM the person keeps outside Lazurio (a spreadsheet,
   another service) is the same case: moving its data in is a plan of its
   own, with a field mapping the person checks and nothing lost silently,
   and the old one stays until the person says the new one runs.
5. **Compatibility.** The Organization's Environments run a LazurioPlatform
   release that knows `start_script` and `build_output` (v0.1.11 or newer);
   Lazurio provides Bun. **In the personal space**
   the Environment's LazurioPlatform must also provide a personal module's
   data at its start (Lazurio/LazurioPlatform#1442); `lazurio --version` and
   its release notes say whether it does. Without it the data repository is
   cloned only once, when the module is created, and not again after a
   restoration.
6. **Teams the command accepts.** `lazurio module create` takes a Team only
   when the root's `lazurio.organization.json` declares it (`teams[].slug`,
   otherwise `unknown_team`), GitHub has a Team under the slug its
   `forge_binding.team.asserted_slug` names, or under its own slug without a
   binding (otherwise `team-not-on-github`), and that Team's id is the
   binding's `forge_binding.team.id` (otherwise `team-binding-mismatch`).
   Read both sides, every page of the GitHub list:

   ```bash
   jq -r '.teams[] | [.slug, (.forge_binding.team.asserted_slug // .slug), (.forge_binding.team.id // "")] | @tsv' lazurio.organization.json
   gh api --paginate orgs/<Org>/teams --jq '.[] | [.slug, (.id | tostring)] | @tsv'
   ```

   Offer the person only a declared Team whose GitHub slug is in the list
   and, where the binding names an id, has that id. Recommend first the one
   the root marks `"default": true`, when it qualifies, and say in plain
   words what a Team is here: the group of people who get access to the
   Module and its data. When none qualifies,
   stop before the plan and tell the person which Team is missing or bound
   to another id: an Owner creates the Team or corrects the binding in the
   root; this adoption changes neither.
   **In the personal space** there are no Teams: skip this step.
7. **Who approves the pull requests.** The adoption ends with three pull
   requests and the person merges them: the root's slot (into the root's
   default branch), the Module (into `main` of the new `<Org>/<slug>`) and
   the data (into `v3` of `<Org>/<slug>-data`). For each target read the
   approvals it requires and who may give them. Two things answer that,
   and the plan names both: what GitHub enforces, and what the
   Organization's own working rules require (its root's `AGENTS.md`,
   `CONTRIBUTING.md`, `CODEOWNERS` and any review procedure they point to),
   which hold even where GitHub enforces nothing. First the Organization's
   GitHub plan (`gh api orgs/<Org> --jq .plan.name`): on `free`, private
   repositories have no rulesets and no branch protection, and GitHub
   answers a ruleset question with 403 "Upgrade to GitHub Team…". That is
   no missing right and it settles only that GitHub enforces no approval
   there; whether a review is still required comes from the working rules.
   Then the rules GitHub enforces:

   ```bash
   # the root's default branch: rulesets and classic branch protection
   gh api repos/<Org>/<root>/rules/branches/<default> --jq '.[] | select(.type == "pull_request") | .parameters'
   gh api repos/<Org>/<root>/branches/<default>/protection --jq '.required_pull_request_reviews' # 404: none
   # the Organization's rulesets, which also reach repositories created later
   gh api --paginate orgs/<Org>/rulesets --jq '.[].id'
   gh api orgs/<Org>/rulesets/<id> --jq '{enforcement, target, conditions, pull_request: [.rules[] | select(.type == "pull_request") | .parameters]}'
   # who could approve in the root: write access, and CODEOWNERS when code owners must review
   gh api --paginate repos/<Org>/<root>/collaborators --jq '.[] | select(.permissions.push) | .login'
   ```

   A ruleset counts for a target when it is `active` and its `conditions`
   (`repository_name` include and exclude, `ref_name` include and exclude,
   `~DEFAULT_BRANCH`, `~ALL`) match the target's repository and branch; the
   Module and its data repository do not exist yet, so match their names
   `<slug>` and `<slug>-data` and the branches `main` and `v3`.
   `required_approving_review_count` above 0 means someone other than the
   author approves, and GitHub never counts the author's own approval;
   `require_code_owner_review` means one of the code owners. The new
   repositories' possible reviewers are the Organization's Owners and the
   members of the Teams chosen in step 1.6.

   In the plan, say per target what GitHub enforces, what the
   Organization's working rules require, and who could approve.
   When the person is the only one who could (the Organization's only Owner,
   no other member with write access or among the code owners), say so now,
   not at the third pull request, and ask whom to ask; when the Organization
   has no one, the pull request waits until it adds someone. When a target's
   requirement cannot be established yet (a ruleset whose conditions you
   cannot match with certainty, a 403 or 404 that names missing rights, not
   an upgrade), say exactly that in the plan and read the rules again once
   the repository exists, before asking the person to merge. Where missing
   rights keep you from the rules, prepare a request to someone who has
   them (an Owner) for the access or an authoritative answer, as for every
   right that does not reach; never invent the rules you could not read.
   A free plan's 403 is no such case and needs no request. Never promise a reviewer you have not found,
   and never propose a bypass, an exception in the rules or merging without
   the review.

   **In the personal space** the three pull requests go into the person's
   own repositories (the Personalspace `<login>/<login>_GEN3`, `<login>/<slug>`
   and `<login>/<slug>-data`) and the person merges them; read only what
   GitHub enforces there and what the Personalspace's own `AGENTS.md` asks.

## 2. Show the plan and wait for confirmation

Show the person, in their language and in a few lines:

- when the Organization already keeps its deals in another Module (step 1.4),
  that Module and what the person chose: beside it or instead of it;
- the release (version, tag, commit) and that its code runs in the
  Organization's Environments (`bun install`, the tests, the App);
- the two private repositories that will be created: `<Org>/<slug>` and
  `<Org>/<slug>-data`, in the personal space `<login>/<slug>` and
  `<login>/<slug>-data`, private to the person;
- the Teams that get access, chosen with the person from those step 1.6
  found both declared and on GitHub, never guessed;
- per pull request (root, Module, data) what approval it requires and who
  could give it (step 1.7), or that it cannot be established yet;
  when the person is the only one who could, whom they will ask;
- the start and its language;
- for the `empty` start: the stages of the Organization's pipeline and their
  probabilities, its loss reasons, its salespeople (names, and who is still
  active), its deal types, the entity or entities that issue its quotes and
  invoices (name, IČO, DIČ, address, bank account), what a new quote starts
  with (VAT rate, validity, sections, units, the version and address of its
  commercial terms), the days an invoice is due, its currency and whether
  the App may look companies up in ARES. Take them from the person; whatever
  they do not change stays as the start has it (four open stages, won and
  lost, four reasons, three deal types, one placeholder entity, 21 % VAT, 30
  days, 14 days to pay, CZK, ARES off), and they change it later under
  Nastavení / Settings and Obchodníci / Salespeople; the price list starts
  empty and is filled in Ceník / Price list;
- the pull requests that will wait for them.

Go on only after the person confirms this plan.

## 3. Create the Module and its data repository

From a task worktree of the Organization's root repository:

```bash
lazurio module create <Org>/<slug> --stack vite-react --teams <team,team> --data --dry-run
lazurio module create <Org>/<slug> --stack vite-react --teams <team,team> --data --confirm <plan>
```

This creates the private Module repository with the scaffold, the private data
repository `<slug>-data` on branch `v3` (initialised by `repository-db init`),
and declares both slots in the root worktree. The root's pull request is the
person's to merge.

**In the personal space**, from a task worktree of the Personalspace
(`personalspace/<login>_GEN3/.worktrees/<task>`, on a branch other than
`main`):

```bash
lazurio module create personalspace/<slug> --stack vite-react --data --dry-run
lazurio module create personalspace/<slug> --stack vite-react --data --confirm <plan>
```

`<slug>` is `deals`, or the slug agreed in step 3. It creates `<login>/<slug>`
and `<login>/<slug>-data` (branch `v3`) as private
repositories of the person's account and declares both slots in the task
worktree's `modules.manifest.json`. Commit that file there, push the branch
and open the pull request into `<login>/<login>_GEN3`, as the command's steps
say; merging it is the person's. Lazurio provides the module's data at its
start only once the slot is in the Personalspace's `main`.

## 4. Merge the release into the Module

In a worktree of the new Module, on a branch:

```bash
git fetch https://github.com/LazurioTemplates/deals.git "refs/tags/<tag>"
test "$(git rev-parse 'FETCH_HEAD^{commit}')" = "<commit>"
git merge --allow-unrelated-histories --no-ff --no-commit <commit>
```

The template's tree wins everywhere except the Organization's identity. **In
the personal space** the identity is what the scaffold wrote: `company` is
the person's login, the runtime `id` is `personalspace-<slug>-v3` and the port
lease is from the personal range; keep it exactly, so that the Module never
names its place anywhere else:

| File | Keep from the scaffold | Take from the template |
| --- | --- | --- |
| `lazurio.module.json` | `id`, `company`, `port_leases` | `apps`, `default_app` (both `app/v3/package.json`) |
| `app/v3/package.json` | `lazurio.runtime`: `id`, `company`, `module` | everything else: scripts, exact dependencies, `packageManager`, `title`, `description`, `dev_script`, `start_script`, `build_script`, `build_output`, the listener `app` with health `/healthz`, `preparation` |
| `app/v3/bun.lock`, `biome.json`, `tsconfig.json`, `vite.config.ts`, `src/`, `tests/`, `seed/` | | the template's |
| `.github/workflows/` | | the template's |
| `README.md`, `AGENTS.md` | | the template's; add a section "This Organization's copy" at the end of `AGENTS.md` |
| `.gitignore` | | the template's (it ignores `/db/`) |

Remove every file under `app/v3/` that only the scaffold had, whatever the
Lazurio release created (an `index.html`, `src/App.tsx`, `src/greeting.ts`,
`src/server.ts`, `src/app-server.ts`, `src/agent-tools.ts`,
`tests/store-contract.test.ts`, `seed/.gitkeep` and others): anything the
release does not have would still run in the Module's checks against the
template's code. In the Module's root, after the merge and before its commit:

```bash
git ls-files app/v3 | while IFS= read -r file; do
  git cat-file -e "<commit>:$file" 2>/dev/null || git rm -q -f -- "$file"
done
```

`git status` then shows no file under `app/v3/` that the release lacks. Then
set the Organization's identity:

- `app/v3/config/data-repository.json`: the `remote` of `<Org>/<slug>-data`
  exactly as `db/repository-db.yaml` names it, `branch: v3`;
- `app/v3/src/instance/brand.ts`: the Organization's display name; in the
  personal space the name the person chooses (their own name, or the name of
  their business);
- `AGENTS.md`, section "This Organization's copy": who reviews, where its data
  lives, its own sales rules (who owns which deals, the first stage, when a
  deal counts as lost), so the skills follow them; in the personal space
  "This personal copy", with the same sales rules, whose it is, and that
  moving it into an Organization is planned but not built yet (root decision
  0261), so nothing moves and no move is promised;
- the design system: when the Organization has adopted and released its own
  design system, change the dependency in `app/v3/package.json` to
  `"design-system": "git+ssh://git@github.com/<Org>/design-system.git#v<version>"`
  and run `bun install` (commit `bun.lock`); otherwise keep
  `github:LazurioTemplates/design-system#v3.1.0` and tell the person the App
  shows the example brand until they have their own. In the personal space
  the same holds with the person's own design system, adopted as the module
  `brand` (`design-system` is kept for an Organization's root,
  Lazurio/LazurioPlatform#1436) and released: change the dependency to
  `"design-system": "git+ssh://git@github.com/<login>/brand.git#v<version>"`;
  until then keep the public pin. A private
  design system may not install in the Module's CI
  (Lazurio/LazurioPlatform#915): when the CI fails at `bun install` for
  it, say so in the pull request and run `bun run check` on the
  Environment; when it installs, nothing more is needed. Both pins pass the Module's tests
  (`tests/design-system.test.ts`) as long as they name a released tag
  `v<major>.<minor>.<patch>` and `bun.lock` matches it;
- keep `LICENSE` and `NOTICE.md`: MIT requires the notices.

The template's own contract in `tests/template.test.ts` (the placeholder
identity, its public design system pin and the Marketplace screenshots) is skipped as soon as `company` in
`lazurio.module.json` is the Organization's; the module contract next to it
keeps running.

Commit the merge, then check that the release stays an ancestor; this is what
lets later releases arrive as ordinary merges:

```bash
git merge-base --is-ancestor <commit> HEAD
cd app/v3 && bun install --frozen-lockfile && bun run check && bun run build
```

Push the branch and open a pull request in the Module. Do not merge it.

## 5. Prepare the data repository

In a worktree of `<Org>/<slug>-data`, on a branch from `v3`:

- copy `templates/data-repo/` of the release: `schemas/`, `scripts/`,
  `.github/`, `package.json` (the Bun its CI uses), `.gitignore`, `README.md`
  and `AGENTS.md`;
- in `repository-db.yaml` keep `app` and `data_repo` as `lazurio module
  create` wrote them and take `schema`, `layout`, `generated_manifest` and
  `validate` from the template;
- copy the start into `data/`: `app/v3/seed/<cs|en>/<empty|sample>/` of the
  release becomes `data/`, a directory per collection (`settings/`,
  `salespeople/`, `companies/`, `contacts/`, `deals/`, `activities/`,
  `pricebook/`, `quotes/`, `forecastEntries/`, `forecastNotes/`);
- for the `empty` start, put what the person said into
  `data/settings/settings.yaml`: the stages (exactly one `won` with 100 and
  one `lost` with 0, at least one `open`), the loss reasons, the `dealTypes`,
  the `billingEntities` (the first is the default), the `quotes` defaults,
  `paymentDueDays`, the `currency` and `aresLookup`; and one
  `data/salespeople/S-0001.yaml` … per salesperson (`id`, `name`, `active`,
  and `role`, `email`, `phone` when given), in the envelope
  `schemaVersion: deals.salesperson.v1`;
- run `bun scripts/validate.ts` there and, with the Module's worktree pointing
  `db/` at this branch, `bun run validate:db` in `app/v3` (the rules across
  records); push and open a pull request into `v3`.

## 6. After the person merges

- `lazurio module start <Org>/<slug>`, then open the App by its `runtime.url`
  and check the main path: a new company, a new deal of it, a quote from the
  price list, the deal's move through the stages to won with its payment
  plan, the forecast and the statistics, all saved as a draft.
  Publishing that draft is a Publication into the Organization's data: only on
  the person's instruction, otherwise return it in "Koncept a publikování".
- **Last step: access of Teams.** Set or confirm which Teams reach the Module
  and its data the same way as for every Module, in the Organization overview
  (Přehled Organizace) of Lazurio. The Marketplace has no access list of its
  own. Change access only on the person's instruction.

**In the personal space:** `lazurio module start personalspace/<slug>`, and
the same check of the main path; publishing the draft is a Publication into
the person's own data repository, again only on their instruction. There is
no access step: nobody but the person reaches the personal space, and it has
no production. Deals shared with other people belong in an Organization.
Moving a personal Module into an Organization is planned (root decision
0261, target February 2027) but not built yet: until it is, nothing moves
from the personal space into an Organization, and the agent promises no
move. Today the person would adopt the template in the Organization as well,
beside their personal copy.

## Handoff

Tell the person, with links: the root pull request (slots), the Module pull
request, the data pull request, what each waits for and who decides it, the
last step that stays open until they do it, the access of Teams in Přehled
Organizace (section 6), the
settings still left as the start had them, and any request prepared for
someone with more rights. In the personal space the first is the
Personalspace's pull request, all three are the person's, and there is no
access step.

### Getting started with the person

Once the data pull request is merged, the overview of the App shows Getting
started: the steps of [`getting-started.json`](getting-started.json) (your
company, salespeople, price list, companies and deals, mail and the agent),
each ticked off by the data. Walk the person through the same steps, in their
language, one at a time, and only as far as they want now:

1. Say what the step needs, from the step's `text`.
2. Take what you can from the Organization's own sources (its website, ARES,
   the files the person uploaded to Files in Lazurio, the export of its CRM).
   What you cannot find, ask for with the question tool; never invent a
   company's details, a salesperson, a price or a deal.
3. Prepare the change as a draft of the App (or an import with its preview),
   show it, and publish only on the person's word. The settings, the
   salespeople and the price list have no writing tool and no import: prepare
   the values and the person enters them on the step's page.

The step "Mail and your agent" needs the person's mail connected in Lazurio
(Integrations); when it is not, send them the link to its card and go on
with the other steps.

## Taking 0.2.0

0.2.0 changes the shape of the data: the salespeople become records, a deal
names its salesperson by id and carries its payment plan, and the price list,
the quotes and the manual forecast rows are new collections
([`data.md`](data.md), "The migration from 0.1.x"). The App of 0.2.0 does not
read 0.1 data, and the App of 0.1 does not read 0.2.0 data, so an
Organization that runs 0.1.x takes the release and migrates its data in one
step the person decides. The agent prepares; the person reviews and
publishes.

1. **The Module.** Merge the release's tag as for every release
   ([`extending.md`](extending.md), "Taking a template release"), run
   `bun install --frozen-lockfile && bun run check && bun run build` in
   `app/v3`, push and open the pull request. Do not merge it yet.
2. **The data checkout.** Work in the worktree of that pull request, with its
   `db/` a checkout of `<Org>/<slug>-data` on branch `v3` without a draft
   (publish or return any draft first, in the App, on the person's word).
   Copy the release's `templates/data-repo/schemas/` (five new files, three
   changed) and `templates/data-repo/scripts/validate.ts` into `db/`, so the
   data repository validates 0.2.0 records when they are published.
3. **The migration.** In `app/v3` of the worktree:

   ```bash
   bun run migrate ../../db/data --lang <cs|en>           # says what it would change
   bun run migrate ../../db/data --lang <cs|en> --write
   bun run validate:db
   (cd ../../db && bun scripts/validate.ts)
   ```

   It turns every salesperson name of the settings and of the deals into a
   salesperson record, gives the settings what a new quote starts with, keeps
   a 0.1 quote reference as a line of the deal's description and leaves every
   won deal unassigned in the forecast. Both checks must pass; an error is
   fixed with the person, never by deleting a record.
4. **Review in the App.** Start the worktree's App on a free loopback port
   (`LAZURIO_RUNTIME_LISTENER_APP_HOST=127.0.0.1 LAZURIO_RUNTIME_LISTENER_APP_PORT=<port> bun run dev`)
   and open „Koncept a publikování“ / „Draft & publish“ with the person: the
   migrated records with every changed field, and the schemas and the
   validator as files outside the records, which the person looks at in the
   data checkout. Tell them what to check: the salespeople it created (a name
   written two ways became two salespeople; a deal without one went to
   „Nepřiřazeno“ / „Unassigned“) and the won deals that wait for a payment
   plan. A correction (merging a duplicate salesperson by moving its deals)
   is a change in the same draft.
5. **Publish and merge together, on the person's word.** The person
   publishes the draft on that page; the tools cannot, because it holds
   files outside the records. Right after it, the person merges the Module's
   pull request and `lazurio module start <Org>/<slug>` runs the App of
   0.2.0, so the running App and the data never stay on different versions
   for long. Say so before the publication.
6. **After it, in the App.** The person sets who left to inactive under
   Obchodníci / Salespeople, adds the deal types, the billing entities and
   the quote defaults under Nastavení / Settings, fills the price list
   (Ceník / Price list) and plans the payments of the won
   deals that should count in the forecast (Forecast, „Nezařazené“ /
   „Unassigned“). Each of those is a draft, published only on the person's
   instruction.

Never run the migration on the data of another Organization, never publish its
result without the person's review, and never merge the Module's pull request
while the data are still 0.1.
