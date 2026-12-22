# Ideas worth stealing

waterplane drives the real Claude Code CLI on a desktop from a phone. Building that meant solving a
number of problems that anyone building around coding agents runs into. This page lists the
solutions that work outside this project too: the problem, the idea, and the file to read.

It is written for people and for coding agents. The code is [MIT licensed](../LICENSE): copy it, or
take the idea and write your own. To have your agent do the reading, use the
[prompt in the README](../README.md#let-your-agent-steal-from-it).

## Keeping a session alive

**Run the agent inside tmux, and make your server a mere viewer.** If your daemon starts the CLI
itself, restarting the daemon kills every running agent. Here each session lives in a private tmux
server, the daemon attaches to it like any other client, and after a restart it finds the sessions
again from small records on disk. Read [`sessions/tmux.ts`](../packages/host/src/sessions/tmux.ts)
and [the note on it](notes/protocol-and-security.md#session-substrate-tmux-the-only-one).

**Record the scrollback as it happens.** Claude Code draws in the terminal's alternate screen, which
has no history, so what scrolled away cannot be asked for later. The daemon therefore watches the
screen and keeps the lines as they leave it. Read
[`screenlog.ts`](../packages/host/src/screenlog.ts).

## Sending a prompt exactly as often as you meant to

**Give every send an id, and remember the ids you have handled.** On a bad connection the phone
cannot know whether a prompt arrived, and a plain retry runs it twice. Here the phone repeats the
send with the same id, and the desktop answers a repeat with the first verdict and types nothing.
Read [`acks.ts`](../packages/host/src/acks.ts) and the phone's queue,
[`core/queue/send.ts`](../packages/web/src/core/queue/send.ts).

**Typing into a terminal is not delivery.** The text is typed, looked for on the screen, submitted,
and checked again. "It did not arrive" and "I could not tell" are separate answers, and only the
first is retried. The unclear ones are settled later from the CLI's own conversation log. Read
[`deliver.ts`](../packages/host/src/deliver.ts) and [`settle.ts`](../packages/host/src/settle.ts).

## Reading a screen you do not control

**When in doubt, show nothing.** Choice boxes and the context meter are read off the CLI's screen
with patterns, and a CLI update can break any of them. A reading that is unsure comes back empty,
never as a wrong number, and a health record says which pattern stopped matching. Read
[`prompt.ts`](../packages/host/src/prompt.ts) and
[`clihealth.ts`](../packages/host/src/clihealth.ts).

**Let each new CLI version test itself.** Tests against a fake CLI pass while the real one has
changed. With the switch on, the desktop notices a new `claude` version and runs a small real session against
it once, for a few cents. It also keeps a masked sample of each screen it could read, which becomes
the next test fixture. Read [`server/clismoke.ts`](../packages/host/src/server/clismoke.ts) and
[`clifixtures.ts`](../packages/host/src/clifixtures.ts).

## Agents and the person in charge

**One gate for every answer a person did not tap.** Plugins may answer an agent's routine
questions, but only through one function that checks each condition itself: the person's switch is
on, the question on the screen is still the same one, and it is not a permission, trust or plan
question. Read [`answergate.ts`](../packages/host/src/answergate.ts).

**A folder is enough of an interface.** An agent that wants to show something puts a file in
`.claude/outbox/`, and it appears on the phone. Agents learn this from a short skill handed to each
session at launch with `--plugin-dir`, so there is one copy to maintain and nothing is written into
your repos. Read [`reposkill.ts`](../packages/host/src/reposkill.ts) and the text itself,
[`reposkilltext.ts`](../packages/host/src/reposkilltext.ts).

**Number the marks on a screenshot.** Three red circles on a picture leave the agent guessing which
one "this" means. Here each mark gets a number, painted on the picture and repeated in the prompt
with its position in percent, so both sides can say "number 2". Read
[`annNote.ts`](../packages/web/src/annNote.ts).

**Expect an agent to be the other writer.** Saving a file from the phone sends along the version it
was opened at. If an agent changed the file in the meantime, the save is refused instead of deleting
the agent's work. Read [`tree.ts`](../packages/host/src/tree.ts).

## What it costs

**Show the price of the next turn.** Every turn sends the whole conversation again, so the price
depends on what is already there and hardly on what you ask. On the author's desktop, 124 of 8,968
conversations in two weeks grew past 200,000 tokens, and those 124 used 76% of all tokens. A line
that says what the next turn costs here and in a fresh session is enough to change the habit. Read
[`sessioncost.ts`](../packages/shared/src/sessioncost.ts).

**Give your `CLAUDE.md` a size limit that a test enforces.** It is read again on every turn. This
repo's file once reached 148,582 characters although its first paragraph asked for less. Now a test
holds the size, details live in skills that load when needed, and the reasons live in notes. Read
[`claudemd.test.mjs`](../tools/claudemd.test.mjs) and
[the note on it](notes/testing-and-ops.md#claudemd-has-a-budget-because-it-had-a-sentence).

## Guarding the repo and the machine

**Run each check at the earliest moment it can run.** A rule broken at one o'clock and reported at
the push at four costs a new session. Cheap checks run right after the agent's edit, slower ones at
the commit, the rest before the push. When several agents share a checkout, a failure is only
reported to the agent whose edit caused it. Read
[`guards.mjs`](../scripts/guards/guards.mjs) and [`edit-hook.mjs`](../scripts/guards/edit-hook.mjs).

**A private network does not keep websites out.** A server on localhost or a tailnet can still be
reached by any web page open in a browser on that network, because WebSockets ignore the same-origin
policy. If your local server can start an agent, that page can run code on your machine. Check
`Origin` and `Host` on every request. Read [`origin.ts`](../packages/host/src/origin.ts).
