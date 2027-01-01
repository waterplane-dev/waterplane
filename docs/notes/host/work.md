# Host: durable work

_Split out of `docs/notes/host.md` (index: [host.md](../host.md)); headings and text moved verbatim, relative links one directory deeper. Notes index: [docs/notes/README.md](../README.md)._

### `backlog.ts`

- `backlog.ts` — **a VIEW of `intents/`, plus the prompt executor.** The store, the 2 s tick, the
  lifecycle, the completion watcher and the "why is this queued" narrator all now exist once, for
  every subsystem; a work item is the plainest intent there is (prose, `trigger:"idle"`,
  `target: repo | session`) and `isBacklogRow` is that shape, not an `origin` marker — so anything
  posted that fits belongs in the list whoever wrote it. What could not move stayed: the SESSIONS
  (below), the `deliverPrompt` executor, and `deliveryError`'s three sentences. `waiting()` is now
  literally `blockDetail`, i.e. the verdict the tick acted on, rather than a second reading kept in
  step by hand. Per-repo `<repoDir>/.waterplane/backlog.json` is MIGRATED on first boot and renamed
  `*.migrated`.

#### Only a FIRST-step `retry` may re-run an item

`deliveryError`'s three sentences say what became of a delivery; `retryableStep` says who is allowed
to act on it. **`retry` means "provably nothing was typed" about the STEP that returned it, never
about the item.** A work item is a CHAIN — one item delivered a turn at a time, `deliverChain` /
`backlog.deliver` walking `payload.steps` and stopping at the first that does not land — so a `retry`
from step 2 arrives with step 1 already run. `{ retry: last === "retry" }` sent the whole row back to
`queued` with no `sessionId`, and the next tick opened a SECOND session and typed step 1 into it
while the first session was still working on the first copy. "Run it twice" is the thing the entire
intent store exists to prevent, and this was one line in each of the two executors quietly promising
it. Both now ask `retryableStep(delivered, step)`, and a later step's failure carries
`chainDeliveryError`'s sentence instead: *"…This is turn 2 of 3; turn 1 already ran in this session,
so it is NOT re-run from the top — send the rest by hand."* `packages/host/test/backlogstore.test.mjs`.

**…and the step has to travel, because a `Stop` is evidence about ONE turn.** That fix was only half
of it. `fire()` carries a shortcut for a real case — on a fast turn the hook beats the executor's
return value, so a `Stop` past the pre-delivery baseline outranks a four-second echo window that
could not confirm what it typed, and calling that row `unsubmitted` would gravestone work the CLI
itself recorded as done. But the shortcut fired on ANY non-`retry` failure with a Stop past the
baseline. On a chain, `noteSession` takes the baseline at 0 when the session is opened, step 1's turn
ENDS while step 2 is being delivered, step 2 comes back `unconfirmed` — and a three-step item settled
**`done`**, saying *"its turn finished — the hook confirmed it even though the screen never echoed"*,
with two of its three turns never typed and the sentence naming the stopped step thrown away. The
person is told the item is finished. (It also manufactures the reap's worst shape: a `done` row over
a session whose turn is live.)

The Stop proved step 1 ran, which a later step's failure already takes for granted. So
`ExecutorResult.step` carries the 0-based index the executor stopped on — `freshSession` from
`failedStep`, `backlog.deliver` from its loop index — and the shortcut is gated on `(res.step ?? 0)
=== 0`. Absent is 0, which is the single-step case and every executor that has no chain, i.e. absent
means exactly the old behaviour.

#### `backlog-config.json` is tmp+rename, like every other store here

It was a bare `writeFileSync`, which is the pattern this whole area was written to retire — and it
matters because it holds the global auto-fire switch (it once held a second setting, the removed smart
pick's per-repo ticks; a stale `smartPick` key is ignored on read and dropped on the next write).
`init()` reads it inside `try { … } catch { /* fresh */ }`, so half a JSON document comes back as
`auto: false` — **auto-fire off on the next boot, silently**. "Half a JSON document where a backlog used to be" is this repo's
recorded failure for exactly this. The observable difference from the reader's side is the INODE,
which is what `backlogstore.test.mjs` asserts: a truncate-in-place keeps it, a rename replaces it.

#### A drag is RECORDED (`handOrdered`), and the tick that sorts around it

`reorder()` and `swap()` are the only two things in this daemon that stamp `Intent.handOrdered`, and
they are reached from a drag and a one-step move and from nowhere else. Nothing recorded a placement
before: `add()` puts a new row on top with `min(orders) - 1`, so five minutes later a row somebody
dragged to the front is indistinguishable from one that simply arrived last — and the moment anything
automatic sorted this list it could not tell them apart and would quietly undo the one deliberate act in the
sheet (nothing sorts automatically any more, since the smart pick was removed 2026-10-16; the mark stays). `reorder()` stamps EVERY id in the posted order, not just the row that moved: the client sends
the whole display order, and the rows a drag went past are where they are because of it. Machinery
never sets the flag and never clears it, so a row placed once keeps its slot until it runs. A pinned assessment rank
leaves the same mark.

#### Why every item gets its own conversation (F4 → F5 → this)

There used to be ONE `backlog · <repo>` session per repo, keyed on that exact title, and every item
that repo ever queued was typed into it. Nothing ever closed one — an earlier version of this very
file said so approvingly: *"nothing here auto-closes a session… which is what makes the next item
cheap"*. That sentence was wrong, and the number that disproves it was already in the tree.

### What the gaps cost, as opposed to the work

Every figure this daemon derives answers *what did the work cost*. `coldStarts` answers a question
nothing here could ask before: a conversation resumed inside the hour re-READS its window out of the
prompt cache at a tenth of the write rate, and one resumed the next morning re-WRITES it. Same
tokens, same conversation, up to twenty times the price — and it is invisible in every chart, because
the window is the same size either side of a re-write and those tokens look like any other cache
write.

Measured through this reader over one desktop: **387 re-writes, 80.3M tokens, $751.87 for the writes
of which $711.95 is premium over re-reading the same tokens.** The premium is the figure worth
printing; the rest was always going to be sent.

Two traps, both of which manufacture a fake WARM reading, and both defended twice:

- **A compaction inside the gap.** The window drops to a tenth, so the next write looks nothing like
  a re-write of the old one. The boundary flag excludes it, and so does the arithmetic (31,579
  written against 347,182 carried-and-not-read is not a re-write of that window) — which is what
  covers a boundary the log never recorded. Charging it here as well would bill compacting twice;
  `CompactionLedger.rebuildTok` already has it.
- **`cache_creation > cache_read` is the WRONG discriminator.** Every cold resume still reads the
  tools-and-system preamble — a separate cache entry, kept warm by sibling sessions in the same repo,
  measured at 32.5k-36.8k here. A 66k conversation coming back cold reads 36,770 and writes 30,638:
  write below read, stone cold. The test is whether the read covered what was CARRIED, and the bar is
  0.8 rather than a half, because half calls that same conversation warm on the preamble alone.

A rebuild is a dated event but **not a mark on the spark and not a tick on any chart**: there is
nothing at that x for a rule to point at, and the chart has exactly two event colours, validated
under three kinds of colour blindness in both themes. Painting it in the usage-limit red would say
*your account refused this request*, which is a different and far more alarming claim. It travels as
a count, a sentence, and a row in the values view wearing the ink dot.

`shared/sessioncost.ts` is the arithmetic: every turn re-sends the whole conversation, so a window
sitting at k× its own baseline pays `k·base·R` per turn for ever, while a fresh one pays a single
`base·W` and `base·R` after that. Its own levels put the crossover at ~13 turns for 2.5×, ~5 for 5×
and ~3 for 9×. A shared backlog session reaches 5× within a handful of items, because each item reads
ITS OWN files into the window and none of that helps the next one. The desktop-wide measurement in
`CLAUDE.md` is the same shape from the other end: 124 conversations out of 8,968 grew past 200k and
were **76% of every token spent in a fortnight**. A backlog session of unrelated items, appended to
for ever, with nobody watching, is precisely that shape.

So the default is `{kind:"repo", fresh:true}` — which `cleanTarget` now normalises EVERY repo target
to, retiring the non-fresh reading for rows already on disk and for APK bundles pinned to an older
wire alike. Decisions that came with it:

- **No `/clear` in front of it.** A fresh process IS the clear, and it also lands the item as its own
  reopenable conversation in `archive.ts`; a `/clear` would have buried N items in one log with no
  boundary between them.
- **The title is a PREFIX, never an exact string.** `backlog · usmc · fix the flaky test` and the
  older `backlog · usmc` are both automatic sessions: both count against the cap, both are reapable.
  `isBacklogTitle` was already a prefix test, which is what made this a rename rather than a
  migration. Recognition rather than bookkeeping remains the rule — a persisted map would need
  writing, migrating and keeping in step with sessions that die on their own, while the title is
  already on the row, already survives `rediscover()`, and is already what the user sees.
- **`adoptBacklogSession` is prefix + cwd, newest-IDLE-first**, and has exactly two callers left:
  `resolveRepoSession(cwd, adopt = true)` (a hand fire on a pre-`fresh` row) and the reap. Automatic
  work adopts nothing, which is the old rule in its simplest possible form.
- **A person who wants the shared context says so**, and it is a choice rather than a side effect of
  a title match: `{kind:"session"}` (the sheet's *queue here*), or `resume` — a new session that
  picks up the repo's last conversation with `claude --continue`.
- **`serial` is set on every repo-target work item** (`backlogDraft`). It was free while a repo's
  items shared one session — rung 5 would not type a second prompt into a session already holding an
  intent — and it stopped being free the moment each item opened its own: nothing else in the ladder
  would stop five due items putting five agents into one worktree. A `session`-target row does NOT
  get it; those still serialize on the session, and holding them for the whole repo would make
  *queue here* wait on work it has nothing to do with.

#### The linger and the reap

**Both are OPT-IN since 2026-10-01** (R-sessions-022). The person asked that automatic sessions *not*
close themselves by default — a session a fired item opened is where its work is shown, and closing it
behind their back was the complaint. So closing is a setting: the synced `waterplane.backlog.closeWhenDone`
(`CLOSE_WHEN_DONE_KEY`, read by the host through `closeWhenDoneSetting`, OFF unless `"1"`) plus a
per-item `Intent.closeWhenDone` (absent inherits; `false` is a real "keep this one open"). `reapable()`
asks it FIRST: off ⇒ neither the linger nor the reap below touches the session. The cost is stated in
the row instead of hidden: a `noSlot` row facing a full cap of keep-open sessions WAITS, and
`autoSlotsWaitText` says "N automatic sessions open (close one to make room)"; `backlog.list.autoSlots`
carries the open ids, a fact the phone turns into a person's tap on the ordinary close. Everything
below describes what happens once closing is allowed.

A session that is never closed is the old model with extra steps, so there are two ways one ends, and
both are **`sessions.remove()`, never `kill()`** — remove lets the exit path record it under *Recently
closed*, where it reopens with `--continue`; kill is a teardown with no closed-row on the other side
of it, which for work that has just RUN is the one outcome nobody wants.

- **Linger** (`WATERPLANE_BACKLOG_LINGER_MS`, 10 min): a finished item's session stays open that long, for
  the person who walks back to the desk and wants to see what the thing actually did. Closing it the
  instant the turn ended would make "open the session" a button that is never there when anybody
  presses it. Armed on a plain interval in `main.ts` — the one timer in this area, and legitimately
  so: nothing is FIRED on it (no work runs, no prompt is typed, no decision a restart could get
  wrong), and "ten minutes from now" is a question no event can answer, because the session's last
  event is the turn that ended it.
- **Early reap** (`reapAutoSession`) — **REMOVED 2026-10-14, see *Only a working session holds a
  slot* below.** It was: when a row that everything else has said yes to is held on `noSlot`, the
  manager asks the host to make room — once per pass — and the host closes the OLDEST automatic
  session that is reapable.

#### Any finished session closes itself (`backlog/backlogfinished.ts`, R-sessions-076, 2026-12-24)

The owner had 83 sessions open, most of them finished, and 14 GB of swap. "All sessions that are done
and nothing is left should close themselves."

- `staysOpen` is one pure ladder of sentences: the first thing still left wins, and what the host cannot
  tell (no last turn, no readable input line, no id to reopen by) counts as left.
- Asked only of a session about to close, because they are slow: words typed and not sent
  (`composerReading`, the delivery's own rule) and a repeating job in its log (`CronCreate` calls minus
  `CronDelete`). The ladder is asked again after them, so a tap in between wins.
- Two hours from the last turn or the last time somebody had it open, and nothing in the first 15 minutes
  after a start, while agents, shells and questions are still being read. `ScheduleWakeup` is at most an
  hour, so a self-paced loop is never quiet that long.
- "Not opened yet" (`newActivity`) is kept in the `live/` record now, else each restart counted as reading.
  A repo of a run with a lead is exempt: the lead reads its answers.
- **A fan-out's repos close too.** `asleepSession` finds the closed row, the lead reads its log
  (`archivedTranscript`), and `FanoutManager.wake` reopens the conversation when words are sent. Only a row
  the HOST closed (`auto-done`): what a person closed stays closed. `sessions/reopened.ts` remembers
  old id → new id for every reopen, so a lead that was closed and reopened still leads its run.
- What it cannot see: a last message that lists open points and asks nothing reads as finished.

#### Only a working session holds a slot (R-automation-042, 2026-10-14)

The cap counted every running `backlog · …` session, busy or idle, and since 2026-10-01
(`cd044878`) automatic sessions stay open by default. Together: three finished items left open for
reading and the desktop fired NOTHING more — fourteen timed rows armed for the hour before a weekly
reset were going to sit on `noSlot` behind seven idle sessions. The owner's rule: a session does not
need to be closed, only idle. The cap now bounds how many agents RUN at once.

- `slotBusy(id)` (`backlogsessions.ts`) is the reading, and it is `reapable()`'s list of reasons not
  to close, minus "attached" (a person reading a finished session is not an agent running): a row
  `starting`/`running` in it, a background shell `working`/`serverLike`, a background agent,
  `autoFireBlocker` non-null (a turn, a box, a limit wall; the no-hook silence floor is
  `REAP_IDLE_MS`), overruled only by `REAP_CEILING_MS` of PTY silence — a lost `Stop` must not hold
  a slot until restart.
- `autoSessionCount()` counts only those; `AutoSlotFacts.open[].busy` says which, absent = an older
  host = busy. `autoSlotsWaitText` says "N are working; a slot frees when one goes idle"; the phone's
  *close one to make room* lists only the working ones (closing an idle one frees nothing).
- **The reap is gone**: closing an idle session would free no slot, so nothing is ever closed to make
  room and `IntentDeps.reapAutoSession` no longer exists. `closedBy: "auto-slot"` stays readable for
  closed rows written before. The linger sweep is untouched — close-when-done still closes.
- Pinned by `backlogsessions.test.mjs` (the count), `intentsched.test.mjs` (order when a slot frees),
  `e2e-backlog-keepopen.mjs` (the default: kept open, the next item runs anyway) and
  `e2e-backlog-slots.mjs` (one at a time, in order, nothing closed).

**What "reapable" is, and why it stopped being PTY silence.** `PLAN.md` §2.2 promised *"Never a
session a person is looking at, never one mid-turn"*, and the implementation's proxy for the second
half was "an intent `starting`/`running` in it" — a different fact. The gap is not theoretical and it
is common by construction: a chain row whose step 2 failed ends `failed` while step 1's turn is still
running in a `backlog · …` session with no row in it; a first-step `unconfirmed` does the same (the
words DID land, the row says failed); and `ensureRepoSession` is a hand-driven session wearing the
mark with nothing ever `running` in it. And what "mid-turn and silent for sixty seconds" IS in
practice is a session waiting on a PERSON — a permission box, or an `AskUserQuestion` — because the
working spinner repaints every second, so a live TOOL CALL is never silent. Closing it drops the
pending tool call, SIGHUPs an agent mid-`Edit`, and "makes room" by closing the one session that was
doing something. `remove()` means nothing is destroyed, but nobody answers the box.

So `reapable()` asks `sessions.autoFireBlocker(id, idleFor) === null` — the ONE implementation of "is
this session free", hook-aware (`turnActive`), box-aware (`sessionWall`: limit, prompt,
`awaitingInput`), and for a session with no hook pipe it IS the silence rule at `idleFor`. No fourth
ladder and no second reading of `turnActive`; `"hasn't printed anything yet"` matches the old
`idleMs() === null`.

The cost, stated: a hooked session whose `Stop` was lost keeps `turnActive` for the life of the
process and would never be reaped — a slot held until restart. `REAP_CEILING_MS` is the only thing
that overrules the CLI's own word: **6× the linger of PTY silence**, an hour at the shipped default,
far past any real tool call or permission box. One lost conversation against a slot held for ever.
`backlogsessions.test.mjs` pins all three: a live turn is not reaped, a box is not reaped, and the
ceiling reaps anyway.

**Flag for follow up when done (`backlogfollowup.ts`, R-sessions-043).** A row, schedule or fan-out
launched with `flagWhenDone` marks the session it opened for the person to come back to. The rule is
the same shape as the close: the row that OPENED the session decides (`openerRow`, one lookup shared
with `closesWhenDone`), and only a row that is `done` with an ok result and whose session `slotBusy`
calls free — a failed or limit-stopped run never flags, and a turn, a box or a background shell/agent
defers it. It flags ONCE per row; the applied ids are kept in `followup-launched.json` (capped), because
the alternative, re-asserting "this row wants a flag" every tick, would undo a person clearing it, and
a restart would re-flag every finished row. `BacklogManager.lingerSweep` calls it first so a session
that wants a flag is flagged before anything may close it. `followupsweep.test.mjs` pins all of it.

**A session a PERSON reopens does not wear the mark.** The `backlog · ` prefix is the only thing
that says a session is machinery's — it is what `autoSessionCount()` counts against the cap, what the
reap may close and what the linger sweep retires. A finished item's session is closed BY the linger
sweep with its title intact, so it lands in *Recently closed* still called `backlog · usmc · fix the
flaky test`, and the phone's reopen button sends that very title back in a `session.create`. The
session a person was then driving counted against the cap, was reapable after sixty seconds of a
silent screen (a permission box, a long tool call) and lingered after ten minutes — and "never a
session somebody is looking at" was only ever true while the SOCKET was attached, which a phone in a
pocket is not. `routes/session.ts` now strips the prefix off any title that came off the wire
(`withoutBacklogMark`); the three host-side openers that MINT it — `openItemSession`,
`ensureRepoSession`, `doResurrect` — go through no route and are untouched. The tab keeps the rest of
its name, so the person can still tell which conversation it is.

**Three exemptions and no more**, which is the decision this design actually made: currently
attached (a socket is on it, so somebody has it on screen), an intent `starting`/`running` in it
(counted off the STORE — `starting` is the whole window in which a delivery is being proved, which is
exactly the window in which the session looks idle and is not), and active in the last
`WATERPLANE_BACKLOG_REAP_IDLE_MS` (60 s; the only guard there is against closing a session whose agent is
between two tool calls). There is deliberately **no "somebody looked at it once" exemption**: a
session nobody has open, with no work in it, that has printed nothing for a minute is a session whose
only remaining value is its conversation — and that survives being closed.

`packages/host/test/backlogsessions.test.mjs` pins all of it over a fake `SessionManager`;
`scripts/e2e-backlog-slots.mjs` pins the cap and the reap against a real host with one slot.

### Notifications: three rows for one file

Photographed from a phone's notification feed: one APK, three notifications —
`Outbox: app-debug-…apk` **twice**, plus auto-pull's `Downloading: …` row.

A keying bug, and the kind that only shows up with two sessions open in one checkout. `outSeen` was
keyed by SESSION ID while the thing it watches, `scanOutboxDocs(cwd)`, is keyed by REPO: every
session in that repo ran its own turn-end scan, diffed the same new file against its own baseline,
and fired its own notification. A repo's outbox is a fact about the repo, so the baseline is now
keyed by `cwd` and the first turn to see a file claims it for every session in that checkout.

Two details the change turns on. **Seed only when absent** — a second session opening in a repo must
not re-seed, or everything produced since the first session opened is marked seen and the
notification nobody has had yet is swallowed. **Do not drop the baseline when one session exits** —
its siblings are still running against it; only a checkout with nothing open in it is forgotten. The
notification `tag` moved off the session id too (it is now the repo + path), because a tag is what
makes a re-show REPLACE rather than stack, and with a session id in it two notifiers could only ever
stack.

`imgSeen` stays per session deliberately: its scan feeds a per-session broadcast (`session.images`,
the session's own new-image strip) as well as a notification, so its key is doing a second job this
one never had.

### `fanout.ts`

- `fanout.ts` — one prompt → N repos, fresh session each, dirs validated against `discoverTargets()`
  (unknown paths silently dropped, never spawned), `WATERPLANE_FANOUT_CONCURRENCY` at a time.
  **A run is now N intents sharing a `groupId`** — a parent (`target: repos`) plus one child per repo
  — so `FanoutRun` is REBUILT from rows (`fanoutRuns`) and a sweep survives the daemon for the first
  time: a restart used to leave twelve live claudes and no record of what they were for. The runs
  ring, the watching map, the second turn-ended/exit watcher and `settle()` are gone; `finishedAt` is
  derived (nothing in the group still going), which is also what makes a follow-up reopen a run.
  `followUp()` posts one child per session (`interject`, shared batch id = the subset one tap
  addressed) and never spawns. A SCHEDULED sweep gets a fresh run id per occurrence — sharing one
  would make the second occurrence post children that already exist and therefore never run.

### `fanoutlead.ts` and `agentfanout.ts`

A fan-out left the person with N sessions to open (owner, 2026-12-24: "one addition session that knows and
can control and steer all"). So `sweep()` posts one more row, the run's LEAD (`ORIGIN_FANOUT_LEAD`, id
`<run>#lead`), when it has two or more repos and the run was not sent with `lead: false`. It runs at
the top of the workspace, so it carries no repo's rules and shares no worktree with a target; with no
workspace it runs in the first repo's folder. Not in a topic folder: inside a repository nobody trusted yet
claude 2.1.358 asks to trust the whole repository, which delivery leaves to the person (first real trial:
the brief was typed into that box). Why a session and not a summary: `docs/decisions/`
(2026-12-24, two records).

- **Not work of the run.** `fanoutRuns` keeps lead and note rows out of `targets` and `finishedAt`: a lead
  that is still talking must not hold a finished sweep open.
- **One reading of a target**, `leadTargets`: its newest row (the target's own, or its last follow-up) and
  its live session, found through `revivedSessionFor` so a limit reset does not lose it. An interrupted turn
  fires no Stop, so a row still `running` over a session at rest reads `background`, and words may be sent.
- **The wake.** A CLI session thinks only when something is typed into it. `poke()` is called on every
  fan-out row change and every box; four seconds later `pass()` compares each target's `news` key with what
  the lead was told or has read itself. A question or a failure is told after 8 s, finished repos when
  nothing is left working or after 3 min. A note is a row, typed only into a lead at rest. After a restart
  the newest note's time stands in for the lost memory. `WATERPLANE_FANOUT_LEAD_NOTES` (40) bounds a run,
  because a lead that sends work is woken by that work's end. A note that could not be typed is tried again
  after a growing wait, three in a row end it until the lead reads by itself (`LEAD_FAILS_MAX`), and one that
  MAY have been typed is never repeated.
- **A session keeps its place in the run across ids.** A limit reset or a relaunch emits `superseded`, and
  `followSuperseded` moves the run's settled rows to the new id; without it a restart orphaned the lead.
- **A note never quotes a target.** Another agent's words typed as a prompt would read as the person's; the
  lead gets them only as the result of its own `curl`.
- **The route** answers the run's own lead, by session id. That stops a target steering its siblings by
  mistake and is not a boundary: a local process can name any id, and could already post to any session.
  Words are typed as they are, so control characters and a leading `!` (claude's shell line, no permission
  box) or `/` are refused. Words are refused for a target mid-turn (its end wakes the lead), a box needs the id that was read, and
  `gateAnswer` keeps every refusal but the per-session switch (`FANOUT_LEAD_ANSWERER`).
- **Pushes.** `covers()` is true for a turn the RUN caused while the lead can hear of it: it got its brief,
  sits at no question or wall, its last note landed and notes are left; then the target's *Turn finished* / *Needs your decision* push is the lead's to pass on.
  A box still pushes: many are the person's alone.

Tests: `packages/host/test/fanoutlead.test.mjs`, `packages/shared/test/fanoutlead.test.mjs`,
`scripts/e2e-fanoutlead.mjs` (a real host with hooks).

### `intents/`

- `intents/` — **the durable Intent store**: one file (`.waterplane/intents.json`, tmp+rename), one tick
  (`WATERPLANE_INTENT_TICK_MS`), one lifecycle, for every piece of deferred work the host owns. It
  REPLACES `schedule.ts` and `launch.ts`, which were the same 240 lines twice (launch's header said
  so) and each right in isolation about the two rules that matter. `intents/` owns the store, the tick,
  restart reconciliation and every state transition — `manager.ts` is the facade over the slices
  (`disk.ts`, `ladder.ts`, `fire.ts`, `watch.ts`, …); the executors are injected from
  `server/intentDeps.ts`,
  so a schedule is still a caller of the sweep and never a second one. It also owns the three rules
  that used to be per-manager: the **completion watcher** (the pre-delivery stop-count baseline and
  the turn-ended/exit subscription — there were two copies, the backlog's and the fan-out's, and a
  `Stop` past the baseline OUTRANKS the echo probe's verdict, because on a fast turn the hook beats
  the executor's return value), **`INTENT_MAX_ATTEMPTS`** (only a `retry` verdict requeues,
  `unconfirmed` never — stated once for every executor), and the **fan-out's concurrency pool**, as
  a bound on rows of one `groupId` that are `starting`. `ExecutorResult.watch` says what ends a
  delivered row: `"turn"` (a Stop, or silence on an unhooked session — the backlog) or `"hook"`
  (a Stop only — a sweep's output is a claim about N repos, and a guess is not one). Rules:
  **`op.ack ok` means on the desktop's DISK** — `post()` persists synchronously and the route acks
  after, because "the phone may now forget these words" is the whole promise; **`starting` (and an
  `at` trigger's `lastOccurrence`) is written BEFORE the executor**, so a crash leaves a visibly
  stuck row, never two claudes in one worktree or a sweep that runs twice; **at-most-once by intent
  id, forever** — the second guard past the ack ledger's 45 min, and what will make deleting the
  phone's 30-minute TTL safe; **nothing is armed with a timer** (a tick re-asks `intentVerdict`, so a
  restart, a sleep and a DST switch can't mis-fire it; an inbox POST and a post kick it); **eviction
  is compaction, never deletion of un-run work** — queued/blocked/starting/running and every
  recurring rule are never evictable, `failed` needs `dismissedAt` first, and what leaves is appended
  to `intents-archive.jsonl`. Restart reconciliation asks the CLI's own log about a `starting` row
  (`settle.ts`'s `logVerdict`) — and about a `running` one: `absent` from a READABLE log ⇒ `queued`;
  `landed` with the session back (tmux) ⇒ RE-ADOPTED `running`, settled later by its Stop or the
  silence sweep; `landed` with the session gone ⇒ `failed` saying it did not come back (at the usage
  limit it FOLLOWS, as every dead session does); anything else ⇒ failed and says so. Never `done`
  off the log alone — `landed` proves the words were delivered, not that the turn ended — and never
  a blanket requeue, which under tmux is a double delivery. See *A restart while the turn is still
  running* below.
  `adapters.ts` speaks the two OLD vocabularies over it, so `launch.*` and `schedule.*` are unchanged
  on the wire: a launch is `{target: repo+fresh, trigger: files}` and a schedule is `{trigger: at}`.
  A missed occurrence past its grace and a spent `once` both KEEP their row now (the old code deleted
  the row, prompt text and all, and emitted nothing); `runNow` still does not spend the occurrence,
  and a launch run early still names the files it went without — but ONLY that run: `missing` is
  assigned by `fire()`/`block()`, never merged, or a launch that waited, got its upload and ran
  perfectly keeps saying it went without a file that is sitting right there. **A `sessionId` is
  per-boot for a PTY and is NOT under tmux**, so it is no longer dropped on load: `reconcile()` runs
  after `sessions.rediscover()` and clears only the ids whose session did not come back — with the
  ids cleared, a finished fan-out could never be followed up (`followUp()` re-drives existing
  sessions and never spawns). Migrates `launches.json` /
  `schedules.json` on first boot and renames each `*.migrated`. `e2e-intent.mjs`, `e2e-launchwait.mjs`,
  `e2e-schedule.mjs`, `e2e-tmux.mjs`.

#### *Let past the budget* lifts ONE rung — `intent.waive` and `Intent.pastBudget`

The re-time sheet had a bulk *run all 4 now, past the budget*, and it sent
`intent.run` per row. `runNow` skips the whole ladder — it is one row's tap,
and a tap is not a pick — so four queued rows in one repo, each `serial`,
`holdForHost`, started in parallel in one
worktree. What the person wanted was the budget out of the way and every other
wait kept. So the waiver is a persisted row fact, `pastBudget: true`, which
rung 2 and the `budget` trigger skip and nothing below them reads: serial,
`hostBusy` and `noSlot` still hold the row. It is set by a new
additive message rather than an `intent.update` patch key, for two reasons:
`update()` forces `queued`, refuses failed rows and re-arms clocks, none of
which a waiver should do; and an older host acks an unknown patch key `ok`
while it IGNORES an unknown `t` — so against an old daemon the rows stay held
(fails closed) instead of the phone saying "let past" over nothing.

Its lifetime is ONE start **inside the window it was granted in**. The first
version was a bare `true` that lived until the row started, and rung 2 sits
ABOVE rung 3, so every auto row over budget read *budget* — including a one-off
for tomorrow 09:00. Waived at 20:00, it fired tomorrow past a fresh block
nobody had seen. So `pastBudget` is `{ until }` now, the LATEST reset among the
ceilings tripped when `waive()` runs (`budgetWaiverUntil` over the same
`budgetOver()` that `bdd2968`'s before-reset `budgetPass` reads — the two are
one shape of answer, a lift that ends at a reset), and `budgetHold` is the ONE
function asking both: a live waiver lifts every tripped cap, a `budgetPass`
only its own window's. `budgetWaived(i, now)` is the reading everyone shares —
rung 2, the `budget` trigger, the tick's sweep that DROPS an expired waiver (so
no phone draws a chip over a row the budget holds again) and the
phone's chip. `waive()` refuses in words when nothing is tripped or no tripped
ceiling says when it resets (no window ⇒ nothing to scope to, never a guessed
one), and on an archived row. `cleanIntentRow` DROPS the legacy `true`: a waiver
with no window cannot be scoped, and dropping it only makes the row wait. The
phone offers the waiver only for rows that would run NOW (`isBudgetHeld`: no
future `nextAt`, a chain's predecessor settled) — the same test the header's ⌛
count reads.

**It stays on through `starting`** and is cleared once `execute()` returns on
every outcome but a provable `retry`; the tick never evaluates a starting row,
so it is inert there. That is what lets a restart mid-start that reconciles to
*absent — nothing ran, queued again* hand back a row still let past; the other
reconcile outcomes (landed, lost recurring occurrence, the failures) clear it.
The window-skip branch, `recordMissed`, `settle()` and `revive()` clear it;
`upsert()` carries it like every other host field a draft cannot say. A
recurring rule let past the budget therefore runs exactly one occurrence past
it, and its F14 child inherits it, `until` and all (`workItemInherits`, the
rule still carrying it while `execute()` runs). `intent.post` strips it (and
`budgetPass`) off the wire — only `waive()` and the host's own drafts write it,
which is why `post()` itself stays permissive.

**A bulk verb never reaches `runNow`**; `packages/web/src/bulkverbs.test.mjs`
counts the `intent.run`, `schedule.run` and `launch.run` call sites in
`App.tsx` so a new loop is a test failure, not a review miss.
`packages/host/test/pastbudget.test.mjs` pins the incident.
Its automatic sibling is `Intent.budgetPass` (below, *A row timed BEFORE a reset*): the waiver is a
PERSON lifting every cap for one start, the pass is the host lifting ONE window's cap for a row timed
to spend what is left before that window resets. A row its pass is lifting is not budget-held, and
one whose time has not come is not due, so neither is counted into *let these N past the budget*;
one the OTHER window's cap holds is, because only the waiver can lift that.

#### A restart while the turn is still running

2026-09-24, 18:51:57: a restart found twelve backlog items mid-turn, each in its own
`backlog · <repo> · <label>` session, all alive under tmux (tmux is the one substrate). Nine were
settled `done` — *"the host restarted after this was delivered — the conversation log has it"* —
while their `.jsonl` files kept growing. `reconcileOne` read `landed` as `done`, and `logVerdict`
only ever says the USER turn is in the log: a turn still running writes exactly the same line.

**Why the decision is deferred, not made.** At reconcile time a re-attached session knows nothing:
`reattach()` → `register()` starts it `hooksActive:false, turnActive:false, stopCount:0`,
`sessionIdleMs` is null until its first byte, and `autoFireBlocker` says it *hasn't printed
anything yet*. So `reconcileOne` re-adopts the row — `running`, a fresh `stopBase` at the current
count, `watchMode` `"turn"`, `blockDetail` saying it is being watched across a restart, the id in
the in-memory `readopted` set — and the two ordinary endings settle it. **Its Stop** reaches the
re-attached session (`routeHook` matches `claudeSessionId`), passes the baseline, and `onTurnEnded`
completes it: *"…its turn finished afterwards — the conversation log has it"*. **Silence**, for a
session still unhooked (after a restart that is every session until its first hook event, and the
ONLY path for a turn that finished while the host was down — its Stop went nowhere): `sweepRunning`
completes it past `idleWindowMs` with *"…the session has gone quiet since"*. A fan-out target
(`"hook"`) is re-adopted as `"turn"` for exactly that reason. A re-adopted row shields its session
from the reaper like any running row (`reapable()`).

**The `awaitingInput` gap, closed on the way.** `sweepRunning` skipped a PARSED box
(`sessionHasPrompt`) but not a dialog the detector could not read: `awaitingInput` rode on
`deps.sessions()` and the sweep never asked. It does now, for every running row — silence under an
open dialog is a person being waited on, not an ending.

**A session that did not come back** can say nothing about how far its turn got, so the row is
`failed` (a standing rule: `queued`, `ok:false`, re-armed) with a sentence sending the reader to
*Recently closed* or the archive — never `done`, and never requeued, because the words ARE in that
conversation. At the usage limit it is left `running` and the first tick's `sweepRunning` hands it
to `endWithDeadSession`, which follows the resurrection by the ordinary rule below.

**Three ways the silence could lie, closed after review.** *Copy-mode*: a pane can outlive the
daemon in tmux copy-mode (`reattach` reads it back), where the client shows history and no live
bytes arrive — so the turn runs on underneath a perfectly silent PTY. `main.ts` hands the store
`sessionIdleMs` = `null` for such a pane (`SessionManager.inCopyMode`; the store is that dep's only
reader), and `null` + alive is "no reading", never quiet. *A `Notification` is not a turn*:
`hooksActive` flips on ANY hook, and the first one after a restart is often the `idle_prompt` a
minute after a turn that ended while the host was down — whose Stop went nowhere. A hooked row then
waited for ever. Rather than change what `hooksActive` means (it gates delivery readiness,
`autoFireBlocker`, `markIdle` and the Stop verifier), the session records `turnHookSeen` — a
`SessionStart`/`UserPromptSubmit`/`Stop` since this process attached — and `sweepRunning` treats a
hooked session that has seen none as unhooked (IntentDeps `turnHookSeen`, optional, absent ⇒ the old
behaviour). *A lost Stop*: the hook is a `curl -m 2` with no retry, and a hooked row whose Stop never
arrived held its session — and, because `reapable()` exempts a session with a running row, an
automatic slot — for the life of the process. `sweepRunning` now FAILS (never `done`; a standing
rule goes back to `queued`, `ok:false`) a hooked row silent for `REAP_CEILING_MS` — the reaper's
own number, exported from `backlog.ts` and handed over as `reapCeilingMs` so there is one
definition — saying no turn-end signal arrived. A visible box or `awaitingInput` still exempts it:
that silence is a person being waited on. And `fail`'s standing-rule branch now clears `sessionId` (a
row back in the queue is aimed at nothing yet); a failed ONE-OFF keeps it, dead or not, because a
fan-out run is rebuilt from its rows and each target still names the session it opened
(`e2e-fanout.mjs` pins that, and the activity sheet reads it).

**Not fixed, not worsened:** a session that stopped at the usage limit and was NOT yet reopened
when the host restarted is not known to have died at the limit — `diedAtLimit` for a session the
host no longer holds reads `.waterplane/revived.json`, which only `doResurrect` writes — so its row takes
the session-gone path instead of following. Pre-existing; the restart subsection does not change it.

**Caveats, accepted.** A person who attaches and types a turn of their own before the silence sweep
fires completes the row on THEIR Stop. And an `alive` + `absent` verdict on a delivery cut
mid-typing requeues into a NEW session while the old composer may still hold the text — pre-existing,
unchanged. `intentsched.test.mjs` §13, `scripts/e2e-tmux.mjs` (a busy loop plays the turn across a
SIGKILL), `scripts/e2e-fanout.mjs` (targets that died with a PTY host end `failed`, never `done`).

#### Following a resurrection instead of requeueing it

`endWithDeadSession` requeues a `running` row whose session died AT THE USAGE LIMIT, and for the
shared-backlog-session model that was right: `resolveRepoSession` followed the resurrection, so the
requeued row landed back in the same conversation. For a row whose session was opened FOR IT, a
requeue runs the work **twice** — `sessions.ts` reopens that very conversation with `--continue` at
the reset AND the queued row opens a second fresh session to run the same words in. Nothing about
that shows on a screen: two agents, two sessions, one item, both of them looking correct.

So a limit exit on a row with `needsSlot(row)` true is asked a different question first. If
`revivedSessionFor(deadSessionId)` answers, the row is re-aimed (`target` → `{kind:"session", sessionId:
revived}`, `sessionId` and a FRESH `stopBase`, since the old count died with the PTY) and stays
`running`. If it does not answer yet, the row is held `running` — never `queued`, which is the whole
point — with `blockDetail` *"its session stopped at the usage limit — following it to the reopened
one"*, and `sweepRunning` re-enters the same path every tick until the revival appears. It is the
move the tick already made for a `session` target, extended to the row that had no target to re-aim
because its session was its own.

**The exemption is about the ROW, and it used to be read off the TARGET the row happened to wear.**
`needsSlot(row)` asks "does this row open its own session", which is true on the way INTO the first
wall and false on the way out of it — the re-aim above rewrites `target` to `{kind:"session",
sessionId: S2}`. So at the SECOND wall the row took the ordinary branch (`queued`, *"it will run
again when the session reopens"*), and the tick's own `session`-target re-aim then pointed it at S3
and `targetVerdict` answered `deliver`: the whole item typed into the conversation that had just
`--continue`d it and was already resuming it. The words run twice, which is the one thing this store
exists to prevent.

And it is not an edge. `maybeScheduleResurrect` reopens a WEEKLY-limited session at `now + 5_000`
("an upgraded plan continues now"), up to `LIMIT_MAX_ATTEMPTS`: S2 opens five seconds later and hits
the same wall **by construction**, so every weekly wall is a two-wall sequence and the first S_n that
actually serves gets the item a second time. `Intent.followed` is the fact, written at the moment the
manager learns it (beside the re-aim that destroys the evidence) and persisted for the reason
everything else here is — the gap to a reset is HOURS, and a restart inside one must not turn the row
back into one that can be requeued. The condition is now `diedAtLimit && (needsSlot(row) ||
row.followed)`, and `fire()` clears the flag, because it is a fact about one run's session.

`scripts/e2e-resurrect-item.mjs` pins it: the row is walked through TWO walls, three sessions born in
that repo all told, never queued, the requeue sentence never said, and the words typed once.

**That question is asked about the SESSION, and it used to be asked about the directory.**
`revivedSessionFor` was `sessions.runningSessionFor(cwd)` — the newest live session whose cwd matches,
whichever it was — and the gap between a limit exit and its reset is HOURS. In that window a person
opens a session by hand in that repo (or taps the sheet's *open a session here*), and the row was
re-aimed at the session they were driving: `target = {session}`, `sessionId = <theirs>`, `stopBase`
taken there. Their next turn ending completed the item — *"its turn finished"* — for work that had
never run; and at the reset the real `--continue` reopened the item's own conversation and finished
it with nobody watching, so if that resurrection then failed (attempts cap) the work was lost under a
`done` row. Under the shared-session model the same weakness existed at `pass()`'s `session` re-aim,
but it only ever pointed at a session that was already somebody's; here it was the default path of
every fired item.

`SessionManager` now records the pairing where both ids are known for certain — `doResurrect` writes
dead id → new id into `revivedBy` — and `revivedSessionFor(deadSessionId)` follows that chain (two
walls in one item is a real sequence) and answers `null` unless it ends on a session that is actually
RUNNING. Memory-only, bounded, and deliberately: the resurrection TIMER is memory too, so after a
restart there is no resurrection to follow and `null` is the honest answer — restart reconciliation
then has the row, with the CLI's own dated log as its evidence. `IntentDeps.revivedSessionFor` takes
a session id, and `intentsched.test.mjs` pins that it is handed one.

#### A `retry` gives the occurrence back, or the prompt never runs

`fire()` SPENDS an `at` row's occurrence before the executor is invoked — `lastOccurrence` stamped,
`nextAt` re-armed — and that ordering is the whole of this module: a crash in the gap leaves a row
that is visibly stuck rather than a sweep that runs twice on boot. It is right for everything that
spends an occurrence by RUNNING. `retry` is the one verdict that says the opposite — *provably
nothing was typed* — and the retry branch handed the row back to the queue without giving the
occurrence back with it.

For a one-off that is fatal, and `isTimedWorkRow` is what made it reachable: a one-off with a clock
takes `freshSession`'s AWAITED backlog branch now, which is the only executor that can answer `retry`
at all (a full pty table, `notready`, an ambiguous echo). So the row went back to `queued` with
`nextAt: null`, and the next tick's rung 3, finding a non-recurring `at` with no occurrence left,
wrote the gravestone: *"that instant has passed and this was a one-off — post it again if you still
want it"*. The instant had not passed. The spawn had failed. Reproduced against the built store — a
`once` row due one second ago whose executor answers `retry` exactly once:

```
once after tick 1: queued attempts=1 nextAt=null
once after tick 2: failed attempts=1 ran=1   | that instant has passed and this was a one-off…
idle (control)  tick 2: done ran=2           | delivered
```

Zero runs, and the sentence on the row tells the person to retype a prompt the daemon never typed —
this repo's worst failure class, landing on exactly the rows the change had just moved into the
backlog. `unspend()` is the fix: for a NON-RECURRING `at`, `nextAt` goes back to the occurrence and
`lastOccurrence` is cleared. `clearedOccurrence` is restored with it, and that is a statement of fact
rather than a kindness — reaching `fire()` IS rung 3 having released that occurrence, so the retry
must not be judged a second time against a grace the first attempt spent. `INTENT_MAX_ATTEMPTS`
bounds the loop, as it already did.

A `window oneShot` row failed worse-shaped: `armFrom` finds the FOLLOWING reset perfectly happily, so
a retried row was left armed a reset out and ran, silently, at a moment nobody chose.

Recurring rules are deliberately untouched. Their occurrence is one of many and the next one is
already placed; handing this one back would arm the same instant twice, which is this file firing a
schedule twice by another route — the standing-policy reading `reconcileOne` and `recordMissed` both
take. `reconcileOne`'s `absent` verdict, though, IS the same proof `retry` is (a readable log without
the words), and it had the same hole: a restart mid-delivery wrote *"nothing ran, so it is queued
again"* onto a row with nothing left to be queued for, and the next tick overwrote that with the
gravestone. Same answer, same helper. `intentsched.test.mjs` §11 holds all of it, controls included
— an identical `idle` row, and a weekly rule that must keep the old behaviour.

#### `intents.json` that is corrupt, or from a newer host

**Corrupt** (does not parse, or is not `{ schema, intents }` / an array): `readJsonGuardedDetail`
moves it to `intents.json.corrupt-<ts>`, the store starts empty, and `main.ts` puts a `backlog` feed
row up saying where the bytes went (`storeNotice()`). The old `catch { /* fresh host */ }` booted too
— and its first `persist()` erased the only copy. **A NEWER `schema`** than `STORE_SCHEMA`: the rows
are read as far as `cleanIntentRow` understands them, and the store is **read-only for this boot** —
`persist()` and `archive()` write nothing, `post()`/`upsert()` refuse in words (`ok` means on disk),
`pass()` and `runNow` fire nothing (a `starting` that cannot reach the disk is a row the next restart
may run twice), and the legacy imports are skipped (they rename their source). The feed row says to
update the host. Never downgrade the file. `packages/host/test/intentstorefile.test.mjs`.

#### `intents.json` schema 2 and 3, and the `.bak`

The file was a bare ARRAY (schema 1) and is now `{ schema, intents: [...] }`. The number is a ladder
of conversions that have run. **2** records one thing: every `{kind:"repo"}` row in it has been
re-read as `{kind:"repo", fresh:true}` — i.e. every work item that was queued for its repo's one
shared backlog session now opens a session of its own. `cleanTarget` performs the conversion, on the one path every row enters through; `load()` only
says it happened, so a host that finds `schema: 2` does not write the backup a second time. Both
shapes are read, because an e2e writes a v1 array on purpose to exercise exactly that path.

**3** records the other one: the LEGACY two-row shape has been folded. Before `isTimedWorkRow`, a
one-off `at` row with `origin: schedule:work` did not run its own words — it made a CHILD backlog
item and settled itself `done` with the child's id, so one piece of work was two rows. That shape is
gone, but eight of those parents are in the live store, and under the new classification they are
BACKLOG rows: the repo's backlog showed each piece of work twice, once as the session that ran it and
once as a parent with a clock chip, no session, no *open*, and a *re-fire* that would type the words
again; and the spent-clocks foot counted them as timed items that "have been and gone — run or
missed", which they neither did. `foldLegacyWorkParents()` archives a timed WORK row whose
`result.childId` names a row this store still holds — `archived` is rung 1 of the ladder (*set aside
— bring it back to let it run*), so nothing fires, nothing is deleted and the fold is one tap from
being undone. A `childId` pointing at a row that has been compacted away is LEFT ALONE: the parent is
then the only account of that work left.

The schema bump is what makes it run ONCE EVER rather than once per boot, and that is the whole
reason it is a number on the file rather than a pass over the rows. The fold is a judgement a person
may disagree with, restarts here are routine, and a conversion re-derived from the rows would undo
their *bring it back* on the next one. The mark is written even when nothing was folded — a
conversion that found nothing to do is still a conversion that has run.

The `*.bak` beside it is the same posture every other conversion in this store takes — the words were
the user's and a conversion nobody can check is a conversion nobody can trust — and it is also the
rollback: an older host reads only the array form, and the copy beside the file IS that array. The
copy is written BEFORE the new file, which is the only ordering in which a crash between the two
loses nothing.

#### `noteSession` — a row says where it is running before it finishes running

An executor that OPENS a session and then delivers into it holds its row in `starting` for the whole
delivery — seconds, while `deliverPrompt` proves what it typed — and `ExecutorResult.sessionId`
cannot help, because it arrives at the end. For that whole window the row rendered as running with no
session on it: an item plainly in flight, and *open the session* leading nowhere. `noteSession(id,
sessionId)` is what the executor calls the moment the session exists. It also takes the completion
baseline there, which is the earliest honest moment for it — the session is up and nothing has been
typed into it yet, so the first `Stop` past that count is genuinely this row's turn ending; on a fast
turn the hook used to arrive against a `starting` row with no baseline at all and was dropped.

#### Recurrence decides the list — and a one-off runs itself

An `at` trigger was read as one thing, and it is two. A **standing rule** is a clock to arm, pause
and skip; a **one-off aimed at one place** is waiting work whose WHEN happens to be an instant. The
second is exactly the argument `isBacklogRow` already made for `after` — *"a chained item is a work
item whose WHEN happens to be an event… there is no recurrence, no clock to arm, nothing for the
schedule sheet to pause"* — one trigger over.

It was found in a live store rather than on a screen, which is why it lasted through two earlier
passes over the same seam: **9 live `at` rows on the author's desktop, every one of them one-off,
zero recurring; seven of them `failed`.** The Schedules sheet was, in practice, a second backlog with
clocks on it — and because `isBacklogRow` excluded `at`, none of those rows was in any repo's
backlog, so no backlog feature could see one, and the user
asked for the third time why "scheduled tasks and backlogs" were two things.

`@waterplane/shared`'s **`isTimedWorkRow`** is the whole classification: an `at` trigger whose rule does not
recur (`ruleRecurs`, so `oneShot` counts, not just `kind: "once"`), a prompt payload, aimed at ONE
place (`repo` or `session`), and not a fan-out child. Such a row is `isBacklogRow` and is NOT
`isScheduleRow`. A recurring rule of any target stays a card, and so does a one-off **sweep**
(`repos`) — it names every repo it touches and has no single backlog to live in. **It is DERIVED,
never stored:** an edit that flips *tonight* to *every Thursday* moves the row between the two lists
on the next read, with nothing to migrate and no field on disk free to disagree with the trigger
beside it. `intentKind`'s order is unchanged; `schedule` simply stops claiming these and they fall
through to `work`.

Three rules in `intents/` turn on it (`execute()` and `fire()` in `fire.ts`, `update()` in `write.ts`), and each was wrong for a one-off before it existed:

- **`execute()` hands a `schedule:work` row to `workItem` only when `isScheduleRow`.** A recurring
  rule outlives each occurrence, so each occurrence needs a row of its own to be the account of — F14
  and `workItemInherits` are unchanged and now describe that case only. A one-off has nothing to
  outlive, and it falls through to `freshSession`'s AWAITED branch, which `isBacklogRow` is the one
  line gating: its own session (`backlog · <repo> · <label>`), `startPrompt` + `deliverChain`,
  `watch: "turn"`, `deliveryError`'s wording, the `retry`-only requeue. `serial` and `holdForHost`
  are already on the row (`scheduleToIntent` sets both from `waitUntilFree`), so rungs 4 and 4.5 hold
  it exactly as the tick always meant to.
- **`fire()` no longer returns a hand-run timed WORK row to `queued`.** That branch keeps a promise
  — *this does not use up the next scheduled run* — about a row that HAS a next run. A one-off has
  none, and kept, the branch put an item that had just run straight back in the queue.
- **`update()` gained one carve-out**, the same shape as `runNow`'s: a **`failed`** timed work row,
  patched with a **`trigger`**, is revived (`queued`, and the field set `requeue()` clears). Each
  clause of that gate earns its place — `done` ran and `canceled` was called off, neither is owed
  anything; a standing rule never terminates and a spent sweep is the schedule sheet's; and a
  text-only patch on a failed row is still refused, because rewording a gravestone quietly turned it
  back into pending work. Dropping the clock (`{trigger: {kind: "idle"}}`) also drops `nextAt`,
  `lastOccurrence` and `clearedOccurrence`; re-clocking it arms from scratch (`armNew`), never from
  the spent occurrence, and a `once` still past its grace arms to `null` and is failed again in its
  own words.

On the wire, **nothing moved.** `PROTOCOL_VERSION` stays 1, `scheduleToIntent` is untouched and
`schedule.save` still accepts a one-off, so an APK pinned to an old bundle saves one exactly as it
did and still gets its ack. Only `intentToSchedule` changed: it answers `null` for a timed work row,
which is the precedent it already set for a non-`at` row — a list that has no vocabulary for a row
does not show it with its fields missing, it does not show it. `BacklogItem` gained two OPTIONAL
fields instead: `at { rule, graceMin, nextAt }` (the WHOLE rule, never a rendered sentence, for
`intentToSchedule`'s reason — quiet hours and the headroom guard are clauses on the rule, and a field
list is a list to forget the newest one from) and `holdForHost`. Absent = the row it always was.
**`main.ts`'s `onChange` sends a clocked row to BOTH lists.** It keyed the schedule broadcast on
`isScheduleRow` and the backlog broadcast on `isBacklogRow` — each row to the list it belongs to NOW,
which is right for every row whose list cannot change. Classification is derived, so a timed row's
list CAN change, and moving between them by editing *once* → *every week* is the point of all this.
The phone's backlog copy is only ever replaced by a `backlog.list` frame — `intent.changed` never
touches it, and nothing on the phone re-asks — so the row it had just left sat in the Backlog sheet
with its old clock chip until the socket reconnected, and the reverse direction left a stale card in
Schedules. Neither list can say "this left me"; only the pair of them can. So any `at` row re-sends
both snapshots: it MAY have just crossed, and the cost is one small extra list per transition of a
clocked row against a phantom of the very edit this exists for. The one crossing no test of the new
row can see is a clock being taken AWAY — there is no clock left to key off — so `update()`
broadcasts the bare `onChange()` when a patch changes the trigger's kind, which is the shape that
already means "the whole store moved". Pinned in `e2e-timedwork.mjs` §7, on the FRAMES and over a
deliberately quiesced socket: both lists are also re-sent by ordinary churn, so "the row is gone from
the list" passes for the wrong reason the moment anything else in the store moves.

**…and so does the notification it settles under.** `intents.on("settled")` branched on
`trigger.kind === "at"` too, so a timed work row announced itself as *"Scheduled: …"* / *"Schedule
failed: …"* — which put a backlog item's outcome behind the **`info`** notification preference
(`notifyprefs.ts`), the one a person turns down to stop hearing about clocks, and gave it no
`sessionId`, so the tap opened nothing. It is `isScheduleRow` now, so a one-off falls through to the
same *Backlog item done* / *Backlog item not delivered* line every other work item uses: governed by
the **`backlog`** preference, tagged `backlog`, carrying the session it ran in so the notification
opens that conversation. A standing rule and a one-off sweep keep the schedule wording, which is the
only thing either of them is. `missed` is untouched and needs nothing: `recordMissed` is only ever
reached by a rule that HAS a next occurrence, since a non-recurring row past its grace fails at rung
3 instead. **`skipped` is untouched and is still wrong for a one-off**, which is a pre-existing hole
this made easier to reach: a `window` rule marked `oneShot` whose condition says no settles `failed`
with `nextAt: null`, and the notification says *"Nothing ran; the next occurrence is armed"* about a
row that has none. It was as wrong for a one-off SWEEP before any of this; it is written down here
rather than fixed in passing, because the sentence is a `notifyprefs` question with no test layer of
its own yet.

**F6, checked and intact.** The audit that found the above also reported that `waitUntilFree` was
being lost on a round trip, because four failed rows carried `holdForHost: true` while "their own
rule said `waitUntilFree: false`". It is not lost, in either direction: that flag lives on
`ScheduleEntry` and never on `ScheduleRule`, so it was read off the wrong object. What was missing
was a PIN, and `intentsched.test.mjs` now has it both ways — entry → `upsert` → `intentToSchedule`
keeps `true`, half a tick reads back as absent, and an entry without it comes back with the key
absent rather than `false` (the phone's `seedFromIntent` reads the box with the same expression, so
one direction was never enough).

**F7 — `upsert()` carries what `ScheduleEntry` cannot say.** The same round trip found a worse
hole than F6's, and this one was real. `ScheduleEntry` is a lossy view of an intent: it says when,
what and where, and it cannot say what the row is CALLED, where it sits in a list, whether somebody
dragged it there, whether it is set aside, or how many times it has been put back. Every one of
those is the HOST's field, and `upsert()` rebuilds the row from the DRAFT — so a field left to the
spread alone is a field this path DELETES.

It bit because a one-off with a clock is now a BACKLOG row (`isTimedWorkRow`). A person titles it in
the backlog's own editor, stamped `hand` — the one author no machine may write over — and later
changes its time in the send sheet. That is `schedule.save` → `scheduleToIntent` → `upsert()`, and
the title, the kind and BOTH authors came back out gone. Worse than gone: the row was then untitled,
so the next naming pass wrote machine words into the field a person had typed in, which is the single
failure the whole `NameAuthor` apparatus exists to make impossible. This is `revivedShape`'s rule —
*what a row is CALLED is not a fact about the run that just failed* — one path over, and
`revivedShape` had it written down while the other rebuild-from-draft path did not.

The four naming fields, `order`/`handOrdered`/`archived` and `requeues`/`requeueCount` are therefore
carried from `prev` when the draft is silent about them, PAIRWISE for the two naming halves, exactly
the treatment `lastOccurrence` and `result` already had. A draft that DOES name a title means it
(`intent.post` can send one, and `cleanIntentRow` drops a value whose author is missing either way).
The audit of the file's other rebuild-from-draft paths found no second instance: `post()` returns the
existing row untouched when the id is already known, `update()`/`retarget()` spread the patch over
the ROW rather than over a draft, and `migrateFile()` skips any id the store already holds.
`intentsched.test.mjs` pins it — title, stamp, kind, position, hand-placement and archived all
survive a re-timing, and a draft that names a headline still wins.

`scripts/e2e-timedwork.mjs` is the end-to-end half: saved through `schedule.save`, listed in
`backlog.list` and not in `schedule.list`, fired once in a session of its own with no child row, a
missed one still in the backlog and re-firable, *drop the clock* rescuing another, and a weekly rule
still minting a child per occurrence.

#### Putting a failed row back in the queue

An assessment judges `queued`, `blocked` and `failed` rows, and until this landed applying *still
wanted* to one wrote a sort position and nothing else. For a queued row that is the whole verdict.
For a **failed** row it is nothing at all: the row is terminal, the tick's ladder never looks at it
again, and a position in an order the row is not in changes nothing anybody could observe — while
the sheet said "position 1 in the order" about exactly that row. Measured on the desktop this was
written on: the usmc backlog was 0 queued and 19 failed, so the only verdict the run could usefully
reach was a no-op.

So there is one private transition, `revive(row, entry)`, and two public verbs over it.

**The transition.** `state = "queued"`, and then three lists that each earn their place:

| cleared | kept | untouched |
|---|---|---|
| `attempts`, `startedAt`, `settledAt`, `sessionId`, `dismissedAt`, `blockReason`, `blockDetail`, `missing`, `followed`, `clearedOccurrence` | `result` | `id`, `cwd`, `payload`, `target`, `serial`, `holdForHost`, `auto`, `order`, `handOrdered`, `label`, `title`, `origin`, `groupId`, `createdAt` |

Everything cleared is an account of the run that just ended, or of a ladder verdict about to be
re-derived. Three of them are not cosmetic: a queued row still wearing `startedAt` renders as having
started, one still wearing `sessionId` offers a tap into somebody else's session, and one still
wearing `dismissedAt` is pending work `compact()` is already allowed to evict.

**`result` is KEPT**, which is the decision most likely to be "tidied" later. A re-queue is not a
claim that the run never happened — the row says *queued, and this is how it went last time* until
the next run overwrites it. That is already the posture on the other side: `adapters.ts`'
`intentToBacklogItem` reads `error` only on a row whose STATUS is failed, so a queued row's `result`
renders as history rather than as a red line. Clearing it would lose the failure at the exact moment
somebody decided to do something about it. The history entry (`IntentRequeue`) carries a COPY of it,
so after the next run the row says how it went this time and `requeues[last].result` is the only
account of the time before. Capped by COUNT at `REQUEUE_KEEP`, newest kept, nothing inside an entry
ever clipped — `cleanIntentRow` applies the same cap on the way in.

**The cap is on the WORDS, and the NUMBER is `requeueCount`.** `BacklogItem.requeued.n` read
`requeues.length` for its first version and was wrong from the sixth re-queue on: the list stops at
five because it carries sentences, so a row put back eleven times said *(5th time)* for ever, on a
chip a person reads as a warning. `revive()` bumps an uncapped `Intent.requeueCount` instead, and
`adapters.ts` reads that and **nothing else** — no fallback to the length, which would put the wrong
number back for exactly the rows that have been around longest. The one legitimate read of
`requeues.length` is the FLOOR `revive()` takes once for a row written before the field existed
(four entries and no count: four is a better first answer than one). `cleanIntentRow` refuses
anything but a positive integer, and absent means nobody counted — never zero, never a stale five.

**`origin` is never rewritten.** It is CLASSIFICATION — `scheduleIdFromOrigin` reads a rule's id back
out of it, and the fan-out markers are read the same way — so stamping "an assessment put this back"
there would re-file the row under a rule that does not exist. Provenance is `requeues[].by`, which is
the field that exists to say so, and the wire flattens the last entry onto `BacklogItem.requeued`.

**`requeue(id, opts?)`** is the old verb, for its one caller: `backlog.ts`'s re-fire button passes
`{allowDone: true, by: "run"}`. `allowDone` because "run it again" is meant about work that RAN —
without it a `done` row is refused, so the two sentences stay apart. `by` because the entry is the
row's only account of who put it back and what they meant by it, and **that is a fact only the call
site has**: `run` is *put back only as the first half of running it now* (this button, and `runNow`'s
failed branch, both of which fire the row in the same breath), `hand` is a tap on *put it back* that
leaves it waiting, `assess` is a proposal somebody approved. The default is `hand`.

**`requeueFailed(id, by, opts?)`** is the new one, and **only a `failed` row passes**. That is the safety
rather than a limitation: `AssessMutations.requeue` is read off the run's START snapshot, twenty
minutes old, so it means "the person approved putting these back" and never "these are failed right
now". The live state is re-asked here, which is what makes a LATE apply — or a re-queue queued
offline on a phone and delivered an hour later — safe to perform rather than something that has to
expire. Every refusal is a sentence, and `done` and `canceled` get their own rather than a shared
"it is already X", because the next move differs and a refusal that does not name it is a dead end
on a phone:

| state | refusal |
|---|---|
| gone | *that intent is gone* |
| `starting` / `running` | *it is already running* |
| `queued` / `blocked` | *it is already waiting its turn* |
| `done` | *it already ran — a done item is re-fired, not put back in the queue* |
| `canceled` | *it was called off — post it again if you still want it* |
| at `PENDING_MAX` | the same sentence `post()` refuses with |

**…and the state is only half the question. The other half is whether the revived row could get
anywhere**, which is asked BEFORE anything is written: `wouldNotRun()` runs `intentVerdict` over a
COPY of the row as the transition would leave it (`revivedShape()` — the same function `revive()`
applies, so the probe is never about a row nobody is about to write), with the facts a tick supplies.
Three outcomes are refused:

| shape | what would happen | refusal |
|---|---|---|
| a chain whose predecessor is gone, archived or recurring | `intentVerdict` fails it on the very next tick, with the sentence it is already wearing | *it would stop again straight away: &lt;the ladder's own detail&gt;* |
| a `{kind: "session"}` target whose session has closed | rung 5 answers `sessionGone`, and nothing in this store ever re-aims it | *it would wait for ever: …* |
| an archived row | `buildAssessInput` filters on STATE, so an unscoped run judges set-aside rows; rung 1 then holds them at *set aside* for ever | *it is set aside — bring it back first, …* |

The row is left `failed`, uncounted and unmutated, and nothing is announced. The failure that makes
this a rung rather than a nicety is the SENTENCE: Apply says "19 put back in the queue … they run
again when their turn comes", and before this it was untrue of several of them at the moment it was
printed — the phone showed a history entry, a list re-render and a second gravestone one tick later.

**The ordinary waits are NOT refused, and that list is the whole safety of the rule**: the budget, a
free slot, `serial`, `holdForHost`, quiet hours, auto-fire switched off, a live chain still running.
Every one of those is exactly what *when its turn comes* means, and a rung that read them as "it
would not run" would be a phone that will not put anything back while the desktop is busy.

`archived` is asked on the ROW rather than off the verdict, because rung 1 turns both it and
auto-fire-being-off into a `gate` wait and one of those two is a row that runs the moment a switch
flips. `knownDirs` is the one fact the pre-flight cannot go and get — it is async and this verb is
not — so the last listing a pass took is reused and a `repos` row is NOT judged when there has never
been one: absent means nobody said, never "none of those repos exist".

**The clock is dropped.** A failed `isTimedWorkRow` row carries `nextAt: null` and an instant in the
past, so putting it back as it was queues a row rung 3 will fail again on the next tick for the only
reason it can — that instant has passed. The person taps *still wanted* and watches it die of the
same sentence, which is this bug moved two seconds later. So `requeueFailed` sets `{kind: "idle"}`
and clears `nextAt`/`lastOccurrence`/`clearedOccurrence` — exactly what the phone's *drop the clock*
does through `update()`'s carve-out, and the same trade: it runs in its turn instead of at a time
that is gone. It is a change to what somebody asked for, so the row SAYS it (`clockDropped: true`)
rather than being quietly a different row afterwards. A trigger-KIND change also needs the BARE
`deps.onChange()` on top of the row's own, for `update()`'s reason: a row LEAVING a list is not
expressible as a changed row.

**Nothing is emitted.** `emit("requeued", …)` is the usage-limit channel — `main.ts` turns it into a
"Backlog paused" push about work the HOST parked. A person's tap is not that, and a notification
saying the backlog was paused because they asked for something to run is worse than silence. The tap
gets `onChange(row)` and `kick()` — **unless the caller passed `{kick: false}`, which is a
correctness option and not a tuning one.** A kick runs a pass synchronously as far as its first
`await`, so a caller with more to write has to be able to withhold it: `applyProposal` writes N
re-queues and then the approved ranks and calls `intents.kick()` ONCE at the end (`AssessIntents`
carries `kick` for exactly this), and `runNow` fires the row itself. Before that, applying nineteen
verdicts fired the FIRST revived row while the other eighteen revives and the whole rank loop had
still to happen: and the row went without the approved order.

**The chain.** `chainFacts()` supplies `settled` and `knownIntents` from one walk and they answer
differently about a revived row, which is what makes this safe mid-chain: it is dropped from
`settled` the moment it is not terminal, so a successor waiting on it waits for the NEW finish rather
than inheriting the old one; it stays in `knownIntents`, so that successor WAITS rather than failing
with "the row it was waiting for is gone"; and a successor that has **already** failed is not revived
by its predecessor coming back — nothing walks forward, and putting a chain back is a decision per
row.

**And `runNow` on a failed row now fires it.** That branch used to answer *it is already failed* while
`ActivitySheet` offered *run it now* on exactly those rows: the phone showed the verb, the host
refused it for being in the state the verb exists for. It goes through
`requeueFailed(id, {kind: "run"}, {kick: false})` first — so the whole transition happens, including
the history entry — and then falls through to `fire()`. `done` and `canceled` are refused exactly as
before.

**Not kicked, and `fire()` guards the claim.** The first version kicked and then fired the same row,
and the only thing between that and a double fire was the kicked pass happening to yield
(`await Promise.resolve()`) before its claim. In one ordering the pass gets further: a chain fail, or a
failed one-off SWEEP (`isTimedWorkRow` is false for `repos`, so its `nextAt: null` clock is not
dropped and rung 3 gravestones it) settles the row `failed` synchronously, and `runNow` then started
a row this store had just written down as over. So the tap does not invite the tick — the sentence
beside the spent-one-off carve-out, *nothing reaches it in between*, is true of both branches again —
and `fire()` opens with the claim every other caller already asks: **`inflight`, `starting` or
`running` ⇒ return without firing**. The persisted states cover a restart; the in-memory map covers
the window between that line and the executor's first `await`, where there is no persisted state
yet. What it costs to be wrong is a prompt typed twice into one session, or two agents in one
worktree.

**Which failure the tapper was looking at.** `failed` is a STATE, not an event, and both paths into
this verb can be applied minutes or hours after the thing they were decided about: a row can fail, be
put back by hand, run, and fail again on something else entirely, and the live-state re-ask says
*yes, failed* to that. Reviving it then starts the work over on the strength of a failure nobody has
read and quietly retires the one actually on the row. So the instant travels and is compared:
`intent.requeue` carries `failedAt` and `routes/work.ts` refuses a mismatch in words (*it has failed
again since you looked — open it and read the new failure…*); `buildAssessInput` stamps
`AssessItem.failedAt: i.settledAt` on every failed candidate and `applyProposal` SKIPS a mismatch,
uncounted and not a failure of the apply. Absent — an older client, an older document, a row with no
stamp — proceeds on the state alone, which is every optional field's posture on this wire: absence is
the fact not having been written, never a refusal.

`packages/host/test/requeue.test.mjs` pins the transition field by field, every refusal sentence
including the three pre-flight ones, the cap against the uncapped count, the three `by` values, the
absent event, the chain cases, `fire()`'s claim and both `failedAt` refusals;
`packages/host/test/assessapply.test.mjs` pins the one-kick-after-the-ranks ordering and the
apply-side skip. `scripts/e2e-assess.mjs` §10 runs the pair through the wire in one apply: a row
stranded behind a predecessor that does not exist, REFUSED with the sentence it would have died of,
beside a one-off whose instant went past, put back with its clock dropped. One verdict, two answers —
which is the whole rule, because *still wanted* moves a row only where the ladder would let it go
somewhere.

### Scheduling: the six ways it said one thing and did another

Every one of these was found from a single screenshot of the Schedules sheet — a row chipped **due
now** that had already failed, and another chipped **in 51m** that would never fire again. None of
them crashed anything, which is exactly why they lasted: a schedule that quietly does nothing looks
identical to one that is waiting.

1. **A terminal one-off stayed armed.** `settle()` set the state and left `nextAt` alone.
   `intentToSchedule` derives `enabled` from `nextAt !== null` and the sheet renders
   `inWords(nextAt)`, so a `once` that missed its grace window wore *due now* for a day — for a row
   the tick skips (`isTerminal`) and that `runNow` refused. `isSpentOnce` could not correct it: it
   keys on the null the row never got. Fixed where the fact changes: `settle()` nulls it for a
   non-recurring `at` row.
2. **Running one by hand consumed it.** `runNow` passes `spendOccurrence: false` and the button says
   *this does not use up the next scheduled run* — then the completion path settled the row terminal
   anyway, so the tick never looked at it again. The schedule was cancelled by the act of testing it.
   `fire()` now returns a hand-run one-off whose own instant is still ahead to `queued`.
3. **A one-off that arrived late was dead on arrival.** `post()`/`upsert()` armed from
   `createdAt - 1`, which sits AHEAD of `armFrom`'s grace floor, so `nextFireAt` answered null and
   the row failed immediately with *post it again*. That is precisely the offline case the send queue
   exists for: written at 20:58 for 21:00, delivered at 21:05. `armNew` arms a `once` from the floor
   (it runs late, and says so) and a recurring rule from now (*every Thursday 18:00* saved at 19:00
   means next Thursday, not thirty seconds ago).
4. **A spent one-off could not be re-fired.** The row still holds the words; the answer to "its time
   passed while the desktop slept" is not "retype it". `runNow` revives a terminal non-recurring `at`
   row in place — deliberately without a `kick()`, since the ladder's honest answer for a spent
   one-off is `fail` and this is the exception to it, and `fire()` claims the row synchronously.
5. **The work a schedule posted had nowhere to go.** The big one. A `backlog` schedule fires by
   ADDING a work item (`ORIGIN_SCHEDULE_WORK` → `main.ts`'s `workItem` executor), the item targets
   `{kind:"repo"}`, and `targetVerdict` asks `repoSession(cwd, adopt=false)` — which never adopts a
   hand-driven session and never spawned anything. Nothing else did either: `ensureRepoSession` had
   exactly one caller, the `backlog.openRepoSession` route, i.e. a tap. So auto-fire only ever worked
   in a repo where the user had once pressed that button and the host had not restarted since.
   Measured on the author's own store: **40 rows `blocked: sessionGone`**, 25 of them in one repo,
   the oldest three months old, including all five items posted by schedules that evening.

6. **A one-off was two rows, and the first could fail before the second existed.** Found a year
   later and in a different way — not on a screen, but by reading the live store (see **Recurrence
   decides the list** above). A `backlog` schedule fires by ADDING a work item, so one piece of
   one-off work had two rows and two accounts of itself; and when the parent missed its grace it
   failed at rung 3 with the child never made, leaving the words in a row that was in no repo's
   backlog at all. Seven rows on the author's desktop were in exactly that state. A one-off runs
   itself now; only a standing rule still mints a child.

The fix for (5) was `IntentDeps.openBacklogSession`, wired in `main.ts` and bounded by
`BACKLOG_SESSIONS_MAX` (`WATERPLANE_BACKLOG_SESSIONS`, default 3). Its shape carried the argument, and
every line of it survives the redesign that replaced it:

- **The rule was "not THAT session", never "wait for a person".** So the host opens a session of its
  own — then the repo's `backlog · <repo>` one, now one per ITEM — and the session you are driving by
  hand is still never typed into. `e2e-backlog-wait.mjs` pins that half by asserting the item ran in a
  session id that is NOT the hand-opened one.
- **It is reached only after the gate, the budget and the trigger have all said yes**, which is what
  keeps it from spawning a CLI for work nobody wants run yet.
- **Automatic work only.** A hand-posted item that is waiting has a person looking at it who can tap
  either button. A hand FIRE is the opposite case and does open one — refusing a tap with "no session
  open" when opening one is a thing this host does just teaches people to do it themselves.

**What replaced it, and what it got wrong.** `openBacklogSession` answered with a verdict rather than
an id, so its refusal string ("waiting for a free backlog session — …open this repo's backlog session
yourself") was a second ladder living in a side door, invisible from the row; and it opened at most
ONE repo's session per tick, because spawning was the most expensive thing the loop could do. Both
are gone: the cap is rung 4.6 (`noSlot`, below), and a fired row simply opens its own session in
`freshSession` — so there is no "one per pass" left to ration.

The other thing this section used to say was wrong, and it is worth keeping the sentence to say so:
*"Nothing here auto-closes a session: a backlog session that finishes its work stays open and idle,
which is what makes the next item cheap."* It is the opposite of cheap. Every turn re-sends the whole
conversation, so the session that stays open is the one that keeps charging for everything already in
it — see **Why every item gets its own conversation** under `backlog.ts`, and the linger and the reap
that now end one.

### `holdForHost` — rung 4.5, and the one that got away

`Intent.holdForHost` is the Schedule sheet's *wait until it's free*, as a field: hold this fire until
nothing anywhere on this host is `starting` or `running` (`IntentFacts.hostBusy`, which the manager
computes from the same occupied-rows list it already builds for `busyCwds`). It exists because
`serial` cannot cover the case it was reached for. `serial` is scoped to ONE worktree, so it stops
two fires piling into the same repo and says nothing at all about five schedules in five different
repos that are all due the instant the weekly window resets — the exact shape the sheet's chip is
offered for. Worse, a `repo`+`fresh` target never passes through rung 5's session check at all
(nothing has been created yet for the tick to see as busy), so each of those five reads the world as
idle and each opens a session. `holdForHost` is how a row opts out of being one of that pile.

It is checked AFTER `serial`, and that order is the specification: both can be true at once, and the
repo-scoped answer is the one that tells the reader something they could not already guess from the
host-wide one. It is also opt-in in both directions — absent, the host being busy elsewhere is none
of this row's business, exactly as it was before the rung existed — and `adapters.ts` sets it
together with `serial` from the one chip, never one without the other.

**Recorded mistake, because it cost a red tree.** While this rung was being written, rung 2 — the
budget — was widened from `i.auto` to *"budget-blocked and not already `failed` or `canceled`"*. That
reads like tidying and is not. The budget ceiling holds UNATTENDED work short of the usage wall; a
person spending what is left of the budget is the entire purpose of what is left of the budget, which
is what `Intent.auto`'s own comment and the doc block three lines above the rung both say. The
widening was additionally a no-op for the states it named, since terminal rows never reach the ladder
at all (the tick filters them first) — so every row it actually changed was a person's own, held for
a reason that was never about them. It broke `packages/shared/test/intent.test.mjs`, a test nobody
had touched, and the tree was handed over with `npm run test:unit` failing. The unit suite is ~90 ms
and needs no daemon: there is no version of "I was only editing the rung above it" that survives not
running it. The pin is now *a hand-posted row is not budget-held even when queued*, which asserts the
exemption in every state the ladder can see.

#### A row timed BEFORE a reset is lifted past that window's ceiling — `budgetPassOf`/`budgetHold`

**The incident.** Twelve auto backlog rows were timed *an hour before the weekly window resets*
(`{kind:"window", window:"weekly", edge:"before", offsetMin:-60, oneShot:true}`, grace 120, *wait
until free*): due 18:00 CEST, reset 19:00. `budget.json` had `weeklyMax` 75 and the week stood at
97%, so rung 2 held every one of them and none ran. The rule is right in general and wrong here: a
ceiling exists to save allowance for LATER in the window, and a row whose whole point is to spend what
is left before the reset has no later. Whatever it does not spend in that hour is gone at 19:00.

**The rule.** Rung 2 lifts for an `auto` row iff it is timed on a `window` rule, `before` edge
(absent = before, as `cleanRule`/`nextFireAt` read it), with a NEGATIVE lead; the tripped ceiling is
about the SAME window; that ceiling's `resetAt` is the reset the row was armed against (`nextAt −
offset`, within `RESET_MATCH_MS` inclusive); and `nextAt ≤ now <` the later of the two readings of
that reset. **The tolerance is five minutes because one minute was measured to be wrong**:
`usagelog.jsonl` shows `sr`/`wr` flipping by exactly 60 000 ms between consecutive scrapes (a relative
*resets in 1h 59m* read as now + that, truncated to the minute), `nextAt` is fixed from one reading
and the ceiling carries the latest, so `< 60 000` failed on alternate ticks and the lift flickered.
Five minutes cannot confuse two windows — the nearest other reset is hours or days away. Decided per tick from the row's own `nextAt` and the ceiling, no new clock. Recurring rules
get it per occurrence exactly like `oneShot` ones. NOT lifted: before its time (held, in a sentence
that says it will be lifted then — `budgetPassPendingText`); at or past the reset (a new window, a new
ceiling); the `after` edge (it fires into a window that has just emptied); `offsetMin` 0 (fires AT the
reset); the weekly cap for a before-SESSION row (`budgetOtherCapText` names the exemption it does not
cover — the weekly ceiling saves for the days after that session window resets); a reset that moved;
`facts.budgetOver` absent (nobody said which cap ⇒ hold as before); a `budget` TRIGGER (that person
asked to wait until under the ceiling); an `after` chain; and `pinned` makes no difference either way.
The real usage limit is untouched — this is the ceiling before the wall, never the wall.

**Why every ceiling, not the verdict.** `budgetVerdict` names only the FIRST ceiling over (session
before weekly), which is right for the sentence and wrong for the ladder: with both over, a
before-session row must be lifted from the session one and still held by the weekly one. So
`budgetCeilings` is the per-window list the verdict is the first line of, and the host hands it in
as `IntentDeps.budgetOver()` beside `budgetBlocked`.

**A weekly pass covers the session cap too** (2026-09-30). The first cut held a before-weekly row
on the session ceiling (`sessionMax` 95) — the same mistake one level down: that cap saves the last
slice of a 5-hour window for later, in a week that ends at the reset the row is spending up to.
Within `[from, until)` there is no later for it either. Lifted on the pass's own reading of the
weekly reset; if the weekly cap is tripped and its reset MOVED, nothing is lifted — the session
cap included. Before its time the session hold says it will be lifted, naming the weekly window.

**The child.** A recurring `backlog` rule's occurrence mints a child (`workItem` → `backlog.add` →
`backlogDraft`), which is `auto`, trigger `idle` and would be re-held by the very cap its parent was
exempt from. So `workItemInherits` stamps `Intent.budgetPass` (`{window, from, until}`) from the
parent's `lastOccurrence` — written before the executor, so it IS the occurrence being fired — and
`budgetPassOf` reads the stamp on a row with no clock. An `after` chain does not inherit it; a
fan-out target row never had one. Once rung 3 releases the row it may still wait on `serial`,
`holdForHost` or `noSlot`; if that outlives the reset, the NEW window's budget applies —
expected, and what the pass's `until` says.

**Arming one that is saved LATE** (`intents/clock.ts`'s `newBasis`). The incident rows were re-timed at
18:50 for *an hour before the 19:00 reset* — already past their instant. `armNew` armed every
non-`once` rule from `createdAt`, so `nextFireAt` answered null: the row sat *waiting for the first
usage reading* (false — the reading was there), its grace was never consulted, and once 19:00 passed
it armed NEXT week's reset. A silent skip of exactly the run it was written for. Every ONE-OFF —
`!ruleRecurs`: a `once`, or a `weekly`/`window` rule with `oneShot` — now arms from `0` everywhere a
never-spent row is armed (`post`, `upsert`, `update`'s re-clock and merge branches, the tick's
unread-window re-arm), and `armFrom`'s grace floor decides: inside the grace it arms THIS occurrence
and runs late; past it, this occurrence is never offered (so never recorded as missed either — the
rule finds its next one). **Decided 2026-09-24 for the weekly case too**: a `oneShot` WEEKLY rule
used to arm from now like every weekly rule, so *Thursday 18:00, once* (the send sheet's *just the
next one* chip) saved on Thursday at 19:00 with a 120-minute grace armed NEXT Thursday. A one-off
names one instant whatever its anchor, and the grace is the person's own "how late is still worth
starting" — so it now runs at once, late, like a `once`; saved past the grace it arms next Thursday.
A RECURRING rule still arms from now. `setArmed` (resume) still re-arms from now. Legacy migration (`migrateFile`) still arms from
`createdAt`: it runs once, on files nothing writes any more.
#### What a lift leaves behind after the reset — `leftoverOf` and the leftover ceiling

Both lifts end at the reset, and that was the leak. A row let past a week's
budget exists to spend allowance the reset would throw away; one that did not
get to START before the reset (serial, the slots) fell back to
the ordinary ceilings, and a week that has just reset reads 0%, so every
leftover started at once. A desktop with a dozen "an hour before the weekly
reset" rows spent the first hours of each new week on them.

`budgetLeftoverOf` names such a row: a WEEKLY `budgetPass` with `now >= until`
(read off the row, no stamp needed), or `Intent.leftoverOf`, which the tick
stamps as it drops an expired waiver that was granted against the weekly cap
(`BudgetWaiver.weekly`). Rung 2 holds it while `leftoverCeiling` is tripped:
the week's reading at or over `UsageBudget.leftoverMax` (default 20, `null` off).
Choices, each made deliberately:

- **Weekly only.** A session window refills in hours; the week does not.
- **A waiver counts** — a tap made against last week's cap was about last week.
  An old waiver with no `weekly` mark leaves nothing behind (absent ⇒ no hold).
- **A new waiver lifts it** — `waive()` counts the tripped leftover ceiling as a
  ceiling, so the person's newer answer wins; that waiver is then about THIS week.
- **The whole week's reading**, a person's own sends included: the number on the
  usage screen, measured, not an estimate of what the leftovers alone spent.
- **One global number** in `budget.json`, never per row.
- **Not an account pause**: `budgetCeilings`/`budgetVerdict` never include it,
  so nothing but a leftover reads as held. It FAILS OPEN like the rest, and
  past the reading's `weeklyResetAt` it is untripped on the clock.
- The stamp clears wherever a waiver is spent by a start (`fire.ts`, `watch.ts`);
  - `BudgetStore.set` keeps the stored `leftoverMax` when a set omits it: an older
  phone bundle's silence is not a reset to the default.
- **The other side of the reset too** (`budgetAfterResetOf`, R-automation-045):
  a row timed AT the weekly reset or within `AFTER_RESET_LEFTOVER_MS` (5 h, the
  new week's first session window) after it is held by the same ceiling once
  that reset has passed. Moving a pile of before-reset rows past the reset is
  the same burst into a 0% week, so it gets the same answer, worded as its own
  case (`budgetLeftoverText(…, afterReset)`). Only `window`/weekly rules — a
  `once` at a wall-clock time is not anchored to a reset and is not read as one;
  further than 5 h in, the row was timed for a moment of the week.


### `noSlot` — rung 4.6, the cap as a rung

Once every backlog item opens a session of its OWN (`{kind:"repo", fresh:true}`, which `cleanTarget`
now normalises every repo target to — the shared `backlog · <repo>` conversation is retired, for
`sessioncost.ts`'s numbers), `BACKLOG_SESSIONS_MAX` stops being a side-door refusal string inside
`openBacklogSession` and becomes a rung: `if (i.auto && needsSlot(i) && facts.autoSlotsFree <= 0)`.
Same meaning it always had — at most N `claude` processes opened by machinery at once — now said as a
wait the row wears, in the ladder, with a sentence from `intentReasonText` like every other reason.
`autoSlotsFree` is counted off the SESSIONS and never off a map of rows, which is the rule
`repoSession` already has: a session opened by the sheet's own button is a running agent and counts,
and a bookkeeping map would count the host's intentions rather than its processes. Only `auto` rows
are bounded (the gate's and the budget's exemption shape: a person's own tap spends a slot because
they decided to), `{kind:"session"}` rows open nothing so they are not the cap's business, and a
`repos` sweep keeps `FANOUT_CONCURRENCY` — one bound per kind of spawn, never two over one. The
sentence carries NO numbers: this module is handed `autoSlotsFree` and never the ceiling it was
subtracted from, so the host fills in *"runs 3 automatic sessions at a time and 3 are busy"* as
`blockDetail`, the arrangement `budgetDetail` already has, and shared never guesses a plausible
number nobody measured.

**The host half.** (The reap below was removed on 2026-10-14 — *Only a working session holds a
slot*.) `IntentDeps` lost `openBacklogSession` and gained three things: `autoSlotsFree()`
(= `BACKLOG_SESSIONS_MAX − backlog.autoSessionCount()`), `autoSlotsDetail()` (the numbers, the way
`budgetDetail` supplies the budget's) and `reapAutoSession()` (make room). The manager then does with
`base.autoSlotsFree` exactly what it does with `hostBusy` and `busyCwds` — **decrements it per fire
within one pass** — and that is the fact that matters: a fresh repo target passes rung 5
unconditionally, because nothing has been created yet for the tick to see busy, so five rows due in
five repos in one tick would each read the cap as untouched and each open a session. It is
decremented whether or not the ROW was bounded by the cap: rung 4.6 only holds `auto` rows, but the
session a person's tap opens is as real as any other and the automatic row behind it in the same pass
must see one fewer. `reapAutoSession` is asked **once per pass**, and the slot it frees is
deliberately not claimed by the pass that freed it — the executor re-reads `autoSlotsFree` on the next
tick, and a pass that closed three sessions to answer three blocked rows would spend the whole cap on
one sweep of the clock.

**That sentence was true of the row that asked and false of every row behind it.** The reap branch
did `base.autoSlotsFree += 1` and then `continue`d past the blocked row, so every LATER `go` row in
the same pass read the slot as free and took it. Reproduced with a cap of 1: A (order 0, repo 1)
blocks *"waiting for a free slot … — closing an idle one to make room"* while B (order 1, repo 2)
fires in the same pass; with three repos, when A's finished session is reaped for B's request it is C
that takes the slot, and B runs only once nothing is queued behind it. The user's order — which is
the whole of what makes a queue a queue — inverted for as long as there was due work, and
`e2e-backlog-slots.mjs` was green because it counted sessions and never asked what ORDER they ran in.
It asks now. The increment is gone: the next tick's fresh `autoSlotsFree()` hands the slot to the
first row in order, and the `— closing an idle one to make room` sentence stays, because what the
host did is still worth saying.

#### The whole ladder is re-asked after one microtask yield

`base` is built once per pass — `busyCwds`, `busySessions`, `hostBusy`, `autoSlotsFree`, the chain
facts. Before each `go` row's claim the loop does ONE `await Promise.resolve()`. It used to be the
smart pick's `pickHold` await (a real hold spawned `git`, a macrotask window `backlog.fire` →
`runNow` fit through, so the held row fired on a stale verdict and put two agents in one worktree);
the pick is gone (2026-10-16) but the yield is kept, because a kick runs the pass synchronously only
that far, so a synchronous batch of writes lands before any claim (~30 host tests pin that batching).
The re-read below is kept for the same reason. `fire()` still sets `starting` synchronously.

The re-read after the yield was widened from "is this row still there" to the facts as well: the
currently `starting`/`running` rows are folded back into `busyCwds` and `busySessions`, `hostBusy` is
re-checked, the cap is re-read as `min(base.autoSlotsFree, host's live free)`,
and `intentVerdict` is asked AGAIN.

**That cap line subtracted this pass's own fires twice, and the first version of this re-read is
where the second subtraction came from.** It read `min(base.autoSlotsFree, max(0, autoSlotsFree() −
slotsSpent))`, on the reasoning that `base.autoSlotsFree` is `initial − slotsSpent` so the live count
needs the same subtraction to be comparable. It does not: `autoSlotsFree()` is
`BACKLOG_SESSIONS_MAX − backlog.autoSessionCount()` and `autoSessionCount()` counts sessions that
ALREADY EXIST — a fired row's session exists synchronously, because `fire()` → `execute()` →
`freshSession()` → `openItemSession()` → `sessions.create()` all run before the executor's first
`await`. So the live count already holds every session this pass opened. Reproduced at cap 3 with an
empty host, three due rows in three repos (the re-ask runs for every `go` row, so this was every pass on the real host): `a` and `b`
fire, `c` reads `noSlot` with one slot genuinely free, and `reapAutoSession()` is asked — which
closes the oldest idle automatic session, a finished item somebody may still have been reading, well
inside its ten-minute linger, to make room that was already there. `c` then fired anyway on the next
tick. The PRE-await decrement stays; it is what makes the rows behind a fire in the same pass see one
fewer slot before the host has counted anything. The test could not see it either, because its
`autoSlotsFree` fake was a hand-set number rather than a count of the executor's own sessions — it
now counts them, and the cap-3/three-repo case is pinned both ways. Every one of those is **monotonic** — nothing is ever removed
from either set and `hostBusy` is never un-set — because those sets also carry this pass's own claims,
and a cwd that went quiet during the await is simply a row that runs on the next tick. A non-`go`
second verdict goes through the same `nonGo` handler the first one would have: one spelling, so the
two cannot drift. `packages/host/test/ladderpass.test.mjs` pins both halves with a sibling hand-fired during the yield and an executor that stays pending. `openFor`, `opened` and the one-repo-per-pass rule are gone with the side
door they served.

#### …and rung 5 had to be re-ordered for that sentence to be true

*A fresh repo target passes rung 5 unconditionally* was the claim, and the code only kept it while
the repo had no session at all: `if (!sid) { if (i.target.fresh) return go(); … }` read
`facts.repoSession` FIRST, so a repo that answered that lookup with a session dropped straight
through to `sessionBlocker` on it. Which repos answer it? Exactly the ones an item has already run
in — `resolveRepoSession` recognises an automatic session by the `backlog ·` PREFIX its title
carries, which is what `openItemSession` writes. So the second item in a repo, with the first item's
session still lingering its ten minutes, was gated on a conversation it was never going to use: idle,
it was handed that session's id to wear until `noteSession` corrected it; busy — somebody had walked
back to the desk and started typing in the output they went there to read — it was held under *the
session is working*. Nothing on screen connected the two.

The `fresh` test is now asked **before** the lookup, which is also what made `GONE_NO_BACKLOG`
deletable: *no backlog session open for this repo — open one with the “session” button* named a
shared conversation that no longer exists, and its sibling `GONE_HAND_DRIVEN` existed to tell that
case apart from *a session is open, but automatic work will not adopt it* — a distinction that was
only ever visible while automatic work had a repo session to adopt. One sentence is left, on a
non-`fresh` row `cleanTarget` cannot produce, kept so a row that reached the ladder some other way
wears words rather than crashing. `IntentFacts.repoAnySession` went with the branch that read it,
along with its `IntentDeps` entry and the per-repo `sessions.list().some(…)` the tick was running to
build it.

### The local-model gate — rung 4.55, `localModel`

Asked 2026-10-13 (R-intent-local-001), after 9dea53cd let a queued item open its session on a picked
backend and model. The owner's words: *"the model must be loaded and aligned with other agents that
use local ai — only one active coding session at a time for local ai as default but the user needs a
setting to change this."* Before it, an item on `claude-local` whose model was not loaded started
cold, and two local items could run at once on one GPU — each one slower than either alone, and an
Ollama that evicts one model to load the other turns both into minutes of reload.

**"Active" is a turn running** (`SessionInfo.turnActive`) plus every local row `starting`/`running`
(the spawn → first `UserPromptSubmit` window, and a chain between its turns). An idle local session
that is merely open holds nothing — the same reading R-automation-042 gave the automatic-session cap
— and a HAND session mid-turn counts too: it uses the same GPU.

**Locality is a backend fact, never an id string.** `BackendDescriptor.localRunner: "ollama"`
(`claude-local`) is local exactly when `ollamaUrl()` is loopback; any other backend is local for a
model its boot catalogue placed `where: "local"` (`backendModelWhere`, opencode's local providers).
Unknown is never local: the cap may only hold work KNOWN to compete for the machine.

**Who waits is the host's decision, not the rung's.** `localSlotReading` builds `IntentFacts.local =
{free, rows, busy}`: `rows` is the automatic rows (`auto`) and sweep targets (`origin ===
ORIGIN_FANOUT_TARGET`) on a local launch; sweep parents, fan-out follow-ups and shells are not gated
(each target is its own row). The pure rung (`intent/verdict.ts`, after `holdForHost`, before
`noSlot`) holds a row in `rows` when `free <= 0`, unless its target session is itself in `busy` — it
then waits on rung 5 as `sessionBusy`, the more precise sentence. Absent `local` ⇒ the rung is
skipped, exactly the old behaviour. The detail is the host's (`localSlotWaitText`: *"1 local session
is working (name); this desktop runs 1 at a time"*), substituted like `noSlot`'s, never a number the
shared module guessed.

**The ladder.** `local` is read once per pass and decremented per local fire (the `autoSlotsFree`
trick: a fresh repo target passes rung 5 unconditionally, so two local rows in two repos would each
read the cap as untouched). `localHold(row)` is asked after the sweep pool,
synchronously: a sentence blocks the row `localModel`, claims nothing and stamps `clearedOccurrence`.
After the pre-claim yield the reading is re-taken MONOTONICALLY (`min` of free,
union of busy) — the same reason the whole ladder is re-asked there.

**The model, loaded first** (`LocalModelGate`) — only for a backend with a `localRunner`, because
Ollama is the one runner this host can ask (`localrt.ts` `loadLocalModel`: `/api/generate` with no
prompt; 404 ⇒ `missing`, abort ⇒ `timeout`, fetch error ⇒ `unreachable`). The first ask starts ONE
background load per model and holds (*"loading qwen3 on Ollama"*); its end kicks the tick. Ready is
trusted `READY_FRESH_MS` (60 s), a failure `RETRY_MS` (30 s). Each failure is its own sentence —
Ollama unreachable at the URL, the model missing (with the `ollama pull`), or the timeout in seconds
(`WATERPLANE_LOCAL_LOAD_TIMEOUT_MS`, 180 s) — and **never a fallback model**: work picked for a model runs
on it or waits saying why.

**A person's start is told, never refused.** `runNow` never asks the ladder or `localHold` (a tap is
not a pick); the backlog executor appends `localStartNotice` to the row's *ran in …* detail, and a
wire `session.create` past the cap gets a toast (`localSlotOverText`). CLAUDE.md's *nothing applies
itself* has a mirror here: nothing refuses itself either.

**The setting.** Synced key `waterplane.local.maxSessions` (`LOCAL_SESSIONS_KEY`,
`localSessionsSetting`): 1..16 is the cap, `"0"` is no cap, anything else falls back to
`WATERPLANE_LOCAL_SESSIONS`, else 1. The phone's *local model sessions at once* row writes it;
*desktop default* deletes the key.

Pinned by `packages/shared/test/localslot.test.mjs` (the rung, the sentences, the setting parse) and
`packages/host/test/localslot.test.mjs` (locality, the reading, the gate's one-load-per-model and its
failure sentences, the swap guard, and the ladder over a real store: one of two due local items
starts, the other waits naming the local model and fires exactly once when the first ends).

### The four scheduling additions, and the facts the host had to supply

The anchor model did not change: `clock`|`window` + recurrence + lead + grace + `waitUntilFree` +
`guardWindow` is byte-for-byte what it was. Four things were added beside it, each one a field
that is ABSENT by default, and absent means the old behaviour exactly.

#### S1 `after` — a chain, and the four facts it reads

`{kind:"after", id, onlyIfOk?, graceMin?, title?}` is "when that one finishes, run this one". The
rule itself is `@waterplane/shared`'s; what the host owes it is four optional facts, and the interesting
part is that they are four rather than one. A chain asks four questions with four different wrong
answers — *has it finished?*, *is it still there at all?*, *does this chain bite its own tail?*,
*is it the KIND of row that ever finishes?* — and one map can only answer the first. Absence from
`settled` is all four of those at once, and they are opposite instructions: one means wait, the rest
mean fail loudly and say so.

- **`settled`** — how the finished rows finished, from the live rows PLUS the tail of
  `intents-archive.jsonl`. The archive half is not an optimisation: a chain has to survive its
  predecessor being compacted out of the live file, which is also why the trigger carries a `title`
  SNAPSHOT — the row must be able to say what it is waiting for after the thing it names is gone.
- **`knownIntents`** — every id this store can still see. It is the only thing that turns a dead
  predecessor into a failure instead of a row that waits for ever under a perfectly reasonable
  sentence, which is the exact shape of lost work this store exists to end. A row `remove()`d while
  it was still QUEUED is in the archive but deliberately not in here: it never finished and never
  will, so counting it would strand the chain behind it.
- **`chainWaits`** — id → the id it waits on, for every live `after` row. A cycle is invisible from
  inside a single row (each member reads the other as "not finished yet", for ever, and on screen
  that is indistinguishable from work that is simply next), so the edge list is what lets one row
  fail with a sentence instead of two rows waiting politely at each other.
- **`neverSettles`** — the rows that can never go terminal, which today is exactly the RECURRING
  schedules (`isRecurring`, the one reading of recurrence, in `intents/contract.ts`). `settled` is
  terminal-only by contract and a standing rule never terminates: it fires, records its occurrence
  and re-arms, for ever. So *after the nightly sweep* read `not settled` on every tick until the
  desktop was switched off, wearing *waits for “the nightly sweep” to finish* — the most reassuring
  sentence in the vocabulary, describing work that was never going to run. It is the same failure
  `knownIntents` catches one question earlier: that one asks whether the predecessor is THERE, this
  one asks whether it is the kind of thing that ends. The verdict is a `fail` naming the rule and
  saying what to do instead (*give it a time, or chain it to one run of that work*) — a schedule's
  individual occurrence posts a child work item, and that child is a real predecessor that finishes.

  The picker on the phone already declines to offer one (`sendIntent.ts`'s `chainCandidates`, using
  the same `ruleRecurs` so the two ends cannot disagree), and that is a courtesy rather than the
  guard: a rule can be edited from *once* to *every day* long after the chain behind it was made, at
  which point no filter that ran at pick time is in a position to help. **Every wait this store
  holds has to be a wait something can end**, and the one that could not was the only one with no
  sentence.

All four are supplied together, on every pass, or none of them is. They are optional on
`IntentFacts` and an absent one means "nobody said" ⇒ WAIT — so a manager that built `settled` and
skipped `knownIntents` would produce a store where every chain looks patient and none of them is.
`intents/disk.ts`'s `chainFacts()` is one walk of the rows that builds all four.

#### The grace is a window on being CLEARED to start, not on starting

This one was audited out of a live `/Users/me/dev/.waterplane/intents.json`, where it had already
eaten a real piece of somebody's work:

```
myrepo · "Add a script that does X and report back…"
  rule: once · right after the weekly window resets · waits until free · grace 120 min
  → state: failed
  → "missed — the desktop was not running when it was due (more than 120 min late)"
```

**The desktop was running the whole time.** The chain is four steps and every one of them is the
code doing what it was told:

1. the rule opts into `waitUntilFree` (`holdForHost`) — *hold until nothing else on this desktop is
   starting or running*;
2. rung 3 judges the occurrence due and inside its grace, and rungs 4–4.6 (`serial`, `hostBusy`,
   `noSlot`) hold the row;
3. **every tick re-runs rung 3 from scratch** — the ladder is a pure function of `(row, facts, now)`
   and remembers nothing — so the clock keeps advancing while the row is held;
4. the desktop stayed busy for over two hours, so rung 3 eventually judged the same occurrence
   missed and failed the row. It was killed for performing exactly the wait it was configured to
   perform, and then the sentence blamed the machine.

The trigger's own documentation said this was the design — *"The deadline is WALL CLOCK: time this
row spends held on a lower rung (a busy repo, a full desktop, a paused account) is spent out of
it"* — on both the `at` and the `after` arms. It was not a design; it was the bug, written down.

**The invariant now: a row's deadline may not be spent by the waits the row was told to perform.**
Once rung 3 has released an occurrence, rung 3 does not re-judge it.

*How it is carried.* `Intent.clearedOccurrence` — the `at` occurrence (or, for a chain, the
predecessor's settlement instant) that rung 3 let through. Every wait produced BELOW rung 3 carries
it out as `IntentVerdict.clearedOccurrence`; the manager stamps it on the row (`stampCleared`) and
clears it when the occurrence is spent, skipped, recorded missed, or the row fires.

It is a persisted stamp rather than a derivation, and both halves of that matter. **A pair, not a
flag**: the fact needed is *which* occurrence was released and that it was, and nothing else on the
row carries both — the nearest derivation, "`blockReason` is one of the rungs below 3", cannot tell
a hold below rung 3 from `gate`/`budget` ABOVE it (which never reached rung 3 and must still be able
to miss), and is anonymous about the occurrence, so last week's hold would exempt this week's. **And
persisted**, because the hold outlives the process: `npm run restart` is routine here, and an
in-memory stamp would re-arm the bug on the first tick after one.

*What still expires it.* `HELD_MAX_MS`, 24 h, and never shorter than the configured grace. "Held for
ever, silently" is not an improvement on "failed wrongly" — a permanently busy desktop, a `serial`
group with a wedged session can each hold a released row
indefinitely, and a row that waits a week without a word has disappeared just as completely. It is
an order of magnitude past the grace the send sheet offers (0–120 min) on purpose: it is a backstop
for work nobody is ever going to get to, not a second deadline competing with the first.

*And what it SAYS.* While held, the row says it is held (`intentReasonText`'s `hostBusy`/`serial`/
`noSlot` sentences) — never that it is late, and never anything about the desktop being
off, which in this branch is demonstrably false. When the ceiling does bite, `heldOutText` is a
DIFFERENT sentence from `missedText`, because it is a different fact and the reader can do a
different thing about it: *missed — it was due and cleared to start, then waited 24 h without ever
getting a free moment (the grace you set was 120 min)*. It names the grace so the reader can see
that the 120 minutes they configured is not what binned it, and — like `missedText` — it claims the
clock and nothing about the cause.

Pinned in `packages/shared/test/intent.test.mjs` (the ladder, both arms, the ceiling, the
per-occurrence stamp and the round trip through `cleanIntentRow`) and in
`packages/host/test/intentsched.test.mjs`, which walks the real manager through the real case with
`Date.now` under the test's control: a weekly `waitUntilFree` rule, a desktop busy for three hours
against a 120-minute grace, and the work still runs.

#### The archive tail is BOUNDED, and what the bound costs

`ARCHIVE_TAIL_BYTES` is **256 KB**, read as a byte tail (`readArchiveTail`) and cached against the
file's own size+mtime — the archive is append-only, so "unchanged" is exactly "nothing was compacted
since the last read", and the re-parse happens on the tick after a compaction rather than on every
tick for ever. Bytes rather than lines because bytes are what the read costs and a row's length is
the length of the prompt inside it. The first line of the slice is dropped unless the slice starts at
0: a byte offset lands mid-row.

**The trade, stated: a predecessor older than the tail reads as GONE, and the row FAILS.** It is
absent from `knownIntents`, so the verdict is *"the item this waited for is gone — nothing is going
to release it"* rather than a wait. That is intended, and the bound is chosen for it. 256 KB is
roughly 250–2,000 archived rows against a live file that keeps the newest `SETTLED_KEEP` (200)
settled rows before archiving anything at all, so a predecessor has to be several hundred FINISHED
rows old before it falls off the end — by which point the chain has sat through hundreds of other
pieces of work, and being told so is worth more than being told nothing. The alternative is an
ever-growing file read on the loop that also pumps every PTY, which is the cost `tokenstats.ts` had
to yield to the event loop to survive. Raising the number trades bytes per tick for how far back the
line falls; it does not change which side of it a row lands on.

#### S2 `hours` — quiet hours, and the grace floor that had to move with them

`ScheduleRule.hours` is a run window in minutes of day, half-open, wrapping midnight. `nextFireAt`
knows nothing about it on purpose — an anchor is a fact about when work becomes worth doing, quiet
hours are a policy over every anchor — so the verdict does two things with it: refuse to run outside
the window (*"outside its hours (22:00–07:00) — runs when they open"*), and **count the grace from
the moment the window OPENED, never from the anchor**.

The host half is `armFrom`'s floor, and it had to move or the feature could not work at all. The
floor is `now − grace`, and it is what makes a missed fire behave: an occurrence the host slept
through is still ahead of it and comes back due, one from last week is behind it and is never
considered. But a rule anchored at 03:00 behind a 07:00–22:00 window is due at 03:00 and may not run
until 07:00 — at 07:05 with two hours of grace the plain floor is 05:05, the 03:00 occurrence is
already behind it, and `nextFireAt` never returns it. Not late: **never offered**, every single day.

`graceFloor()` widens it, and only where it can matter. Open at the floor ⇒ nothing older can still
be live, so the floor is unchanged (the ordinary case for a daytime rule at a daytime moment). Shut
at the floor ⇒ every occurrence from the last close to the floor shares ONE next opening, so they are
live or dead together and `hoursOpenFrom` answers which; if live, the floor goes back a day, which is
the widest a shut stretch can be. The widening only makes a candidate VISIBLE — `intentVerdict` then
does the exact arithmetic on it and answers `go`, `wait`, or a recorded miss.

**And it does not re-derive a local time.** There is exactly one implementation of "what time is it
in this rule's zone" — `schedule.ts`'s `zoneMinuteOfDay`, behind the `inHours` / `hoursOpenFrom`
exports — and a second one in the host would disagree with the verdict across a DST edge, which is
the drift the zone is stored to prevent in the first place.

#### S3 `guardWindow`, and why neither clause needed a line in `adapters.ts`

`ScheduleRule.guardWindow` names the OTHER usage window for the headroom condition ("right after the
session window resets, but only if 30% of the week is left"). Both it and `hours` are clauses on the
RULE, and the rule is carried whole in both directions — in through `cleanRule(e.rule)`, out through
`intentToSchedule`'s `rule: i.trigger.rule`. There is no field list in the adapter for them to be
forgotten from, and that is the design rather than luck: an adapter that named each clause on the way
past is one that silently drops whichever was added most recently, and the symptom is a user whose
"not before 07:00" vanishes the first time they rename the schedule. `intentsched.test.mjs` pins the
round trip through `post()` — through `cleanIntentRow`, not just the two adapters — including the
row that carries neither clause and must come back with neither key.

#### S4 + F14 — the `workItem` executor was gating the wrong event

A schedule whose action is *add a backlog item* does not run a prompt: it creates a CHILD row, which
then does the waiting on its own clock. So the parent is where the ticks are set and the child is
where the work happens, and anything left behind on the parent gates the making of a row —
instantaneous, never busy, always allowed — while the work it was written for runs into whatever else
the desktop was doing. Nothing on a screen says so; the parent reports *queued* and is telling the
truth.

`workItemInherits()` (in `adapters.ts`, next to the draft it is read against) is that list, and it is
a seam rather than three lines inside the executor because it is the whole of F14:

- **the CHAIN travels whole.** Only `steps[0]` used to reach the child, so a scheduled three-step
  prompt quietly became a one-step one — the other two were on the parent row, in the store, in full,
  where nobody could watch them go missing. One item carrying N turns, never N items;
  `deliverChain` puts them on separate turns in the order given.
- **`holdForHost` travels**, because nothing else carried it. This is *wait until it's free* actually
  reaching the fire it was ticked for.
- **`resume` travels**, being a statement about which conversation the work runs in.
- **`serial` does not need to.** Every repo-target item is `serial` by construction
  (`backlogDraft`), so the parent's `serial` is satisfied before it is asked for — and a schedule
  aimed at a repo has no other shape of child.

`scripts/e2e-schedule.mjs` pins the chain end to end (three steps, delivered in order, each exactly
once); `intentsched.test.mjs` pins the inheritance and the loss it replaces.

**…and the child says WHICH rule wrote it.** The only link between a schedule and the rows it
produces was `ScheduleResult.childId` — the LAST item a rule wrote, and nothing before it. A nightly
rule that had run four times therefore showed *backlog · 1 item* on its card, and three rows in the
Backlog list said nothing at all about where they came from. `backlog.add` now takes an `origin`
(it is the one place a work item is minted, so it is the one place provenance can be attached) and
the `workItem` executor passes `scheduleItemOrigin(i.id)` — `schedule:<entry id>`, durable, already
on the wire through `intentToBacklogItem`. It is read back through `scheduleIdFromOrigin` and never a
bare `startsWith("schedule:")`, because that prefix already carries two RESERVED suffixes for the
RULE's own row (`schedule:work`, `schedule:sweep`) and a bare prefix test would read those as an
entry id called "work". Absent by design on every row written before this existed — a chip that is
not there is the honest answer, and guessing one from the label would be wrong on every item somebody
happened to name similarly.

**The last link was a missing field on the wire, and until it existed the send sheet had to apologise
for it.** `workItemInherits` carries a chain from a parent row to its child, but nothing could put a
chain on the parent in the first place: a scheduled send is the one path that goes through
`ScheduleAction`, whose `backlog` arm had `text` and nothing else, so `scheduleToIntent` could only
ever write `payload: { steps: [action.text] }`. `dispatchIntent`'s `at` arm therefore kept step 1 and
**said so in a toast** — deliberately, because discarding words somebody typed without telling them
is the one thing a send surface may never do, and deleting the sentence before the field existed
would have been the worse half of the fix. `ScheduleAction.backlog.steps?: string[]` closes it:
`cleanAction` carries it (bounded on the COUNT, never on the words, and `[text]` is stored as ABSENT
so a one-turn rule is byte-identical to every rule written before the field), `scheduleToIntent`
reads `action.steps ?? [action.text]`, and `intentToSchedule` reads it back OUT — without that half,
renaming a schedule would have silently shortened it to its first turn, which is the same drop one
round trip further on. A SWEEP keeps its own sentence: `fanout.ts` reads `steps[0]` and nothing else,
because a sweep is one question asked of N repos.

### `weekburn.ts` — the week-end burn

- `weekburn.ts` — **spend what is left of a subscription week on small repo improvements, in
  repos the person picked FOR THIS WEEK.** The rules (start time from measured 5 h windows, the
  stop line, the nudge, the agent's prompt) are `shared/weekburn.ts`; this module is plumbing over
  `<state dir>/weekburn.json` (`{prefs, nudgedWeekOf, posted: {[repoDir]: {weekOf, count}}}`).
  - **The pick is the approval, and it is bound to one week** (`prefs.weekOf` = the weekly reset it
    was made for, `RESET_MATCH_MS` tolerance). A new week starts with no pick; `recurring` only
    re-asks (the nudge says "Pick this week's repos") and never runs last week's repos by itself.
  - **Ordinary backlog rows, posted lazily**: `BacklogManager.add` with `origin: weekburn:<weekOf>`,
    `closeWhenDone`, a fresh session (repo target), `auto` + pinned (the pick is the person's tap, so
    the global auto-fire switch does not hold it; serial per repo, the slot cap, halt and the ladder
    all still apply), and a weekly `budgetPass {from: now, until: weeklyResetAt}` — the weekly ceiling
    is lifted for these rows only. At most ONE live (`queued`/`blocked`/`starting`/`running`) burn
    row per repo; the next is posted after it settles, up to `WATERPLANE_WEEKBURN_MAX_PER_REPO` (6)
    a week. The count is written BEFORE the post — lose a package, never double one. Repos are
    checked against `discoverTargets()` at the pick and again at each post.
  - **Nothing posts** before the plan's start, at or past the stop line (default 95%), within 20 min
    of the reset, on a stale or missing reading (`weekBurnStopText`), or on an account with no
    scraped windows. In-flight rows finish. An empty pick cancels this week the same way.
  - **No timer**: `UsageChecker`'s callback drives `observe` beside `burnwatch.ts`, and
    `syncUsagePolling` keeps `/usage` polled while `armed()`: a pick for this week, `recurring`, or
    this week's nudge still possible with the `weekburn` kind on. The nudge is words only, once per
    week (`nudgedWeekOf`, written before the push); no `NotifyOpen` names a sheet, so it opens the
    feed row.
  - `routes/apiweekburn.ts`: `GET /api/weekburn` → `WeekBurnStatus`; `POST /api/weekburn` `{repos?, recurring?, stopPct?,
    sameAsLast?}` → `WeekBurnStatus`, or 409 `{error}` in words when there is no weekly reset to bind
    a pick to. Not on the passive allowlist. `packages/host/test/weekburn.test.mjs`.

### `padmove.ts` — the pad's notes into the backlogs, once

- `padmove.ts` + `routes/apipadmove.ts` — `POST /api/pad/move {notes}` → `{moved: [{id, hash, repoDir, itemId}], refused: [{id, why}]}`.
  The prompt pad is gone; whatever a phone still holds becomes one held row (`manual`, `origin: pad:<date>`, at the bottom of
  its repo's list). Several phones hold one pad and ask twice, at once, or after a lost reply, so the host alone decides
  "once": per note id AND words (`padWordsHash`).
  - **The row id is made from that key, never minted**, so after a crash the store and `intents-archive.jsonl` can be ASKED
    whether the row was filed. The order of the writes (raw note to `pad-archive.jsonl`, ledger, row, ledger, reply) and what
    each crash leaves is the module's header; `packages/host/test/padmove.test.mjs` takes the files away one by one.
  - **A ledger that cannot be read refuses the whole request.** Not knowing is not "never moved".
  - Where a note goes: its repo, or a repo that contains its folder (a removed worktree), else the first workspace, else
    `ensureDefaultWorkspace`; if that fails the note is refused in words and stays on the phone. A row that is not in the
    note's own folder names that folder (`origin: pad:<date>:<folder>`): a picture its words name by path is still there.
  - Requests wait for each other (`padMoverSlot`); `scripts/e2e-padmove.mjs` asks from two clients at once.
  - **A row in neither the store nor its archive is not filed again**: a store lost whole and a row deleted while the disk was
    full look the same, and the second must not come back. The words stay in `pad-archive.jsonl`.
  - The phone's half is `core/queue/padMove.ts`: it asks only once the desktop's pad was merged in on this connection (else a
    note deleted on another phone could still be filed). `retireMoved` stamps the tombstone as OLD as it can be, so most edits
    nobody had seen survive the merge; what the merge still drops is asked about (`padKeep.ts`,
    [web](../web/send.md#the-pads-notes-leave-and-rescued-words-do-not-go-there)).

### `archive.ts`

- `archive.ts` — **every conversation the CLI ever wrote for a repo, read off disk.** Closing a
  session was never a delete: the PTY dies, the `~/.claude/projects/<slug>/<uuid>.jsonl` stays, and
  `--resume <uuid>` reopens it. What was missing is the ROUTE BACK — the reopen stack and the recent
  list are capped SHORTLISTS, and one bulk close of a busy repo retires more sessions than either
  holds. So this remembers nothing and lists the logs themselves (`readdir` + `stat`, uncapped, no
  bookkeeping to desync, nothing a restart loses); the filename IS the conversation id, which is what
  makes a row resumable. A repo here holds thousands of logs, so the TITLE (first user prompt, via
  `transcript.ts`'s exported `promptOf` — one rule, or an archive row ends up named
  `<command-name>`) is read only for the page returned, from a bounded head, memoized by id (a first
  prompt never changes). A `q` search is the one path that must title everything; that sweep warms
  the same cache. `deleteArchived` is the ONLY way to lose a conversation in this app — hence a
  separate verb from closing, a bare-id regex, and a per-row confirm on the phone. `e2e-archive.mjs`.

### `convfork.ts`

A conversation cut at a TURN and written out under a new id, so a session that went wrong at turn 7
reopens at turn 6. The need is ordinary and the CLI answers none of it non-interactively: a session
misreads the request and spends an hour down a wrong path, and the only moves are to let it finish,
interject, or kill it and lose the good half with it — all three expensive on a phone.
`--fork-session` forks from the END; `/rewind` is a TUI picker. So we write the file.

Writing another program's state file is only defensible because of two facts about the format, both
CHECKED against real logs on this machine rather than assumed:

1. **The message chain points backward, but the bookkeeping does not.** Over 132,320 `parentUuid`
   values in three projects' logs, not one names a record appearing later in its file; the same
   holds for `leafUuid`, `snapshotMessageId`, `logicalParentUuid` and the compact metadata's
   `headUuid`/`tailUuid`. The conversation is therefore a prefix-safe structure: no `parentUuid` to
   re-point, no `last-prompt` to patch. What is NOT true — and the design note that preceded the
   file said it was, on the strength of one 399-record sample — is that *nothing* points forward.
   Two record kinds are written slightly AHEAD of the message they name, because the CLI writes them
   when a turn begins rather than when it lands: `file-history-snapshot.messageId`, and the `system`
   record that opens a compact, whose `compactMetadata.preservedSegment.anchorUuid` names the
   compact SUMMARY record that follows it. Simulating the cut at all 7,076 turn boundaries in four
   projects' logs, 4.8% left at least one such reference naming a record the cut had removed.
2. **The CLI's own `--fork-session` output is the template.** Three logs in one project directory
   are a parent and two independent forks of it. Diffing the 1,241 records all three share, keyed by
   `uuid`: `sessionId` is rewritten on every copied record (1,241 of 1,241); `session_id` — the
   other spelling, which really does occur alongside it on `user`/`assistant`/`attachment`/`system`
   records — is NOT (all 1,226 copied records carrying it still name the PARENT in both forks);
   `uuid`, `parentUuid` and `timestamp` are untouched, which is what makes the backward-pointing
   property survive the copy at all; and the two sibling forks differ from each other in exactly
   `sessionId` and `promptId`.

So `rewriteInto()` moves **`sessionId` and only that**. The argument, beyond copying the CLI's
output: the two fields answer different questions. On a natively forked log `sessionId` is uniform
across the file and `session_id` is not — copied records keep the parent's, records the fork itself
produced carry the fork's. `sessionId` is "which conversation file is this record part of", a
property of the file that must be rewritten or the records do not belong to it; `session_id` is
"which session produced this record", which is PROVENANCE, and for a copied record the honest answer
is still the source session. Rewriting it would make the fork claim it produced turns it did not.
`promptId` is left alone too, where the CLI mints a fresh one: nothing in the format points at a
`promptId` — every backward reference names a `uuid` — so regenerating it buys no consistency and
puts nondeterminism into the output of a function whose whole safety story is that you can diff its
result against the source and see one field move. `JSON.stringify` over a `JSON.parse` result is
byte-identical to what the CLI writes (key order preserved, compact lines, no value `JSON.parse` can
produce that would serialise differently), verified over a real 197-record log, all 197
round-tripping exactly.

The cut is after the WHOLE turn — before the next record `promptOf()` accepts as a real prompt, so
tool results and attachments ride along, and `promptOf` is reused rather than re-derived.

**`pruneStranded()` is not cosmetic**, and the obvious reading ("a dangling id in a bookkeeping
record, who cares") is wrong in exactly the situation the feature is for. A `/compact` writes a
`system` record carrying `compactMetadata` and then a `user` record carrying the SUMMARY of
everything it dropped; `promptOf` accepts that summary as a real prompt — correctly, it is what the
reader shows as a turn — so a fork at the last turn BEFORE a compact cuts between the two. The
prefix then keeps the instruction to discard the pre-compact history and loses the summary standing
in for it. Observed, not reasoned: a two-turn conversation forked that way could name only its
second turn, where the same fork with that `system` record pruned named both. The other 99% of the
class is `file-history-snapshot`, whose `messageId` names the first message of the turn the cut
removed; those are harmless (a resume with one dangling was verified to work) but they are the same
fact, so they go the same way rather than by a second rule.

Reference detection is a short CLOSED list — `parentUuid`, `logicalParentUuid`, `leafUuid`,
`snapshotMessageId`, `messageId`, `headUuid`, `tailUuid`, `anchorUuid` — because the format is full
of ids from other namespaces that look identical and resolve to nothing: `id`, `tool_use_id` and
`toolUseID` are API message and tool-call ids, and across 100,808 of them in three projects' logs
not one named a record uuid. Treating those as references would make the pruner delete most of the
conversation. The eight above resolve essentially always — 146,849 hits, 8 misses, all `messageId`
on a snapshot whose message is not in the file at all — which is what makes "not in the prefix" a
sound reading of "the cut removed it" without a second parse of everything past the cut. The
`message` and `toolUseResult` subtrees are never walked (every foreign id lives there, none of the
eight keys does, and between them they are ~all the bytes of a log): a correctness rule first and a
cost rule second. Only a record naming a uuid ABSENT from the prefix is dropped, so a chain record
never can be — `parentUuid` points backward and everything backward is in the prefix by
construction. Over 7,076 simulated cuts this removed only `file-history-snapshot` (838) and compact
`system` (8) records, never a `user`, `assistant` or `attachment`, left zero stranded references,
never lost the turn the cut was aimed at, and reached a fixed point in one pass every time. The loop
is capped anyway: a rule that can delete records must not be able to delete all of them because of a
format change nobody has seen yet.

**The failure mode is contained by construction**, which is the other half of why this is allowed to
be tried at all: the source is opened READ-ONLY and never modified, the output is tmp+rename under a
FRESH uuid, and so a malformed result is a new file under a new id that nothing yet points at. The
original conversation is never the file we wrote; two forks from one turn are simply two files; and
`deleteArchived` stays the only way to lose a conversation. Its bare-id regex is reused here for its
own reason: an id reaches `transcriptPath`, which is a `join` and would take `../../…` perfectly
happily, so a traversal-shaped id is REFUSED rather than sanitised — stripping the dots would
silently fork some other directory's conversation, and a refusal is a bug report where a
sanitisation is a mystery. `MAX_SOURCE_BYTES` (256 MB) exists so that a corrupted or runaway file
becomes an error message instead of an out-of-memory kill of the daemon driving every other session
on the machine: `parseTranscript` gets to tail-read a huge log because it only shows the newest
turns, but a fork needs the HEAD and has to hold the whole file. File checkpoints in
`~/.claude/file-history/<sessionId>/` are NOT copied, which bounds a fork's own `/rewind`.

`ForkOk` reports `records`, `dropped` (unparseable lines, normally 0) and `pruned` (fires on roughly
one fork in twenty). **The premise was tried on the real CLI before anything was built on it** (a
throwaway repo, four cheap turns): `claude --resume <newId>` accepts a file we wrote, headless and in
the TUI, and answers from the forked history (forked at turn 1, "what did you say" answered "ONE"
where the original answered "ONE, TWO, FOUR"). A cut at a tool turn carries the whole turn, `tool_use`
and `tool_result` together; the original's sha256 was unchanged after every fork, malformed ones
included. **Driving `/rewind` inside a fork is not built**, and what blocks it is known: a fork has
none of its parent's checkpoints until `file-history/<sessionId>/` is copied (a second write outside
the conversation file), it needs a picker-walker on `submitPromptBox`'s pattern (read, move, re-read,
never open-loop key counts), and an in-place rewind branches the log, which the linear
`parseTranscript` would render as both branches.
`packages/host/test/convfork.test.mjs`, `scripts/e2e-forkfrom.mjs`.

### The slot check — `shared/intent/slot.ts` and the assessment's `conflict`/`split`

Smart pick (removed 2026-10-16: ~26 real passes, 0 merges, 2 reorders) re-judged the queue at fire
time and was mostly blocked by the clock rule. Its replacement asks ONCE, when a timed row lands in
a slot that already holds others, and the check is the ordinary assessment scoped to that slot —
one sidecar call, only on a tap, every change approved one at a time
(R-automation-057).

**A slot is "fires together", computed by one function on both ends.** `slotsOf` buckets waiting
one-off timed rows: `window` rows by the reset read back off their own `nextAt` (both edges, any
lead), one-off instants by `nextAt`, both within `RESET_MATCH_MS` — the scrape jitter
`budgetpass.ts` measured. A one-off instant that lands on a window slot's reset, or on a member's
own fire instant, JOINS that slot: they fire together, and splitting them by how the clock was
typed would hide the pair most likely to collide. Clustering is greedy from the earliest instant so
rows 4 minutes apart never chain into one long slot. `SlotRow` is the one input shape;
`slotRowOfIntent`/`slotRowOfItem` build it so "waiting" means one thing on both ends, and
`slotMates` is the cut whose length is the count. A key travels on `assess.run`'s optional `scope`
and is matched back with tolerance (`findSlot`) — the phone may read the reset a minute apart.

**Merging across clocks inside one slot takes the LATEST member's clock** (`latestClock`), so the
merged row never runs before any member asked; a near-tie between two different rules is null,
because which one is later can flip on the next scrape.

**`conflict` is words.** Two or more known ids and a sentence; there is no `AssessChoices` field
and no mutation for it, so "nothing applies itself" holds by construction. **`split` posts two
texts in place of one intent row** (same clock, original ARCHIVED, never cancelled) and is refused
when the two texts together no longer name every path the original did (`transportPaths`) —
appending the lost path would be this module writing the instruction.
`packages/shared/test/slot.test.mjs` · `packages/shared/test/assessslot.test.mjs`.

**The host half** (`assess/hassexec.ts`, `hassinput.ts`, `hassapply.ts`). `assess.run` with a slot
`scope` judges EXACTLY the caller's ids, never the host's slot: `startAssessment` re-derives the
slot from this repo's live assessable rows with `findSlot` only to CONFIRM them — every id sent must
still be waiting and sit in that slot, and at least two must, else "the slot changed since you
looked — it now holds N; open the check again". It used to run over the host's members instead,
and greedy clustering means one row posted since (an agent's `new` at T−2m beside the `a`@T,
`b`@T+4m the phone counted) moves the cut: the run judged a row nobody saw and dropped one they
did. A slot that merely GREW around the rows sent runs over the rows sent. A key that matches
nothing (rows ran or moved, the reset drifted past `RESET_MATCH_MS`) or a slot down to one row is
refused in a sentence too, and no run is posted — nothing is bought. The prompt gains one paragraph only on a slot run
(when they fire, order WITHIN the slot, merges on the latest clock, splits, conflicts) plus the two
JSON lists; the repo-wide prompt is unchanged. On apply:

- **split** posts both halves on the original's trigger and run settings (`holdForHost`, target,
  budget, launch…, never its `label`), THEN archives the original with `edit({archived:true})`. The
  ids are a hash of (run, sid) (`splitIds`), so a replayed apply finds them through `post()`'s
  at-most-once and posts nothing twice. **Every stop leaves one runnable copy, never two:** a
  refused post sets aside EVERY half that exists and has not started — not only this call's, since a
  replay can find half 1 from an interrupted apply, and left queued beside the original that job
  ran twice — and an original whose archive `edit` is refused (`.ok` is read) sets both halves aside
  and says so in `detail`. **A split is refused when a live row chains `after` the original**
  ("it is waited on by “…”") — archived, the original never settles and the chain waits for ever.
  Refused rather than re-pointing the chain at half 2: that rewrites a person's trigger, and "after
  the whole job" is not "after its second half". The archived row carries no reason (there is no
  field for one); the halves' `origin` (`assess:<runId>`) is the link back.
- **conflict** has no branch in the apply at all.
- **merge**, slot or repo-wide: the merged row now carries `latestClock` of its members' ONE-OFF
  clocks (trigger with its grace, plus that member's `holdForHost`). Before, every merge posted
  untimed, so merging a timed row made it run earlier than asked. Untimed members do not stop it
  (they are content to wait); recurring members are a rule and their clock is never copied; a null
  `latestClock` refuses that merge in words and its members stay. Members are still
  cancelled+dismissed — `merged into <id>` lives on that result, and archive has no reason field.
- **order** in a slot run goes through `backlogedits.reorder` (the drag's verb: the rows trade their
  own seats, every one stamped `handOrdered`); `pinRanks` is not consulted. A slot MERGE is posted
  at its members' lowest seat (`memberSeat`: `order ?? createdAt`) so it joins that trade — posted
  at the run's `rank` (a small integer) it handed the backlog's first seat to the slot.

Refusals travel only in the apply `detail` (the toast), not as a wire field.
`packages/host/test/assessslot.test.mjs`.

### `fanoutruns.ts` — a sweep, rebuilt from its rows

`fanoutRuns` reconstructs a run from the N intents sharing its `groupId`. It lives in `@waterplane/shared`
and is not duplicated, because both ends render it. It walks every intent, so call it ONCE per list
and never per row.

### `agentintents.ts` — later work, asked for by an agent

The gap it closes: the phone could post a timed prompt (`schedule.save`), a chained one (`intent.post`
with `after`) and a new session with a prompt (`session.create`), and the agent the person was
talking to could do none of them — asked for "run this three hours before the weekly reset", a
session could only write the prompt into a file for the person to paste into the send sheet.

- **One path into the store, not two.** `postClientDraft` is what `routes/work.ts`'s `intent.post`
  did inline — `containRepoDir`, the naming authors forced to `hand`, `pastBudget`/`budgetPass`
  stripped — lifted out so the socket route and this HTTP route both call it. A rule added to one
  is added to both by construction.
- **`origin: "agent"` is the host's to write** (`ORIGIN_AGENT`, `shared/intent.ts`). The route stamps
  it; the socket path strips it, so a row wearing it was posted by an agent and nothing else. The
  phone says so in `AGENT_POSTED_WORDS` on the backlog row and the Activity row — one string — and
  otherwise treats the row like any other: edit, re-time, delete.
- **At-most-once by the caller's `key`, forever.** The row id IS `agent-<key>` and
  `IntentManager.post` answers an id it already holds with that row (`existing: true`). That guard
  outlives the 45-minute ack ledger, which is why the route needs no ackId of its own: a curl retried
  a day later, racing, or after a cancel gets the same row and writes nothing.
- **The phone's own draft shapes** (`useSend.tsx`): a repo target is `serial` and opens a fresh
  session; a session target is `pinned`; every row is `auto`, so it waits for the person's auto-fire
  switch and the budget like a scheduled item. **One-offs only** — `once`, a `window` rule with
  `oneShot`, `after`, `now`. A standing rule is refused in words: it is something the person should
  see every week on the phone's Schedules sheet, not something an agent sets up in passing.
- **`fires` is `whenWords`** — moved, unchanged, from the web's `sendIntent.ts` into
  `shared/schedule.ts` (with `fmtWhen`/`inWords`/`afterWords`, re-exported there) so the agent is told
  the send sheet's sentence and not a second phrasing of it. A window rule before the host has read
  the usage meter says *armed once the host reads the window*, never *never*.
- **`POST /api/agent/backlog` — words on the person's list, never started.** The socket's
  `backlog.add` body moved into `addClientBacklogItem` and both routes call it (the socket keeps its
  ack ledger and in-flight join around it; the agent's at-most-once is the same `agent-<key>` id,
  through `backlog.add`'s new `opts.id`). The item carries `Intent.manual`: **rung 1 holds it** with
  `MANUAL_HOLD_TEXT`, auto on or off, pinned or not, so auto-fire cannot
  start it — the person's own `fire` is `runNow`, which skips the ladder, and is the one way it runs.
  A new field rather than `archived` (hidden by default, so the person would never see the add) or
  "no `auto`" (which the ladder reads as a person's tap and fires at once). The phone's backlog row
  says it, and `▶ next` skips it as it skips a clock still ahead. A `when` or `fire` on this route is
  refused in words — timed work is the intents route.
  **`proposedBy` — a script's proposal** (R-automation-078): the same add with origin
  `proposed:<name>` (shared `proposerName`: `[A-Za-z0-9._-]`, at most 31 chars so origin stays ≤40;
  anything else is refused in words). Still `manual`, same key semantics. A NEW one sends ONE push,
  kind `proposal`, attention, keyed `proposal:<row id>` (`proposalNotice`; the route's
  `announceProposal` dep); `server/intentDeps.ts`' store-change handler (it filters on `proposalPushKey`) resolves that key on any
  store change once the row is no longer `isPendingProposal` (fired, given a clock — the send sheet's
  upsert re-writes it as the person's row — or deleted). The socket strips a `proposed:` origin like
  `agent`. The phone's launcher strip and row mark: `features/backlog/proposalsLogic.ts`, `ProposalsStrip.tsx`.
- **`GET /api/agent/queue` + `POST /api/agent/queue/order` — the run order, by prompt.** Several
  rows on one reset fire in `order ?? createdAt` order, and the person asked to say which goes
  first by telling their agent rather than dragging. The queue lists EVERY waiting row (not settled,
  not started, not archived), the person's too, because the person is the one asking; `order` takes
  2–200 ids and calls the drag's own `backlog.reorder`, so the rows are stamped `handOrdered` and **trade their OWN slots** — a row not listed keeps its seat.
  That same change is what let the phone drag inside a filtered cut: `reorder` used to renumber
  the list 0..n, so a subset would have jumped ahead of every row off screen, and drag was refused
  whenever anything was filtered — including the *on a clock* cut built to gather these rows.
- **Who may call** is [protocol-and-security.md](../protocol-and-security.md)'s paragraph: loopback,
  not proxied, not a browser. DELETE cancels only a row an agent posted; a person's row is theirs.
- Pinned: `packages/host/test/agentintents.test.mjs` (every refusal as a sentence, the non-loopback
  gate no e2e can reach), `scripts/e2e-agentintent.mjs` (post, retry, race, list, cancel, the phone
  sees the mark, a socket cannot claim it, browsers and proxies refused).

## A clock may name a session, because the CONVERSATION outlives it

The reported shape: *"for some of these waiting sessions I have scheduled a
response for after the weekly session window resets, but I'm not sure if that
even works or if such a scheduled go fires in a fresh session"*. It did not
work, and it did fire in a fresh session — by construction, and with a sentence
apologising for it.

**What happened before.** `sendBlocker` refused a clock over a `{kind:"session"}`
target (*"a session id is per-boot — schedule it against the repo instead"*),
and `scheduleReaim`/`seedReaim` softened the refusal by rewriting the target to
the session's repo, saying so in a `form-hint`. Every one of those sentences was
true about the ID. None of them was true about the ASK: at the instant, the row
opened a NEW, EMPTY session in that repo — none of the work the reply was about
in its window, and the waiting session still parked on its question.

Two facts made it fixable:

- a session id lasts as long as its process; the CLI **conversation** does not.
  `--resume <claudeSessionId>` reopens it, which is exactly what `doResurrect`
  already does after a usage-limit exit;
- the moment the row is written, both are known — the session is live, and the
  host can read `SessionInfo.claudeSessionId` off it.

So the row remembers the conversation: `IntentTarget.resumeConvId`, stamped by
`IntentManager.snapshotConv()` on every write path that can set a session target
(`post`, `upsert`, `retarget`, `update`) and **only ever filled** — a re-save
that could blank it would be `revivedShape`'s bug one field along. It is never
read at fire time, because by then the answer is gone and the alternative is the
guess `revivedSessionFor` exists to have stopped making.

`reopensConversation(i)` (`@waterplane/shared`) is the one predicate over it — a
snapshot AND a clock. The clock half is not decoration: a row aimed at a session
for *now* or *when it's free* is about a process that exists as it is written,
and reopening a conversation on its behalf would put a second agent in the
worktree every time a restart took the sessions with it.

**Before reopening, it looks for the conversation already OPEN** (`liveConvSession`,
2026-09-30). The row's session id can be gone while its conversation is live under
another id — a person reopened it from *Recently closed*, or a restart without tmux
re-keyed it — and a second `--resume` then put two CLI processes on one conversation
in one worktree. Rung 5 and `execute()` both ask it over the same session facts
(`SerialSessionState.convId`, off `claudeSessionId`): a live match is typed into,
held by ITS readiness like any session target; none, and the reopen below runs.
The phone says all this on the strip (`tieNote`: *tied to this conversation — close
it before then and the desktop reopens it*) and the close sheet starts such a session
KEPT (`isKept`, `timedKeptNote`), because a bulk close is how it gets closed unlooked-at.

Three places ask it and nothing else re-derives it:

- rung 5 (`targetVerdict`) lets such a row through with its session gone, with
  no session id on the verdict — opening one IS the work, the same position a
  fresh repo target has — and `needsSlot` counts it, so it spends an automatic
  session slot like any other spawn;
- `IntentManager.execute()` routes it to `freshSession` instead of `deliver`,
  and `BacklogManager.openItemSession` reads the same snapshot and passes
  `resumeMode: "continue"` + `resumeSessionId`, i.e. `--resume <id>`. Never
  `--continue`: the gap between writing the row and its instant is days, and
  whatever conversation is newest in that worktree by then is not the one the
  words were about;
- `intentToBacklogItem` ships it as `BacklogItem.reopensConv`, because the
  backlog says two OPPOSITE things about a closed target and the phone cannot
  derive which — *target closed — held* (true of every session-aimed row that
  cannot reopen) against *session closed — reopens its conversation*.

The limit re-aims (`tick`'s and `sweepRunning`'s) now spread `...row.target`
rather than building a fresh one: a resurrection reopens the SAME conversation,
so a row that could reopen it before the wall must still be able to after one.

**What this does NOT do.** A row aimed at a session that is still parked on a
question is held on `awaitingAnswer`, exactly as before — prose typed at an open
dialog goes into the dialog, so it neither runs nor answers. The reply lands
when the box is answered, or, if that session died at the wall, in the reopened
conversation. Scheduling an ANSWER to a box (a choice, fingerprinted) is a
different feature and is not this one.

## A weekly wall gave up the same afternoon it started

Reported alongside the scheduled-reply work above: *"I'm not sure if that even
works"*. It did not, and the reason was not the schedule — it was that the
session the reply was aimed at had stopped existing days before the reset it was
waiting for.

**The arithmetic.** A weekly limit was scheduled as *now + 5 s, then every ten
minutes* (`LIMIT_RETRY_MS`), bounded by `LIMIT_MAX_ATTEMPTS = 24`. That is under
four hours. A weekly window resets days later. So every weekly wall exhausted
its attempts on the afternoon it began, emitted `gaveup`, and left the
conversation shut — while the phone had been told it would come back. The
resurrect path was worse than the in-place one: it took the 5 s branch on EVERY
attempt, so the whole budget went in minutes.

Each of the three pieces was a different thing being conflated:

1. **A DATED reset is not a guess.** The weekly branch existed because a banner
   read off a screen prints a bare clock time, which resolves against TODAY and
   therefore the wrong day. True — and `markLimitBlocked` was applying that
   distrust to the CLI's own log as well, whose `quotaLimits.resetsAt` is an
   INSTANT (`limitlog.ts`) and is exactly as true weekly as five-hourly. It now
   takes a `dated` flag and keeps that one.
2. **Waiting is not churn.** With nothing dated, the delay now WIDENS —
   `limitretry.ts`'s `LADDER_MS`: 5 s, 1 m, 5 m, 30 m, 2 h, then 6 h for ever.
   The short rungs are the cases that answer immediately (an upgraded plan; a
   banner left in the scrollback by a wall that has already lifted); the cap is
   the rate that suits something resetting next week.
3. **Patience is a CLOCK, not a count.** `LIMIT_MAX_ATTEMPTS` is a churn guard
   and says nothing about how long a wall may last, so the give-up is now
   `LIMIT_GIVEUP_MS` (8 days — a weekly window and a bit) and the cap rose to 64
   because the ladder makes 64 attempts span a fortnight rather than an
   afternoon.

**Nothing is typed before a known reset** (owner, 2026-12-31). A dated reset more than
six hours away used to have the ladder running UNDERNEATH it, so that a wall lifting
early was noticed. In practice a weekly wall dated 18:00 was asked at 08:12, 08:22 and
08:52, each one a dead turn in the conversation. `nextLimitAttempt` now takes `known`
(`dated` or `daily`) and waits for that instant alone; an early lift is the person's
"resume now". The ladder, and the six-hour horizon with it, is left for a wall whose end
nobody knows. The CLI writes its log row a moment AFTER the notice, so a date arriving
late moves the timer already armed on the screen's guess (`markLimitBlocked`).

One rule now serves both paths (`SessionManager.limitRetry`): a session still
running behind a block, and one that exited at it. They had two copies of the
cadence and only one of them had been thought about since.

**The bare weekly time is now a lower bound, not dropped** (owner, 2026-10-31).
Point 1 above kept the log's instant and still threw the screen's away: a weekly
notice naming only a clock time ("7pm") had nothing to wait for but the blind
ladder. The owner chose the earliest possible reset instead. `markLimitBlocked`
keeps the detector's resolution of that time (its next occurrence, in the
notice's zone — no second parser) and marks the block `limitResetKind: "daily"`;
`nextLimitAttempt`'s `known: "daily"` then waits for it with no ladder underneath, and an attempt there
that finds the wall still up rolls the instant forward by whole days — one
attempt a day, at the earliest moment it could lift, until it does. The attempts
cap, the 8-day patience clock and the host-wide hold-off bound it as before. A
`dated` instant (log or a backend's channel) set on the block is never
overwritten by a later bare time. The resurrect path asks the same rule.
Pinned: `packages/host/test/weeklybare.test.mjs`.

### …and which session replaced which, across a restart

`revivedBy` — dead session id → the one `doResurrect` opened for it — was
memory-only, with a comment arguing that the resurrection timer is memory too.
That holds for a PTY, whose ids are per-boot. It does not hold under tmux, where
sessions and their ids survive a restart (`rediscover()`), and the gap between a
weekly wall and its reset is DAYS — which is many restarts. So the one fact
nothing else can reconstruct was being dropped inside exactly the window it
exists for, and every row following a resurrection (`manager.ts`) went back to
waiting on a session that was never coming.

It is persisted now (`.waterplane/revived.json`, `{dead: {to, at}}`, capped by count
with the oldest dropped — `at` is there so "oldest" still means something after
a reload), and `diedAtLimit` consults it for a session this host no longer
holds: that file is written by `doResurrect` and nothing else, so an entry in it
IS the answer to "did that session die at a wall".

### The bound that was never reached, because every reopen reset it

Two shapes of the same wall, and only one of them gave up.

A session that stays RUNNING behind a block accumulates `attempts` in one place,
so the old cap was reached in about four hours and the wait ended with `gaveup`.
A session that EXITS at the wall does not: `doResurrect` opens a NEW session,
that session re-hits the wall seconds later, and `markLimitBlocked` treats a
block BEGINNING as a fresh one — `attempts = 0`, `blockedSince = now`. So the
count never grew, the cap was never reached, and a weekly wall reopened the
conversation on the hold-off cadence (~10 min) for days: hundreds of processes,
each dying on the same wall, with nothing in the record saying so.

That path is the common one here — the CLI quits on a plan limit rather than
parking — and it is why a ladder alone would have fixed nothing: every rung
would have been the first rung. `Session.limitCarried` carries the block across
the reopen (its attempt count and when it STARTED), `adoptCarriedBlock` decides
whether to adopt it, and a carry older than `LIMIT_CARRY_MS` is dropped — a
session that came back, worked for a week and met a new wall must not adopt the
old one's clock and give up on arrival.

The give-up notification is now said once per block (`noteGaveUp` + the
`Session.gaveUp` latch, `recover/giveuplatch.ts` — see the `recover/` section): both callers are re-asked by the minute sweep, so
emitting from them directly pushed one notification a minute for as long as the
wall stood.

## `peers/` — delegating a job to another waterplane host

Delegate and report back, nothing else: a job opens ONE session on the peer and its final answer
returns as ONE prompt. One entry per module; the wire types are `shared/peer.ts`.

**The decisions.** PULL, not push: the asker polls the peer only while a job is open
(`WATERPLANE_PEER_POLL_MS`, 5 s running, backing off to 60 s while unreachable, 30 s at a usage limit;
a restart resumes from `peer-jobs.json`), so each edge has one direction of trust and the asking side
needs no inbound route. Code travels through the shared git remote, never rsync, and the peer never
clones: a repo it does not have is a refusal sentence, because `WATERPLANE_ROOT` is everything
reachable from the phone and widening it is the owner's call. The job worktree sits under
`.claude/worktrees/`, below discovery depth, so a job never shows up as a repo on the phone; it is
kept for inspection and swept after 7 days (`PEER_WORKTREE_MAX_AGE_MS`). `PEER_API_VERSION` follows
`PROTOCOL_VERSION`'s rule: an additive field never bumps it, a changed meaning does. A peer session
at its usage limit reports `limit` with the reset words and the report arrives after the resume; a
failed fetch on the peer is `failed` with git's stderr; an artifact that cannot be fetched is listed
as "not fetched: <why>" while the rest come.

- **`peers/store.ts`** — `peers.json` (0600, under the host store dir). Outbound rows keep the clear
  token, inbound rows only its sha256 (the `deviceledger.ts` shape); an unlisted name is refused;
  delete invalidates. A separate ledger from devices, so a password change does not rotate it.
- **`peers/routes.ts`** — `/api/peers` (phone, trusted path only via `canManage`; lists the peers from loopback too, and
  answers `self: { addr }` — this daemon's own tailnet `ip:port`, null when it is not bound on one, set by `main.ts`
  through `setPeerSelfAddr`, which is what the phone pairs with when a host is saved as an https front door) and the `/api/peer/*`
  gate (trusted kind, peer bearer, version header: 403 "not paired" / 409). Serves `hello` itself and
  hands the job routes to `serve.ts` through `setPeerServe`. A device token never reaches it.
- **`peers/serve.ts`** — inbound. Matches the request's remote to exactly one local clone by `remoteKey`,
  refuses the clone this daemon runs from, fetches the branch, adds a detached worktree at the commit
  under `<clone>/.claude/worktrees/peer-<from>-<key>` (`<from>` is the peer's name for the asker), writes the
  marker (`<state dir>/peer-job.json`) that `scripts/restart.sh` and `deploy/install-service.sh` refuse on, and posts the job as an ordinary intent row (so the owner's auto-fire switch, budget and slot cap
  hold it). Reports the last assistant turn, capped, plus the outbox files it names.
- **`peers/jobs.ts`** — outbound ledger (`<state dir>/peer-jobs.json`) and state machine, pure over an
  injected clock and fetch. The peer names a job after what IT calls us, so the id from its POST answer is kept as
  `remoteId` and every later read (poll, artifacts, restart-resume) goes by it; the local id never changes. A
  refused/failed POST answer is terminal and its sentence is the report. Polls only while a job is open; `unreachable` is a state, never `failed`.
  The report is a pinned session-target row through `postClientDraft`, once by id; asking session gone
  gives a manual backlog row and a notification.
- **`peers/client.ts`** — http to a peer: the version header on every call, a cached `hello`, one
  in-flight poll per job.
- **`peers/agentpeer.ts`** — the loopback route `/api/agent/peer/<peer>/intents` the asking agent
  `curl`s. Same caller refusal as `agentintents.ts` (loopback, no browser, not proxied); checks the
  branch is on origin before anything is sent. The body's `peerDir` (a path on the PEER) picks one of two clones and
  is forwarded as the job's `dir`; `dir`/`repo` are this host's. Report files land in the asking repo as
  `.claude/outbox/peer-<peer>-<stem>-<timestamp>.<ext>`. The repo-facing paragraph is in `reposkilltext.ts`.
- **What a peer job cost, and who it was for (WP8).** Both desktops usually sign in as the same account, so
  a job's spend counts against the same 5-hour/weekly limits while this desktop's ledger never sees it.
  The PEER measures (`serve.ts` `peerJobCostOf`, off the job session's `getContextSeries` — the same
  `ctxlog.ts` pass its own cost chip draws from): `usd`/`tokens` only where the subagent directory was read
  (`usageTok` present), `model` as an alias, `durationMs` from the row's `startedAt` to `settledAt` (to now
  while it runs), `weekPct` only off a weekly calibration fresher than `BUDGET_STALE_MS`
  (`sessionbudget.ts`'s `lastBudgetCal`) — each ABSENT on its own, never 0. It rides `PeerJobView.cost`
  (additive; `PEER_API_VERSION` unchanged). The asker cleans it field by field (`cleanPeerJobCost`), keeps
  the last reading in its ledger (a later view without one never zeroes it), puts its parts in the report's
  head (`[report from peer pc · $0.84 · opus-5-5 · 6 min]`), publishes every job a session sent as
  `SessionInfo.peerJobs` (open AND settled — `peerWait` is only the one it waits on), and serves the ledger to
  the phone at `GET /api/peerjobs` (trusted path, read-only, no token, no report text). The asking session's
  label rides the request (`askerLabel`) into the job worktree's marker, and `server/sessionEvents.ts` stamps
  any session created in a job worktree with `SessionInfo.peerJob` before its first broadcast, so the peer's
  row says "job from mac · <asking session> · <label>". A cost is never summed with this desktop's: the phone
  prints the split (`peerSpendSplit`), and the weekly calibration adds only jobs wholly inside the window and
  says so (`peerWeekSpend`, "incl. $0.84 on pc").

## Moved out of skill `host-work` (2026-10-17)

_Verbatim from the skill as of 2026-10-17; the skill is the rule — where this text disagrees, the skill wins._

The rules stayed in the skill; the incident counts and design history that sat in its bullets are kept here, verbatim.

### `backlog.ts` — why every fired item has its own conversation

**EVERY FIRED ITEM GETS ITS OWN CONVERSATION** (`openItemSession`, titled `backlog · <repo> ·
  <label>`, `{kind:"repo", fresh:true}`) — the one shared `backlog · <repo>` session per repo is
  RETIRED, for a number this repo already had: `sessioncost.ts` puts break-even at ~3 turns for a
  window at 5×, a shared backlog of unrelated items reaches 5× within a handful of them, and
  `CLAUDE.md`'s measurement is 124 conversations out of 8,968 being 76% of a fortnight's tokens.

(`reapAutoSession` is gone; `closedBy: "auto-slot"` survives only on old
  closed rows)

(hook-, box- and
  silence-aware in one implementation; the old PTY-silence reading reaped live turns, and a turn
  silent for 60 s is a permission box or an `AskUserQuestion`, i.e. a session waiting on a PERSON)

an ungated shortcut settled a three-turn item `done` with two turns never
  typed.

### `intents/` — measurements and removed machinery

so a synchronous batch of writes lands before any claim (~30 host tests pin that batching)

`openFor` /
  `opened` / one-repo-per-pass are GONE.

(a parent that missed its grace made no child at all: 7 real rows, `failed`, in no
  backlog)

### Second trim pass: measurements and incident prose, verbatim

Cut from the skill's bullets in the review pass; the rule each belonged to stayed in the skill.

- (why: `sessioncost.ts` break-even, CLAUDE.md's measurement)
- , and a slot held until restart is worse than a closed conversation
- ; a turn silent for 60 s is a permission box or an `AskUserQuestion`, i.e. a session waiting on a PERSON
- — the CLI's turn flag says nothing about a `run_in_background` Bash or a Monitor underneath, and closing one on a verdict is what CLAUDE.md forbids
- — closing an orchestrator waiting on a subagent killed the subagent
- : `autoFireBlocker` never reads `idleFor` on a hooked session, so without it the 10-min linger was the sweep's 1-min interval
- , and a WEEKLY limit reopens after 5 s and re-hits the wall by construction, so every weekly wall is a two-wall sequence and the second one requeued
- : the gap to the reset is HOURS, and a session a PERSON opened there was handed the row and completed it on their own Stop
- , and *Recently closed* hands the title straight back to a session a person is now driving
- (a Stop seen while step k was being delivered proves step 1 ran and nothing more)
- — so "open the session" is there when somebody presses it
- — a fresh repo target passes rung 5 unconditionally, so five rows in five repos would each read the cap as untouched
- , against an ever-growing read on the loop that pumps every PTY
- , so a 03:00 anchor behind a 07:00 window was never OFFERED rather than merely late
- , so re-timing a backlog row in the send sheet DELETED the title somebody typed into it
- a kicked pass settled the row failed and it fired anyway; the
- , so supplying three of them makes every chain look patient and none of them is
- — a judgement about rows a person may disagree with, so once ever,
- , while Apply has said "they run again when their turn comes"; the ordinary waits (budget, slot, `serial`, hours, a live chain) are NOT refused, because they are what that sentence means

### `agentfollowup.ts`

`POST /api/agent/followup` — an agent flags ITS OWN session for follow up with a one-line reason (R-sessions-044). It can set the flag and never clear it: there is no DELETE, and an empty reason is refused, so the only way a flag goes away stays a person's tap. Same caller gate as `agentintents.ts` (`agentCallerRefusal`): loopback, not proxied, not a browser. The session is named by `session`, or found from the agent's `$PWD` (`resolveFollowUpSession`, pure, pinned without a daemon): the longest session cwd that is the dir or a parent of it.

### `agentexposure.ts`

`GET /api/agent/exposure?dir=` and `POST /api/agent/exposure/triage` (R-monitoring-004) — an agent marks a crash group or exposure finding seen, investigating or fixed, and never clears a mark. Same loopback-only, not-a-browser gate as `agentfollowup.ts`. The POST needs a resolving live session in `dir` (refused with the follow-up route's status and sentence), and `by.repo` is that session's. The GET lists OPEN findings (accepts and marks applied); `?all=1` adds accepted / fixed ones with a `status` and the `staleMarks` whose group is not in the newest reading. `fixed` is refused for a finding with no `appVersion`, because a fix is compared against the version that reports the crash.

## `prepushcheck.ts` — the pre-push hook without a push

The hook failed pushes often, and the only way to learn that was to push. Git's hook contract makes
a check nearly free to build: `<remote> <url>` as arguments plus the ref line on stdin IS the check a
push would run, for any repo's hook. It is a job in `git.ts`' push map rather than a second kind of
job, so the clock, the streamed steps and the pull lock all come with it.

A verdict is a mark on a commit and never a gate. The real push always runs the hook: no
`--no-verify`, no skip on a remembered pass. Where the hook keeps its own cache of passed trees
(usmc's `ci_cache_*`) the push after a green check takes seconds; a hook with no cache simply runs
again. A chosen commit and a partial push need the hook to test the commit it is GIVEN, which a
hook that works in the working tree does not: it would judge the newer commits the push leaves
out. So that is a declared fact per clone, `git config waterplane.prePushTestsCommit true`, and
without it only a clean HEAD gets a verdict. Verdicts sit in the git common dir, so worktrees share
them and a folder rename keeps them. A run a signal, an interrupt or a newer push stopped is no
verdict either way.

`git/check` and `git/pushto` are routes of their own because an older host ignores an unknown body
field: a `check: true` on `git/push` would have pushed the whole branch.

## Agent readings — agentreadings.ts, agentscan.ts, agentclass.ts

Four weekly figures per repo that no git-only engine can take, because they come off the claude
conversation logs this desktop keeps (`GET /api/repos/:id/agentreadings`, drawn in the
repo-readings sheet's *agents* region, `AgentReadingsRegion.tsx`, every sentence in `agentReadingsWords.ts`):

- **Start context**, **Before the first edit** (look calls), **Requests per committing session**
  (2026-11-12, R-metrics-063) — the agent series' weekly buckets (shared `seriesOf` over the same
  points `GET /api/agentpoints` serves, so this region and the token-stats card never disagree),
  handed to `foldAgentWeeks` as its fourth argument. Every median needs `SERIES_MIN_N` (5) sessions;
  the token median of Before the first edit follows that minimum too, so its two figures stand over
  one set of sessions or neither is taken. `medianRequests` stays on the wire for older phones and is
  not drawn: the look median says what it said. Requests count a session in the week it STARTED
  (Compactions: the week its log last moved) and the `?` says so.
- **Before the first edit** (was *Exploration cost*) — the median input-side tokens (fresh input + cache read + cache write) a
  FRESH session spent before its first `Edit`/`Write`/`MultiEdit`/`NotebookEdit` call, including
  the request that made the edit. Fresh means not a fork (a copied record names another session in
  `session_id`/`sessionId` — the CLI's `--fork-session` and `convfork.ts` both leave that), not a
  continuation (first prompt is the CLI's "continued from a previous conversation" summary) and
  not headless (`entrypoint` `sdk-*`; on the owner's desktop 156 of 300 recent logs were the naming
  and review helpers). The LOWER median, so the kind split shown is one real session's.
- **Rework spend** — the week's tokens filed by conversation class. `agentclass.ts`'s `RULES`
  wording is the rule, sent on the wire and quoted by the `?`; unsure is `unknown`, never feature.
  A review-repair workflow is recognised by its `Workflow` call's `scriptPath`, joined to its agents
  through the launch result's `runId` and the `subagents/workflows/<wf_…>/` directory (the same
  join `turnagents.ts` makes).
- **Compactions per committed session** — `compact_boundary` rows over sessions with a Bash
  `git commit` whose tool result was not an error, in the week the log last moved; the figure over
  every session stands beside it.
- **Escaped defects** — crash groups marked in the exposure watch's triage file
  (`exposure.ts` `exposureCrashMarks`, week of the mark's latest change) and backlog items whose
  category is `bug` (week added; a deleted item is gone).

Cost is bounded the way `tokenstats.ts` bounds it: per-log summaries persisted one file per
project-directory slug under `agentreadings/` (`jsonstore.ts`'s `JsonShards`: a flush writes only
the slugs a sweep changed — the single 9.3 MB file it replaced cost ~160 ms of `JSON.stringify` on
the loop every PTY shares, every 5 s while logs moved; the old file seeds the shards once and is kept
as `agentreadings.json.migrated`, a migration leftover a person may clear), weeks derived on every answer, and a sweep that walks only the repo's own
project-directory slugs and re-reads only logs whose size or mtime moved. Measured on the owner's
desktop: the first sweep of this repo read 16,321 logs in 33 s (async, yielding); the next one was a
325 ms stat sweep. Because the first sweep is that long, an answer waits `SWEEP_WAIT_MS` (8 s) and
otherwise says the desktop is still reading — the sweep carries on and the next ask is answered from
the store. A slug prefix can also match a sibling repo (`app` and `app-old`), so the record's own
`cwd` decides which repo a log belongs to.

These are readings, not health-index entries. Rework share and exploration cost are the candidates
for an index entry once enough weeks are on record to set a good line.

**Drawn as weekly bars, and two more readings (2026-11-11).** The week-chip rows were replaced by
one bar chart per reading (`AgentWeekBars.tsx` paints, `agentWeekPlot.ts` is the pure geometry:
stacks accumulated bottom-first in value space, a zero-based axis whose printed top is `yScale`'s
last tick, a ratio under 5 scaled before `yScale` because it floors its step at 1). The bars ARE the
week picker — a tap anywhere in a week's slot picks it for every chart — and each chart answers in a
text line under it. A week not taken is a dashed outline and a real zero a floor tick, so the two
never look alike; a chart with nothing in any week is a sentence instead of an empty axis. Two
readings joined from other screens: **spend** (the token ledger's per-repo day rows, the token-stats
screen's *By repo*, folded by shared `repoSpendByWeek`: list-price dollars, requests, dollars per
PRICED request, context per request) and **activity** (conversations, started, subagents, own vs
subagent tokens — the same total as rework, cut by whose log it was in). The always-on list
(`AlwaysOnRows.tsx`) is the region's first card; the set-up row keeps the threshold.

**What changed beside the readings: `agentmarkers.ts` (2026-11-12).** The agent-readings card in the
token-stats extension draws each reading over time with the changes that could explain a move
(`GET /api/repos/:id/agentmarkers`, DTO `AgentMarkersDoc`). The host contributes the git half:
commits touching the repo's instruction files (`CLAUDE.md`, `AGENTS.md`, `.claude/skills`,
`.claude/agents`, `.claude/settings*.json`) and `instr/*` tags, plus the global instruction files'
commits wherever their resolved path is versioned — `~/.claude/CLAUDE.md` is usually a symlink into
a repo, so the path is realpath-resolved first. A source that is not in a git repository, or whose
log fails, is one sentence in `absent`, never a guess: a missing source is unknown, not unchanged.
The route unions those with shared `derivedMarkers` (model, CLI version, memory and skills-listing
steps read off the points) and folds same-kind markers of one day. `switchMarkers` is the hook for
the skills-switch save log; it is not wired until that log exists. There is no all-repos route:
instruction history is read one repo at a time, and the all-repos view draws only the derived kinds
and says so.

## Small work modules (2026-11-27)

- `archivesearch.ts`: session search over archived conversations, the prompts alone. The archive is tens of thousands of files, so a full-text scan per keystroke batch is out of the question.
- `bookmarks.ts`: conversation bookmarks (R-conversations-007), per repo directory, keyed by conversation id. A finished session no longer has to stay open to be found again.
