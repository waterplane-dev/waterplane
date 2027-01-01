# Plugin API reference

<!-- GENERATED from packages/shared/src/plugin.ts by scripts/gen-plugin-docs.mjs — do not edit by hand. -->
<!-- Rewrite with `npm run docs:plugins`; `tools/plugindocs.test.mjs` fails when this is stale. -->

Start a new plugin from `examples/plugin-template/`; installing one and the list of plugins are in
`docs/plugins.md`. **Publishing yours? Tag its GitHub repo with the `waterplane-plugin` topic**, so
it shows up at https://github.com/topics/waterplane-plugin. A plugin is not a fork, so that topic is
the only place it is counted.

**API version: `2.29.0`** (`PLUGIN_API_VERSION`). A manifest's `apiVersion` loads when it has the
same major and a minor no newer than this one; the rules for what bumps which number are under
`PLUGIN_API_VERSION` below. Why the API looks the way it does: `docs/notes/plugins.md`.

## Overview

Plugins — the contract between the daemon, the phone, and code a user
provides from OUTSIDE this repo. Reasoning: docs/notes/plugins.md.

A plugin EXTENDS the daemon. It is a directory with a manifest (`PLUGIN_MANIFEST`) (the
`PluginManifest` below) and a HOST module (`host.mjs`, ESM) the daemon
imports and calls `activate(api: HostPluginApi)` on. It runs in the daemon's
process with the daemon's trust — the daemon already spawns `claude`, so a
plugin crosses no boundary the daemon has not. The API keeps the core's rules
(the answer gate, containment, metering) from being skipped by accident; it is
not a sandbox. A host module shares the daemon's heap and `process.env` and can
import any Node module, so it can read what the daemon holds, including a
key another plugin has in use (SECURITY.md, "Plugins").

Not to be confused with what makes a REPO aware of the product (the core's own
skill, handed to every spawned `claude`): that is the daemon telling a
repo's agent what it offers, owned by the core, and no plugin's business.

The phone runs a plugin's UI only as an in-repo extension's web half, built
into the bundle (docs/notes/plugins.md, "Trust") — never loaded lazily, never
outside the SDK. A plugin with no UI code DECLARES what it shows here
(settings fields, action buttons, per-session switches, a badge, a status
line, rows in the decision log, a suggested answer) and the app's own
components draw it.

Pure types + a validator. Both ends and plugin authors read this file.

The same `HostPluginApi` is handed to the IN-REPO extensions under
`packages/extensions/<id>/` (the static registry, always on) — one object
shape for both, so moving an extension out of the repo is a folder move.

## Contents

- [`PLUGIN_API_VERSION`](#plugin_api_version) — const
- [`PLUGIN_API_V2_DOC`](#plugin_api_v2_doc) — const
- [`V1_LAST_MINOR`](#v1_last_minor) — const
- [`PluginApiVersion`](#pluginapiversion) — interface
- [`parsePluginApiVersion`](#parsepluginapiversion) — function
- [`pluginApiProblem`](#pluginapiproblem) — function
- [`PluginMethods`](#pluginmethods) — type
- [`PluginCallResult`](#plugincallresult) — type
- [`PLUGIN_EVENT_RE`](#plugin_event_re) — const
- [`PLUGIN_ACK_RE`](#plugin_ack_re) — const
- [`PLUGIN_ARGS_MAX`](#plugin_args_max) — const
- [`PLUGIN_PUSH_MAX`](#plugin_push_max) — const
- [`PLUGIN_ID_RE`](#plugin_id_re) — const
- [`PluginValue`](#pluginvalue) — type
- [`PluginField`](#pluginfield) — type
- [`PluginActionDef`](#pluginactiondef) — interface
- [`PLUGIN_ACTION_ICONS`](#plugin_action_icons) — const
- [`PluginActionIcon`](#pluginactionicon) — type
- [`PLUGIN_ACTION_CONFIRM_MAX`](#plugin_action_confirm_max) — const
- [`PluginToggleDef`](#plugintoggledef) — interface
- [`PLUGIN_MANIFEST`](#plugin_manifest) — const
- [`LEGACY_PLUGIN_MANIFESTS`](#legacy_plugin_manifests) — const
- [`PLUGIN_PATHS_FILE`](#plugin_paths_file) — const
- [`LEGACY_PLUGIN_PATHS_FILE`](#legacy_plugin_paths_file) — const
- [`PLUGIN_SUMMARY_MAX`](#plugin_summary_max) — const
- [`PLUGIN_PLACE_MAX`](#plugin_place_max) — const
- [`PluginManifest`](#pluginmanifest) — interface
- [`AUTO_ON_PROBES`](#auto_on_probes) — const
- [`AutoOnProbe`](#autoonprobe) — type
- [`autoOnProbe`](#autoonprobe) — function
- [`PluginView`](#pluginview) — interface
- [`PluginStatus`](#pluginstatus) — interface
- [`manifestProblems`](#manifestproblems) — function
- [`cleanPluginValue`](#cleanpluginvalue) — function
- [`pluginValues`](#pluginvalues) — function
- [`PluginCaller`](#plugincaller) — interface
- [`PluginAskModelRequest`](#pluginaskmodelrequest) — interface
- [`PluginLocalModel`](#pluginlocalmodel) — interface
- [`PluginModelInfo`](#pluginmodelinfo) — type
- [`PluginAskModelAnswer`](#pluginaskmodelanswer) — type
- [`AnswerSuggestion`](#answersuggestion) — interface
- [`PluginBadge`](#pluginbadge) — interface
- [`DecisionLogEntry`](#decisionlogentry) — interface
- [`PluginPromptEvent`](#pluginpromptevent) — interface
- [`PluginQuestionEvent`](#pluginquestionevent) — interface
- [`PluginSession`](#pluginsession) — interface
- [`PluginSessionQuery`](#pluginsessionquery) — interface
- [`PromptAuthor`](#promptauthor) — type
- [`PluginSessionMatch`](#pluginsessionmatch) — type
- [`HostPluginApi`](#hostpluginapi) — interface
- [`PluginHttpMethod`](#pluginhttpmethod) — type
- [`PLUGIN_ROUTE_BODY_MAX`](#plugin_route_body_max) — const
- [`PluginHttpRequest`](#pluginhttprequest) — interface
- [`PluginHttpReply`](#pluginhttpreply) — interface
- [`PLUGIN_BACKEND_ID_RE`](#plugin_backend_id_re) — const
- [`PluginBackendDef`](#pluginbackenddef) — interface
- [`PLUGIN_READER_NAME_RE`](#plugin_reader_name_re) — const
- [`PluginScreenSpan`](#pluginscreenspan) — interface
- [`PluginScreenRow`](#pluginscreenrow) — interface
- [`PluginScreenBox`](#pluginscreenbox) — interface
- [`PluginScreenReader`](#pluginscreenreader) — interface
- [`PluginStoreLook`](#pluginstorelook) — interface
- [`PluginStoreContext`](#pluginstorecontext) — interface
- [`PluginStoreReader`](#pluginstorereader) — interface
- [`PluginDoctorCheck`](#plugindoctorcheck) — interface
- [`PLUGIN_HOOK_HOLD_DEFAULT_MS`](#plugin_hook_hold_default_ms) — const
- [`PLUGIN_HOOK_HOLD_MAX_MS`](#plugin_hook_hold_max_ms) — const
- [`PluginHookHold`](#pluginhookhold) — interface
- [`PluginRepoScope`](#pluginreposcope) — interface
- [`SetupSubject`](#setupsubject) — interface
- [`SetupFixOutcome`](#setupfixoutcome) — interface
- [`NewProjectOffer`](#newprojectoffer) — interface
- [`SetupFixOptions`](#setupfixoptions) — interface
- [`OptInAnswer`](#optinanswer) — interface
- [`HandToAgentResult`](#handtoagentresult) — type
- [`HostPluginModule`](#hostpluginmodule) — interface
- [`handleAll`](#handleall) — function
- [`PluginWorkTurn`](#pluginworkturn) — interface
- [`PluginWorkCommit`](#pluginworkcommit) — interface
- [`PluginWorkNote`](#pluginworknote) — interface
- [`PluginWorkConversation`](#pluginworkconversation) — interface
- [`PluginRepoWork`](#pluginrepowork) — interface
- [`PluginSessionNow`](#pluginsessionnow) — interface
- [`PluginLastAnswer`](#pluginlastanswer) — interface
- [`PluginWriteRequest`](#pluginwriterequest) — interface
- [`PLUGIN_WRITE_MAX_INPUT`](#plugin_write_max_input) — const
- [`PLUGIN_WRITE_MAX_OUTPUT`](#plugin_write_max_output) — const
- [`PluginWriteAnswer`](#pluginwriteanswer) — type
- [`PluginWorkApi`](#pluginworkapi) — interface
- [`PLUGIN_THERMAL_TIMEOUT_MS`](#plugin_thermal_timeout_ms) — const
- [`PluginThermalReading`](#pluginthermalreading) — type
- [`PluginThermalReader`](#pluginthermalreader) — interface
- [`PLUGIN_SCREEN_CAPTURE_TIMEOUT_MS`](#plugin_screen_capture_timeout_ms) — const
- [`PluginScreenStill`](#pluginscreenstill) — type
- [`PluginScreenCapture`](#pluginscreencapture) — interface
- [`PluginUsageProbe`](#pluginusageprobe) — interface
- [`PLUGIN_USAGE_PROBE_TIMEOUT_MS`](#plugin_usage_probe_timeout_ms) — const
- [`PLUGIN_TILE_TIMEOUT_MS`](#plugin_tile_timeout_ms) — const
- [`PLUGIN_TILE_FRAME_MAX`](#plugin_tile_frame_max) — const
- [`PLUGIN_TILE_LINES_MAX`](#plugin_tile_lines_max) — const
- [`PLUGIN_TILE_LINE_MAX`](#plugin_tile_line_max) — const
- [`PLUGIN_TILE_TITLE_MAX`](#plugin_tile_title_max) — const
- [`PLUGIN_TILE_CHOICES_MAX`](#plugin_tile_choices_max) — const
- [`PLUGIN_TILE_CHOICE_LABEL_MAX`](#plugin_tile_choice_label_max) — const
- [`PLUGIN_TILE_CHOICE_ID_MAX`](#plugin_tile_choice_id_max) — const
- [`PLUGIN_TILE_CHOOSE_TIMEOUT_MS`](#plugin_tile_choose_timeout_ms) — const
- [`PluginTileChoice`](#plugintilechoice) — interface
- [`PLUGIN_TILE_USERS_MAX`](#plugin_tile_users_max) — const
- [`PluginTileUser`](#plugintileuser) — interface
- [`PLUGIN_TILE_HISTORY_MAX_ENTRIES`](#plugin_tile_history_max_entries) — const
- [`PLUGIN_TILE_HISTORY_MAX_BYTES`](#plugin_tile_history_max_bytes) — const
- [`PLUGIN_TILE_HISTORY_MAX_AGE_MS`](#plugin_tile_history_max_age_ms) — const
- [`PLUGIN_TILE_HISTORY_BATCH_MAX`](#plugin_tile_history_batch_max) — const
- [`PLUGIN_TILE_HISTORY_PAGES_MAX`](#plugin_tile_history_pages_max) — const
- [`PLUGIN_TILE_HISTORY_LABEL_MAX`](#plugin_tile_history_label_max) — const
- [`PLUGIN_TILE_RECORD_DEFAULT_MS`](#plugin_tile_record_default_ms) — const
- [`PLUGIN_TILE_RECORD_MIN_MS`](#plugin_tile_record_min_ms) — const
- [`PLUGIN_TILE_RECORD_IDLE_MS`](#plugin_tile_record_idle_ms) — const
- [`PLUGIN_TILE_HISTORY_ENTRY_RE`](#plugin_tile_history_entry_re) — const
- [`PLUGIN_TILE_ABOUT_MAX`](#plugin_tile_about_max) — const
- [`PluginTileAbout`](#plugintileabout) — interface
- [`PluginTileHistoryFrame`](#plugintilehistoryframe) — interface
- [`PluginTileHistoryEntry`](#plugintilehistoryentry) — interface
- [`PluginTileHistoryAnswer`](#plugintilehistoryanswer) — type
- [`PluginTileUsedBy`](#plugintileusedby) — interface
- [`PluginTileLine`](#plugintileline) — interface
- [`PluginTileFrame`](#plugintileframe) — interface
- [`PluginTileReading`](#plugintilereading) — interface
- [`PluginTileDef`](#plugintiledef) — interface
- [`PluginTileView`](#plugintileview) — interface
- [`PluginTileRepoSet`](#plugintilereposet) — interface
- [`PluginTileChoose`](#plugintilechoose) — interface
- [`PluginTileAnswer`](#plugintileanswer) — type
- [`PluginLaunchRequest`](#pluginlaunchrequest) — interface
- [`InstructionsVia`](#instructionsvia) — type
- [`AskRulesVia`](#askrulesvia) — type
- [`PluginLaunchPlan`](#pluginlaunchplan) — interface
- [`Provider`](#provider) — type
- [`FactName`](#factname) — type
- [`FACT_NAMES`](#fact_names) — const
- [`BackendFacts`](#backendfacts) — type
- [`BackendCapsV2`](#backendcapsv2) — interface

## PLUGIN_API_VERSION

*const*

The plugin API's version, semver `MAJOR.MINOR.PATCH`. It versions everything a plugin
author builds against: `HostPluginApi`, the manifest (`PluginManifest`), the event
payloads, the module shape (`HostPluginModule`) and the backend descriptor
(`PluginBackendDef`).

**Compatibility rule** (`pluginApiProblem`, run by the loader on every manifest): a
plugin declaring `apiVersion` `A.B` loads on a host speaking `X.Y` exactly when
`A === X` and `B <= Y`. Anything else is refused with a sentence and the plugin is
listed broken (`state: "error"`), never loaded half-way. The patch number is not
compared: a plugin cannot depend on one.

A bare number (`"apiVersion": 1`, every manifest written before semver) means `1.0`.

**What bumps what:**
- MAJOR (breaking): removing or renaming anything exported here; changing a member's
  type so an existing call no longer compiles or no longer means the same; making an
  optional field required, on either side; a manifest field the loader newly REFUSES;
  a call that used to succeed now throwing or being refused for input it used to
  accept; an event a plugin relied on no longer firing.
- MINOR (additive): a new API method, event, manifest field, optional field, backend
  cap or reader name. A plugin using one declares the new minor, so an older host
  refuses it in words instead of failing at the first call.
- PATCH: wording, documentation and fixes that change no shape — nothing a plugin
  can observe through types.

**2.0** (backend contract v2, `PLUGIN_API_V2_DOC`): `PluginBackendDef` replaces the v1
reader caps (`hooks`, `promptBoxes`, `transcript`, `contextMeter`, `usageLimits`,
`usageProbe`, `asking`, `forkVia` inside caps) with `facts` — one ordered provider list per
fact — and `launchArgs` with an async `prepare`; it adds `measured`. A 1.x manifest that
lists `backends` is refused in words; there is no shim. Everything else in 2.0 is additive,
so a 1.x plugin that registers NO backend (a reader, a panel, a usage probe) still loads:
`V1_LAST_MINOR` is the newest 1.x it may declare.

**2.1** (additive): `HostPluginApi.supports` (`dialogKeysThenTyped`), and a source turn's
`ended(at)` waits ≤1.5 s for a `sources.context` sample stamped `>= at` — no end-gate hold needed.
**2.2** (additive, `docs/plans/backend-parity-v3.md` §7): facts + slots `mode`/`commands`, Tab and
Shift+Tab in `SourceKeys`, context `window` + `compactions`, `tokens.session`. 2.1 plugins load as-is.
**2.3** (additive, `docs/analysis/backend-parity-v3/c2.md`): `caps.spendUnit` (a native session-budget
unit) and `BackendTokensDoc.hourly` (a ledger cut to a period or week window, beside claude's
figure). 2.2 plugins load as-is; an older host ignores both.
**2.4** (additive, `docs/notes/plugins.md`, "Which session asked"): `HostPluginApi.sessionOf` — the
live session a requesting process belongs to (pane + ppid walk, scratchpad, cwd). 2.3 plugins load as-is.
**2.5** (additive, `docs/notes/android-apps-architecture.md` P1): `HostPluginApi.repoApps` (core's
read-only Android app facts), the manifest field `autoOn` (an in-repo optional extension's default
narrowed per desktop by a host probe; a non-string is refused, an unknown name ignored) and
`PluginView.auto` (that default and its sentence). 2.4 plugins load as-is.
**2.6** (additive): `HostPluginApi.notifyDone(tag)` — a settled `notify({tag})` stops counting as
waiting; scoped to the calling plugin's own tags. 2.5 plugins load as-is.
**2.7** (additive): `HostPluginApi.notifyDoneExcept(keep)` — a plugin's start settles the notices a
previous run left behind, keeping the tags still live; scoped to its own items. 2.6 plugins load as-is.
**2.8** (additive): `HostPluginApi.revokeDevice(id)` — an IN-REPO extension revokes one paired device's token;
an external plugin's call throws. 2.7 plugins load as-is.
**2.9** (additive): `PluginCaller.scope` — `"passive"` when the calling device is a passive (kids')
row, so a plugin can refuse an unlocked kid's phone. 2.8 plugins load as-is.
**2.10** (additive): `setupFix`'s third argument, `newProject` — the fix is offered as a checkbox when
a person creates a project. 2.9 plugins load as-is.
**2.11** (additive): `HostPluginApi.optIn` — a plugin answers whether one of core's opt-in offers is
already on in a repo (the links extension's). 2.10 plugins load as-is.
**2.12** (additive): `HostPluginApi.screenCapture` — a plugin whose helper holds Screen Recording takes
the screenshot when the core's own tool is refused (the live desktop's). 2.11 plugins load as-is.
**2.13** (additive): `HostPluginApi.tile` and `PluginView.tile` — a picture tile on the phone's main
view (a simulator's screen), drawn by the core from a plugin's `read()`, on the card of each repo whose
set-up page switched it on (`PluginTileView.repos`, kept by the host). 2.12 plugins load as-is.
**2.14** (additive): `PluginTileReading.choices`/`chosen` and `PluginTileDef.choose` — a row on the
tile a person taps to pick which one it shows (one of several emulators). A 2.13 host ignores all
three, so a 2.13 plugin may offer them without declaring 2.14. 2.13 plugins load as-is.
**2.15** (additive): `PluginTileReading.users` (the pids using what a tile shows; the core names the
session they run under to the phone as `PluginTileAnswer.usedBy`, never to the plugin) and
`PluginActionDef.confirm` (a two-tap confirm on a shut-down or close button). A 2.14 host ignores
both, so a 2.14 plugin may carry them without declaring 2.15. 2.14 plugins load as-is.
**2.16** (additive): `PluginActionDef.icon` — which of `PLUGIN_ACTION_ICONS` the core draws beside an
action's label (`power` for a shut-down, not the play triangle every action had). A 2.15 host ignores
it, so a 2.15 plugin may carry it without declaring 2.16. 2.15 plugins load as-is.
**2.17** (additive): `HostPluginApi.devicePaired(id)` — an IN-REPO extension asks whether a paired device's
ledger row still counts (the android-apps install log hands a device id's rows on only once the paired
device that wrote them is gone); an external plugin's call throws. 2.16 plugins load as-is.
**2.18** (additive): `PluginTileDef.history(since)` — pictures a plugin captured itself (a test job's
screens) handed to the tile's history, which the core now keeps ON DISK and records on its own timer
whether or not a phone watches (`PluginTileHistoryAnswer`). A 2.17 host never calls it, so a 2.17
plugin may carry it without declaring 2.18. 2.17 plugins load as-is.
**2.19** (additive): `PluginSessionMatch.lastPromptBy` (`PromptAuthor`) — who wrote the prompt `sessionOf`
hands over, where the host knows for certain. A 2.18 host never sends it, and absent reads as unknown, so a
2.18 plugin may read it without declaring 2.19. 2.18 plugins load as-is.
**2.20** (additive): `TurnSource.stop` and `CommandSource.run` (the CLI's own server stops a turn or runs a
command, so no key is pressed), `caps.modeWords` (what a mode is called and does in this CLI). A 2.19 host
ignores all three. 2.19 plugins load as-is.
**2.21** (additive): `PluginTileAbout` on a tile's reading and on its history frames — the app and the device
a picture shows, kept with it and sent along when a person annotates it. A 2.20 host ignores it, so a
2.20 plugin may carry it without declaring 2.21. 2.20 plugins load as-is.
**2.22** (additive): `HostPluginApi.askModel` — a plugin's cheap one-shot completion: one toolless call
on the host's summary model, metered as the plugin, refused in a sentence (halt, route, account, timeout).
A plugin calling it declares 2.22, so an older host refuses it in words. 2.21 plugins load as-is.
**2.23** (additive): `PluginFileOfferOpts.keep` — an offered file stays until the plugin withdraws it (the
phone said it has it) or its TTL, instead of going with its last byte. A 2.22 host ignores it and says
"fetched" as before, so a 2.22 plugin may carry it without declaring 2.23. 2.22 plugins load as-is.
**2.24** (additive): `PluginAskModelRequest.local` — the question goes to a model server on this desktop
(loopback only) instead of the host's summary model, and `HostPluginApi.modelInfo` — who that summary model
is, so a plugin can say where a person's words go. A 2.23 host would ignore `local` and ask its own model,
so a plugin using either declares 2.24. 2.23 plugins load as-is.
**2.25** (additive): `PluginAskModelRequest.sessionId` and `modelInfo(sessionId)` — the assistant a session runs
on answers, so an answer written by a local model is not sent to another company to be summed up. A 2.24 host
would ignore both and ask its own model, so a plugin using either declares 2.25. 2.24 plugins load as-is.
**2.26** (additive): `PluginWorkApi` — what an IN-REPO extension may read of the work on this desktop
(`recentWork`, `sessionsNow`, `lastAnswer`), a long text written by Claude (`write`, `writerInfo`) and a call to
another in-repo extension (`callPlugin`). An external plugin's call of any of them throws. A 2.25 host has none
of them, so an extension using one declares 2.26. 2.25 plugins load as-is.
**2.27** (additive): `PluginRepoWork.conversations` — the name and the checkout of each conversation behind `turns`,
for a way back to it. A 2.26 host sends none, so an extension using it declares 2.27. 2.26 plugins load as-is.
**2.28** (additive): `PluginWriteRequest.onText` — a text handed over while it is written, for a person who waits. A 2.27
host never calls it, so an extension using it declares 2.28. 2.27 plugins load as-is.
**2.29** (additive): `notify({attention})` — something is wrong and a person should look, with nothing to approve. A 2.28
host files it as plain information, which most phones never push, so a plugin relying on it declares 2.29. 2.28 plugins load as-is.

```ts
export const PLUGIN_API_VERSION = "2.29.0";
```

## PLUGIN_API_V2_DOC

*const*

Where the 2.0 backend contract is written down; the 1.x refusal names it.

```ts
export const PLUGIN_API_V2_DOC = "docs/plans/backend-contract-v2.md";
```

## V1_LAST_MINOR

*const*

The last 1.x minor: a 1.0–1.8 plugin with no `backends` in its manifest loads on 2.x.

```ts
export const V1_LAST_MINOR = 8;
```

## PluginApiVersion

*interface*

A parsed `MAJOR.MINOR.PATCH`.

```ts
export interface PluginApiVersion { … }
```

| member | signature | notes |
|---|---|---|
| `major` | `major: number` |  |
| `minor` | `minor: number` |  |
| `patch` | `patch: number` |  |

## parsePluginApiVersion

*function*

Parse a manifest's `apiVersion`: a semver string (`"1.2"` or `"1.2.3"`) or a bare
 non-negative integer (`1` ⇒ `1.0.0`). Anything else ⇒ null.

```ts
export function parsePluginApiVersion(v: unknown): PluginApiVersion | null;
```

## pluginApiProblem

*function*

Why a plugin declaring `declared` cannot load on a host speaking `host`
(default: this one), in a sentence — or null when it can. The rule is
`PLUGIN_API_VERSION`'s: same major, minor no newer than the host's.

```ts
export function pluginApiProblem(declared: unknown, host: string = PLUGIN_API_VERSION, opts: {
    backends?: boolean;
} = {}): string | null;
```

## PluginMethods

*type*

What a plugin's methods take and answer — a type-level convenience only: args arrive from
 the wire UNCHECKED, so every handler validates.

```ts
export type PluginMethods = {
    [method: string]: {
        args: unknown;
        result: unknown;
    };
};
```

## PluginCallResult

*type*

What `plugin.call` resolves to on the phone. Never rejects.

```ts
export type PluginCallResult<T = unknown> = {
    ok: true;
    result: T;
} | {
    ok: false;
    error: string;
};
```

## PLUGIN_EVENT_RE

*const*

`plugin.push` event names, `plugin.call` ack ids, and the byte caps on args and pushed data.

```ts
export const PLUGIN_EVENT_RE = /^[a-z][a-zA-Z0-9._-]{0,39}$/;
```

## PLUGIN_ACK_RE

*const*

```ts
export const PLUGIN_ACK_RE = /^[A-Za-z0-9._:-]{1,80}$/;
```

## PLUGIN_ARGS_MAX

*const*

```ts
export const PLUGIN_ARGS_MAX = 64 * 1024;
```

## PLUGIN_PUSH_MAX

*const*

```ts
export const PLUGIN_PUSH_MAX = 64 * 1024;
```

## PLUGIN_ID_RE

*const*

`[a-z][a-z0-9-]{1,39}` — also the plugin's directory under `<state dir>/plugins/` (the host state dir, not the config dir).

```ts
export const PLUGIN_ID_RE = /^[a-z][a-z0-9-]{1,39}$/;
```

## PluginValue

*type*

```ts
export type PluginValue = boolean | string | number;
```

## PluginField

*type*

One setting, drawn by the app in the plugin's section of Settings.

```ts
export type PluginField = {
    kind: "switch";
    key: string;
    label: string;
    note?: string;
    default: boolean;
} | {
    kind: "choice";
    key: string;
    label: string;
    note?: string;
    default: string;
    options: {
        value: string;
        label: string;
    }[];
} | {
    kind: "number";
    key: string;
    label: string;
    note?: string;
    default: number;
    min: number;
    max: number;
    step?: number;
    unit?: string;
} | {
    kind: "text";
    key: string;
    label: string;
    note?: string;
    default: string;
    multiline?: boolean;
    placeholder?: string;
};
```

## PluginActionDef

*interface*

A button. `global` ones sit in the plugin's Settings section; `session` ones
 in a session's toolbar menu and receive that session's id.

```ts
export interface PluginActionDef { … }
```

| member | signature | notes |
|---|---|---|
| `id` | `id: string` |  |
| `label` | `label: string` |  |
| `note` | `note?: string` |  |
| `scope` | `scope: "global" \| "session"` |  |
| `confirm` | `confirm?: string` | Since 2.15: the question a second tap answers ("Shut down this emulator?"). Present = the button needs two taps: the first arms it and shows this sentence, the second runs the action; it disarms by itself after a few seconds. For an action that ends or destroys something — a shut-down or a close. A non-empty line of at most `PLUGIN_ACTION_CONFIRM_MAX` characters, else the manifest is refused. Drawn for a `scope: "global"` action (Settings and the tile's enlarged view, where it also names the session using what the tile shows); a 2.14 host ignores it, so there the button runs on one tap. |
| `icon` | `icon?: PluginActionIcon` | Since 2.16: which picture the core draws beside the label, one of `PLUGIN_ACTION_ICONS` (a plugin cannot ship its own icon). Absent or a name this host does not know = `"run"`, a play triangle, so an older host and a newer name both still draw a button. Pick the one that says what the tap DOES: `power` to shut something down, `close` to close a window, `stop` to end running work. |

## PLUGIN_ACTION_ICONS

*const*

The pictures a manifest action may name (since 2.16); the phone maps each to one icon.

```ts
export const PLUGIN_ACTION_ICONS = ["run", "power", "close", "force-close", "stop", "pause", "timer", "add-time", "refresh"] as const;
```

## PluginActionIcon

*type*

```ts
export type PluginActionIcon = typeof PLUGIN_ACTION_ICONS[number];
```

## PLUGIN_ACTION_CONFIRM_MAX

*const*

The longest `PluginActionDef.confirm` a manifest may carry (since 2.15).

```ts
export const PLUGIN_ACTION_CONFIRM_MAX = 120;
```

## PluginToggleDef

*interface*

A per-session switch the plugin reads (`api.session(id).toggles[id]`).
 Drawn in the session's toolbar menu; `default` applies until someone flips it.

```ts
export interface PluginToggleDef { … }
```

| member | signature | notes |
|---|---|---|
| `id` | `id: string` |  |
| `label` | `label: string` |  |
| `note` | `note?: string` |  |
| `default` | `default: boolean` |  |

## PLUGIN_MANIFEST

*const*

The manifest's file name, current and every past identity's (newest first;
 the loader accepts a legacy one with a deprecation line).

```ts
export const PLUGIN_MANIFEST: string = BRAND.pluginManifest;
```

## LEGACY_PLUGIN_MANIFESTS

*const*

```ts
export const LEGACY_PLUGIN_MANIFESTS: readonly string[] = LEGACY.map((l) => l.pluginManifest);
```

## PLUGIN_PATHS_FILE

*const*

`<config dir>/<PLUGIN_PATHS_FILE>` lists plugin directories kept elsewhere:
 `{ "paths": ["~/code/my-plugin"] }` (`~` expanded, relative to the config dir).
 Not the STATE dir's `plugins.json`, which holds the person's on/off switches.

```ts
export const PLUGIN_PATHS_FILE = "plugin-paths.json";
```

## LEGACY_PLUGIN_PATHS_FILE

*const*

That file's name before API 1.0.0; the loader renames an old one once, never deletes it.

```ts
export const LEGACY_PLUGIN_PATHS_FILE = "plugins.json";
```

## PLUGIN_SUMMARY_MAX

*const*

Caps on the manifest's `summary` and each `places` entry.

```ts
export const PLUGIN_SUMMARY_MAX = 120;
```

## PLUGIN_PLACE_MAX

*const*

```ts
export const PLUGIN_PLACE_MAX = 80;
```

## PluginManifest

*interface*

The manifest, a JSON file named `PLUGIN_MANIFEST`.

```ts
export interface PluginManifest { … }
```

| member | signature | notes |
|---|---|---|
| `id` | `id: string` |  |
| `name` | `name: string` |  |
| `version` | `version: string` |  |
| `apiVersion` | `apiVersion: string \| number` | The plugin API this plugin was written against: semver (`"1.0"`), or a bare major (`1`, read as `1.0`). Checked by `pluginApiProblem` before any of its code runs. |
| `description` | `description?: string` |  |
| `maturity` | `maturity?: "stable" \| "preview" \| "experimental"` |  |
| `summary` | `summary?: string` | One plain sentence (≤ `PLUGIN_SUMMARY_MAX` chars) saying what it does for the person. Absent = the phone falls back to the description. |
| `places` | `places?: string[]` | Hand-written "where to find it" lines for places the web cannot derive from contributions (e.g. a host-only plugin's line on the usage meter). Each non-empty, ≤ `PLUGIN_PLACE_MAX` chars. |
| `host` | `host?: string` | Host module, relative to the plugin dir. Absent ⇒ `host.mjs`. |
| `settings` | `settings?: PluginField[]` |  |
| `actions` | `actions?: PluginActionDef[]` |  |
| `toggles` | `toggles?: PluginToggleDef[]` |  |
| `env` | `env?: string[]` | Environment variables the host module reads through `api.env()`. The phone shows set/unset for each, never a value. Only these are readable. |
| `answers` | `answers?: boolean` | The plugin may ANSWER a choice box unattended (`api.answer`). The core then draws its own per-session switch, "let <name> answer", default OFF, and the gate in `answerGate` decides every call — the plugin cannot skip it. |
| `web` | `web?: string` | In-repo extensions only: the web half's source module, relative to the extension dir (`web/index.ts`). Compiled into the phone bundle, never loaded from outside the repo. |
| `backends` | `backends?: string[]` | The backend ids this plugin will register with `api.backend()`. An id not listed here is refused at registration, so what a plugin may add to the launcher is readable from its manifest before it runs. |
| `optional` | `optional?: boolean` | In-repo extensions only: the person may switch this one OFF (an ordinary builtin is always on). Its default comes from the install's `release.json` (`builtins`, written from `deploy/ship.json`), else on. Listed on the phone so the switch can be reached. |
| `autoOn` | `autoOn?: AutoOnProbe` | In-repo `optional` extensions only: the release default is narrowed PER DESKTOP by a host-supplied probe this names (`AUTO_ON_PROBES`, a closed list — a manifest cannot invent one, and core never runs extension code to decide whether the extension exists). Asked only while the person has made no choice; their switch always wins and is never overwritten. An unknown name is ignored (a newer manifest on an older daemon), so the extension reads as plain `optional`. |
| `assets` | `assets?: string` | Folder (inside the extension) of static files served at `GET\|HEAD /api/plugin/<id>/asset/<file>`; gated like `/api/*`, 403 while off. |
| `experimental` | `experimental?: boolean` | Labelled "experimental" wherever its backends are listed (`BackendInfo.experimental`). |

## AUTO_ON_PROBES

*const*

The probes a manifest's `autoOn` may name — the host supplies each one.

```ts
export const AUTO_ON_PROBES = ["androidRepo"] as const;
```

## AutoOnProbe

*type*

```ts
export type AutoOnProbe = typeof AUTO_ON_PROBES[number];
```

## autoOnProbe

*function*

The manifest's `autoOn` when this daemon knows the probe, else null.

```ts
export function autoOnProbe(m: {
    autoOn?: unknown;
}): AutoOnProbe | null;
```

## PluginView

*interface*

What the phone knows about one installed plugin.

```ts
export interface PluginView { … }
```

| member | signature | notes |
|---|---|---|
| `manifest` | `manifest: PluginManifest` |  |
| `source` | `source: string` | Where it was loaded from — shown, so "which copy is this?" has an answer. |
| `enabled` | `enabled: boolean` | The person's switch. A disabled plugin is not activated at all. |
| `state` | `state: "active" \| "error" \| "off"` | `active` = activated; `error` = failed to load or activate (`error` says why, verbatim); `off` = disabled by the person. |
| `error` | `error?: string` |  |
| `values` | `values: Record<string, PluginValue>` | Current settings, defaults filled in. |
| `status` | `status?: PluginStatus \| null` | One line the plugin sets about itself ("no GEMINI_API_KEY — set it via the secret sheet"). |
| `env` | `env?: Record<string, boolean>` | Declared env names → set or not. |
| `auto` | `auto?: { state: "on" \| "off"; why: string; }` | An `autoOn` extension's default as this desktop decided it — present ONLY while the person has made no choice (absent = their switch decides, or no probe applies). `why` is the sentence shown under the switch. |
| `privacy` | `privacy?: "private"` | Set by the host ONLY for an in-repo builtin whose own `ship.json` says `"ship": false` — an extension the public snapshot leaves out. Absent = not private. |
| `builtin` | `builtin?: true` | An in-repo extension that ships with the product (loaded from the bundle, not installed by the person). Absent = an outside plugin. |
| `fixed` | `fixed?: true` | A builtin that cannot be switched off (not `optional`, and started). Listed so the plugin manager shows every plugin; every older reader of the list skips these rows. Absent = switchable. |
| `tile` | `tile?: PluginTileView` | Present while this plugin is running and has registered a main-view tile (`api.tile`, since 2.13). |

## PluginStatus

*interface*

```ts
export interface PluginStatus { … }
```

| member | signature | notes |
|---|---|---|
| `tone` | `tone: "ok" \| "warn" \| "bad"` |  |
| `text` | `text: string` |  |

## manifestProblems

*function*

Validate a parsed manifest: problems in words (empty = valid). Unknown fields are allowed — a newer manifest on an older daemon loads with what it understands.

```ts
export function manifestProblems(m: unknown): string[];
```

## cleanPluginValue

*function*

A value as the manifest allows it, or undefined (refused, never repaired).

```ts
export function cleanPluginValue(f: PluginField, v: unknown): PluginValue | undefined;
```

## pluginValues

*function*

The settings with defaults filled in.

```ts
export function pluginValues(m: PluginManifest, stored: Record<string, unknown>): Record<string, PluginValue>;
```

## PluginCaller

*interface*

Who a `handle` method was called by (since 1.8): the socket's trust tier, and the paired
 device's id/name (null: no token, or an in-process call). Never a proof beyond pairing.
 `scope` (2.9): `"passive"` when that device is a passive (kids') row, which reaches a plugin only
 while unlocked; absent for every other caller. A plugin holding credentials refuses it.

```ts
export interface PluginCaller { … }
```

| member | signature | notes |
|---|---|---|
| `kind` | `kind: PeerKind` |  |
| `deviceId` | `deviceId: string \| null` |  |
| `deviceName` | `deviceName: string \| null` |  |
| `scope` | `scope?: "passive"` |  |

## PluginAskModelRequest

*interface*

`HostPluginApi.askModel`'s question (2.22): the system prompt, the prompt, and the longest answer wanted.

```ts
export interface PluginAskModelRequest { … }
```

| member | signature | notes |
|---|---|---|
| `system` | `system: string` |  |
| `prompt` | `prompt: string` |  |
| `maxChars` | `maxChars?: number` |  |
| `local` | `local?: PluginLocalModel` | (since 2.24) Ask this model on THIS desktop instead of the host's own: an OpenAI-compatible server on a loopback address. Any other address is refused, and it never falls back to the host's model. |
| `sessionId` | `sessionId?: string` | (since 2.25) Ask the assistant this session runs on, through its own server and login, instead of the host's model. One that cannot answer a single question is a refusal; it never falls back to another. Not with `local`. |

## PluginLocalModel

*interface*

A model server on this desktop (2.24). `baseURL` as OpenAI's clients take it: `http://127.0.0.1:11434/v1`.

```ts
export interface PluginLocalModel { … }
```

| member | signature | notes |
|---|---|---|
| `baseURL` | `baseURL: string` |  |
| `model` | `model: string` |  |

## PluginModelInfo

*type*

Who answers `HostPluginApi.askModel` when no `local` is named (2.24). `claude`: Claude Code as this desktop has it set
 up. `goes` (2.25) says when that is not its Claude login: `key`, to Anthropic on an API key, paid per use; `elsewhere`,
 to another cloud or address. `server`: the model server this desktop's settings, or the session asked about (2.25),
 name instead; `origin` need not be this desktop, and `passesOn` (2.25) says that it is but may only be a gateway to a
 service that is not. `none`: neither, and `why` is the sentence.

```ts
export type PluginModelInfo = {
    by: "claude";
    model: string;
    goes?: "key" | "elsewhere";
} | {
    by: "server";
    model: string;
    origin: string;
    passesOn?: true;
} | {
    by: "none";
    why: string;
};
```

## PluginAskModelAnswer

*type*

`HostPluginApi.askModel`'s answer: the text and how long it took, or a sentence saying why there is none.

```ts
export type PluginAskModelAnswer = {
    ok: true;
    text: string;
    ms: number;
} | {
    ok: false;
    why: string;
};
```

## AnswerSuggestion

*interface*

A plugin's suggested answer for a session's current question. Rendered by
 the existing inline-suggestion UI; a person still taps unless the plugin
 answered through the gate.

```ts
export interface AnswerSuggestion { … }
```

| member | signature | notes |
|---|---|---|
| `by` | `by: string` | Plugin id and display name. |
| `byName` | `byName: string` |  |
| `choice` | `choice: number \| null` | 1-based option for a choice box; null when abstaining or for free text. |
| `reply` | `reply?: string` | A drafted free-text reply (a question with no box). |
| `confidence` | `confidence: number` |  |
| `rationale` | `rationale: string` |  |
| `model` | `model?: string` |  |

## PluginBadge

*interface*

A small label a plugin puts on a session row ("on · 3/10", "paused").

```ts
export interface PluginBadge { … }
```

| member | signature | notes |
|---|---|---|
| `text` | `text: string` |  |
| `tone` | `tone: "ok" \| "warn" \| "bad" \| "dim"` |  |

## DecisionLogEntry

*interface*

One row of the DECISION LOG — every automatic thing done or proposed on a
session's behalf: a usage-limit auto-continue (`source: "limit"`) or a
plugin's suggestion/answer (`source: "plugin"`, `plugin` set).

```ts
export interface DecisionLogEntry { … }
```

| member | signature | notes |
|---|---|---|
| `id` | `id: string` |  |
| `ts` | `ts: number` |  |
| `sessionId` | `sessionId: string` |  |
| `sessionTitle` | `sessionTitle: string` |  |
| `source` | `source: "limit" \| "plugin"` |  |
| `plugin` | `plugin?: string` |  |
| `phase` | `phase?: "blocked" \| "attempt" \| "resumed" \| "gaveup"` | Limit rows: which step. |
| `question` | `question: string` | What was being decided — the box's question, or the limit sentence. |
| `options` | `options: { index: number; label: string; }[]` |  |
| `outcome` | `outcome: string` | What the plugin did: `suggested`, `answered`, `abstained`, `blocked`, `capped`, `error`, … — free words from the plugin, `limit` for limit rows. |
| `choice` | `choice: number \| null` |  |
| `answer` | `answer?: string` |  |
| `confidence` | `confidence?: number` |  |
| `rationale` | `rationale: string` |  |
| `model` | `model?: string` |  |
| `contextSent` | `contextSent?: string` |  |
| `images` | `images?: number` |  |
| `inTok` | `inTok?: number` |  |
| `outTok` | `outTok?: number` |  |
| `error` | `error?: string` |  |
| `archived` | `archived?: boolean` |  |

## PluginPromptEvent

*interface*

A detected choice box, handed to `on("prompt")`.

```ts
export interface PluginPromptEvent { … }
```

| member | signature | notes |
|---|---|---|
| `sessionId` | `sessionId: string` |  |
| `question` | `question: string` |  |
| `options` | `options: { index: number; label: string; }[]` |  |
| `kind` | `kind: "trust" \| "tool" \| "plan" \| "select" \| "question"` | `question` (2.0): a question the CLI posed on its own channel; a plugin may answer one of its OPTIONS through the gate, never its typed words — those are only a person's. |
| `multi` | `multi?: boolean` |  |
| `blocked` | `blocked: boolean` | Core's answer gate would refuse this box whatever the switches say (trust/tool/plan, or a destructive option). Suggesting is still allowed. |

## PluginQuestionEvent

*interface*

A turn that ended asking something with no box, handed to `on("question")`.

```ts
export interface PluginQuestionEvent { … }
```

| member | signature | notes |
|---|---|---|
| `sessionId` | `sessionId: string` |  |
| `question` | `question: string` | The question as the core's `question.ts` read it. |
| `tail` | `tail: string` | The screen's tail it was read from. |
| `forced` | `forced?: boolean` | True when a person asked for a draft now (a session action), bypassing the plugin's own heuristics. |

## PluginSession

*interface*

```ts
export interface PluginSession { … }
```

| member | signature | notes |
|---|---|---|
| `id` | `id: string` |  |
| `title` | `title: string` |  |
| `repoDir` | `repoDir: string` |  |
| `cwd` | `cwd: string` |  |
| `watched` | `watched: boolean` | A phone is looking at it right now. |
| `toggles` | `toggles: Record<string, boolean>` | The plugin's own per-session switches, defaults applied. |
| `mayAnswer` | `mayAnswer: boolean` | The core's "let <plugin> answer" switch (always false without `answers`). |

## PluginSessionQuery

*interface*

What `sessionOf` is asked: claims a requesting process makes about itself (same uid, so claims).

```ts
export interface PluginSessionQuery { … }
```

| member | signature | notes |
|---|---|---|
| `tmuxPane` | `tmuxPane?: string \| null` | The requester's `TMUX_PANE` ("%209"). Believed only when a ppid walk from `pid` agrees. |
| `pid` | `pid?: number \| null` | The requesting process; its ppid walk (≤12 hops) must reach one of our panes' pids. |
| `cwd` | `cwd?: string \| null` | Its working directory: a scratchpad naming a conversation id, else a repo dir. |

## PromptAuthor

*type*

Who wrote a prompt (2.19), only as far as the host knows for certain:
`person`: sent just then from the person's paired device.
`person-earlier`: the person's words, stored earlier from their paired device (a schedule, a queued or
backlog item, a fan-out) and typed by the host when due.
`agent`: posted by an agent or a script on this desktop.
Anything else has no value: the field is absent, which reads as unknown and is never the person.

```ts
export type PromptAuthor = "person" | "person-earlier" | "agent";
```

## PluginSessionMatch

*type*

`sessionOf`'s answer (2.4): the live waterplane session a process belongs to, and HOW the host
knew — `pane` (the reported pane is ours and the pid's ancestry reaches it), `pid` (the ancestry
alone reached one of our panes), `scratchpad` (the cwd names a live session's conversation id),
`cwd` (the cwd is under exactly one live session's directory). Prompts are capped at 200 chars;
every field past `how` is absent when the session has none.

```ts
export type PluginSessionMatch = PluginSession & {
    how: "pane" | "pid" | "scratchpad" | "cwd";
    tabTitle?: string;
    lastPrompt?: string;
    pinnedPrompt?: string;
    lastPromptAt?: number;
    lastPromptBy?: PromptAuthor;
    claudeSessionId?: string;
};
```

## HostPluginApi

*interface*

```ts
export interface HostPluginApi extends PluginWorkApi { … }
```

| member | signature | notes |
|---|---|---|
| `id` | `readonly id: string` |  |
| `dataDir` | `readonly dataDir: string` | `<state dir>/plugins/<id>/` — the plugin's own files. Created on activate. |
| `stateDir` | `readonly stateDir: string` | The daemon's global state dir (WATERPLANE_STATE_DIR, outside the root) — read-only by convention; for migrating old state. |
| `usmcDir` | `readonly usmcDir: string` | @deprecated the same path as `stateDir`; kept one release for plugins written against it. |
| `log` | `log(msg: string): void` |  |
| `settings` | `settings(): Record<string, PluginValue>` |  |
| `onSettings` | `onSettings(fn: (values: Record<string, PluginValue>) => void): () => void` | Called after the person changes a setting. Returns an unsubscribe. |
| `seedSettings` | `seedSettings(values: Record<string, PluginValue>): void` | Seed settings once (e.g. migrated from an older store). Keys not declared in the manifest are ignored. Never overwrites a value the person set. |
| `setStatus` | `setStatus(s: PluginStatus \| null): void` |  |
| `env` | `env(name: string): string \| undefined` | Declared env names only; anything else reads undefined. Read live, so a secret set from the phone applies without a restart. This is a courtesy, NOT a sandbox: a plugin runs in the daemon's process and can read `process.env` directly, so keep tokens an outside plugin must not see out of the daemon's environment. |
| `on` | `on(event: "prompt", fn: (e: PluginPromptEvent) => void \| Promise<void>): () => void` |  |
| `on` | `on(event: "question", fn: (e: PluginQuestionEvent) => void \| Promise<void>): () => void` |  |
| `on` | `on(event: "action", fn: (e: { action: string; sessionId?: string; }) => { ok: boolean; message: string; } \| Promise<{ ok: boolean; message: string; }>): () => void` | A declared action was tapped. The returned message is shown on the phone. |
| `session` | `session(id: string): PluginSession \| null` |  |
| `sessionOf` | `sessionOf(q: PluginSessionQuery): Promise<PluginSessionMatch \| null>` | Which live session spawned a process (2.4) — the ladder in `plugintoolkit/sessionof.ts`. Null when no rung answers exactly one session; a probe that fails drops to the next rung, never to a guess. Hands the plugin a ≤200-char copy of the person's last prompt. |
| `scrollback` | `scrollback(id: string, lines?: number): string` | The last `lines` lines of the rendered screen/scrollback, plain text. |
| `bindConversation` | `bindConversation(look: BindLook): BindVerdict` | Toolkit (2.0). Which backend conversation is this session's: the host's pure ladder (`bindconv.ts`) over the candidates YOUR queries found. Exactly one survivor or nothing. |
| `tail` | `tail(path: string, onLine: (obj: unknown) => void, opts?: { filter?: (line: string) => boolean; }): { advance(): boolean \| null; offset(): number; close(): void; }` | Follow a JSONL file the CLI appends to: each complete line once, rotation-safe (inode or shrink re-reads from 0), 1 MiB per `advance()`. `advance()` is true when it read, false when nothing is new, null when the file is absent or the tail closed. |
| `screen` | `screen(sessionId: string): { rows(lines?: number): string[]; squashed(lines?: number): string; } \| null` | The host's reading of the session's live screen: the last rows, and the squashed (`echo.ts`) form. Null for an unknown session. |
| `sessionFiles` | `sessionFiles(hostSessionId: string): string \| null` | The directory the host wrote this session's launch `files` into, if this plugin's backend spawned it. |
| `supports` | `readonly supports?: { readonly dialogKeysThenTyped?: boolean; }` | What this host does beyond 2.0 (absent on a 2.0 host ⇒ "no"). `dialogKeysThenTyped`: a takesText row's `answer` may return `{keys, typed: extra.text, then?}` — keys, 500 ms, words, Return apart. |
| `readRepoFile` | `readRepoFile(sessionId: string, relPath: string, maxBytes?: number): string \| null` | A file inside the session's repo (containment-guarded); null if absent or outside. |
| `inlineImages` | `inlineImages(sessionId: string, max?: number): { mime: string; data: string; relPath: string; }[]` | Recent images in the session repo's inbox/outbox, base64, newest first. |
| `suggest` | `suggest(sessionId: string, s: Omit<AnswerSuggestion, "by" \| "byName"> \| null): void` | Show (or clear) a suggestion on the session's current question. |
| `answer` | `answer(sessionId: string, choice: number, why: string): Promise<{ ok: boolean; reason?: string; }>` | Answer the session's CURRENT choice box with option `choice`, through the core's gate: the manifest declared `answers`, the session's "let <plugin> answer" switch is on, the box is the one the event described and is not blocked. Refused ⇒ `{ ok:false, reason }` in words, nothing typed. Every answer lands in the sent log as `source:"plugin"`. |
| `ruleAllows` | `ruleAllows(sessionId: string, key: string, why: string): { ok: boolean; reason?: string; }` | May this plugin answer a request on the strength of a standing rule a PERSON made on this session — by tapping an option its dialog marked `remember: { key }` (`SourceDialog`)? `ok` only for that exact key, on that session, made on a dialog THIS plugin's backend posed, and only when the manifest declared `answers`; every yes is audited like a gated answer (sent row `source:"plugin"`, decision row, autofire note). Memory only: gone on a restart, the session's exit, or this plugin's switch-off (a tmux detach keeps them). |
| `rules` | `rules(sessionId: string): { key: string; label: string; at: number; uses: number; }[]` | The standing rules a person made on this session on this plugin's dialogs, oldest first. |
| `forgetRules` | `forgetRules(sessionId: string): number` | Drop this plugin's standing rules on this session (a "forget" action). Returns how many. |
| `setBadge` | `setBadge(sessionId: string, badge: PluginBadge \| null): void` |  |
| `decision` | `decision(row: Omit<DecisionLogEntry, "id" \| "ts" \| "source" \| "plugin" \| "sessionTitle"> & { sessionTitle?: string; }): void` | Append a decision-log row (`source`/`plugin` are filled in). |
| `meter` | `meter(call: { service: string; model: string; inTok: number; outTok: number; }): void` | Record a paid model call, so it shows in the phone's usage numbers. |
| `askModel` | `askModel(req: PluginAskModelRequest): Promise<PluginAskModelAnswer>` | (since 2.22) A plugin's cheap one-shot completion: one toolless call on the host's summary model (the tab-name call's engine and flags, routed by the same knob), run in a neutral folder so no project's instructions ride along. The answer comes back trimmed and capped at `maxChars` (default 4000, at most 16000), never reflowed, so a JSON answer still parses. Never rejects: a halted desktop, a refused route, an account block, a timeout or an empty answer is `ok:false` with a sentence a person can read. Metered as this plugin (`kind: "plugin:<id>"`). Decides nothing: what the answer means, and whether anything happens, is the plugin's. |
| `modelInfo` | `modelInfo(sessionId?: string): PluginModelInfo` | (since 2.24) Who `askModel` asks when the request names no `local` model, for a plugin that tells a person where their words go. Reads this desktop's settings, asks nobody and spends nothing. `sessionId` (since 2.25): who answers a question that names this session. |
| `notify` | `notify(n: { title: string; body: string; sessionId?: string; urgent?: boolean; attention?: boolean; tag?: string; }): void` | `urgent` (since 1.6): a request a person must approve now; lands on the loud "approval" kind. Use for nothing else. `tag` (optional, no version bump): a stable key, a later notification with the same tag replaces the earlier one in the OS tray; the host namespaces it per plugin. `attention` (since 2.29): something is wrong and a person should look, with nothing to approve; it reaches the phone as a push without "Push information too" and waits in the feed until handled or `notifyDone`. |
| `notifyDone` | `notifyDone(tag: string): void` | (since 2.6) The thing a `notify({tag})` was about is settled (a card approved, denied or expired): every still-waiting attention item THIS plugin filed under that tag stops counting as waiting (`handled: {by:"resolved"}`, kept in the feed). Only this plugin's own tags: another plugin's item or a core one is never reached. An unknown or already-settled tag is a silent no-op. |
| `notifyDoneExcept` | `notifyDoneExcept(keep: readonly string[]): void` | (since 2.7) Every still-waiting attention item THIS plugin filed, EXCEPT those under one of the `keep` tags, stops counting as waiting — for a plugin whose start finds notices a previous run left behind (its cards were in memory and died with that run). Name every tag that is still live in `keep`; an item filed without a tag is under the host's default tag (the session id, or `all`). Another plugin's item or a core one is never reached. |
| `claudeUsage` | `claudeUsage(): { sessionPct: number \| null; weeklyPct: number \| null; } \| null` | The Claude plan usage (5-hour / weekly %), or null when unknown. |
| `repo` | `repo(repoId: string): Promise<PluginRepoScope \| null>` | One repo by its id (the ids `GET /api/repos` hands out), or by its absolute worktree path (realpath-compared against the repos the host lists — a CLI names its repo by path); null when unknown or outside the root. |
| `setupCheck` | `setupCheck(fn: (repo: SetupSubject) => ComplianceCheck \| null): () => void` | Contribute a row to every repo's setup checklist. Called on each check of each repo, so keep it cheap; null = no row for this repo. A throw drops the row and becomes the plugin's status line. Returns an unregister. |
| `setupFinding` | `setupFinding(fn: (repo: SetupSubject) => Finding[] \| Promise<Finding[]>): () => void` | Contribute findings to the Setup check (a claim about the repo, this machine or the account, with its evidence and remedy). Asked on each check run of each repo, so keep it cheap. A throw drops these findings and becomes the plugin's status line, as for `setupCheck`. Returns an unregister. Additive: a plugin that never calls it is unchanged. |
| `setupFix` | `setupFix(id: string, fn: (repo: SetupSubject) => SetupFixOutcome, opts?: SetupFixOptions): () => void` | Handle the fix a contributed row names in `fix`. Ids the core owns (`gitignore`, `claude-md`, …) or another plugin already took are refused: the call throws, saying which. Returns an unregister. With `newProject` (since 2.10) the fix is also a checkbox on the new-project sheet, and a ticked one runs on the new project before its first commit, so what it writes is committed with it; an older host ignores the argument. |
| `optIn` | `optIn(id: string, fn: (repo: SetupSubject) => OptInAnswer \| Promise<OptInAnswer>): () => void` | (since 2.11) Answer one offer of core's opt-in catalog (`OPT_INS`) that is about THIS plugin: is it already on in that repo. Asked when a person opens the repo's Opt-ins, so read files, never the network. A throw reads as `unknown` and becomes the plugin's status line; an id core has no offer for is never asked. Returns an unregister. |
| `handle` | `handle(method: string, fn: (args: unknown, caller: PluginCaller) => unknown \| Promise<unknown>): () => void` | Answer `method` when the phone (or core) calls this plugin — the registry's `call(pluginId, method, args)`. One handler per method; a second replaces the first. The second argument (since 1.8) says who asked: the socket's trust tier and, when it presented a paired device's token, that device's id and name. A handler that ignores it is unchanged. A throw is the caller's `{ ok:false, error }`, and only that: it is how a method refuses, so it never becomes the plugin's status line. Returns an unregister. |
| `push` | `push(event: string, data?: unknown): string \| null` | Broadcast `event` as `plugin.push` (the web half's `pushes`) to every phone except a passive (kids') device, even an unlocked one (since 2.9; a push carries no caller). Returns null when sent, or a refusal in words (bad event name, not JSON, over PLUGIN_PUSH_MAX, this plugin not running). |
| `handToAgent` | `handToAgent(repoId: string, prompt: string, opts?: { label?: string; key?: string; fire?: boolean; }): Promise<HandToAgentResult>` | Put `prompt` in that repo's backlog for its agent — the SAME path the phone's and an agent's backlog adds take (`addClientBacklogItem`), so it is contained, persisted, at-most-once by `key`, and fired by the intent ladder. It waits for a person's tap unless `fire` is set (honoured for in-repo extensions only; an outside plugin always leaves a row for a tap), and even then it runs only when the ladder lets it. Never types into a session directly. |
| `backend` | `backend(def: PluginBackendDef): () => void` | Register a backend (a CLI the launcher may spawn). THROWS a sentence — and the plugin is listed broken when that escapes `activate()` — when the id is not in the manifest's `backends`, is already taken, or `facts` names a reader this host does not have (or one not allowed for that fact). Unregistered when the plugin is switched off; the returned function unregisters it earlier. |
| `screenReader` | `screenReader(name: string, reader: PluginScreenReader): () => void` | Contribute a SCREEN reader under `name` (since 1.1): the reader for a TUI whose choice dialog has no numbers and is answered by walking a selection (`PluginScreenReader`). A backend this plugin registers may then name it as a `{screen}` provider in `facts.dialogs` — so register it FIRST. THROWS a sentence when the name is not a short lowercase word or is already taken (core's own `claude-numbered` among them). Unregistered with the plugin; the returned function earlier. A reader is measured against ONE binary's screen and pinned by the plugin's own fixtures. |
| `storeReader` | `storeReader(name: string, reader: PluginStoreReader): () => void` | Contribute a STORE reader under `name` (since 1.1): the reader of a CLI's own conversation record — a database or files on disk it writes (`PluginStoreReader`). A backend may then name it as a `{store}` provider in `facts.transcript`, and the core asks it for the reader view, the context graph, the tool details, which conversation a session is in, and the backend's ledger. Same rules as `screenReader`: register it before the backend; a taken name (`claude-jsonl`) throws. |
| `thermalReader` | `thermalReader(name: string, reader: PluginThermalReader): () => void` | Contribute a THERMAL reader under `name` (since 1.3): temperature and fan speed for the machine readout, where the core has no reader of its own (macOS keeps the SMC behind root). Asked on the readout's slow cadence, before the core's own sysfs reader; the first reading wins. A reading the core cannot vouch for (non-finite, outside 1..149 °C, a negative rpm) is DROPPED — answer null. A note (`{ note, fix? }`) is shown only when nothing reads. A throw or an answer slower than `PLUGIN_THERMAL_TIMEOUT_MS` counts as no reading. Same naming rules as `screenReader`. |
| `screenCapture` | `screenCapture(name: string, capture: PluginScreenCapture): () => void` | Contribute a SCREEN CAPTURE under `name` (since 2.12): asked for one still of the desktop only when the core's own screenshot tool failed (macOS refusing node Screen Recording), for a plugin whose helper holds the permission itself. Never asked without a person's tap on the screenshot button. A throw, or no answer within `PLUGIN_SCREEN_CAPTURE_TIMEOUT_MS`, counts as no picture. Same naming rules as `screenReader`. Returns an unregister. |
| `tile` | `tile(def: PluginTileDef): () => void` | Put a PICTURE TILE on the phone's main view (since 2.13): a title, the latest picture, a few status lines and buttons for the named global actions, all drawn by the core (`PluginTileDef`). One tile per plugin; a second call replaces the first. `read()` runs when a phone asks (a refresh tap, the tile's first showing, or that phone's opt-in 2 s auto-update) and, since 2.18, on the core's own timer while the tile is on for a repo, phone or not; concurrent asks share one call. Since 2.18 the core keeps the pictures in a history on disk (with `history()`'s own frames), deleted when the tile is switched off on its last repo. THROWS a sentence for a missing title or `read`, or an action id that is not one of this manifest's global actions. Gone when the plugin is switched off; the returned function removes it earlier. |
| `usageProbe` | `usageProbe(def: PluginUsageProbe): () => void` | Contribute a USAGE PROBE (since 1.7): one account's quota as its own segment beside claude's on the usage chip. `claude` or a taken `source` throws. Null = ABSENT; a throw or timeout keeps the last reading until its reset; an unvouchable window is dropped. Returns an unregister. |
| `hookSink` | `hookSink(): string` | The loopback URL this plugin's hooks POST to: `http://127.0.0.1:<port>/api/plugin/<id>/hook`. Loopback only, like the core's own hook sink; a remote caller is refused. |
| `onHook` | `onHook(fn: (payload: unknown, hold: PluginHookHold) => unknown \| Promise<unknown>, opts?: { maxHoldMs?: number; }): () => void` | Receive the posts to `hookSink()`. The handler's return value (JSON) is the HTTP response body; `undefined` answers `{}`. Return a Promise to HOLD the response (a CLI that waits on its hook for a permission answer): the core answers `{}` itself after `maxHoldMs` (default `PLUGIN_HOOK_HOLD_DEFAULT_MS`, at most `PLUGIN_HOOK_HOLD_MAX_MS`) and calls `hold.onExpired` — so keep it BELOW the CLI's own hook timeout, or the CLI kills the hook first. One handler per plugin; a second replaces the first. A throw answers `{}` and becomes the status line. |
| `route` | `route(method: PluginHttpMethod, pattern: string, fn: (req: PluginHttpRequest) => PluginHttpReply \| Promise<PluginHttpReply>): () => void` | Serve an HTTP route (since 1.2) at `/api/plugin/<id>/<pattern>`. It sits behind the SAME origin/Host gate and token gate as every core `/api` route — never loopback-only, never exempt. `pattern` is `/`-separated: literal segments, `:name` (exactly one segment, handed over RAW in `params`), and a trailing `*` (what follows, in `rest`). JSON in and out: the body is parsed (`{}` when there is none or it is not JSON; past `PLUGIN_ROUTE_BODY_MAX` the request is a 413), and the reply's `body` goes back as JSON with its `status` (default 200). A GET must not change anything — the core's rule for every `/api` GET. THROWS a sentence for a method outside `PluginHttpMethod`, a malformed pattern, one whose first segment is `hook` (the sink's), or one this plugin already serves for that method. A throw in the handler answers 500 `{ ok:false, error }` and becomes the status line. Unregistered with the plugin; the returned function earlier. |
| `stream` | `stream(name: string, handlers: PluginStreamHandlers): () => void` | Since 1.4. Serve live stream `name` to the sockets that open it: binary frames on the one socket, never durable or retried (`shared/stream.ts` has the whole contract). THROWS on a bad name or one already served. The returned function ends every open subscription. |
| `offerFile` | `offerFile(file: string, opts: import("../pluginfile.js").PluginFileOfferOpts): import("../pluginfile.js").PluginFileOffer` | Since 1.5: ONE `dataDir` file to the phone's download path, deleted once fetched or at its TTL (`pluginfile.ts`). |
| `repoApps` | `repoApps(): Promise<AppRepoFacts[]>` | Since 2.5: facts about each Android app module in every PRIMARY checkout on this desktop (read-only, bounded async walks, one repo at a time): package, targetSdk, key kind, the outbox APK, the build rows, the auto-download rule and whether it would take the newest APK. [] when the desktop has none. Core's readiness facts (`appready.ts`); rejects in words on a host that cannot read them, or once this plugin is switched off. Concurrent calls share one walk. Any plugin may call it: the facts are paths and names, not secrets (`docs/notes/plugins.md`, "Which apps a repo builds"). |
| `revokeDevice` | `revokeDevice(deviceId: string): { revoked: boolean; closedSockets: number; }` | Since 2.8, IN-REPO EXTENSIONS ONLY (`packages/extensions/<id>/`; an external plugin's call THROWS): revoke ONE paired device's waterplane token by its ledger id (`PluginCaller.deviceId`) — the row is deleted and that device's open sockets closed, exactly what Settings → Devices' revoke does. Nothing else: no list, no mint, no other device. `revoked: false` = no such device (already revoked, or the password changed since). THROWS a sentence for a malformed id, on a host that cannot revoke, and once the extension is switched off. |
| `devicePaired` | `devicePaired(deviceId: string): boolean` | Since 2.17, IN-REPO EXTENSIONS ONLY (an external plugin's call THROWS): whether a paired device's ledger row (`PluginCaller.deviceId`) still counts — `false` once it was revoked, replaced by a re-pair, ended (a sign-in under a name) or wiped by a password change, and for a malformed id. Read-only: no list, no name, no token. Lets a plugin that remembers which device wrote what hand that record on only when its writer can no longer call. THROWS a sentence on a host that cannot tell, and once the extension is switched off. |

## PluginHttpMethod

*type*

The verbs a plugin route may answer.

```ts
export type PluginHttpMethod = "GET" | "POST" | "PUT" | "DELETE";
```

## PLUGIN_ROUTE_BODY_MAX

*const*

The largest JSON body a plugin route is handed.

```ts
export const PLUGIN_ROUTE_BODY_MAX = 1000000;
```

## PluginHttpRequest

*interface*

What a plugin route's handler is handed.

```ts
export interface PluginHttpRequest { … }
```

| member | signature | notes |
|---|---|---|
| `method` | `readonly method: PluginHttpMethod` |  |
| `params` | `readonly params: Readonly<Record<string, string>>` | The pattern's `:name` segments, raw (still percent-encoded). |
| `rest` | `readonly rest: readonly string[]` | What the pattern's trailing `*` matched, one entry per segment. |
| `query` | `readonly query: Readonly<Record<string, string>>` | The query string, the first value of each key. |
| `body` | `readonly body: unknown` | The parsed JSON body; `{}` when there is none. Unchecked: validate it. |

## PluginHttpReply

*interface*

What a plugin route answers: an HTTP status (default 200) and a JSON body (default `{}`).

```ts
export interface PluginHttpReply { … }
```

| member | signature | notes |
|---|---|---|
| `status` | `readonly status?: number` |  |
| `body` | `readonly body?: unknown` |  |

## PLUGIN_BACKEND_ID_RE

*const*

A backend id: a short lowercase word — the same rule the host's registry applies.

```ts
export const PLUGIN_BACKEND_ID_RE = /^[a-z][a-z0-9-]{0,31}$/;
```

## PluginBackendDef

*interface*

A backend a plugin registers (2.0). Reader names in `facts` are plain strings — a name this host
has no reader for is refused at registration in words, never armed. `delivery` fields left out
are the "no anchor" defaults (`submitKey` "\r", every regex null, no local commands), which is
the shape `deliver.ts` already falls back to. A plugin backend is never on the claude health
board (`healthScope` is the core's to say, and it says false); `measured` is its health signal.

`delivery`, `caps`, `facts`, `forkVia` and `sources` may be GETTERS (a knob read per call
switches them): the core reads them through on every access and never copies them at
registration. Each answer must name readers this host has — checked at registration.

```ts
export interface PluginBackendDef { … }
```

| member | signature | notes |
|---|---|---|
| `id` | `id: string` |  |
| `label` | `label: string` |  |
| `bin` | `bin(): string` |  |
| `spawnEnv` | `spawnEnv?: Readonly<Record<string, string>>` |  |
| `prepare` | `prepare(req: PluginLaunchRequest): Promise<PluginLaunchPlan>` | One launch's plan (replaces 1.x's sync `launchArgs`). A refusal is a thrown sentence. |
| `delivery` | `delivery?: { submitKey?: string; textThenSubmitDelayMs?: number; requiresChannel?: boolean; pastePlaceholder?: RegExp \| null; composerCursorRe?: RegExp \| null; composerRuleRe?: RegExp \| null; composerPlaceholderRe?: RegExp \| null; trustPromptRe?: RegExp \| null; isLocalCommand?(text: string): boolean; startsNoTurn?(text: string): boolean; }` |  |
| `caps` | `caps: BackendCapsV2` |  |
| `facts` | `facts: BackendFacts` | Which provider answers each fact, in order (replaces 1.x's reader caps). |
| `forkVia` | `forkVia?: "server"` | The backend forks a conversation on its own server (opencode's `POST /session/{id}/fork`). |
| `measured` | `measured: { versions: readonly string[]; version(): Promise<string \| null>; }` | The CLI versions this plugin was MEASURED on, and how to ask the running one (null = cannot tell). The host compares and says a drift in a sentence — never a refusal — and the phone shows it verbatim where a backend is chosen (launch picker, Settings, new-repo menu). |
| `models` | `models(): Promise<{ aliases: string[]; ids: string[]; where?: Record<string, "local" \| "hosted">; zeroCost?: string[]; contextWindow?: Record<string, number>; unavailable?: string; note?: string; }>` | The model catalogue. Empty ⇒ a free-text field on the phone, never a guessed list. |
| `sources` | `sources?: BackendSources` | A source per fact beside the screen readers (`backendsources.ts`). |

## PLUGIN_READER_NAME_RE

*const*

A reader name: the same short lowercase word a backend id is.

```ts
export const PLUGIN_READER_NAME_RE = /^[a-z][a-z0-9-]{0,39}$/;
```

## PluginScreenSpan

*interface*

One run of cells painted alike on a rendered row. Colour keys are `def`, `pal:<n>` or `rgb:<n>`.

```ts
export interface PluginScreenSpan { … }
```

| member | signature | notes |
|---|---|---|
| `from` | `readonly from: number` | Column of the first cell in the run. |
| `to` | `readonly to: number` | Column of the last cell in the run, inclusive. |
| `text` | `readonly text: string` | The characters in the run, one per cell — spaces included. |
| `bg` | `readonly bg: string` |  |
| `fg` | `readonly fg: string` |  |

## PluginScreenRow

*interface*

One row of the session's rendered screen, as a screen reader is handed it.

```ts
export interface PluginScreenRow { … }
```

| member | signature | notes |
|---|---|---|
| `text` | `readonly text: string` |  |
| `spans` | `spans: PluginScreenSpan[]` | Left to right, contiguous, covering every column of the grid. |

## PluginScreenBox

*interface*

What a screen reader parsed: which option is armed (1-based) and how many there are.

```ts
export interface PluginScreenBox { … }
```

| member | signature | notes |
|---|---|---|
| `armed` | `readonly armed: number` |  |
| `options` | `readonly options: readonly unknown[]` |  |

## PluginScreenReader

*interface*

A screen reader for a dialog with NO numbers, answered by walking the selection onto an option
and pressing Return. The core keeps the shape every box reader has — a cheap byte gate, an
expensive render, a miss budget so a half-drawn repaint cannot retire a live box, a walk that
RE-READS after every key and refuses rather than pressing Return on the wrong row — and asks the
reader only the questions that are about one TUI's pixels.

Every member must be pure and must not throw; a throw reads as "no box".

```ts
export interface PluginScreenReader<B extends PluginScreenBox = PluginScreenBox> { … }
```

| member | signature | notes |
|---|---|---|
| `candidate` | `candidate(strippedTail: string): boolean` | The cheap gate, on the ANSI-stripped tail of the scrollback: could a dialog be up at all? |
| `read` | `read(rows: PluginScreenRow[]): B \| null` | The rendered rows, parsed: a box when its armed option is readable, else null. |
| `prompt` | `prompt(box: B): DetectedPrompt` | The box as the phone is shown it. Options numbered 1.., `nav: true`. |
| `stillUp` | `stillUp(rows: PluginScreenRow[]): boolean` | Rows that did NOT parse: is the dialog still drawn (spend a miss, keep the box) or gone? |
| `navTo` | `navTo(box: B, choice: number): { dir: "left" \| "right"; } \| null` | One step toward option `choice` — null when the box has no such option. |

## PluginStoreLook

*interface*

What one pass of conversation discovery is handed (`PluginStoreReader.discover`).

```ts
export interface PluginStoreLook { … }
```

| member | signature | notes |
|---|---|---|
| `dir` | `readonly dir: string` | The session's working directory, realpath-resolved. |
| `ownRow` | `readonly ownRow: boolean` | Did this session's own launch write a conversation row (`createsRecord`)? |
| `spawnedAt` | `readonly spawnedAt: number` |  |
| `probe` | `readonly probe?: { readonly text: string; readonly at: number; }` | The last prompt this host WATCHED land on screen, and when, while the id is unknown. |
| `adopted` | `readonly adopted: ReadonlySet<string>` | Conversation ids other live sessions have already adopted. |
| `carry` | `readonly carry: unknown` | What the previous pass handed back as `carry` (null on the first, and after a new prompt). |
| `now` | `readonly now: number` |  |

## PluginStoreContext

*interface*

The context series out of a store, before the core puts a window on it.

```ts
export interface PluginStoreContext { … }
```

| member | signature | notes |
|---|---|---|
| `samples` | `readonly samples: ContextSample[]` |  |
| `events` | `readonly events: ContextEvent[]` |  |
| `model` | `readonly model: string \| null` | The model the LAST assistant message ran under — the window is that model's. Null when unknown. |
| `truncated` | `readonly truncated: boolean` |  |
| `updatedAt` | `readonly updatedAt: number` | The change stamp a poll compares against. |

## PluginStoreReader

*interface*

A store reader: the CLI's own conversation record, read and never written. Every member is
keyed by the CLI's own conversation id (`SessionInfo.backendSessionId`) and DEGRADES TO NULL —
a store that cannot be read is an absent fact, never a thrown error and never a zero.

```ts
export interface PluginStoreReader { … }
```

| member | signature | notes |
|---|---|---|
| `source` | `readonly source: TranscriptDoc["source"]` | The `TranscriptDoc.source` the reader view carries for this store. |
| `updatedAt` | `updatedAt(conversationId: string): number \| null` | The store's own change stamp for one conversation; null = unknown. |
| `pollUnchanged` | `pollUnchanged(stamp: number \| null, since: number): boolean` | May a poll answer "unchanged" for this stamp against the client's `since`? |
| `transcript` | `transcript(conversationId: string, detail: "lite" \| "full"): Omit<TranscriptDoc, "sessionId" \| "source"> \| null` | The conversation as the reader's document; null when the store or the conversation is not there. |
| `toolDetails` | `toolDetails(conversationId: string, turnId: string): Record<string, TranscriptToolDetail> \| null` | The inputs/results one turn's `lite` tool blocks withheld. |
| `contextSeries` | `contextSeries(conversationId: string): PluginStoreContext \| null` | How full the context window has been, over time. |
| `discover` | `discover(look: PluginStoreLook): { id: string \| null; carry: unknown; }` | One pass of finding WHICH conversation a session is in, for a backend whose launch does not know the id. `id` only when exactly one candidate answers — a guess points the reader at somebody else's conversation. `carry` is handed back on the next pass. |
| `ledger` | `ledger?(maxAgeMs: number \| undefined): Promise<unknown>` | The backend's own ledger, served verbatim at `GET /api/tokenstats/<backendId>` for a backend whose `facts.transcript` names this reader and which has no `sources.tokens`. JSON; a store that cannot be read answers `{ available: false, reason }`, never throws. |

## PluginDoctorCheck

*interface*

One line of the preflight report a builtin's `doctor` contributes.

```ts
export interface PluginDoctorCheck { … }
```

| member | signature | notes |
|---|---|---|
| `id` | `id: string` | Short stable name, e.g. `opencode-binary`. |
| `status` | `status: "ok" \| "warn" \| "fail"` |  |
| `detail` | `detail: string` |  |
| `fix` | `fix?: string` |  |

## PLUGIN_HOOK_HOLD_DEFAULT_MS

*const*

How long the core holds a hook's HTTP response for a pending answer by default, and at most.

```ts
export const PLUGIN_HOOK_HOLD_DEFAULT_MS = 8000;
```

## PLUGIN_HOOK_HOLD_MAX_MS

*const*

```ts
export const PLUGIN_HOOK_HOLD_MAX_MS = 60000;
```

## PluginHookHold

*interface*

What an `onHook` handler is handed beside the payload.

```ts
export interface PluginHookHold { … }
```

| member | signature | notes |
|---|---|---|
| `maxHoldMs` | `readonly maxHoldMs: number` | How long the core holds this response before answering `{}` itself. |
| `onExpired` | `onExpired(fn: () => void): void` | Called once when the core answered `{}` instead of the handler: the hold ran out, or the plugin was switched off. The CLI then goes its own way. |

## PluginRepoScope

*interface*

One repo, as a plugin may look at it (`api.repo(repoId)`): its files and git
facts through the core's containment guard — a path that leaves the worktree,
or names a secret (`.env*`), reads as null, never as an error.

```ts
export interface PluginRepoScope { … }
```

| member | signature | notes |
|---|---|---|
| `id` | `readonly id: string` |  |
| `name` | `readonly name: string` |  |
| `branch` | `readonly branch: string` |  |
| `isPrimary` | `readonly isPrimary: boolean` |  |
| `worktree` | `readonly worktree: string` | Absolute path of the worktree. |
| `readFile` | `readFile(relPath: string, maxBytes?: number): string \| null` | A text file inside the worktree; null if absent, outside, binary or a secret. |
| `listDir` | `listDir(relPath?: string): { name: string; dir: boolean; }[] \| null` | One directory's entries (not recursive); null if absent or outside. Secrets are left out. |
| `git` | `git(): { branch: string; head: string \| null; changed: number; } \| null` | HEAD and the working tree, read now — synchronous subprocesses, not from a setup check. `head` is null in a repo with no commit. |

## SetupSubject

*interface*

What a contributed setup check or fix is handed: the worktree it is about.

```ts
export interface SetupSubject { … }
```

| member | signature | notes |
|---|---|---|
| `worktree` | `worktree: string` | Absolute path of the worktree being checked. |

## SetupFixOutcome

*interface*

A contributed fix's outcome: `applied` says whether it changed anything, `note` says what, in words.

```ts
export interface SetupFixOutcome { … }
```

| member | signature | notes |
|---|---|---|
| `applied` | `applied: boolean` |  |
| `note` | `note: string` |  |

## NewProjectOffer

*interface*

How a setup fix is offered as a checkbox when a person creates a project (since 2.10).

```ts
export interface NewProjectOffer { … }
```

| member | signature | notes |
|---|---|---|
| `label` | `label: string` | The checkbox's words, 60 characters at most. |
| `hint` | `hint: string` | One sentence: what is written into the new project. Said before the tap. |
| `on` | `on: boolean` | Ticked the first time this phone sees it; after that the phone's own last choice stands. |

## SetupFixOptions

*interface*

A setup fix's third argument: where else it is offered.

```ts
export interface SetupFixOptions { … }
```

| member | signature | notes |
|---|---|---|
| `newProject` | `newProject?: () => NewProjectOffer \| null` | Asked each time the new-project sheet opens, so keep it cheap; null = not offered now. |

## OptInAnswer

*interface*

`api.optIn`'s answer for one repo (since 2.11): is the offer already on there, and what was read.

```ts
export interface OptInAnswer { … }
```

| member | signature | notes |
|---|---|---|
| `state` | `state: "on" \| "off" \| "unknown"` | `unknown` = this plugin cannot tell; never a guess. |
| `detail` | `detail: string` | One sentence naming what was read, drawn on the offer's card. |

## HandToAgentResult

*type*

`api.handToAgent`'s answer: the intent id the prompt now waits under, or why not.

```ts
export type HandToAgentResult = {
    ok: true;
    intentId: string;
    existing: boolean;
    state?: string;
} | {
    ok: false;
    reason: string;
};
```

## HostPluginModule

*interface*

A plugin module's shape. `deactivate` runs on disable and on shutdown
(started, never awaited there). `shutdown` runs ONLY as the daemon exits, after
every store is flushed, SYNCHRONOUSLY and whether or not the plugin is still
switched on — the place to kill child processes it owns (a switched-off
plugin's running sessions keep their children until then).

```ts
export interface HostPluginModule { … }
```

| member | signature | notes |
|---|---|---|
| `activate` | `activate(api: HostPluginApi): void \| Promise<void>` |  |
| `deactivate` | `deactivate?(): void \| Promise<void>` |  |
| `shutdown` | `shutdown?(): void` |  |
| `doctor` | `doctor?(req: { usedBackends: readonly string[]; }): Promise<PluginDoctorCheck[]>` | Lines for the preflight report (`npm run doctor` and the boot summary), since 1.1. Asked of the IN-REPO extensions only, WITHOUT `activate` — the doctor loads no plugin — so it must stand alone. `usedBackends` are the backend ids this host's recent sessions ran on: a line about a binary nobody asked for says "something is wrong" about nothing, so answer [] then. Never throws; a throw drops the lines. |

## handleAll

*function*

Register every method of a typed table with `api.handle`; returns one unregister.
Args arrive from the wire UNCHECKED — the types are a convenience, each handler validates.

```ts
export function handleAll<M extends PluginMethods>(api: Pick<HostPluginApi, "handle">, fns: {
    [K in keyof M & string]: (args: M[K]["args"], caller: PluginCaller) => M[K]["result"] | Promise<M[K]["result"]>;
}): () => void;
```

## PluginWorkTurn

*interface*

One finished turn: what was asked and the agent's final words.

```ts
export interface PluginWorkTurn { … }
```

| member | signature | notes |
|---|---|---|
| `sessionId` | `readonly sessionId: string` | The CONVERSATION's id (Claude Code's own, its log's name), not a live session's: `lastAnswer` does not take it. |
| `at` | `readonly at: number` | When the turn's last words were written. |
| `ask` | `readonly ask: string` | What opened the turn, without system reminders. Words a person added while it worked follow after a blank line. Empty when the log does not say any more. |
| `byPerson` | `readonly byPerson: boolean` | False: a background task or another agent opened it. True also for a prompt the daemon typed for an agent (a posted follow-up): the log cannot tell those apart. |
| `answer` | `readonly answer: string` | The text after the turn's last tool call. |

## PluginWorkCommit

*interface*

```ts
export interface PluginWorkCommit { … }
```

| member | signature | notes |
|---|---|---|
| `sha` | `readonly sha: string` |  |
| `at` | `readonly at: number` |  |
| `subject` | `readonly subject: string` |  |
| `body` | `readonly body: string` |  |

## PluginWorkNote

*interface*

A decision record or plan written or changed in the span (`docs/decisions`, `docs/adr`, `docs/architecture`).

```ts
export interface PluginWorkNote { … }
```

| member | signature | notes |
|---|---|---|
| `path` | `readonly path: string` |  |
| `text` | `readonly text: string` |  |

## PluginWorkConversation

*interface*

One conversation with a finished turn in the span, for a way back to it (since 2.27).

```ts
export interface PluginWorkConversation { … }
```

| member | signature | notes |
|---|---|---|
| `id` | `readonly id: string` | As `PluginWorkTurn.sessionId`. |
| `title` | `readonly title: string` | The session's tab name where this desktop still knows one, else its first prompt in one line. Empty: neither. |
| `dir` | `readonly dir: string \| null` | The checkout whose archive has it (`RepoTarget.worktreePath`); null when it ran in a subfolder or in a worktree removed since, which no archive lists. |

## PluginRepoWork

*interface*

```ts
export interface PluginRepoWork { … }
```

| member | signature | notes |
|---|---|---|
| `repoId` | `readonly repoId: string` |  |
| `name` | `readonly name: string` |  |
| `dir` | `readonly dir: string` |  |
| `turns` | `readonly turns: readonly PluginWorkTurn[]` | Oldest first, worktrees of the repo included. |
| `conversations` | `readonly conversations: readonly PluginWorkConversation[]` | The conversations of `turns`, each once, in the order they first come up. |
| `commits` | `readonly commits: readonly PluginWorkCommit[]` | Newest first, merges left out. |
| `notes` | `readonly notes: readonly PluginWorkNote[]` |  |

## PluginSessionNow

*interface*

What a live session is doing, for something that lists sessions away from the screen.

```ts
export interface PluginSessionNow { … }
```

| member | signature | notes |
|---|---|---|
| `id` | `readonly id: string` |  |
| `title` | `readonly title: string` |  |
| `repoDir` | `readonly repoDir: string` | The checkout it runs in, a worktree's own path for a worktree (`cwd` everywhere else). |
| `repoName` | `readonly repoName: string` |  |
| `state` | `readonly state: "working" \| "asks" \| "done"` | `asks`: a box is open, or its last turn ended on a question (`box` null: a question in prose, or a box this host cannot read). `done`: it waits for the next prompt. `working` also while the desktop holds it and will carry it on by itself (a limit's reset, a retry, a sign-in). |
| `since` | `readonly since: number \| null` | When it came to that state, as far as known. |
| `box` | `readonly box: { readonly question: string; readonly options: readonly { readonly index: number; readonly label: string; }[]; readonly fingerprint: string; readonly multi: boolean; readonly personOnly: boolean; } \| null` | The open choice box. `fingerprint` is what a `session.input` frame names in `expectPrompt`. `personOnly`: a permission, a plan or a trust question, or one core's answer gate would refuse. |

## PluginLastAnswer

*interface*

The newest finished turn of a session, block by block, as the reader has it.

```ts
export interface PluginLastAnswer { … }
```

| member | signature | notes |
|---|---|---|
| `turnId` | `readonly turnId: string` |  |
| `at` | `readonly at: number` |  |
| `ask` | `readonly ask: string` |  |
| `blocks` | `readonly blocks: readonly ({ readonly type: "text"; readonly text: string; } \| { readonly type: "other"; })[]` |  |

## PluginWriteRequest

*interface*

A long piece of writing by a careful model. The caller tells the person who writes and what it costs BEFORE it asks.

```ts
export interface PluginWriteRequest { … }
```

| member | signature | notes |
|---|---|---|
| `system` | `readonly system: string` |  |
| `prompt` | `readonly prompt: string` | Up to `PLUGIN_WRITE_MAX_INPUT` characters. |
| `writer` | `readonly writer: "best" \| "cheaper"` |  |
| `signal` | `readonly signal?: AbortSignal` |  |
| `onText` | `readonly onText?: (soFar: string) => void` | Since 2.28. An answer a person is waiting for: called with the whole text so far each time more of it was written. The call still resolves with the finished text. Such calls are counted apart from the others: one at a time, 40 an hour, a minute and a half at most. A failed call may have handed over words before it failed. |

## PLUGIN_WRITE_MAX_INPUT

*const*

```ts
export const PLUGIN_WRITE_MAX_INPUT = 600000;
```

## PLUGIN_WRITE_MAX_OUTPUT

*const*

```ts
export const PLUGIN_WRITE_MAX_OUTPUT = 80000;
```

## PluginWriteAnswer

*type*

`usd`: list price as the CLI reported it, null when it did not.

```ts
export type PluginWriteAnswer = {
    readonly ok: true;
    readonly text: string;
    readonly ms: number;
    readonly model: string;
    readonly usd: number | null;
} | {
    readonly ok: false;
    readonly why: string;
};
```

## PluginWorkApi

*interface*

```ts
export interface PluginWorkApi { … }
```

| member | signature | notes |
|---|---|---|
| `recentWork` | `recentWork(q: { from: number; to?: number; repoIds?: readonly string[]; }): Promise<PluginRepoWork[]>` | Finished turns, commits and decision records per project since `from`. Only projects with any. `repoIds`: a worktree's id names its project too. A general-purpose folder comes with its turns only. Bounded: it never blocks the daemon's loop for long (seconds of waiting are normal), and a log it cannot read is skipped. |
| `sessionsNow` | `sessionsNow(): PluginSessionNow[]` | The live sessions, shells and companions left out. Those that ask first, then done, then working; newest first. |
| `lastAnswer` | `lastAnswer(sessionId: string): Promise<PluginLastAnswer \| null>` | Null: no such session, or it has not finished a turn yet. |
| `write` | `write(req: PluginWriteRequest): Promise<PluginWriteAnswer>` | One toolless model call for a long text (several minutes at most). One at a time per plugin, 6 an hour (with `onText`: see there). Refused in a sentence, never thrown: a halted desktop, a limit, too long, a timeout. Metered as the plugin. |
| `writerInfo` | `writerInfo(writer: "best" \| "cheaper"): { readonly model: string; readonly goes: string; } \| { readonly why: string; }` | Who `write` asks, for the words said before a paid tap. `model`: the name the CLI is given (`opus`). `goes`: a whole sentence saying where the words go. |
| `callPlugin` | `callPlugin(pluginId: string, method: string, args: unknown): Promise<PluginCallResult>` | Call a method of another in-repo extension on this desktop. No device stands behind it. Up to 10 minutes; the answer is JSON of at most 512 KB, as for a phone. |

## PLUGIN_THERMAL_TIMEOUT_MS

*const*

How long the core waits for a contributed thermal reader before it counts as no reading.

```ts
export const PLUGIN_THERMAL_TIMEOUT_MS = 8000;
```

## PluginThermalReading

*type*

What a contributed thermal reader answers (since 1.3). A READING carries what it read and
which tool read it (`source`, shown beside the figures — the numbers are that tool's); a
NOTE says why there is none and, optionally, shell commands that would fill it in (drawn as
copy blocks); null is "nothing to say".

```ts
export type PluginThermalReading = {
    cpuTempC?: number;
    gpuTempC?: number;
    fans: FanRow[];
    source: string;
} | {
    note: string;
    fix?: string[];
} | null;
```

## PluginThermalReader

*interface*

A thermal reader (`api.thermalReader`).

```ts
export interface PluginThermalReader { … }
```

| member | signature | notes |
|---|---|---|
| `read` | `read(): Promise<PluginThermalReading>` |  |

## PLUGIN_SCREEN_CAPTURE_TIMEOUT_MS

*const*

How long the core waits for a contributed screen capture before it counts as none.

```ts
export const PLUGIN_SCREEN_CAPTURE_TIMEOUT_MS = 12000;
```

## PluginScreenStill

*type*

What a contributed screen capture answers (since 2.12): the whole main display as one JPEG at
 its real pixel size, or the sentence saying why there is none.

```ts
export type PluginScreenStill = {
    jpeg: Uint8Array;
} | {
    note: string;
};
```

## PluginScreenCapture

*interface*

A screen capture (`api.screenCapture`, since 2.12).

```ts
export interface PluginScreenCapture { … }
```

| member | signature | notes |
|---|---|---|
| `still` | `still(): Promise<PluginScreenStill>` |  |

## PluginUsageProbe

*interface*

A usage probe (`api.usageProbe`, since 1.7): one account's quota as a `UsageReading`.

```ts
export interface PluginUsageProbe { … }
```

| member | signature | notes |
|---|---|---|
| `source` | `source: UsageSourceId` | The reading's id: short, lowercase, `[a-z0-9:_-]` (`USAGE_SOURCE_RE`). Never `claude`. |
| `label` | `label: string` | As drawn on the chip: `"Copilot"`. |
| `backend` | `backend?: string` | The backend id this account belongs to, when there is one (a session header shows its own). |
| `everyMs` | `everyMs?: number` | Poll period while polling is on; default 15 min, never less than 60 s. |
| `probe` | `probe(): Promise<UsageReading \| null>` | A reading, or null when there is nothing to say (the source is then absent). |

## PLUGIN_USAGE_PROBE_TIMEOUT_MS

*const*

How long a usage probe may take before it counts as a failure (its last reading is kept).

```ts
export const PLUGIN_USAGE_PROBE_TIMEOUT_MS = 20000;
```

## PLUGIN_TILE_TIMEOUT_MS

*const*

How long the core waits for a tile's `read()` before the phone is told it did not answer.

```ts
export const PLUGIN_TILE_TIMEOUT_MS = 10000;
```

## PLUGIN_TILE_FRAME_MAX

*const*

The largest frame the core passes on, in bytes before encoding. A bigger one is dropped and the
 phone is told so in words — downscale or re-encode before handing it over.

```ts
export const PLUGIN_TILE_FRAME_MAX = 2000000;
```

## PLUGIN_TILE_LINES_MAX

*const*

At most this many status lines are drawn; each is cut to `PLUGIN_TILE_LINE_MAX` characters.

```ts
export const PLUGIN_TILE_LINES_MAX = 6;
```

## PLUGIN_TILE_LINE_MAX

*const*

```ts
export const PLUGIN_TILE_LINE_MAX = 160;
```

## PLUGIN_TILE_TITLE_MAX

*const*

The tile's title is cut to this many characters.

```ts
export const PLUGIN_TILE_TITLE_MAX = 40;
```

## PLUGIN_TILE_CHOICES_MAX

*const*

At most this many choices are offered on a tile (since 2.14); each label is cut to `PLUGIN_TILE_CHOICE_LABEL_MAX`.

```ts
export const PLUGIN_TILE_CHOICES_MAX = 8;
```

## PLUGIN_TILE_CHOICE_LABEL_MAX

*const*

```ts
export const PLUGIN_TILE_CHOICE_LABEL_MAX = 40;
```

## PLUGIN_TILE_CHOICE_ID_MAX

*const*

A choice's id longer than this is dropped (never cut: a cut id would name something else).

```ts
export const PLUGIN_TILE_CHOICE_ID_MAX = 120;
```

## PLUGIN_TILE_CHOOSE_TIMEOUT_MS

*const*

How long the core waits for a tile's `choose()`.

```ts
export const PLUGIN_TILE_CHOOSE_TIMEOUT_MS = 10000;
```

## PluginTileChoice

*interface*

One thing a tile can show ("emulator-5554", labelled "Pixel_7_API_34"), since 2.14.

```ts
export interface PluginTileChoice { … }
```

| member | signature | notes |
|---|---|---|
| `id` | `id: string` |  |
| `label` | `label: string` |  |

## PLUGIN_TILE_USERS_MAX

*const*

At most this many of a reading's `users` are looked at (since 2.15); the rest are dropped.

```ts
export const PLUGIN_TILE_USERS_MAX = 16;
```

## PluginTileUser

*interface*

One process the plugin believes is using what its tile shows (since 2.15): an OS process id.

```ts
export interface PluginTileUser { … }
```

| member | signature | notes |
|---|---|---|
| `pid` | `pid: number` |  |

## PLUGIN_TILE_HISTORY_MAX_ENTRIES

*const*

Most entries one tile's history keeps; the oldest (by `capturedAt`) goes first. Sized for a plugin
that hands over EVERY frame (owner 2026-12-05: ciqkit keeps each job capture, ~4.6 a second while
recording): about five minutes of that, or a day of 10 s readings that change.

```ts
export const PLUGIN_TILE_HISTORY_MAX_ENTRIES = 1500;
```

## PLUGIN_TILE_HISTORY_MAX_BYTES

*const*

Most bytes of DISTINCT picture files one tile's history keeps (a repeat shares its file).

```ts
export const PLUGIN_TILE_HISTORY_MAX_BYTES = 250000000;
```

## PLUGIN_TILE_HISTORY_MAX_AGE_MS

*const*

An entry not seen for this long (by `lastSeenAt`) is dropped.

```ts
export const PLUGIN_TILE_HISTORY_MAX_AGE_MS = 24 * 60 * 60 * 1000;
```

## PLUGIN_TILE_HISTORY_BATCH_MAX

*const*

Most frames kept from one call of a tile's `history()` (the oldest first; the next call picks up after them).

```ts
export const PLUGIN_TILE_HISTORY_BATCH_MAX = 30;
```

## PLUGIN_TILE_HISTORY_PAGES_MAX

*const*

Most `history()` calls in one pull: a full batch asks again from its newest frame, so a backlog drains in one tick.

```ts
export const PLUGIN_TILE_HISTORY_PAGES_MAX = 20;
```

## PLUGIN_TILE_HISTORY_LABEL_MAX

*const*

A history frame's `label` is trimmed and cut to this many characters.

```ts
export const PLUGIN_TILE_HISTORY_LABEL_MAX = 80;
```

## PLUGIN_TILE_RECORD_DEFAULT_MS

*const*

How often the core reads a tile on its own when `WATERPLANE_TILE_RECORD_MS` is not set.

```ts
export const PLUGIN_TILE_RECORD_DEFAULT_MS = 10000;
```

## PLUGIN_TILE_RECORD_MIN_MS

*const*

The shortest background reading interval the core accepts; a smaller setting is raised to it.

```ts
export const PLUGIN_TILE_RECORD_MIN_MS = 2000;
```

## PLUGIN_TILE_RECORD_IDLE_MS

*const*

After a reading with no picture, the core waits this long before reading on its own again.

```ts
export const PLUGIN_TILE_RECORD_IDLE_MS = 30000;
```

## PLUGIN_TILE_HISTORY_ENTRY_RE

*const*

An entry id: `<capturedAt>-<first 12 hex of the picture's sha256>`. Anything else is refused.

```ts
export const PLUGIN_TILE_HISTORY_ENTRY_RE = /^\d{10,16}-[0-9a-f]{12}$/;
```

## PLUGIN_TILE_ABOUT_MAX

*const*

Each of a picture's `about` facts is trimmed and cut to this many characters.

```ts
export const PLUGIN_TILE_ABOUT_MAX = 120;
```

## PluginTileAbout

*interface*

What a tile's picture is a picture OF (since 2.21): said by the plugin, kept with the picture in the tile's
history, and sent along in words when a person hands the picture to an agent. A field the plugin does not
know for certain is left out, never guessed.

```ts
export interface PluginTileAbout { … }
```

| member | signature | notes |
|---|---|---|
| `app` | `app?: string` | The app on screen ("dev.waterplane.app"). Where only the running one can be known, say that ("HangboardWatch running"). |
| `device` | `device?: string` | The simulated (or real) device: its model, and system when known ("vívoactive 6", "iPhone 18 Pro · iOS 27.0"). |

## PluginTileHistoryFrame

*interface*

One picture a plugin captured ITSELF (since 2.18), handed to the core by `PluginTileDef.history`:
a screen no tile reading sampled (each step of a test job). Cleaned like a tile frame — PNG or
JPEG by signature, at most `PLUGIN_TILE_FRAME_MAX` bytes — plus `capturedAt` (ms since the epoch,
required, not in the future) and an optional `label` (trimmed, no control characters, cut to
`PLUGIN_TILE_HISTORY_LABEL_MAX`; "step 3: settings"). A frame that fails is dropped, never thrown.

```ts
export interface PluginTileHistoryFrame { … }
```

| member | signature | notes |
|---|---|---|
| `mime` | `mime: "image/png" \| "image/jpeg"` |  |
| `bytes` | `bytes: Uint8Array` |  |
| `capturedAt` | `capturedAt: number` |  |
| `label` | `label?: string` |  |
| `about` | `about?: PluginTileAbout` | Since 2.21: the app and the device on it when it was taken. |

## PluginTileHistoryEntry

*interface*

One picture in a tile's history, as `GET /api/plugin-tile/:id/history` lists it (since 2.18).
Fetch its bytes at `GET /api/plugin-tile/:id/history/:entryId`. The same picture seen on several
readings in a row is ONE entry whose `lastSeenAt` moves; a picture that comes back after another
one is a new entry.

```ts
export interface PluginTileHistoryEntry { … }
```

| member | signature | notes |
|---|---|---|
| `id` | `id: string` | `<capturedAt>-<12 hex>` (`PLUGIN_TILE_HISTORY_ENTRY_RE`); stable for the entry's life. |
| `mime` | `mime: "image/png" \| "image/jpeg"` |  |
| `bytes` | `bytes: number` | The picture's size in bytes. |
| `capturedAt` | `capturedAt: number` | When the picture was taken (ms since the epoch). |
| `lastSeenAt` | `lastSeenAt: number` | The last time a reading still showed exactly this picture (ms since the epoch); ≥ `capturedAt`. |
| `label` | `label?: string` | A plugin history frame's own label ("step 3: settings"). Absent on frames from tile readings. |
| `shows` | `shows?: string` | Which of the tile's choices the picture shows (the chosen emulator's label). Absent = the reading named none. |
| `about` | `about?: PluginTileAbout` | The app and the device on it (since 2.21), as the plugin said with the picture. Absent = it said neither. |
| `change` | `change?: number` | How much of the screen changed from the entry before it: the share (0..1) of a coarse brightness grid that moved, measured by the core. Absent = not measured (the oldest entry, a picture the core cannot decode, or one not measured yet). |
| `novel` | `novel?: number` | The share (0..1) of the screen that changed AND shows something that part of the screen has not shown within the last hour, so a ticking clock or a looping animation does not count after its first round. Absent = not measured, as for `change`. |

## PluginTileHistoryAnswer

*type*

What `GET /api/plugin-tile/:id/history` answers (since 2.18). Kept by the core on disk
(`<state dir>/tile-history/<id>/`), at most `PLUGIN_TILE_HISTORY_MAX_ENTRIES` entries,
`PLUGIN_TILE_HISTORY_MAX_BYTES` of files and `PLUGIN_TILE_HISTORY_MAX_AGE_MS` old; deleted when the
tile is switched off on its last repo. `ok:false` is a sentence (no such plugin).

```ts
export type PluginTileHistoryAnswer = {
    ok: true;
    entries: PluginTileHistoryEntry[];
    recording: {
        everyMs: number;
    } | null;
} | {
    ok: false;
    error: string;
};
```

## PluginTileUsedBy

*interface*

A waterplane session using what a tile shows (since 2.15), as the PHONE is told it: the session's id
and the name its tab wears. Never sent to the plugin.

```ts
export interface PluginTileUsedBy { … }
```

| member | signature | notes |
|---|---|---|
| `sessionId` | `sessionId: string` |  |
| `title` | `title: string` |  |

## PluginTileLine

*interface*

One status line under a tile's picture ("Running: watch-tests · 3 min", "2 queued").

```ts
export interface PluginTileLine { … }
```

| member | signature | notes |
|---|---|---|
| `text` | `text: string` |  |
| `tone` | `tone?: "ok" \| "warn" \| "bad" \| "dim"` | Absent = plain text. |

## PluginTileFrame

*interface*

The picture a tile shows: PNG or JPEG bytes (checked by their signature, not by `mime`).

```ts
export interface PluginTileFrame { … }
```

| member | signature | notes |
|---|---|---|
| `mime` | `mime: "image/png" \| "image/jpeg"` |  |
| `bytes` | `bytes: Uint8Array` |  |
| `capturedAt` | `capturedAt?: number` | When the picture was taken (ms since the epoch). Absent = when `read()` answered. |

## PluginTileReading

*interface*

What a tile's `read()` answers: its status lines, the latest picture or null when there is none,
and an optional note saying why there is no picture ("No emulator is running"). Since 2.18 the core
KEEPS each picture it accepted in the tile's history on disk (`PluginTileHistoryAnswer`: the cleaned
bytes, with the chosen choice's label as `shows` and its `about`) while the tile is on for at least one repo; the
lines, the note and the users are kept nowhere. Never the outbox.

```ts
export interface PluginTileReading { … }
```

| member | signature | notes |
|---|---|---|
| `lines` | `lines: PluginTileLine[]` |  |
| `frame` | `frame?: PluginTileFrame \| null` |  |
| `note` | `note?: string` |  |
| `choices` | `choices?: PluginTileChoice[]` | Since 2.14: the things this tile could show instead (one per running emulator), drawn as a row a person taps to pick one. Offered to the phone only when there are 2 or more and the tile has `choose`. At most `PLUGIN_TILE_CHOICES_MAX`; a choice with no usable id, or a repeated id, is dropped. |
| `chosen` | `chosen?: string` | Since 2.14: the id of the choice shown now. One that is not among `choices` is dropped. |
| `users` | `users?: PluginTileUser[]` | Since 2.15: the processes the plugin believes are using what the tile shows NOW (the test runner on the emulator, the `flutter run` holding it), as OS pids. The core walks each one up its parent processes to a live waterplane session and tells the phone that session's name ("Used by fix the tests"); a pid under no session is dropped, and so is a non-integer or a pid of 1 or less. The pids never reach the phone, and the plugin is never told which sessions they were. At most `PLUGIN_TILE_USERS_MAX` are looked at. Absent or empty = nobody named. A 2.14 host ignores it. |
| `about` | `about?: PluginTileAbout` | Since 2.21: the app and the device the `frame` shows. A 2.20 host ignores it. |

## PluginTileDef

*interface*

A picture tile on the phone's main view (`api.tile`, since 2.13). The core draws it — the plugin
ships no UI: the title, the picture (a tap enlarges it), the lines, a refresh button and the
phone's own "auto-update every 2 s" switch (off by default, per phone). `read()` runs when a phone
asks (a person's refresh tap, the tile's first showing in an app run, or that switch while on and the
tile is on screen) AND, since 2.18, on the core's own timer while the tile is on for at least one
repo, whether or not any phone watches (`WATERPLANE_TILE_RECORD_MS`, default
`PLUGIN_TILE_RECORD_DEFAULT_MS`; `PLUGIN_TILE_RECORD_IDLE_MS` after a reading with no picture), so
its pictures land in the tile's history. Concurrent asks still share one call.

```ts
export interface PluginTileDef { … }
```

| member | signature | notes |
|---|---|---|
| `title` | `title: string` | The tile's name ("Garmin simulator"). Cut to `PLUGIN_TILE_TITLE_MAX`. |
| `actions` | `actions?: string[]` | Ids of this plugin's manifest `actions` with `scope: "global"`, drawn as buttons beside the enlarged picture — a person's tap, the same `plugin.action` as in Settings. An id that is not such an action makes `api.tile` throw. Absent = none. |
| `read` | `read(): Promise<PluginTileReading>` | One reading. A throw, or no answer within `PLUGIN_TILE_TIMEOUT_MS`, reaches the phone as a sentence. |
| `choose` | `choose?(id: string): Promise<void>` | Since 2.14: a person tapped one of the last reading's `choices` (`POST /api/plugin-tile/:id/choose`). Called only with an id the plugin itself offered; the phone reads again afterwards. A throw, or no answer within `PLUGIN_TILE_CHOOSE_TIMEOUT_MS`, reaches the phone as a sentence. Only a person's tap calls it — never an agent, a tool or the core on its own. Absent = no choices are drawn. |
| `history` | `history?(since: number): Promise<PluginTileHistoryFrame[]>` | Since 2.18: pictures the plugin captured ITSELF strictly after `since` (ms since the epoch; 0 the first time), oldest first — screens no reading sampled, e.g. each step of a test job. The core asks after each of its own readings and after a phone's, with the newest `capturedAt` it already took from this method, keeps at most `PLUGIN_TILE_HISTORY_BATCH_MAX` per call (the oldest; the next call continues after them) and files them in the tile's history by `capturedAt`, cleaned like a tile frame (`PluginTileHistoryFrame`). A throw, or no answer within `PLUGIN_TILE_TIMEOUT_MS`, is skipped: nothing kept, no status line. Absent = no such pictures. A 2.17 host never calls it. |

## PluginTileView

*interface*

What `PluginView.tile` says about a running plugin's tile.

```ts
export interface PluginTileView { … }
```

| member | signature | notes |
|---|---|---|
| `title` | `title: string` |  |
| `actions` | `actions: string[]` | The global action ids to draw beside the enlarged picture (already checked against the manifest). |
| `repos` | `repos?: string[]` | The repos whose card shows this tile: main-checkout worktree paths, as the host lists them (`RepoTarget.worktreePath`). Set only by a person's switch on that repo's set-up page (`POST /api/plugin-tile/:id/repo`), kept by the host, never by the plugin. Empty = shown nowhere. Optional on the wire: a host from before this field sends none, and the phone updates first (OTA) — absent reads as empty. A required field here crashed the phone at start (2026-11-30). |

## PluginTileRepoSet

*interface*

`POST /api/plugin-tile/:id/repo`'s body: show (`on`) or hide this plugin's tile on one repo's card.

```ts
export interface PluginTileRepoSet { … }
```

| member | signature | notes |
|---|---|---|
| `repo` | `repo: string` |  |
| `on` | `on: boolean` |  |

## PluginTileChoose

*interface*

`POST /api/plugin-tile/:id/choose`'s body (since 2.14): the id of one of the choices the last reading offered.

```ts
export interface PluginTileChoose { … }
```

| member | signature | notes |
|---|---|---|
| `choice` | `choice: string` |  |

## PluginTileAnswer

*type*

What `POST /api/plugin-tile/:id` answers the phone. `frame.data` is the picture as base64;
`bytes` its decoded size (the phone may say what a refresh costs). `ok:false` is a sentence —
no such plugin, switched off, no tile, a throw or a timeout.

```ts
export type PluginTileAnswer = {
    ok: true;
    at: number;
    lines: PluginTileLine[];
    frame: {
        mime: "image/png" | "image/jpeg";
        data: string;
        bytes: number;
        capturedAt: number;
    } | null;
    note?: string;
    choices?: PluginTileChoice[];
    chosen?: string;
    usedBy?: PluginTileUsedBy[];
    about?: PluginTileAbout;
} | {
    ok: false;
    error: string;
};
```

## PluginLaunchRequest

*interface*

What `prepare` is handed. `hookPort` is the daemon's loopback port.

```ts
export interface PluginLaunchRequest { … }
```

| member | signature | notes |
|---|---|---|
| `resumeMode` | `readonly resumeMode?: "continue" \| "pick" \| "fork"` |  |
| `resumeSessionId` | `readonly resumeSessionId?: string` |  |
| `launch` | `readonly launch: LaunchOpts` |  |
| `hookPort` | `readonly hookPort: number` |  |
| `cwd` | `readonly cwd: string` | The session's working directory (realpath) and the host's own id for it (2.0: always set). |
| `hostSessionId` | `readonly hostSessionId: string` |  |
| `forkAtTurn` | `readonly forkAtTurn?: string` | Fork `resumeSessionId` AT this turn — only reaches a backend with `forkVia: "server"`. |
| `instructions` | `readonly instructions: string` | The core's repo-facing text (`reposkilltext.ts`), the ONE text every agent is told: the outbox, the inbox, builds, screenshots. The plan says how it reached the CLI (`instructionsVia`): e.g. `files: [{ path: "session:instructions/AGENTS.md", content: req.instructions }]` plus an `env` value `"session:instructions"`, which the host resolves to that directory's absolute path (`"env-file"`). |
| `askRules` | `readonly askRules: readonly string[]` | Ask rules already cut for this repo (`shared/askrules.ts`); the plan says how they hold (`askRulesVia`). |

## InstructionsVia

*type*

How the core's `instructions` reached the CLI; `"none"` is published so the phone can say so.

```ts
export type InstructionsVia = "plugin-dir" | "env-file" | "config" | "flag" | "none";
```

## AskRulesVia

*type*

How the ask rules hold: the CLI's own policy, the host's answer gate on dialogs, or not at all.

```ts
export type AskRulesVia = "native" | "gate" | "none";
```

## PluginLaunchPlan

*interface*

What `prepare` answers. `sessionId` is CLAUDE's conversation uuid only (a
reader turns it into a path under claude's projects dir); any other CLI's id
rides on `backendSessionId`, and only when the launch KNOWS it. `env` is
merged after `spawnEnv` into the pane's environment.

```ts
export interface PluginLaunchPlan { … }
```

| member | signature | notes |
|---|---|---|
| `args` | `readonly args: string[]` |  |
| `sessionId` | `readonly sessionId?: string` |  |
| `backendSessionId` | `readonly backendSessionId?: string` |  |
| `createsRecord` | `readonly createsRecord?: boolean` |  |
| `env` | `readonly env?: Readonly<Record<string, string>>` |  |
| `dropEnv` | `readonly dropEnv?: readonly string[]` | Variables the pane must NOT inherit from the daemon: exact names, or `*_SUFFIX` (2.0). |
| `exec` | `readonly exec?: string` | Spawn THIS program in the PTY instead of `bin()` (absolute path), `args` as its argv — e.g. a POSIX `sh` that waits for the backend's own server, then `exec`s the CLI. |
| `instructionsVia` | `readonly instructionsVia: InstructionsVia` |  |
| `askRulesVia` | `readonly askRulesVia: AskRulesVia` |  |
| `files` | `readonly files?: readonly { path: string; content: string; mode?: number; }[]` | Written by the HOST before spawn. `session:<name>` ⇒ `<state dir>/launch/<hostSessionId>/<name>`; an absolute path is refused unless inside the plugin's `dataDir` (realpath). Never the repo, never `~/.<cli>`. In an `env` value, an item (comma-separated) spelled `session:<name>` is replaced by that path, so a variable can name a launch file or directory; any other item is passed as written. |

## Provider

*type*

One way a fact can be answered, in the order the host asks (`facts`):
 - `{source: true}` — ask `sources.<fact>` (re-read per call; a getter may switch it off);
 - `{screen}` — a NAMED screen reader: core's (below) or one `api.screenReader` contributed;
 - `{store}` — a NAMED store reader: core's `claude-jsonl`, or one `api.storeReader` contributed.
A provider answering null passes to the next; an empty walk is ABSENT, never a guess.

```ts
export type Provider = {
    source: true;
} | {
    screen: string;
} | {
    store: string;
};
```

## FactName

*type*

```ts
export type FactName = "turns" | "dialogs" | "questions" | "plan" | "delivery" | "transcript" | "context" | "tokens" | "usage" | "agents" | "conversations" | "asking" | "limits" | "mode" | "commands" | "skills";
```

## FACT_NAMES

*const*

```ts
export const FACT_NAMES: readonly FactName[] = ["turns", "dialogs", "questions", "plan", "delivery", "transcript",
    "context", "tokens", "usage", "agents", "conversations", "asking", "limits", "mode", "commands", "skills"];
```

## BackendFacts

*type*

The providers per fact. A fact left out has none — ABSENT. Core names per fact (the host
refuses any other at registration, naming the ones it has):
 turns: screen `silence` · dialogs: screen `claude-numbered` (+ contributed screen readers) ·
 questions / asking: screen `question-ts` · plan: screen `planbox` · context: screen
 `context-meter` · limits: screen `limit-ts` · usage: screen `usage-probe` · transcript /
 context / conversations / tokens: store `claude-jsonl` (+ contributed store readers) ·
 agents: store `claude-agents`. `skills`: store `claude-settings` (the skills and plugins switch).
 `delivery`, `mode` and `commands` (2.2) take `{source:true}` only.

```ts
export type BackendFacts = Partial<Record<FactName, readonly Provider[]>>;
```

## BackendCapsV2

*interface*

Facts about the BINARY — what it accepts, never which reader answers what (that is `facts`).

```ts
export interface BackendCapsV2 { … }
```

| member | signature | notes |
|---|---|---|
| `turns` | `turns: boolean` | False = a plain shell: no turns, no idle ping, no model-made tab name. |
| `slash` | `slash: "claude" \| "own" \| "none"` | Whose slash-command vocabulary the composer speaks. |
| `effort` | `effort?: readonly string[]` | The reasoning-effort ladder the binary accepts, in order; absent = no knob. Measured, never guessed. |
| `permissionModes` | `permissionModes: readonly PermissionMode[]` | The permission modes it accepts, in the order offered; empty = no such concept. |
| `launchModes` | `launchModes?: readonly PermissionMode[]` | 2.2: the subset of `permissionModes` a session can START in; absent = all of them. Non-empty, each mode once. Narrowing it refuses a stored launch (backlog, schedule, intent, fork, limit relaunch) whose mode falls outside, in words at create. |
| `modeWords` | `modeWords?: ModeWords` | 2.20: a mode's name and one line about it in this CLI's own words, where claude's would be untrue. |
| `spendUnit` | `spendUnit?: string` | 2.3: the backend's own spend unit as a person reads it (`"AI credits"`), when its bill is not tokens or dollars — the unit a `native` session budget is capped in. It must be the exact `unit` its `tokens.session` reading states in `native` (a different name reads "not stated", never compared). Trimmed, 1–32 chars; absent = no native unit. |
| `remoteControl` | `remoteControl: boolean` | It accepts a remote-control flag. |
