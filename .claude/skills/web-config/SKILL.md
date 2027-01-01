---
name: web-config
description: "waterplane phone client — settings, hosts, models and sign-in (packages/web/src): SettingsKit.tsx + settingsIndex.ts and the steps for adding a setting (prefs.ts), settings.ts/settingsPush.ts sync and adopt, hosts.ts + hostBoot.ts (several desktops; pairing: pqKem.ts), lanLink.ts, LinkActions.tsx, ShellLinksBar.tsx, LocalRtBar.tsx, ModelField.tsx + LaunchAskSheet.tsx, backendCaps.ts, BillingSettings.tsx, askRules.ts. Load BEFORE adding a setting, changing how preferences sync, switching or pairing a desktop, touching sign-in, the local runner strip, the model picker, billing caps, ask rules or a backend capability — an optional cap on the wire means INHERIT, never off."
---

# waterplane web — settings, models and backends

How this app is configured and what it is allowed to launch: the Settings screen and its sync, sign-in, the local runner, model and backend choice, and the health readout. Router: `web`. Reasoning: [web.md](../../../docs/notes/web.md).

- `features/cliHealth/CliHealthChip.tsx` + `features/cliHealth/CliHealthSettings.tsx` + `src/CliHealthSheet.tsx` — the health board's readout: one row per signal, and **nothing is
  re-derived** — verdict, sentence, order and prose all come from `@waterplane/shared`. **The unprompted
  mark is the feature**: an amber/red chip in the launcher TOPBAR (not beside "N blocked", whose
  section is absent exactly when a broken heuristic matters), plus one toast when an arriving rollup
  is WORSE than the last seen. `healthy` and `unknown` render nothing.
- `PluginsSettings.tsx` (`features/plugins`, with its session-menu group and the decision log; manager and updates: `features/plugins/README.md` — the `updates` overlay opens on exactly the due rows, "n of N") —
  plugin UI per CLAUDE.md (`local/extension-boundary`); a plugin without it DECLARES fields, actions, toggles, a badge and a status
  line (`shared/plugin.ts`) and these draw them with the app's own controls. A plugin's fields NEST (no `id`) inside the one catalogued row `plugins`. `plugin.set` carries ONLY
  the changed key; a typed number out of range is refused in words (`parseFieldInput`), never
  clamped; a refusal (`plugin.error`) and a load error are shown VERBATIM; env is set/unset, never a
  value. The "let <name> answer" switch is CORE's, default off, and always says that core still
  refuses permission/plan/trust/destructive boxes. A toggle flipped back to its default is sent as
  `null`. The decision log's source chips are filters that say "n of N" (`cutDecisions`).
- `SettingsKit.tsx` + `settingsIndex.ts` — **the Settings screen: one component per KIND of
  decision, and a catalogue of what is on it** (why: [web.md](../../../docs/notes/web/config.md#moved-out-of-skill-web-config-2026-10-17)). **An ACTION is never a bare `.key`** — it would be
  pixel-identical to a switch that is off. `SetSwitch` (label left, `on`/`off` pinned RIGHT, whole row
  the target) · `SetChoice` (chips, never a `<select>` — a drop-down hides the alternatives) · `SetPick`
  (the ONE place a `<select>` is right: a long or open list) · `SetMulti` (SEVERAL of a closed set —
  chips that latch; what an empty pick falls back to is in the NOTE, never a dimmed chip) ·
  `SetStepper` (absent at the ends) · `SetSlider` (always with its readout) · `SetCustom` (a body no
  kind fits; still a catalogued row) · `SetAction` (**never wears the accent** — that colour means
  *on* — and a chevron ONLY when it opens another screen). `disabled` is gone: `cant` draws the REASON
  where the button was (`Unavailable.tsx`), `busy` is a running verb in its own glyph. **`SetNote`
  folds all but one line** into `hint-more`; **`SetWarn` never folds** — an absence and a warning are
  what must be read unasked. `SetLine` is the uncounted `.set-row` layout line inside a sheet (no id, never a row);
  `SetNote as/className` for the line notes. **Search is `settingsIndex.ts`** — keywords carry the words the LABELS do
  not; its matching rules (AND, substring, no group keywords, group title matches) are pinned by
  `settingsIndex.test.mjs`. **A group never skips rendering its rows**; only the SECTION hides (`gone`,
  exact and `:has()`-free, plus a `:has()` rule for a group whose every row is absent). **The counts
  are the RENDER's, never the catalogue's length**: rows push their ids into a tally, and
  `SetFilterBar` is drawn LAST and floated up with `order: -1` so it reads this pass rather than
  trailing a `useEffect`. Screen ⇄ catalogue ⇄ manifest group agreement is `settingsIndex.test.mjs`'s.
  The screen is SEVEN groups (`SETTING_GROUPS`; their ORDER is `core/settings/SettingsSheet.tsx`'s); the three always-on strips live in Appearance.
  **`local-sessions`** (*local model sessions at once*: desktop default · 1 · 2 · 3 · no limit) writes the synced `LOCAL_SESSIONS_KEY` (`localSessionsSetting`, `""` deletes the key ⇒ the desktop's `WATERPLANE_LOCAL_SESSIONS`, else 1); the host's `localslot.ts` reads it.
- `core/prefs.ts` —
  **adding a setting** (`prefStore.ts` is the machinery, `core/settings/SettingsGroups.tsx` holds the rows): 1 register the key in `storage.ts` (`LS`, plus its `host`/`device` class — the record is typed over every key); 2 if synced, the allow-list `SYNCED_SETTING_KEYS` in shared `settings.ts`; 3 a `core/prefs.ts` entry (`usePref` in a component, `prefRef(k).current` in a long-lived callback, `setPref` to write; a synced key's pref lists it in `keys` so an adopted copy re-reads it); 4 a row — `SettingsGroups.tsx` holds the bodies of the three device-preference groups, the `<SetGroup>` tags and their ORDER are `SettingsSheet.tsx`'s — with the right `Set*` kind; 5 its id in `settingsIndex.ts` (`settingsIndex.test.mjs` fails on a row the catalogue lacks); 6 optionally a `HintChip`. A default is never written back. `resetKeys.ts` holds the two lists a RESET reads: "reset UI settings" forgets device keys only, never a store of words or a synced choice (`storage.test.mjs` holds it to that).
- `settings.ts` / `hostUrl.ts` / `hints.ts` + `settingsPush.ts` — three places where a rule is enforced by **patching a
  global** rather than a helper call sites must remember. All three fail silently otherwise, weeks
  later, on the device you aren't holding. Keep it that way. **`AdoptGuard` may RETURN the string to
  write** — the pad (and the shared tab-open history, `LS.tabOpensShared`) are the keys that do; the pad merges on adopt; a merge that produced something the
  host lacks is re-stamped STRICTLY newer (`ts + 1` at least: equal loses, and a skewed clock must
  not park it) and pushed, which is what makes the exchange converge in two round trips.
  **Both pushes are `settingsPush.ts`'s rules, node-tested** (this file patches a global and cannot
  be imported without a browser): a merge pushes only when the WRITE actually LANDED
  (`repushAfterAdopt` — quota throws, and the push reads the store BACK, so a refused write went up
  as the older copy under a newer stamp), and a device that is AHEAD merges the host's copy in
  before it pushes (`aheadValue` — ahead is not complete, and for a list "wins" means the other
  device's notes leave the host).
- `hosts.ts` + `hostBoot.ts` —
  several desktops, one phone (Android shell only). `hostBoot.ts` runs `runBrandMigration()` (`boot/brandMigrate.ts`) before `bootHosts` (after `installDemoWorld`; skipped in the demo) — a renamed localStorage key is COPIED, never moved, and never over a key the new prefix already has; `idb.ts` awaits `copyLegacyStores()` before opening. One host ACTIVE
  (bare keys), every other PARKED under `waterplane.h.<id>.`; a switch is two phases split by a reload,
  and `hostBoot.ts` is deliberately the FIRST import of `main.tsx` so the park/restore runs before
  any module reads a host key. Removing a host never deletes its words (`waterplane.hostsGone`). Screens:
  `features/hosts/` — read its own README first. **Another desktop's waiting cards** (`GET /api/attention`,
  polled while visible): the ONE cross-origin call, its token is that host's PARKED one and only to its
  saved tailnet origin (`bearerForSaved` — never LAN, never another origin); a stale read shows no
  number; a tap switches, nothing switches by itself. Reasoning: [web.md](../../../docs/notes/web.md).
- `pqKem.ts` —
  pairing and keys (with `nativeKeystore.ts` and `PairForm.tsx`): ML-KEM-768, generic, hybridised with ECDH by the CALLER; WebCrypto when the WebView has it, else `@noble/post-quantum` — the lazy `noble` file, in the shell's bundle (on the phone with the link gone); the private half never leaves the closure. `nativeKeystore.ts` is the biometric Keystore key (wrap/unwrap bytes, generic; `unavailable` in a browser or an older APK). Screens: `features/hosts/` (its README). **Pairing by code** (`pairPake.ts`, `pairRedeem.ts`, `pairNative.ts`): **PAKE first on any address** (`pairStep`); a PROTECTED address may go on to redeem with no question, a plain one never does on a typed refusal, and only a 404/401 at `start` gets the one `Confirm` (never under `s=1`, never at `finish`). Nothing an unsealed reply SAYS reaches the screen on a plain address. A code is marked (`markCodePlain`, a hash, for a code's life) BEFORE it leaves plain, and is never used again. `storeRedeemed` is Rule 1; `storeSealed` adds what a seal proves but still takes the address from `asked.base`, and at a row's own `lan.base` keeps the row's `base`; a vouched proxy's row takes no TLS pin (`isProxyBase`, one check with `welcomePinPlan`; `pinSealed` follows the row); `pairedNoRoute` is the receipt when Tailscale is off and the ladder will not take the row, and changes no setting; `sealedAsk` is the second question; which row a seal is for goes by the LAN secret (`sameDesktop`), never by the id alone, and a `box` names the old token by its hash (`pairBox`), which ends at the new one's first use, never at the seal. **A TLS pin is keyed by the ROW id, the update key by the desktop's `hostId`** (`pinSealed`). `bearerFor` refuses `pake/*`.
- `shellNet.ts` + `deviceToken.ts` + `lanRoute.ts` + `lanLink.ts` — the LAN auto-route: which
  network the phone is on (the Android `ShellNet` plugin's page half), this phone's device token for
  the active host, the pure gate ladder (SSID → token → identity → probe → HMAC), and the runtime
  that wires it to the socket and falls back to the tailnet on any LAN failure. **`tokenWithheld`**: on an
  enforcing shell, on a pinned row whose address reads plain now and on any tailnet address with `tailnet === false`, pinned or not
  (a plain LAN address on an unpinned row is the opt-in and still sends it), the device token stays on the phone on
  every carrier (transport patch, socket, attention poll, peers, a plain redeem), and what answers such a dial
  can never drop it: the patch does not watch it, the socket reads `authRequired` as a failed dial (no gate, no
  pause), `rejectToken` checks too. **The first reading is owed** (`seedRouteNet`, a shell with `ShellTls` and `ShellNet`): until it
  lands, or for 8 s, the token reads it as off and what a `welcome` teaches waits (`whenNetRead`), judged on the dial it came on. Reasoning: [web.md](../../../docs/notes/web.md).
- `tokenVault.ts` + `tokenSealWords.ts` — the sealed sign-ins' pure halves (the prompts and Keystore calls are `features/appLock`'s; its README has the cold-start table). `tokenVault.ts`: which keys hold a device token, and the seal/unseal write order that every cut-off prefix survives (seal: blob, read back, flag, THEN delete plaintext; unseal: plaintext back, flag off, THEN the blob). Plaintext is deleted only for ids the blob lists, so a passive token or a stray bare one may stay plaintext: no wording may say every copy is gone. AAD is the constant `"tokens"`; the Keystore key stays on unseal. **The LAN identity is sealed with its token** (plaintext field `lan`, blob list `lan`, both ignored by an older build): `deviceToken.ts` `lanIdentity()`/`setLanIdentity`/`dropLanIdentity` are the only access, and sealed it is never written to a key (one read over the tailnet stays in memory until the next re-wrap). `tokenSealWords.ts`: every sentence of the row, confirm card and receipts, and `sealRowCant`; it states the trade-off per desktop and never claims a fingerprint change for a PIN key.
- `HintChip.tsx` — the VISIBLE half of `hints.ts`: a `?` that opens the same card the long press
  does, from the same catalog, with the same text. Long press suits a toolbar of icons, not a screen of
  TERMS. It carries the id on
  `data-hint` as well as in the handler so the press route still works on the chip itself, and
  renders **nothing** for an id with no entry — never a dead tap. `packages/shared/test/hints.test.mjs` scans
  `<HintChip id="…">` and the `hint="…"` prop components hand down to one, because a bare
  `data-hint={id}` tells that scan nothing.
- `LinkActions.tsx` + `openExternal.ts` — signing in from a phone: *open*, *copy*, *paste code*, plus a
  disclosure holding the URL in one piece; ONE widget for claude's sign-in card (`core/session/BlockBar.tsx`, which also
  holds the `/login` card and the net-retry line, picked by `blockOf` kind) and a shell's links. **The code goes in on the RAW, undurable path** (a login
  starts no turn, so the verified path would press Return into whatever came next).
  **Non-`http(s)` is refused** — screen-scraped text is not a link.
- `ShellLinksBar.tsx` + `shellLinks.ts` + `features/shellLogins/` — **a shell session's sign-in card**
  (`BlockBar`'s auth card stays claude's; both draw `LinkActions`). **A link with a `user@` part is never offered to open** — it can disguise the real site — only copy, with the sentence why (`shellLinks.ts` `SUSPICIOUS_LINK`). Links the host read off the screen or a `$BROWSER` call
  (`SessionInfo.links`): *open*, *copy*, a *copy code* button, *paste code* only while `awaitingCode`
  (RAW path, as the claude card). A `local` link is a SENTENCE, never an Open button. `shellLinks.ts` is
  the pure wording. NOT `shellLink.ts` (the Android background link, `web-files`). The logins sheet
  inserts a command into compose, never sends it, and flags flows that redirect to localhost.
- `LocalRtBar.tsx` + `localRt.ts` + `sysStat.ts` —
  **the local runner as a strip**, the link store's shape: one store, one writer, **observes and never
  steers**. **FIVE states worded apart, never collapsed** (holding · up-and-holding-nothing ·
  did-not-answer · polling-off-here · this-desktop-never-answered); **misses DRAWN never averaged or
  bridged**; **ring is MEMORY-ONLY**, only the last sample persists so an offline open says its age.
  **THREE modes** (`off`/`while a model is loaded`/`always on`): `always` is its OWN choice, not a
  stronger `auto` (a bar that hides for both can only report good news); auto LINGERS past an eviction;
  the row SAYS auto still polls. **Strip the provider prefix at the FIRST `/`** or the resident model
  looks absent and the pressure note lies. The pressure note is a SENTENCE, never a block.
  **Tokens/sec is the runner's own (`LoadedModel.speed`) or absent.** `sysStat.ts` is the DESKTOP half of the sheet
  (`host/sysstat.ts` measures it): **the memory bar always adds up to the machine** — slices against
  the total, remainder as one explicit *available*, an overshoot CLAMPED; **a slice nobody measured is
  not drawn**; the caption **leads with AVAILABLE and still names FREE** with one wording per
  `source`; **CPU busy and the load average are BOTH drawn and worded apart** (the first sample of a
  watch has no delta and falls back to load); **process rows are a FOLD** (`23 processes`, never a
  pid) with `rssSumText` saying the column overlaps; the slow readers **say their age** (`slowAgeSec`);
  an absent temperature is a SENTENCE naming the helper, never a blank. `sysStat.test.mjs`.
- `features/tools/DeskHistory.tsx` + `deskHistoryLogic.ts`, `LocalModelsCharts.tsx` + `localModelsLogic.ts` — the desktop's own record as charts (`/api/host/machine`, R-desktop-034, R-local-models-008), drawn with kit `chart/time/` ([charts-architecture.md](../../../docs/notes/charts-architecture.md)). One `SpanBar` per screen: `LocalModelsCharts` takes the desktop screen's view and draws its own bar only in its cut and in VS Code. A desktop with no record (404) or with it switched off (503) gets the live readings and a sentence. `usedMax`/`cpuFullMs` are optional: absent = that clause is left out, never guessed from averages.
- `features/appLock/` + `appLock.ts` — the optional app lock and its Settings › Connection row (`AppLockSettings.tsx`, native shell only). **It fails closed**: only `keyInvalidated`/`noKey`/`badInput`, or `noHardware`/`noneEnrolled` confirmed by a FRESH status read, open the app and switch it off; `failed` and anything unknown stay at any count (no counter). The pref is written only AFTER the sheet passes; a row that cannot turn on says why via `lockRowCant`, a lock that is on always shows its switch. README there lists the residuals.
- `hostedAck.ts` + `HostedAckSheet.tsx` — **one acknowledgement before the FIRST hosted launch**, per
  device, resettable. **UNKNOWN IS NEVER FOLDED INTO HOSTED** — only an explicit `where === "hosted"`
  gates; no frame, claude, absent backend, no model named, `"local"`, an unnamed id and a newer
  host's invented verdict are ALL false, or the notice fires before every local launch and trains
  people to tap through it. Residual STATED not closed (a hosted model via the backend's own unnamed
  default slips it). Client-side — **the host never refuses a spawn over it**. Hangs off
  `askLaunchFirst`; `createOp.test.mjs` fails BY NAME on a start site that stops handing over its launch.
- `ModelField.tsx` + `LaunchAskSheet.tsx` + `LaunchPicker.tsx` — **choosing a model, and choosing WHEN to be asked.**
  (The live session's switch is `core/session/ModelWheel.tsx`, a typed id included: `planPick` types `/model` and `/effort` through the queue where the backend has them, `launch.relaunch` only where not; the sheet is chosen by backend caps.)
  `LaunchPicker` is the backend/wheel/effort/version set, ONCE: the ask and the fan-out's sweep row
  both draw it; the caller owns the pick and what is remembered. `ModelField` is the one model
  control before a session exists (new-session defaults + the ask): ONE drop-down with *Aliases* and
  *Versions*, the typed field only for a genuinely empty catalogue, and **a stored id the catalogue
  does not name shown as ITSELF** (a `<select>` whose value matches no option renders as the first,
  reading back as "default"). `LaunchAskSheet` is `waterplane.launchAsk` (synced, **off by default**):
  a fresh open stops and asks backend + model, starting from the defaults. **The answer is for that
  launch only** — it never writes the defaults back — **but it IS remembered**: `LS.launchLast` (per
  DESKTOP — class `host` in `storage.ts`, parked on a host switch — not synced) holds the last answered
  pair and `launchAskStart` starts the controls on it, dropping it **as a pair** when the backend is
  one this host does not describe. Its controls are **`.set-row`, never a bare `<label>`**.
  **Never on a resume and never over a caller that already decided** (`shouldAskLaunch`, pure
  and tested). **Nothing is queued while it is up**, so closing starts nothing and the overlay is
  deliberately not reload-restored. **The gate is EVERY fresh start's, not `openCwd`'s**: one helper
  (`askLaunchFirst`), callers hand over the rest of their own tap; `createOp.test.mjs` fails by name
  on a fourth start site. Fan-out is out of scope: a sweep is ONE decision over N repos.
- **`ModelField` groups by WHERE a model runs** (`modelGroups`/`showWhereFilter`, `BackendInfo.models.where`):
  chips *On this desktop · 2* / *Hosted · 28*, **the count IS the filter**, **local FIRST** (that is a
  recommendation), one `<optgroup>` per place, and a sentence saying a hosted model needs the tunnel
  and may bill. **`unknown` is a real third group, NEVER folded into hosted** — that is why the wire
  field is a map and not a boolean. **No map ⇒ one group ⇒ the picker it has always been** (claude,
  and any older host). A filter with no matching group is dropped, not held; a value filtered out of
  view still SAYS it is set. **A hosted model carries a NON-DISMISSIBLE disclaimer** — drawn when the
  group is open OR the current value is hosted — and it states
  only what waterplane structurally knows: the prompt and every file read into it leave this machine, under
  the OPERATOR's terms. **Never restate a third party's data policy**; the test forbids naming a vendor. **"Free"
  is MEASURED** (`models.zeroCost`, 0/0 from the binary), never inferred from a `-free` name, and an
  unknown price is never drawn as free.
- `backendCaps.ts` — the pure capability slice for a multi-backend host. The wire also states the effort ladder (`caps.efforts`; absent with `effort` true is an older host = claude's), and `questions`/`plan`/`usage`/`agents`/`conversations`, absent where nothing answers — read here: `efforts`, `modes` and `commands` (opt-in, never inherited), `usage`, `launchModes` (absent inherits `permissionModes`); `conversations` in the tools feature's logic; only `questions`/`plan`/`agents` are advertised but unread. `showBackendPicker`
  renders NOTHING when the `backends` hello frame never arrived (old host ⇒ UI pixel-identical),
  and `launchFor()` strips a backend/effort/permissionMode the target cannot satisfy off EVERY
  `session.create`. An absent capability becomes a SENTENCE (`capReason`/`reasonText`,
  `Unavailable.tsx`), never a greyed control and never a 0%. Empty model catalogue ⇒ free-text
  field, never a guessed list — **for claude too: the app carries NO model table** (one catalogue, on the
  host: `claudemodels.ts` + the owner's `models.json`); no `backends` frame yet ⇒ typed field + `freeTextNote`.
  The demo host sends a fixture list in its `backends` frame.
- **`fork` / `resumePick` / `contextSeries` are OPTIONAL on the wire and ABSENT MEANS INHERIT** —
  `fork ?? transcript`, `resumePick ?? transcript`, `contextSeries ?? contextMeter`. Read raw,
  `undefined` is falsy and deletes working controls from every host one version behind, so the
  resolution lives ONLY in `hasCap`/`capReason` and no call site touches `caps.fork` itself —
  enforced by **`local/no-raw-optional-cap`**.
- **A shell is a backend with `kind: "shell"`** (`isShellBackend`, `shellBackend`, `shellQuietLine`):
  not in the picker (`agentBackends`), opened by its own action, and it gets ONE quiet line in
  place of the claude-only strip — never a row of greyed gaps.
  `sessionCants` is the strip as ONE builder: the fork sentence only where a READER EXISTS (with no
  transcript that absence is already said once), and `[]` for claude.
- **A reopen goes through `resumeIdOf`, never one id field** — `claudeSessionId ?? backendSessionId`,
  two fields because the daemon turns the first into a path under `~/.claude/projects`. Same reader for `conversationOpen` and the row `key`; the ended-session
  reopen carries `backend` too or it resumes under the wrong BINARY. **Where a row has no exact id
  the row SAYS so** (`reopenCant` + `CantInline`, `capReason`'s `resumePick` sentence) — on the row
  where the tap is decided, not in the cants strip of the session you land in. Titles say the EFFECT
  (`resumeHint`), never a command the row may not run. `createOp.test.mjs` fails on a site that reads
  either field directly.
- `askRules.ts` —
  ask rules (with `AskRulesHere.tsx`) force a TAP before an irreversible command: the list lives on the desktop (`GET/PUT /api/askrules`, `PUT` bound to the list's `rev` and confirm-gated; host `askrules.ts`). `askRules.ts` is the pure half — every function returns the NEXT whole list for a tap to send, suggested rules are added only by a tap; `AskRulesHere.tsx` writes a per-repo off as `offIn` + the repo's `worktreePath`. A running session keeps the rules it launched with, and the phone never answers a box itself (CLAUDE.md, `answergate.ts`).
- `BillingSettings.tsx` (`features/tokens/`) — billing profile override and the dollar periods + caps form; written with shared `withLimit`/`withoutLimit`. Reasoning: [web.md](../../../docs/notes/web.md).
