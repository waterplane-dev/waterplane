# plugins

### R-plugins-001 · shipped
An extension may contribute setup checks and their fixes through the host API; the checklist shows them at the place the requirements row always sat, and a contributed row's words are the phone half's `setupRows`.
- asked: 2026-09-30 (session: extensions plan agreed that day, id not recorded)
- shipped: 7633825, 8002346

### R-plugins-002 · shipped
An extension may contribute methods (answered over `plugin.call`) and pushes (`plugin.push`, broadcast, only for its own id); a bad event name, non-JSON or a push over 64 KB is refused in words and nothing is sent.
- asked: 2026-09-30 (session: extensions plan agreed that day, id not recorded)
- shipped: 8002346, a900a3d

### R-plugins-003 · shipped
An extension may contribute repo actions (a line in the repo's more menu) and repo chips. A count on a chip is a filter: a tap opens exactly the counted items, and the opened view says what it hides with 'n of N' and a clear button.
- asked: 2026-09-30 (session: extensions plan agreed that day, id not recorded)
- shipped: 8002346, 17574b5

### R-plugins-004 · shipped
An extension's sheets have open ids of the form `feature:<id>/<name>`, never persisted, without editing the core's overlay list.
- asked: 2026-09-30 (session: extensions plan agreed that day, id not recorded)
- shipped: 8002346

### R-plugins-005 · shipped
The gate refuses in words, and nothing happens, when an extension claims a fix id the core owns or another plugin took (the plugin is listed broken), reads a secret file, reads a path outside the repo (a symlink out reads as absent), or makes a call over 64 KB of args, a result over 512 KB or a non-JSON one.
- asked: 2026-09-30 (session: extensions plan agreed that day, id not recorded)
- shipped: 7633825, 87a408d, 8002346

### R-plugins-006 · shipped
A plugin's web half is never loaded lazily: it is built into the bundle and staged with the OTA update, so its sheets exist with the tunnel down. Each contributed sheet, row, chip and action has its own error boundary, and a throw shows the reason instead of taking the app down.
- asked: 2026-09-30 (session: extensions plan agreed that day, id not recorded)
- shipped: 8002346, 17574b5

### R-plugins-007 · shipped
Handing work to the agent is the backlog add, never a side door: the item waits for a tap unless the plugin says fire. A `key` makes it at-most-once in the store, and it never types into a session directly.
- asked: 2026-09-30 (session: extensions plan agreed that day, id not recorded)
- shipped: 7633825, 87a408d

### R-plugins-008 · shipped
`plugin.call` is a live question, not a queue entry: a doubled frame or a re-sent read runs the handler once, only reads are re-sent after a reconnect, and a write is never replayed. A write that must be at-most-once across a host restart uses the hand-to-agent key. A call pending when the link drops says it may have run.
- asked: 2026-09-30 (session: extensions plan agreed that day, id not recorded)
- shipped: 8002346, a900a3d

### R-plugins-009 · shipped
Extensions import only the SDK and the kit (web) or `@waterplane/shared` and their own folder (host); the core never imports an extension's internals except through the two registries. The boundary is lint-enforced by `local/extension-boundary`.
- asked: 2026-09-30 (session: extensions plan agreed that day, id not recorded)
- shipped: 0a371ac

### R-plugins-010 · shipped
The phone runs plugin UI only as in-repo extensions built into the bundle, never outside the SDK; the invariants (one socket, the queue, the answer gate) are reachable only through it.
- asked: 2026-09-30 (session: extensions plan agreed that day, id not recorded)
- shipped: 0a371ac, 8002346
### R-plugins-011 · shipped
The web app is built from isolated feature folders with one shape, so developers change one folder instead of one large App.tsx.
- asked: 2026-09-24
- shipped: f0de72e, 2fbfbce, 25810bd

### R-plugins-012 · shipped
A plugin mechanism lets users add customizations from outside the waterplane repo.
- asked: 2026-09-27
- shipped: 41585a9

### R-plugins-013 · shipped
A plugin may add a backend (a CLI the launcher spawns) that it declares in its manifest; an undeclared id, a taken id or a reader name this host does not have is refused in words, and switching the plugin off removes the backend so the next create on it is refused in words. Its hooks reach the daemon only over loopback at `/api/plugin/<id>/hook`, where a held response is answered by the phone's tap through the one answer dispatcher, or `{}` when the hold runs out.
- asked: 2026-10-01 (backends design, docs/analysis/backends-design.md §3, WP3a)
- shipped: this change (`plugins/pluginapi.ts` `backend`/`hookSink`/`onHook`, `scripts/e2e-pluginbackend.mjs`), 3943f989 (descriptor v2)

### R-plugins-014 · shipped
A session still running in tmux on a plugin's backend survives a host restart: it is held until that plugin registers the backend and then taken back, and meanwhile listed as a closed, still-alive row that names the plugin it waits for.
- asked: 2026-10-01 (backends design, docs/analysis/backends-design.md §3 "Boot order", WP3a)
- shipped: this change (`sessions/tmux.ts` `parkedLive`)
### R-plugins-015 · shipped
Temperature and fan-speed reading lives in a private plugin, and nothing of it is in the public repository.
- asked: 2026-10-07
- shipped: fa6a3a29

### R-plugins-016 · requested
The vault plugin lives in this repository with its docs beside its code; once its security is trusted it is offered as an experimental public feature.
- asked: 2026-10-11
- note: Owner chose to keep it in-repo and later open it as an experimental public feature.

### R-plugins-017 · requested
Public plugins living in other repos get updates that stay compatible with the core, e.g. reshipped with the core.
- asked: 2026-10-13

### R-plugins-018 · shipped
Users install plugins without touching the desktop.
- asked: 2026-10-13
- shipped: 645751cf, 58a89d29

### R-plugins-019 · requested
Bundled plugins are enabled by default; their links are included but switched off. No copilot, codex or oracle plugins are offered.
- asked: 2026-10-13

### R-plugins-020 · shipped
Plugin authors are asked to tag their repos with the waterplane-plugin GitHub topic, and the README links to the topic search.
- asked: 2026-10-15
- shipped: 677f572a

### R-plugins-021 · shipped
A minimal example plugin template passes the manifest checks, offers one session action and one setting, and has a README explaining how to install it.
- asked: 2026-10-15
- shipped: 12d9b75b

### R-plugins-022 · shipped
The plugin docs explain installing a plugin, starting from the template, and a curated list of plugins with how to get listed.
- asked: 2026-10-15
- shipped: 4fadc65b


### R-plugins-023 · shipped
A backend plugin says where each fact comes from (turns, dialogs, questions, transcript, context, tokens, usage, limits, agents, conversations) as an ordered list of providers; the first that answers wins and an empty list means the fact is absent on the phone, never guessed. One reader of that list decides what the wire advertises.
- asked: 2026-10-21 (session: backend contract v2 plan, docs/plans/backend-contract-v2.md, id not recorded)
- shipped: 3943f989, 0f6c8763

### R-plugins-024 · shipped
A backend plugin gets a small toolkit instead of copying helpers: bind a session to the CLI's conversation, follow a JSONL file, read the live screen, find its per-session launch files. A 1.x plugin that registers no backend still loads on the 2.x host; one that registers a backend is refused in words naming the 2.0 contract.
- asked: 2026-10-21 (session: backend contract v2 plan, docs/plans/backend-contract-v2.md, id not recorded)
- shipped: 5da43157, d9aa5b6b

### R-plugins-025 · shipped
Every spawned agent is told what the phone offers (outbox, inbox, builds), whichever CLI it is; the launch plan says how it was told, and where a backend cannot be told the phone says so. The ask-before rules hold natively where the CLI has them and through the answer gate where it has only allow and deny.
- asked: 2026-10-21 (session: backend contract v2 plan, docs/plans/backend-contract-v2.md, id not recorded)
- shipped: 6e92af08

### R-plugins-026 · shipped
A question an agent asks with no choice box reaches the phone from any backend that can pose it, and a typed answer, or a reason on a "No" row, goes back into the CLI's own form. Only a person types an answer: a gated plugin never carries words.
- asked: 2026-10-21 (session: backend contract v2 plan, docs/plans/backend-contract-v2.md, id not recorded)
- shipped: ea856e88, aa0e0668

### R-plugins-027 · shipped
A backend can supply its account's usage windows and usage-limit wall, its running subagents and its list of conversations (resume picker, archive, optional fork and delete), and a turn's context reading is the one from that turn's end.
- asked: 2026-10-21 (session: backend contract v2 plan, docs/plans/backend-contract-v2.md, id not recorded)
- shipped: 1ef834a7, 570bd0d4, aa0e0668

### R-plugins-028 · shipped
The plugin manager lists every plugin it can find in the waterplane-dev GitHub org (repos tagged `waterplane-plugin`), installed or not, each with its maturity label (stable, preview, experimental; a plugin that declares none is "unrated", never shown as stable) and an install button. A curated public catalogue for outside authors is later, not now.
- asked: 2026-10-23
- shipped: fb0cb3c0, 960d75fd, 645751cf, 58a89d29, fb5061cc, 84b05d48

### R-plugins-029 · shipped
A person can add a plugin by its git URL; a repo with no valid plugin manifest is refused in words and nothing is left behind, and the confirm says plainly when the code is not from waterplane-dev and that it runs with full access to the desktop.
- asked: 2026-10-23
- shipped: fb0cb3c0, 960d75fd, 645751cf, 58a89d29, fb5061cc, 84b05d48

### R-plugins-030 · shipped
An installed plugin shows an update button when its repo holds a newer release tag (untagged repos track the default branch and say so); install and update only ever happen on a tap, and the row says when a restart is needed to load the change.
- asked: 2026-10-23
- shipped: fb0cb3c0, 960d75fd, 645751cf, 58a89d29, fb5061cc, 84b05d48

### R-plugins-031 · shipped
A plugin that declares npm dependencies is refused at install in words; plugins are zero-dependency for now.
- asked: 2026-10-23
- shipped: fb0cb3c0, 960d75fd, 645751cf, 58a89d29, fb5061cc, 84b05d48
### R-plugins-032 · requested
Codex works locally without any account sign-in.
- asked: 2026-10-23

### R-plugins-033 · requested
The GitHub Copilot plugin is published as a plugin marked as an unstable preview, and its repository becomes public once its audit is done, without further approval.
- asked: 2026-10-23

### R-plugins-034 · shipped
Android apps are an optional feature, on only when the desktop has an Android repo unless the user explicitly chose on or off; users who do not build Android apps do not see it.
- asked: 2026-11-01
- shipped: 817a950c, 61e88d21


### R-plugins-035 · shipped
The very top of Settings has a Plugin manager button that opens a screen listing every plugin available, as a plugin manager would.
- shipped: 9c44c5a6, 7ae6dadb, 902bb413
- asked: 2026-11-08

### R-plugins-036 · shipped
Each plugin card in the manager shows whether it is on, off or failed to load, a one-line summary of what it does, and its status: Beta, Experimental or Stable; a plugin the public release leaves out is tagged Private.
- shipped: 9c44c5a6, 7ae6dadb
- asked: 2026-11-08

### R-plugins-037 · shipped
Tapping a plugin's settings in the manager opens Settings narrowed to that plugin above the manager; the plugin's settings stay searchable in Settings as before, the narrowed view says what it hides and clears, and Back returns to the plugin manager.
- asked: 2026-11-08, 2026-11-08, 2026-11-09
- shipped: 9c44c5a6, 7ae6dadb

### R-plugins-038 · shipped
The manager's filters (All, On, Off, Beta or Experimental, Private) sit above the list, each with its count; choosing one shows exactly those plugins and says "n of N" with a clear button.
- shipped: 9c44c5a6, 7ae6dadb
- asked: 2026-11-08

### R-plugins-039 · shipped
Each plugin card says where the plugin shows up in the app (home menu, session menu, session header, token statistics, settings, repo menu, apps and so on), worked out from what the plugin contributes plus any lines the plugin writes itself; a place that can be opened without a session is a button.
- shipped: 9c44c5a6, 7ae6dadb
- asked: 2026-11-08

### R-plugins-040 · shipped
A plugin's maturity "preview" is printed Beta everywhere; Experimental and Stable keep their words.
- shipped: 1781723a
- asked: 2026-11-08

### R-plugins-041 · shipped
A plugin counts as Private exactly when its own ship.json says it is not shipped, and that agrees with the public release's allow-list; a test holds the two together.
- shipped: 1781723a
- asked: 2026-11-08

### R-plugins-042 · shipped
Every plugin has a README that says in plain words what it does and where in the UI to find it, and the plugin's description is drawn from it.
- asked: 2026-11-09
- shipped: 61f1092f, 793ec2dd, 519eceab, 2bce5b46

### R-plugins-043 · shipped
Plugin status shows as coloured badges: Stable green, Beta orange, Experimental and failed red, Private purple.
- asked: 2026-11-09
- shipped: 2279f7c1

### R-plugins-044 · requested
The Mac sensors plugin reports the correct API version.
- asked: 2026-11-09

### R-plugins-045 · shipped
The links extension is public in the open-source release and off by default; the GitHub Copilot plugin installs with install.sh --with copilot at a pinned, freshly tested version.
- asked: 2026-11-12
- shipped: 4d36bd2c5, d3e125073, bc0d411c5


### R-plugins-046 · shipped
A running plugin that registered a tile (plugin API 2.13, `api.tile`) shows a compact tile on the card of each repo whose set-up page switched it on (default off), in the card's stats block beside the count chips: its title, the latest picture, a few status lines and how old they are. The plugin ships no UI; the core draws it. Nothing is drawn on a repo's card where the tile is off, and nothing on Home's top.
- asked: 2026-11-30
- shipped: 7578a9c7c

### R-plugins-047 · shipped
A tile has a refresh button that asks the desktop once. The first showing of a tile in an app run reads once so it is not empty. Nothing else refreshes it: no timer of the core's own, no refresh on a push or a reconnect. A failed refresh keeps the previous picture and lines, says why in a sentence and says how old what is shown is.
- asked: 2026-11-30
- shipped: 7578a9c7c

### R-plugins-048 · shipped
One setting, "auto-update every 2 s", is off by default and kept per phone and per plugin. Turning it on shows next to the switch that it costs mobile data, phone battery and desktop CPU, and the tile says "auto · 2 s" while it is on. It asks again 2 s after the previous answer lands, and only while the page is visible and the tile or its enlarged view is on screen.
- asked: 2026-11-30
- shipped: 7578a9c7c

### R-plugins-049 · shipped
Tapping a tile's picture enlarges it in a sheet (Back closes it): the picture at full width, the status lines, refresh, the auto-update switch with its warning, and the tile's declared global actions as buttons that answer as they do in Settings.
- asked: 2026-11-30
- shipped: 7578a9c7c

### R-plugins-050 · shipped
A tile's picture shows only the simulator's own screen, captured per device, never a screen region that could show other windows. Only the latest picture is kept, in memory: it is never written to IndexedDB, localStorage, the gallery, any repo's outbox or any cache.
- asked: 2026-11-30, 2026-12-01, 2026-12-01
- shipped: 7578a9c7c

### R-plugins-051 · shipped
A repo's set-up page has a "Simulators" section with one switch per running plugin that has a tile (its tile title, e.g. "Garmin simulator"); on means the tile shows on that repo's card. Default off. The desktop keeps the switch for every phone (`POST /api/plugin-tile/:id/repo`), so it is the same on each phone; a refusal, or an older desktop, is said in words next to the row. The section is absent when no plugin has a tile.
- asked: 2026-11-30
- shipped: dae5dc48e

### R-plugins-052 · shipped
The same switch is reachable from the plugin's side: a running tile plugin's card in Settings › Plugins (and its own settings) names the repo cards its tile is on, each name a button that takes it off, and an "add a repo" picker for one more. The set-up page's Simulators section is its FIRST section. A plugin's "Where it is in the app" names the repo card, never a main view. Asked because the owner found no switch anywhere: it sat last on a long set-up page and the plugin card said "Main view".
- asked: 2026-12-01

### R-plugins-053 · shipped
When several emulators run, a toggle on the tile picks which one it shows: a tile whose plugin offers 2 or more choices draws one compact row of them on the repo card's tile and in the enlarged view, the shown one marked. A tap asks the desktop (`POST /api/plugin-tile/:id/choose`), which passes on only an id the plugin itself offered; the picture follows, and a refusal is said in words under the row. A person's tap only — no agent, tool or automatic path.
- asked: 2026-12-01
- shipped: 0f9aec0d9

### R-plugins-054 · shipped
The tile names the AI session using what it shows, and a tap opens it: a plugin's reading may name the processes (pids) using what its tile shows; the desktop walks each up its parent processes to a live waterplane session, and the repo card's tile and the enlarged view draw one line "Used by <tab name>" (several joined with commas), each name a tap that opens that session. No pid reaches the phone and the plugin is never told which sessions they were; a pid under no session is dropped, and nobody found means no line.
- asked: 2026-12-01
- shipped: 39bb2e4e2

### R-plugins-055 · shipped
Shut down, close and hold buttons on simulator tiles are pressed only by a person, never by an agent, tool or automatic path. An action that declares a `confirm` sentence needs two taps in Settings and beside the enlarged tile picture: the first arms it, red, with that sentence (in the tile's enlarged view also naming the session using what it shows), the second runs it, and it disarms by itself; never `window.confirm`, never a greyed button.
- asked: 2026-12-01, 2026-12-01, 2026-12-01
- shipped: 39bb2e4e2

### R-plugins-056 · shipped
A repo card's plugin tiles (every plugin with a tile, not only the simulators) sit in one frame with a grip under it, like the launcher's top: drag up to shorten it, all the way to nothing; drag down or tap the grip to bring it back. Cut below one tile's head, the grip says "<n> plugin tiles hidden · tap to show". One height for every repo card, kept per phone. Each open tile's head has an enlarge key, picture or none: it is the way to the plugin's buttons (close, hold) when nothing runs. Asked because the tiles took most of the screen, then "allow me to cover both the simulator plugins and/or any potential future plugins".
- asked: 2026-12-01
- shipped: c9a7a339c

### R-plugins-057 · shipped
A repo that holds a Connect IQ app (a `manifest.xml` with `<iq:manifest`, up to three folders down) or an Android app module gets an offer on its set-up page, under "On your phone": the Garmin simulator or the Android emulator on its card. It is drawn while the plugin that draws that tile is missing or switched off on this desktop, so someone who just installed waterplane learns it exists; its button opens the plugin manager (that plugin's settings when it is installed but off). Once the plugin runs, the offer steps back and the page's Simulators switch is the one control. Asked: "are they discoverable for users that just installed wp? And are they part of the repo setup checklist?", then "do step 2 now, and step 3 too".
- asked: 2026-12-01
- shipped: cec600f99

### R-plugins-058 · shipped
A repo with an Xcode project or workspace, or a Swift package, that has an iOS or watchOS target is offered the Xcode simulator tile on its set-up page while that plugin is missing or off (a macOS-only project is not). The plugin (a separate repo, `xcrun simctl` only) shows the booted iOS, iPadOS or watchOS simulator's screen on the repo's card like the Garmin and Android tiles, with lines naming each device and its runtime, a chip to pick among several, and a two-tap shut down that only a person can press; looking never boots a simulator.
- asked: 2026-12-01, 2026-12-01
- shipped: 958224859

### R-plugins-059 · shipped
A repo card's tile with no picture (the simulator not running, or turned off) is one line high: its note, its dim status lines and the age on one line ("The simulator is not running · 6s ago"), not three; a failed read still says so on its own line, and a non-dim line (paused) keeps its own. The Garmin simulator plugin leaves out "Simulator queue idle" when there is no picture, since the note already says it is not running. Asked: "Save more space if simulator is not running or turned off".
- asked: 2026-12-01
- shipped: 6a7438e03

### R-plugins-060 · shipped
Each plugin tile on a repo card has its own on/off switch right on the tile, kept per phone; switched off, it folds to one line and fetches nothing.
- asked: 2026-12-01
- shipped: c3f71ef40

### R-plugins-061 · shipped
The Garmin simulator tile shows the complete watch, not only its round display.
- asked: 2026-12-01
- shipped: in the ciqkit repos (waterplane-plugin-ciqkit, ciqkit) — their commits are not in this repo


### R-plugins-062 · shipped
A plugin button's icon says what the tap does: shutting down a simulator or emulator shows a power symbol, never the play triangle. A manifest action names its picture (`icon`, one of `PLUGIN_ACTION_ICONS`); absent or unknown draws the play triangle.
- asked: 2026-12-03
- shipped: a316eabd7

### R-plugins-063 · shipped
A simulator tile that is on for a session's repo (and open on this phone's repo card) is also a tab in that session's header, beside the session's own tab and Remote desktop; the tap opens the same enlarged view as tapping the tile's picture on Home. With more than two tabs in that strip every tab shows only its icon, and two simulators still look different: a simulator's tab wears its latest picture when this phone has one, else the initials of its title. Folding the tile on the repo card takes its tab down.
- asked: 2026-12-05
- shipped: 0d2be1e6d

### R-plugins-064 · shipped
The desktop keeps a history of each simulator tile's pictures on disk, so a person can go back in time on its screen: the same picture seen several readings in a row is one entry, at most 1500 pictures, 250 MB and 24 hours (since last seen) per tile (sized so a plugin that hands over every frame, as ciqkit does for a test job, keeps about five minutes of it; owner 2026-12-05: keep every frame), oldest out first. The phone can list them newest first and fetch each picture.
- asked: 2026-12-05
- shipped: 5c01dc83d

### R-plugins-065 · shipped
A tile's history is recorded also when no phone is watching: while the tile is on for at least one repo the desktop reads it on its own every 10 seconds (`WATERPLANE_TILE_RECORD_MS`, 0 = off), every 30 seconds while there is no picture, and never while the desktop is halted.
- asked: 2026-12-05
- shipped: 5c01dc83d

### R-plugins-066 · shipped
Switching a tile off on its last repo deletes its whole history from the desktop.
- asked: 2026-12-05
- shipped: 5c01dc83d

### R-plugins-067 · shipped
A plugin can hand the tile's history pictures it captured itself (each screen of a test job no reading sampled), with a time and a short label; they are filed among the readings by when they were taken.
- asked: 2026-12-05
- shipped: 5c01dc83d

### R-plugins-068 · shipped
In a simulator tile's enlarged view a person can go back in time through its past pictures: a slider under the picture runs from the oldest kept picture to "now", with one-step older and newer buttons, and shows the picture where the finger rests. Looking back, a line says when that picture was on screen in the phone's time (a range when it stayed several readings), with its label and which emulator it shows when known (the weekday too past 20 hours), and a "back to live" button; the status lines and buttons below stay the live ones, and the 2-second auto-update pauses (a line says so when it was on) until "back to live". A tile with no past shows no slider; one that is also not recorded says why in one line.
- asked: 2026-12-05 (owner: "time travel the last seen screens")
- shipped: 2affd5b73
