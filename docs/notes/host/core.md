# Host: a live session

_Split out of `docs/notes/host.md` (index: [host.md](../host.md)); headings and text moved verbatim, relative links one directory deeper. Notes index: [docs/notes/README.md](../README.md)._

## `sessionSearch.ts` — a core lifted out of `SessionManager`

`SessionManager` is 2,500 lines and 56 methods spanning PTY lifecycle, idle tracking, limit
resumption, transcript reading, oracle flags and search. Two pieces of it were pure decisions with a
real argument in them, and neither could be asserted while it lived inside a class that owns
processes.

**`sessionSearch.ts`** holds the scan: a substring walk with context lines and two caps. The caps are
the part worth pinning, and they exist for the LINK rather than for tidiness — a frame carrying every
match of a common word across every open session is precisely the payload a bad tunnel cannot
deliver. The subtle half is that hits stop being COLLECTED at the cap but keep being COUNTED, so the
sheet can say "40 of 300"; a cap that also stopped the counter would make it say "40", which is a
different and false claim. Context lines are there because reading a match in place is the thing the
search sheet exists for — jumping into a terminal on a phone to see the surrounding lines is the
behaviour it replaces. `SessionManager.search()` still decides WHAT to scan (rendered scrollback for
"recent", every recorded turn for "history"); that part genuinely needs the sessions.

The other, `oracleFlags.ts` (`deriveOracleState`, the per-session oracle cap waived while you watch),
went with the oracle when it became a plugin ([plugins.md](../plugins.md)); a cap is the PLUGIN's
policy now, not the core's.


### `deliver.ts`

**A trust box that paints AFTER the words (2026-10-31).** On a loaded machine claude goes quiet
before it paints its folder-trust box, so the first prompt was typed into a screen that then became
the box; the echo was never seen, and the blind Return a hooked session gets (to look for the submit
hook) landed on the box's cursor row — "No, exit" since 2.1.293 — and claude quit (3 of 6 first
prompts on the benchmark, code 0 in 9 s). Now neither that Return nor the miss sweep's Esc (Esc is
"cancel", which also exits) reaches a trust box: `answerLateTrust` (`deliverreturn.ts`) answers it Yes
and returns `retry` — the words provably reached no composer (claude has not booted past the box), so
the queue sends them again. Withholding only the Return was tried first and HUNG the session: with no
conversation log `settle.ts` can never say `absent`, so nothing re-sent. That answer no longer guesses on a half-painted box either:
`1⏎` only beside a drawn "1. Yes" row, otherwise the rows are re-read for 3 s and the delivery
refused with nothing typed. `delivertrust.test.mjs`.

**The bottom of the render is not the bottom of the screen.** `deliver.echo` — *"confirming a prompt
reached the composer"* — sat at roughly 30% misses on this host, just the healthy side of amber, and
was read for months as the price of a phone repainting over a slow tunnel. It was not the probe. A
capture of one failing delivery settles it: the text (`Yes all 3`, a person interjecting into a
working session, well inside `ECHO_WAIT_MS`) was **in the composer**, with the CLI's footer drawn
TWICE and nine rows of streaming turn output sitting underneath the box. The probe found it. The
check then threw the find away, because it accepted a hit only within ~11 rows of the last row of the
render.

The cause is one file over. `render.ts` replays the whole scrollback into a fixed 50-row VT, so
mid-turn a repaint caught half-done TEARS: fresh rows and stale rows both land, and the newest
composer frame ends up with older paint below it. "How far from the bottom" was measuring the tear.
It is a fine yardstick for an idle TUI and meaningless for the one case this app is built around —
typing at an agent that is working.

So the question is structural now: **is the text inside the box the CLI draws to take typing.**
`composer.ts`'s `composerEcho` finds every composer frame on the screen — a `❯` input row with one of
the composer's full-width rules adjacent above, running down to the rule that closes the box — and
asks the ordinary `screenEcho` rules of the frame's own contents, so a wrapped prompt and a collapsed
paste chit are covered without a second rule. `❯` only, never a plain `>`: this CLI renders a past
user turn into the scrollback as `> yes all 3` verbatim, and accepting that row would let a prompt
that ran twenty minutes ago read as one sitting unsent (`prompt.ts` accepts both, correctly, because
it is answering a different question — the constant is shared, the semantics deliberately are not).
Frames are scanned bottom-up, since a torn repaint can leave a stale EMPTY frame below the live one.
It degrades the safe way: **no frame found ⇒ `null`**, and every caller falls back to exactly what it
did before, because a composer we stop recognising must never brick delivery. The render slice
widened from 40 rows to 100 for the same reason the anchor exists — the box is not near the bottom
mid-turn — and it is still ONE render call.

**The wider window is for the ANCHORED rule and for nothing else** (`composer.ts`'s `ROW_WINDOW` vs
`FALLBACK_ROWS`). "Back to the old rule" is only true at the old depth: the fallback places a hit by
counting rows from the bottom, and its slash-completion allowance accepts a hit at ANY height as long
as two squashed rows below it start with `/` — which is how every file path in every tool result
starts. The only thing that ever bounded that branch was that the old code could not see past 40
rows. Handed 100, of which ~50 are scrollback above the viewport, the `before`-check for a re-sent
`/review packages/host/…` finds the EARLIER send sixty rows up (rendered `>/review…`, with
`/Users/…` output rows under it), calls it "already typed, provably ours", types nothing and presses
Return at an empty composer. So the fallback keeps 40 and the anchor keeps 100: the rule that knows
WHERE the box is may look further, the rule that is guessing may not.

**And after our write, the guessing rule waits a moment for the knowing one** (`waitForEcho`,
`FALLBACK_HOLD_MS`, 1 s). The real-CLI smoke on 2.1.304 typed its first prompt just after the trust
box closed: the CLI had cleared the screen and not yet drawn its composer, so the text landed BARE at
the top of an empty grid (no `❯`, no rules), the distance rule read that one row as `exact`, and the
Return followed a proof made on a screen with no composer on it. The frame drew the text 400 ms
later. For a backend whose reader can place its box, a no-box proof is now held up to 1 s for a
framed one; if no frame comes it is still accepted, so a stub or an unrecognised redraw delivers as
before, a second later.

`settle.ts` was narrowing by the same bottom-`depth` slice and its comment already said the two were
"meant to be the same rule"; they now are — **including the window**, which is shared rather than
copied. A tear putting the frame 40–100 rows up was otherwise confirmable by `deliver.ts` and
invisible to the reader asked about it minutes later. Its `seen` gate had to move with it: that gate
gated the structural answer on the narrow tail, so the wider anchored read would have been a no-op
and text inside a box fifty rows up would still have fallen through toward `absent` — the verdict
that sends a prompt a second time. `seen` is the OR of the two readings now and the narrowing still
only ever DOWNGRADES. An interjection the echo window could not confirm settles `composer` instead of
`unknown` when the text sits above streamed output.

**The tear runs both ways, and the second way `newestOnly` guesses wrong.** "Does the composer
ALREADY hold my text" is a claim about the LIVE box, so it is asked of the bottom-most frame that is
holding anything — right when the stale frame is the empty one, wrong when an interjection was just
SUBMITTED and the live box is the empty one at the bottom while a stale frame above it still shows
the words that have gone. Believing the stale frame there means typing nothing and pressing Return at
an empty composer: `unsubmitted` for a prompt that never ran, off a screen that said "provably ours".
Which frame is live cannot be read off a rendered screen, so `composerFramesAmbiguous()` reports that
the screen is not answerable and the delivery takes the branch it already has for "I cannot tell" —
`retry`, provably no side effect, a sentence in the audit row, and no health observation. It is a
predicate rather than a fourth `EchoRule` member on purpose: the three rules are evidence grades that
`echoAmbiguous`, `settle.ts` and the delivery path all switch on, and a member meaning "disregard the
other three" would read as a match at every site that forgot it.

**And the miss path was doing damage, not just filing a bad verdict.** After an unconfirmed echo the
delivery sweeps the composer so a re-fire starts clean — an Esc, then six ctrl-Us. That is right for
an idle session and a weapon against a working one: the Esc **interrupts the running turn** (the
hazard the log-proof ordering above already documents, which ordering alone does not remove — a miss
caused by a misplaced echo arrives here with the turn very much alive), and the ctrl-Us then delete
the interjection that HAD landed, which the sweep re-sends minutes later. So the sweep is suppressed
outright when a hooked session says a turn is active. Nothing is lost by skipping it: text left in a
busy composer is `settle.ts`'s `composer` verdict — one keypress from running, and not `absent`, so
no re-send can stack under it.

**The ambiguous-`before` branch records NO health observation.** When the composer already holds text
this app cannot tell apart from the caller's, the delivery types nothing and answers `retry` with a
sentence — that part is unchanged. What it used to do as well was file a `deliver.echo` miss, and
that is the "was this the right rule" mistake (`shared/clihealth.ts`): nothing had been typed yet, so
no echo of our text was ever owed and the probe did not fail to find it. It refused to credit
somebody else's words to this delivery, which is the rule being right. The shape that triggers it is
a re-send of a prompt whose first attempt is still in the box, i.e. the commonest shape there is, so
counting it pinned the signal amber on a path where nothing is broken.

**A view is not an interjection, and the second Return is what closes it.** Reported with two frames
from the same minute: one showing a delivery stuck at *"Sending… 10s"* with the completion menu open,
the other showing `/usage` followed by the CLI's own **"Settings dialog dismissed"** — with the
session 22 minutes into a turn. *"It looks like some automatic esc command is triggered after I see
the selection screen."* No Esc: there is exactly one in this file and it is already suppressed for a
local command. It was a RETURN, and the cause is two decisions that were each defensible alone.

*The client sent it at all.* `session.input` is delivered `interactive` — "a person typed this, do
not wait for the agent to finish" — which is right for prose and wrong for a command that submits no
prompt and opens a MODAL: over a streaming turn it contests the composer that turn is using and is
dismissed by the next thing that touches the screen. So `isLocalCommand` moved to `@waterplane/shared`
(both ends need the same answer and only the host had it) and the phone now parks one aimed at a BUSY
session — the send queue already had the mechanism and the strip above the composer already says it
is waiting and offers *send now*. An idle session takes it at once, which is every ordinary use.

*And the submit loop pressed twice.* A Return that OPENED a view is invisible for as long as the view
takes to draw, and this one is an ink component behind a control-request. The loop waited ten 150 ms
polls, concluded the press had been swallowed, and pressed again **into the view the first press had
just opened**. The two costs are not symmetric: patience costs latency on a Return that really was
swallowed, impatience destroys the thing the person asked for after it had already worked. So
`LOCAL_MOVE_POLLS` is ~5 s and `LOCAL_SUBMIT_TRIES` is 2, not 3 — a third press never rescued
anything the second did not, and every extra press is another chance to close what the last one
opened.

**The rescue a slash command could never reach.** When the echo does not turn up inside
`ECHO_WAIT_MS`, the delivery asks the conversation log whether the text ran anyway — and for a slash
command that question is unanswerable by construction: the CLI writes those as an envelope the
transcript reader drops (`isSlashText`), so the log is silent whether it ran or not. Measured on this
host, `deliver.echo` misses ~23% of deliveries (a phone repainting over a slow tunnel); an ordinary
prompt is rescued by the log and a local command went straight to `unconfirmed`, the verdict that is
never retried. Reported from a phone as *"/cost — not delivered · typed, but never appeared on
screen"*, with the command plainly sitting in the composer.

The proof that fits is the one the submit branch 60 lines below already rests on for this same class
of command: **the screen moved.** Typing into a composer redraws it; typing nothing does not. It is
allowed to be weaker evidence than an echo because the hazard `unconfirmed` exists to prevent is
absent here — that verdict is never retried because a second attempt could send a PROMPT twice, and a
local command sends nothing to the model at all. Running `/usage` twice opens the usage view twice.
If the text really never landed, the Return falls through to `unsubmitted`, which is a better answer
than `unconfirmed` and equally un-retried. Scoped to `isLocalCommand` and pinned three ways in
`packages/host/test/deliversubmit.test.mjs` — rescued when the screen moves, NOT rescued for an
ordinary prompt, and still `unconfirmed` on a screen that never moves. The caveat is written at the
call site rather than left implicit: **a busy screen reads as moved**, this TUI repainting on its own,
so a genuinely swallowed local command can be upgraded on evidence that would have been there anyway
— the same caveat the submit proof 60 lines below carries, resting on the same fact.

**A rescue is not also a success.** The rescue records a `fallback`, which `shared/clihealth.ts`
counts as a MISS — the primary rule did not answer — and then control left the failed-echo block and
fell through to the unconditional `noteHealth("deliver.echo", "good")` at the end of it. One local
delivery whose echo never appeared therefore wrote a miss AND a success into the same twenty-slot
window: a `good` claiming an echo nobody saw, against the rule this whole subsystem is argued from,
and a rate describing no event at all with the real misses diluted out of it. **It is one observation
per DELIVERY** — the comment three lines above already said so — so the `good` is gated on the echo
actually having been seen. `packages/host/test/deliverecho.test.mjs` asserts the COUNT, not the last
value: a pair like that reads correct from either end on its own.

**`/btw` is not a view, and it still starts no turn.** The two questions this subsystem had been
answering with one list came apart on the one command that is in neither category. `/btw` takes the
composer's words, files them as a note for the agent to read at the end of the turn, clears the box —
and fires no `UserPromptSubmit`. So the hooked path pressed Return five times waiting for a turn that
cannot start, asked the conversation log (silent for a slash command by construction, and for this
one *completely* silent: `transcript.ts` measured `/btw` as writing no envelope and no stdout record
at all, which is why `screenCommandTurns()` has to rebuild it from waterplane's own PTY capture), and filed
the note as **`unsubmitted`** — "it is sitting in the composer, unsent — do not retype it", which is
the one verdict in this app written to be acted on by hand. Reported from a phone as a red Activity
row about a note that had been filed perfectly.

Adding it to `LOCAL_ONLY` would have fixed the host and broken the phone: that same list is what
parks a command aimed at a busy session, and `/btw` exists *precisely* to be said to a working agent
without interrupting it. So `shared/slash.ts` now answers two questions instead of one.
`startsNoTurn()` is the wider one and the one the submit contract hangs off — no turn-start proof, no
log, so the proof is the screen moving; `isLocalCommand()` stays the narrower "this opens a VIEW" and
is asked by exactly two callers, the phone's hold-until-idle rule and the composer sweep's Esc (which
`/btw` must NOT be spared: it opened nothing, so there is no view for the Esc to destroy). Every
`isLocalCommand` is a `startsNoTurn`; the reverse is the whole point. The honest cost, written at the
call site: on a busy screen the moved-screen proof is satisfied by the turn's own repainting, so a
`/btw` whose keystrokes were genuinely swallowed can be upgraded to `ok` — worth a duplicate note the
agent reads once, against telling someone their note is unsent when it is not. `BackendDelivery`
carries both, and opencode answers `false` to both for the reason it always has: its vocabulary was
never measured.

**The command is `/usage`, and `/cost` is an alias.** The CLI's own table (2.1.236) reads
`{ name: "usage", aliases: ["cost", "stats"] }`, which is why its completion menu draws the entry as
`/usage (cost)`. The toolbar sent the alias, so the button and the CLI's own menu named the command
two different ways and the one on screen was never ours. Both stay in `LOCAL_ONLY` (an older CLI has
only `/cost`) and both carry the CLI's current words. `usage.ts`'s parser was checked against the
live output at the same time and is fine — session, week and both reset instants all read correctly.

- `deliver.ts` — **the one implementation** of "type into a live session like a human, and confirm".
  Returns `ok` / `retry` (nothing typed, safe to re-run) / `unconfirmed` (written, never seen —
  never auto-retry) / `unsubmitted` (in composer, Return swallowed — say so, never retype). Echo is
  checked by POLLING the RENDERED screen (`ECHO_WAIT_MS` 4 s), never a byte window — and by PLACING
  the echo STRUCTURALLY (`composer.ts`'s `composerEcho`: inside the `❯` box the CLI draws to take
  typing), not by distance from the bottom of the render. A slash command draws its completion menu
  UNDER the composer, and mid-turn the replay TEARS and leaves stale rows under the live box — both
  hide text that is plainly there, and the second was ~30% of deliveries. No box on the screen ⇒ the
  old distance rule at the OLD DEPTH (`composer.ts`'s `FALLBACK_ROWS`, 40, against `ROW_WINDOW`'s 100
  for the anchor): the wide window is only safe for a rule that knows where the box is, and the
  fallback's slash allowance would otherwise read a `/review …` that ran sixty rows ago as one
  sitting unsent. A composer we stop recognising must never brick delivery. **Two frames that do not
  agree are not a composer** either (`composerFramesAmbiguous`) — a live EMPTY box under a stale one
  still holding submitted words is the same tear upside down, and picking wrong presses Return at
  nothing. The miss
  path's composer sweep is SUPPRESSED mid-turn — its Esc interrupts the running turn and its ctrl-Us
  delete the interjection that landed. **ONE health observation per delivery**: a rescue records the
  `fallback` and the trailing `good` is gated on the echo having actually been seen — a miss and a
  success for one delivery is a rate about nothing. **A multi-line write IS a
  paste**, and the TUI collapses one to `[Pasted text #1 +N lines]` — hiding the very head the probe
  is cut from, so a long prompt (the Build sheet's "set up" one) echoed perfectly, read as never
  typed, and sat in the composer unsubmitted. **The collapse has a second trigger and the placeholder
  a second form**, both measured off the 2.1.236 binary: the composer collapses on
  `text.length > 800 || newlines > 2`, so LENGTH alone is enough and a one-line write is not exempt;
  and the placeholder is built from the NEWLINE count, with the clause omitted entirely when that
  count is zero. A long single-line prompt — which is what a message typed on a phone is — therefore
  draws a bare `[Pasted text #5]`: no head, no tail, no count. A regex that required `+N lines`
  matched none of them, and `unconfirmed` was the verdict for every one, so the phone showed "1
  message not delivered — the host could not read that session's conversation log or its screen"
  while the words sat in the composer one keypress from running. An absent clause is a STATEMENT —
  zero newlines — which is evidence FOR a one-liner and AGAINST a twelve-line prompt; reading it as
  `NaN` is what dropped it out of the bound. It is also the weakest tie there is (two long
  one-liners are indistinguishable behind it), so `echoAmbiguous` treats any collapsible rival as a
  rival and the answer degrades to `retry`/`unknown` rather than to a Return at somebody else's
  words. The placeholder counts as the echo when it can be tied
  to THIS text (its tail on screen, or a hidden-newline count covering all of it); `settle.ts` applies
  the same rule, so a collapsed prompt settles `composer`, never `absent` — which would re-send it
  on top of itself. `e2e-pastechit.mjs`. Return is verified and
  re-pressed up to 5× on a hooked session. `{ interactive: true }` = human interjection (waits only
  for the draw to settle). **A TUI-local command (`slash.ts`'s `isLocalCommand()` — `/cost`,
  `/context`, `/resume`, …) opens a view instead of running a turn**, so it fires no
  `UserPromptSubmit`: the proof is the screen MOVING (self-limiting — once the view is up no further
  Return is sent) and the composer sweep must send NO Esc, because the view it would close is the one
  the user asked for. **A probe is a PREFIX, so a match is only evidence when nothing else could
  have produced it** (`echo.ts`: `screenEcho` says WHICH rule matched, `echoAmbiguous` asks whether
  another open delivery into that session shares the head): 14 characters made a re-send
  indistinguishable from its original, which returned `ok` for a prompt that never ran — and nothing
  ever revisits an `ok`. Ambiguous ⇒ nothing typed, nothing submitted, `retry` with a sentence saying
  so — and NO health observation, because nothing was typed and no echo was owed. **And the composer
  is a VIEWPORT, not a field.** The box is sized off the TERMINAL's height and the text SCROLLS
  inside it, so a prompt longer than the box is only partly drawn — and after a write the cursor is
  at the end, so the part drawn is the TAIL. Measured against the 2.1.267 binary at 56 columns, the
  same 632-character prompt draws 3 composer rows at a terminal height of 12, 5 at 20 and all 14 at
  40: the heights a phone reports are exactly the ones that hide it. Every screen rule asked for the
  fourteen-character head, which is off the top of the box; and under 800 characters the CLI
  collapses nothing, so the placeholder rule that rescues the longer prompts cannot speak about
  these at all. The live host filed `unconfirmed` for **45% of every delivery between 300 and 800
  characters** against 17% of the short ones, each one a prompt sitting in plain sight in a composer
  behind a gravestone that is never auto-retried. So a box whose WHOLE contents are a window onto
  this text is an echo (`composer.ts`'s `scrolled` rule, `SLICE_MIN` = 40 squashed characters). The
  window is asked for as a SUBSTRING and not as the suffix a fresh write produces, because
  `settle.ts` asks the same question minutes later and by then the box has been scrolled wherever
  the reader left it — the capture that started this showed the HEAD of a 632-character prompt hours
  after it was typed. It is more evidence than `head` and less than identity, so it is ordered
  between `paste` and `head`, and `echoAmbiguous` polices it the same way: a rival sharing any
  window of our text is a rival, asked conservatively (do these two share a window at all, since the
  screen's actual window is not in hand), and past `SLICE_SCAN_MAX` a rival is simply treated as
  confusable rather than scanned for. `e2e-scrollcomposer.mjs` pins it against a stub whose composer
  draws only its last three wrapped rows; it fails exactly as the field did the moment the rule is
  removed. Don't fork this file.

**The CLI was carrying the proof all along.** Every rule above reasons about a SCREEN, and the
scrolled-composer measurement says how far that gets: on this desktop `deliver.echo` still ran 20
good to 18 miss, the sent log put 46% of deliveries between 300 and 800 characters at `unconfirmed`
against 19% below it, and the health record's own sample for the signal is `1 lines, 632 chars` —
one line, because a phone message has no newlines and therefore no paste placeholder to rescue it.
Those prompts were typed, in the composer, one keystroke from running, and the miss path swept them
away with a ctrl-U and reported them unsent.

`UserPromptSubmit` carries the submitted text. Verified against 2.1.267: `{session_id,
transcript_path, cwd, prompt_id, permission_mode, hook_event_name, prompt}`. The host had been
reading that event for the FACT that it fired and throwing the words away — so the whole submit
ladder rested on evidence about a SESSION (a turn count moved, a turn is running, the scrollback
grew), every piece of which is equally true of a session busy for its own reasons. The prompt is the
one signal that is about a DELIVERY. Two things follow, and they are the whole change:

- **An echo nobody could read is no longer the end of it.** Where the screen never showed the text
  and the conversation log has nothing yet, a hooked session gets ONE Return and is then asked what
  it took (`PROMPT_HOOK_WAIT_MS`). A Return can never stack a copy — the same property the ladder
  below already presses five of them on — and `sessions.ts`'s `claimSubmittedPrompt` answers with
  our own words or not at all. Match ⇒ `ok`, recorded as a `deliver.echo` FALLBACK (the primary rule
  did not answer) plus a `deliver.submit` good (a proof that exists is worth recording). No match ⇒
  everything downstream is untouched, sweep included: the composer is still cleared when no turn is
  provably live, so a later re-send still starts clean. An UNHOOKED session presses nothing, because
  there would be nothing to ask.
- **An interjection is provable for the first time.** `interactive` cost the submit proof by
  construction — `turnActive` is already true, so no turn-start can be attributed to our Return — and
  the health record was told to write NOTHING rather than file a miss for how the user likes to
  work. A hook naming our text is not confusable that way, so that branch now records a good when
  the CLI answers and stays silent when it does not.

**The claim is spent, exactly once.** Two deliveries of identical words — `continue`, or the sweep
re-sending a prompt it proved never ran — would otherwise both read one event as their own and the
second would be reported `ok` having never run; same rule and same reason as `settle.ts`'s
`spendTurn`, and the window is floored at the delivery's own start so an earlier event cannot be
claimed late. The one outcome this makes visible for the first time is a Return into a box holding
words this app could not read: the hook names what actually went in, so the row SAYS the session
submitted something other than your text instead of reporting a clean miss.

**And the row now carries what the delivery was SHAPED like** (`DeliveryShape` on `SentCommand`):
characters, lines, the PTY grid the composer was drawn in, which echo rule answered, what proved the
submit — and `view`, the one fact only the phone has. The reader unmounts the xterm, so nothing
host-side distinguishes a send composed over the reader from one composed over the live grid, and
"deliveries written in the reader feel less reliable" was a question this log could not be asked.
It rides `session.input`, is stamped at COMPOSE time (a queued entry flushes long after the person
switched screens) and **no branch on either side reads it**: measuring a hunch is not the same as
acting on one, and every field degrades to absent rather than to a zero.

### `settle.ts`

- `settle.ts` — **what became of a delivery that couldn't be confirmed**, asked LATER.
  `unconfirmed`/`unsubmitted` are honest about a 4 s echo window and useless after it, and neither
  may be auto-retried — so the queue kept a gravestone nothing revisited. `settleDelivery()` reads
  the CLI's own conversation log and the live screen: log has it ⇒ `landed`, on screen ⇒ `composer`,
  READABLE log without it ⇒ `absent` (never ran, nothing holding it — a re-send is now provably
  safe), else `unknown`. Only the `jsonl` source proves `landed` (the history fallback is our own
  pre-Return record) and `absent` requires the log (a screen is 40 rows). Read-only: it types
  nothing, ever. **The LOG is compared WHOLE** (`echo.ts`'s `logEcho`, needle capped at
  `LOG_NEEDLE_MAX`), never on the screen's 14-char head: the jsonl has no truncation to work around,
  and a prefix let one prompt's turn prove a different prompt had run — the row retires and the words
  are gone. **A log turn is evidence for exactly ONE delivery** (`spendTurn`, keyed by ackId,
  re-seeded from the persisted `turnId`), which is the half whole-text matching cannot do: two
  deliveries of the SAME words are what a re-send IS. The second to arrive gets `unknown`, never
  `absent` — "somebody claimed this turn" is not a readable log that lacks the words, and `absent`
  authorises a re-send. A screen match a rival could have produced is `unknown` too, never
  `composer`. `e2e-settle.mjs`.

- **The re-send is a BUDGET, not a boolean** (`opendeliveries.ts`, `RESEND_TRIES`,
  `WATERPLANE_RESEND_TRIES`, default 4). One attempt, then a full stop, was the original rule, and the
  complaint it produced was about WORDING before it was about the count: a send went red inside
  fifteen seconds saying nothing ran and that nobody would try again — which reads as fatal for what
  is usually a session that stayed busy one moment longer. The safety argument is unchanged and is
  what allows the change: every attempt is preceded by its OWN fresh `absent` verdict, i.e. a
  readable log that does not contain the prompt and a screen that does not either, so there is never
  a copy for the next one to stack on. That proof is per-verdict, so a third attempt is as safe as
  the first was, and the count is only a stop rule — a row proved absent four times is not waiting on
  another five seconds, and the honest end of that is a sentence a person reads. The gap before each
  re-ask doubles from `WATERPLANE_SETTLE_BASE_MS` with the attempts (five seconds has already failed twice
  for this row by the third), which keeps all four attempts inside the first minute — the window the
  complaint was about — while a `retry` result still finishes the row immediately, because "the
  session never became ready" is a state rather than a race and another attempt in five seconds is a
  poller with a nice name. `resends` rides on the wire beside `resentAt` so the phone can say "still
  trying, third time" rather than "tried once and stopped"; a row written before the count existed
  and carrying a `resentAt` counts as one try.

### `screenlog.ts` — the desktop's scrollback, RECORDED because it cannot be read back

- The phone keeps a reconstruction of what it displayed (`web/screenlog.ts`) and the report is what
  that costs: *"it looks like a copy-paste result of random moments that duplicate lines and misses
  some as well… I suspect this could be done better if the scrollback recording is reliably done in
  the server."* Right on both counts, and the second half is the interesting one.

  **The obvious server implementation does not work, and no amount of buffer fixes it.** The daemon
  already keeps every PTY byte and has one headless VT (`render.ts`), so "replay the ring when
  somebody asks" is the first thing to try. It was, and it answers with ONE SCREEN. Measured on
  claude 2.1.267, on every live pane of this desktop:

      history_size=0   alternate_on=1

  The CLI draws in the ALTERNATE screen buffer, which by definition keeps no scrollback: a line
  that leaves the top of the grid is overwritten, not pushed anywhere. A session running for hours
  replayed to **31 lines** — and tmux, the substrate here, has nothing either, because
  `capture-pane -S -` reads the pane's history, which belongs to the NORMAL buffer the CLI is not
  using. (`tmuxscroll.ts` had already measured `alt=1 history_size=0` for its own reasons; the
  scrollback question is the same fact asked a second way. A `capturePane` helper was written and
  then deleted, because it returns the same 31 rows.) Shipping that replay as the phone's preferred
  source made the feature WORSE than the thing it replaced: a sheet with one screen in it and
  nothing to scroll, over an archive the phone had been keeping for an hour.

  So a line that scrolled away was only ever visible while it was on the grid, and the only way to
  have it later is to write it down THEN. `screenlog.ts` is that: one live headless VT per session,
  fed the PTY chunks as they arrive, its grid read on a debounce and diffed against the previous one
  with `@waterplane/shared`'s `absorbScreen` — the SAME pure rule the phone uses, which is why it lives in
  `shared`.

  **What changes is the vantage point, not the rule, and that is the whole improvement.** The phone
  only sees a session while it is on screen and the app is awake; everything painted while it was
  closed, backgrounded, or looking at another session never passed through it. Those gaps are also
  what produces the *duplicates*: a jump too large to anchor reads as a full repaint, so the outgoing
  screen is archived WHOLE — correct, since dropping it would lose content — and the same block
  lands twice on the way back. Fewer gaps, fewer unanchorable jumps, fewer duplicates. The daemon
  has no gaps at all: it is the process the bytes arrive at, watching every session, always.

  Cost is one incremental VT per session, which is less than this file already spends elsewhere:
  `checkPrompt` buys a FULL replay of the ring about twice a second while a box is up, and this
  parses each byte once as it arrives. The grid is read on a settle (400 ms) with a ceiling
  (1200 ms) — `armPromptCheck`'s rule, and for its failure: a TUI that repaints continuously never
  goes quiet, and a pure debounce would then never sample the stretch where the most content is
  scrolling past. The VT is given NO scrollback of its own (there would be nothing in it) and the
  archive is capped at `SCREENLOG_MAX_LINES`.

  **`history` is the honest half of the answer** (`GET /api/scrollback`). False means nothing beyond
  the current grid has been recorded — a session that just started, or one the daemon only began
  watching at its last restart — and the phone must then keep its own archive rather than throw it
  away for one screen. That is not hypothetical: it is precisely the bug above, and the client rule
  is now "the host's copy wins only when it is actually more" (`history || longer`). `bounded` says
  the record has already dropped its own oldest lines. The VT is disposed when the PTY exits but the
  archive is not — the scrollback of a session that just closed is still readable.
  `scripts/e2e-screenrec.mjs` drives 60 lines through a 14-row grid and asserts all 60 come back,
  once each, in order.

### `agents.ts` — the work the turn flag does not cover

The reader's status strip had one job: with no terminal in the view, say whether the agent is
working or waiting. It got it wrong in exactly one state, and that state is now common.

The screenshot that started it: the terminal says

```
2 background agents launched (↓ to manage)
├ Fable review: correctness
└ Fable review: design and API
✳ Waiting for 2 background agents to finish
  auto mode on (shift+tab to cycle) · ⏵⏵ 2 agents
  ○ general-purpose  Reading r… 59s · ↓ 73.4k tokens
  ○ general-purpose  Reading r… 40s · ↓ 78.1k tokens
```

and the reader, two taps away, says **"idle — nothing running"**.

Nothing there is a bug in the turn heuristics. A background agent is launched BY a turn and outlives
it: the main loop's `Stop` hook fires, the composer comes back (you can type — the person in that
screenshot had), and `turnActive` goes false because the main loop's turn really did end.
`markIdle` then marks the session `idle`, the push says "Turn finished", the launcher row says
`done`. Every one of those is the answer to "what is the MAIN LOOP doing", and every one of them is
the wrong answer to "is anything happening here", which is what a person reads them as.

The old rungs cannot be stretched to cover it. `turnActive` is the hook pipe's own fact and must
stay exactly that — widening it to mean "or an agent is running" would make `Stop` stop being a
turn boundary, and half this daemon (backlog readiness, auto-fire, `laneBusy`, the settle paths)
is built on that boundary being sharp. So this is a SEPARATE fact, published beside it.

**Read off the logs, not off the screen.** The TUI does show it, and scraping was the obvious move —
but what the footer carries is a COUNT and a hint (`⏵⏵ 2 agents`), the descriptions only exist
inside a panel you have to press `↓` to open, and the whole line is one repaint from being gone.
The CLI meanwhile writes all of it to disk:

```
<project>/<conversation>/subagents/agent-<id>.jsonl       the agent's own transcript
<project>/<conversation>/subagents/agent-<id>.meta.json   {agentType, description, model}
<project>/<conversation>.jsonl                            the parent — where the END lands
```

so a `readdir` plus a `stat` per agent answers "which agents exist and when did each last write",
the meta file answers "what was it asked to do" (`description` — "Fable review: design and API", the
same string the CLI prints in its own tree), and the parent answers "has it finished".

**The end is an exact signal, not a guess.** When a background agent stops, the parent log gets a
record carrying

```
<task-notification><task-id>a141a1e425712cd1b</task-id><status>completed</status>
```

which is the CLI telling itself. `notifiedAt()` collects those by id, and an agent is retired when
its last notification is NEWER than its last write. Not a boolean: the CLI's own note in that
payload says a task-notification "fires each time this agent stops", and `SendMessage` resumes one —
so "was it ever retired" would kill a resumed agent off for good, while "did it write after it was
last retired" survives the resume.

Freshness is only the BACKSTOP, for the shapes that never emit a notification: a foreground `Task`
call (which runs inside a turn that is already busy, so nothing is lost), a CLI that was killed, a
daemon that restarted while agents were mid-flight. `WATERPLANE_AGENT_STALE_MS` is deliberately generous
(10 minutes): an agent sitting in a ten-minute `npm test` writes nothing at all, and calling THAT
finished is the exact lie this module exists to stop telling. The cost of generosity is bounded on
the other side, because the notification retires a real ending within seconds.

**What it is allowed to be wrong about.** Nothing, in the direction that matters: a missing meta file
costs the description and never the row, an unparseable agent log costs the `doing` line and never
the agent, a missing directory answers an EMPTY LIST, and no conversation id answers the same.
Absent, never a count nobody can see.

**Polled, because there is no event.** No hook fires for an agent, and the parent's log is not
written while a background agent runs — the parent is asleep waiting for it. `checkAgents()` polls
at `WATERPLANE_AGENT_POLL_MS` (5 s), and the timer is armed ONLY while agents are running, so a desktop
holding a hundred quiet sessions pays nothing. It is called on both turn edges (`markIdle` for the
end — which is the transition that used to publish "idle" — and `setTurn(true)` for a foreground
Task call), and on ATTACH, because opening a session is the moment its list has to be right and the
poll is not running for a session nobody was watching.

**Broadcasts are on a CHANGE, not on a tick.** `SessionInfo` goes to every attached client, and a
5-second poll over a hundred sessions could trivially become a hundred broadcasts every five
seconds. Elapsed is counted on the PHONE off `startedAt`, so a clock ticking costs nothing;
`agentsChanged()` compares the set, the descriptions and the `doing` line, and a poll that moved only
a timestamp emits nothing.

**Where it surfaces.** The reader's strip gains a rung between "waiting on you" and "idle"
(`N agents running · 3m`), with one row per agent under it — the count is not the progress, and "what
is it doing" is the whole reason the view exists. `sessionStatus()` puts an idle session with agents
in `coding` rather than `done`, so the launcher row, the per-repo roll-up and the status filter all
agree (they read one ladder for exactly this reason). And the turn-finished push says
"Turn finished · 2 agents still running" rather than three words that claim the work is over.

**What it deliberately does NOT do.** It is a signal, not an interlock — the same line `question.ts`
draws. `laneBusy`, `sessionWall`, auto-fire and the backlog are untouched: the CLI takes typing
while it waits for its agents, queueing behind them is a legitimate thing to want, and a heuristic
over somebody else's log files is not something to let block a send.

**Background shells, and the footer count that is not ours** (2026-09-27, CLI 2.1.283). A
`run_in_background` Bash or a Monitor outlives its turn exactly like a background agent, the footer
reads `· 2 shells`, and the reader said *done* under it. No log records a shell, but the CLI's own
per-process record does: `~/.claude/sessions/<pid>.json` carries `status` — `busy`, `idle`, or
`shell` (idle main loop, shells still running) — plus the `sessionId` and the `tmux` target the
process runs in. `readCliStatus` matches OUR record by that tmux target (`waterplane_<id>:`), which is
exact; the conversation id is the fallback only when exactly one LIVE pid claims it, because a
`--resume` of a conversation open elsewhere gives two records one id. No match ⇒ null, never a
neighbour's status. It publishes `SessionInfo.shells` (a boolean — the record holds no count), and
`checkAgents` keeps polling while shells run AND while the record still says `busy` after our turn
flag dropped, since the Stop hook can land before the CLI rewrites `busy` → `shell`.
The same CLI version added `← N agents` to the footer. **That is NOT this session's subagents**: it
is the machine-wide count of other busy Claude sessions (every pane shows the same N, and it equals
the `busy` records in `~/.claude/sessions/`). Never read it as a subagent count.

### The `Stop` hook is a question, not a verdict — and some work announces nothing

The other half of the same screenshot, found on the live desktop the same way: a session spinning

```
✻ Crafting… (9m 35s · ↓ 34.5k tokens)
  ⏵⏵ auto mode on (shift+tab to cycle) · ← 2 agents
```

with the reader two taps away saying **"idle — nothing running"**, and — the expensive part — a
queued prompt typed into it, retried four times, and reported to the phone as
*"1 message not delivered — nothing ran"*.

**`Stop` is the CLI ASKING whether the turn may end.** A hook that answers `decision: block` sends
the reason back in and the CLI carries straight on. That is how every keep-going loop is built (a
`/goal` hook, a checklist driver, anything that feeds the next step in), and it is invisible from
here in the one way that matters: **no `UserPromptSubmit` follows**, because no prompt was
submitted. The continuation lands in the conversation as a meta message —
`"Stop hook feedback: …"` — and nothing on the wire says a turn is running again. So the exact
signal fires, this host believes it, and every consumer of "the turn ended" acts on a turn that has
nine more minutes to run: `turnActive` false, `markIdle`'s turn-finished push, `turnEnded` to the
intent store, `autoFireBlocker` waving the queue through into a live turn.

**So a Stop is held against the screen before it is believed** (`armTurnWatch` /
`checkTurnWatch` / `settleStop`, `WATERPLANE_STOP_VERIFY_MS`, default 1.2 s). The only thing allowed to
contradict it is the CLI's own working line printed AFTER it — `shared/working.ts`, which is the
same matcher the phone's reader scrapes its status strip from and was moved into `shared` for
exactly this: two spinner matchers would be two opinions about whether a session is working, and the
interlock that keeps a queued prompt out of a live turn hangs off the answer.

Three things make it cheap and make it safe to be wrong:

- **Each pass looks only at what was printed since the last one** (`seq` deltas, capped at 64 KB).
  A working CLI repaints its spinner several times a second, so an empty window IS a session sitting
  at its composer. No VT replay, no render — a regex over one repaint.
- **The hold is re-earned every pass, never granted once.** A continuation that ends without a
  second `Stop` (the turn killed, the spinner simply stopping) falls out of the hold at the next
  window. Otherwise this rescue would trade a session wrongly idle for a session wrongly busy
  for ever, which is the worse of the two: an idle lie is visible, a busy lie stalls the queue in
  silence.
- **Everything else settles the Stop**, immediately and by default, including `WATERPLANE_STOP_VERIFY_MS=0`
  and a session with no PTY left to look at.

`settleStop` is the single end-of-turn path (flag, `stopCount`, capture seal, push, `turnEnded`),
idempotent and gated on a pending Stop, because three things call it for the same one: the settle
pass, a `UserPromptSubmit` that overtakes it (a person typed — the old turn is over, in that order),
and a `SessionStart`/`SessionEnd`.

**The same watch answers the other half of the same complaint, which arrived an hour later:**

```
❯ /compact
· Compacting conversation… (35s)  ▬▬▬▬▬▬▬  32%
```

with the strip above it, again, saying "idle — nothing running". `/compact` fires **no hook at
all** — no `UserPromptSubmit` (nothing was submitted), no `Stop` (no turn ended) — and grinds for
minutes. There is no pipe to have lost: the screen is the only witness there is. So the watch is
armed on OUTPUT too (`scheduleChecks`, only on a hooked session with no turn in flight, only when a
pass is not already pending), and a working line where no turn is believed publishes one —
`setTurn(s, true, { fromScreen: true })`. It retires the moment the line stops printing, and it
retires **quietly**: no `stopCount` (the backlog completes items on a real Stop), no turn-finished
push, no `turnEnded`. Nothing finished a turn, because nothing announced one.

That provenance is load-bearing in one more place. `deliver.ts`'s submit proof asks a narrower
question than "is this session working" — *did THIS keystroke start a turn* — and a spinner the host
inferred is no evidence about a Return: a `/compact` that began before the delivery paints the same
line. So the proof reads `sessions.turnFromHook()`, hook-announced turns only, on both sides of its
`alreadyWorking` test. The Esc-sweep interlock (`midTurn`) deliberately keeps reading plain
`turnActive`: an Esc into a compaction interrupts it, and for that question a screen-read turn is
exactly as real as a hook-read one. `e2e-submit.mjs`'s `deaf` case is what says so — its stub paints
idle churn that reads as a spinner, so a proof ladder that accepted a screen turn reported a
swallowed Return as delivered.

**And then the same rule, kept for the right reason, produced the wrong answer about the very
command it was written around.** Reported from a phone months later: the terminal drawing

```
❯ /compact
✳ Compacting conversation…  ▬▬▬▬  15%
```

and the app, on the screen beside it, saying *"typed, but Return was swallowed — open the session
and press Return · it is sitting in the composer, unsent — do not retype it"*, with **rewrite it**
and **discard** offered under it. Every rung of the submit ladder was genuinely missing: no
`UserPromptSubmit` (nothing was submitted), no `Stop` (no turn ended), no `turnFromHook` (the turn
was read off the screen), and `ranAnyway()`'s log rescue is silent about slash commands by
construction. The ladder answered honestly and was wrong about the one thing the sentence is written
to make a person do by hand — press a Return that would at best do nothing and at worst compact a
conversation twice.

So `/compact` became a category: `shared/slash.ts`'s **`worksUnannounced`**, a set of one, held
apart from the two that were already there because each answers a different reader's question
(`isLocalCommand` is the phone's *is this a modal?*, `startsNoTurn` is the host's *is there a turn to
wait for at all?*, and this is *is there anything that can answer for the Return?*). For that set,
and only for it, `deliver.ts` accepts `sessions.turnFromScreen()` as the bottom rung — guarded by a
snapshot taken BEFORE the keystroke, so a session already painting a spinner proves nothing. The two
weaknesses that bar this evidence everywhere else are both excluded by construction: the command is
named, so it cannot be an ordinary prompt confused by somebody else's compaction, and the session
was idle when the Return went in. The budget changes with it — 3 s per press instead of 900 ms, two
presses instead of five, because the screen proof is published a window after the CLI starts
painting and a budget cut for a hook concludes "swallowed" while the first frame is still drawing.
The audit row keeps it apart as `submit: "screen-turn"`: same verdict, visibly weaker evidence.

`e2e-submit.mjs` pins both sides in one file — case 7 is `STUB_MODE=goal` answering `/compact` with
the line and no hook (ok, typed once, one Return), and case 4 is the `deaf` stub with an ordinary
prompt, still `unsubmitted`.

**And it still did not work, because the rule was reading the evidence in the wrong form — twice.**
Driven against the real binary (a throwaway repo, `--model haiku`, six one-line turns so the CLI
would not answer *"Not enough messages to compact"*), the verdict came back `unsubmitted` with the
compaction visibly running. Two separate causes, both invisible to a stub:

1. **The line has no parenthetical for its first half-minute.** `PHRASE_OBJ_RE` was gated on a
   measured parenthetical, and this desktop's own turn captures show the CLI printing
   `Compacting conversation…` over a bar and a percentage, with `(32s)` only appearing later — and
   the first seconds are exactly the window a delivery watches. So `working.ts` now accepts the
   PROGRESS ROW as the measurement: block glyphs and a percentage and nothing else on the row, read
   off the row below the phrase (or the same row on a wide terminal). It is a stricter gate than a
   duration, which is what keeps the truncation-ellipsis case refused — a `─` rule is not in the
   glyph class, because the line cleaner turns box rules into whitespace.
2. **The raw byte tail is not text.** `checkTurnWatch` measured "is it working" over the bytes
   printed since the last pass, and a TUI repaint interleaves cursor moves and charset escapes with
   the characters: measured on 2.1.267, the compaction line arrives as
   `C\x1b(Bo\x1b(Bm\x1b(Bp…` spliced through the previous frame, so a phrase on screen for two
   minutes matched nothing. The byte delta stays as the cheap GATE (nothing printed ⇒ nothing to
   look at), and what is read is now `screenLog.gridText()` — the live VT the recorder already
   feeds, so it is a buffer read and not a replay, the same per-frame cost this pass was designed
   around. The old byte window survives as the fallback for a session whose recorder is gone.

Validated end to end on the real CLI: `ok` in 1.3 s, `turnActive` published for the length of the
compaction and retired when it finished. The stub now paints what the binary paints — the early
no-parenthetical shape, each character followed by its charset escape — and ignores a Return at an
empty composer, which is what the real CLI does and what the old stub did not: it answered the
ladder's second press with a turn, handing the delivery a proof the binary would never give it, and
that is why case 7 passed against a host that failed. Remove the grid read and `e2e-stophook.mjs`
case 4 and `e2e-submit.mjs` case 7 both fail; that is the pin.

**Nothing is recorded on the health board for this.** The hook did not fail — it was answered — and
`clihealth.ts`'s rule is that an observation is a miss only if the primary rule was the RIGHT RULE
and failed. A signal that reads `broken` for every session with a keep-going hook is a permanent
amber nobody reads, which is the failure mode that board exists to avoid.

`shared/working.ts` had to grow one shape for this: the spinner's phrase is normally a gerund
directly before the ellipsis ("Clauding…"), and the compaction line puts its object in between
("Compacting conversation… (35s)"). The relaxed form is accepted ONLY on a line that also carries a
measured parenthetical — a duration or a token count — because relaxed on its own it matches the
TUI's *truncation* ellipsis, and "⚠ Transcript saving is off — inherited CL…" read as an activity is
the app inventing one, which is the failure that file's doc names.

`e2e-stophook.mjs` pins both with `STUB_MODE=goal`: the stub posts `UserPromptSubmit`, then a `Stop`
150 ms later while it keeps painting its working line, and only posts the real `Stop` when the
spinner stops — and it answers `/compact` with the compaction line and no hook at all. The turn
survives the refused Stop, ends once when the work does, the phone never sees a flicker in between,
and the compaction is published as a turn and retired when it stops.

### `backends/shell.ts` + `sessions/links.ts` + `shelllinks.ts` — a plain shell, and the links it wants opened

- `shell.ts` — **a login shell in the repo, as a backend**. Data
  like every descriptor and no new function: `$SHELL_BIN`/`$SHELL`/`/bin/sh` with `-l`, every
  claude-shaped cap false, `healthScope:false`, and ONE new cap, `turns: false`, because the two
  readers that were not already gated assumed a turn: `turn.ts`'s silence ping ("Turn finished" after
  every `ls`) and `record.ts`'s model-made tab name (a spend per shell). With `turns: false` the
  shell gets neither — a static `shell · <repo>` name instead — and an unhooked delivery presses
  Return ONCE (a second Return in a shell is a second, empty command). Any resume mode is refused in
  words: a shell has no conversation. On the wire it is `BackendInfo.kind: "shell"`, derived from
  the cap, so the phone offers it as "open a shell here" rather than in the model picker; a plugin
  backend that says nothing about `turns` has them. A peer job can never open one.
  `$BROWSER` in every shell session is `ensureBrowserShim`'s 0700 script under the state dir, which
  POSTs the URL to the loopback-only `POST /api/shell/open` (always exit 0, curl `-m 2`).
- `links.ts` — **the one merge point for a shell's links** (`SessionInfo.links`, `ShellLink`):
  `addBrowserLink` (the shim — exact, kept 10 min regardless of the screen) and `setScreenLinks`
  (the screen reader's list — `at` kept per URL across repaints, retired off screen). A URL both
  sources saw is ONE entry. Only for a `turns:false` session, so a claude session's document never
  changes; `updated` on a change only; absent when empty, never `[]`; cleared on exit.
  `armLinksCheck` is the screen half's clock: armed from `scheduleChecks` only for `caps.turns ===
  false`, the prompt check's debounce-with-ceiling, one render (`screenText`, 40 rows) in flight at a
  time, and none while the byte tail carries neither a scheme nor a code word and nothing published
  could be retired. `packages/host/test/shellbackend.test.mjs`, `e2e-shell.mjs`.
- `shelllinks.ts` — **a shell's links and one-time codes, off the rendered grid** (`login.ts`'s
  sibling for sessions that are not claude). `detectShellLinks(screen)` → `{links, awaitingCode}` or
  null on a throw. Every `https://` URL (`findUrls`, plus `hardWrapped` for the TERMINAL's wrap of an
  indented URL — gcloud's four-space inset continues at column 0, proved by a row exactly `cols` wide; a
  painted-over link is dropped); `http://` only for this desktop, flagged `local`; newest last, one
  per URL, at most 3. **A code is only ever a property of a link** — within 6 rows, attached to the
  NEAREST link: `XXXX-XXXX` device shapes on their own, any 6–12 `[A-Z0-9-]` token only right after a
  code label; never pure hex ≥7 (a SHA), never after `$`/`pid`/`port`. A code-shaped token with no
  link is nothing, because the false code costs a sign-in and the missed one costs a copy by hand.
  `awaitingCode` = the LAST non-blank row ends on an authorization-code prompt, so an answered or
  abandoned prompt is history. Label and prompt patterns are built from split halves, for the
  reason `login.ts`/`limit.ts` give. `packages/host/test/shelllinks.test.mjs` (gh, gcloud, firebase,
  codex, npm, tailscale, `git log`, no-URL, localhost, scrolled-off fixtures), `e2e-shell.mjs` 4b.

### The per-session stores, and the sweep that bounds them

`sessions.ts` keeps two things per session outside the process: `<STATE_DIR>/history/<id>.json` (the
prompt/output history the reader falls back to) and `<STATE_DIR>/summaries/<id>.json` (the persisted
tab name — the file's old name is kept; its retired per-turn summary once cost 224M tokens in a week
when re-derived on boot).
Both are written per session and, until the sweep existed, were only ever unwritten by `remove()`.

**Two leaks, one shape.** `remove()` deleted the history and not the summary, because the summaries
store was added after that line and the matching delete was never written — so a store whose whole
job is to be cheap grew without bound. That is the one-liner. The structural half is that `remove()`
is the exit a session usually does NOT take: a session that exits at a usage limit, one whose tmux
was killed at the desk, one that went away across a `--continue` bounce — none of them pass through
it, and each leaves both files behind for good. Measured on the live host: **436 history files and 98
summaries against ~107 live sessions**, 2.8 MB and 392 KB. That is a tidiness and correctness leak,
not a performance problem, and the fix is sized accordingly — one deferred pass at boot, no
bookkeeping file that could itself go stale, no background cadence.

**`sweepSessionStores(dirs, alive, now?, maxAgeMs?)`** is deliberately pure fs — directories in, an
alive set in, files gone — for the same reason `convfork.ts`'s exports are: it is a delete loop, and
a delete loop should be assertable against a fixture without a `SessionManager`, a PTY or a tmux
server (`packages/host/test/sweepstores.test.mjs`). Three rules carry it:

- **The alive set has two halves, and both come from what already exists.** An id is alive if it is
  in the session map OR has a record in `<STATE_DIR>/live/` — the same store `rediscover()` adopts
  from. A tmux session this boot happened not to re-attach (server slow, `reattach` threw) still has
  its live record, so it is not an orphan. Inventing a second list to keep in step would be wrong
  exactly when the sweep is asked.
- **The age gate is load-bearing, but for a narrower case than it first appears.** Both halves of the
  alive set can come back short for reasons that say nothing about the sessions — a `rediscover()`
  that threw, a root mounted late — and with no gate one transient failure would answer by deleting
  every live session's prompt history. What the gate actually protects is a file whose session was
  ACTIVE RECENTLY during such a moment.
  It does **not** protect a live tmux session idle for longer than the gate, and this host
  accumulates those: such a file is past the gate and, with an empty map, absent from it too. The
  only thing standing between it and a delete is the `live/` read succeeding — which is why
  `aliveSessionIds()` distinguishes *no live store* (ENOENT, honest, sweep proceeds) from *the live
  store could not be read*, and returns null for the second. **A null alive set is not "nothing is
  alive" — it is "the question is unanswerable this boot", and `sweepSessionStores` answers it by
  deleting nothing** (`skipped: true`). That rule lives inside the destructive function rather than
  at its one call site, so it travels with the code and is pinned by a test. Skipping a pass costs
  kilobytes until the next restart; guessing costs a session its prompt history.
- **`live/` is pruned by `rediscover()`, not by the sweep.** `deleteLive` used to run only while the
  daemon watched a session end (`kill`, `remove`, the exit path), so a tmux session that died while
  the daemon was down — a reboot, a crash, a `kill-session` at the desk — left a live record that
  shielded its history and summary for good: on this desktop 162 of 277 records had no tmux session,
  the oldest seven weeks old. That was called conservative and not a bug, on the reasoning that only
  a live daemon can know a session ended. But `rediscover()` already holds the answer: a `tmux ls` of
  this host's own server. So right after adoption it deletes (`reclaimStaleLive`, the rules in the
  pure `staleLiveIds` beside `sweepSessionStores`, pinned in `sweepstores.test.mjs`; end to end in
  `e2e-livereclaim.mjs`) every record that is **provably** gone, and it is safe because each
  condition keeps on doubt:
  - **only past a listing that succeeded.** Every way `tmux ls` can fail to list — no server
    (after a reboot), a socket error, a permission error — exits non-zero, throws, and returns before
    the reclaim; a failure is never read as an empty listing. (Measured: "no server running",
    "error connecting", "Permission denied" all exit 1.) The cost is that a boot finding NO server
    reclaims nothing; the next boot with any session running does.
  - **only against the server the record belongs to.** `persistLive` stamps every record with this
    process's `TMUX_SOCKET_ID` (socket dir + `-L` name), and a record stamped with another server is
    kept — a listing of one server says nothing about another, and a dev host on a different
    `TMUX_TMPDIR` or `WATERPLANE_TMUX_SERVER` sharing the state dir would otherwise delete the
    service's records. A record from before the stamp is judged only by a host on the DEFAULT
    socket (`TMUX_SOCKET_DEFAULT`: neither override set) — the only way such a record's pane lives
    elsewhere is a host that once ran with an override.
  - **only past an age gate** (`STALE_LIVE_MIN_AGE_MS`, 1 h, e2e shortens it): `create()` writes the
    record in the same tick it starts the tmux client, but `new-session` happens in that client,
    asynchronously — a second host process listing the server in between would see a record with
    no session. An hour is orders of magnitude past that window; a spared record goes next boot.
  - **never what this host holds** — the session map and the parked set (a parked record has a LIVE
    pane, so it is in the listing anyway); never a record it cannot stat or parse (read with a plain
    parse, not `loadLive`, whose guard would rename a corrupt one aside); never a non-`<id>` name.
  Every backend runs in tmux (the one substrate) — opencode's panes too, and its seat reaper asks the
  tmux session, not the record — so there is no record kind that legitimately lacks a session. The
  orphan sweep, armed earlier but run 30 s later, then reads a `live/` that tells the truth, and the
  freed sessions' history and summaries go once they pass its own 7-day gate. `aliveSessionIds` is
  unchanged: still the map plus every record.
- **It deletes files and nothing else.** No recursion, no directory removal, and the filename must be
  a bare `<id>.json` — a traversal-shaped name is refused and left alone, never sanitised, which is
  `archive.ts`'s `deleteArchived` rule for the same reason: this function deletes.

It is armed from inside `rediscover()` rather than from `main.ts`, because its correctness rests on
being asked after re-attachment has filled the map, and on an unref'd timer so boot never waits on it
and it can never hold the process open. (Before tmux became the only substrate, the direct-PTY mode's
`rediscover()` returned immediately and the sweep still armed — every id from a previous boot really
was dead there.)

### `lastTurnAt`'s memo, bounded

`transcript.ts`'s `lastTurnAt` is asked once per session per settle with a hundred sessions live, so
it memoizes on the file's own `size:mtimeMs`. The map had no bound: an entry was added per PATH the
process ever asked about and none was ever dropped, so a long-lived daemon accumulated one per
conversation it had ever touched, closed ones included. The fix is the cap and nothing else — 512
entries, delete-and-reinsert on a hit so Map insertion order approximates LRU, oldest evicted past
the cap — because the I/O it guards was measured and is already negligible: 3 of 107 sessions had
turned in the last hour, the memo held for the other 55 resolvable logs, and a full cold pass is
12.4 MB once. Redesigning the caching or the 256 KB tail would be spending a refactor on a number
that is fine.

The function itself had no test at all, which mattered more than the map did: it feeds
`SessionInfo.lastTurnAt` → the web's `inactiveMs` → **the bulk-close cutoff**, so a wrong answer here
does not render wrong, it closes sessions. Every failure mode is a plausible number rather than a
crash, which is exactly what e2e cannot see. `packages/host/test/lastturn.test.mjs` pins the doc
comment's own reasoning: the newest `user`/`assistant` timestamp wins wherever it sits in the file;
the bookkeeping rows the CLI rewrites on every attach (`mode`, `last-prompt`, `atis-latch`,
`bridge-session`, `queue-operation`) are not turns, and neither is a message record with no usable
timestamp; the half-written first line of a tail read is skipped rather than thrown on; a missing
file and a tail holding no message record both answer null; and the memo both hits and invalidates.

### `backends/` — the binary this daemon drives, named

waterplane's central design choice is that it drives the real binary in a pseudo-terminal and never
re-implements it. That is what makes a *second* binary conceivable at all — and it is also what had
made the knowledge about the first one invisible. Before this, `claude` was not a concept in the
host; it was the string `"claude"` written out with its own `|| "claude"` default in six modules
(`sessions.ts`, `usage.ts`, `main.ts`, `update.ts`, `assess.ts`, `review.ts`), an argv block inline
in `SessionManager.create()`, a settings blob a hundred lines above it, and a handful of regexes in
`deliver.ts` / `echo.ts`. Every copy was correct on its own, which is exactly why nothing in review
would have caught the seventh reader spelling the default differently.

`backends/types.ts` is the shape: **`id`, `label`, `bin()`, `prepare()`, `delivery`, `caps`, `facts`,
`models()`, `healthScope`** (`prepare` was `launchArgs` until backend contract v2, below). Data plus
two functions, deliberately — `bin()` and `prepare()` are the only things a backend has to compute;
the rest are constants, regexes and the `facts` table. A third function per
backend is the sign this has started growing into a plugin interface, and goes back through review.

`backends/claude.ts` is today's behaviour, moved rather than rewritten: `claudeBin()` (the ONE place
`WATERPLANE_CLAUDE_BIN` is read), `hookSettingsArg()` (the `--settings` injection, which is a fact about
the binary and not about the session manager), the four-mode argv, the trust-prompt regex, the
composer rules, the paste placeholder and `isLocalCommand`. Its `models()` answers the ONE model
catalogue (`claudemodels.ts`): the built-in ids, read off the installed binary's strings, merged with
the owner's optional `models.json`. The phone used to carry a second copy; it now reads
`BackendInfo.models` off the wire and, before the first `backends` frame, shows a typed field and a
sentence — never an invented list (demo mode's fake host supplies a small fixture list instead).

#### `models.json` — adding and hiding claude models

`<config dir>/models.json` (`~/.config/waterplane/models.json`; `WATERPLANE_CONFIG_DIR` moves the dir)
is optional:

```json
{ "add":  { "aliases": ["my-alias"], "ids": ["claude-opus-6"] },
  "hide": ["haiku", "claude-opus-4-5"] }
```

`add` appends (de-duplicated), `hide` removes by exact id or alias from the built-ins AND from `add`.
Either key may be absent; unknown keys and non-string or empty entries make the file invalid. **An
invalid file is ignored whole** — the built-in list stands, one `[models]` line goes to the daemon log,
nothing crashes and nothing is half applied. The file is read when the catalogue is primed at boot, so
an edit needs `npm run restart`. It affects the `claude` backend only (claude-local, claude-endpoint
and opencode name their own models). A model id added here is passed to `--model` untouched: the
binary, not waterplane, decides whether it exists. `packages/host/test/claudemodels.test.mjs`.

`backends/claude-sources.ts` is claude's hook pipe as a `BackendSources` (`claudeBackend.sources`,
inherited by `claude-local`/`claude-endpoint`; behaviour-neutral: same edges, same order, same wire).
`/api/hook` → `turn.ts`'s `onHookEvent` ROUTES the payload (by the pane id the hook command
sends, `HOOK_PANE_HEADER`, else by conversation id, else by cwd; the router needs this host's session
table, which no source sees) and hands it to `postClaudeHook`, which translates it into the seam's
edges — health `up` on the first hook, `SessionStart` ⇒ `identified` + `ready`, `UserPromptSubmit` ⇒
`started` with the words, `Stop` ⇒ `ended`, `SessionEnd` ⇒ `ready` — consumed by `sidechannel.ts`
→ `sourceTurn` like opencode's. Two flags say what is different about it, as data: `inBand` (live
from `attach`, never published as `sideChannel`, health is `hooked`) and `turns.verifyEnds` (an
`ended` is a REQUEST held against the working line, and the screen turn watch stays armed). Only
`turns`: transcript and context stay the named jsonl readers, and the delivery proof stays
`deliver.ts`'s `prompt-hook` rung over the words `started` records. `claudehooks.test.mjs`.
**The router stays in core** because a source never sees this host's session table (live
`claudeSessionId`s, cwds, spawn times). Its cwd-fallback candidates are the sessions subscribed to the
claude hook pipe (`claudeHookWatched`), not "any backend that lists a hooks source", so a
`plugin-inject` backend is never handed a claude hook. `turnHookSeen` stays a fact the sink sets, not a
source edge (`SessionEnd` maps to `ready` but never sets it). One known difference from the old switch:
a hook routed to a session whose channel already closed is dropped instead of applied to a dead record,
invisible because the exit path has already ended the turn.

**The rule that makes a second backend safe** is the one this repo already lives by: a heuristic
degrades to null or absent, never to a wrong number. `caps` is therefore read only to decide whether
a reader RUNS, never to decide what it answers — so a backend declaring fewer capabilities is
structurally incapable of making anything worse. A context meter that is not armed publishes
nothing, and the phone already renders "nothing here is measured" differently from "0%".
`healthScope` is the same idea aimed at `clihealth.ts`: the health board measures how well this
app's readers track the *claude* TUI, so a backend those readers were never written for would amber
it by simply existing — a rate describing no event at all.

**`backends/index.ts`'s `resolveBackend(id?)` refuses an unknown id in words.** The tempting shape is
`TABLE[id] ?? claudeBackend` — one character, no error path, and wrong in the one way that matters:
the id exists to choose which binary gets spawned with which flags, so substituting claude for a
name this host does not know means the launch that was asked for did not happen and something else
happened instead, with nothing on screen saying so. It throws, and the message names the id and
lists the ids that would have worked, because "unknown backend" leaves a person guessing at the
spelling. `durableOp()` treats a thrown failure as not remembered, which is the right memory here:
fix the id, send again. Absent or `undefined`, on the other hand, IS claude — that is how every
session that exists today launches, and an old client that has never heard of backends must keep
launching exactly what it launched before.

**What was deliberately NOT touched.** `deliver.ts`, `echo.ts` and `settle.ts` have the most
expensive failure history in this daemon — prompts stacked, prompts vanished, a Return pressed at an
empty box — so the descriptor DECLARES their literals while those files still own them, and the
stage that hands the regexes over is the last one, not the first. One consequence is a second copy
of `composer.ts`'s private `COMPOSER_CURSOR_RE` living in `backends/claude.ts`. Two copies of a rule are
two opinions waiting to happen, so `packages/host/test/backendargs.test.mjs` holds them to the same
answers row-for-row until the copy is deleted.

That test is also the regression pin for the argv itself, per launch mode — fresh, continue,
continue-by-id, pick, fork — because the failure it guards is silent in every way a failure can be.
A `--continue` that quietly becomes a fresh conversation produces no error and no empty screen, just
a session that has forgotten an afternoon of context, discovered by a person wondering why the agent
is asking again. The e2e suite cannot see it either: the stub binary ignores its flags.

#### `backends/claude-local.ts` — the real `claude`, pointed at Ollama (WP5)

`claudeBackend` spread over four changes: `prepare` adds `LaunchPlan.env`
(`ANTHROPIC_BASE_URL` = `WATERPLANE_OLLAMA_URL`, `ANTHROPIC_AUTH_TOKEN=ollama`, `ANTHROPIC_API_KEY=""`) and
**refuses a launch with no model in words** (the CLI would ask Ollama for a `claude-*` id and die with
`not_found_error` a minute in); `models()` reads `/api/tags`, drops only what Ollama's OWN `capabilities`
say cannot chat, and reads each window from `/api/show` (`windowFromShow`: the Modelfile `num_ctx`, else
the architecture's `context_length`; **0 or missing is absent**, and a failed `/api/show` keeps the id
with no window). `remoteControl` is false, `healthScope` is false, and its `facts` are claude's
minus the three claude.ai ones (`ACCOUNTLESS_CLAUDE_FACTS`: `limits` and `usage` empty, `context` only
from the jsonl). **Unreachable Ollama keeps the backend LISTED**: an empty catalogue plus
`BackendModels.unavailable` = `Ollama not reachable at <url>`, which rides `BackendInfo.unavailable`.
Cost is absent with no code of its own (`pricing.ts` prices only `claude-*`), and
`resolveContextWindow` refuses a non-claude id, so the claude table is never borrowed. Measured
2026-10-01 on claude 2.1.287 + `qwen3-coder:30b-64k` (probe: `scripts/probe-claude-local.mjs`): the TUI prints **no context gauge at all** after a
turn, hooks (SessionStart/UserPromptSubmit/Stop) and the jsonl work unchanged, so dropping the
`context-meter` provider is the right fact, not a workaround. `packages/host/test/claudelocal.test.mjs`.

**Lean, warm, and the window sentence (2026-10-02, Ollama 0.35.0, `scripts/probe-claude-local.mjs`
with `PROBE_LEAN=1`).** The 64k window was half spent before
anybody typed: the first request carried 32.4k tokens, and the one-word turn took 65 s on a model
that was ALREADY resident — prefill, not loading (cold and unlean: 33.7k, 81 s). The built-in tool
schemas are ~27k of those tokens. `leanArgs` appends `--tools
Read,Edit,Write,Bash,Grep,Glob --strict-mcp-config` (default ON for claude-local only,
`WATERPLANE_CLAUDE_LOCAL_LEAN`/`_TOOLS`): 5.7k tokens, 5 s warm, 8 s cold, and tool calls still
work. `--tools` is the whole saving; `--disable-slash-commands` measured nothing once Skill was gone,
and `--setting-sources project,local` (−1k) would drop the person's own permissions, so neither is
used. `--strict-mcp-config` measured nothing in an empty dir and is kept so a repo's `.mcp.json`
cannot add schemas to every turn. The warm ping (`localrt.ts`'s `warmLocalModel`, `WATERPLANE_CLAUDE_LOCAL_KEEP_ALIVE`, default
`30m`, `off`) is fired from `prepare` and never awaited — `warmDeps` is the seam a test replaces
so no unit test loads 18 GB. Ollama's `/v1/messages` IGNORES a `keep_alive` in the body (measured:
expiry stayed at the 5-minute default), but a model loaded with an explicit `keep_alive` KEEPS it:
later `/v1/messages` calls re-arm the same 30 minutes. `backends/overhead.ts` reads the input of the
FIRST request of the most recently written conversation per model id (newest 40 project dirs, 300
files, 256 KB heads, never `subagents/`) into `BackendModels.overheadTok`; it and `contextWindow`
ride the wire per id (`BackendInfo.models`, both optional) and `shared/windowadvice.ts`'s
`windowAdviceText` is the ONE sentence, drawn under `ModelField` — only when both are measured and
the first request took at least a quarter of the window.

**2026-10-31 — what a local model actually got (benchmark: `.claude/outbox/local-agents-report.md`).**
Three changes, each measured. (1) `Skill` joined `LEAN_TOOLS`: this repo's CLAUDE.md routes its
rules into skills ("load `web` before editing packages/web"), and without the tool a lean session was
told to load what it could not — +~2.4k tokens (schema + the skill listing). (2) The window: Ollama
0.3x+ gives a Modelfile with no `num_ctx` a MEMORY-chosen default (here 262k on a 64 GB box: 45.6 GB
resident, the box into swap, a one-word turn 4 min; the same weights with `num_ctx 65536`: 25.6 GB, 19 s
cold). A loaded runner's `/api/ps` `context_length` is now the window first (`windowFromPs`), and a
model the boot catalogue never saw (pulled or created later) is measured on its first launch for the
next one (`measureDeps`) — before, every such launch went without `CLAUDE_CODE_MAX_CONTEXT_TOKENS`
and the CLI assumed 200k against a 64k runner. Ollama's `/v1/messages` ignores a warm-up's
`num_ctx` and RELOADS at its default, so the host cannot cap a window itself: a `num_ctx` variant is
the person's (docs/guide-other-agents.md). (3) Local sessions start with
`--setting-sources project,local` (`WATERPLANE_CLAUDE_LOCAL_USER_SETTINGS=1` keeps the user file): a user-level hook that injects "respond terse" on every prompt took
an 8B model over entirely ("Mode active. Ready." — no task). It also drops the user's permissions,
which the 2026-10-02 spike ruled not ours to drop; the owner flipped the default to OFF on
2026-10-31 after the benchmark (local sessions run in bypass, so the lost permissions rarely matter,
and Claude Code offers no way to drop one hook alone).

#### `backends/claude-endpoint.ts` — the real `claude`, pointed at any Anthropic-compatible URL

Same shape as claude-local, configured by `WATERPLANE_CLAUDE_ENDPOINT_URL` / `_MODELS` (`id` or
`id=tokens`) / `_KEY_FILE` / `_KEYCHAIN` / `_LEAN` / `_TOOLS`. Catalogue: the static list wins, else
Ollama's `/api/tags` (+ `/api/show` windows), else `/v1/models` (`data[].id`, no window guessed);
every model is `hosted` (a loopback LiteLLM still forwards to a cloud), never `zeroCost`.
**The key never enters argv, env, a log or the wire**: a launch's env reaches the tmux pane as
`env K=V` ARGV, so the CLI gets Claude Code's `apiKeyHelper` (`cat '<file>'` or `security
find-generic-password -w -s '<service>'`) merged into the `--settings` blob (`withSettings`), with
`ANTHROPIC_API_KEY` and `ANTHROPIC_AUTH_TOKEN` both EMPTY (either set would beat the helper). Measured
on 2.1.287 with a stub endpoint: the helper's output arrived as `Authorization: Bearer` and
`x-api-key`, over a claude.ai login. With no key the token is `none`, so a person's claude.ai
credential is never sent to a third-party URL. A key file readable by group/other is REFUSED
(`keyProblem`), and so is a keychain service that is not there (asked without `-w`). Unconfigured,
bad key, or no model list ⇒ LISTED with `unavailable`. `packages/host/test/claudeendpoint.test.mjs`.

#### The registry, the reader names and the sources seam

`backends/registry.ts` is the live list: claude and opencode are seeded as core (`registerCore`,
never removable), a plugin's backend joins with `registerBackend` and leaves with `unregisterBackend`,
and `onBackendsChanged` is how the `backends` frame gets re-broadcast without the registry knowing
a socket. Every refusal is a sentence that lists the ids that are live right now — a duplicate id
(registration never replaces, because two backends answering to one id is the substitution
`resolveBackend` exists to forbid), an id that is not a plain lowercase word, a core id asked to
leave, and a `caps` naming a reader this host does not have. `backends/readers.ts` is that closed
vocabulary (`PROMPT_READERS`, `TRANSCRIPT_READERS`): the `caps` enums are its keys, so core stays
closed at compile time while a plugin's string is checked at runtime — a screen reader is measured
against one binary and pinned by fixtures, so a backend names one and never brings its own. The
dispatch itself stays in `sessions/boxes.ts` and friends, each asking for the exact name it was
written for. `shared/backendsources.ts` is the pure types of a source per fact (turns, dialogs,
delivery proof, transcript, context, tokens, and `attach`); `backendInfos()` derives each wire
boolean from caps OR a source, so the phone sees no new field, and a source never lowers a cap.
`LaunchPlan.env` is merged after `spawnEnv` (`sessions/tmux.ts`'s `backendPaneEnv`) and the one
merged object feeds both the direct spawn and the `env(1)` prefix, so a per-launch variable cannot
reach one and not the other (`tmuxenv.test.mjs`, `backendregistry.test.mjs`).

#### `sourceverbs.ts` — a server verb instead of a key

Two optional verbs of a backend's own server (plugin API 2.20), each with the old behaviour as its fallback.
`stopTurn` asks `turns.stop` and else presses one Esc: the phone's `session.stop` and the budget interrupt both
use it, because one Esc does not stop an opencode 2.x turn. `session.stop` is live only, never queued: an hour
late it would stop a later turn. `sourceCommand` offers a typed `/command` to `commands.run`; null means the
server has no such command and it is typed as ever, under the same ackId, so a retry never runs it twice.

#### The side channel and the one answer dispatcher (WP1b)

`sessions/sidechannel.ts` (`ChannelSlice`) is where a backend's `sources` are CONSUMED for the two
facts that steer a live session: it `attach()`es on `register()` for a descriptor with `sources` (a
backend without them never reaches it, so it is exactly today's backend), publishes the channel's
health as `SessionInfo.sideChannel` ("down" until the channel says otherwise — a `requiresChannel`
backend's sends are held meanwhile), feeds `sources.turns` into `turn.ts`'s one end-of-turn path
(`sourceTurn` → `setTurn`/`settleStop`, believed outright because a source's `ended` IS the end,
idempotent so a repeated `ended` counts one turn) with `hooked` true while that channel is up, and
publishes `sources.dialogs` through `applyPrompt` with `askId` = the CLI's own id and `nav: true`,
oldest open dialog first, reconciled against `pending()` on the `up` edge. While the channel owns the
dialogs the screen reader stands down (`boxes.ts`'s `screenReaderOff`: two readers on one box re-key
its fingerprint); on `down` every rung is handed back at once — `hooked` false, the channel's box
retired, a prompt check armed now. A dialog that states no question or no option is not published,
and a `pending()` of `null` leaves the screen reader on: nothing a source reports becomes a box it did
not state. **`boxes.ts`'s `answerBox` is the ONE answer dispatcher** — the phone's digit tap and its
`promptChoice` (`routes/session.ts`) and every gated plugin answer (`answergate.ts`, whose
`GateDeps.sessions` is now `get` + `answerBox` and nothing that types) go through it: the CLI's own
channel for a box it posed, else the walk for a `nav` box (or a `promptChoice`), else `"<n>\r"`. While
the channel owns the dialogs a box it does not know — resolved a moment ago, withdrawn — is refused in
words, never typed at. `sidechannel.test.mjs` (a fake `BackendSources`, no server),
`answergate.test.mjs`.

**A source may answer with keys, never type them (WP3c).** `SourceDialog.answer` may resolve to
`{ keys }` — the dialog is now in the CLI's own TUI (Copilot after its hook hold: the digit, no
Return). `answerBox` (`applySourceReply`, `sourceanswer.ts`) types them into the SAME session through `core.input`, the
path the digit tap takes, once, and only while the channel still has that dialog open — a source
that withdrew it before returning gets "no longer open" and nothing is typed. The bound is
`sourceKeysProblem`: at most `SOURCE_KEYS_MAX` (8) keys, each printable or one of the keys the walks
already press (`\r`, `\x1b`, `\x1b[A`–`\x1b[D`, an arrow counted as one; since 2.2 also Tab `\t` and
Shift+Tab `\x1b[Z`, which a mode cycle presses, each one key); a control character, a
bracketed paste or a prompt's worth of text is refused in words. Why not a keystroke API for plugins:
typing into a session is core's, and a general one would be a second way to answer a box around
`answergate.ts`. A box with no channel never reaches this rung, so no source can address it.
`sidechannel.test.mjs` · `e2e-pluginbackend.mjs` (a `tuiDialog` → the stub TUI receives exactly `1`).

**Questions, and typed answers (contract 2.0, WP4).** `sources.questions` is the third box shape a
channel can pose: a question with NO choice box (Copilot's `ask_user`, codex's `requestUserInput`,
opencode's `question` tool). The slice publishes it exactly like a dialog — `askId` = the CLI's id,
`nav: true`, oldest open first across dialogs AND questions (`SessionChannel.posedAt`, a per-channel
counter, because two maps have no common order), `pending()` on the up edge where the source has one,
retired on `closed` and on `down` — as `kind: "question"` with `freeText` when a typed answer is
accepted; its options may be empty, and a question with neither options nor `freeText` is not
published (nobody could answer it from a phone). claude's own box-less question is NOT this: it stays
`question.ts`'s screen read (`SessionInfo.asking`), answered in the composer. The phone answers with
`session.input`'s `promptText` (with `promptChoice` where an option is named too) on the ONE answer
entry, so a typed answer is one ackId, fingerprinted like any answer (`freeText` is in
`promptFingerprint`, appended only when set — `nav`'s rule). `answerBox` takes `{text}`: checked by
`answerTextProblem` (shared — one line, ≤1000, no control character; the phone asks the same before it
queues), handed to `SourceQuestion.answer({choice, text})`, or to `SourceDialog.answer(choice, {text})`
only on a `takesText` row ("No, and tell the agent why"); a box the screen read takes no words —
refused in words, because the composer is `deliver.ts`'s. The answer gate never carries words (its
`BLOCK_KINDS` are unchanged): only a person types an answer.

A question may be a FORM in the CLI's TUI, answered by typing into it. Then the source returns
`SourceTyped {typed, then?: "\r"}` and **`sourceanswer.ts` is the one place words reach a session
outside `deliver.ts`** — deliberately not a fork of it: it proves no echo and re-presses nothing,
because it is not a delivery but the answer to a form the source says is open. The bound is
`sourceTypedProblem`: ≤`SOURCE_TYPED_MAX` (1000) characters, no control character at all, Return
only as `then` and only as a SECOND write after a pause (text and Return together read as a paste);
typed only while the source still holds that question open (re-checked before the Return); a
`sent.json` row each, `source: "phone"` for a person's answer and `"plugin"` for a gated one. The
one thing it CAN check is the source closing the question: no `closed` within `TYPED_CLOSE_MS` (5 s)
⇒ `DetectedPrompt.answerNote` says so on the box, outside the fingerprint. `sourceKeysProblem` moved
there beside it (`boxes.ts` re-exports it). `questions.test.mjs`.

#### Plugin backends and parked panes (WP3a)

A plugin registers a backend through `api.backend` (`plugins/pluginapi.ts`'s `pluginDescriptor`
fills the core's half — `healthScope` false, absent anchors null, a bad launch plan refused in
words, a bad catalogue empty — and `registerBackend` refuses the rest); switching the plugin off
unregisters it. `main.ts` subscribes `onBackendsChanged`: re-broadcast `backends`, ask a NEW backend
for its catalogue (`backends/index.ts`'s `primeNewBackendModels` — boot priming never saw it), and
`sessions.retryParked()`. **Parking** is `sessions/tmux.ts`'s `adoptOrPark` / `retryParked` /
`settleParked` / `parkedLive`: `rediscover()` runs before external plugins activate, so a live
record whose `launch.backend` is unknown is held rather than dropped or adopted as claude; once
`loadAll()` settles, a record still unknown becomes an `alive` closed row with `unadopted` naming
the plugin that declares it (`PluginRegistry.backendOwner`), and a later registration adopts it and
drops that row. The hook sink is `POST /api/plugin/<id>/hook` (`api.ts`, loopback-only exactly like
`/api/hook`) → `PluginRegistry.hook`, which holds the response while the plugin's promise is pending
and answers `{}` at `maxHoldMs` or on switch-off. Reasoning: [plugins.md](../plugins.md#backends-apibackend-hooksink-onhook).
`pluginbackend.test.mjs`, `scripts/e2e-pluginbackend.mjs`.

#### Backend contract v2: the provider table, the launch plan, the slots (plugin API 2.0 and 2.1)

The plan is `docs/plans/backend-contract-v2.md`; this is what the code does now.

- **`facts` replaced the reader strings on `caps`.** `caps` keeps the binary's own facts (`turns`,
  `slash`, `effort` as the ladder's NAMES, `permissionModes`, `remoteControl`); `facts` maps each
  fact (`turns dialogs questions plan delivery transcript context tokens usage agents conversations
  asking limits`) to an ordered `Provider[]` — `{source:true}`, `{screen:name}`, `{store:name}`.
  **`backends/derive.ts` is the one reader**: `derive(b).screen/store/askSource/has`, `hooksInBand`,
  `keepsClaudeLog`, and `wireCaps()`, the `BackendInfo.caps` the phone gets (pinned byte for byte by
  `backendinfos.pin.test.mjs`; the v2 additions are absent, never `false`, where nothing answers).
  `walk()` asks providers in order, a null or a throw passes to the next, an empty list is absent.
  `factProblems` refuses at registration a misspelt fact or a reader name this host does not have,
  and a screen reader where only a source may answer (`delivery`). `tools/backendparity.mjs`
  renders every registered backend's table into `docs/notes/backend-parity.md`.
- **`prepare(req)` replaced `launchArgs`**, and a plugin's may be async: `SessionManager.create`
  awaits it before the spawn (a create retried under the same ackId joins the first, never spawns
  twice — `durableOp`). The request carries `cwd`, `hostSessionId`, `instructions` (the core's one
  repo-facing text, `reposkill.ts`'s `repoInstructions`) and `askRules`; the plan answers `args`,
  `env`, `dropEnv`, `exec`, `files`, and MUST say `instructionsVia` and `askRulesVia`. Both are kept
  on the live record (re-attach publishes them again) and reach the phone as `SessionInfo.told` /
  `askRulesVia`, so "the agent was not told" and "these rules are held by the gate" are said in words.
- **`launchfiles.ts` writes the plan's `files`** — never the plugin, never the repo, never
  `~/.<cli>`: `session:<name>` is `<state dir>/launch/<hostSessionId>/<name>`; an absolute path only
  inside the plugin's `dataDir` (realpath, no symlink); everything is checked before the first
  byte, so a refused plan writes nothing. `env` items spelled `session:<name>` are replaced by the
  path. The boot orphan sweep removes a launch dir seven days after its session is gone.
  Why a directory: Copilot reads `<dir>/AGENTS.md` off `COPILOT_CUSTOM_INSTRUCTIONS_DIRS` (measured
  1.0.91, a `--plugin-dir` skill and a `.github` file were not loaded).
- **Ask rules by `askRulesVia`**: claude's are `permissions.ask` in `--settings` (`native`); a CLI
  with allow/deny but no ask is `gate` — `sessions.ts` calls `holdAskRules(id, rules)` and
  `answergate.ts` refuses a plugin's answer to a box that matches a rule the session was LAUNCHED
  with (memory only; a restart falls back to the repo's current rules, the stricter unknown).
- **Slots** (`BackendSources`, each behind its `facts` provider): `questions` (above),
  `usage` → `usagesources.ts`'s `backendUsageProbe` (an account's windows beside claude's) and
  `usage.wall` → `sessions/wall.ts` as the `limits` fact, `agents` → `agents.ts`'s `readAgents`,
  `conversations` → `archive.ts` (`sourceList`, `deleteConversation` through the optional `remove`,
  `pickRefusal`). `conversations.fork` is only ADVERTISED (the wire `fork` cap); nothing calls it yet —
  a fork happens through `forkVia: "server"` or claude's `convfork.ts`. `plan` is typed but nothing consumes it yet (only claude's `planbox` screen reader).
- **A source turn's `ended(at)` waits for a fresh context sample** (`CONTEXT_FRESH_MS` 1.5 s,
  polled every 50 ms where the source has no `watch`) so the turn-end context read is that turn's
  fill; absent or still stale ⇒ the end settles as before and the reading stays what it was or
  absent. In-band channels (claude's hooks) never wait. A source turn also needs no end-gate hold.
- **A dialog row that takes a reason** (`takesText`) is answered keys-then-words (2.1): `answer()`
  returns `{keys, typed, then?}`, `sourceanswer.ts` types the keys, waits `TYPED_AFTER_KEYS_MS`
  (500), types the words, then Return as a separate write. `api.supports.dialogKeysThenTyped` says
  the host has it.
- **The toolkit** (`plugins/plugintoolkit/`): `tail.ts` (`api.tail`, rotation-safe JSONL follower),
  `screen.ts` (`api.screen`, the live grid and the squashed form), `sessionfiles.ts`
  (`api.sessionFiles`, only for a session this plugin's backend spawned), and `bindConversation`
  from `shared/bindconv.ts` (pure: exactly one candidate survives or none).
- **Version compatibility**: `PLUGIN_API_VERSION` 2.2.0 (2.2 additive: mode, commands, Tab keys, window, compactions, session spend); a 1.x manifest that lists `backends` is refused
  naming the plan, one that lists none (a reader, a panel, a usage probe) loads if it declares ≤ 1.8.

#### The four reading rungs and `livesources.ts` (WP1c)

`livesources.ts` is the one lookup from a session id to its live `BackendSources` (+ the
`SourceSession` and the attached handle's health): the side-channel slice installs it with
`setLiveSourceLookup`, every reader asks `liveSourceFor`, and with nothing installed every answer is
null — which is how a backend without sources stays byte-for-byte today's. It exists so
`deliver.ts`, `settle.ts`, `sessions/record.ts` and `sessions/ctxseries.ts` can each ask for ONE fact
without owning (or importing) the channel. The rungs: **delivery** — `sources.delivery.landed` is
OR-ed into `deliver.ts`'s submit proof beside the prompt hook, subscribed once AT the first Return
and floored at that press, so a landing can prove a submit and never stand in for one; asked only
while the channel is up; audit `submit: "source"`, no health observation. **Settle** — where
`keepsClaudeLog` is false, `sources.delivery.userTurns` is the evidence, under `logMatch`'s exact
rules (whole text, recency floor, the spent-turn ledger keyed on the source's turn id), and `absent`
still needs a list the source actually returned. **Transcript** — `sources.transcript.updatedAt`
replaces the opencode store's `MAX(time_updated)` poll when it can say; `read` is the document
(`source: "backend"`) only for a backend whose `transcript` fact lists no store reader, with
`history` still the last rung. **Context** — `sources.context.sample` is `contextUsedTok`; the window is
`backendContextWindow` (a 0 is not one), and without a window `contextTotalTok`/`contextLeft` are
absent. The claude-jsonl series and spark take the same configured window too (`contextWindow` in
`ctxseries.ts`: screen → measured → the backend's `config` → the id table → none), which is what gives
a `claude-local` session on an Ollama model an axis at all — the id table only knows claude's ids,
and an unconfigured model stays `none`, never claude's 200k. **Tokens** — `GET /api/tokenstats/<backendId>` answers from `sources.tokens.ledger`, keeps
`/opencode`'s store reader where opencode has none, and is `available:false` in words otherwise.
Tests over fake sources: `deliversubmit`, `settle`, `sourcerungs`.

## Background shells: what dies with the session

The turn flag and `agents.ts`'s subagent reader both answer "is work still
happening under this session" — and both miss the same third case. A
`run_in_background` Bash or a Monitor outlives the turn that launched it AS
WELL, but nothing writes it to a conversation log the way an agent's
`subagents/agent-*.jsonl` does: the CLI's only record of it is
`~/.claude/sessions/<pid>.json`'s `status: "shell"`, which says a background
shell exists and nothing else about it — no count, no command, no age. The
footer chip and `checkAgents` had already learned to read that flag
(`SessionInfo.shells`); what they could not say was WHAT was running, or
whether it was still doing anything.

### The shape on `ps`, and why it is unambiguous

Every background shell the CLI starts is the same wrapper, verbatim but for
its stamp and its eval'd text:

    /bin/zsh -c source ~/.claude/shell-snapshots/snapshot-zsh-<stamp>.sh … \
      && eval '<CMD>' < /dev/null && pwd -P >| /tmp/claude-XXXX-cwd

a direct child of the CLI's own pid, in its OWN process group (`pgid ===
pid`), with no tty. That last property is what makes the discriminator cheap
and exact: `ppid === cliPid && pgid !== cliPid && /shell-snapshots\/snapshot-
/.test(command)` (`shells.ts`'s `isShellWrapper`). MCP servers and
`caffeinate` are CLI children too, started the same way any subprocess is —
but they stay in the CLI's OWN process group, so `pgid !== cliPid` excludes
them without needing to know their names at all. Real workers are the
wrapper's descendants that stay inside ITS pgid (`shellsUnder`'s ppid walk,
bounded to the group); a child that escaped into a pgid of its own is not
followed, since job control giving something its own group is itself a signal
that it is not simply this wrapper's plumbing.

`workers` then drops the sleep/pipeline utilities a wait loop is built from
(`sleep`, `tail`, `head`, `zsh`, `sh`, `bash`, `cat`, `grep`, `wc`, `cut`) —
zero real workers is exactly "this shell, right now, is only waiting on
something".

### The eval'd text, and the two escaping styles it survives

`ps` shows the WHOLE wrapper script as one process's command line, so what a
person actually asked to run is the substring between `&& eval '` and `' <
/dev/null`. It arrives shell-escaped one of two ways depending on how deep
the quoting nested — `'\''` (a backslash-escaped quote) or `'"'"'` (a
double-quoted one) — and `evalText` unescapes both before capping at 240
characters. Nothing past `< /dev/null` is ever shown: everything there is the
CLI's own book-keeping (`pwd -P >| /tmp/claude-XXXX-cwd`), never words a
person typed.

### The transcript join has no shared identifier to key on

A `ps` pid and a conversation-log record do not share an id — the wrapper's
pid is not written anywhere in the log, and the Bash tool call's own
`tool_use_id` is not written anywhere in `ps`. The only lever left is the
command TEXT itself, so `shellTranscriptFacts` reads the tail 512 KB of the
conversation log (`agents.ts`'s `readTail`, reused rather than
re-implemented), pairs every Bash `tool_use` to its own `tool_result` by
`tool_use_id` — the CLI's own pairing — and keeps the ones whose result text
says `Command running in background with ID: <taskId>` (the CLI put it there
itself, `launch: "background"`) or `… was moved to the background (ID:
<taskId>)` (the CLI moved it there after a foreground timeout,
`launch: "timeout"`). `joinShellFact` then matches a wrapper's own eval'd
text against that list by WHITESPACE-NORMALISED, 240-CAPPED equality — capped
the same way on both sides, because the `ps` side is capped by construction
and comparing an uncapped transcript command against a capped `ps` one would
simply never match past 240 characters. No match — a command edited before it
ran, a log truncated past the tail this reads — leaves `description`/
`taskId`/`launch` absent, never guessed.

`taskId` also names the output file `shellOutputStat` stats (never reads):
`/private/tmp/claude-<uid>/<slug>/<conv>/tasks/<taskId>.output`, `slug` the
basename of `claudeProjectDir(cwd)`. Only filled in past 0 bytes — most of
these commands redirect their own output, so an empty file is silence BY
DESIGN and must never read as "read and found nothing".

### CPU movement is the honest signal, and it is tracked per WRAPPER

The workers under a wait loop (`sleep`, a `pgrep` invocation) are short-lived
and their own `time` barely ever ticks past `0:00.00` in practice — so
tracking CPU per INDIVIDUAL worker pid would mean almost never seeing the
same pid twice and never learning anything. `shells.ts` instead sums the
whole group's `cpuMs` (wrapper plus every live descendant) at each poll and
tracks that AGGREGATE by the wrapper's own pid, which is stable for the
shell's whole life (`trackCpu`). `cpuMovedAt` is absent on a pid's first ever
reading — there is nothing yet to compare against, which is the "can't tell
yet" state `@waterplane/shared`'s `shellBucket` reads off it — and stays at its
last value while the reading repeats. `pruneCpuTrack` drops a pid once it
stops appearing at all, so the map does not grow for as long as the host runs.

### The wait loop that can never end

Measured live on this desktop:

    until [ -s $L/tasks/X.output ] && grep -qE "…" $L/tasks/X.output \
      && ! pgrep -f "pytest -q -x" >/dev/null; do sleep 10; done; tail -3 …

`pgrep -f` matches a pattern against the FULL command line of every process
on the machine — including the very process running this loop, whose own
`ps` command line is the WHOLE eval'd script above, containing the literal
text `"pytest -q -x"` right there as the argument to the `pgrep -f` call
that is testing for it. The search can never come back empty: this process
always matches itself. `selfMatchOf` (`@waterplane/shared/shells.ts`) names this
by finding a `pgrep -f "…"`/`'…'` call over a LITERAL pattern (no `$`/regex
metacharacters — with one of those in play, whether the pattern still
matches the surrounding text is a real regex question this heuristic does
not attempt, and claiming self-match anyway would be a wrong answer, not an
absent one) and `shellWords` gives it its own sentence naming the pattern,
because "waiting in a loop" is true and leaves out the one fact that matters.

### What dies with the session

The CLI's own `tmux kill-session` ends only the pane process; the wrapper
shells it spawned are its children, not tmux's, and survive as orphans (a
five-day-old test runner, a `vite --watch` nobody meant to leave up). The
product decision (not a heuristic — a person's own choice) is that waterplane
behaves like the plain CLI intends: **closing a session stops every
background shell under it, fully**, no "leave running" option. `shells.ts`
writes the one function this needs, `killShellGroup(cliPid, pid,
startedAt)`, for WP3's close path and its per-row `shell.kill` route to
share: it always re-reads `ps` FRESH (never the 2s memo — acting on a stale
"still there" here is exactly the failure the memo exists to risk
elsewhere), re-checks the pid is still a wrapper under THIS cli, still its
own group leader, and its start time still within 2s of the one the caller
last saw (a pid the OS recycled onto an unrelated process is refused, not
signalled) — then `SIGTERM`s the whole process group, and `SIGKILL`s
whatever in it is still alive 3s later.

### `MAX_SHELLS`, and reading `undefined` correctly

Capped at 12 rows, the same shape as `agents.ts`'s `MAX_AGENTS` — a
pathological fan-out must not turn a status poll into a wall of rows.
`readShellList` returns `undefined` — not `[]` — on `WATERPLANE_SHELLS=0` or any
throw while reading, and a caller must keep the two apart: `undefined` means
"this host could not tell you", `[]` means "it looked, and there are none".
`checkAgents` (`sessions/agentpoll.ts`) only asks while the CLI's own record says
`shell` or `busy` (the same edge `SessionInfo.shells` is already asked
through — the Stop hook can land before the record catches up), and
broadcasts on a fingerprint of `pid:bucket:workers:fg` per row rather than on
every read. That key used to be `pid:cpuMovedAt:outputAt:workers` — the raw
timestamps — which looked like it would only change on a real event, but a
genuinely WORKING shell's CPU moves on nearly every poll by definition, so
`cpuMovedAt` ticked to `now` almost every time this function was even asked
and a working shell rebroadcast every `AGENT_POLL_MS` for as long as it
stayed working. `shellBucket` only changes when the shell actually crosses
working/waiting/quiet/unknown — that IS a change a person would see — and
`workers`/`foreground` cover the rest of what the row's own words depend on.

### Foreground: the discriminator's blind spot

`isShellWrapper`'s shape — a direct child of the CLI, its own process group,
running the shell-snapshot wrapper — is not unique to a BACKGROUNDED Bash
call. A live FOREGROUND one (the ordinary case: the turn is running a
command right now and has not returned yet) spawns through the exact same
wrapper, and `readShellList` used to read it exactly like a background shell
because nothing told the two apart — so `turn.ts`'s "ask while status is
`busy`" edge (there for the case where the Stop hook lands ahead of the
record catching up to `shell`) surfaced the running turn's own command as a
"background shell" a person could apparently stop, with a stop button that
would have killed the turn.

The fix is `SessionShell.foreground?: true`, set by two facts neither of
which is a guess: the conversation-log join (`joinShellFact`) PROVES a
wrapper was launched to the background whenever it succeeds (a `launch`
fact), and the CLI's own record status is the other half — `"shell"` means
the main loop is IDLE, so nothing under it can be the current turn, and every
wrapper left is by construction a survivor. An unjoined wrapper while the
record still says `"busy"` is the ambiguous case, and it reads `foreground`.
`shellsSummary`/`shellCloseWords` never count a foreground shell (a separate
`foreground` tally rides beside the four buckets, and `total` counts
background shells only); `shellWords` answers `"a command this turn is
running"` for one, outranking `serverLike`/`selfMatch`/the bucket entirely;
`killOneShell` (`drive.ts`, the `shell.kill` route) refuses one outright —
`"that is the running turn's own command — not a background shell"` — before
`killShellGroup` is even asked; and `stopShellsUnder` (the close path) skips
one too, via `foregroundWrapperPids` (the same discriminator, minus the
CPU-tracking/output-stat/`MAX_SHELLS` work a kill pass has no use for) — the
`tmux kill-session` right after it ends the turn, and the foreground command
with it, so there is nothing left for that pass to signal separately.

### `waiting`, and a real polling loop's own CPU tick

`shellBucket` used to ask "did the CPU move within `SHELL_QUIET_MS`" before
ever asking whether the shell had real workers — so a wait loop shaped
`until …; do sleep 10; done` (no real worker, `workers === 0`) that happened
to have ticked a few ms of its own CPU on the last `sleep`/`pgrep` pass, a
couple of minutes ago, read as `working` for the whole ten-minute quiet
window, because its OWN plumbing's CPU counts too. `workers === 0` is now
asked FIRST (after the `unknown` check) and wins outright — a shell with no
real worker under it is `waiting`, never `working`, whatever its own CPU did
a moment ago. `shellWords` moved `selfMatch` to outrank the bucket entirely
too, the same way `serverLike` always did, so a self-matching wait loop
always gets its "this never ends" sentence rather than falling back to
`"can't tell yet"` on a shell `shellBucket` would call `unknown`.

### `killShellGroup`: a confirmed kill, and one fresh read per close pass

Two gaps closed together. First, `killShellGroup` used to return `ok: true`
the moment it had SENT `SIGKILL`, never checking whether the group actually
died — a process in an unkillable state (rare, but real) was reported stopped
while it kept running. It now re-reads `ps` a second time after the SIGKILL
and answers `ok: false, reason: "that shell did not stop"` if any row still
shares the wrapper's pgid; it also re-checks the wrapper's OWN `ppid` right
before sending that SIGKILL, over a row read AFTER the SIGTERM, for the same
reason the very first precondition check exists — a pid the OS recycled
during the 3s wait must not be signalled just because an unrelated new
process happens to now share the old pgid.

Second, every precondition read and every kill/sleep call is now behind an
injectable `KillShellDeps` (`rows`/`readPs`/`kill`/`sleep`), which does two
jobs at once: `shells.test.mjs` drives the whole refusal ladder (already
gone, ppid mismatch, `pgid !== pid`, a `startedAt` drift, a survivor that
needs `SIGKILL`, one that still doesn't die) with no real OS process tree at
all, and `stopShellsUnder` (the close path, stopping every background shell
under a session at once) reads `ps` exactly ONCE and passes that table as
`deps.rows` to every group's `killShellGroup` call — an `N`-shell close used
to take `N + 1` fresh reads (one shared at the top, one more inside each
group's own precondition check) for a fact that had not changed between
them. The reads AFTER each group's own SIGTERM stay genuinely fresh, one per
group, because those happen at a different real moment for each one — that
part of "fresh" is not shareable, and `killShellGroup` never pretends it is.

### An automatic reap never stops a background shell on a verdict

`backlog/backlogsessions.ts`'s `reapable()` — the question behind `lingerSweep` and
`reapAutoSession` (removed in 67d048acb, 2026-10-14, when only a working session came to hold an automatic slot) — already refused to close a session mid-turn or waiting on
a person. It had no opinion at all about a background shell, because a
`run_in_background` Bash or a Monitor outlives the turn that launched it BY
DESIGN, so the CLI's own turn flag and `autoFireBlocker` both say the session
is free the moment the main loop goes idle — while an emulator or a dev
server a person cannot see without opening the shells sheet keeps running
underneath. `reapable()` now refuses outright whenever `info.shellList` holds
any NON-foreground shell that reads `working` (`shellBucket`) or
`serverLike` — logged, in words, naming the shell — before it ever asks
`autoFireBlocker`, and this refusal is NOT overruled by `REAP_CEILING_MS`
the way the ordinary silence backstop is: CLAUDE.md's decision that closing a
background shell is a person's tap, never a verdict, has no ceiling. A
`foreground` shell is not this check's business at all — closing the session
IS what ends it, the same as any other turn — and a `quiet` background shell
(no real workers seen moving, not server-like) is reapable as normal.

### `readCliRecord`'s cache, and the guard it used to bypass

`pickCliSession`'s "conversation id only when EXACTLY ONE live process claims
it" rule exists for `--resume` of a conversation already open elsewhere —
two live records naming the same conversation id, and picking either would
be a guess. `readCliRecord`'s per-session-id file cache used to re-validate
against an array holding only the ONE cached record, which is trivially
"exactly one" every single time regardless of what else exists on disk — so
a session running without tmux (`tmuxName` null) that had once matched by
conversation id would keep reading that same cached file for ever, blind to
a second process claiming the same conversation id after the first read. The
cache is now populated, and consulted, ONLY on a TMUX-TARGET match — exact
by construction, so re-validating the one cached file against itself is a
real check. A `tmuxName`-less lookup always rescans the whole directory,
which is the only way that "exactly one" guard can see every candidate.

## `askrules.ts` (host + shared) — ask rules: a box before an irreversible command

Agent authority is what an agent may CAUSE; the vault guards what it may READ. The one thing that
stops an effect before it happens is the argv of the `claude` this host starts, so the list of
rules (`<state>/askrules.json`, pure parsing in `shared/askrules.ts`) goes in as `permissions.ask`
in the `--settings` blob `backends/claude.ts` already passes.

- **A flag outranks the repo.** Measured on Claude Code 2.1.301: a flag-passed ask rule stops the
  command under `default`, `auto` and `bypassPermissions`, beats `--allowedTools`, and beats
  anything the agent writes into the repo's `.claude/settings*.json`. That measurement is why this
  is not a hook or a broker.
- **Empty list, byte-identical argv.** With no rule (or every rule off for the repo) nothing is
  added, so an install that never opens the section launches exactly as before.
- **The change needs an `Origin`** (`confirmgate.ts`'s rule (a)): `PUT /api/askrules` from an
  Origin-less `curl` is refused, so an agent cannot quietly delete the rule that stops it. The tap
  itself is person-only through `answergate.isBlocked`.
- **Applies to sessions started after the change**, and to claude only; other backends take no rule.
- **Honest reach: it stops the accident, not the adversary.** A rule sees the words typed, so a
  wrapper script, an alias or a bare `git push` on a branch tracking `main` is not caught. The
  suggested list is offered, never applied. Plan: `docs/plans/agent-authority.md`.

## Claude never updates itself under the daemon (`DISABLE_AUTOUPDATER`)

Measured 2026-09-30 on the npm-global install route: every `claude` start — a tab, a reopen, the
per-turn `claude -p` summary, the `/usage` probe — ran the CLI's own updater: `npm view
@anthropic-ai/claude-code@latest version --prefer-online`, then `npm install --global
@anthropic-ai/claude-code@2.1.285` over the version that was ALREADY installed. Five reinstalls in
70 s, underneath every live session, with `"autoUpdates": false` in `~/.claude.json`. Sessions
exited unexplained from the day 2.1.285 arrived, one of them seconds after a reinstall. Nothing
proved the reinstall killed it — the host logged no exit at all, which is the second half of the fix.

- `backends/claude.ts`'s `CLAUDE_SPAWN_ENV = { DISABLE_AUTOUPDATER: "1" }` is claude's `spawnEnv`,
  so it reaches the pane through `tmuxEnvPrefix` like opencode's guard does; `sidecar.ts` (both
  spawns) and `usage.ts` merge the same map. `update.ts` stays the one way the CLI changes: a tap.
- `sessions/tmux.ts`'s `exitReport` logs every PTY exit: code, signal, uptime, **whether the tmux
  session outlived the client** (alive ⇒ our client died and the CLI still runs; gone ⇒ the CLI
  ended), and how long ago the binary on disk changed. `packages/host/test/exitreport.test.mjs`.

## `halt.ts` + `sessions/haltall.ts` — the emergency halt: a latch, then a kill

One tap on the phone (**Halt all AI**, on the sheet that the launcher's **Halt** and a session's ☰
**halt all AI** open) stops
every AI process this host started and keeps it stopped. Asked for 2026-10-15 as "an emergency all AI
off button that uses hard process kills".

**The list before it** (R-sessions-077, `host.haltPreview` → `halt.preview`). `haltSelection` is the one
selection: `haltSessions` kills its targets and `previewHalt` lists them, with the tree from `treeOf`, the
walk `killTrees` signals. Each read has its own short timeout so the answer stays inside the phone's 2 s;
a fact not read is absent (`uncommitted`, `processes`), never 0, and a silent tmux is said (`unread`).

**Why a latch and not a kill.** This host brings work back by itself: the limit-resume queue reopens
conversations with `--continue`, schedules / launches / the backlog fire on the intent tick, and the
sidecar spends on events. A kill with no hold is undone within minutes. So `halt.json` (in the state
dir, `writeJsonAtomic`) is a flag every spawn path asks, and the kill is what happens when it is set.
A file that is present but does not parse reads as **halted** — the person asked for everything to
stop, and a torn write must not be what starts it again. Absent is off. A restart comes back halted.

**The gates** (each refuses with `HALT_REFUSAL`, `shared/halt.ts`):
- `create()` through `openRefusal` — BEFORE the backend's `prepare`, because opencode's starts an
  `opencode serve` there. Every create caller (a person, `doResurrect`, the intent tick, the backlog,
  fan-out) already turns a throw into a refusal. Shell sessions are not AI and still open.
- The intent ladder's `pass` returns at once, and `runNow` refuses: a row that fired and was refused
  would be SPENT, so rows are held, untouched, until the lift.
- `runHeadlessClaude` answers a failed run without spawning; `chatCompletion` answers `""` — the
  shapes every sidecar caller already reads as failure, so no caller learned a new verdict.
- `UsageChecker.refresh` keeps the last reading instead of spawning its `claude` probe.

**The kill** (`haltSessions`). Every agent session, in the map (running, or exited and waiting to be
reopened) or only in tmux (detached, a `live/` record). Order is behaviour: each mapped session is
marked `killed` FIRST, so a CLI exiting on the SIGTERM is read as a close and never as a limit exit to
resurrect. Then each pane's process tree (`tmux list-panes` → `ps -Ao pid,ppid,lstart`) gets SIGTERM,
and after one second SIGKILL goes to whichever of THOSE processes is still there. Identity is pid AND
start time, so a pid recycled during the grace is never ours. The second of grace lets the CLI flush
its transcript, so `--continue` still works after the lift. Then the ordinary teardown: `kill()`, or
for a detached pane kill-session plus the live record (no boot re-attaches it). Live headless runs
and the `/usage` probe register with `trackRun` and get the same TERM-then-KILL to their group.

**What it does not reach**, and the receipt says so: `claude`/`codex` started outside waterplane (a
tier-2 scan of the process table is the open follow-up, matched on the executable or `argv[1]`, never
a substring — Claude.app and IDE extension hosts must not match), cloud sessions, and tokens already
spent. An OpenAI-compatible completion already in flight is not aborted (it is bounded by its own
timeout and has no tools).

**Lifting** only clears the flag and kicks the tick. Nothing that was killed comes back by itself.
The wire is `host.halt { on }` (no ackId: setting a latch is idempotent; the phone sends it live-only,
never queued) and `halt.state` on hello and on every change. Pinned by `host/test/halt.test.mjs`
(latch, torn file, tree walk, forced kill, refused headless run) and `scripts/e2e-halt.mjs` (a
TERM-ignoring stub forced, refusal, the latch across a restart, the lift).


## Moved out of skill `host-core` (2026-10-17)

_Verbatim from the skill as of 2026-10-17; the skill is the rule — where this text disagrees, the skill wins._

The skill keeps the rules; this is the narrative and the per-slice inventory it carried, verbatim.

### `sessions/endsession.ts` — ending a session, apart from wiring its PTY

`endSession(core, session, {exitCode, signal, diedAtLimit})` is what a REAL exit of the PTY tears down,
moved out of `register`'s `onExit` unchanged in order: the session stops running (turn, prompt, ask,
login, links cleared), the screen recorder is freed and the capture sealed, the prompt/idle timers are
cleared, the agent poll is retired and `checkAgents` runs once with `running` false (it clears
agents/shells/shellList and arms nothing), the stop-verify / limit / conversation-id watches stop, the
last chance to adopt the conversation id, `deleteLive`, the closed row, `updated` then `exit`, and last
the limit resurrection. It takes a `SessionCore`, so `packages/host/test/endsession.test.mjs` runs it on
a fake core with no PTY. A tmux detach (`session.detaching`) is not an end and stays in `register`.

### `sessions/` slices — the per-slice ownership inventory

The `host-core` bullet as it stood, including the `(S2)…(S11)` plan labels:

- `sessions/core.ts` + `sessions/knobs.ts` + `sessions/tmux.ts` + `sessions/convid.ts` + `sessions/health.ts` + `sessions/ctxseries.ts` + `sessions/roster.ts` + `sessions/wall.ts` + `sessions/resume.ts` + `sessions/turn.ts` + `sessions/boxes.ts` + `sessions/drive.ts` + `sessions/record.ts` + `sessions/links.ts` + `sessions/livemode.ts` — the first cut of `sessions.ts` into slices
  ([host-architecture.md](../host-architecture.md)). `core.ts` is TYPES ONLY: `Session`,
  `LiveMeta`, `ClosedRow`/`RecentRow`, and **`SessionCore` — the one way a `sessions/` slice reaches
  shared state or another slice**. The facade implements it as a PRIVATE object literal whose every
  member is an arrow delegating at CALL time (another slice's state is an accessor, never a captured
  field — `resumeWaiting` and `recentlyClosed` are reassigned); a slice never imports a slice or the
  facade, and a missing member is added to `core.ts` in review. `knobs.ts` is every module constant
  and `WATERPLANE_*` read, imported after the facade's own flat imports and before the modules only slices
  import; safe because nothing assigns `process.env` at import — `hostshape` checks that.
  `tmux.ts` (S2) is the substrate (the only one): spawn inside tmux, re-attach, `tmux.conf`, the `live/`
  records and the orphan sweep; the tmux server/name constants are knobs so any slice may use them.
  `rediscover()` deletes a `live/` record only past a SUCCESSFUL `tmux ls` (`staleLiveIds`: absent
  from it, stamped with THIS server, older than 1 h, not held) — a failed listing is never an empty one.
  `convid.ts` (S3) finds which conversation a session is in (claude's project dir, opencode's
  store — exactly one candidate or none) and the running model; `health.ts` (S3) holds `noteFor`,
  the ONE direct `noteHealth` under `sessions/`, gated on `healthScope`.
  `ctxseries.ts` (S8) is a CLASS (`CtxSlice`, owns `ctxWindows`): the context gauge, the row's
  spark, the per-model window, and the context-series/tool-detail documents (`host-ledgers`). It also
  RECORDS a source session's series (`recordSource`): for a backend with no claude log and no store
  reader whose `context` fact is a source, each vetted sample newer than the last becomes a point,
  bounded by `MAX_SAMPLES` (newest last), kept in `<state dir>/ctxseries/<id>.json` (only a
  `STORE_FILE_RE` id), swept with `history/` and `summaries/`; a remove keeps it. The window is the
  sample's stated `window` (`windowFrom: "source"`), else the backend's configuration for that model
  (`"config"`), else none — never claude's table. Compactions come from `compactions()`, each answer
  vetted whole, marked as claude's are.
  `roster.ts` (S9) is a CLASS (`RosterSlice`): the recent shortlist, the reopen stack (each row built by
  `closedRowOf` — **`closedBy` is named by whoever calls `remove`/`kill` (`s.closeBy`), the exit path
  only infers `limit`/`exited` for a session nobody killed; every fact optional, absent = unknown**), stars, pins and
  the prompt labels, the watched ids and the per-session plugin state (toggles, the "let <plugin> answer" switch — memory only, so a restart puts it back OFF — and badges), `rename`; it reads its four files
  in the constructor, which is why the hub exists before it (the closed rows ask `hasLiveTmux`).
  `wall.ts` (S6) is a CLASS (`WallSlice`, owns `autoContinueOn`, `limitCfgPath`, `resumeMode`): the
  auto-continue config, reading a block off screen + log (`checkLimit`) and the continue ladder; the
  resume queue's state is reached only through `core`. It reads `limit.json` LAST of the files.
  `resume.ts` (S7) is a CLASS (`ResumeSlice`, owns the `resume*` state bar `resumeMode`, the guard and
  gap timers, and the revived pairings): the resume queue, resurrection of a limit-exited session and
  `revivedSessionFor`. It reads `revived.json` after the roster's files and before `limit.json`.
  `turn.ts` (S5) is stateless functions over the `Session` record: the turn flag (`setTurn`/`markIdle`),
  the hook lifecycle (`onHookEvent`, `routeHook`, the turn watch and Stop verify), the submits
  ring and the turn queries. Two subjects were cut out of it when it reached the 900-line cap
  (2026-10-28): `askwatch.ts` (the prose question — `checkAsking`/`setAsking`/`ackAsking` —, the
  CLI's own proposal `checkCliSuggestion`, a plugin's `setSuggestion`) and `agentpoll.ts` (the
  agents and background shells under a session, `checkAgents`, polled async). `turn.ts` reaches
  both through `core` (`checkAsking`, `checkCliSuggestion`, `checkAgents`); the facade wires them.
  `boxes.ts` (S4) is stateless functions: the choice box — when to look (`scheduleChecks`, the
  earliest-wins `armPromptCheck`), reading it (claude's and opencode's), publishing it, the
  sign-in link, `awaitingInput`, and the two answer walks (`choosePromptBox`, `submitPromptBox`).
  `drive.ts` (S10) is stateless functions: the public verbs — typing in (`input`, `write`, the tmux
  pan and copy-mode exit), readiness for automation (`waitReady`, `autoFireBlocker`), `resize`,
  `kill`/`detach`/`reattachById`/`remove`, and reading the screen back (`scrollback`…`idleMs`).
  `record.ts` (S11) is stateless functions: the prompt history and its capture, the reader's
  transcript, search, the tab name (`nameTab`/`nameNow` — the one unattended `claude -p` spend here,
  `host-spenders`), the `history/`+`summaries/` files, `lastTurnOf`. **There is NO per-turn AI
  summary** (removed 2026-10-01: it was the biggest unattended cost). **`nameTab()` is the ≤4-word
  name a phone TAB wears** (and the session header shows in FULL) (`SessionInfo.tabTitle`): its ONLY
  input is the session's FIRST PROMPT (`firstPromptOf`, `history[0].text`, ≤1000 chars) — never the
  screen, a summary or a later prompt. Its flags are CLAUDE.md's (no thinking too), gated on the field being ABSENT so it fires
  once per session ever (the first `idle` after a prompt exists; `s.nameAsked` stops a refusal being
  re-bought) — a tab that renames itself cannot be learned — persisted as `{tab}` in
  `<state dir>/summaries/<id>.json` (old files' `text`/`len` ignored; a restart must never rename every
  tab), and refusing through `shared/naming.ts`'s `cleanTabTitle` rather than guessing.
  **`nameNow()` is `nameTab` asked BY HAND** (`session.name`): one call off the first prompt PLUS the last 4 non-command prompts (`recentPromptsOf`; the automatic pass stays first-prompt-only),
  holding `s.naming` so the automatic pass cannot land behind it; no prompt yet ⇒ a sentence, and
  every failure is a SENTENCE and the existing name STAYS.
  `lastTurnAt` (`lastTurnOf`) is read from the CLI's own OUTPUT, never the log's mtime and never
  `idleSince`. Both per-session stores (`history/`, `summaries/`) are unwritten by `remove()` and
  otherwise ONLY by `tmux.ts`'s `sweepSessionStores`: orphans **older than 7 days**, armed once off
  `rediscover()`.
  `links.ts` is stateless functions: a SHELL session's `links` (`ShellLink`) — `addBrowserLink`
  (the `$BROWSER` shim via `POST /api/shell/open`, kept 10 min) and `setScreenLinks` (the screen
  reader's list, `at` kept per URL; `armLinksCheck` reads `shelllinks.ts` on the quiet tick) merged in ONE place; only for `caps.turns === false`, emit on a
  change only, absent when empty. A shell (`backends/shell.ts`, `caps.turns: false`) has no idle
  ping, no model-made tab name (static `shell · <repo>`) and gets ONE Return per delivery. Before
  typing, `deliverrun.ts` asks `shellLineFacts` (tmux `pane_current_command`, by NAME — the PTY's
  `?2004h` is tmux's own, never the pane's): a program in front ⇒ `retry` naming it (unless
  `awaitingCode`); a newline ⇒ one bracketed paste for zsh/fish, refused for anything else. A
  shell's create needs `origin.kind: "hand"` (`shellOpenRefusal`), its pane drops the daemon's
  `*_API_KEY`/`*_KEY_FILE`/`*_KEYCHAIN` (`LaunchPlan.dropEnv`), and it writes no prompt history.
  `livemode.ts` is stateless functions: `SessionInfo.liveMode`/`.ultracode` off `permmode.ts`
  (`checkMode` on `markIdle`'s quiet tick, `recheckMode` under constant output; a null reading DELETES `liveMode`, `ultracode` is sticky;
  memory only) and `setMode` (`session.mode`): one shift+tab via `write`, re-read the LIVE grid until
  the footer changes, stop on the target / a repeat (not in the cycle) / 6 presses; refused in words
  with a box open or the footer unreadable; serialised per session (`modeChain`). Never counts positions.
  Stateful slices are built right after the hub, which is built first in the constructor.

### `shells.ts` — the full discriminator and kill walk-through

- `shells.ts` — what each background shell is actually DOING, off `ps -axo
  pid=,ppid=,pgid=,etime=,time=,command=` (memoised 2s). **The discriminator**
  (`isShellWrapper`): a direct child of the CLI's pid, in its OWN process
  group, running the CLI's own shell-snapshot wrapper — `pgid !== cliPid`
  alone is what keeps MCP servers and `caffeinate` out, since both are CLI
  children too but share its pgid. `shellsUnder` walks each wrapper's
  descendants that stay inside its OWN pgid; `workers` is that group minus the
  sleep/pipeline utilities (`sleep`, `tail`, `head`, `zsh`, `sh`, `bash`,
  `cat`, `grep`, `wc`, `cut`) — zero means the shell is, right now, only
  waiting on something. `evalText` unescapes and caps the eval'd command at
  240 chars; the transcript join (`shellTranscriptFacts`/`joinShellFact`,
  reusing `agents.ts`'s `readTail` over the tail 512 KB of the conversation
  log) matches a wrapper's command against a Bash tool call's own by
  whitespace-normalised equality to recover `description`/`taskId`/`launch` —
  no match ⇒ those fields stay absent, never guessed. `shellOutputStat` only
  fills `outputAt`/`outputBytes` past 0 bytes: most of these commands redirect
  their own output, so an empty file is silence by design. CPU movement is
  tracked per WRAPPER pid across polls (`trackCpu`/`pruneCpuTrack`) —
  `cpuMovedAt` is absent on a shell's first ever reading, the honest "can't
  tell yet" `@waterplane/shared`'s `shellBucket` reads off it (`workers === 0` wins
  there BEFORE the CPU-moved check, or a real wait loop's own `sleep`/`pgrep`
  tick reads `working` for the whole quiet window). **Any throw anywhere
  in `readShellList` degrades the WHOLE list to absent**, never a partial one
  with a wrong-looking row. **`isShellWrapper`'s shape also matches a LIVE
  FOREGROUND Bash call** — same ppid, same own-pgid, same wrapper — so
  `SessionShell.foreground` is set whenever the transcript join could not
  PROVE this was ever launched to the background and the CLI's own record
  still says `"busy"` (idle, `"shell"`, means every wrapper left is a
  survivor); `foregroundWrapperPids` is the same call without the
  CPU-tracking/output-stat/cap work, for a KILL pass that only needs the
  pids. `killShellGroup` (driven by WP3's `shell.kill` route and by
  `drive.ts`'s close path) takes an injectable `KillShellDeps`
  (`rows`/`readPs`/`kill`/`sleep` — real `ps`/`process.kill` by default) so a
  test can drive its whole refusal ladder with no OS process tree, and so
  `stopShellsUnder` can share ONE fresh precondition read across a whole
  close pass instead of one per group; it re-checks every precondition
  (still a wrapper under this cli, still its own group leader, its start
  time still within 2s of the one the caller last saw) before signalling:
  SIGTERM, then SIGKILL after 3s for whatever in the group is still alive —
  re-checking `ppid` again right before that SIGKILL — and **a survivor
  after the SIGKILL is `ok: false, reason: "that shell did not stop"`**,
  never a false `ok: true`. `packages/host/test/shells.test.mjs`.

### `screenlog.ts` — the measured case

- `screenlog.ts` — **the desktop's scrollback, RECORDED, because it cannot be read back.** Measured
  on 2.1.267: every pane is `history_size=0 alternate_on=1`, so the CLI draws in the ALTERNATE
  screen, which keeps no scrollback — a replay of the whole ring answers with ONE SCREEN (a session
  of hours came back as 31 lines), and tmux's `capture-pane -S -` says the same. One live headless
  VT per session, fed as the bytes arrive, its grid diffed on a settle with `@waterplane/shared`'s
  `absorbScreen` — the SAME rule the phone uses; what differs is the vantage point, and that IS the
  fix (no gaps ⇒ no unanchorable jumps ⇒ no screens archived twice). **`history` is the honest half**:
  false means nothing beyond the current grid yet, and the phone must then keep its own archive.
  `e2e-screenrec.mjs`.

### `deliver.ts` — the composer viewport, measured

**The composer is a VIEWPORT, not a field**: it is
  sized off the TERMINAL's height and the text scrolls inside it, so a prompt longer than the box
  draws only its TAIL (measured on 2.1.267 at 56 cols: 3 rows at a terminal height of 12, 5 at 20,
  all 14 at 40) and the head every rule asks for is off the top — 45% of every delivery between 300
  and 800 chars came back `unconfirmed` against 17% of the short ones, and under 800 there is no
  placeholder to rescue it. A box whose WHOLE contents are a window onto the text is an echo
  (`composer.ts`'s `scrolled`, `SLICE_MIN` 40), asked as a SUBSTRING not a suffix because `settle.ts`
  asks minutes later at whatever scroll the reader left. `e2e-scrollcomposer.mjs`. 

### Second trim pass: clauses with a measured number or a story and no imperative (verbatim)

- Stateful slices (`ctxseries.ts`, `roster.ts`, `wall.ts`, `resume.ts` are classes) are built right after the hub, which is built first in the constructor; `turn.ts`, `boxes.ts`, `drive.ts`, `record.ts`, `links.ts`, `livemode.ts` are stateless functions. `knobs.ts` is every module constant and `WATERPLANE_*` read, imported after the facade's own flat imports and before the modules only slices import; safe because nothing assigns `process.env` at import — `hostshape` checks that.
- A shell (`backends/shell.ts`, `caps.turns: false`) has no idle ping, no model-made tab name (static `shell · <repo>`) and gets ONE Return per delivery.
- The miss sweep sends no Esc and no ctrl-U while a turn is active — it was interrupting the turn and deleting the interjection that had landed.
- the replay TEARS mid-turn and strands the live composer above stale rows, which cost ~30% of deliveries.
- at the OLD DEPTH (`FALLBACK_ROWS` 40, not the anchor's `ROW_WINDOW` 100: its slash allowance accepts a hit at any height, and `/` starts every path in every tool result).
- **The composer is a VIEWPORT, not a field**: a prompt longer than the box draws only its TAIL, so the head every rule asks for is off the top — a box whose WHOLE contents are a window onto the text is an echo (`composer.ts`'s `scrolled`, `SLICE_MIN` 40), asked as a SUBSTRING not a suffix because `settle.ts` asks minutes later at whatever scroll the reader left.
- (… the same `ROW_WINDOW` as `deliver.ts` — a narrower one here made a tear confirmable there and invisible here) — this CLI scrolls, so a prompt that already RAN sits in the visible tail verbatim.
- but reaching that verdict after a full opencode store read is a fold per settled session on the loop that pumps every PTY.
- …read off the CLI's own logs (`subagents/agent-*.jsonl` + its `.meta.json`), because a BACKGROUND agent outlives the turn that launched it and the reader called that state "idle — nothing running".
- `readCliStatus` is a thin wrapper over it kept for its existing callers.
- The CLI draws in the ALTERNATE screen, which keeps no scrollback (a replay answers with ONE SCREEN; `capture-pane -S -` says the same).
- …the SAME rule the phone uses; what differs is the vantage point, and that IS the fix (no gaps ⇒ no unanchorable jumps ⇒ no screens archived twice).
- (… no unconfirmed delivery — NOT the hooks: agent-driven and post-restart turns never have a hook turn)
- the old 24-attempt cap gave up in under 4 h against a window that resets days later.
- never `isBlocked` wording (the retired oracle's blocklist, core's now)
- its measured rules are in the opencode extension's README (`packages/extensions/opencode/`, private, not in the public tree).
- Injects `SessionStart`/`UserPromptSubmit`/`Stop`/`Notification`/`SessionEnd` hooks that curl `POST /api/hook` — the positive turn-boundary signal; no pipe ⇒ silence heuristics. Every `curl` the host writes (these, the `$BROWSER` shim, the calls in an agent's texts) passes `--noproxy '*'`: curl gives a request for 127.0.0.1 to `http_proxy` too, and the body holds the prompt. `claude` with a local model and `opencode` do the same, so with a proxy set `ptyenv.ts` `loopbackDirectEnv` adds this machine to `NO_PROXY`, for the panes and the daemon (`loopbackproxy.test.mjs`).
- Clamped, never refused, and the clamp is what heals a session already stuck small.
- There is NO per-turn AI summary (it was the biggest unattended cost).
- Polled, never evented (no hook fires for an agent, and the parent log is asleep while one runs)
- (the ONE copy, persisted to `live/` by `persistLive` off the LIVE session so a field-by-field rewrite cannot drop it)
- …compiled by `tsconfig.extensions.json` into `dist/extensions/` so `dist/main.js` never moves
- Loader: `<config dir>/plugins/*/` + `plugin-paths.json` `{paths}` (`~` expanded, deduped by realpath),
- Enabled flags in `<state dir>/plugins.json` (absent ⇒ on), values in `<state dir>/plugins/<id>/settings.json`, a `plugin.set` refused WHOLE in words.
- `handle()` answers the registry's `call()` — what the generic `plugin.call` will route to.

## `recover/` — the recovery primitives

`recoverwrite.ts`, `giveuplatch.ts`, `blockpush.ts` (2026-11-02) and `wavegate.ts` (below).
Phase C1 of the blocked-sessions consolidation. Two recoveries typed the same blind `continue` with
two copies of the same lines — the account wall (`sessions/wall.ts`'s `doLimitContinue`) and the net
retry (`sessions/apiretry.ts`'s `fire`) — and the wall had two give-up paths, one of which skipped the
latch. The PRIMITIVES now live in a flat folder both slices may import (a slice never imports a
slice; `boxkit.ts` is the precedent); the POLICY — the ladders, the resume queue, resurrection, the
stall probe, what a busy session means — stays with the slices.

**`recoverwrite.ts` — one writer.** `continueBlocker` is one ladder in one order (gone, halted,
wall, turn, box, unsettled), each question switched on by the caller's policy: the net asks all of
them; the wall does not ask about a running turn (a wall-rejected turn can end without a hook that
clears the flag) nor about an unreadable dialog, and its own stop-and-wait menu is not a foreign box.
The halt latch is read for both — before, only the net checked it; the wall relied on the halt
killing every session. `writeContinue` types the menu answer (raw, as a tap would), `continue`, then
Return 250 ms later, the history row and the `sent.json` row (`source` per kind: the wall's `limit`
for usage AND spend — a new `SentSource` is a wire change — and `netretry` for the net). After each
pause it asks the caller's `stillOurs`; a session that stopped being ours gets no Return and no
prompt row (the wall used to press Return into a session that had died in the gap).

**Blind, never `deliver.ts` — measured, not assumed.** `deliver.ts` would add the echo proof that
`continue` reached the composer, and costs: (1) an unconfirmable verdict registers an open delivery
whose `absent` verdict makes the HOST type the text again up to `RESEND_TRIES` times — a second
recovery outside the ladder, the wave gate and the cap; (2) up to five Returns until a hook proves a
turn STARTED, and a `deliver.submit` miss filed when none does — a CLI behind a wall need not start
one, so every ladder attempt would read as a broken CLI; (3) the echo-miss sweep's Esc closes "a view
over the composer", which at a wall is the CLI's own menu; (4) every deliver write calls off a pending
net retry unless the own-write mark covered the whole ~50 s delivery, a person's keystroke included;
(5) `waitReady` (up to 45 s) would hold the resume queue's one slot. Neither recovery needs the echo
to decide anything: the wall verifies on the next idle scan (limit rule 1, the banner below our
echo), the net on the next turn end's log row.

**`giveuplatch.ts` — one latch, one transition.** Per session (`Session.gaveUp`), per LANE: `wall`
(usage and spend are one `SessionLimit`, one wait) and `net` (one episode, first rung to a served
reply, a person typing, a wall, or "Retry now"). `giveUpOnce` runs its announcement exactly once per
episode; `endGiveUp` re-arms it where an episode ends or a new one begins; `holdGiveUp` takes it
silently for a stall restored from `live/`. The wall's max-attempts branch now gives up through
`noteGaveUp` (it pushed `gaveup` past the latch). The net's STALL ENTRY is its transition — out of
rungs, the halt, or a standing give-up adopted at boot — and a probe that gives up again falls back
into the same stall silently. The net has no push yet: `limit` is the person's usage-limit switch and
`info` never counts, so a stalled-work push needs a notification kind of its own (a shared change,
Phase D/E); until then the transition is a log line.

**`blockpush.ts` — the words per kind.** `wallEventWords(phase, id, info)` returns the decision-log
row, the push and the attention it resolves for one `limit` event; `server/sessionEvents.ts` does
only the IO. A spend wall is "Out of credit", its plan the one try at a reset somebody can name or
"add credit or raise the spend cap, then resume" — never "Usage limit", never a retry cadence. The
usage limit's undated plan no longer says "every N min" off `LIMIT_RETRY_MS` (only the hold-off after
a failed resume now): it names the booked next try when there is one, else says the tries widen.
Every string is checked against `detectLimitText`/`detectSpendText` (a session printing it must not
block). Pinned by `packages/host/test/recoverwrite.test.mjs`.

**`wavegate.ts` — one wave gate per scope (Phase C2).** The account wall's resume queue had the
rule worth keeping — when several blocked sessions come due together the FIRST goes alone, and only
its proof that the block lifted lets the rest go — woven into `sessions/resume.ts` with the limit's
policy. The rule now lives in `WaveGate`, which knows ids, never sessions, and asks a `WavePolicy`
for everything else: `order()` (who is in line, best first, derived on demand — a waiting id missing
from it stopped being eligible and is dropped), `mode()` (`one`/`repo`/`all` once proven),
`group(id)` (for `repo`), `dispatch(id)`, `holdFor(id)` (the hold after a `blocked` verdict),
`publish()`, the gaps and the settle guard. The gate owns waiting / in flight / proven / forced /
the hold / the gap timer / one settle guard per dispatch — the same two timers the resume queue
had, moved (`hostpins`). Verdicts: `resumed` proves the wave; `blocked` withdraws the proof and
holds the rest; `gone` frees the slot and proves nothing (a park, a cancel); `timeout` likewise.
A forced request (a person's tap) overrules the hold and the gap, never the first-alone rule.

Two instances today. **Account** (`resume.ts`'s `limitWave`): today's queue unchanged — order is
`resumeOrder` (go-first taps, starred, longest blocked), the mode is the person's `LimitResumeMode`,
dispatch resumes in place or reopens with `--continue`, a request clears the booked
`nextAttemptAt`, `blocked` holds for `LIMIT_RETRY_MS` and re-books every attempt inside it; the wire
stamps (`limit.queuePos/resuming/first`, `limit.config`) are unchanged. **Host** (`apiretry.ts`'s
`netWave`, owner decision 2026-11-02: one wave per host): a rung, a park's look-again, a stall probe
and *Retry now* ASK the gate; its dispatch is `fire()`. Alone, a session goes at once, so a single
session's ladder timing is what it was. With several due, the oldest give-up types alone; proof is
its served reply — the turn end, or a served row in its log, looked for every 5 s while the turn
runs (a served turn can run for an hour; the rest should not wait for it), with a 10-minute ceiling
(`timeout`: the next one probes alone). Its fresh give-up holds the rest BY ID (`{ by: id }`): they
wait for that session's own next rung, so one ladder runs per host instead of one per session, and
no clock races the probe's own timer. The hold outlives the holder's park (a box or a moving screen
releases its slot `gone`, learning nothing): it goes first again when it asks, and the rest never
inherit the probe while it waits — measured, `e2e-netretrywave.mjs` failed that way first, since a
first rung lands inside the 3 s quiet window and always parks. Any fresh give-up makes the wave unproven again. The mode is
always `all`, 1 s apart: an outage proven over is over for every session, and each was already
running in its checkout — `repo` would only delay a state the person had. Held sessions say so on
their existing line (`why`: `NET_WAVE_WHY`, `nextAt` = the probe's next rung when known) and spend
no rung; behind a STALLED probe they read stalled too (`probe: true` ⇒ `netRetryStalls`), so work
waiting on them is not mistaken for silence. Behaviour changes: *Retry now* waits while another
session's probe is in flight (before, it typed at once); several sessions failing together no longer
each run their own ladder. Pinned by `packages/host/test/wavegate.test.mjs`.

**`authgate.ts` + `sessions/signinwait.ts` — the sign-in episode (Phase D1a, 2026-11-02).** The
third gate instance, at ACCOUNT scope, event-shaped. A sign-out is an account fact: every session of
that account stops on its next turn (`StopFailure authentication_failed`, which `turn.ts` marks
`signedOut`), and one sign-in fixes all of them — so they are ONE episode, the person is told once,
and signs in once from any of them.

- **The account key** (`SignInSlice.accountOf`): a session of the `claude` backend, keyed
  `claude|<config dir>`. Every pane inherits the daemon's `CLAUDE_CONFIG_DIR` (`tmux.ts`), so all
  claude panes share one credential store. `claude-local` and `claude-endpoint` launch with a token
  of their own (`ANTHROPIC_AUTH_TOKEN`) that neither `/login` nor `claude auth status` speaks for, so
  an auth failure there never joins; their per-session signed-out bar stands as before.
- **Members** join on every refusal (the hook router calls `signInSignedOut` on each
  `authentication_failed`) and are kept past the on-screen `signedOut`/`login` flags, which the
  `/login` flow clears while the stopped turn still needs its `continue`. A member leaves when its
  own continue got through, when a turn NOT ours starts in it (a person continued by hand), when a
  wall or a running turn takes it over, or when it ends. **Raw keystrokes do not make it leave**:
  `/login` is typed into a member. The wire is `SessionInfo.signInWait` (`since`, `signedInAt`,
  `queued`, `continuing`, `unsure`); `blockOf` reads `needsYou` "signed out", then `waiting` "signed in again —
  continue?", `waiting` queued, `retrying` in flight, `needsYou` `SIGNIN_UNSURE_DETAIL` while the
  host cannot tell — and a sign-in link on that screen outranks it all. `blockWallOf` keeps it a wall: automatic work never types into it unasked.
- **Confirmation by poll + evidence.** While the episode has members and is not confirmed,
  `claude auth status` is read every `WATERPLANE_SIGNIN_POLL_MS` (30 s), fresh
  (`claudeSignInState(bin, now, 0)` — the reader's 5-minute "in" cache is the stale answer), and at
  once on EVIDENCE. **"in" counts only after this episode read "out" or saw STRONG evidence**: a
  credential the API refused can still read "in" locally, and confirming off it would ask the person
  to continue into the same wall. Strong: another session's served `Stop`, or the CLI's own
  post-login row on the screen a sign-in link just left (`login.ts`'s `loginSucceeded`: `Login
  successful.` [+ `Press <key> to continue…`] as a WHOLE row in the last 12 non-blank rows, measured
  in the 2.1.x binary). A link leaving the screen WITHOUT that row is weak (an Esc out of `/login`,
  a scroll and a resize retire it too): it buys a read now, which confirms only as an "in" following
  an "out" of this episode. No member ⇒ no read at all; confirmed ⇒ the poll stops.
- **Bounded poll, and "cannot tell".** Each "in" that proves nothing doubles the next delay up to
  5 min (an "out" or evidence resets it), so a stale credential — or a sign-in done on another
  machine — costs at most one `claude auth status` per 5 min. After two such reads with no "out"
  EVER read this episode, members wear `signInWait.unsure`: the reader will never confirm, so the
  phone offers continue ("continue if you have signed in") instead of a wait that never ends. An
  "out" clears it; nothing is typed without the tap either way.
- **Ask, never type** (owner, 2026-11-02). A confirmation stamps `signedInAt` on every member and
  pushes ONCE; nothing is typed. The person's `signin.continue {ids}` (durable, ackId) is the only
  way a continue is typed — taken even before a confirmation (the person may know better; the phone
  offers it after). Non-members are named back in the ack's `reason`.
- **The wave.** One `WaveGate` per episode: `holdFor` = `{ until: Infinity }`, every request
  forced, mode `all`, 1 s apart; dispatch = `writeContinue` kind `auth` (sent-log source `signin`,
  actor `user`). Verdicts: our continue's turn ends on a served `Stop`, or still runs 15 s with no
  refusal ⇒ `resumed` (the member leaves, the rest go); a fresh `authentication_failed` ⇒ `blocked`:
  the episode is back to "signed out", the queued rest are taken OUT of line (a later sign-in ASKS
  again, it never types on an old tap), the poll starts over needing a fresh "out" or evidence, and
  — only if the episode had been confirmed — ONE `stillOut` push under the same key takes back
  "signed in again". A box, a moving screen or a person's words in the composer (`draft`, below)
  parks the member (slot freed, asked again in 5 s, at most 12 times) — on the SAME tap, so the
  re-ask is stamped with the episode's `generation()` and dropped once the episode went back to
  signed out or ended (a parked member is outside the gate's queue, so dropping the queue alone
  missed it: a refused first then had the parked one typed into with no new tap). A turn ending
  with neither verdict, or none starting in 60 s, frees the slot and leaves the member waiting for
  a tap. `lift()` is not used: no event releases continues by itself.
- **"Through" is a heuristic.** `resumed` = a served `Stop`, or our continue's turn still running
  15 s with no refusal. A slow refused turn can read resumed; the rest then go, hit the same
  refusal, and reset the episode to signed out — each typed only on the person's tap, never
  unasked. Likewise a durable `signin.continue` queued on the phone before a failed wave can arrive
  and type ONE continue into a still-signed-out session: by design — the person tapped.
- **Pushes**, notification kind `signin` (attention, key `signin`, `open: {to: "blocked"}`): "Signed
  out — N sessions stopped" 2 s after the first join (sessions failing together are one count),
  "Signed in again — continue the N sessions that stopped?" on each confirmation (the second
  replaces the first under the key); the episode emptying resolves it. Words: `blockpush.ts`'s
  `signInWords`.
- **Across a restart**: `signedOut` and each member's `since` ride in the `live/` record
  (`LiveMeta.signedOut`/`signInSince`, rewritten on the signed-out edge and on join/leave), so the
  auth wall and the intents' hold behind it survive `npm run restart`; the episode re-forms from the
  re-attached members (`SignInSlice.restored` → `AuthEpisode.restore`) with NO push — a restart is
  not a transition. A tap, a park and a confirmation are not restored: the host reads the account
  again and asks again.
- **Never over a draft** (all three recoveries, `recoverwrite.ts`'s `continueBlockerNow`): before
  the first byte, the live composer is read with `composer.ts`'s `composerReading` — the plain render
  vs the dim-blanked one, the rule delivery's `composerHoldsOnlyHint` asks — and a PERSON's words
  there are the `draft` rung: typing `continue` + Return would submit "<their draft>continue". A dim
  hint or proposal is an empty box; a screen with no placeable composer is no opinion (as before).
  The wall treats `draft` as its busy path (slot released, re-armed in a minute, no attempt spent or
  announced — also when the composer reappears under its own menu, `writeContinue`'s `draft`, whose
  menu-answer row then says "menu cleared, continue held: words in the composer") and SAYS so:
  `SessionLimit.held` (`LIMIT_HELD_DRAFT`) until the next attempt, another blocker or the clear, so
  `blockOf` gives the reason as `detail` with `nextAt` null — the re-armed time is only the next
  look, and a countdown lapsing every minute is what the wall must not show. The `limit` "attempt"
  event fires only once `continue` + Return went out. The net retry parks ("words in the
  composer"), backing off per episode while the words stay (`draftParkMs`: the park,
  `WATERPLANE_NET_RETRY_PARK_MS` 30 s, doubling to 5 min; any other look resets it) — each look
  replays 100 rows. Sign-in parks as above.
  Pinned by `packages/host/test/authgate.test.mjs`, `recoverwrite.test.mjs`, `scripts/e2e-authretry.mjs`
  (the stub's `STUB_AUTH_FILE`) and `scripts/e2e-netdraft.mjs` (`STUB_COMPOSER=frame` +
  `STUB_DRAFT_FILE`: the rung against the real composer shape).

## `toolloop.ts` + `sessions/loopwatch.ts` — a tool loop, told, never stopped

Measured 2026-10-31: qwen3-vl under `claude-local` (the real `claude` CLI against Ollama) ran 20 minutes and made 499 tool calls. 473 of them, back to back, were the SAME Grep (same input) answered with the SAME result, each followed by the same sentence ("I will now search for the correct string to replace"). Nobody was told. Across 4,000 ordinary session logs on this desktop the longest run of identical completed calls was 2.

So the rule (`toolloop.ts`, pure, `packages/host/test/toolloop.test.mjs`) is exactly that shape and nothing looser: a run of completed tool calls whose name, input (key order ignored) and result are all identical. `WATERPLANE_TOOL_LOOP_AT` (default 20, `0` off) is where it speaks — ten times the longest real run. Calls that all FAILED alike speak at `WATERPLANE_TOOL_LOOP_FAIL_AT` (default 5): on 2026-12-31 a local model ran one failing command 45 times and was told at 20. A test-fix-retest loop changes its result or puts an Edit between; a long run of different Reads differs in input; neither can build a run. A result whose call the cursor never saw breaks the run, so a doubt is a miss, never an alarm. A person's prompt breaks it too; a sidechain or meta row is neither progress nor a call.

The output is the existing follow-up flag, `FollowUp.by: "host"`, with the loop in one line ("looks stuck: the same Grep call 20× in a row over 1 min, same result each time — nothing was stopped"). It was chosen over a new field or message because the flag already does everything the signal needs: it rides `SessionInfo.followUp` on the roster, pushes (`followUpPushText`, attention level), shows on the phone's bell and row in its own colour (`--fu-host`), counts in the flag filter, and only a person's tap clears it. `by: "host"` keeps the claim honest — it is not the session's agent asking — and is additive: an older phone's `cleanFollowUp` drops the unknown setter, so the flag is absent there, never misattributed. A flag somebody else already set is never overwritten. One flag per run (`told`); only a different call or a person's prompt re-arms it, so a loop that keeps going after the person cleared the flag is not re-flagged.

Nothing applies itself: no Esc, no halt. The person stops the session with what exists (the key row, close, halt).

Cost: ridden on the agent poll (`sessions/agentpoll.ts` → `core.checkToolLoop`), so it is asked only while a turn or an agent runs, every `WATERPLANE_AGENT_POLL_MS`. The cursor starts at the log's size when first asked — a long conversation is never read whole — and moves on by whole lines (`ctxlog/ctxcursor.ts`'s `readRange`, at most 8 chunks a tick). Only a backend whose log is claude's jsonl is asked (`derive(b).keepsClaudeLog`). A plugin backend (Copilot, opencode) stays silent today; it could feed the same pure core later from its own tool-call record (a `sources.turns` event or store reader handing `(name, input, result)` triples to `feedLoopRow`'s signature), without a new phone signal.

## Small core modules (2026-11-27)

- `binguard.ts`: is a backend's binary there to spawn, and if not, why, in a sentence. A package-manager upgrade unlinks the command for the minutes it takes to unpack, and a session started then used to show tmux's bare exit.
- `composerrules.ts`: the composer's own full-width rules above and below its input row. The constant is shared with `prompt.ts`, deliberately not the semantics: that file asks whether a dialog was answered, this one asks whether this is the box being typed into.
