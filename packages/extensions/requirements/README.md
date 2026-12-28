# Requirements

Keeps a list of what a repo is expected to do, written the way you asked for it. It is built from your prompts to the agent and from the repo's commits, and saved as Markdown files in the repo's `docs/requirements/` folder. Each item is marked requested, shipped, superseded or dropped. Use it to see what you asked for and what is still open. It needs the repo's agent to build the list, so an update costs a normal agent run, and it only starts when you tap it.

## Where to find it
- **Repo menu** — the repo's ⋯ menu has a "requirements" line with the count of requested items, or "not set up" for a repo that has no list yet. It opens the list, which you can cut by status and by area. The update button there adds a waiting row to the repo's backlog; nothing runs until you tap it.
- **Repo menu › Decisions** — for a repo that has decision records (`docs/decisions/`): what was decided, by you or by the agent, and one tap further the reason and what was rejected. You can search it and cut it by who decided and by kind. The agent writes the records while it works; nothing here costs a model call. A repo without records has no such line; the *decisions* tab of its requirements list says whether records are set up there, with a "set up" button when they are not.
- **Setup & health › Watch** — the "Requirements list" row says whether the list is set up, never built, current, or behind by many prompts. Its button hands the update to the agent, again as a waiting backlog row.

## For developers

What this repo is expected to do, as a person asked for it: `docs/requirements/<area>.md`, built by
`scripts/requirements/update.mjs` from the prompts and the commits, left as an uncommitted diff.

- `waterplane-plugin.json` — the same manifest an external plugin has. `host` names the SOURCE module;
  `.mts` because this folder is not a package; the daemon imports the compiled copy (`packages/host/src/plugins/builtin.ts`).
- `host/` — `activate(api: HostPluginApi)`: the setup row (`api.setupCheck`), the set-up fix
  (`api.setupFix("requirements")`) and five methods (`handleAll<ReqMethods>`): `summary` (area files only, the
  launcher chip asks it once per repo), `list` (items, areas, the row's own "behind" numbers, and each shipped
  commit's subject and date in one `git log --no-walk`), `setup` (the fix, no model call) and `update` (hands
  the run to the repo's agent through `api.handToAgent` WITHOUT `fire`: a backlog row that waits for a tap,
  keyed once per build state so a second tap finds the first). A `list` call names a `part`: the host cuts
  the items into slices of at most ~300 KB (a call may answer 512 KB; this repo's list is ~800 KB) and the phone
  joins them (`web/parts.ts`), only when all were cut from the same items. `decisions` (`host/decisions.mts`) answers the records
  of `docs/decisions/` in parts the same way; their one parser is `shared/decisions.mts`, which `tools/decisions.mjs` loads too. Imports `@waterplane/shared` and node only — never a host module.
  Compiled by `packages/host/tsconfig.extensions.json` into `packages/host/dist/extensions/`.
- `web/` — `export const manifest: FeatureManifest`, found by `packages/web/src/features/registry.ts`'s
  EXTENSIONS glob and bundled with the phone (`web` in the manifest names the source). Imports only `@waterplane/sdk`,
  `@waterplane/kit`, `@waterplane/shared`, react, lucide-react and its own folder; a node test over it uses `import type` for
  the `@waterplane/*` aliases. `cut.ts` is the one predicate behind the chips' numbers, the list and the "n of N" sentence (a count is a
  filter; `cut.test.mjs`), `data.ts` the stores and the only writer, `RequirementsSheet.tsx` + `ItemRow.tsx` the
  sheet, `decisions.ts`, `decisionCut.ts` and `DecisionsSheet.tsx` the same three for the decisions, `setupRow.ts` the words of the setup row (pinned by `web/setupRow.test.mjs`). Two doors to the update:
  the sheet's button and the setup row's hand-to-agent button (`SetupRowDef.agent`); both leave a backlog row
  waiting for a tap. A shipped commit opens the repo's git screen (working tree only; there is no per-commit screen); a session is text only (no `CoreApi` verb resolves an 8-character conversation prefix).
  Sheet ids are `feature:requirements/<name>` (`featureSheetId`), never persisted.
- `shared/methods.mts` — the method table (`ReqMethods`) and the two pure strings both ends word alike (`updateBrief`, `updateKey`). Files the host half imports must be `.mts`; `packages/host/tsconfig.extensions.json` includes `shared/`. The item parser is `@waterplane/shared`'s `parseRequirementsArea`, the same grammar as `scripts/requirements/update.mjs`.

The row's wording is pinned by `packages/host/test/requirementsrow.test.mjs`. Why extensions look
like this: [docs/notes/plugins.md](../../../docs/notes/plugins.md#in-repo-extensions).
