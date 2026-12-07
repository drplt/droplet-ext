# Droplet Admin Extension

A browser extension for **Chrome** and **Firefox** that adds a side panel to the [Droplet](https://droplet.io) web app with these tools:

- **Find text.** Search every form or dataset in your organization for a piece of text (`findStringInObj`).
  - The object type is picked from the page you're on (`/forms` → Forms, `/datasets` → Datasets), and you can change it with a dropdown.
  - Form search covers layout, workflow, visibility, attributes, datasets, notifications, integrations, translations and tags.
  - Dataset search covers every value, labelled by row and column.
- **Find by ID.** Paste any ID and see what it is (`findObjById`): a form, dataset, submission, eSign template, eSign submission or packet template.
- **Compare.** Pick two versions of a form and see what changed between them, section by section.
  - The form is taken from the page you're on (`/forms/:id/edit`), or you can paste a form ID.
  - It starts on the usual question, published version → newest version, and any two versions can be chosen.
  - **Open report** shows the full comparison in its own window, with **Save as PDF** and **Download CSV**.
- **Snippets.** Save code you use often and **Copy** it to paste into a form's code editor. Available on every Droplet page.
  - Snippets are kept in `storage.local` in this browser only. They aren't synced, and no API calls are made.
  - Add, edit and delete them from the panel. Delete asks first.
  - **Filter** narrows the list by name or code.
  - **Export** downloads every snippet as a JSON file (names and code only). **Import** adds snippets from such a file, or from a plain JSON array of `{ "name", "code" }`. Snippets already saved with the same name and code are skipped, so importing a file twice changes nothing. Files over 1 MB or with more than 500 snippets are refused.

Every search and lookup result has two buttons:

- **Show** highlights the item if it's visible on the current page, and otherwise opens it in this tab.
- **Open in new tab ↗** opens it in a new tab.

The extension is public: anyone can install it, and it works with whatever access your Droplet role gives you.

## Getting started

Requirements: Node `24.22.1` (see `.nvmrc`) and pnpm 10.

Global npm packages are installed per Node version under nvm. So the first time you switch to this project's Node version, install pnpm for it:

```sh
nvm install         # reads .nvmrc
npm install -g pnpm@10.20.0
```

```sh
nvm use
pnpm install        # also runs `wxt prepare` and installs the git pre-commit hook
pnpm dev            # opens Chrome with the extension loaded and hot reloading
pnpm dev:firefox    # same, in Firefox
```

Dev mode also enables the internal environments: `demo1`, `dev1`, `dr1` and `stage` (all `.app.droplet.io`), plus `localhost:8000`. Production builds only include `https://app.droplet.io`. See [Environments](#environments).

### Loading a build manually

| Browser | Steps                                                                                                                                                       |
| ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Chrome  | `pnpm build`, then go to `chrome://extensions`, turn on Developer mode, choose **Load unpacked** and select `.output/chrome-mv3`.                           |
| Firefox | `pnpm build:firefox`, then go to `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on…** and select `.output/firefox-mv3/manifest.json`. |

## Scripts

| Script                                                 | What it does                                                                                                         |
| ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------- |
| `pnpm dev` / `pnpm dev:firefox`                        | Dev build with hot reload (includes internal hosts)                                                                  |
| `pnpm build` / `pnpm build:firefox` / `pnpm build:all` | Production builds → `.output/<browser>-mv3`                                                                          |
| `pnpm build:internal`                                  | Production-optimised build that includes internal hosts → `.output/<browser>-mv3-internal`                           |
| `pnpm zip:all`                                         | Store packages: Chrome zip, Firefox zip, and the AMO **sources** zip                                                 |
| `pnpm zip:internal`                                    | Zips of the internal build (works on demo1/dev1/stage/local) for sharing with testers; never upload these to a store |
| `pnpm check`                                           | lint + format check + typecheck + tests (what CI runs)                                                               |
| `pnpm test` / `pnpm test:watch` / `pnpm test:coverage` | Vitest                                                                                                               |
| `pnpm lint` / `pnpm lint:fix`                          | Oxlint (type-aware, React hooks, a11y)                                                                               |
| `pnpm lint:firefox`                                    | `web-ext lint` on the Firefox build                                                                                  |
| `pnpm format`                                          | Oxfmt (formatting and import sorting)                                                                                |

## How it works

```
 side panel (React)  ──port──▶  background  ──tabs.sendMessage──▶  content script on app.droplet.io
        ▲                         │  per-tab job state                      │  runs the job: fetch(api, credentials: 'include')
        └──────── state ──────────┘  in storage.session  ◀── job events ───┘
```

**API calls run in the content script.** That makes them ordinary first-party requests from the Droplet page:

- The browser attaches the user's existing session cookie.
- The API's CORS allow-list already accepts the app origin.
- The extension **never reads, stores or forwards a token**.

On Firefox the content script uses `content.fetch` so that requests go out as the page.

**Expired tokens.** Access tokens last about 5 minutes, and an org-wide search can take longer. When a request gets a 401, `lib/api.ts` renews access the same way the Droplet app does: `POST /v1/identity/access` with the organization already active in the tab, then it retries once. It never switches organizations.

**Job state lives in the background.** The background keeps each tab's job state in `storage.session`. Closing and reopening the panel picks the job back up, and you can keep browsing while a search runs.

- A full page reload stops the job and says so.
- In-app navigation does not stop the job.
- While a search is running, **Show** opens a new tab instead, so it doesn't interrupt the search.

**Search scope.** Text search lists every object in the org, then fetches each one's **published** version, four at a time, and matches case-insensitively. Objects that have never been published are skipped and reported as skipped. With **Include unpublished drafts** on, each object's newest draft is searched _as well_, when it's newer than the published version; never-published objects are then searched through their draft. Every match is labelled **Published** or **Draft**.

- A per-item permission error is listed rather than failing the whole run.
- A lost session, or no access to the list at all, stops the run with a clear message.

**Find by ID.** Droplet IDs are hashids salted per object type, so an ID alone doesn't say what it is. `lib/lookup/objById.ts` tries the `getById` route of each supported type in parallel (`forms`, `datasets`, `submissions`, `esign`, `esignSubmissions`, `packets/templates`) and reports each one that resolves. Submission and eSign submission routes are only tried for numeric IDs.

**Comparing versions.** The API returns each document of a form version as text: the layout as JSX, everything else as JSON. Comparing that text directly would mostly report formatting, so `lib/compare` compares what the text means.

- **JSON documents** (workflow, visibility, attributes, …) are parsed and compared by structure. Key order and whitespace never count. Each change is reported by its path, such as `start › permissions › employeeName`. List items are aligned first, so inserting one item is reported as one addition.
- **The layout** is parsed into its component tree. A component with an `id` is followed wherever it goes, so dragging a field into another section is reported as _Moved_, along with anything that changed inside it. A component without an `id` is matched to the most similar sibling of the same kind. Reformatting alone reports nothing.
- A document that can't be parsed is compared line by line instead, and the result says so.
- Where a step sits on the workflow canvas (`position`) is ignored: it doesn't affect how the form behaves.

**The report window** (`entrypoints/report`) is an extension page opened as a popup window. It reads the comparison from the tab's job in `storage.session`, so opening it needs no extra permission and makes no API calls.

- **Save as PDF** opens the browser's print dialog, where "Save as PDF" is a destination. The page has print styles for this.
- **Download CSV** writes one row per change. Cells that a spreadsheet would run as a formula are prefixed with an apostrophe.

Listing a form's versions needs the **View** permission on forms; reading the versions themselves needs **Build**.

### Project layout

```
entrypoints/
  background.ts          relay + per-tab job state, toolbar → side panel
  droplet.content/       runs jobs in the Droplet tab; "show on page" highlight
  sidepanel/             React UI (App, components/, hooks/); CodeSnippets is the Snippets tool
  report/                the comparison report window: PDF (print) and CSV export
lib/
  api.ts                 fetch wrapper: envelope parsing, typed ApiError, 401 renew + retry
  env.ts, hosts.ts       app ↔ API origin mapping; host match patterns
  search/                findStringInObj: run.ts (runner), forms.ts, datasets.ts, match.ts
  lookup/objById.ts      findObjById
  compare/               form version comparison: versions.ts (API), documents.ts, json.ts, layout.ts, jsx.ts
  targets.ts             registry of searchable types (add new ones here)
  snippets.ts            saved code snippets: storage item and pure add/edit/remove helpers
  routes.ts              object type → Droplet app URL
  schemas.ts             zod schemas for the API responses we read
  messages.ts, jobState.ts  typed messaging protocol and pure job-state reducer
public/_locales/en/      all user-facing strings (i18n)
test/                    fake Droplet API + fixtures + setup
```

### Adding a searchable type

1. Implement a `SearchTarget` (see `lib/search/types.ts`) in `lib/search/<type>.ts`. It needs two functions: `listItems` and `searchItem`.
2. Register it in `lib/targets.ts`.
3. Add its label to `TARGET_LABELS` (`entrypoints/sidepanel/labels.ts`) and to `messages.json`.
4. If its pages have a recognizable path, map it in `lib/pageContext.ts`.
5. Add fixture tests next to it.

## Environments

| Build                             | Hosts in manifest                                                                  |
| --------------------------------- | ---------------------------------------------------------------------------------- |
| `pnpm build` / `zip` (store)      | `https://app.droplet.io/*`                                                         |
| `pnpm dev`, `pnpm build:internal` | adds `demo1`, `dev1`, `dr1`, `stage` `.app.droplet.io` and `http://localhost:8000` |

The host lists live in `lib/hosts.ts`. CI fails if a production manifest mentions an internal host.

## Permissions

These justifications can be reused in store submissions.

| Permission                                   | Why                                                                                                                                                                                                                                       |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `host_permissions: https://app.droplet.io/*` | Runs the content script that performs searches in the user's own Droplet session, and lets the side panel read the active tab's URL to choose the default object type.                                                                    |
| `storage`                                    | Remembers the last selected object type and your saved code snippets (`storage.local`), and keeps the current tab's results while the browser is open (`storage.session`), which is also where the report window reads a comparison from. |
| `sidePanel` (Chrome only)                    | Shows the tools in Chrome's side panel. Firefox uses `sidebar_action`, which needs no permission.                                                                                                                                         |

There is no `cookies` permission, no `tabs` permission, no remote code and no analytics. **Copy** on a snippet calls `navigator.clipboard.writeText` from a click in the panel, which needs no `clipboardWrite` permission.

## Code standards

- **TypeScript** in strict mode with `noUncheckedIndexedAccess`.
- **Style:** prefer `type` over `interface`; use named `export { … }` blocks. Both follow the drplt monorepo.
- **Lint and format:** Oxlint with type-aware rules matching typescript-eslint `strictTypeChecked`, plus `jsx-a11y` and React hooks. Oxfmt formats and sorts imports with settings that match drplt.
- **No HTML from strings.** Results contain customer data. Lint bans `innerHTML` and `insertAdjacentHTML`, and snippets are rendered as text nodes.
- **Translated strings.** Every user-facing string goes through `t()` (`lib/i18n.ts`). Keys are type-checked against `messages.json`.
- **Pre-commit hook.** `simple-git-hooks` + `lint-staged` run Oxlint and Oxfmt on staged files.
- **GitHub Actions.** Every action is locked to a commit in `.github/workflows/actions.lock` ([workflow lockfiles](https://docs.github.com/actions/concepts/security/workflow-dependency-lockfiles)). After adding a workflow or changing a `uses:` line, run `gh actions-lock` (install it with `gh extension install github/gh-actions-lock`) and commit the lockfile. Changes under `.github/` also run actionlint, zizmor and `gh actions-lock --verify` in CI.

## Releasing

1. Bump `version` in `package.json` and add a section to `CHANGELOG.md`.
2. Commit, tag `vX.Y.Z` and push the tag. The **Release** workflow checks that the tag matches `package.json`, runs the full check, builds the store zips and drafts a GitHub Release.
3. Upload the packages to the stores:
   - **Chrome Web Store:** upload `droplet-ext-X.Y.Z-chrome.zip`.
   - **Firefox Add-ons (AMO):** upload `droplet-ext-X.Y.Z-firefox.zip` **and** `droplet-ext-X.Y.Z-sources.zip`. AMO requires the sources for bundled code.
     - Build instructions for reviewers: `nvm use && pnpm install --frozen-lockfile && pnpm zip:firefox`.
     - Reviewer note: `web-ext lint` reports `DANGEROUS_EVAL` and `UNSAFE_VAR_ASSIGNMENT` warnings. These come from bundled third-party code: zod's `new Function` capability probe, which this extension turns off with `z.config({ jitless: true })`, and React DOM's internal `innerHTML` use.

Store listing copy is in `store/listing.md`. Never commit signing keys (`*.pem`) or store API credentials. `.gitignore` blocks the common file types.
