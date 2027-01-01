# A tour of waterplane

![Your phone talks to your own desktop over Tailscale: the waterplane daemon runs the real claude CLI in a terminal on your repos, and sends the screen, screenshots and builds back](assets/flow.svg)

What the app does, one feature at a time, with a short film of each. Your phone reaches your own
desktop, over Tailscale from anywhere (recommended) or on your own network, with nothing hosted and
no account; on the desktop, the waterplane daemon runs the
real `claude` CLI in a terminal on your repos and sends the screen, screenshots and builds back.

**Every image here is made by a script, from fictional data**, and redrawn from the current code,
so none of them is a picture of an older version: the demo journeys run against the built-in demo,
a pretend desktop with fictional repos, sessions and figures; the APK install is a recording of two
Android emulators; the diagram above is an animated SVG with a rendered gif fallback.

Sections with a demo end with a **try it** link. Add the query to the address of the app (or tap
**Try the demo** on the first screen of the Android app) to walk through it yourself. The demo line
at the top says it is a demo and how to leave, and its **More to try** button lists the headline
features, one plain sentence each.

## The start page

Write what should be done, or say it, or add a picture. waterplane reads the words and fills in the repo, whether it is a
new session or one that is open, the time and the model (a small model call on your desktop, which a setting turns off);
each is a chip you can tap to change it. Nothing starts until you tap the button, and the button says what it will do: *Start in todo-garden*. Under the box are your open tabs, with a field
to find one and a count of those waiting for you.

**Cockpit**, next to **Sessions**, is the page with every repo, its sessions, branches, backlog and counts. **Agents** says
who is working, what waits for you, what is scheduled next and how the desktop is. The app opens on the one you used last. The logo at the top left leads back to Sessions from anywhere.

## The first minute

<a href="https://waterplane-dev.github.io/media/first-look-32e6faf396.mp4"><img src="media/first-look.gif" width="270" alt="The real claude terminal on a phone works a typed prompt; a screenshot arrives, is circled and sent back, and the after screenshot shows the fix"></a>

*A short loop. [The whole walkthrough as a video](https://waterplane-dev.github.io/media/first-look-32e6faf396.mp4), with pause and seek.*

1. **A live session.** The real `claude` terminal in a fictional repo; the demo types a prompt
   into the compose box and sends it, then tool lines stream and the context meter ticks. It is the
   actual CLI, so every slash command and dialog is there.
2. **The reader.** One tap turns the same session into a reader: markdown rendered, tool calls
   folded, an outline of the turns. Another tap goes back to the terminal.
3. **A screenshot arrives.** Claude says it saved a screenshot; a notification comes up and the
   picture lands in the gallery.
4. **Mark it up and send it back.** Draw a circle on the button, type "make this bigger", send.
   The marked-up image goes into the prompt, and Claude answers with a fix and a new screenshot.
5. **What this prompt cost.** Under the finished turn: tokens in, out and cached, dollars at list
   price, and what the next turn will cost compared with a fresh session.
6. **While you're away.** A closing card offers three ways on: schedule against your week, what it
   cost, and repo health. The sections below are those, and the rest.

When Claude stops to ask which way to go, the choices come up as buttons: you tap one instead of
typing a number into a terminal.

Try it: `?demo=first-look`

## Your first app

On a desktop that has never run a session from the phone, the first-run card builds a hello-world
page: three questions, a list of what it will create, one Go.

<a href="https://waterplane-dev.github.io/media/first-app-54670d39d8.mp4"><img src="media/first-app.gif" width="270" alt="A fresh desktop's first-run card; a plan listing what will be created; Go copies a template and builds a page you open and tap on the phone"></a>

*A short loop. [The whole walkthrough as a video](https://waterplane-dev.github.io/media/first-app-54670d39d8.mp4), with pause and seek.*

The page it builds lands in `.claude/outbox/` and opens on the phone; the session then opens with a
suggested first prompt in the box. It needs a connected desktop, so there is no demo for it.

A project you create or clone from the phone opens its session with a set-up page on top: tick what
this repo should have, or skip it. It stays in the repo's ⋯ menu › *set up this repo*.

## Questions and documents without a repo

Not everything is code. A **workspace** is a plain folder on the desktop for questions, research and
documents. waterplane makes one called `Workspace` on first run, and it is listed above your repos on
Home. Starting a session there asks for a topic in a few words; each topic gets its own subfolder, so
unrelated work never mixes. Attachments, Images & documents and scheduling work as in a repo. A workspace has
no push, build or "no remote" mark. By default it keeps a local git history with no remote, and commits
for you when a session ends (files over 25 MB are left out). With no Claude account on the desktop, a
workspace session you start yourself runs on a local model. When a topic grows into a project, its
*Make it a repo* key moves the folder next to your repos and starts git there; adding a remote is up to you.

## What Claude made, on your phone

<a href="https://waterplane-dev.github.io/media/gallery-and-files-6e397fb379.mp4"><img src="media/gallery-and-files.gif" width="270" alt="The gallery lists what Claude left in the outbox: a markdown file, a live HTML page and a screenshot open on the phone"></a>

*A short loop. [The whole walkthrough as a video](https://waterplane-dev.github.io/media/gallery-and-files-6e397fb379.mp4), with pause and seek.*

Whatever Claude leaves in `.claude/outbox/` shows up on the phone as a picture or a file, with a
badge on the repo that has something new. You can open it full size, mark it up and send the note
back, or download it. Files you pick on the phone go the other way, into `.claude/inbox/`.

Try it: `?demo=gallery-and-files`

## Build an APK, and other phones install it

*Android app developers only (optional).*

<a href="https://waterplane-dev.github.io/media/apk-install-e1823cb861.mp4"><img src="media/apk-install.gif" width="490" alt="Your phone circles a spot on a screenshot of the app, Claude Code adds a logo there, the build runs, the notification on the phone with the app (a second one here, or the same one) says the update is ready to install, one tap on Install updates it, and it opens with the logo in the circled spot"></a>

*Loops. [The whole walkthrough as a video](https://waterplane-dev.github.io/media/apk-install-e1823cb861.mp4), with pause and seek.*

A build command saved for a repo runs from the phone without a Claude session, so it spends no
tokens. Install the app it makes once from waterplane; from then on every phone that has it, running
the developer build of the Android app, downloads and installs each new version by itself. **Android
apps** in the phone's menu shows which updates wait for a tap, and each app has a page with its versions, a switch
for *Updates by itself* and a button that builds a new one. This film is a real recording of two emulators, not the demo: the demo shows
only the build sheet, because Android's own installer is never faked in a web page. In it, a
screenshot of the app is marked up in the annotator and sent as the prompt; the session's `claude`
there is a scripted stand-in (no model, no tokens) that places the logo at the circle's position, and
the build, the download and the install are the real ones. *Updates by itself* is switched off for that app
in the film, so you see the notification with its **Install** button.

## Have the answer read to you

<a href="https://waterplane-dev.github.io/media/read-aloud-5ed35d295e.mp4"><img src="media/read-aloud.gif" width="270" alt="A long answer is read out: the player says the main point in short, then the question Claude asks, and then a sentence as it is written"></a>

*A short loop. [The whole walkthrough as a video](https://waterplane-dev.github.io/media/read-aloud-5ed35d295e.mp4), with pause and seek and without sound, or [hear it, with sound](https://waterplane-dev.github.io/media/read-aloud-sound-69364abce9.mp4). The demo speaks too.*

Tap the headphones on an answer. The first time,
one tap sets the voice up on your desktop. An answer of more than 90 words starts as a
**Summary**: the main point in at most 75 words, then the question the answer ends with, word for word.
**As written** reads the answer itself and names code blocks and large tables instead of reading them.
**Reworded** says the whole answer in words made for listening. Press and hold a paragraph and tap
**Listen from here** to start there.

The strip at the top stays on every screen while it reads; tap its words for the player, where a tap on
a sentence jumps to it. Opening the microphone pauses the reading, and a tap on play goes on.

In the Android app the reading goes on with the app in the background or the screen off, and so does a podcast. The
lock screen shows what is on, and the keys of Bluetooth headphones pause it, start it again and skip. If it stops there, the app itself is an
older one: update it.

The sound is made on your desktop. A summary or a rewording is an extra model call. It is written by the
assistant the session runs on: Claude Haiku for a Claude session, the same local model or server for a session
on one of those. An assistant that cannot be asked a question outside its session says so, and you choose who
writes instead. The player's settings can also fix it to Claude Haiku or to one model on your desktop, and say
how the two compare. Before the first one, the player tells you who writes it, where the text goes and what it
costs; nothing is sent until you tap **OK, write it**. It tells you again if another service would write. A summary
can leave a detail out or get one wrong, so use **As written** when it matters. The **?** in the player
explains all of this in the app.

Try it: `?demo=read-aloud`, in the session about the slow sync.

## A podcast about what your agents built

<a href="https://waterplane-dev.github.io/media/podcast-397870ff69.mp4"><img src="media/podcast.gif" width="270" alt="An episode about what the agents built plays with its chapters below; a question is typed in the middle of it, and the two voices answer"></a>

*A short loop. [The whole walkthrough as a video](https://waterplane-dev.github.io/media/podcast-397870ff69.mp4), with pause and seek and without sound, or [hear it, with sound](https://waterplane-dev.github.io/media/podcast-sound-6a2e7a6379.mp4). The demo speaks too.*

Switch on **Podcast** under Settings › Plugins, then open it from the ☰ menu of the home screen. It speaks
with the voices of Read aloud, so set that up first; without a voice an episode is there to read.

**New episode** asks which projects, which topics (what was built, decisions, technology, security, what was
hard), since when and how long. Under **More** are one voice or two, who writes, and a few words of your own
about what you want to know. Making one takes a minute or two; the phone can be put away meanwhile.

While it plays, the line that is said stands at the foot of the screen, and a strip stays on every other
screen. Ask something there, typed or by voice: the episode waits and the voices answer. The answer stays as a
chapter. Unfold a chapter to **go deeper**, to ask about that one, and for the sessions it was told from.

**Podcast from here**: in a session's reader, press and hold a paragraph. The two voices tell you the rest of
that answer and the answers after it, in one to five minutes. It is one call too, about $0.10 with Opus.

**Every morning** makes one by itself at the time you set, on days when something happened.

An episode is one call to Claude: about $0.50 at list price with Opus for a full day of work, about $0.25 with
Sonnet, more for a whole week. A question or a deeper chapter is one more call, about $0.25 to $0.30 with Opus.
The writer can get something wrong or leave it out, so check what matters in the session itself.

Try it: `?demo=first-look&demoPodcast`, then ☰ › Podcast.

## When the usage limit hits, it carries on

<a href="https://waterplane-dev.github.io/media/limit-and-budget-d64dca7fd1.mp4"><img src="media/limit-and-budget.gif" width="270" alt="Claude stops at the 5-hour usage wall; at the reset waterplane types continue and the turn finishes"></a>

*A short loop. [The whole walkthrough as a video](https://waterplane-dev.github.io/media/limit-and-budget-d64dca7fd1.mp4), with pause and seek.*

Give a session a budget and, once it is reached, the next send is held before the usage wall: your
words are kept and the reason is said. When a session does hit a Claude usage limit, the host waits
for the reset and continues it by itself, reopening the conversation with `--continue` if the CLI
had exited.

In the demo, the prompt is sent with **When free**, the deferred send a budget is allowed to hold;
a plain Send goes straight into the session, budget or not, because you asked for it now.

Try it: `?demo=limit-and-budget`

## Queue it now, or schedule it against the usage windows

<a href="https://waterplane-dev.github.io/media/queue-and-schedule-36682d47d0.mp4"><img src="media/queue-and-schedule.gif" width="270" alt="The Backlog lists a repo's open work; a prompt waiting behind a running turn starts by itself and finishes; three more wait for a set time, two of them for the weekly reset"></a>

*A short loop. [The whole walkthrough as a video](https://waterplane-dev.github.io/media/queue-and-schedule-36682d47d0.mp4), with pause and seek.*

Everything that waits is on one screen, the **Backlog**, in six groups: **Did not run**, **Waits
for your tap**, **Running**, **Starts by itself**, **Repeats** and **Finished**. A repo's **4 open**
opens it with that repo's four items. Words that are still on the phone show above the groups as
**not sent yet**.

A prompt sent **When free** to a busy session is under **Starts by itself** and says what it waits
for. When the turn ends it is typed into that session, and the same item moves to **Running** and
then to **Finished**.

A prompt can also wait for a time, or for a usage-limit reset: right after the weekly window comes
back, or two hours before it resets, to spend what is left. The start page counts what is due soon,
and a tap on that count opens exactly those items.

Try it: `?demo=queue-and-schedule`

## What it costs

<a href="https://waterplane-dev.github.io/media/numbers-bdece6b965.mp4"><img src="media/numbers.gif" width="270" alt="A week of heavy use priced at API list price, what drives the cost, and a ten-hour session whose subagents are most of its bill"></a>

*A short loop. [The whole walkthrough as a video](https://waterplane-dev.github.io/media/numbers-bdece6b965.mp4), with pause and seek.*

The header carries the two usage windows, the 5-hour session and the week, with when each resets.
The budget setting reads the same figures and says in words what they mean for you. Each session
has a context sheet that draws how full the window is over time and where it was compacted, and
the token screen opens on the last seven days as one number and its split (input, output, cache
read and write, dollars at list price, one column per day), then splits every total by day, repo
and model, with the dollar figure at list prices
beside it. All of it is figures the app read off the CLI's own logs and screens. Where it has
nothing to read, it shows nothing rather than a guess.

Try it: `?demo=numbers`

## Repo health

<a href="https://waterplane-dev.github.io/media/repo-health-c95ac406a5.mp4"><img src="media/repo-health.gif" width="270" alt="A repo vibe-coded for eight months scores 46 out of 100: one 8,397-line file caps the score, two severe warnings name it, and the trend slides from 100 in February"></a>

*A short loop. [The whole walkthrough as a video](https://waterplane-dev.github.io/media/repo-health-c95ac406a5.mp4), with pause and seek.*

Each repo has one health score out of 100, against fixed good values for eleven readings: file length
(the longest file and the file the average line sits in), files reworked right after an edit,
unexplained escape hatches, untested modules, the weight of `CLAUDE.md` plus skill descriptions, and, where the engine could
read them, duplicate code, dead exports, import cycles, files that change together, fixes after a
change and how often a change brings a test (the one reading where more is better).
The repo list wears it as a chip; a tap opens **Setup & health** on **Health score**. The score stays
within 30 of its worst entry, so one reading on fire caps it, and every warning (severe or warn)
names its offender. The trend against the first scored week comes second, then every entry's own
score, then the readings themselves: the longest file, the longest files, the re-touch rate and the
rest, one point per day. A push arrives when a reading newly turns severe. They are readings only;
the ask buttons draft a prompt and nothing changes code because of them.

Try it: `?demo=repo-health`, then tap photo-shelf's health chip.

## Alongside the Claude app

Anthropic's Remote Control lets the Claude app reach a local Claude Code session too. It is not
either/or: turn on the launch option **Remote Control** in Settings and every session waterplane
starts also runs with `--remote-control`, so the same session is open in waterplane and in the Claude
app at once. Start sessions on any repo, read, build and schedule from waterplane; glance or answer
from the Claude app when that is the app already open. That second path goes through Anthropic's
servers; waterplane's own does not.

## The demo tour

<a href="https://waterplane-dev.github.io/media/demo-tour-f6bcbe4170.mp4"><img src="media/demo-tour.gif" width="270" alt="The More to try list, and three of its rows: token ledger, notifications, context window"></a>

*Loops. [The whole walkthrough as a video](https://waterplane-dev.github.io/media/demo-tour-f6bcbe4170.mp4), with pause and seek.*

The demo line has a **More to try** button, and the first minute's closing card links to it. It opens a list of the app's headline features, one
plain sentence each, grouped by what you want to do: drive a session, leave work running, see what
it did, know what it costs. Tapping a row opens that screen in the demo, Back returns to the
list, and a tried row gets a check. The default demo is filled in throughout, with a populated
token ledger, notifications, decisions and a sent log, so no screen you open is empty.

Try it: `?demo=first-look`, then tap **More to try**.
