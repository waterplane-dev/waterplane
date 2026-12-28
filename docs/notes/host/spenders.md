# Host: unattended model calls

_Split out of `docs/notes/host.md` (index: [host.md](../host.md)); headings and text moved verbatim, relative links one directory deeper. Notes index: [docs/notes/README.md](../README.md)._

### `review.ts`

- `review.ts` — `check` / `validate` / `nextStep` / `continueWork` and their prompt builders, lifted
  out of the backlog: verbs on work that has SETTLED, not lifecycle. Verdicts live in a sidecar
  (`.waterplane/reviews.json`, keyed by intent id) merged into `BacklogItem` at render time, so the wire
  DTO still carries them where it always did without nine fields riding on every `Intent`. A chosen
  next step POSTS its own intent (`origin: review:<id>`, `interject`) rather than flipping the
  reviewed row back to `running` — one row per piece of work is what "have I dealt with this?" needs.

### `assess.ts`

"Of the work still standing here, what is actually still worth doing?" — the half of that question
that touches the disk.

**The contract is a FILE, both directions.** The obvious implementation pastes eighty-four prompts
into a kickoff message and parses the answer out of what comes back; both halves are wrong here. A
multi-line write into a TUI is a paste, and `deliver.ts` documents at length what the CLI then does
to it; and an answer scraped out of prose is a parser fighting a narrator. So the host writes
`.waterplane/assess-in.json`, asks for `.waterplane/assess-out.json` and `.waterplane/plan.md` back, and the kickoff
prompt is four paragraphs naming two paths and the rules. The items are never in the prompt at all,
which is also why the run is cheap enough to offer. The envelope is the completion signal and the
error channel, never the content — the run is bought with `claude -p --output-format stream-json
--verbose` so it can be watched (below), which moves the envelope to the LAST line of the stream and
changes nothing about what it is; `resultText` reads it in either shape. A run whose file is missing or
unparseable FAILS and says which, keeping the envelope text as the detail — when the file is not
there the envelope is the only thing left to debug from, and throwing it away leaves a red row
nobody can act on. The one deviation tolerated on the way back is a document wrapped in a markdown
fence, unwrapped rather than refused, because asking again costs a whole repo read and a fence is
the single most common way a model complies-but-not-quite.

Three things that are easy to get wrong:

- **The stale output file.** `.waterplane/assess-out.json` is deleted before the run. Without that, a run
  that writes nothing at all silently "succeeds" with the PREVIOUS run's verdicts — retiring rows on
  the strength of an assessment of a repo two days older. Same failure `settle.ts` guards with
  `spendTurn`: evidence that belongs to somebody else.
- **A fresh session, deliberately.** `review.ts`'s runners prefer `--continue` so a check starts with
  warm context. An assessment must not: the conversation it would resume is the one that did the work
  it is being asked to grade, and its opinion of its own output is the one opinion this run cannot use.
- **It has to be allowed to WRITE.** Every other headless runner in this daemon says "do not make any
  changes"; this one's entire deliverable is two files. Hence `--permission-mode acceptEdits`, and
  hence the prompt saying "change nothing else" in the same breath.

The input document is everything addressable by this `cwd`, from two stores — the intents the host
holds for the repo, and the pad notes carrying that `cwd`. A note is not a send that gave up:
`retireToPad` is deleted and a failed queue row now keeps its own row and its full words for as long
as it takes. A note is a thought written with no target that named a repo anyway — when it attached a
file, or was written for one — and skipping those re-asks the question the whole rework was about. The split between `assessable`
and `context` is the load-bearing part: finished, running and cancelled rows go in so the CLI can see
what already ran — that is how it tells the item next to them was quietly implemented — but
`cleanAssessment` drops any verdict naming one, and a row that is mid-flight is not a candidate for
retirement either, being worked on right now. A chain's steps are JOINED rather than dropped, because
`steps[0]` is what everything reading an intent as one prompt uses and a triage judging an item by its
first turn alone would judge half of it. The kickoff prompt states the vocabulary, that evidence is
REQUIRED and that a claim without one is rejected rather than quietly softened, the merge rules and
the caps — interpolated from the shared constants, since a prompt teaching a limit the parser does
not enforce is worse than no prompt at all.

The timeout is twenty minutes, overridable: `review.ts` allows 180 s to judge ONE task against a
diff, and the same number would fail every run on any repo worth assessing and report it as "the CLI
wrote no file". There is deliberately no retry — a second full read of a repo because the first
wrote malformed JSON is real money spent on a guess, and the failed row says exactly what went wrong
so a person who has read it can repeat the tap.

The run is an Intent with `target: {kind:"shell"}` — `builds.ts`' shape — which buys four properties
for free: on disk before the tap returns, visible in Activity while it works, budget-gated like
every other unattended run, and at-most-once by intent id across a restart. `runId` IS the intent id.
It sets no `watch`: unlike a delivery into a session there is no turn afterwards to wait for. A
failed run is `ok: false` and never `retry` — nothing here was half-typed into anything. The proposal
lives in a sidecar keyed by run id, `ReviewStore`'s shape for `ReviewStore`'s reason (the intent store
is the LIFECYCLE — state, trigger, target, result — and a proposal is none of those; it outlives the
run, one sheet reads it, and putting it on `Intent` would make every consumer carry a field it will
never look at), tmp+rename because half a JSON document is worse than none. Eviction never touches a
`running` run — the store's rule, not a timer's — and never the newest run for a repo, which is the
one the sheet opens. `AssessRun.status` keeps `applied` distinct from `done`: a finished run is a
diff waiting for a person, an applied one is what they decided.

The manager slice this file takes is an INTERFACE (six methods when it was written; `kick` and
`name` joined it later, each with its own note on the type), because that is all applying a
proposal is allowed to do and the narrow type is the place that says so. Nothing here can delete a
row — `remove()` is deliberately not in it — and the one rule the whole feature rests on is that an
assessment retires words and never loses them. Nothing here decides, either: verdicts arrive through
`shared/assess.ts`'s `cleanAssessment`, which is where every rule that stops a confident-sounding
model from retiring real work lives and which can be pinned without spawning anything.
It is deliberately NOT a replan: replacing the list loses the sentences a person wrote, so every row
survives with a verdict attached, and a retirement is dimmed, never hidden. It is manual only (no
schedule, sweep or fire-on-idle: it reads a whole repo), one run per repo at a time (two proposals on
one list is a merge nobody can do on a phone), and its button sits in the Backlog/Activity header,
not the launcher row, where a token-spending button gets pressed by accident. "Sequence" is an
integer rank over the `wanted` rows plus the per-repo `serial` group, never a dependency graph: a
graph would be wrong, cannot be repaired from a phone, and nothing in the daemon executes edges.
`scripts/e2e-assess.mjs`.

#### What the run says these things should be CALLED

The prompt asks for one more pair of fields on every open item, merge group and new item: a
`headline` of three to eight words and a `category`, one of four. Both caps are INTERPOLATED from
`@waterplane/shared`'s `naming.ts` — the merge-size rule applied to two more limits, and for the same
reason, since a prompt that teaches a limit the parser does not enforce buys a repo read and spends
it on drops. `packages/host/test/assessprompt.test.mjs` pins the interpolation rather than the text,
because `MAX_HEADLINE_CHARS` is a number that goes stale silently and `ITEM_CATEGORIES` is a list
that goes wrong the day a fifth kind appears.

Writing them is a SEPARATE question from every other approval on the sheet (`AssessChoices.
writeNames`, absent is no), and the apply honours that asymmetry in two directions:

- **Existing rows** go through `IntentManager.name(id, n, "assess")`, which writes each half only
  where that field's author is not `hand`. `counts.named` counts a row when EITHER half was actually
  written — the manager's return value, never the suggestion — so a run whose every title was
  refused reports none rather than reporting that it had opinions. `N titled` joins the apply's
  one-line detail only when N is non-zero, which is `requeued`'s rule for `requeued`'s reason.
- **Posted rows** — a merge, a new item — carry their title REGARDLESS of the answer, stamped
  `assess` through `backlogDraft`. `AssessPost`'s note is the argument: the prompt on such a row was
  written by the same run in the same breath, so there are no typed words for a title to stand on
  top of, and the alternative to a machine's title there is no title at all.

And the merged row's `label` lost the `merge of 3: a1 b2 c3` it used to carry. That string was a
count and three internal ids written into the one field on a row that means *the name somebody gave
this* — machine bookkeeping in a person's field — and the link it existed to preserve is not lost
with it: the ids are on `AssessRun.proposal.merges[].ids` and every retired member already says
`merged into <id>` in its own result. Rows already wearing the old label KEEP it; there is no
migration, deliberately, because rewriting `label` on rows in somebody's store to tidy a string is
exactly the *words nobody typed* write this app refuses.

#### A pad note the run says is still worth doing

`wanted` was the one verdict on a note with nowhere to go. A retiring verdict on one is
informational by design — the pad is a synced document the host does not own, and the per-note merge
that makes writing one safe is the CLIENT's (`pad.ts`, run on adopt), so all the host could do to it
is replace the whole opaque string, last-write-wins, with no diff — and that is still true. But *still worth
doing* was informational too: the note was read, judged, counted, and left, with no route into the
backlog at all, which is a button that reads a person's own words and then asks them to retype one.

So a `wanted` note is now OFFERED, as an ordinary row on the sheet's "new" list, ticked and applied
like every other verdict. The load-bearing part is WHERE the offer's words come from:
`cleanAssessment` synthesises it from the input item's own `text` (`AssessNew.fromNote`), so "it
carries the note's words" is true by construction rather than because the CLI was asked to copy them
and complied. The prompt tells the CLI not to restate a note under `new`, and a run that does it
anyway has its copy dropped with a note naming the pad note it repeated — the sheet must not offer
one sentence twice under two authors. The offer is deliberately NOT counted against `MAX_NEW`: that
cap guards a run that INVENTS things, and these are sentences the person already wrote.

The apply side is two small asymmetries. The posted row carries **no `label`** — `from an assessment`
is true of a merge and of a genuinely new item, and a lie over words a person typed, and
`itemHeadline` lets a non-derived label beat the headline, so it would sit above their own sentence
as a title claiming a machine wrote it. And the detail says `N filed from the pad` beside the
existing `N pad note(s) judged and left on the pad`, `requeued`'s rule for `requeued`'s reason. The
host still never reads or writes `waterplane.pad`: `AssessPost.fromNote` travels so the PHONE can clear the
note on the receipt, which is the half that owns that document — without it the person holds the same
sentence in two places with nothing saying which one is going to run.

**And the receipt names which notes were filed, one by one.** This is the only pad delete in the app
taken on a REMOTE receipt instead of on a durable local copy, which is exactly why it is the only one
that can lose words. `intents.post` refuses on its own — `PENDING_MAX`, a draft that could never run
— and `applyProposal`'s loop does `if (!r.ok) continue`, so an apply where NOT ONE row landed still
answers `{ok: true}` with counts and no ids. Tick three offers at a host sitting on `PENDING_MAX` and
the phone cleared three notes with no row anywhere to show for them. So `AssessApplyOutcome.filed`
collects the `fromNote` ids that actually posted, `op.ack` carries `filed?: string[]` (additive —
`PROTOCOL_VERSION` stays 1, and the field is remembered in `acks.ts` so a replayed receipt says the
same thing), and the phone clears exactly `ticked ∩ filed`. The contract is in the wire type's own
doc comment because that is where the client reads it: **absent means this host cannot tell you, so
assume nothing was filed** — an older daemon, or a guard that refused before the posts ran — while an
EMPTY ARRAY is the stronger, opposite claim that this host filed nothing. A phone holding an absent
field clears nothing and says the notes were left on the pad, which costs one tap; the alternative
cost the words. `assessapply.test.mjs` pins the refused-post case.

The sixth method is `requeueFailed`, and it is the one that widened the slice after the fact — see
[putting a failed row back in the queue](work.md#putting-a-failed-row-back-in-the-queue) for the transition
itself. Applying `still wanted` to a `failed` row used to write a sort position onto a terminal row,
which is a place in an order the row is not in, so the whole verdict was a no-op on the 19 failed
rows this repo actually had. What the widening makes reachable is one thing: a row that had STOPPED
becomes runnable again. What it does NOT make reachable is worth naming, because a narrow type is
only as good as the list it excludes — still no `remove` (nothing here can lose words), no
`markDone` (an assessment cannot claim work happened), no `runNow` (nothing here spawns an agent; a
re-queued row waits its turn and the ladder decides), no `update`/`retarget` (it cannot rewrite what
a row says or where it runs), no un-archive, and no reviving a `done` or `canceled` row — the NAME is
the type saying so, since the bare `requeue()` that `backlog.ts` reaches with `allowDone` is not in
this interface at all.

`applyProposal` runs the re-queues BEFORE the rank loop, and that order is load-bearing in the mirror
image of the posts-first rule: `applyAssessment` puts a `wanted` failed row on BOTH lists, so putting
it back first means the rank that follows lands on a row that is in the order it names. A refusal
from `requeueFailed` is expected traffic, not an error — the ids come off the run's START snapshot
and a row may have run in the twenty minutes since — so it is not counted and it does not stop the
rest of the apply. The count travels through `AssessApplyOutcome.counts` into `AssessRun.applied`
(`requeued?`, optional because it postdates the persisted row) and adds `N put back in the queue` to
the apply's one-line detail — worded as the verb rather than as a state, and only when N is non-zero,
since a `0 put back` on a repo with nothing failed is noise in a line read once.
`packages/host/test/assessapply.test.mjs`.

#### Watching one run happen

A run takes up to twenty minutes and the sheet said one sentence for all of it — *the assessment is
reading the repo* — which is character-for-character what a run that died in its first second shows.
On a desktop you glance at the terminal; on a phone there is nothing to glance at. So the run is
bought with `--output-format stream-json --verbose` and READ as it goes: `foldAssessEvent` turns each
line into a step (shape, the tool's own name, and what it named — a repo-relative path, a pattern, a
command), and `AssessRun.progress` carries a TAIL of them plus the counts, the model, the run's last
words and whether the two contract files have appeared yet.

Seven things about it are deliberate.

- **It is a reading, never a lifecycle.** Nothing on `AssessProgress` is read by anything that
  decides: the status is still `status`, the verdicts are still only the proposal's, and the FILE is
  still the content. A line that will not parse contributes no step — `foldAssessEvent` returns the
  very object it was given, so a stream of noise pushes nothing — and a host that sends no progress
  at all leaves the old screen exactly as it was.
- **Live readings never touch the disk.** `AssessStore.setLive` writes memory and broadcasts;
  `set()` (whole-file tmp+rename over every run's input snapshot) would run several hundred times per
  run to persist a fact that cannot survive a restart anyway — the constructor fails every `running`
  row on boot, because the run was a child process of the dead daemon. The LAST reading is persisted
  by the `set()` that settles the run, where it becomes the record of what it looked at.
- **The throttle has a TRAILING EDGE.** A reading goes out at most every `ASSESS_PROGRESS_MS`
  (1.5 s), because every push is a broadcast to every connected phone and a repo read fires tool
  calls faster than anyone can read them. Pushing only when a chunk arrives late enough, though,
  withholds every step folded inside the window until the NEXT chunk — and the step most worth
  watching is exactly the one with no chunk behind it: at t=0.4 s the run folds `Bash npm test`, the
  command runs for four minutes printing nothing, and the phone shows the step BEFORE it as what the
  run is doing while `assessWatch` counts the quiet age off that older step's `at`. Both halves of
  the reading are then false and nothing on the screen says so. So a throttled reading arms one timer
  for the rest of the window; it is cleared on every push and when the run answers, because this
  daemon outlives every run and a timer holding a finished one is a leak with a `setLive` on the end
  of it. There is no "has it any steps yet" gate either — the `system/init` event carries the MODEL
  and no step, and which model is about to spend twenty minutes is worth arriving before the first
  tool call rather than never. "Identical object ⇒ nothing to push" is what makes a stream of noise
  free: `foldAssessEvent` returns the very object it was given, so the comparison is identity.
- **The stream is why the run is spawned rather than `execFile`d — for EVERY run, watched or not.**
  `sidecar.ts` grew `onOut` for this: `execFile` buffers all of stdout and kills the child the moment
  it passes `maxBuffer`, and a stream-json run prints every tool result it takes. `runClaude`
  therefore passes `onOut` unconditionally and `onProgress` only decides whether the readings go
  anywhere — the gate used to be "watched ⇒ streamed", which left a caller that simply did not want
  readings putting a stream-json run through an 8 MB buffer and getting killed for succeeding loudly,
  reported as "the assessment wrote no file". The watched branch keeps only the tail
  (`ASSESS_KEEP_BYTES`), which is where the envelope and any usage-limit notice are. `resultText`
  searches lines from the END and still reads the single-object envelope, which is what the unwatched
  callers print.
- **The limit detector is handed the PARSED result text.** It is not true that `detectHeadlessLimit`
  needed no change: `limit.ts`'s `envelopeResult` is a whole-document `JSON.parse` of stdout, written
  for `--output-format json`, and on NDJSON it throws by construction and contributes `""`. Detection
  survived the format change only on the raw-text regex backstop — i.e. on the banner happening to
  sit inside the result line where the JSON escaping leaves it readable, which is luck rather than a
  contract. `limit.ts` is the heuristics layer with its own skill and its own rules, so the fix is on
  this side: `assess.ts` calls the detector with `resultText`'s parsed text when it found one,
  followed by the raw tail so nothing detectable today stops being detectable (a notice can also
  arrive on a line that is not the envelope).
- **A timeout ANSWERS, and the answer is final.** The streamed branch resolves at the deadline with
  what was printed by then and chases the process separately (SIGTERM, then SIGKILL), because `close`
  waits for every pipe and a killed process's own children can hold one open — while the intent row
  says `running` until the promise settles. Both signals go to the process GROUP (`spawn` with
  `detached`, `process.kill(-pid, …)`): `claude -p` is a shell away from every tool it runs, so a
  signal aimed at the direct child leaves the grandchild alive — `sidecarstream.test.mjs`'s timeout
  case took 30.5 s of every `npm run test:host` waiting for a `sleep 30` behind a killed `sh`, and in
  the daemon an orphaned `claude` that outlives SIGTERM can write `.waterplane/assess-out.json` AFTER the
  next run's `rmSync`, which is the stale-output-file failure this whole file is built around
  preventing. And nothing is handed over once the promise has answered: `sidecar.ts` drops late
  chunks (one guard covering both the callback and the retained tail, so "what was returned" and
  "what was kept" cannot describe different runs) and `assess.ts` says the same thing on its own side,
  because the cost of being wrong is a `setLive` on a row the executor has already settled — memory
  out of step with the disk until the next `set()` on any run persists the divergence.
- **The plan document is VERSIONED.** `AssessRun.planMtime` is `.waterplane/plan.md`'s mtime at the moment
  the run settled, recorded beside `planPath`. The contract names ONE path and every run rewrites it,
  so a reader caching documents by `(repo, path, mtime)` had one key for every plan the repo ever
  produced and *read the plan* could open this morning's document under Tuesday's verdicts —
  `spendTurn`'s failure (evidence belonging to somebody else) on a screen approved with one tap. A
  stat that throws leaves the field ABSENT rather than 0: a zero is a version that says
  "unversioned", which two different documents would share.

`packages/host/test/assessprogress.test.mjs` (the fold and the envelope) ·
`packages/host/test/sidecarstream.test.mjs` (the spawn branch, against a real child process through
`WATERPLANE_CLAUDE_BIN`, no account and no network).

### Making a repo waterplane-aware: the `waterplane` skill (`reposkill.ts`, `reposkilltext.ts`)

The agent that needs to know what waterplane does for a repo is the `claude` process running IN that
repo. Before this, a driven repo learned only what the `## waterplane conventions` CLAUDE.md block said
(inbox and outbox, written once, never updated). Builds, the artifact collection, autopull and the frame (a
phone reader, often away, answers on the person's behalf, resumes at a limit reset, unattended
prompts, no interactive programs, secrets set from the phone) were told to nobody.

- **Handed to every spawned `claude` via `--plugin-dir`**, never written into a repo. The skill is
  generated from `reposkilltext.ts` into `<config dir>/claude-plugin/` (beside the host's own
  `.env`), rewritten only when its text or the port changes, and `backends/claude.ts` passes that dir
  on every launch (pinned in `backendargs.test.mjs`). One copy, always today's, and only in the
  sessions it describes.
- **Why not a file in each repo** — it was one, for an afternoon: keeping N copies true needed a hash
  stamp, a stale-copy checklist finding, a one-tap update, and a confirm-gated replace that rescued
  edited copies. All of that existed only to fight the copies.
- **Not a waterplane plugin.** A plugin (`plugin.ts`, [plugins.md](../plugins.md)) extends waterplane; this is the
  core telling a repo what it offers. Plugins have no way to add to it.
- **It must grow with waterplane.** `tools/reposkill.test.mjs` fails when the host reads a per-repo
  `.waterplane/` file the text never names, unless excused with a reason. A capability with no file (a new
  loopback route an agent may call) still needs its author to remember — the `host-machine`
  skill says so.

### `nameTab()` — the four words a session tab wears

The phone's tab strip (`web/SessionTabsBar.tsx`) needs a name short enough to read at a quarter of a
phone's width. `title` is `<repo> · <branch>`, which is the same string on every tab of one repo, and
the row is told apart by its own field (`SessionInfo.tabTitle`) and its own call.

**The per-turn AI summary (`summarize()`, `SessionInfo.summary`) is gone** (user decision,
2026-10-01): it was the biggest unattended cost in the daemon, one call per turn-end per session. The
tab name is now the only call of its kind, and **its ONLY input is the session's FIRST PROMPT**
(`history[0].text`, ≤1000 chars, `record.ts`'s `firstPromptOf`) — never the screen, never a summary,
never a later prompt or output.

It is the cheapest call in the daemon by construction. Same model and the same three flags as the
summary had, so it inherits every measurement there (`--setting-sources user --tools ""`, its own
system prompt; 83k tokens → 1.9k), and it asks for no thinking: naming four words off one prompt is
a compression, not a decision. The automatic pass fires on the first `idle` event after a prompt
exists and `tabTitle` is absent (`sessions.nameTab`, `server/sessionEvents.ts`); `s.nameAsked` keeps
a refusal from being re-bought every turn of the same process. **Four and not three** because the tab is not the only
place these words are read — the session screen shows them in full when you open it, where a fourth
word is the difference between a category and a description, and the tab clips to its own width
either way.

**Once per session, ever.** The gate is `info.tabTitle` being absent, not a clock. A refresh would be
wrong twice over — it would turn a one-off into a per-turn call, and, worse, a tab that renames
itself as the conversation moves is a tab whose position cannot be learned, which is the only thing a
tab strip is for. The persisted copy matters: it
rides `<STATE_DIR>/summaries/<id>.json` as `{tab}` (older files also carry `text`/`len`, ignored on
read), and losing it across a restart would rename every
tab on the strip at once rather than merely re-spend a call.

**It refuses rather than guesses.** A model that answers `(none)`, or with prose, or with a
truncation mark, leaves the field ABSENT and the tab wears the repo and branch it has everywhere
else — `cleanTabTitle` in `shared/naming.ts` is that rule, node-tested, and the stored value is read
back through it too (a file written by an older build has no tab; one hand-edited to a paragraph must
not become a tab as wide as the strip). CLAUDE.md's heuristics rule, applied to the one string a
person taps.

### `sidecar.ts` — where an unattended completion is bought

Four things in this daemon spend tokens with nobody watching: the tab name
(`sessions/record.ts`'s `nameTab`; it was the per-turn summary until 2026-10-01), the assessment (`assess.ts`), the two reviewers (`review.ts`) and the
naming pass (`naming.ts`) — the last added after
this file existed, which is the point of it having an engine axis at all. Two of the four (the tab name and naming) are
toolless BY CONTRACT and may therefore take the local engine; the two that read a repo refuse it in
words. The first three had each grown their own `execFile(claude, ["-p", …])`, and the striking thing about the set is how
unequal it is. The assessment fires when a person taps it. A review fires when a person asks for a
verdict. The summary fires **once per turn-end per session**, on every open session, for as long as
anybody is working — it is the only call in this app whose cost is multiplied by how much the repo
is being used. It was already the cheapest call that could do its job (`--setting-sources user
--tools ""` and its own system prompt: 83k tokens → 1.9k, the 45x measured in `sessions.ts`), and
that is as far as flags can take it. The next question is not "how few tokens" but "whose tokens".

So this module is an **engine axis**, and nothing else. It does not decide when anything runs, what
a result means, or whether to write it down — `assess.ts` keeps its file-both-ways contract,
`review.ts` keeps its verdict JSON, `nameTab` keeps its once-ever gate and its persistence. All
that moves here is HOW the completion is obtained.

**Two engines.** `claude-p` is today's behaviour moved rather than rewritten: same argv, same
timeouts, same `--output-format json` envelope, same `detectHeadlessLimit` read. It is the default
for every task, so a host with no new environment variables set does exactly what it did before this
file existed — that is the whole safety argument for the change. `openai-compat` is one POST to
`{baseURL}/chat/completions` against a local server (ollama, llama.cpp, vLLM), **with no tools**.

**Why the local engine is not offered to everything.** A completion with no tools can only answer
from what is in its prompt. That is a perfect fit for the summary, whose contract already forbids
tools — it runs `--tools ""` precisely because the transcript is IN the prompt and there is nothing
to go and read; and for the
naming pass, which is handed the items' own words and asked what to CALL them. It is a category
error for the assessment and the reviewers, which exist to read a repo and write files. A task that needs tools therefore REFUSES the toolless engine in a sentence
naming the variable, rather than running it and reporting a judgement made without looking at the
code. Nothing falls back to claude either, there or on a malformed spec: a person who routed a task
at a local model did it to stop spending Anthropic tokens, and quietly spending them anyway is the
one outcome that defeats the only reason the knob exists.

**The routing grammar, and why it is not the obvious one.** `.env.example` is authoritative;
`parseSidecarSpec` implements it. The natural spelling — `openai-compat:<baseURL>:<model>` — is
ambiguous against real values, because both halves carry colons: the URL has a scheme and a port
(`http://localhost:11434/v1`) and the model has a tag (`gemma4:e4b`). There is no colon a splitter
can point at and be right. So the exact form separates them with a pipe, which cannot appear
unescaped in a URL and does not appear in a model tag. The colon form is still accepted because it
is what a person will type, but only in the shape where it is decidable: the URL must have a path,
and the split is the first colon after that path begins. `http://localhost:11434/v1:gemma4:e4b`
reads correctly; `http://localhost:11434:gemma4` is refused, because it could equally be a port or a
model and guessing is how a summary silently goes to a server that does not exist.

**What a local model is allowed to be believed about.** Measured on this desktop: `gemma4:e4b`
honours the one-sentence contract cleanly (24 completion tokens, no preamble, ~6.5 s warm for a full
session transcript). A REASONING model is a trap — one spent 421 of its 451 tokens on
`reasoning_content` and returned an **empty** `content`. Two rules come out of that. The completion
budget is generous (`WATERPLANE_SIDECAR_MAX_TOKENS`, 2048), because a tight one is spent entirely on
thinking and produces nothing at all; and the thinking is never read as the answer —
`reasoning_content` / `reasoning` / `thinking` are not looked at, and an inline `<think>…</think>`
block is stripped out of `content`, unclosed ones (the response that ran out of budget mid-thought)
included. What is left after that may be empty, and empty is a correct answer: it is the "" that
`summarize()` already treats as "leave the row alone". Every other failure — refused route, dead
socket, non-2xx, half-written body — lands on the same "". A stale summary costs nothing; an
invented one is a sentence a person reads about a session they are NOT looking at, and there is no
way to tell it apart from a true one afterwards.

**The timeout is not a guess.** ollama unloads an idle model, so the first call after a quiet spell
pays a cold load (~15 s measured here) before it emits a token. The default is 120 s, because the
cost of waiting is nothing — this call is advisory, runs off a turn boundary and blocks no session —
while a tight timeout would make the local engine look broken exactly when it is doing the thing it
was configured to do.

**No phrase matching for the local engine.** `detectHeadlessLimit` reads an ACCOUNT-level block out
of a `claude -p` envelope. A local model has no account and no such block, so running the detector
over its prose could only ever produce a false positive on a model that happened to paraphrase one.
It runs on the claude engine only.

**`runNameTask` keeps every flag `summarize()` has, and adds one.** CLAUDE.md's
standing rule is that a new unattended `claude -p` starts from the summary's flags and justifies
every one it DROPS. This one drops none — `-p --output-format json`, `--model`, `--setting-sources
user`, `--tools ""`, `--system-prompt` — and adds `--thinking disabled` for the measurement recorded
in a comment in `sidecar/sidecarname.ts` (thinking on: $0.0067–$0.025, 13–36 s, 1,044–3,371 thinking tokens; `--effort low` $0.0155, 28 s; the flag $0.0014, 2.8 s, 0 thinking tokens), which applies here more strongly: titling a sentence is not a problem thinking
improves, and thinking is the whole of what a pass like this costs. `maxBuffer` is
1 MiB, since the contract is one small JSON object; the limit detector is asked FIRST, because an
account block's envelope parses and its `result` is a quota banner. The one thing it does NOT copy
is `tidy()` — the summary's whitespace squash and 240-char clip would turn a JSON document into
something `JSON.parse` refuses.

**The local swap guard** (`localslot.ts` `localSwapGuard`, called in `sidecaropenai.ts` before the
fetch). Sidecar calls never count against the local-session cap — they are seconds long — but one
aimed at the SAME runner (host:port) as a local coding turn that is working on a DIFFERENT model is
skipped with one `sayOnce` and the `""` every caller already reads as "no answer": Ollama would
evict the coding model to load the summary's, and the turn pays a full reload for a tab name. Same
model, or nothing local working ⇒ the call goes.

Pinned by `packages/host/test/sidecar.test.mjs` (the spec parser including a model tag with a colon,
the four ways a `/chat/completions` body can be worthless, that the claude engine still unwraps
its envelope and still yields nothing on an account block, and that every task's routing variable is
spelled exactly once) and by `scripts/e2e-sidecar.mjs` and `scripts/e2e-naming.mjs`, which each run
a real daemon against a ten-line Node stub speaking `/chat/completions` — so CI needs no
ollama, no model download and no GPU.

### `api.askModel` — a plugin's cheap one-shot completion (`plugins/pluginask.ts`, plugin API 2.22)

A plugin that needs a short answer from a model (turn a sentence into a JSON object, say) asks the host
rather than shipping its own client, so the call keeps the rules every unattended spend here keeps.
It is `runCompletionTask` in `sidecar/sidecartasks.ts`: `runSummaryTask`'s routing knob (`summary`) and
argv, none dropped, plus `--thinking disabled` (the `sidecarname.ts` measurement). It differs in two
ways, both because the answer is DATA: the text is trimmed and capped (`maxChars`, default 4000, at most
16000), never squashed by `tidy()`, which would break a JSON answer; and every failure is a sentence
(halt, refused route, account block, an errored envelope, a timeout, an empty answer) instead of the
`""` the tab-name callers read as "leave it alone", because a person is usually waiting on the result.
The CLI's own error text is not handed on.

`pluginask.ts` refuses empty or oversized input and a halt BEFORE spending, runs in a private folder
under the OS temp dir so no repo's CLAUDE.md rides along, meters each answered call as
`kind: "plugin:<id>"` (input = input + cache tokens), never logs the words, and never rejects. A plugin
switched off gets a sentence. It decides nothing: what the answer means is the plugin's. Pinned by
`packages/host/test/pluginaskmodel.test.mjs`.

**A model on this desktop (2.24, `sidecar/sidecarlocal.ts`).** `askModel({ local: { baseURL, model } })` asks a
model server on a loopback address instead. A person picks that so their words stay on the desktop, so nothing
here ever falls back to Claude: a malformed `local` is refused, not ignored. It is not `chatCompletion` with a
flag, because that one is unattended and answers "" for everything. Ollama is asked over its own `/api/chat`:
its OpenAI route has no field for the context window, and its default window grows with the machine's memory, so
a one-page summary could load a model with many GB of empty context. The window is sized to the question and
stops at 32k; a model already loaded keeps a window that is large enough, since another size reloads it under
whoever uses it. **The session's own assistant (2.25).** `askModel({ sessionId })` asks what that session runs on, by
its backend's `oneShot` route: `claude` goes the summary route, `claude-local` its Ollama, `claude-endpoint` a
`claude -p` with that endpoint's environment and key helper. A backend without one (a shell, a plugin's) is refused in
words, never sent to Claude instead. A call to another server drops every `ANTHROPIC_*` and `CLAUDE_CODE_USE_*` of
the daemon's own (`elsewhereEnv`): a provider switch beats the base URL, and a gateway header is a secret. `goes` and
`passesOn` in the answer say when "Claude" is not the login and when a loopback address may only be a gateway. `modelInfo()` says who answers when no `local` is named (with a session id: who
answers for it), so a plugin can tell a person where
their words go also on a desktop whose `WATERPLANE_SIDECAR_SUMMARY` names a server. Pinned by
`packages/host/test/sidecarlocal.test.mjs`.

### Smart pick — removed 2026-10-16

An opt-in, per-repo, unattended `claude -p` pass used to run right before a backlog item fired and
pick, merge or re-sort the repo's waiting items. It was removed after ~26 real passes produced 0
merges and 2 reorders — the cost and the pre-fire hold bought nothing a person wanted.

What survived: `handOrdered` is still the "placed by you" mark a drag (or a pinned assessment rank)
leaves, and nothing re-sorts rows automatically any more. The intent ladder keeps ONE microtask yield
(`await Promise.resolve()`) before each `go` claim, with the busy facts re-read and the ladder
re-asked (monotonic) after it — a kick runs the pass synchronously only that far, so a synchronous
batch of writes lands before any claim (~30 host tests pin that batching). The sidecar's measured
argv lives in `sidecar/sidecarname.ts` `runTextTask` (used by `runNameTask`/`runCommitTask`), with
the `--thinking disabled` measurement table as a comment there; `parseLoose` lives in
`assess/hassutil.ts`; `imagePaths`/`transportPaths` moved to `shared/itempaths.ts`.
`backlog-config.json`'s `smartPick` key is ignored on read and dropped on the next write;
`<state dir>/smartpick.json` is left inert on disk. `PROTOCOL_VERSION` is unchanged.

### `naming.ts` — what an untitled backlog row is called

A backlog row shows the first line of whatever somebody typed into it. That is honest and it does
not scan: forty rows of *"I keep losing the scroll position when I rotate the phone and come back
to the…"* is a list a person reads by reading, which on a phone means not reading it at all.
`packages/host/src/naming.ts` is one tap that buys the cheapest completion in this daemon —
toolless, no repo read, no git — and writes a three-to-eight-word headline and one of four kinds
onto the rows that have none. `@waterplane/shared`'s `naming.ts` is the vocabulary and every cleaning
rule; this file is everything that touches the world.

#### The rule the whole file is arranged around

**A name a PERSON typed is never replaced.** A headline is the only string in this app that a model
writes FOR somebody, over words they wrote themselves, in the place they look first — which makes
it the one string that can quietly stand in for their own writing. So the rule is enforced three
times over, and the repetition is deliberate:

- `IntentManager.name(id, n, by)` writes each half only where that field's `*By` is not `hand`, and
  returns **what it actually wrote**, per half. It is its own verb rather than two more fields on
  `edit()` precisely because the posture is the opposite one — `edit()` writes whatever it is given
  and stamps `hand` — and one function that sometimes overwrites and sometimes refuses, switched by
  an argument, is one function a caller will one day pass the wrong argument to.
- `buildNamingInput` does not even put a field a person has written in front of the model — and
  **a typed `label` counts as a title**, by `itemHeadline`'s own test (`typedName(label, text, 40)`).
  It did not, and the host and the phone therefore disagreed about what "needs a title" means: the
  display rule says a typed label beats a headline ALWAYS, so a headline bought for such a row is a
  headline nothing will ever show. With the phone's own `ids` the two agreed by accident — the cut
  was computed under the display rule — but `ids: []`, or a cut a moment out of date, spent real
  money on rows that were already named. A label that is merely the row's own first 40 characters is
  the DERIVATION this app writes itself, not a name, which is exactly what `typedName` is for.
- The finishing sentence SAYS how many fields were left alone (`N kept the name you typed`). A
  silent refusal looks identical to a model that said nothing, and this is the only place the rule
  is visible to the person it protects.

**The two halves are decided separately**, everywhere. A row whose title somebody typed and whose
kind nobody ever set is the ordinary case, and a rule that refused the whole row on one `hand` field
would leave that kind unset for ever while reporting the row as named.

**And `""` clears the value AND the author.** `backlog.update {headline: ""}` reaches
`IntentManager.edit`, which drops both, because absent means *nobody has said* — which is exactly
what clearing a title you dislike has to mean. Keeping `headlineBy: "hand"` on an emptied headline
would produce a row no machine may ever name, for ever, with nothing on any screen explaining why
it is the only untitled one in the list. A non-empty title the cleaner REFUSES (one that is merely
the opening words of the prompt under it) writes nothing at all and leaves what was there: refusing
is not clearing, and a tap meant to rename a row must never be the tap that un-names it.

**…and a refusal is SAID.** `edit()` used to answer a bare `true` here — `ok` meant "is there such a
row" — so a title the cleaner would not write was dropped in total silence: the phone closed its
editor, the row went on showing the old title, and the words somebody had just typed were gone with
nothing anywhere about it. *Never overwrite typed words with words nobody typed* has a quieter twin,
and that was it. `edit()` now returns `{ ok, refused? }`, `backlog.update` carries the sentence back,
and the route toasts it as `backlog: …` — the shape `intent.requeue` already had. It is NOT a failed
op: the rest of the patch landed, and what is reported is the one half that did not. The sentences
themselves are `headlineRefusedText`/`categoryRefusedText` in `@waterplane/shared`'s `naming.ts`, beside
the rules that refuse and with a node test, because a sentence assembled at a call site is a sentence
that can only be checked by driving a phone.

The rule that refuses also got narrower, and that was the other half of the same defect —
see [`naming.ts` under `packages/shared`](shared.md#packagesshared): the truncation test borrowed
`typedName`'s two-way comparison, which refused, for any prompt under 40 characters, every title
that opened with the whole prompt. Text `dark mode`, title `dark mode toggle for settings`: dropped,
silently. It is one-directional now (`text.startsWith(headline)`), which is the only direction that
means *this is a truncation of the item*.

#### Batches, and why the words go in WHOLE

`NAME_BATCH_ITEMS` (20) and `NAME_BATCH_CHARS` (40k) cut a repo into calls; the count is the cheap
bound and the characters are the honest one. Nothing is ever CLIPPED to make an item fit — an item
over the budget takes a batch of its own, at full length.

That is a deliberate choice (the removed smart pick clipped and marked the clip; a clipped item can
still be sorted, but a title is not like that). The half of a prompt a clip keeps is precisely the half this app already shows on the row, so
a title written from it can only ever be the truncation `cleanHeadline` refuses — money spent to
produce a drop and a note.

The batches run SEQUENTIALLY. The point of a batch is that one call is small, and three at once is
one large call with extra sockets; it is also what makes the account block mean something, since the
first batch to come back `limited` stops the rest instead of four more calls being spent finding out
the same thing.

#### One pass per repo, and the transient that says so

`NamingManager.running` is a `Map<repoDir, Set<id>>` and it is **transient exactly as `waiting` is**
— memory only, gone with a restart, riding `backlog.list` as `naming`. It means *right now*, never
*this row is locked*: nothing is held while a pass thinks, the backlog stays entirely usable, and
`name()` re-reads the live row before it writes, so a title a person types in that window is `hand`
by the time the answer lands and is refused by the ordinary rule.

Both refusals are SENTENCES rather than silences, and they are different facts a person needs told
apart: *a naming pass is already running for this repo* (two passes over one list write two titles
onto the same rows in an order nobody chose — `startAssessment`'s rule narrowed to one field) and
*nothing here needs a title*. The release is in a `finally`, because a throw that left a repo
holding a pass nothing will ever release would make the first refusal permanent until a restart.

#### Everything else

`NAME_MODEL` is `WATERPLANE_NAME_MODEL` (haiku). `NAME_SYSTEM` is pinned and its last line is
*answer straight away*, for the measured reason: the cost of a
pass like this is thinking, not input. There is deliberately no timeout knob — nothing is HELD behind this call, so the sidecar's generous default is right and a second
variable would be one nobody has a reason to turn.

`parseNamingText` is `assess/hassutil.ts`'s `parseLoose` with one difference: a bare ARRAY is accepted.
An array of of `{id, headline}` is
unambiguous, and every entry still has to name an id that was in the batch before anything is
written.

Every failure is the empty result, the way every other `sidecar.ts` caller treats one: a refused
route, a dead server, an account block, an answer nothing parses out of, a runner that throws. The
cost of that is exactly what it is elsewhere — the rows go on being called what they were already
called, which is their own first line. `namingSentence` is a pure function with its own test for the
same reason as any outcome string: it is the whole of what a person sees of this
feature, and a string assembled inside an async method can only be checked by running a pass.

#### The ack is not the pass

`backlog.name` is `durable: true` and the handler AWAITED `naming.start()`. Do the arithmetic: a pass
is up to ten SEQUENTIAL batches at up to `NAME_TIMEOUT_MS` (120 s) each, against the phone's
`OP_ACK_TIMEOUT_MS` of 20 s and `MAX_SEND_ATTEMPTS` of 8. So a pass that was working perfectly was
re-sent eight times — every one of them correctly suppressed by `opsInFlight`, so the host was never
in danger and nothing was bought twice — then shown on the phone as FAILED while it was still
running, after which the host sent up to eight acks for it.

`NamingManager.begin()` is the split, and it is `startAssessment`'s shape: everything that can answer
a person NOW answers now — one already running, nothing here to title — and the pass itself comes
back as a promise the route does not await. The ack carries `namingStartedNote(rows)`, which says the
NUMBER, because that is the one fact the tap does not already carry; the pass's own sentence arrives
as the toast it always was, whenever it lands, and `send` is a no-op on a socket that has closed by
then (the titles are on disk either way, which is what the tap was for). The rows ride `backlog.list`
as the `naming` transient in the meantime, which is what the list shows while it thinks. `start()`
survives as `begin()` in one line, for the tests and anything that genuinely wants to wait.

The wire is `backlog.name` (`contain`ed on the directory, `durable` because the op SPENDS a
completion and a queued phone re-sending it would buy the same titles twice), `backlog.update`'s
`headline`/`category`, and the four fields on `BacklogItem`. The AUTHORS cross the wire beside the
values because `itemHeadline` decides which string a row shows and the author decides whether the
row may be re-titled — a DTO carrying one without the other would make the phone guess at both.
`intent.post` forces any name off the wire to `hand`: a client may bring a title, never a claim
about who wrote it, for `post()`'s reason one field later — not "a client would not do that" but
"a client cannot say that".

`packages/host/test/naming.test.mjs` (the input's four filters, a typed `label` counting as a title,
both batch cuts, the whole-words rule, `edit`'s stamp, its clear and its spoken refusal, `name`'s
per-half refusal, `begin()` answering while the pass is still in flight, the manager's two refusals
and its sentences) · `scripts/e2e-naming.mjs` (a real daemon against `e2e-sidecar.mjs`'s ten-line stub: the
titles land with their authors on the phone's own list, a row the model omitted stays ABSENT, a
hand-named row is untouched and still takes its kind, a second pass is refused mid-flight, and a
misconfigured route writes nothing and says which variable is wrong).

## `commitmsg.ts` — the commit message the phone asks the desktop to draft

### It is the summary's call wearing a different prompt

Reported as two halves of one ask: *"we have a functionality already that makes
a cheap call without thinking to generate the conversation title. Add a button I
can press to generate this. Use the same mechanism also to generate a commit
comment for the git feature."*

So it is the same mechanism, deliberately and to the letter. `runCommitTask` is
`runNameTask` — literally the same function behind a second routing knob — which
means the argv is `summarize()`'s four measured flags plus `--thinking
disabled`, and CLAUDE.md's rule about a new unattended `claude -p` (start from
those flags, justify every one you drop) is satisfied by dropping none. What a
second hand-written `spawn` would have cost is not hypothetical: the flags in
this daemon are worth 45× on the summary alone, and a copy is how one of them
quietly stops being true.

Except that this call is not unattended. Nothing fires it on a turn boundary, a
tick or a schedule; there is one caller and it is a button. That is also why it
has a timeout knob when the naming pass deliberately has none — somebody is
looking at the button they just tapped.

### Why the recent subjects are in the prompt

`--setting-sources user` drops the project's own `CLAUDE.md`, which is where a
repo's commit style would be written down — 12k characters of it here, to answer
"how does this repo word a commit". Ten subject lines off `git log --format=%s`
are ~400 characters and say the same thing by example. That is the cheap half of
the trade, and it is what lets the flag stay.

### `gitPendingDiff`, and why not `gitReviewDiff`

The diff has to be the one `Commit all` would record: tracked changes against
HEAD, plus the untracked names `git add -A` sweeps in. `gitReviewDiff` diffs
against **main**, which on a feature branch carries work that is already
committed — perfect evidence for a reviewer and the worst possible input for a
message about what is being committed now. Untracked files arrive as NAMES and
never as contents, and the prompt says so, so the model cannot describe a file
it was never shown.

### Two refusals that are the whole point

**A trailer never travels.** These models reproduce `Co-Authored-By:` and a
"generated with" line unasked. On a commit a *person* is making from their
phone, both are false claims about who wrote the change, so
`shared/naming.ts`'s `cleanCommitMessage` drops them — silently, because the
message around them is usually fine and a refusal would read as the call having
failed. The subject cap is the opposite: a refusal, not a clip. A subject is the
one line `git log` shows everybody for ever, and cutting one mid-thought writes
a sentence nobody wrote.

**Typed words are never overwritten.** An empty commit box takes the suggestion
straight away; a box with anything in it gets the draft offered *above* it with
*Use this one* / *Keep mine*. That box is the last copy of those words — there
is no listing and no undo behind it — and seeding over a draft is a delete
(CLAUDE.md's rule, `seedSheetDraft`'s reason). Every other failure is a
sentence under the form: a tap that spends a call and says nothing is what the
whole path is written around.

## `explainjob.ts` + `routes/apigitspend.ts` — Explain as a job, not a held request

The Review sheet's Explain (`changebrief.ts`) fetches and then runs a sonnet pass
over two diffs: a minute or two. As a held POST it was tied to the screen —
leaving lost the answer, and coming back offered a blank form whose only verb
was to pay again (R-git-029). It now has the push's shape (`git.ts` `startPush`):

- **Start or JOIN, per worktree.** A second tap, another tab or another device
  joins the run in flight; nothing ever buys a second call for the same ask.
- **The last finished brief persists** (`<STATE_DIR>/explains.json`, newest 50
  worktrees). The reopened sheet shows it with its age — after a restart too. A
  run a restart cut is gone, and the phone says so rather than spinning: its
  poll sees no run, or one with another `startedAt`.
- **The end is told once**, to the sink `main.ts` installs: `gitnotify.ts`
  `reportExplainOutcome` posts an information notification (`git` kind, tag
  `git-<repo>-explain`, so a newer one replaces it in the tray) whose
  `open.verb: "explain"` lands on the Explain view, not the Review sheet above it
  (`web/gitLanding.ts`, a one-shot so the nav API keeps one argument). A brief
  that could not be written is information too — its reason, not a failure
  anyone must handle.
- **Wire.** `POST git/explain` with `{ background: true }` answers the
  `GitExplainState` at once; `GET git/explain` reads it. Without the flag (a
  bundle from before the job) the request is still held and answers the brief.
  Both spending routes — this and the commit-message draft — live in
  `routes/apigitspend.ts`, cut from `apirepowork.ts` for its 500-line cap.

## `sessions.nameNow()` — naming a conversation because somebody asked

`nameTab` fires once per session ever, off the first prompt, and
that gate is a feature rather than a saving: a tab that renames itself as the
conversation moves is a tab whose position cannot be learned, which is the whole
reason the strip exists.

`nameNow` is the other half of the same rule, not a hole in it. The moment is a
person's, so the rename is one they will not be surprised by and the cost is one
they chose. It is ONE cheap toolless call, with no summary call before it (there
is no summary any more). With no prompt sent yet it answers "no prompt has been
sent to this session yet".

Its input is the first prompt PLUS the last `RENAME_RECENT_PROMPTS` (4) later
prompts, each clipped to `RENAME_RECENT_CHARS`, typed slash commands left out
(`recentPromptsOf`, worded by `RENAME_PROMPT`: recent weigh most). It used to be
the first prompt alone, the automatic pass's input — and that was the one input
that cannot answer the tap: a person asks because the opening prompt's name went
stale, and a session opened on "continue" or a bare command came back "(none)"
every time, however much work followed. Still prompts only, never the screen or
output; ~3k characters at most.

`s.naming` is held across the call, so the automatic pass cannot start a second
naming behind this one and land after it. Every failure answers a sentence and
leaves the existing name exactly where it was: absent is this field's shipped
state, and a wrong title is the version of *degrade to a wrong number* that a
person taps.

## `prompts.ts` — customising the unattended prompts without editing core

A fork that wants its own wording for the daemon's unattended model calls drops a file in
`<config dir>/prompts/<name>.md` (the dir `secrets.ts` and the `.env` load use — `~/.config/waterplane/`,
or `<PREFIX>CONFIG_DIR`). `promptText(name, fallback)` returns the file when it holds anything, else the
pinned default, which stays byte for byte what ships. Names: `commit-message` (`commitmsg.ts` system
prompt), `change-brief` (`changebrief.ts` system prompt — the Review sheet's Explain), `tab-name` (`naming.ts`, the backlog-row headline pass — the name predates the session tab's),
`review-check`, `review-check-diff`, `review-validate`,
`review-validate-diff` (`review.ts`: the instruction paragraph above the task), `session-title-system`,
`session-title`, `session-rename` (`sessions/record.ts`: the session tab title's system prompt, its
wording, and the hand-asked rename's wording — the opening/recent-prompt blocks after it are code) and
`assess-guidance` (`assess/hassinput.ts`'s `ASSESS_GUIDANCE`: the verdict vocabulary, the evidence rule
and the pad-note rule; the file names, the interpolated caps and the out-file JSON shape stay in code).
Every one of these routes through `sidecar.ts`, and **an override changes words only**: the engine
route, the model, `--setting-sources user`, `--tools ""`, `--thinking disabled`, the timeouts and the
trust refusal are set by the callers and the sidecar and no file can reach them (CLAUDE.md's
automatic-spenders rule).

- **Read on every call, no cache.** Calls are minutes apart and the file is tiny; a cache needs an mtime
  check to stay honest, which is what the read already is — and an edit lands without a restart.
- **Never throws, never empty.** Absent → default silently; unreadable or empty/whitespace-only → default,
  logged once per name. A name outside `[a-z0-9-]+` is refused (no path walking out of `prompts/`).
- **Only the wording is yours; the contracts stay in code.** The JSON shapes the parsers read
  (`VERDICT_CONTRACT`, `VALIDATE_CONTRACT`, the task and diff blocks) are appended after the override. An
  override of `tab-name` must still say what the pinned text says about the JSON answer,
  and should keep "answer straight away": the cost of those calls is thinking (CLAUDE.md's flags rule).
- `overriddenPrompts()` lists the names currently overridden — the doctor's `overlays` row reads it.

## Moved out of skill `host-spenders` (2026-10-17)

_Verbatim from the skill as of 2026-10-17; the skill is the rule — where this text disagrees, the skill wins._

### `sidecar.ts` — the full bullet before the trim

- `sidecar.ts` + `sidecarroute.ts` + `sidecarclaude.ts` + `sidecartrust.ts` + `sidecaropenai.ts` + `sidecartasks.ts` + `sidecarname.ts` — (`sidecar.ts` is the facade over `sidecar/`: routing, the claude engine and its flags, the folder-trust refusal, the local engine, summary, naming+commit) the ONE place an UNATTENDED completion is bought: engines `claude-p` (today's
  headless call, moved verbatim — envelope, timeouts and `detectHeadlessLimit` unchanged) and
  `openai-compat` (one toolless POST to a local `{baseURL}/chat/completions`). Per-task routing via
  `WATERPLANE_SIDECAR_SUMMARY`/`_ASSESS`/`_REVIEW`/`_NAME`, **every one defaulting to
  claude**. Only a task whose contract ALREADY forbids tools may take the local engine — the
  summary and `naming.ts` by construction (their input is all IN the prompt); assess
  and review READ a repo, so they refuse it **in words naming the variable**, and a malformed spec
  refuses too, never falls back to claude (spending the token is the thing the knob exists to stop).
  **Every failure is the empty result the callers already treat as "no summary / no verdict"** —
  a refused route, a dead server, a non-2xx, a half-written body, or a reasoning model that spent
  its budget thinking and returned an empty `content` (measured: 421 of 451 tokens). Thinking is
  never the answer: `reasoning_content` is not read and `<think>` blocks are stripped. Generous
  `max_tokens` and a 120 s timeout because **ollama cold-loads an idle model**. **No limit phrase
  matching for the local engine** — it has no account. `runNameTask`/`runCommitTask` share `runTextTask`, which carries the measured argv
  (`--thinking disabled` included; the measurement table is a comment in `sidecarname.ts`) and drops none of `runSummaryTask`'s (the tab-name call's).
  **`runToolTask` refuses a folder Claude Code does not trust** (`workspaceTrust`): a tool task keeps
  project settings, and `claude -p` loads a repo's hooks WITHOUT the trust dialog (measured 2.1.289).
  It READS `.claude.json` (`CLAUDE_CONFIG_DIR` honoured — tests point it at a fixture), never writes
  it; folder or any ancestor `true` = trusted, unreadable = refused. Never add a bypass knob.
  `packages/host/test/sidecar.test.mjs`, `scripts/e2e-sidecar.mjs` (a ten-line HTTP stub; CI needs
  no ollama).

### `assess.ts` — the apply and receipt narrative, and the slot-check passage

- `assess.ts` — "of the work still standing, what is still worth doing?" **The contract is a FILE both
  ways.** `claude -p` is the completion signal and error channel, **never the content**.
  `assess-out.json` is **deleted before the run**; **fresh session**; `--permission-mode acceptEdits`.
  **Nothing here decides** — `shared/assess.ts` holds the verdicts. **Applying `still wanted` to a
  FAILED row PUTS IT BACK** (`requeueFailed`, BEFORE the ranks, then ONE `kick()` — a kick per row
  fired row 1 before the ranks or a pick existed); a refusal, and a `settledAt` ≠ the `failedAt` this
  run stamped, are uncounted and never fail the apply. **EVERY run is STREAMED** — unwatched too, or
  `maxBuffer` kills it for succeeding loudly. `AssessProgress` is a READING: live ones memory+socket
  only (`setLive`), the last persists; its throttle has a TRAILING EDGE. A timeout ANSWERS at the
  deadline and kills the process **GROUP** — an orphan outlives `rmSync` and writes a STALE out file.
  **The prompt's naming caps are INTERPOLATED** from `naming.ts`'s constants. Existing rows are
  titled only under `writeNames`, through `intents.name(…, "assess")`, which REFUSES a `hand` field;
  `counts.named` is what was WRITTEN, not offered. A POSTED row is titled whatever the answer was
  (its prompt is the run's own words) and no longer wears a `merge of N: …` label — that was machine
  bookkeeping in `label`, which means "the name a person gave this"; existing rows keep theirs, no
  migration. **A `wanted` PAD NOTE is now OFFERED as a post carrying its own words** — synthesised by
  `cleanAssessment` from the item's own `text` (`AssessNew.fromNote`), never read off the CLI's `new`
  (a `new` repeating a note verbatim is DROPPED), exempt from `MAX_NEW`, and posted with **NO
  `label`** (`from an assessment` over a person's own sentence is a lie `itemHeadline` would show
  above it). Detail says `N filed from the pad` beside `N pad note(s) judged and left on the pad`.
  **The host still never reads or writes `waterplane.pad`** — `fromNote` travels so the PHONE clears the
  note on the receipt, and **the receipt NAMES which ones landed** (`AssessApplyOutcome.filed` →
  `op.ack`'s `filed?: string[]`, remembered in `acks.ts` so a replay says the same). `intents.post`
  refuses on its own (`PENDING_MAX`, an unrunnable draft) and the loop `continue`s, so `ok:true` was
  true of an apply that posted NOTHING — three ticked offers, three notes tombstoned, no row
  anywhere. This is the one pad delete taken on a REMOTE receipt instead of a durable local copy,
  which is why it is the one that loses words. The phone clears `ticked ∩ filed`; **absent means
  this host cannot tell you, so assume nothing was filed**, while `[]` is the opposite claim (it
  can, and nothing was). **Slot check** ([host.md](../host/work.md#the-slot-check--sharedintentslotts-and-the-assessments-conflictsplit)):
  a slot run judges ONLY the caller's ids, each confirmed in `findSlot`'s LIVE slot (else, or <2,
  refused, nothing bought). A split posts both halves (ids hashed from run+sid) on the
  original's trigger, THEN ARCHIVES it, never cancels — refused if a row chains `after` it; any stop
  sets every unstarted half aside; a slot merge sits at its members' lowest seat; a conflict has no apply branch; a merge
  carries `latestClock` of its one-off members or is refused in words; a slot's order is
  `backlogedits.reorder`. The assess argv has NO `--thinking disabled` — unmeasured for a tool run.

### `naming.ts` — the detached pass

- `naming.ts` — what an untitled backlog row is CALLED: one toolless pass (`WATERPLANE_NAME_MODEL`,
  `--thinking disabled`) writing a 3–8 word headline and one of four kinds. **A name a PERSON typed
  is NEVER replaced** — `name()` refuses a `hand` field PER HALF (a hand title still takes a missing
  kind), and a typed `label` IS a title (`itemHeadline`'s own test), so nothing is bought for a row
  the display rule would never show it on. `edit()`'s `""` clears value AND author ("nobody has
  said"); a title the cleaner REFUSES writes nothing and **SAYS so** — dropping typed words in
  silence is the quiet half of the same rule. **Words go in WHOLE** — an over-budget item is a batch
  of ONE: a title off a clip is the truncation `cleanHeadline` refuses. **`begin()` acks, the pass
  runs DETACHED** — 10 batches × 120 s against a 20 s ack deadline is a working pass shown as failed.
  One pass per repo, refusals in WORDS, `running` is TRANSIENT and locks nothing. Every failure is
  the empty result. `naming.test.mjs` · `scripts/e2e-naming.mjs`.

### Second trim pass: clauses with a measured number or a story and no imperative (verbatim)

- `assess.ts` is a 61-line facade
- (`requeueFailed`, BEFORE the ranks, then ONE `kick()` — a kick per row fired row 1 before the ranks or a pick existed)
- `scripts/e2e-sidecar.mjs` (a ten-line HTTP stub; CI needs no ollama)
- `assess/hassstore.ts` (`AssessStore`): the store under the assess executor. `setLive(runId, patch)` keeps live progress (memory + socket only) and silently ignores an unknown run id, because a run that is gone has nothing to be a reading of.

## The lookup probe — `probe.ts`, `sidecar/sidecarprobe.ts` (2026-11-14, R-metrics-071)

The setup panel's one paid instrument: does this desktop's setup (repo CLAUDE.md, skills, memory,
model, CLI) still FIND things, and at what token cost. A seeded draw of 20 questions from the
repo's committed `.waterplane-shared/probe.json` (question, the patterns an answer must match, an
owner who keeps them true) is asked, read-only, of each arm, 3 repeats by default.

**What the pilot set (2026-11-14, usmc, 47-question hard pool, sonnet 5.5 A/A/A + opus 5.5).**
Correctness sat at the ceiling (60/60), so it is a pass/fail GATE (`PROBE_GATE_MIN` 90% per arm,
arms within 10%), never the headline. The headline is tokens and requests at equal correctness,
paired per question on the log scale: pooled per-question repeat log SD ≈ 0.22, so 20 paired
questions resolve about ±15% at 1 repeat and ±8% at 3. Calls are noisier (CV 16% across repeats);
dollars are useless (the cold first run cost 10× the warm ones — the prompt cache decides them),
so the reported spend is kept for the budget only. The arms are interleaved and rotated per
question and repeat (`probeSchedule`) so neither always meets the cold cache. The noise band is the
result's own pooled repeat SD, or the pilot's 0.22 (said) when it has no repeats.

**The seam split.** `probe.ts` names no `claude` flag. The argv, the stream-json reader (requests
counted once per message id, tool inputs kept, tool results never kept), the per-question token
cap and the reason for every dropped `runSummaryTask` flag are `sidecarprobe.ts`'s. A cap hit is an
`AbortSignal` on `HeadlessRequest` — the streamed runner kills the process GROUP and answers at once,
as its timeout does. Another backend is another `runProbeAsk` returning the same `ProbeAsk`; every
result records `backend`, and two backends' results are never compared.

**The scratch worktree.** A detached worktree at the pinned commit under the tmpdir, prefix
`waterplane-probe-`, the pool file deleted from it, removed after; a killed daemon's leftovers are
swept by prefix and path, never by a repo-wide `git worktree prune` (that bug was caught in
`ownbackfill.mjs`). Two facts measured in the pilot make the place right: the CLI maps a worktree to
its repo's MEMORY (so memory is part of the probed setup), and it keys transcripts by cwd, so the
probe's logs land in a project folder named after the scratch path — never the repo's slug or a
`<slug>-…` worktree slug, which is all the agent readings read. `scratchStaysOut` asserts that before
anything is asked. Trust: a tmp folder is not trusted, so `runToolTask` takes `trustOf: repo` — the
scratch checkout's hooks are that repo's own committed files; only this caller passes it.

**Spender rules.** Tap-started only (`POST /api/repos/:id/probe/start`), never scheduled, never fired
by a model marker — and enforced on the host, not only by the button: the start needs a browser
`Origin` and the one-shot `confirm` token `GET probe` minted for the worktree (`confirmgate.ts`,
`PROBE_SCOPE`), consumed only when the run began; a view of a live run mints none. The body carries the estimate the person saw (`accepted`); the start refuses in
words unless it still covers `probeEstimate` now (pilot tokens per question, erring high, priced at
list). The halt gate is asked before each question and the seam's `trackRun` kills one mid-flight;
the run stops at `PROBE_BUDGET_FACTOR` (2) × the estimated tokens. Single-flight per repo.

**Void.** A tool input that reaches outside the scratch worktree (the CLI's own memory directories
excepted — that is the setup working) or names the pool file voids the whole result: it stops, is
stored with `void`, and no figure of it is read. Grep's `pattern` is a regex and is never read as a
place; Glob's literal head is.

**Comparisons.** `models` (two models on one setup, the first use); `baseline` (one arm, kept);
`against` (the baseline's draw, seed, model and repeats now — the fingerprint diff names what moved:
model, CLI, start-context tokens, commit). Person-to-person goes through the export block (P5),
aggregates only. Every result carries the desktop's name and says it is from that desktop
(`probeSourceText`, built on `agentSourceText`, R-metrics-069).
