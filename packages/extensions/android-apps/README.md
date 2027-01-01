# Android apps

Puts the Android apps from your repos on this phone and keeps them up to date. You install an app once; from then on every new build arrives and installs by itself. It turns on by itself when a repo on this desktop holds an Android app.

It works only in the waterplane Android app. A web browser has no installer to offer, so the entry is hidden there.

## Where to find it
- **Home menu, "Android apps"** — one list: the apps that need you with one button each, the ones that are up to date, and the ones that are not on this phone yet. A number on the menu line counts the first group; tap it to see only those.
- **An app's page** — tap an app: which version this phone has, *Build a new version*, *Stop the download* while one is on its way, the switch *Updates by itself*, and what was installed when, on your other phones too.
- **A repo's menu** — *Android app* opens that repo's app.
- **A finished build** — its row in the repo's build buttons installs or updates the app right there.
- **Downloads** — the line at the top opens the same list.

Android always asks on an app's first install. After that it stays quiet, unless the app was first installed by something else: such an app's page says so.

## For developers

Which of this desktop's Android apps will install themselves on the phone, and the log of what
installed on which phone. It is an optional extension, so a desktop with no Android repo carries no
Apps line. Public. Design: `docs/notes/android-apps-architecture.md`.

**When it is on.** The manifest says `optional` and `autoOn: "androidRepo"`: with no stored choice
the host switches it on when any primary checkout under the root holds an Android app (a bounded
walk, cached in `<state dir>/auto-probe.json`, re-asked every 15 minutes) and leaves it off
otherwise. A person's own switch always wins. Releases ship it with `deploy/ship.json`
`{ ship: true, on: true }`; `autoOn` narrows that per desktop.

**Phone half** (`web/`). `appList.ts` decides each app's state and `appWords.ts` words it (both pure);
`appFlow.ts` (pure) decides what follows a tap and `appRun.ts` does it, from `boot`, with no screen open.
`appSwitch.ts` is *Updates by itself*: the phone's allow list and the repo's download rule in one switch.

**Host half** (`host/`), reached with `plugin.call`:

- `readiness` returns `{ at, apps: AppRepoFacts[] }` from core's `api.repoApps()` (facts, never a verdict).
- `log` returns the `InstallLogDoc`, trimmed oldest-first to stay under 480 KB (`total` stays what the host holds).
- `report { device, entries }` returns `{ n, at }`. A phone re-states its whole install history on
  every connect, so it sends it in idempotent chunks of at most 100 entries and 48 KB (`chunkReport`).
- push `changed { n, at }` after a chunk changed the log. It is a ping; phones call `log` again.

**The install log** is `<state dir>/installs.json`, the shape `{entries}`. This extension is its only
writer (the `WRITE` constant in `host/installlog.mts`; tests open it read-only). Switching the
extension off loses nothing, because the file stays where it is.

`shared/wire.mts` holds the method types and the pure install-log rules (keyed idempotent merge,
cleaning, device derivation, sentences) both ends import. The phone half is `web/`.

Tests: `web/*.test.mjs` (`npm run test:unit`), `test/` (node:test over the built host: `npm run test:host`),
`e2e/e2e-android-apps.mjs`, and the journeys in `scripts/` (`npm run test:ui apps-`).
