# Copilot usage

Shows how much of your monthly GitHub Copilot allowance you have used, in a segment next to your Claude usage. Use it if you run the Copilot program on this desktop and want to see its quota without leaving waterplane.

It needs the Copilot program (`copilot`) installed on the desktop and the GitHub command line (`gh`) signed in. Without them the segment is simply absent. The plugin never shows a guessed number.

## Where to find it
- **Usage meter** — a "Copilot" segment with the percent of the month used, beside Claude's. It refreshes about every 15 minutes.
- **Settings, plugin list** — this plugin's line says how many premium Copilot requests VS Code made this month, counted from its own chat logs. It needs no sign-in and shows nothing when VS Code has no Copilot chat logs.

## For developers

A host-only extension (no `web/`): it contributes one **usage probe** (`api.usageProbe`, plugin
API 1.7) so the phone's usage chip draws a `Copilot 5% mo` segment beside Claude's. The core owns
everything else — the registry (`packages/host/src/usagesources.ts`), the kept history
(`usagesourcelog.ts`, `GET /api/usagelog/copilot`), the `usage.status` frame's `readings` list.

**When it reads anything.** Only on a desktop with a `copilot` executable on `PATH` (looked up once
at activation, nothing spawned). Elsewhere it registers nothing, so `gh` is never run and the chip
is exactly Claude's.

**What it reads.** `gh api /copilot_internal/user` with gh's own keyring sign-in — no new
credential, no PTY, no model call (so the halt latch is not asked). The endpoint is internal and
undocumented; `host/ghquota.mts` names every field it reads:

| field | becomes |
|---|---|
| `quota_snapshots.chat` | window `chat`, unit `mo`: `pct = round(100 − percent_remaining)`, `credits_used / entitlement` credits |
| `quota_snapshots.premium_interactions` | window `premium`, only when `has_quota && !unlimited && entitlement > 0` |
| `quota_snapshots.completions` | skipped — IDE autocomplete, not a CLI's spend |
| `quota_reset_date_utc` | every window's reset (null when absent or unparseable) |

`unlimited` drops a window; no window left, gh missing, not signed in, a non-2xx, or a body that is
not that shape ⇒ **null, the segment is absent** — never a guessed number. One log line per cause
until it recovers. `copilot_internal/v2/token` answers 403 and is never asked. The chat
entitlement matches the Copilot CLI's own `/usage` screen (`0 / 200 AIC`): its credits and this
endpoint's are one unit.

**When it is asked.** Every 15 minutes while the host polls usage at all (something gates on it —
the same predicate claude's `/usage` poll uses), and when a phone asks for a fresh figure, behind
claude's TTL. A failed ask is not retried for a minute.

**The status line — on every desktop, no sign-in.** Beside the chip, the extension's status line
on the phone's extension list reads the plan and this month's premium requests counted off VS
Code's own Copilot Chat logs (`host/vscodelocal.mts`: the plan from VS Code's `state.vscdb`, each
request priced by the multiplier Copilot showed under its answer). Files only — no `gh`, no
`copilot`, no network — re-read every 15 minutes, and only files that moved. It is the same reader
the VS Code extension's Copilot row bundles. Never a chip segment: no limit is known locally, so
there is no share to draw. No VS Code chat logs on the desktop ⇒ no line.

**Knob.** `WATERPLANE_GH_BIN` — the gh binary (default `gh` on `PATH`); the e2e points it at a stub. It is run without a shell, so on Windows it must name a real `gh.exe`; a `.cmd` or `.bat` wrapper cannot be started (Node refuses it with EINVAL) and reads as a failed gh call, not as gh missing.

Test: `node --test packages/extensions/copilot-usage/test/ghquota.test.mjs` (after the host build).
