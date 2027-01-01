# Host: ledgers

_Split out of `docs/notes/host.md` (index: [host.md](../host.md)); headings and text moved verbatim, relative links one directory deeper. Notes index: [docs/notes/README.md](../README.md)._

### `ctxlog.ts`

- `ctxlog.ts` — **how full the context window has been, asked of the CLI's own log, which is DATED.**
  Same argument as `limitlog.ts`, one level up. `context.ts` reads a percentage off the terminal,
  which is right for a badge and useless for a graph: one number, overwritten in place, with no
  record of what it was ten minutes ago and nothing at all to say about the moment it dropped from
  4% to 96%. A series accumulated from it host-side would start empty on every restart, hold only
  what one daemon lifetime saw, and — the indicator is not always on screen — be full of holes it
  could not describe. The conversation jsonl already carries every one of these facts, timestamped:
  each assistant turn's `message.usage`, where `input_tokens + cache_read_input_tokens +
  cache_creation_input_tokens` is what the request actually sent (output is excluded — it is not
  context until the turn after); a compaction's `{"subtype":"compact_boundary","compactMetadata":
  {"trigger","preTokens","postTokens"}}`, which is both WHEN the drop happened and how far it fell;
  and the `quotaLimits` row `limitlog.ts` already reads, so the walls land on the same axis for free.

  Three things it will not do, each one a way a chart can be plausible and wrong:

  - **A streaming turn is one point.** The CLI writes the same `message.id` several times with the
    same usage, so counting each puts three identical readings on one instant — and, on an
    incremental read, once per pass for ever. `remember()` is a bounded FIFO because the duplicates
    are adjacent and an unbounded `Set` on a conversation nobody closes is a leak.
  - **The rejection turn is not a reading.** A wall is itself written as an assistant turn, with
    `<synthetic>` for a model and a usage block of zeros. Plotted, it draws a cliff to zero at
    exactly the moment nothing happened.
  - **A sidechain is a different conversation's window.** A subagent's turns are skipped.

  The **cursor** (`updateContextLog`) is what makes this affordable: a 20 MB conversation costs 50 ms
  to walk, and the miniature is refreshed once per turn per session, so the second pass reads only
  what was appended. Its one subtlety is `consumed` — the offset past the last NEWLINE, never
  `st.size`: the CLI appends while we read, and resuming from `st.size` silently loses whichever
  record was half-written. A file that shrank or went backwards in time is a different conversation
  wearing the same name and is re-read from scratch.

  `downsample` bounds the series at `MAX_SAMPLES` **without flattening it**: each bucket contributes
  its highest and its lowest reading, in the order they occurred, because the shape here is a
  sawtooth and a stride sample steps over exactly the two points that carry each tooth — the peak
  before a compaction and the floor after it. `sparkOf` is the ~200-byte miniature that rides on
  every `SessionInfo`; its ticks are placed by finding the READING nearest each event and using that
  index, so a tick lands on the cliff it names rather than beside it.

  **When it is rebuilt is part of the feature.** `refreshSpark` has two callers: the once-a-turn
  context scan (`markIdle`), and `SessionManager`'s periodic sweep. The sweep's own gates —
  `sawData`, and "nothing younger than `IDLE_PING_MS`" — belong to `checkLimit`, which reads the
  SCREEN and must not read a half-drawn repaint. The miniature reads the LOG, so neither gate says
  anything about it, and behind them the two callers collapsed into one condition: *the session went
  quiet*. A session mid-turn, spinner repainting every frame, was never refreshed at all — so a NEW
  session's launcher row carried no curve for the whole of its first turn, which is exactly the
  session whose context is climbing fastest, and a restored session that had printed nothing to this
  process carried none either. The refresh therefore runs first in the sweep, ahead of both gates; it
  costs one `statSync` per live session per sweep and returns immediately when the log has not moved.
  `e2e-ctxgraph.mjs` drives the shape directly: a session poked often enough that it is never quiet
  must still publish a spark, and must do it while still mid-churn.

  **What the session SPENT is a second question, answered in the same pass.** The curve is the input
  side of one conversation, which is the right number for *what does the next turn re-read* and the
  wrong one for *what has this cost me* — and on this desktop those two are not close. Measured
  against one real session in this repo: the window read **271k** and the session had used **368M
  tokens**, of which **355M** was **19 subagents**. Nothing on any screen could say that, because
  the only per-session figure that existed was the sum of the readings.

  So `SeriesCursor.usageTok` is a RUNNING counter (never a fold over `samples` — those are capped at
  `RAW_CAP` and downsampled on the way out, so a derived total would shrink as a conversation got
  long, which is the one direction a spend figure must never move), deduped by `message.id` like the
  readings and including `output_tokens`, which the readings deliberately exclude. And `agentUsage()`
  reads the Task tool's own logs beside it.

  **The agents are in a different file, and that was measured, not assumed.** `updateContextLog`
  skips `isSidechain` rows — and on this CLI there are none: **0 of 7,761 logs in this repo carry
  one**, because an agent is written to `<conversation>/subagents/agent-<id>.jsonl` (27 conversations
  here have that directory; `agents.ts` reads the same one for what they are DOING). The guard stays
  for the older shape precisely so the two cannot both count the same agent. `agentUsage` is an
  incremental cursor per FILE, for the reason the series is: an agent's log grows for minutes while
  the parent log is asleep — which is also why `refreshSpark` reads it BEFORE the "has the log moved"
  early return, or the total would freeze for the whole of a fan-out, the one session it exists for.
  A missing directory is a MEASUREMENT (the CLI creates it with the first agent) and answers zero;
  any other failure answers null, and then `sparkOf` publishes **no total at all** rather than the
  main conversation's spend under a name that promises the agents are in it. A log that vanished
  keeps its tally — those tokens were spent, and a number that drops while you watch reads as a
  broken readout.

  Both are FLOORS — a tail-capped read undercounts, an agent log that was cleaned up is one nobody
  can add — so every screen words it *so far*, and the sentence is written once, in
  `shared/sessioncost.ts`'s `usageText`.

  **The running total rides along with the reading** (`ContextSample.used`). The phone draws a second
  chart from it — what the conversation had SPENT by each request, against what it was carrying — and
  the two are only worth stacking if the curve's end is the same figure this file prints as
  `usageTok`. So it is the same counter, sampled: `cur.usageTok` is written onto each sample as it is
  pushed. Folding it out of `samples` afterwards would have been a cumsum that ends a few percent
  LOW, because the total counts a request whose readings were unreadable and the readings skip it;
  two totals that nearly agree is the worst failure available here. It survives the downsampler for
  free (monotone, emitted in time order) and a tail-capped read simply starts the curve part-way up,
  which is correct and is said beside the chart. The SUBAGENT share stays out of it — those logs are
  read as totals with no clock, so the phone draws them as a reference line and never as part of a
  curve over time.

  **The window size is not in the log** — nothing here invents one. `autoCompactTok` is a
  measurement (the newest `trigger:"auto"` compaction's own `preTokens`) and is never relabelled as
  the window. The window is resolved once, in `SessionManager.contextWindow()`, against
  `shared/ctxwindow.ts`'s ordering: a TUI-printed gauge, then the per-model high-water mark from
  `host/ctxwindow.ts`, then the id alone, then `none`. The model itself is taken from the LOG rather
  than from `SessionInfo`, because that is the authority on what actually ran and it is the only
  source a CLOSED session has — and a closed session's graph must sit on the same axis as everyone
  else's.

  **And the split, in the same pass.** `usageTok` alone is the number `shared/tokens.ts` opens by
  calling this app's most misleading: 96% of it, measured over 9,444 logs here, is the conversation
  being re-read out of the prompt cache. So `SeriesCursor.split` (and `AgentUsage.split`) carries
  the four kinds plus a request count, accumulated behind the IDENTICAL guards — the streaming
  dedupe, the `<synthetic>` skip, the sidechain skip — so that `tokenTotal(split)` IS `usageTok`,
  asserted in the tests and again in `e2e-ctxgraph.mjs`. A second tally with its own guards would
  come out a few percent off and there would be no way to argue about which was right.

  Its record rules are `tokenstats.ts`'s, deliberately and exactly: the all-zero usage block is
  dropped before the turn counter, and the 1-hour cache-write tier is READ out of
  `cache_creation.ephemeral_1h_input_tokens` rather than assumed. Verified against a real corpus
  rather than by inspection — two conversations (4.7 MB, and one with 34 subagent logs totalling
  778M cache reads) re-counted with `tokenstats.ts`'s own algorithm agree to the token on every
  kind and on the request count. **`split.turns` is REQUESTS while `turns` is what the outline
  lists**, and that is the whole reason both exist: `cacheReading` divides context by turns on the
  per-session AND the all-sessions screen, and a denominator meaning tool calls on one and prompts
  on the other makes one conversation read two ways depending which you opened.

  **And the COST, in that same pass, priced PER RECORD.** The launcher row prints money rather than
  a token count (`web.md`), which makes this fold the thing standing behind a dollar figure on
  screen — so the granularity is not a detail. A rate is a property of the model that ran a request
  and of the day it ran on, and both change inside one conversation: a session that starts on sonnet
  and finishes on opus, a price that moves. Pricing `split` as a whole afterwards would have to pick
  one model, and the only one available is `cur.model` — the NEWEST — which charges the entire
  history at whatever ran last (haiku's rates are a fifth of opus's, so that is a 5× error on the
  turns it gets wrong). So `costOf(bag, thisRecord.model, localDay(t))` accumulates into
  `SeriesCursor.cost` off the same bag the split is built from, behind the same guards: one record,
  two accumulators, and no way for the money and the tokens to come from different sets of records.
  `AgentUsage.cost` does the same per agent log, on the AGENT's own model — a fan-out running haiku
  workers under an opus parent is the ordinary shape, and it is the case where the parent's rate is
  wrong about most of the bill.

  `localDay` is shared `hourKey` (the `hourKey`/`hourKeyMs`/`hourFloor` trio in `costwindow.ts`) truncated, for its reason: slicing the ISO string
  would file a 01:30 turn under the previous UTC day. It only ever decides which side of a price
  change a record falls on — but two screens disagreeing about the zone would put the same record on
  different sides of it.

  Two absences, both deliberate. A conversation where nothing could be priced publishes **no cost at
  all**, never a breakdown of zeros: `$0` beside a session that visibly ran reads as "this was
  free", and the row falls back to the token total, which is exactly what it showed before any of
  this existed. And `sparkOf` publishes the money only where the subagent directory was READ —
  the same rule `usageTok` follows, because a bill that leaves eight conversations out is worse than
  no bill. What could not be priced is COUNTED (`unpriced`, in tokens) and travels beside the
  figure, so the reading can name a model the table has no rate for instead of coming in silently
  low; a rate table goes stale the week after it is written, and that is the one way this number
  goes wrong without looking wrong.

  **And what each reading was MADE OF, and WHO made it.** The split above is the
  conversation's whole traffic; a stacked chart needs it per reading, so every sample carries two
  four-number tuples and a model index. `kinds` is that request (input, output, cache read, cache
  write — `TOKEN_KINDS`' order, read only through `sampleTotals`) and `cum` is the same four as a
  RUNNING counter. Both, because the spend chart is cumulative and the context chart is not, and
  **a client-side cumsum over the surviving samples would end below the total printed above it**:
  `samples` is capped at `RAW_CAP` and thinned by keeping each bucket's min and max, so a derived
  running figure loses every dropped request. A recorded counter survives thinning — the argument
  `used` already rests on, applied per kind. Tuples rather than objects because there are up to
  1,200 of them and the key names would be most of the document.

  The model rides as an INDEX into `ContextLog.models`, and two rules make that safe. The table is
  keyed by **ALIAS** (`normalizeModel`), never by the logged id: the log spells one model several
  ways (a dated snapshot, the `[1m]` marker) and banded raw they are two slots, two colours and two
  legend entries both reading `opus-5` — measured here on a real conversation whose parent and whose
  own subagent took separate slots while every sentence named one model. Pricing still uses the RAW
  id, which is where a dated snapshot belongs. And the table is sorted by VOLUME on the way out
  (`modelOrder`) with **every index rewritten with it** — the phone assigns a colour by position, so
  a table sorted without its indices re-pointed is a chart that is confidently, silently wrong about
  which model did what. The re-pointing writes NEW sample objects, because `downsample` hands back
  the cursor's own array under the cap.

  **`agentUsage` keeps a ROSTER as well as a total** (`AgentUsage.runs`). `agentTok` says the agents
  spent 355M and cannot say how many there were, WHEN, or on what — three questions already answered
  on disk, since each `subagents/agent-<id>.jsonl` is dated and carries `message.model` beside a
  `.meta.json` naming the task type (read through `agents.ts`'s own memoised `readMeta`, exported
  rather than copied). An agent whose log carries **no usable timestamp is counted in the total and
  left off the roster** — it was spend, it is not a moment, and a bar at the epoch is a claim about
  when. `withAgentRuns` is where the roster meets the table, because an agent's model need not be
  one the conversation ever ran: measured on a real 45 MB log here, the parent ran only
  `claude-opus-5` and its 34 agents ran `claude-fable-5` and `claude-sonnet-5`. Appended, by alias,
  never dropped.

  **What the compactions DID** is the last thing the same pass answers, and it is a different kind
  of figure from everything else in this file: a counterfactual about requests that really happened.
  The chart already draws a tick at every compaction, and a tick is the one thing about a compaction
  nobody needs telling. `CompactionLedger` is what it did — split by trigger, because *was typing
  `/compact` worth it* and *was the CLI right to compact when it did* are two questions that cannot
  be told apart once they are added together.

  Three quantities, and only the first is a plain measurement:

  - **Shed** — `Σ preTokens − postTokens`, both written down at the boundary. It CHAINS: after two
    compactions the uncompacted window is the real one plus both sheds, because each drop is
    measured against what the previous one left behind.
  - **Saved** — the shed summed over every REQUEST since, not per compaction. That distinction is
    the whole figure: one boundary shedding 173k with seven requests after it saved 1.2M, not 173k,
    and the per-compaction reading understates a long conversation by the number of turns in it.
    Priced as **cache reads**, on each request's own model and day — the cheapest those tokens could
    have been, and deliberately so: a conversation resumed after the cache expired re-writes its
    prefix at 12.5–20× the read rate, and pricing the shed at the write tier would let the figure
    flatter the feature it reports on.
  - **Rebuild** — the cache write on the FIRST request after each boundary, the window being built
    again from nothing. Measured, and an overstatement on purpose: part of that write is the turn's
    own growth, which an uncompacted conversation would have paid too. Erring low on the saving and
    high on the cost is one decision made twice — neither may make compacting look better than it is.

  **The summarisation request is not in the log.** Measured: between a `compact_boundary` and the
  next prompt there is no assistant record at all, and the summary itself arrives as a `user` row
  with `isCompactSummary` and no usage. So the one part of the cost nothing here can see is the
  model reading the whole window in order to summarise it — which makes `rebuildTok` a floor, and
  is why the two sides are never subtracted into a net anywhere the wording cannot follow.

  A boundary missing either end of the drop, or missing its trigger, goes to `unmeasured` and enters
  no row: "the CLI's own" is a claim, and `count + unmeasured` minus the manual ones would be
  asserting a trigger nobody recorded. Same posture as `unpricedTok`, applied to a count. Measured
  through this reader over this desktop's 32 logs that have ever compacted: 19 compactions, 16 of
  them typed by hand, **$748 saved against $7.19 in rebuilds**. Reading the same logs whole reports
  20 and $984 — three of them were past `MAX_READ`, so their earliest boundary and the requests
  before the cut were outside the tail that was read. **That gap was later closed (2026-09-26): every
  log is now read whole, forward in `MAX_READ` chunks.** Treating the tail as a "floor" was wrong: the
  screens printed it as the total, and on one fan-out session it showed 307M of 786M agent tokens
  and $175 of ~$440. On the longest of them the counterfactual window is 1.4M, so the
  honest reading there is not that compacting was thrifty but that those turns could not have run at
  all.

  `packages/host/test/ctxlog.test.mjs`, `e2e-ctxgraph.mjs`, and the web half in
  [web.md](../web/numbers.md#contextsheettsx--the-context-window-as-a-shape).

### `ctxwindow.ts`

- `ctxwindow.ts` — **the most context each model has ever been SEEN to hold**, on this host.

  The y axis of every context graph rests on one number, and the first design got it from the model
  id: 200k unless the id carried `[1m]`. That is wrong, and the way it is wrong is the worst kind —
  quiet, plausible, and five-fold. The CLI's conversation log records the BASE id even for a 1M
  conversation. Measured across one machine's logs: `claude-opus-5` reached **998,242** tokens of
  context and `claude-opus-4-8` **994,851**, neither carrying a suffix; two more models on the same
  machine also exceeded 200k (`claude-opus-4-7` at 335,928, `claude-fable-5` at 263,800). An
  id-keyed table drew those sessions at 500% — and, far worse, would have drawn a fresh one at five
  times its real fullness with nothing on screen saying so.

  What the log CAN prove is the other direction: a conversation that held 346k tokens was not
  running in a 200k window. `ctxlog.ts` already computes that peak on every turn, so the store is
  just the memory — `.waterplane/ctxwindow.json`, keyed by model, tmp+rename, debounced 3 s, flushed on
  SIGTERM beside `acks.flush()`. Persisting it is what makes it useful rather than merely correct in
  hindsight: a mark learned from Monday's long session is what tells Tuesday's fresh one, at 40k,
  that it is 4% full and not 20%.

  Two rules. **The mark only ever RISES** — "no conversation has exceeded 200k lately" is not
  evidence of a 200k window, and letting a quiet week walk the axis back down would silently
  rescale every historical graph. And **it is never used raw**: `windowContaining` snaps it up the
  `WINDOW_LADDER` (200k, 1M), so one long conversation cannot make the axis 346k — an axis topping
  out at whatever this series happened to reach is exactly the per-series axis the shared scale
  exists to replace. `packages/shared/test/ctxwindow.test.mjs`, `e2e-ctxgraph.mjs`.

### `tokenstats.ts`

- `tokenstats.ts` — **how many tokens every conversation on this desktop has ever used.**

  Nothing in the app answered "how much have I used, ever". `meter.ts` counts what this app spends
  on the oracle — one small subsystem. `usage.ts` scrapes the CLI's `/usage` screen for a percentage
  of the current window: no history, no total, and gone at the next reset. The CLI meanwhile writes
  the real answer down and has done since the first day: every assistant turn in every conversation
  jsonl carries `message.usage`, including sessions this app never drove. Same source as the
  transcript and the context graph, no new bookkeeping to desync.

  **Three rules make the number correct, and each of them is a 30–70% error if dropped.**

  - *Dedupe by `message.id`.* A streaming turn is written several times with one id and one usage
    block. Measured on the corpus this was built against: 69,931 real turns against 49,260 duplicate
    records. Counting them inflates every figure on the screen by 70%.
  - *Skip the `<synthetic>` turns.* A usage-limit rejection is written as an assistant turn with a
    zero usage block. It is not a turn that ran.
  - *Keep the four kinds apart, for ever.* 96% of the total is cache reads. A store that summed them
    could never un-sum them, and every screen downstream would be free to imply that 13.65 billion
    tokens is what somebody spent.

  **Subagents are counted**, unlike in `ctxlog.ts` — and the two are not inconsistent, they are
  answering different questions. There it is "how full is THIS conversation's window", and a
  subagent's turns belong to a different one. Here it is what was spent, and a subagent spends real
  tokens. They live one directory deeper (`<conversation>/subagents/agent-*.jsonl`), they were a
  QUARTER of the real total, and the first implementation walked only the top level and produced a
  headline a third too small — which looked entirely plausible.

  **The store is per-file summaries, not a patched aggregate.** A cold scan is seconds over ~10,000
  files and 2 GB, fine once and unacceptable per request; the obvious fix, a running aggregate plus
  deltas, needs a subtract path for any file that changes, and subtracting from the per-day and
  per-model buckets means keeping those buckets per file anyway. So the file IS the summaries and
  the aggregate is DERIVED on every read: no patching, no drift, and a deleted conversation simply
  stops being in the fold. Measured: 1.66 MB on disk, 6 ms to reparse, average file 1.01 days and
  1.00 models. A changed file is re-read WHOLE rather than appended to, because the duplicate rule
  needs that file's own id set and an appended read cannot have one.

  **The scan yields to the event loop every 64 reads, and that is not an optimisation.** Done in one
  synchronous go it holds the loop for the whole ~7 s: no PTY frames, no socket writes, no hook
  POSTs, for every session on the machine. On a host driving 44 sessions that is not a slow screen,
  it is a seven-second outage. After the change, the worst unrelated request measured during a cold
  scan was 71 ms. `main.ts` also warms it once in the background 20 s after boot, so the first tap
  on the screen is never the one that pays.

  Scope is stated rather than implied — every log CURRENTLY ON DISK, so a conversation deleted from
  the archive stops counting — because that is the only definition that can be checked against
  anything. `e2e-tokenstats.mjs`, and the web half in
  [web.md](../web/numbers.md#tokenstatssheettsx--every-token-this-desktop-has-used).

  **The bucket key is an HOUR, not a day** (store version 4). A day key cannot be refined back into
  hours, while an hour key IS a day key in its first ten characters — so the day rows are a FOLD of
  the hour rows and the two cannot disagree about which day an 01:30 turn belongs to. It costs
  roughly threefold on disk (a conversation averages 1.01 days but ~3 hours) and it buys the only
  chart on the screen that can show a burst at 14:00. Two things ride out of it: `hours`, cut to a
  recent window on the way OUT (`WATERPLANE_TOKENSTATS_HOUR_DAYS`, 14 days — the store keeps everything,
  so widening it is a restart rather than a rescan), and `hourOfDay`, 24 slots folded over the WHOLE
  corpus, which is the intraday reading that needs no raw hours on the wire at all. The cut is
  bounded because the document is fetched over HTTP and cached on a phone; `hoursFrom` states where
  it starts, so an empty left edge reads as retention rather than as a quiet fortnight.

  **The cross key is what makes three more charts free.** It already holds an hour AND a model per
  file, so day×model, repo×model and "when did a subagent START" are all projections of the loop
  that was running anyway — no rescan, no store version bump, no second walk:

  - **`TokenDay.byModel`** — the per-day stack by model, which is the one form a model migration is
    visible in. In a total it is nothing at all; as bands it is a crossing.
  - **`TokenGroup.byModel` on the REPO rows** — the answer to the question the bar lengths raise and
    cannot settle. Two repos with the same token count can be several-fold apart in cost, and the
    reason is never in the total: opus is 2.5× sonnet per token and 5× haiku, so a repo whose share
    of the MONEY exceeds its share of the tokens is a repo running a dearer model and nothing else.
    Absent on the MODEL rows, where it would be the row itself.
  - **`TokenDay.agents`** — subagents STARTED that day, by model. A count of EVENTS, not a slice of
    tokens (`subagents` already carries the spend): a day that ran one agent for an hour and a day
    that ran twenty for three minutes each carry the same subagent total and were nothing alike. A
    transcript's launch is its EARLIEST hour bucket and its model is the one that ran in it, so a
    long agent is one bar on the day it began rather than smeared over the days it worked. An empty
    array is a day on which none ran — a reading — and only the whole field being absent means an
    older host.

  **`windowSeries()` — the same ledger folded into PAST rate-limit windows** (`GET
  /api/tokenwindows`, web `usageCut.ts`'s grids).

  The document ships a bounded fortnight of hours on purpose, which is enough to cut the window
  running NOW and nothing older — a weekly window from July is four months back in a record the wire
  does not carry. The store keeps every hour it ever saw, so the fold happens here and what crosses
  is one small row per window that had anything in it: measured on this desktop, 103 KB and 26 ms
  warm for 117 five-hour windows and 8 weeks, against the megabytes shipping the buckets would have
  cost. It is a second READ rather than a field on the document because the grid moves independently
  of the scan: every five hours the anchor is a different instant and the same buckets fall in
  different cells.

  **The GRID is the caller's.** Neither the reset instant nor the length of a window is a fact about
  a ledger of hours — one is scraped off the CLI's own `/usage` screen and the other is a property of
  the plan — so the route takes `w=<id>:<anchor>:<length>`, repeated, and echoes each back by id.
  This module folds buckets into a grid somebody else defined and asserts nothing about what the grid
  means, which is also what keeps the two windows' semantics in ONE place, on the phone.

  **`windowCells()` is the whole of the correctness** and is exported for its own test, because the
  fold is a sum and every way a heat grid can be wrong is a bucket landing in the wrong box. It
  calls — deliberately, rather than re-deciding — the rule the live cut states on screen:
  `windowStartHour` (shared), the hour NEAREST the instant, at both edges, so an hour counts in
  `[windowStartHour(opened), windowStartHour(closes))` and the cells tile. It used to floor the
  opening hour, which put that hour in two cells and 59 minutes of last week into a week resetting
  Thu 18:59 (≈ 4 points of over-count, measured). Still a LIST, so empty needs no sentinel. An
  exclusive rule of the grid's own would have made cell 0 and the line under the limit bar two
  different numbers about the same five hours.

  A window with no row RAN NOTHING — a reading, drawn as a real empty box — and `oldestHour` is what
  tells that apart from a window the record does not reach back to. Cost is crossed by model like
  everything else here, for the same reason: a rate belongs to a model and a day, so a cell priced as
  a whole would be charged at whichever model came last.

### `usagelog.ts`

- `usagelog.ts` — **the `/usage` readings this daemon took, kept.**

  `usage.ts` publishes a point in time with no memory. That answers "can I run something now", which
  is what the launcher chip asks, and it cannot answer the question a person asks immediately after:
  am I burning this week faster than usual. The CLI prints a percentage and no history and there is
  no file on disk holding one, so the only place a history can come from is the readings this daemon
  already takes.

  **Nothing is scraped for this file.** It records what was fetched for some other reason — the
  auto-fire gate's poll, a phone opening the token screen, a manual refresh. A timer that spawned a
  `claude` PTY purely to draw a line would make the chart the most expensive thing on the host, and
  it would be a chart of its own polling. The consequence is that the series is IRREGULAR by
  construction, which the DTO says out loud and the chart honours: a gap is drawn as a gap, never
  resampled, never carried forward.

  **The reset instants ride along with every reading**, and that is what makes the 5-hour line
  legible. It climbs, then a window rolls over and it drops to near zero; joined as one polyline
  that reads as usage being refunded, which is not a thing that happens. A change in the reset
  instant the screen NAMED is the evidence that the drop was a rollover, so the line is cut there and
  the break is drawn — and a drop with the instant unchanged is a real fall, left visible rather than
  smoothed.

  **Kept only when it says something new**: a failed probe is dropped rather than recorded as two
  nulls (that is a fact about this daemon, not about the account), an identical reading is skipped
  for `WATERPLANE_USAGELOG_REPEAT_MS` — but not for ever, because "flat for four hours" and "nobody looked
  for four hours" are opposite facts and a change-only series draws them the same. JSONL, appended,
  compacted in place against `WATERPLANE_USAGELOG_CAP` and `WATERPLANE_USAGELOG_RETAIN_MS`; a corrupt line is
  skipped and a corrupt file starts again. `packages/host/test/usagelog.test.mjs`; the web half is
  `UsageSpark` in [web.md](../web/numbers.md#tokenstatssheettsx--every-token-this-desktop-has-used).

### `usagesources.ts` and `usagesourcelog.ts`

- `usagesources.ts` — **usage readings PER SOURCE: claude's, then every contributed probe.**

  Asked 2026-10-15: one chip segment per account that has a reading (Claude, Copilot, any plugin),
  a source with nothing to say drawing nothing. claude's `/usage` scrape could not simply become
  "one of the sources": its `UsageInfo` is read by three host decisions (the budget gate, the intent
  ladder's window conditions, the burn and session-budget calibrators) and by the public plugin API's
  `claudeUsage()`, and `usage.ts` is pinned against growing. So the registry wraps
  `UsageChecker.get()` through the shared `claudeReading()` and puts the LIST beside it —
  `usage.status` keeps `usage` and gains `readings` (additive; `PROTOCOL_VERSION` stays 2; an older
  host's frame without it is adapted on the phone). `createUsageSources()` gives `main.ts` ONE publisher, called by
  claude's callback and by the registry's `onUpdate`, so two publishers in one tick both carry the
  whole list and the phone's last write wins.

  A probe (`api.usageProbe`, plugin API 1.7) answers a `UsageReading` or null. **Null is ABSENT**
  (the source leaves the list — never `pct: null` with nothing beside it); **a throw or a timeout
  keeps the last reading** until its windows reset, one log line per source until it recovers —
  `UsageChecker`'s last-good-reading rule — **except a window that names NO reset**, which is
  dropped once it is 24 h past its last successful probe (`readingAfterAge`, `KEPT_UNNAMED_MAX_MS`;
  the drop is published). Copilot's quota may omit its reset date, and a probe failing for days (gh
  signed out) drew a three-day-old `5% mo` as today's; absent beats that. Claude's reading is not
  aged — its readers have `BUDGET_STALE_MS`. Every answer is VETTED: the identity is the definition's
  (a probe cannot speak for another source), a percentage outside 0..100 or a count with no limit
  is dropped, a future `checkedAt` is not believed. One probe in flight per source; the phone's
  `usage.refresh` asks behind claude's TTL, a null or failed answer is not re-asked within a minute.
  Polling is OFF by default and follows the predicate claude's `/usage` poll uses ("something gates
  on usage") — never a bare timer, because a probe spawns something (`gh` for Copilot). Boot re-offers
  each source's last kept row as `remembered` once its probe registers, only for windows whose named
  reset is still ahead, keeping the row's own instant. `packages/host/test/usagesources.test.mjs`;
  the plugin seam in `pluginseam.test.mjs`.

- `usagesourcelog.ts` — **those readings kept, one `usagelog-<source>.jsonl` per source** (the id
  escaped one-to-one, `_`→`__` and `:`→`_c`, so `a:b` and `a_b` never share a file).
  `usagelog.ts`'s rules and knobs exactly — the knobs are `USAGELOG_KNOBS`, read once there (dropped when nothing parsed, a repeat every REPEAT_MS,
  CAP and RETAIN, corrupt lines skipped), in a file of its own so claude's `usagelog.jsonl` and its
  route stay byte-for-byte as they were — **no migration**. A row on disk keeps the window's unit and
  count beside the wire sample's three fields, so the boot re-offer can draw the chip's text; the
  route `GET /api/usagelog/:source` answers the wire `UsageSourceHistoryDoc` and a 404 in words for
  claude or a source never kept. Flushed on SIGTERM after `usagelog.ts`.
  `packages/host/test/usagesourcelog.test.mjs`.

  **Copilot** is the first probe, an in-repo extension (`packages/extensions/copilot-usage/`,
  host-only): `gh api /copilot_internal/user` — measured on this desktop to answer the plan, the
  monthly reset and per-kind quota snapshots with gh's keyring token, no new credential. It is an
  INTERNAL endpoint, so the parser names each field it reads and anything else is null. It registers
  only with `copilot` on PATH, so a desktop that never runs Copilot never spawns `gh`. **A plugin
  backend billed by its own provider keys contributes nothing yet**: there is no account quota to
  read, and a dollar sum with no cap has no hot state.

### `costwindow.ts`

- `costwindow.ts` — **the token ledger folded over any span: `GET /api/costwindow?from&to`.**

  Why it exists: on 2026-10-09 the weekly figure stood at 32% thirteen hours after its reset, and
  the cost view could not say where it went. Read off the logs at list price that week was about
  $470 API-equivalent in 13 h; one architect-review fan-out over ~36 repos was ≈48% of it, two
  garmin-monorepo sessions ≈41% (92% of those subagents, mostly Opus), subagents 73% overall.
  `TokenStatsDoc` could show none of it: its repo rows and its costliest list are all-time, its
  hour rows carry no conversation, and under a live window the repo list could only say it was
  not answerable. The store (`tokenstats.ts`) already keeps every hour of every file crossed by
  model, so any span is a fold over that map and not a second scan.

  **The fold prices exactly as `aggregate()` does** (per model and day), and the e2e pins a span
  covering the whole fixture to the all-time fold to the cent. **The hour rule is repeated, not
  re-decided**: an hour is the finest bucket on record, so the phone sends a window's `from` already
  on its `windowStartHour` (`windowCells`' rule) and the fold's `hourFloor(from)` is the identity;
  for a raw instant (the burn push) the document says how much wider than asked it came out
  (`fromHour`). Tokens no list price covers go to `unpriced`, never charged zero. A subagent log
  folds into the conversation `fileKey.split("/")[0]` names, the parent's worktree names the repo
  (`repoOfWorktree`, which moved here from `tokenstats.ts` and is re-exported, so the two modules
  import one way only), and a log with no cwd is "unknown repo". `TokenConvo` rows gained
  `agentByModel` for the "Opus subagents: N%" sentence. A span that is malformed or wider than 35
  days answers an EMPTY document, not a 400 (`/api/tokenwindows`' rule).

  **`costMeta` joins names; the ledger stays the source.** Titles come from the roster (live
  `sessions.list()`, else the closed stack's `tabTitle`/`title`, live wins, newest closed wins);
  launches come from how the session was opened (`originOf`), and a fan-out target's `itemId` is
  `${runId}#${n}`, so the run is `itemId.split("#")[0]` and its label is the run's intent row
  (a scheduled sweep's id `${id}@${startedAt}` is looked up by the part before the `@`). Closed
  sessions are in because the logs are every conversation on disk and a session that ended an hour
  ago is the likeliest answer to "where did it go". A lookup that throws leaves the field absent: a
  missing name is a row labelled `repo · id8`, a failed read would be a card with nothing on it.
  **Known edge**: the closed stack holds 120 rows, so a conversation older than that has no title or
  launch. It groups as `unrecorded` — worded "no launch record", never "by hand": the daemon's own
  `claude -p` spenders land there too, and calling those a person's sessions was a wrong reading,
  not a missing one. `archive.ts`'s first-prompt index is the follow-up if that matters. Peak
  context per conversation was planned for the row and dropped (the wire field stays optional and
  unset). **A launch row's kind is the RUN's** (`runKind`): a key that is a fan-out runId is a
  fan-out even when its dearest target was resumed at reset, and an item's resume never renames
  the item.

  **The cap** (`COST_CONVOS_CAP`, 60): a real week was 591 conversations and 782 KB, nearly all
  of it per-conversation hour and model splits. The dearest 60 ship whole; the rest fold by repo ×
  launch into `rest` (`CostConvoRest`: a count and the sums, no ids), with `convosTotal` for the N
  of "n of N" and `CostHour.restConvos` per hour. Hours, totals and every `byRepo` count them
  already; `foldLaunches(convos, rest)` and `rankRepos(convos, rest)` add them back so a fan-out of
  forty cheap targets is still the dear run it was. **No hour names a folded id** — the phone's
  `convoIds` are built from carried rows, and `weekCut.restText` says what each list is hiding.
  A folded run keeps only the run's own launch fields (one target's `itemId` or model is not the
  run's). All three fields are optional, so an older phone parses the document and simply lists
  the 60. `filterText` reads the bucket's own `t`: the key is host-local, and re-parsing it on a
  phone in another zone printed a second clock beside the strip's.

### `burnwatch.ts`

- `burnwatch.ts` — **a push when the weekly figure climbs fast, not a hold.** The same ask
  wanted something that says so while the week burns, not after. `shared/burn.ts` owns the rule:
  the readings are cut into reset-bounded stretches by the SAME segment rule the usage chart uses
  (`usageSegments`, lifted out of the chart kit so a push and a drawn line cannot disagree about a
  rollover), the climb over the last three hours is a rate, and `burnVerdict` applies the
  threshold, the cooldown and "never twice for one stretch". This module is plumbing: read the
  kept readings, ask the verdict, look up the dearest launch in the stretch from the cost fold,
  notify, remember.

  **It pushes and never holds.** Nothing applies itself, so a fast burn is a sentence a person acts on: the words end "Nothing was paused." and the kind is default-on because it fires at most
  once per cooldown. `WATERPLANE_BURN_PTS_PER_HOUR` (default 4, 0 = off) and
  `WATERPLANE_BURN_COOLDOWN_MS` (default 3 h). **No timer of its own**: `UsageChecker`'s callback
  drives `observe`, and rides the same irregular readings the chart does. That callback only fires
  while something polls, and at first nothing polled for the burn push — it spoke only while a
  plugin, an armed budget or a %-budget session happened to keep `/usage` warm, and `burnStretch`
  needs two readings 45 min apart inside 3 h. So `syncUsagePolling` also polls while `armed()`
  (threshold > 0) and the `burn` kind is not muted (`notify.prefs.set` re-syncs it). The poll is
  the existing one: a short-lived `claude` PTY reading the `/usage` screen every `USAGE_POLL_MS`
  (8 min), no model call — the same cost the budget already pays by default. The state
  (`burnwatch.json`: last push, last stretch's start) is written BEFORE the push, so a crash loses a push rather than repeating one. A cost fold that cannot be
  read costs the push only its "dearest in it" line. The points clause calibrates over an 8-day
  cost window, not the stretch (a calibration needs 6 h+ stretches with cost in them) and is
  simply absent when `ptsCalibration` refuses.

  **Per source (c2).** `createSourceBurnWatch` asks the same rule of every non-claude source's
  LONG windows (`UsageWindow.unit` `wk`/`mo`; a short window refilling fast is the normal case),
  via `shared/burn.ts`'s `sourceBurnSamples` (one window as the weekly series). Its latch is
  `burnwatch-sources.json` keyed `<source>:<window>`, so claude's file needed no migration; it is
  driven by the usage registry's one publisher (`createUsageSources`' `onReading`), never a timer.
  The push names the source and says it is that account, not claude's; there is no "dearest in it"
  — the cost window is claude's conversations.

### `besidespend.ts` — another backend's spend beside a period or week figure

- **Why beside, never in** ([c2.md](../../analysis/backend-parity-v3/c2.md)): a `usd` period is
  claude's account cap, and Copilot's AI credits or Codex's tokens are other accounts in other
  units — folded in, Copilot's spend would trip claude's cap. So only the `/api/costwindow`
  ROUTE attaches `CostWindowDoc.beside`; `tokenStats.costWindow`, which `periodspend.ts` and the
  burn push call, stays claude's fold, and no verdict reads a plugin figure.
- **Why hours, never days.** A plugin ledger's `days` are the host's local calendar day; a period
  is `[start, reset)` in its OWN zone and a week window starts at the minute it reset. A day summed
  into either moves up to 23 hours of spend into the wrong span. So shared `ledgerOverSpan` cuts
  the ledger's (2.3) `hourly` rows — the start of the host's local hour, claude's own bucket — and
  answers ABSENT, in words, for a day-only ledger, an edge off the hour, a span reaching past the
  45 days of hours kept, later spend inside `to`'s hour, or a stalled scan. No days fallback even
  where both edges are local midnights: one rule.
- **What is skipped and bounded.** claude, claude-local and claude-endpoint keep claude's log —
  their tokens are already in the figure above, so counting them again would double it. Every
  other ledger is read in parallel with a 3 s bound; a throw or a timeout is an `absent` row, never
  a missing line that would read as "ran nothing". A backend that ran nothing in the span has no row.

### `budget.ts`

- `budget.ts` — **the ceiling before the wall.** Stores the usage budget (`.waterplane/budget.json`,
  tmp+rename, clamped on read) and is the ONE place that asks `shared/budget.ts`'s rule. Two
  consumers, both of which start work with nobody present: `backlog.ts`'s auto-fire (gated
  account-wide ABOVE every per-item and per-session condition, and its `waiting()` says so in the
  same words) and the phone's send queue (`selectSendable`'s `budgetBlocked` — an explicit *send
  now*, an ANSWER to a live box, and UPLOADS are never held, because the budget stops unattended
  work and not a person, an unblocking keystroke, or bytes that cost no tokens). Held entries are
  parked like `serial`: clock stamped forward, so waiting out a session window cannot expire the
  queue. Host-side rather than synced settings because the backlog fires with no client attached at
  all. `usage.ts` polling is now driven by this too — a gate reading a cache nobody refreshes goes
  stale in 25 min and fails open for ever, i.e. a safety switch that quietly does nothing.
  `e2e-budget.mjs` (`scripts/claude-stub-tui.mjs`'s `STUB_USAGE=<sess>,<week>` renders a
  parseable `/usage` screen — the only way to drive the real scrape end to end).
  `ceilings()` is `shared/budget.ts`'s `budgetCeilings`: every tripped ceiling, session first, the
  per-window truth `verdict()` is the first line of — the ladder needs it to lift a before-reset row
  from its own window's cap and still hold it on the other's. `main.ts`'s `budgetDetail` is now
  `budgetHoldText` of the first one: its private *resumes* clause printed
  `toLocaleTimeString()` alone, and for a weekly reset days out a bare time reads as *today*;
  `budgetResumesText` names the weekday when the reset is not on the host's current local day.

### `sessionbudget.ts` — a session's own budget

Asked 2026-10-01: a cap on ONE session, subagents included, settable on a live session, at launch
and on scheduled work, in tokens, dollars, or percent of the 5-hour or weekly window. The account's
`budget.ts` above is untouched — that one pauses AUTOMATIC work everywhere near the wall; this is a
number a person put on one conversation.
The pure rule is `shared/sessionbudget.ts`; the host half is three pieces.

- **The judge, `sessions/budgetwatch.ts`** (`BudgetSlice`). Spend is the session's own TOTAL, the
  figure the reply footer already prints: `ContextSpark.usageTok`/`costUsd`, which carry the
  subagents (`ctxlog.ts`'s `agentUsage`). Compared as a total, never a delta, so a restart cannot
  reset a session's account. The verdict is re-derived at the end of every `refreshSpark` — the one
  per-session cadence, and the right one because the verdict moves with the CLOCK too (a usage
  reading going stale turns a percent verdict `unknown`) — when a person sets a cap, and when a new
  calibration lands. The cap and its verdict live on `info.budget`, the one copy; it reaches the
  phone on the ordinary `session.updated` and the `live/` record keeps it across a restart.
  `persistLive` takes the budget off the LIVE session rather than from the record it was handed,
  because `convid.ts` rewrites that record field by field on every id adoption and would otherwise
  delete a cap it has never heard of.
- **Only the crossing is an event.** `budgetTripped` fires on the edge into `over` and the latch
  (`Session.budgetTripped`, persisted beside the cap) holds it; re-judging a session still over says
  nothing. The latch clears on `ok` or on a NEW cap, and deliberately not on `unknown`: a reading
  that goes stale for twenty minutes and comes back is not a second overspend, and a second
  crossing would be a second notification and a second Esc for one event. A restart keeps the latch
  for the same reason. **Unknown never trips** — an unpriced model, no reading, a stale one, a window
  too young to calibrate: each is `unknown` with its `why`, and `sessionBudgetHeld` is false for
  all of them. A wrong "over" stops work a person asked for; a missing one only delays the cap.
- **What a crossing does** (`server/sessionEvents.ts`). Sends are held by the shared predicate on
  both ends — the phone's queue (`budgetHeldLanes`) and the intent ladder (`budgetHeldSessions`,
  supplied by `intentDeps.ts` off `sessions.list()`, read by `ladder.ts`/`requeue.ts`: a row aimed
  at that session waits `sessionBudget`; a repo or fresh target is untouched; `runNow` is a tap and
  fires anyway). A notification says so (`Session budget hit`, `sessionBudgetText`, tag
  `session-budget:<id>`), and — per-budget `interrupt`, default on, and
  `WATERPLANE_SESSION_BUDGET_INTERRUPT` not `0` — ONE Esc is written into the running turn.
  **The Esc is OWED, not attempted once** (`Session.budgetEscOwed`, persisted in `live/`): set at
  the crossing when the budget interrupts, re-asked on every judge while still over
  (`budgetEscDue` — `refreshSpark` runs on the sweep, so a few seconds apart), and settled by the
  Esc going out, a person's own send (`deliverInput` — they chose to let it work), `interrupt`
  switched off, a new cap or `ok`. The one-shot version asked at the crossing INSTANT and, with
  no turn there, never again: on 2026-10-12 a session crossed $150 right after a limit resume, no
  Esc, and worked on to $178+. A late Esc is said once (`Session budget · … interrupted`).
  **The Esc is gated, never assumed** (`budgetEscBlocker`): the running turn is proven on the
  LIVE grid (below), NOT by the hooks — it used to need `turnFromHook`, and the turns that
  overspend most never have one (driven by background agents' task notifications, which fire no
  `UserPromptSubmit`; or already running when the daemon restarted); never at a choice box or an unparsed dialog (`prompt`/`awaitingInput` — Esc
  there DECLINES, a decision nobody made); never while a delivery into that session is still
  unconfirmed (`opendeliveries.ts` — an Esc at a composer holding those words is the deletion
  `deliver.ts`'s miss sweep is forbidden). **And then the screen, in the write's own tick**
  (`budgetEscScreenBlocker` over `sessions.liveGrid`, the recorder's VT): `prompt`/`awaitingInput`
  are the detector's LAST reading, and a permission box painted inside its debounce window is on
  screen and not yet in them — so the live grid must show `workingLine` NOW and no box by any of
  `detectPrompt`/`dialogEvidence`/`dialogStillUp`; an unreadable grid refuses. Each refusal is the
  sentence the notification carries instead. The latch clears on `ok` or a new cap (`unit`/`max`),
  never on flipping `interrupt` alone — that would tell the same crossing twice, or Esc late. It is a raw `sessions.write`, not
  a delivery — there is nothing to echo or confirm — so `deliver.ts` is not forked. That an Esc
  mid-turn interrupts is this repo's own measurement (`deliver.ts`, the miss sweep and `ranAnyway`
  ordering); the stub TUI cannot show it — its Esc is a no-op and its turns end on their own
  schedule — so no e2e pins the interruption itself, only the gate (`sessionbudget.test.mjs`).
- **The calibrator, `sessionbudget.ts`**, for the percent units. A percent budget is the session's
  own DOLLARS converted at the window's dollars-per-point: for each `/usage` reading — asked of the
  usage cache once a minute from `server/sessionEvents.ts`, not from main.ts's usage callback as
  planned, because main.ts is at its line ratchet and a minute of lag on a calibration is nothing —
  ONE `windowSeries` over the token ledger with two grids, each from the window's opening
  (`resetAt − 5 h | 7 d`) to the reading's `checkedAt`; its newest cell's cost ÷ the pct the screen
  showed at that instant is the figure — `weekUsdPerPct`'s rule (R-usage-018) for both windows, with
  `SESSION_BUDGET_CAL_MIN_USD` as a floor so a window that has barely run calibrates nothing. The
  ledger buckets by HOUR, so the 5-hour figure is up to an hour wide and every percent is worded
  "≈". Cached on `checkedAt`; a failed fold keeps the last figure, which then goes stale on its own.
  It **never spawns a scrape**: `syncUsagePolling` gains a third reason to poll — a running session
  with a percent budget (`sessions.wantsBudgetUsage()`, re-asked on `session.budget.set` and on a
  budgeted create) — because a calibration nobody refreshes is a cap that silently reads `unknown`.
  The figure reaches the phone as `SessionInfo.budget.cal`, on every budgeted session.
- **Where a budget comes from.** `session.budget.set` (not durable, never queued: a cap delivered
  late would hold or release a session on a figure the person has since changed; idempotent; garbage
  refused in words; `null` clears). At birth: `session.create`, `backlog.add`, `fanout.run` (each
  target), the agent routes, and scheduled `backlog`/`fanout` actions — an explicit `budget` field
  threaded exactly like `closeWhenDone`, NOT a `LaunchOpts` field, because `openItemSession` passes
  no launch. `upsert()` carries it when a draft is silent (a re-time from an older bundle must not
  delete it), `workItemInherits` hands it to a recurring rule's child, `postClientDraft` passes it
  through. A fork does not inherit one, and a reopened closed row starts without one.

- **A plugin session's spend (P2, C1).** A backend that keeps no claude log is judged from its own
  `tokens.session` (`readSourceSpend`, on every judge, published as `SessionInfo.sourceSpend`; `{at}`
  when it states nothing). `sourceSpendSpark`: a source's `tok` EXCLUDES its agents, so the total is
  `tok + agentTok` (no `agentTok` ⇒ a floor, no split claimed); a reading `sourceSpendProblems`
  refuses is dropped whole. `budgetSparkOf(info)` is the one reader on both ends (`sourceSpend`, else
  `contextSpark`). A percent cap there is `notClaude` (the backend spends from no claude window) and a
  figure the source does not state is `unstated`; both are unknown, so neither trips. A `native` unit
  (Copilot's AI credits) is never converted and is not a budget unit: it would need
  `SessionBudgetUnit` `"native"` with the label on the cap and a per-backend wire cap
  (`caps.spendUnit`, a 2.3 descriptor field) so the picker can offer it before any reading exists.

  **Why a plugin's spend is not in the period/week views (C2).** `periodspend.ts` ("Where the month
  went") is CLAUDE's account cap: folding Copilot's spend in would trip it on another account, and a
  plugin ledger is keyed by the host's local DAY while a period is `[start, reset)` folded on whole
  hours. `costwindow.ts` ("Where the week went") is hour × claude conversation, priced per claude
  record; a ledger has days × model. `burnwatch.json` latches per window, not per `UsageSourceId`.
  The honest bridge is a "beside" line, since built as `besidespend.ts` (6c3e778e4, 2026-10-28) on
  shared `ledgerOverSpan`, which cuts hourly rows instead of days (a first plan was a days-based
  `ledgerOverDays`, never built); a plugin's spend also sits beside claude's in the token-stats
  sheet's **All backends** view.

### `notifyprefs.ts` and the small stores

- `webpush.ts` · `notifyprefs.ts` (**which notification KINDS may fire at all** — `.waterplane/notify.json`,
  checked inside `notify()` before the feed entry AND before the push, since muting only the display
  still buzzes the phone. Host-side rather than a synced `waterplane.*` key because `settings.ts` stores
  opaque strings the daemon never parses. Sparse, so a kind added later arrives with its own default;
  `idle` — the per-turn "Turn finished" ping — is the one kind OFF by default, because it fires once
  per turn per session and buried the two kinds that need a human. A payload carrying `pull` bypasses
  the gate: that push is auto-download's transport, not an alert. `e2e-notifyprefs.mjs`) ·
  `decisionlog.ts` (decision log) · `sentlog.ts` (audit of everything typed into a session:
  one entry per semantic command, verdict kept — and CORRECTED when the sweep later proves what
  became of an ambiguous one (`recordSettled`, via the row's `sentId`), beside `result` and never
  instead of it. This file is what "what happened to my deliveries" is read out of, so a log that
  only ever hears the echo window's opinion does not lose a detail, it manufactures a failure rate) · `settings.ts` (user-following settings, opaque
  values, last-write-wins on client `ts`, allow-list) · `scaffold.ts` (new repo = initialized
  project) · `repos.ts`/`discover.ts` · `git.ts` · `transcript.ts` (reader-view source, parses the
  CLI's own conversation jsonl, 204-on-unchanged; the default document is **lite** — tool
  inputs/results are ~all the bytes, so they stay here behind `omitted` and one turn's set comes
  back from `/api/transcript/tools`; `?detail=full` is the whole thing) · `slash.ts`.

### `localusage.ts` — what the LOCAL runner did, kept

`localrt.ts` says what the runner is holding NOW and keeps no history; this keeps what it DID —
compute time, tokens and memory per model per day — for `GET /api/localusage` and the token-stats
*Local runner* tab. Measured first (2026-10-02, Ollama 0.35.0 at its default INFO log, `OLLAMA_NUM_PARALLEL:1`,
`qwen3-coder:30b-64k`): the log's timing block matched the native `/api/chat` fields exactly for the
same request, and its format was identical across all five rotated logs.

- **Sources are passive.** None of the APIs the backends use (`/v1/messages`, `/v1/responses`,
  `/v1/chat/completions`) carries the runner's durations, and reading their responses would sit in
  their path. Ollama copies `llama-server`'s `print_timing` block into `server.log` at the default
  level — prompt tokens processed + time, tokens generated + time, exactly the native `/api/chat`
  fields — and closes each request with a `[GIN]` line (path, wall time). Tailed incrementally
  (`parseRunnerLog`), up to a COMMIT POINT only (a timestamped line with no block open or waiting),
  so a chunk ending mid-request is re-read, and the cursor (first-line hash + byte offset) is saved
  with the data: a restart neither loses nor re-counts. A rotation (`server.log` → `server-1.log` on
  every ollama start) is followed by finishing the old file first. **No measuring proxy** in front of
  `:11434`: it would sit in every session's request path, and measuring must never break or slow a
  session. Revisit only if a future Ollama stops copying `print_timing` into its INFO log, and then as
  an opt-in nothing depends on.
- **Runner time and time to answer are never one number.** Busy = prompt processing + generation;
  loading is its own line (`llama-server started in`); time to answer is the `[GIN]` wall time, which
  includes waiting in the runner's queue (3.4 s of 3.65 s in the spike). A request with a `[GIN]` line
  and no block is counted as time-to-answer only; two blocks waiting for one access line keep their
  timings and drop the wall time (it belongs to one of them, unknown which).
- **The log never names the model, so ps does.** Nothing in it joins reliably: the registry name
  appears only on a `template selection` line whose place relative to a load varies, `keep_alive`
  expiries are not logged at INFO, an `evicting` line does not say which model, and two resident
  models' blocks interleave. `pickModel`: the models `/api/ps` showed from the last
  sample before the request's second to the first after it; one ⇒ it, several ⇒ the one whose context
  equals the block's `n_ctx_slot`, if exactly one; a load the samples do not explain, a sampling gap, or
  no sample after ⇒ **`model: null`**, its own row with one sentence (`UNATTRIBUTED_WHY`) — never the
  most-recently-loaded guess. Hence also **no back-fill**: the ledger starts when this host first
  watched (cursor at the log's END), because history has no ps samples to attribute it with.
- **Memory** is the ps samples (resident bytes, GPU share, context) folded as samples/sum/peak plus
  resident time (consecutive samples only, each interval capped at 3×), and `sysstat.ts`'s
  `sampleMemory` while a model is resident (used/available/swap — on Apple silicon a Metal model is
  WIRED memory, not the ollama process's RSS).
- **Cost.** One loopback GET + one bounded async read of the log's new bytes per tick
  (`WATERPLANE_LOCAL_USAGE_MS`, 20 s; ×4 while ollama does not answer), the machine reader only while
  something is resident. `localusage.json` in the host store, 120 days, tmp+rename at most every 30 s
  (`hoststore.ts` lists it as a bounded ledger). `WATERPLANE_LOCAL_USAGE=0`/`WATERPLANE_LOCAL_RUNTIME=0` ⇒
  never started and the route says so; `WATERPLANE_OLLAMA_LOG` names the log (Linux has none by
  default — the document says so and memory is still sampled). Started from `main.ts` outside
  `--doctor`. `packages/host/test/localusage.test.mjs` (real 0.35.0 lines in
  `test/fixtures/ollama-server-log.txt`).

### `localcallers.ts` — which sessions and programs used it

The desktop sheet said "no active session" over an 18.5 GB model that a launchd service of another repo had
just loaded (2026-12-27, R-local-models-007). The count was `SessionInfo.model`, so it knew only sessions whose
own assistant is local: not a claude session that runs a script against Ollama, and not a program of no session.

- **Who is connected, off the sockets.** `lsof` on the runner's port names the client processes; `netstat` prints
  nothing without rights here and the runner's log has no client but `127.0.0.1`. A process is a session's by the
  walk up its parents to one of our panes, else by the `WATERPLANE_SESSION_ID` it inherited: that one survives
  `nohup` and a reparented server. An id this host does not know (a test host's own sessions) is nobody's.
- **Connected is not "used".** The host's own polls keep a connection open, and so does any idle client. A reading
  counts only when it lies wholly inside a request the log closed. The access line gives its end to the second,
  so the certain part is `[end + 1 s - wall, end]`. And only while there are no more callers than such requests:
  with two connected and one request, neither is listed. What that costs is a short request (under about 4 s) that
  is asked once; a model's first request includes its load and is long.
- **The host's own calls** are told apart by `ownRunnerCall`, wrapped around each call that runs a model. Without
  it a summary written while an idle client is connected would be booked on that client.
- **A process's environment is read for one id.** `ps eww` prints all of it; the id is matched in memory and the
  rest is dropped. The command line becomes a program name plus a script or module name, never another argument.
- **Cost.** ~0.1 s of `lsof` every 3 s while a model is loaded (2-3 % of one core); with none, a `stat` of the log,
  and `lsof` only when it grew. `localcallers.json`: 200 callers, 60 days. Off with the ledger; on Windows and
  without a readable log the document says why and still lists the sessions that run on a local model.

## `billing.ts` + `periodspend.ts` + `server/billingwire.ts` — an account that has no weekly window

Plan: `docs/plans/billing-periods.md`. A subscription has two scraped windows; an API-key or
Bedrock/Vertex account has none, and what it answers to is dollars per governed period (a calendar
month, often anchored on a billing day). The host's half of that, with the rules that are not obvious:

- **The profile is probed once and `unknown` until then.** `billing.ts` reads the environment
  (`ANTHROPIC_API_KEY`, `CLAUDE_CODE_USE_BEDROCK/_VERTEX/_FOUNDRY`), `apiKeyHelper` in claude's
  `settings.json`, and runs `claude auth status` once at boot with a timeout; `shared/billing.ts`
  classifies. Answering `api` for the seconds before the auth text arrived would stop the `/usage` poll
  a subscription host needs, so the gap reads `unknown`, which keeps today's behaviour. A key beside a
  claude.ai login is `unknown` too (which one the CLI bills depends on state not read). The person's
  override (`billing.set`, kept in `billing.json`) wins; `null` hands it back to the probe.
- **A known non-subscription profile stops the `/usage` poll** (`main.ts`'s `syncUsagePolling`) and
  empties the `session`/`weekly` periods from `budget.state.periods`. `unknown` and `subscription`
  are exactly the old host.
- **Spend is a cache, because the verdict is synchronous.** `periodspend.ts` folds
  `tokenStats.costWindow` (hour buckets) over each dollar period every minute. The 35-day read cap is
  `GET /api/costwindow`'s, not the fold's, so a month needs no lift. Three rules keep the cache from
  becoming a wrong number: an entry belongs to the period START it was measured for (past the reset
  the cap reads absent and releases with no event and no refresh); an entry older than 10 minutes is
  absent (a stopped refresh fails open like a stale `/usage`); a ledger that was never scanned is
  absent, never $0. The figure is this desktop at list price, never the invoice; a period edge off
  the hour (a half-hour zone) is read from the hour it falls in.
- **A dollar cap holds automatic work only**, through the unchanged ladder: `budgetBlocked`/`budgetOver`
  now come from `budgetVerdict(…, spend)`, so rung 2 holds `auto` rows and a hand-sent prompt never
  asks the verdict. A `window` schedule rule on a period with no edge (`rolling30d`) is refused in
  words on `schedule.save` (`windowRuleRefusal`); a calendar or span period supplies its reset to the
  rule through `usageWindows().periodResetAt`.
- **"$ vs pace"** (`burnwatch.ts`'s `createPaceWatch`): with no weekly percentage to climb, one `burn`
  push per period start when the straight-line projection ends past the cap. Words only.

## Moved out of skill `host-ledgers` (2026-10-17)

_Verbatim from the skill as of 2026-10-17; the skill is the rule — where this text disagrees, the skill wins._

Measurements and incident prose cut from the skill's bullets, verbatim.

### `ctxlog.ts` — what was measured through the reader

(a 246 MB agent log read from its tail showed 307M of 786M spent) — measured, 0 of 7,761 logs here carry an inline
  sidechain, the agents are all in `<conversation>/subagents/agent-*.jsonl`, and one real session
  read 271k in its window against 368M used, 355M of it in 19 agents.

(measured: a 45 MB
  opus-only parent with 34 fable/sonnet agents)

Measured through this reader: **387 re-writes, 80M tokens, $712 above what re-reading would have
  cost**, on one desktop.

(measured: no assistant
  record between the boundary and the next prompt; the summary is a `user` row with no usage)

Measured over this desktop's 32 compacting
  logs, read whole: **20 compactions and $984 saved** (a tail read had said 19 and $748 — three
  logs past `MAX_READ` lost their earliest boundary). **Every log, parent and agent, is read WHOLE,
  forward in `MAX_READ` chunks, never from its tail**: a tail is a total that starts in the middle
  and looks complete, which is a wrong number, not a floor. One-time cost measured at 50-86 ms for
  28-47 MB logs; the size check on each poll is a `stat`, never a read.

at up to twenty times the read
  rate

(haiku is a fifth of opus, so a 5× error on the turns it
  gets wrong)

### `tokenstats.ts` — figures

(70% inflation otherwise)

**Yields to the event loop every 64 reads** — 7 s of `readFileSync` is an outage for every live session.

(why two repos with equal tokens differ several-fold in cost — opus is 2.5× sonnet, 5× haiku)

103 KB and
  26 ms warm for 117 five-hour windows and 8 weeks, measured.

### `turnagents.ts` — per-turn subagent spend

The header's session total has always counted the subagents (`ctxlog.ts`'s `agentUsage`); the reader's per-turn footer never did, so one prompt that fanned out five agents read "$1.12 this prompt" under a header saying $9.22, and nothing on screen said which one was wrong. Neither was — they were two different sums with the same name. The CLI writes each agent's log beside the parent (`<conversation>/subagents/agent-<id>.jsonl`) with a `.meta.json` naming the `toolUseId` of the call that started it and, for an agent an agent started, the `parentAgentId`; attribution is a lookup. The spend is `agentUsage`'s per-file ledger, read and never re-tallied. A background agent's tool call returns at once, so a turn also says how many of its agents are still running (past `AGENT_LIVE_MS` of silence with no ending it is called ended). Degrades to absent.

### Second trim pass: measurements and incident prose, verbatim

Cut from the skill's bullets in the review pass; the rule each belonged to stayed in the skill.

- — never a second tally, which would drift a few percent and be unarguable
- (a `$0` chip reads as free, and the row falls back to tokens)
- — a bill missing eight agents is worse than none
- — both, because the spend chart is cumulative and a client-side cumsum over THINNED samples ends below the total printed above it
- — the log spells one model several ways and raw ids band as two colours both reading `opus-5`; pricing still uses the RAW id
- : there is nothing at that x for a rule to point at, and the two event colours are a validated pair whose red one means the ACCOUNT refused a request
- **Every log, parent and agent, is read WHOLE, forward in `MAX_READ` chunks.**
- : a reset instant is scraped off `/usage` and a length is a property of the plan, neither being a fact about a ledger of hours
- — the header and the footer were once two sums with the same name
- (a series that stamps unparseable records with the clock draws a cliff where the format shifted)
- (hour buckets, so a month needs no raise of the 35-day read cap — that cap guards the HTTP route only)
- , because "flat for four hours" and "nobody looked" are opposite facts
- The reset instants ride along because a 5-hour window rolling over is otherwise indistinguishable from usage being refunded.
- (the e2e pins them equal to the cent)

## `apiretry.ts` — retrying a turn the CLI gave up on a network error

R-connection-024, asked 2026-10-27 ("Can we detect those network errors and retry more often?").
During a DNS or Wi-Fi outage the CLI's own retry ("attempt 1/10") runs out in seconds to minutes,
the TURN ENDS on `API Error: Can't reach the API server — check your internet or DNS (ENOTFOUND)`,
and the owner had to type "try again" from the phone. Real counts across `~/.claude/projects` on
the day: 37× ENOTFOUND, 4× `529 Overloaded`, 3× `Connection lost mid-response`, one each of
ECONNREFUSED, ECONNRESET and `No response from API (waited 3m)`.

**The signal is the LOG (`netlog.ts`), never the screen.** The CLI writes each give-up as a DATED
synthetic assistant row: `model: "<synthetic>"`, `isApiErrorMessage: true`, `error: "server_error"`,
the text in `message.content[].text`. Both the classification AND a known transient text shape are
required: a stub's `API Error: 400 …` carries `error: "unknown"`, a spend wall is an API-error row
too (`detectSpendText` claims it first — walls are `limitlog.ts`/`spendwall.ts`'s), a `quotaLimits`
rejection is a usage limit. An unknown shape is no retry — absent, never a guess. Only the NEWEST
assistant row counts (a served reply after it ends the outage), and it must be FRESH: stamped at or
after the turn that just ended started (2 s slack, `freshGiveUp`) — else a turn ending for another
reason (an Esc, a hook) over an hours-old error would get a `continue` nobody asked for.

**The retry is the limit wall's**, deliberately: `continue` and Return as two `write`s, a history row
and a `sent.json` row (`source: "netretry"`, `result: "written"` — blind, as the wall's). Not
`deliver.ts` and not the phone's queue: the queue is the PHONE's send path, and this is the host
answering its own session the way `doLimitContinue` always has. The facade's `write` would cancel the
retry itself (any write is "the person took over"), so the slice marks its own bytes (`netWriting`).

**Ladder** (`netRetryDelay`, pure): 20 s, 1 m, 2 m, 5 m, 10 m, 15 m, the last rung repeating, at most
8 retries (`WATERPLANE_NET_RETRY_LADDER_MS`, `WATERPLANE_NET_RETRY_MAX`; `WATERPLANE_NET_RETRY=0` is
off). A new fresh give-up after OUR `continue` advances it; anything else at a turn end resets it.
Past the cap: `state: "gaveup"`, said on the phone, nothing more typed — and the turn-finished ping
fires then, not before (`settleStop` holds the ping while a retry is armed: the turn is not done).

**Called off by**: any other write or keystroke (`drive.ts`'s `input`/`write`), a turn starting that
is not ours (`setTurn`'s active edge; ours = within 60 s of our `continue`), a usage or spend wall,
the halt latch (said as `gaveup`), the session going (`clearLimitTimer` clears it too), and the
phone's `session.netRetryCancel`. A box up or a dialog PARKS the rung 30 s; output still arriving
parks it 5 s — never typed into. One log re-read 1.5 s after a Stop covers a row landing just after
the hook. Memory only: a restart forgets a pending retry, the direction that types nothing.

**Deferred work waiting on the turn** (2026-10-28, the gap 6358bcc1 left: a backlog item fired into
a session that then hit an outage read `done` though nothing ran). `settleStop` still emits
`turnEnded` for every Stop, but carries what the retry slice made of it (`TurnEndNet`, shared
`netretry.ts`): `retrying` (a `continue` is armed), `checking` (OUR `continue`'s turn ended before its
log row landed — the 1.5 s re-read answers it as `netTurnSettled`), `gaveup` (the cap, with the
sentence). Carried on the event rather than suppressing it because the two listeners want different
things:
- **`intents/watch.ts`'s `onTurnEnded`** — `retrying`/`checking` complete nothing and keep the
  baseline, so the served retry's Stop (or `netTurnSettled` with no give-up) completes the row the
  ordinary way. `gaveup` leaves the row **STALLED** (2026-10-29, owner decision, superseding the
  first cut that FAILED it): it stays `running`, baseline kept — never failed, never `done`, never
  requeued. The prompt WAS delivered, the conversation is intact, and at-most-once means its prompt is
  never typed again, so `failed` (which invites *run it again* — a second copy of words that already
  ran into a live conversation) was the wrong verdict. No Lifecycle state and no BlockReason was added
  (the seven states are deliberate; `blocked` is pre-fire and recomputed every tick): the stall is
  DERIVED — shared `netStalledOf(row, sessions)` is `running` + the session's `netRetry` `gaveup`, and
  `netStalledText` words it ("Stalled — API unreachable, 8 retries used"). A **recurring** rule's
  occurrence stays running the same way: requeueing let the rule's next occurrence fire into (or
  beside) a conversation whose turn never ended, and a reply landing later had no row to complete; the
  rule simply resumes on that real turn end. The halt stopping a pending rung says `gaveup` the same
  way (`netTurnSettled`), since no turn end follows it.
- **The silence ceiling does not fail a stalled row** (`sweepRunning`, before the ceiling and the
  idle guess): `IntentDeps.sessionNetStalled(sid)` — shared `netRetryStalls(netRetry)`: `gaveup`, or a
  stall probe under way (`probe: true`) — ⇒ skip. The stall survives a host restart for exactly this —
  `LiveMeta.netGaveUp`, taken off the live session by `persistLive` (the `budget`/`askDismissed`
  pattern; a probe mid-flight is saved as the `gaveup` it came from, due now) and restored by
  `reattach` when well-formed, with `nextAt` and `dismissed`; `NetRetrySlice.restored` re-arms the
  probe (at least `PARK_MS` out). The slice rewrites the record on every move while stalled. Ladder
  states stay memory only (a restart types nothing).
- **Dismiss only HIDES** (2026-10-29, owner): `session.netRetryCancel` on a `gaveup` sets
  `dismissed: true` and nothing else — the bar (`BlockBar`) draws nothing for it, `netStalledOf` and
  `netRetryStalls` ignore the flag, so the row keeps its note and the ceiling still skips it. It used
  to clear `netRetry`, which ended the stall and let the ceiling FAIL the row an hour later. A stall
  ends only on a real turn end (`turnEnded` clears the episode), a person typing (`typed`/`turnStarted`),
  a wall, or the person settling or cancelling the row. Cancel on a stall PROBE stops the probing and
  keeps the stall (`stopProbing`). A probe and its give-up carry `dismissed` forward.
- **The stall probe** (2026-10-29, owner): a stalled row holds its repo's `serial` slot, so past the
  cap the host keeps trying on a slow cadence — `WATERPLANE_NET_RETRY_STALL_MS` (`sessions/knobs.ts`,
  default 30 min, `0` = never), NO cap while stalled. The `gaveup` carries the next probe's due time
  as `nextAt` (`armProbe`, only with the switch on, the knob > 0 and no halt); the probe flips it to
  `waiting` + `probe: true` and types through `fire()` — the ladder's one typing path, its halt/wall/
  busy checks and parks. Its turn's give-up goes back to `gaveup` (`schedule` never climbs the ladder
  from a probe: `attempt` keeps counting, 9, 10, …) and arms the next; a real reply clears the episode
  and the row completes as ever, freeing the slot. Stopped the way the ladder is: the switch off
  (`NetRetrySlice.switched(false)`, from `netretry.set`: ladder rungs cancelled, probes stopped, the
  stall kept; on re-arms a probe for a stall that has none), the halt, a wall, typing. Each probe logs
  `net retry stall probe (try N)`; the give-up line says `next try in 30m`. The phone's stalled note
  says it too (`netStalledText(n, now)`: "… · next try in 23m", "… · trying again now"), on a 30 s
  `useNow` clock, and the bar's gave-up line ends "; one more try in 23m".
- **Retry now** (`session.netRetryNow`, live-only like `netRetryCancel`; `NetRetrySlice.retryNow`):
  a `gaveup` episode restarts at try 1 (the cap bounds what the host types BY ITSELF; a person's tap
  is a new start), a `waiting` rung fires early, `sent`/none are no-ops. It types through `fire()` —
  the ladder's own two writes, history and `sent.json` rows, its halt/wall/busy checks and parks —
  never a send of its own. The row completes the ordinary way on the next real turn end (Retry now's
  reply, the person typing, a later reply). With the switch OFF, `turnEnded` still reads the log for a
  live episode (else Retry now's failed turn would complete the row), and `schedule` gives up after
  that one try ("… — automatic retry is off") instead of climbing the ladder.
- **The switch on the row**: the stalled backlog row and Activity row (`web/src/NetStalled.tsx`, off
  `netStalledOf`) draw the note, the CLI's error, `retry now` (`PlugZap`) and the host's own
  auto-retry switch — `web/src/NetRetrySwitch.tsx`, the ONE implementation Settings › Sessions'
  `net-retry` row also renders (store + senders in top-level `netRetryCfg.ts`, since rows outside
  `features/limits` cannot import it), with the env-forced-off sentence. `netretry.set` off now
  cancels only PENDING ladder rungs and stops probes: a stall is the record the row's note and Retry
  now stand on. Retry now clears `probe` and `dismissed`: a person's tap is a new episode.
  BlockBar's gave-up state offers the same `retry now`.
- **What a stall holds**: a `running` row keeps its session from being reaped and counts as the
  repo's `serial` holder and an automatic slot (`slotBusy`), so the repo's queued work waits behind a
  stalled row until the probe gets a reply or a person acts on it. **The queued row SAYS so**: the
  serial rung is unchanged (same `serial` BlockReason, same hold — no new reason, because the row
  waits for exactly what every serial row waits for; only the HOLDER's state differs, which is what
  the holder's `wall` already words, as `awaitingAnswer` does). `IntentDeps.sessions()` stamps
  `SerialSessionState.netStalled` (`netRetryStalls`), `serialHolders` relabels that session's
  `starting`/`sessionBusy` claim `netStalled` (ranked with `awaitingAnswer`: a person can clear it),
  and `serialWaitText` says "one at a time in this repo — waiting behind a stalled item: API
  unreachable ('x')"; `holderSessionId` still rides. On the phone `holderOffer(it, sessions, items)`
  turns the row's way-on into *show the stalled item* when a row in the list running in that
  session is `netStalledOf`: the tap is an ids cut to that row (`STALLED_HOLDER_CUT`), where its note,
  retry now and the switch are.
- **The budget (`budgetTurnEnded`)** still counts every Stop: the retry's `continue` is a turn that
  spends, so a HARD budget over owes it its Esc like any other.
- The turn-finished ping is held only for `retrying` (as before); plugins' `question` rides that ping.

A PERSON taking over (a keystroke, a prompt, a turn of theirs) cancels the retry and nothing more:
the row completes on that next real turn end. The phone's Cancel of a PENDING retry with no typing
after it leaves the row waiting for a turn — the silence ceiling (`sweepRunning`) still fails it if
none ever comes.
At most once holds because every settle drops the baseline: whichever of a late verdict and a later
Stop arrives second finds nothing to apply to. A row still `starting` when a `gaveup` lands is left
to its executor and then waits (rare: the CLI's own retries take minutes). The re-read no longer
clears a live episode before it looks — clearing it restarted the ladder at attempt 0 whenever the
row landed late, so the cap could be missed.

**Not done**: a give-up on a FIRST turn whose log row lands after the Stop (no episode yet) still
completes the row before the re-read schedules the retry.
Pinned by `packages/host/test/netlog.test.mjs` (reader, ladder), `packages/shared/test/netretry.test.mjs`
(the wording, `netStalledOf`/`netStalledText`), `packages/host/test/intentsched.test.mjs` (the
watch: retrying/checking, gaveup ⇒ still running with the stall derivable, the next Stop completes it
once; a stalled row is not failed by the silence ceiling), `scripts/e2e-netretry.mjs` (stub
`STUB_NETFAIL`: retry, cap, cancel) and `scripts/e2e-netretry-backlog.mjs` (a backlog item through a
retry; past the cap STALLED, the switch flipped off and on leaving the gaveup, Retry now typing one
`continue` and the item done on its reply; a person typing over it; D: dismiss keeps the stall, the
queued row behind it says "waiting behind a stalled item", two probes past the cap — the second
served — complete the row and the queued one runs), `packages/host/test/netstall.test.mjs` (the
slice on a fake core: probe cadence uncapped, dismiss hides only, switch off / cancel stop probing
and keep the stall) and `intentsched.test.mjs` (a dismissed gave-up and a probe under way both keep
the row out of the ceiling; the serial sentence and `holderSessionId` for a stalled holder).


## `ctxlog/usagerecord.ts` — one reader for the CLI's usage record (2026-10-30)

The claude CLI writes what each request cost on its `assistant` rows (`message.usage`). Five host
readers counted those rows — `tokenscan.ts` (the all-conversations ledger), `ctxlog/ctxupdate.ts`
(the live session's series), `ctxlog/ctxagents.ts` (its subagents), `transcript/transcriptparse.ts`
(the reader's per-turn cost) and `backends/overhead.ts` (the measured always-on prompt for the
claude-on-another-runner backends) — and each spelled the record's rules by hand, citing another copy
by comment ("same as in the series", "as `ctxlog.ts` does"). A fix then lands in one copy:
c3190495 taught `tokenscan.ts` that an output-only first record is not the conversation's anchor, and
`overhead.ts` kept returning null on exactly that row — and on a `<synthetic>` usage-wall row, which
it never skipped (a `<synthetic>` row with numbers on it was even returned AS the answer, model
`<synthetic>`). The "always-on overhead" sentence went absent where the other two readers found an
anchor.

So `usageRecordOf(row, firstSight?)` holds the rules: assistant rows with a usage object only,
`<synthetic>` dropped, `message.id` deduped through the CALLER's set (the series' cursor bounds its
own at `SEEN_CAP`; a one-shot reader passes `firstSightIn(new Set())`), a missing, non-finite or
negative counter reads 0, the 1-hour write tier read, and `carried` = input + cache read + cache
write. **The anchor is the first record with `carried > 0`** (`isAnchor`). What a caller then does
with a record — drop an all-four-zero one, price it, plot it, skip a sidechain — stays the caller's,
and so do the substring pre-filters in front of `JSON.parse` that keep the cold scan cheap: the
module takes the row already parsed. `test/usagerecord.test.mjs` runs one log (wall row, output-only
reply, a streamed reply repeated under one id, another request) through every reader that names a
first request and requires one answer; `tools/usagerecordpins.test.mjs` is the ratchet — the field name
`cache_read_input_tokens` is spelled in host code (comments stripped) only there, `sidecar/sidecarclaude.ts`
excepted because it reads `claude -p --output-format json`'s envelope, a different shape that shares the names.

## Small ledger modules (2026-11-27)

- `agentlogs.ts`: the listing of a conversation's agent logs, kept apart from `agents.ts` because the VS Code extension bundles it and must not ship a process launcher. It imports only `node:fs` and `node:path`.
- `pricefetch.ts`: reads Anthropic's price page so a new model or a changed rate is priced the day the page says so. One `GET` of the fixed `PRICE_LIST_URL` with a generic user agent, no cookies and nothing about this desktop. It runs at boot when the last good read is over a day old, then daily and on demand. `pricegap.ts` is the ledgers' dependency-free line to it.

## `agentcountlog.ts` — how many agents ran at once, recorded (2026-12-21)

*This desktop*'s chart of the agents at once used to be the phone's own ring: one reading every
10 seconds while the app was open, an hour at most, gone on a reload. The owner asked to scroll back
much further, and only the desktop sees the count while no phone is watching, so the desktop records it.

- **One rule.** The count is `shared/agentcount.ts`'s `agentRowOf` (a main loop mid-turn by the row
  badge's own call; subagents minus backgrounded MCP calls) summed by `countAgents`. The phone's strip
  counts with the same two functions, so the live number and the recorded line cannot disagree.
- **When.** On every `sessions` event (`created`, `updated`, `exit`, `superseded`) the count is taken
  and written only when it moved; a heartbeat rewrites it every 5 minutes. A reading stands for at
  most `AGENT_GAP_MS` (7 minutes), so a stretch with the host down reads as a break, never bridged.
- **Where.** One JSON line per reading in `<state>/agent-count/<UTC day>.jsonl`; a window reads only
  the day files it touches (plus the day before, for the count carried in). Days past 90 are deleted
  at boot and on the first write of each day. A line that does not parse is skipped, never repaired.
- **What the phone gets.** `GET /api/host/agentcount?from=&to=` cuts the window into about 360 equal
  steps (never finer than 10 s), each the HIGHEST count in force during it, so a five-second burst of
  thirty agents is not averaged away in a 30-day view. The phone says so under the graph.
- **An older host** answers 404; the phone then draws its own in-memory hour and says why.

## `machinelog.ts` — the desktop's own readings, recorded (2026-12-29)

CPU, memory, disk and GPU were read only while a phone was looking and kept in that phone's memory, so
nothing could be looked up afterwards. The local runner's ledger kept days, which cannot say when a
model was loaded or how fast it was at noon. This record keeps the minutes.

- **CPU is the mean of the whole minute**, from the module's own two readings of the kernel's counters;
  the GPU has no counter and is read every 15 s. Under WSL the Windows-wide figure stands in.
- **The runner is asked nothing new.** `localusage.ts` already samples `/api/ps` and reads the log, and
  hands both on (`onRunner`). The ledger can name an answer's model only once the next sample is in, and
  a rotated log is caught up later still, so an answer is filed under the minute it happened in.
- **Not answering is not unloading.** A runner that is down writes `ms: null`: a break in the chart.
  An answer that lists no model writes an empty list: 0.
- **Several cards.** `nvidia-smi` gives one row per card, kept apart (`gs`), because two half-busy cards
  and one full one are different machines. Apple's GPU shares the memory and has no row of its own.
- **Where.** `<state>/machine-log/<UTC day>.jsonl`, a few hundred bytes a minute, 90 days.

## `ownspend.ts` — what the host's own AI features cost (2027-01-01)

The per-turn session summary ran on Opus for two weeks and cost about $2,660 at list prices before it was removed,
and no screen showed it: `meter.ts` counted plugin calls only and had no Claude prices. Now every call the host buys
carries the name of its feature.

- **One entry per call.** The headless seam counts a request that names its `feature`. A plugin's call and the prompt
  router's go through `Meter.record` instead, because only they know whose call it is, and send no `feature`.
- **The CLI's own dollars.** `total_cost_usd` covers every model a run used, subagents included. Records from before
  that hold one input figure with the cached part folded in. The 516 tab-name calls of December wrote 7,802 of their
  8,156 input tokens to the 1-hour cache, so such an input is priced as a 1-hour write and marked `est`.
- **On the phone** it is a card of the token usage screen (`OwnSpendCard.tsx`, worded by `ownSpendWords.ts`), cut to the
  screen's span.
- **The past is read once** (`ownspend/pastcalls.ts`), a minute after the first start: 27,000 logs took 10 s here with no pause over 75 ms. A
  log is ours when it is headless and opens with one of our prompts. Runs in temp folders are tests and are left out.
  A subagent's log is not read, so an old assessment that started one is a little low.
- **Beside the ledger, never in it.** Most of these calls have a log and are in the totals already.
