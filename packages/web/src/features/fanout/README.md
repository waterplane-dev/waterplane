# fanout

Fan-out: one prompt run in several repos at once, a fresh session in each, plus follow-ups to the
sessions a sweep opened and "later" (the same sweep handed to the Send sheet's *When*). The sheet
is `FanoutSheet.tsx` (unchanged; its presets are its own `waterplane.fanout.presets`, read at mount).
Opened from the launcher header's split button and from Activity.

**Owns**

- No store: a sweep's runs are rebuilt from `core().world.intents` (`fanoutRuns` from
  `@waterplane/shared`, memoised in `FanoutEntrySheet.tsx`) — rows sharing a `groupId`. The host's
  `fanout.run`/`fanout.list` pushes are deliberately ignored for that reason.
- `actions.ts` — `runFanout` (carries the sheet's launch row — `LaunchPicker`, the same backend/wheel/effort controls as the per-launch ask: a sweep is ONE launch decision over N repos, so it never goes through the ask itself) and `followUpFanout` (both DURABLE ops through `queue.queueOp`: one
  `fanout` lane so two sweeps queued offline go out in order, and a `fu:<runId>` lane per run so a
  follow-up lands after what it follows), `scheduleFanout` (`nav.openSend`, nothing queued),
  `openFanoutSession`.
  `runFanout` mints its ackId and queues with `track: true`, answering that id: the sheet reads the
  fire's fate (`useFireFate`, `core/queue/fireFate.ts`) and opens the run the receipt's `runId`
  names (`fanoutMine`) — a failed or dismissed row says *not sent* without a spinner, and a run
  another device started is never taken for this tap's (design review 2026-10-30 W2).
- `logic.ts` — the lanes and the two receipts, tested in `logic.test.mjs`.
- `FanoutCostHint.tsx` (words in `logic.ts`'s `fanoutCostWords`) — one sentence above Run: what the last similar finished sweep cost
  (`pickSimilarRun` → `GET /api/costwindow` over its span → `foldLaunches` → `fanoutHintText`). A reading,
  never a gate: absent when offline, on an older host, or when that run's sessions are not in the logs.
  It leaves out "≈ N% of week" because `features/tokens` owns the rate and a feature may not import one.
- Sheet: `fanout`, not persisted. Its kickoff strip (pinned above Run) is `fanoutKickoff.ts`, beside `FanoutSheet.tsx`.

- The run's **lead** (R-automation-080): `run.lead` is drawn first in a run's list and linked from the kickoff strip. The chip
  is on each time the sheet opens; off sends `lead: false` for that run only. A scheduled sweep always opens one.
  Every open lead is linked at the head of the sheet (`openLeads`), and in a lead's reader the run's repo names open their
  sessions (`LeadLinks.tsx` around the reader, `leadNames`, drawn by `Markdown.tsx`'s `NameLinks`).

**Reads from core**: `world.intents/visibleRepos/sessions/launch`, `launch.wire` (a sweep spawns N
sessions, so a stale synced `backend` would be N bad spawns — the same gate as every
`session.create`), `term.geom` (the spawn is sized to this terminal), `queue.queueOp`,
`nav.openSend/attach/close`, `conn.status`, `say.toast`.

**Rules that apply**: one send path — both ops go through the queue with an ackId, never a bare
socket write; nothing is sent by "later".
