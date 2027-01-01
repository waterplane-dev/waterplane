
/**
 * The plugin API's version, semver `MAJOR.MINOR.PATCH`. It versions everything a plugin
 * author builds against: `HostPluginApi`, the manifest (`PluginManifest`), the event
 * payloads, the module shape (`HostPluginModule`) and the backend descriptor
 * (`PluginBackendDef`).
 *
 * **Compatibility rule** (`pluginApiProblem`, run by the loader on every manifest): a
 * plugin declaring `apiVersion` `A.B` loads on a host speaking `X.Y` exactly when
 * `A === X` and `B <= Y`. Anything else is refused with a sentence and the plugin is
 * listed broken (`state: "error"`), never loaded half-way. The patch number is not
 * compared: a plugin cannot depend on one.
 *
 * A bare number (`"apiVersion": 1`, every manifest written before semver) means `1.0`.
 *
 * **What bumps what:**
 * - MAJOR (breaking): removing or renaming anything exported here; changing a member's
 *   type so an existing call no longer compiles or no longer means the same; making an
 *   optional field required, on either side; a manifest field the loader newly REFUSES;
 *   a call that used to succeed now throwing or being refused for input it used to
 *   accept; an event a plugin relied on no longer firing.
 * - MINOR (additive): a new API method, event, manifest field, optional field, backend
 *   cap or reader name. A plugin using one declares the new minor, so an older host
 *   refuses it in words instead of failing at the first call.
 * - PATCH: wording, documentation and fixes that change no shape — nothing a plugin
 *   can observe through types.
 *
 * **2.0** (backend contract v2, `PLUGIN_API_V2_DOC`): `PluginBackendDef` replaces the v1
 * reader caps (`hooks`, `promptBoxes`, `transcript`, `contextMeter`, `usageLimits`,
 * `usageProbe`, `asking`, `forkVia` inside caps) with `facts` — one ordered provider list per
 * fact — and `launchArgs` with an async `prepare`; it adds `measured`. A 1.x manifest that
 * lists `backends` is refused in words; there is no shim. Everything else in 2.0 is additive,
 * so a 1.x plugin that registers NO backend (a reader, a panel, a usage probe) still loads:
 * `V1_LAST_MINOR` is the newest 1.x it may declare.
 *
 * **2.1** (additive): `HostPluginApi.supports` (`dialogKeysThenTyped`), and a source turn's
 * `ended(at)` waits ≤1.5 s for a `sources.context` sample stamped `>= at` — no end-gate hold needed.
 * **2.2** (additive, `docs/plans/backend-parity-v3.md` §7): facts + slots `mode`/`commands`, Tab and
 * Shift+Tab in `SourceKeys`, context `window` + `compactions`, `tokens.session`. 2.1 plugins load as-is.
 * **2.3** (additive, `docs/analysis/backend-parity-v3/c2.md`): `caps.spendUnit` (a native session-budget
 * unit) and `BackendTokensDoc.hourly` (a ledger cut to a period or week window, beside claude's
 * figure). 2.2 plugins load as-is; an older host ignores both.
 * **2.4** (additive, `docs/notes/plugins.md`, "Which session asked"): `HostPluginApi.sessionOf` — the
 * live session a requesting process belongs to (pane + ppid walk, scratchpad, cwd). 2.3 plugins load as-is.
 * **2.5** (additive, `docs/notes/android-apps-architecture.md` P1): `HostPluginApi.repoApps` (core's
 * read-only Android app facts), the manifest field `autoOn` (an in-repo optional extension's default
 * narrowed per desktop by a host probe; a non-string is refused, an unknown name ignored) and
 * `PluginView.auto` (that default and its sentence). 2.4 plugins load as-is.
 * **2.6** (additive): `HostPluginApi.notifyDone(tag)` — a settled `notify({tag})` stops counting as
 * waiting; scoped to the calling plugin's own tags. 2.5 plugins load as-is.
 * **2.7** (additive): `HostPluginApi.notifyDoneExcept(keep)` — a plugin's start settles the notices a
 * previous run left behind, keeping the tags still live; scoped to its own items. 2.6 plugins load as-is.
 * **2.8** (additive): `HostPluginApi.revokeDevice(id)` — an IN-REPO extension revokes one paired device's token;
 * an external plugin's call throws. 2.7 plugins load as-is.
 * **2.9** (additive): `PluginCaller.scope` — `"passive"` when the calling device is a passive (kids')
 * row, so a plugin can refuse an unlocked kid's phone. 2.8 plugins load as-is.
 * **2.10** (additive): `setupFix`'s third argument, `newProject` — the fix is offered as a checkbox when
 * a person creates a project. 2.9 plugins load as-is.
 * **2.11** (additive): `HostPluginApi.optIn` — a plugin answers whether one of core's opt-in offers is
 * already on in a repo (the links extension's). 2.10 plugins load as-is.
 * **2.12** (additive): `HostPluginApi.screenCapture` — a plugin whose helper holds Screen Recording takes
 * the screenshot when the core's own tool is refused (the live desktop's). 2.11 plugins load as-is.
 * **2.13** (additive): `HostPluginApi.tile` and `PluginView.tile` — a picture tile on the phone's main
 * view (a simulator's screen), drawn by the core from a plugin's `read()`, on the card of each repo whose
 * set-up page switched it on (`PluginTileView.repos`, kept by the host). 2.12 plugins load as-is.
 * **2.14** (additive): `PluginTileReading.choices`/`chosen` and `PluginTileDef.choose` — a row on the
 * tile a person taps to pick which one it shows (one of several emulators). A 2.13 host ignores all
 * three, so a 2.13 plugin may offer them without declaring 2.14. 2.13 plugins load as-is.
 * **2.15** (additive): `PluginTileReading.users` (the pids using what a tile shows; the core names the
 * session they run under to the phone as `PluginTileAnswer.usedBy`, never to the plugin) and
 * `PluginActionDef.confirm` (a two-tap confirm on a shut-down or close button). A 2.14 host ignores
 * both, so a 2.14 plugin may carry them without declaring 2.15. 2.14 plugins load as-is.
 * **2.16** (additive): `PluginActionDef.icon` — which of `PLUGIN_ACTION_ICONS` the core draws beside an
 * action's label (`power` for a shut-down, not the play triangle every action had). A 2.15 host ignores
 * it, so a 2.15 plugin may carry it without declaring 2.16. 2.15 plugins load as-is.
 * **2.17** (additive): `HostPluginApi.devicePaired(id)` — an IN-REPO extension asks whether a paired device's
 * ledger row still counts (the android-apps install log hands a device id's rows on only once the paired
 * device that wrote them is gone); an external plugin's call throws. 2.16 plugins load as-is.
 * **2.18** (additive): `PluginTileDef.history(since)` — pictures a plugin captured itself (a test job's
 * screens) handed to the tile's history, which the core now keeps ON DISK and records on its own timer
 * whether or not a phone watches (`PluginTileHistoryAnswer`). A 2.17 host never calls it, so a 2.17
 * plugin may carry it without declaring 2.18. 2.17 plugins load as-is.
 * **2.19** (additive): `PluginSessionMatch.lastPromptBy` (`PromptAuthor`) — who wrote the prompt `sessionOf`
 * hands over, where the host knows for certain. A 2.18 host never sends it, and absent reads as unknown, so a
 * 2.18 plugin may read it without declaring 2.19. 2.18 plugins load as-is.
 * **2.20** (additive): `TurnSource.stop` and `CommandSource.run` (the CLI's own server stops a turn or runs a
 * command, so no key is pressed), `caps.modeWords` (what a mode is called and does in this CLI). A 2.19 host
 * ignores all three. 2.19 plugins load as-is.
 * **2.21** (additive): `PluginTileAbout` on a tile's reading and on its history frames — the app and the device
 * a picture shows, kept with it and sent along when a person annotates it. A 2.20 host ignores it, so a
 * 2.20 plugin may carry it without declaring 2.21. 2.20 plugins load as-is.
 * **2.22** (additive): `HostPluginApi.askModel` — a plugin's cheap one-shot completion: one toolless call
 * on the host's summary model, metered as the plugin, refused in a sentence (halt, route, account, timeout).
 * A plugin calling it declares 2.22, so an older host refuses it in words. 2.21 plugins load as-is.
 * **2.23** (additive): `PluginFileOfferOpts.keep` — an offered file stays until the plugin withdraws it (the
 * phone said it has it) or its TTL, instead of going with its last byte. A 2.22 host ignores it and says
 * "fetched" as before, so a 2.22 plugin may carry it without declaring 2.23. 2.22 plugins load as-is.
 * **2.24** (additive): `PluginAskModelRequest.local` — the question goes to a model server on this desktop
 * (loopback only) instead of the host's summary model, and `HostPluginApi.modelInfo` — who that summary model
 * is, so a plugin can say where a person's words go. A 2.23 host would ignore `local` and ask its own model,
 * so a plugin using either declares 2.24. 2.23 plugins load as-is.
 * **2.25** (additive): `PluginAskModelRequest.sessionId` and `modelInfo(sessionId)` — the assistant a session runs
 * on answers, so an answer written by a local model is not sent to another company to be summed up. A 2.24 host
 * would ignore both and ask its own model, so a plugin using either declares 2.25. 2.24 plugins load as-is.
 * **2.26** (additive): `PluginWorkApi` — what an IN-REPO extension may read of the work on this desktop
 * (`recentWork`, `sessionsNow`, `lastAnswer`), a long text written by Claude (`write`, `writerInfo`) and a call to
 * another in-repo extension (`callPlugin`). An external plugin's call of any of them throws. A 2.25 host has none
 * of them, so an extension using one declares 2.26. 2.25 plugins load as-is.
 * **2.27** (additive): `PluginRepoWork.conversations` — the name and the checkout of each conversation behind `turns`,
 * for a way back to it. A 2.26 host sends none, so an extension using it declares 2.27. 2.26 plugins load as-is.
 * **2.28** (additive): `PluginWriteRequest.onText` — a text handed over while it is written, for a person who waits. A 2.27
 * host never calls it, so an extension using it declares 2.28. 2.27 plugins load as-is.
 * **2.29** (additive): `notify({attention})` — something is wrong and a person should look, with nothing to approve. A 2.28
 * host files it as plain information, which most phones never push, so a plugin relying on it declares 2.29. 2.28 plugins load as-is.
 */
export const PLUGIN_API_VERSION = "2.29.0";

/** Where the 2.0 backend contract is written down; the 1.x refusal names it. */
export const PLUGIN_API_V2_DOC = "docs/plans/backend-contract-v2.md";

/** The last 1.x minor: a 1.0–1.8 plugin with no `backends` in its manifest loads on 2.x. */
export const V1_LAST_MINOR = 8;


/** A parsed `MAJOR.MINOR.PATCH`. */
export interface PluginApiVersion { major: number; minor: number; patch: number }

/** Parse a manifest's `apiVersion`: a semver string (`"1.2"` or `"1.2.3"`) or a bare
 *  non-negative integer (`1` ⇒ `1.0.0`). Anything else ⇒ null. */
export function parsePluginApiVersion(v: unknown): PluginApiVersion | null {
  if (typeof v === "number") return Number.isInteger(v) && v >= 0 ? { major: v, minor: 0, patch: 0 } : null;
  if (typeof v !== "string") return null;
  const m = /^(\d{1,6})\.(\d{1,6})(?:\.(\d{1,6}))?$/.exec(v.trim());
  return m ? { major: Number(m[1]), minor: Number(m[2]), patch: Number(m[3] ?? 0) } : null;
}

/**
 * Why a plugin declaring `declared` cannot load on a host speaking `host`
 * (default: this one), in a sentence — or null when it can. The rule is
 * `PLUGIN_API_VERSION`'s: same major, minor no newer than the host's.
 */
export function pluginApiProblem(declared: unknown, host: string = PLUGIN_API_VERSION, opts: { backends?: boolean } = {}): string | null {
  const h = parsePluginApiVersion(host);
  if (!h) throw new Error(`PLUGIN_API_VERSION ${host} is not semver`);
  const range = `${h.major}.0 up to ${h.major}.${h.minor}`;
  const said = `apiVersion is ${JSON.stringify(declared)}; this daemon speaks ${host}`;
  const d = parsePluginApiVersion(declared);
  if (!d) return `${said}, and loads plugins written for ${range} — "apiVersion" must be a version like "${h.major}.${h.minor}"`;
  // 2.0 broke only the backend descriptor: a 1.x plugin registering no backend is unaffected.
  if (h.major === 2 && d.major === 1 && d.minor <= V1_LAST_MINOR && opts.backends === false) return null;
  if (d.major !== h.major) {
    // A 1.x plugin on a 2.x daemon: v1 is broken, not shimmed — the sentence names where 2.0 is written down.
    const where = d.major < h.major && h.major === 2 ? ` — the 2.0 contract is ${PLUGIN_API_V2_DOC}` : "";
    return `${said}, and loads plugins written for ${range}; ${d.major > h.major ? "this plugin needs a newer daemon" : "this plugin was written for an older API and must be updated"}${where}`;
  }
  if (d.minor > h.minor) return `${said}, and loads plugins written for ${range}; this plugin needs a newer daemon`;
  return null;
}

