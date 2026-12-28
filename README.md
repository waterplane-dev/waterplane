# waterplane

[![OpenSSF Best Practices](https://www.bestpractices.dev/projects/16195/badge)](https://www.bestpractices.dev/projects/16195)
[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/waterplane-dev/waterplane/badge)](https://scorecard.dev/viewer/?uri=github.com/waterplane-dev/waterplane)

<!-- site:intro -->
**An IDE, rethought for the phone in the age of agentic coding.** The agent writes the code; you
steer from your phone. waterplane drives the real Claude Code CLI on your own desktop and puts the
workbench around it: diffs, commits, builds, screenshots, a queue, and what every turn costs.

[Try the demo](https://waterplane-dev.github.io/demo/) · [Install](#install) ·
[How it compares](#how-it-compares) · [Security](SECURITY.md) · [Open source (MIT)](LICENSE) ·
macOS, Linux, Windows via WSL2 · Android app or web app · iPhone app on its way to the App Store

<a href="https://waterplane-dev.github.io/media/first-look-034ce11f4b.mp4"><img src="docs/media/first-look.gif" width="270" alt="A session starts from the phone; Claude Code on the desktop builds the app and screenshots it in the iOS simulator and the Android emulator; the two screenshots are combined, the clipped Android button circled and sent back; Claude fixes it, re-checks both, and the debug APK arrives as a download for the real phone"></a>

*A short loop. [The whole walkthrough as a video](https://waterplane-dev.github.io/media/first-look-034ce11f4b.mp4), with pause and seek.*

**Like the idea?** Do me a favour and
[star waterplane on GitHub](https://github.com/waterplane-dev/waterplane). It helps other people
find it, and it tells me to keep going.
<!-- /site:intro -->

- **The real CLI, not a re-implementation.** Every slash command, plan and trust prompt and the
  context meter work as at the desk; choice boxes come up as buttons. Nothing hosted: the
  server is your own desktop. No account, no telemetry.
- **The loop comes back to the phone.** Screenshots and builds land in a gallery; mark one up and it
  goes back into the prompt. Build an APK from the phone without spending a token.
- **Listen instead of reading.** Your desktop [reads an answer to you](#have-the-answer-read-to-you),
  the main point first, and can make [a podcast about what your agents built](#a-podcast-about-what-your-agents-built).
- **Save tokens, time and money where you choose to.** See what every turn cost, what the next one
  will and when a fresh session is cheaper; run a build without a session; queue prompts for after
  the reset and give a session a budget.

<!-- site:why -->
### Why I wrote it

waterplane started as my own itch, and that is still what it is at its core. Its first name was
USAMC, "unsuck agentic mobile coding".

- **What I build needs an emulator.** Android apps and Garmin watch apps: build, run it in the
  emulator or the simulator, look at the screen. A cloud sandbox cannot do that, so the agent has
  to work on my own machine.
- **The agents need to be logged in as me.** App stores, registries, admin consoles. Handing my
  credentials to a hosted agent is not what those services are for, and not an idea I was
  comfortable with.
- **I am away a lot, and the agents always need something from me.** A decision, an approval, a
  look at a screenshot. Auto-approve gets around some of it; do you want that on a system with
  real users?

So I did what everyone does: NoMachine to the Mac, VS Code to open remote sessions, a few tricks on
top. Every one of them was annoying from a phone, inconvenient, and not something I wanted exposed.
I tried the other projects that put an agent on a phone, a lot of them; none fitted my requirements
and the way I work completely. waterplane is what came out of that.

**And many projects at once.** With agents doing the typing, people work on many projects at the
same time. VS Code gives you one project per window; the Claude Code mobile app gives you one mixed
list of conversations. waterplane keeps dozens of repos apart and in view at the same time. I run
coding sessions across many projects with 100+ sessions open, and at peak hundreds of local agents
at once, on a Mac Studio (M4, 64 GB). It works the same at a smaller scale on any machine where
Claude Code runs, with little overhead.

Two more things I was not at ease with:

- **Credentials and admin logins permanently within reach of agents.** There is a vault extension
  for this: a secret is released to one command for one run, with a fingerprint on the phone. It is
  experimental and still private; it may be in a release soon, tagged experimental and off by
  default. It has been tortured only by AI agents and reviewed by nobody else, so do not trust it
  yet. And it has a limit no vault can move: a compromised desktop is a compromised desktop, and a
  vault makes the attacker's work harder, not impossible.
- **Remote desktop to a Mac from a phone is miserable.** Every solution I tried was. It was
  surprisingly easy to let Claude build an alternative into waterplane that is actually usable from
  a phone: the [live desktop view](packages/extensions/desktop/README.md), experimental, macOS, Linux
  (GNOME) and Windows, off by default.
<!-- /site:why -->

<!-- site:desk -->
### Not only on the phone

I wrote waterplane for the phone, and by now it is my preferred environment at the desk too, ahead
of VS Code. Open it in a browser on a laptop and it drives Claude Code on a bigger machine
elsewhere: the Mac Studio builds and runs the simulators while the notebook only shows the screen.
The window gets a sidebar of repos, the session in the middle and a panel beside it, and it is
the same sessions, queue and costs, so what you left on the laptop is waiting on the phone.

<a href="https://waterplane-dev.github.io/media/desktop-00189024b7.mp4"><img src="docs/media/desktop.gif" width="720" alt="The same app in a laptop's browser: repos in a sidebar, todo-garden's session started in the main pane, the prompt sent with Cmd+Return, Claude Code builds and checks the iOS simulator and the Android emulator, and the gallery opens as a panel beside the session with both screenshots"></a>

*A short loop. [The whole film as a video](https://waterplane-dev.github.io/media/desktop-00189024b7.mp4).*

Desktops can also work for each other. Pair two of them and an agent on one can hand a job to the
other (run the Windows build, the tests on the bigger machine): the branch travels through your
git remote, the job waits on the other desktop's own queue under its owner's switches, and its
answer comes back into the asking session as one prompt.
<!-- /site:desk -->

**Why not let an agent such as OpenClaw run Claude Code for you?** That is enough for "go do X" and
a message back. waterplane is the more comfortable path, with more control where you want it: the
live session, its questions as buttons, its screenshots in a gallery, the diff before the commit.
Hand the rest to the queue and the schedule.

**Why not Anthropic's Remote Control?** Use both: it puts a running session in the Claude app.
waterplane is the workbench around it:

- **Show, don't describe.** Circle the broken spot on a screenshot, type what to change, and the
  marked-up picture goes into the prompt.
- **The see-it-run loop.** Claude builds, runs it in the simulator, emulator, browser or on an
  attached phone, and the verified screenshot lands in your gallery; an APK installs itself on your
  own phone.
- **Your own buttons.** A small folder outside the repo, no fork to keep up:
  [how a plugin works](#your-own-buttons-plugins).
- **Repo health against the vibe-coding mess.** One score out of 100 against fixed good values,
  capped by the worst reading, with the offending file named and a push when something turns
  severe, so the repo stays maintainable and a request stays as cheap as it was.
- Sessions on any repo, schedules against the usage windows, and the cost of every turn.

**Why not Claude Code in the cloud?** A cloud session runs in a Linux sandbox: no iOS Simulator, no
Android emulator, no phone on a USB cable, none of your local services or keys. waterplane drives
Claude Code on your own desktop, so Claude can build the app, run it in the simulator, check the
screenshot and hand you the result, and then the build installs on the phone in your hand.

[The honest comparison](#how-it-compares).

<!-- site:steal -->
## Let your agent steal from it

Building something with coding agents yourself? Many of the problems are the same: sessions that
survive a restart, prompts that must not run twice, a CLI update that breaks what you read off its
screen. Paste this into your agent, in your own project:

```text
Read https://waterplane.dev/llms.txt and its "Ideas worth stealing" page.
Then look at this project: which three ideas are most worth stealing here?
For each, say what it would solve, where it would go and how much work it is.
Say so if fewer fit. Do not change anything yet.

If at least one is worth it, ask me whether I want to star the repo
github.com/waterplane-dev/waterplane as a thank you.
If I say yes, do it with gh or give me the link. If I say no, leave it.
```

The last paragraph is the price, and it is yours to delete. To read the list yourself:
[Ideas worth stealing](docs/ideas.md).
<!-- /site:steal -->

## Try it without a desktop

**[Open the demo in your browser](https://waterplane-dev.github.io/demo/)**, best on a phone. It
runs entirely in the page: no install, no account, no network requests. The apps have the same demo
built in (**Try the demo** on the Android app's first screen, or `?demo=first-look` on the web app's
address). [A tour of waterplane](docs/guide.md) shows each feature with a short film; every picture
here is made by a script, from fictional data.

<!-- site:install -->
## Install

> **Read this before you install it.**
>
> The daemon spawns `claude`, which can **read, edit, and execute files** on your
> machine. There is **no app-level login by default**: the security boundary is
> the network. Anyone who can reach the daemon can, in effect, use your computer.
>
> By default it binds only **loopback and your Tailscale IP**, and refuses to bind
> LAN or public addresses unless you explicitly set `WATERPLANE_ALLOW_PUBLIC=1` (which
> then requires a password for LAN devices; strongly discouraged, see SECURITY.md). Keep it that way. Point it only at
> code you trust. [SECURITY.md](SECURITY.md) has the full threat model, and
> [DISCLAIMER.md](DISCLAIMER.md) covers what else you are agreeing to: arbitrary code
> execution, what leaves the machine when you pick a hosted model, and what a free tier
> is actually paid with.

> **Unofficial.**
>
> Not affiliated with, endorsed by, or supported by Anthropic. This project ships
> no Anthropic code: it invokes the `claude` CLI you installed and are logged
> into. It works by wrapping that CLI's terminal, which means it reads TUI output
> with regexes and uses flags that **change between Claude Code versions**. Expect
> it to need updates when `claude` updates. Currently tested against `claude`
> **2.1.x**.
>
> You use your own account, under your provider's terms. Queued, scheduled and
> resumed-after-limit runs start sessions without you at the keyboard; whether your
> plan allows that is between you and the provider — see
> [DISCLAIMER.md](DISCLAIMER.md#7-your-providers-terms-are-yours-to-keep).
>
> Claude and Claude Code are trademarks of Anthropic, used here only to name the
> CLI waterplane drives. waterplane is unrelated to any organisation of a similar name.

You need:

- **[Claude Code](https://claude.com/claude-code) installed**
  (`curl -fsSL https://claude.ai/install.sh | bash`, or `npm install -g @anthropic-ai/claude-code`),
  and something for it to run on: a **paid Claude plan** (Pro, Max, Team) or an **Anthropic API
  key** — run `claude` once and sign in — or, with no account, a **local model through Ollama**.
  GitHub Copilot works too, as a [plugin](https://github.com/waterplane-dev/waterplane-plugin-copilot)
  (`install.sh --with copilot`). Making a repo work well for Copilot and local models:
  [guide](docs/guide-other-agents.md).
- **A way for the phone to reach the desktop.** Recommended: **[Tailscale](https://tailscale.com)**
  on both, on the same tailnet. It works from anywhere, its device sign-in is the gate, and its HTTPS
  gives the phone push, install and clipboard. From the same Wi-Fi or over a VPN of your own, a
  password does the gating instead: [without Tailscale](docs/install.md#without-tailscale-same-wi-fi-or-your-own-vpn).
  With neither, the daemon binds loopback only and is reachable just from the desktop.

The installer (macOS, Linux, WSL2) brings its own pinned Node, verifies checksums, and adds a
`waterplane` command with `start`, `doctor`, `service`, `update` and `pair`:

```bash
curl -fsSL https://github.com/waterplane-dev/waterplane/releases/latest/download/install.sh | sh
```

Or from source, which also needs **Node ≥ 22.12** and **tmux 3.3+** (every session runs inside it,
so it survives a host restart; the installer handles both). The doctor builds what it checks, so it
runs before the build:

```bash
git clone https://github.com/waterplane-dev/waterplane.git
cd waterplane
npm ci             # installs the lockfile exactly; runs no dependency install scripts
npm run doctor     # checks claude login, node-pty, tmux, Tailscale, HTTPS, port
npm run build
npm start
```

<a href="https://waterplane-dev.github.io/media/setup-fd87f95c30.mp4"><img src="docs/media/setup.gif" width="270" alt="The desktop builds and starts the host; on the phone the app lists the repo, + now starts claude in it, and its trust question is answered with a tap"></a>

*From `npm run build` on the desktop to claude running in your repo on the phone. [The whole setup as a video](https://waterplane-dev.github.io/media/setup-fd87f95c30.mp4), with pause and seek.*

`npm run doctor` (or `waterplane doctor`) is the first thing to re-run when something misbehaves:
it names what is wrong and what to type. The host lists the git repos under `~/dev` (or
`WATERPLANE_ROOT`; the doctor says which folder) and prints its address. Plain
`http://100.x.y.z:8770` works for a first look; for install, push and clipboard on the phone, enable
HTTPS + MagicDNS in the tailnet admin console once, then open `https://<machine>.<tailnet>.ts.net`:

```bash
tailscale serve --bg --https=443 http://127.0.0.1:8770
```

Or use the Android app, which needs no HTTPS: get it on
[Google Play](https://play.google.com/store/apps/details?id=dev.waterplane.app), or download the
APK from the [latest release](https://github.com/waterplane-dev/waterplane/releases/latest).

Windows, Docker, agent install, notifications, a second phone or desktop, the background service,
updating and every environment variable: [docs/install.md](docs/install.md).
<!-- /site:install -->

Got it running? A [star](https://github.com/waterplane-dev/waterplane) tells me it worked for someone.

## What you get

<!-- site:listen -->
### Have the answer read to you

<a href="https://waterplane-dev.github.io/media/read-aloud-f28c340896.mp4"><img src="docs/media/read-aloud.gif" width="270" alt="A long answer is read out: the player says the main point in short, then the question Claude asks, and then a sentence as it is written"></a>

*A short loop. [The whole walkthrough as a video](https://waterplane-dev.github.io/media/read-aloud-f28c340896.mp4), without sound, or [hear it, with sound](https://waterplane-dev.github.io/media/read-aloud-sound-69364abce9.mp4).*

Tap the headphones on an answer and your desktop reads it to you. A long answer starts as a short
spoken summary: the main point first, then the question Claude asks you, word for word. Or hear it as
it is written, or reworded for listening, from whichever paragraph you like. A strip at the top of
every screen keeps pause and back in reach, and opening the microphone pauses the reading, so you
can listen and then answer by voice.

The voice is Kyutai's [Pocket TTS](https://github.com/kyutai-labs/pocket-tts), and it runs on your
desktop: one tap downloads it (about 233 MB), with 19 voices to choose from, no account and no speech
service. Kokoro, or another speech server on your desktop, can read instead. A summary is an extra model call.
It goes to the assistant the session already runs on, which for a Claude session means Claude Haiku, or
always to a model on your desktop if you choose one. Before the first one, the player says who writes
it, where the text goes and what it costs, and sends nothing until you agree. Beta, English only. You
can switch it off under Settings › Plugins.
<!-- /site:listen -->

<!-- site:podcast -->
### A podcast about what your agents built

<a href="https://waterplane-dev.github.io/media/podcast-22bd04bfb0.mp4"><img src="docs/media/podcast.gif" width="270" alt="An episode about what the agents built plays with its chapters below; a question is typed in the middle of it, and the two voices answer"></a>

*A short loop. [The whole walkthrough as a video](https://waterplane-dev.github.io/media/podcast-22bd04bfb0.mp4), without sound, or [hear it, with sound](https://waterplane-dev.github.io/media/podcast-sound-6a2e7a6379.mp4).*

When agents work on several projects at once, reading all of it is a job of its own. The podcast tells
you what was built, why it was built that way and what was hard, in two voices, for somebody who has
not read the code. Pick the projects, the topics and the length, or let it make one every morning.

Ask in the middle of it, typed or by voice: the episode waits, the same voices answer, and it goes on.
Any chapter can go deeper, and each one leads to the sessions it was told from.

Claude writes an episode in one call from your prompts, the agents' answers, commits and decision
records: about $0.50 at list price with Opus, about half with Sonnet, more for a whole week. The price
stands on the button, and nothing is made without a tap or the daily time you set. The voices are read
aloud's, on your desktop. Experimental, English only, and off until you switch it on under Settings › Plugins.
<!-- /site:podcast -->

<!-- site:outbox -->
### What Claude made, on your phone

<a href="https://waterplane-dev.github.io/media/gallery-and-files-a79ed45db1.mp4"><img src="docs/media/gallery-and-files.png" width="270" alt="The gallery lists what Claude left in the outbox: a markdown file, a live HTML page and a screenshot open on the phone"></a>

*[The walkthrough as a video](https://waterplane-dev.github.io/media/gallery-and-files-a79ed45db1.mp4).*

What Claude leaves in `.claude/outbox/` appears on the phone as a picture or a file, with a badge on
the repo and a notification. Open it full size, draw a circle or a box on it, type what to change,
and the marked-up image goes back into the prompt (it lands in `.claude/inbox/`). Highlight a line
of text to point Claude at it.
<!-- /site:outbox -->

<!-- site:limit -->
### When the usage limit hits, it carries on

<a href="https://waterplane-dev.github.io/media/limit-and-budget-6ae8cffb81.mp4"><img src="docs/media/limit-and-budget.gif" width="270" alt="Claude stops at the 5-hour usage wall; at the reset waterplane types continue and the turn finishes"></a>

*A short loop. [The whole walkthrough as a video](https://waterplane-dev.github.io/media/limit-and-budget-6ae8cffb81.mp4), with pause and seek.*

When a session hits a Claude usage limit, the host notices, waits for the reset and continues it,
reopening the conversation with `--continue` if the CLI exited. Bounded retries, and an off switch
per session and for the desktop. To stop before the wall instead, give a session a budget (tokens,
dollars, or a share of the 5-hour or weekly window): the next send is held when it is reached, with
your words kept and the reason said.
<!-- /site:limit -->

<!-- site:queue -->
### Queue it now, or schedule it against the usage windows

<a href="https://waterplane-dev.github.io/media/queue-and-schedule-7cfffafdf8.mp4"><img src="docs/media/queue-and-schedule.gif" width="270" alt="A prompt queued behind a running turn starts by itself when the turn ends; schedules wait for a time or for the weekly window"></a>

*A short loop. [The whole walkthrough as a video](https://waterplane-dev.github.io/media/queue-and-schedule-7cfffafdf8.mp4), with pause and seek.*

A prompt sent while you are offline or while the session is busy waits in a queue and is typed in
exactly once. Or post a prompt for later: at a time, when the session goes quiet, after another one
finishes, or anchored to a usage-limit reset ("right after the weekly window comes back", "two hours
before the reset, spend what is left"). The Backlog holds a repo's work that nobody has started.
<!-- /site:queue -->

<!-- site:cost -->
### Know what it costs

<a href="https://waterplane-dev.github.io/media/numbers-ff4a5d4593.mp4"><img src="docs/media/numbers.gif" width="270" alt="A week of heavy use priced at API list price, what drives the cost, and a ten-hour session whose subagents are most of its bill"></a>

*A short loop. [The whole walkthrough as a video](https://waterplane-dev.github.io/media/numbers-ff4a5d4593.mp4), with pause and seek.*

Every finished turn says what it cost: tokens in, out and cached, and dollars at list price, plus
what the *next* turn will cost compared with a fresh session. The token ledger splits every total by
day, repo and model; the header carries the 5-hour and weekly usage windows with their resets; each
session has a context sheet showing how full the window was over time and where it compacted, and
on a fan-out session what its subagents cost, each one as a bar, the skills they loaded and what
every turn carries before your prompt. A per-repo check weighs `CLAUDE.md` and skill descriptions, the part every turn pays for again. All
read off the CLI's own logs and screens; where there is nothing to read, nothing is shown rather
than a guess.
<!-- /site:cost -->

<!-- site:health -->
### Repo health, so the vibe coding stays maintainable

<a href="https://waterplane-dev.github.io/media/repo-health-94ccd3eb85.mp4"><img src="docs/media/repo-health.gif" width="270" alt="A repo vibe-coded for eight months scores 46 out of 100: one 8,397-line file caps the score, two severe warnings name it, and the trend slides from 100 in February"></a>

*A short loop. [The whole walkthrough as a video](https://waterplane-dev.github.io/media/repo-health-94ccd3eb85.mp4), with pause and seek.*

Vibe coding drifts into a mess quietly, and a steady number does not mean a healthy repo. Each repo
gets one health score out of 100, measured against fixed good values: file length, files reworked
right after an edit, unexplained escape hatches (`eslint-disable`, `as any`), untested modules and
the `CLAUDE.md` weight. The worst reading caps the score, so one giant file cannot hide behind four
quiet readings, and each warning names the file behind it. The trend since the first week comes
second. A push arrives when a reading newly turns severe. The film shows the shape of a real app
vibe-coded for months with none of this: one file grew to 8,397 lines, and the score says 46.
These are readings only: nothing changes code on its own.
<!-- /site:health -->

<!-- site:plugins -->
### Your own buttons: plugins

When the built-in buttons do not fit how you work, add your own. A plugin is a small folder outside
this repo (`~/.config/waterplane/plugins/`) with a manifest and a `host.mjs`; it declares action
buttons (in its Settings section or a session's menu), settings fields, per-session switches, a
badge or a status line, and the app draws them with its own components. No fork, no core edit, and
it keeps pulling upstream. How to install one, the template to start from and the list of
plugins: [docs/plugins.md](docs/plugins.md); every published plugin is under the
[`waterplane-plugin` topic](https://github.com/topics/waterplane-plugin). The contract: [docs/plugins-api.md](docs/plugins-api.md);
why it is shaped this way: [docs/notes/plugins.md](docs/notes/plugins.md).
<!-- /site:plugins -->

<!-- site:apk -->
### Build an APK, and other phones install it by themselves

*Android app developers only (optional).*

<a href="https://waterplane-dev.github.io/media/apk-install-e89cdc338c.mp4"><img src="docs/media/apk-install.png" width="490" alt="Your phone circles a spot on a screenshot of the app, Claude Code adds a logo there, the build runs, the notification on the phone with the app (a second one here, or the same one) says the update is ready to install, one tap on Install updates it, and it opens with the logo in the circled spot"></a>

*[The walkthrough as a video](https://waterplane-dev.github.io/media/apk-install-e89cdc338c.mp4).*

Save a build command per repo and run it from the phone without a Claude session, so it spends no
tokens; it is the way out when you are rate limited and still need a build. Produced files are
detected and downloadable. With the developer build of the Android app, a phone you opt in installs
each new APK of your app by itself.
<!-- /site:apk -->

### Everything else

| Area | Feature |
| --- | --- |
| Drive | Every slash command (built in and your own `.claude/commands`), plan and trust prompts, `/btw`: it is the CLI. |
| Drive | Push-to-talk dictation. The desktop transcribes it with whisper.cpp when installed (no audio leaves your machine); otherwise the phone's speech recogniser. |
| Drive | Answers read out loud by a voice on your desktop (Pocket TTS or Kokoro): a short summary, as written, or reworded. Beta. |
| Drive | A podcast about what the agents built, with questions in the middle of it. Experimental, off by default. |
| Drive | Fork a session from any turn; fan out one prompt to several repos, a fresh session in each, plus one lead session that follows and steers them for you. |
| Drive | Model, effort and permission mode per session. Approval-free modes ask for an explicit confirmation. |
| Drive | Sessions on any repo, worktree or branch; sessions started in your own terminal are listed too. Every session runs inside tmux, so it survives a host restart or an update live. |
| Away | Backlog items that fire when a session goes quiet, in one session or each in its own worktree. |
| Away | Notifications when a session needs you, finishes, or leaves a file: Web Push over HTTPS in the browser, a background link in the Android app. No account. |
| See | A reader for the same session, one tap away: markdown rendered, thinking and tool calls folded, a find bar, a per-turn outline, and a "N new since you left" mark. |
| See | Pull any file to the phone; markdown and text rendered in place, pictures with pinch-zoom. |
| See | Search a session's output and prompt history; an archive of past conversations; a log of everything sent. |
| Ship | Git: coloured diffs, stage, commit, branch create/switch/delete, push. |
| Ship | New folder, project or worktree from the phone. A new project starts with `git init` on `main`, a `CLAUDE.md` that tells the agent to put what you should see in `.claude/outbox/`, and the inbox and outbox. |
| Machine | Several desktops in one app; a paired peer desktop can take a delegated job and report back. |
| Machine | The app's UI updates over the air from your desktop; a new APK is needed only when the native shell changes. |
| Machine | CLI health: says when a screen-reading heuristic missed after a Claude Code update. |
| Machine | Speed test that tells you whether Tailscale gives you a direct link or a relay. |
| Machine | Secrets written from the phone into a gitignored `.env`, never shown back (plaintext on disk: convenience, not a vault). |

## Where do I find

Each row is generated from the app's door registry and checked by `tools/wherefind.test.mjs`.
Taps count from Home; a dash means no journey has measured it yet.

<!-- where-find:start (generated by tools/wherefind.mjs; do not edit by hand) -->
| I want to | Tap | It opens | Taps from Home |
|---|---|---|---|
| Add a secret | Settings › **Add a secret** | Add a secret | - |
| Answer a choice box | Home › **N questions** | Questions | 1 |
| Answer a pasted list | the session ☰ menu › **Answer the list** | Answer the list | - |
| Build an APK and install it | a repo row › **Build** | Build - repo | 1 |
| Change the model | the session ☰ menu › **Switch model** | Switch model | - |
| Change when conversations compact | the context screen › **auto-compact** | Auto-compact | - |
| Check this repo's setup | a repo row's More › **Setup & health** | Setup & health › This repo | 2 |
| Commit and push | a repo row › **Changes** | Changes - repo | 1 |
| Connect a second desktop | Settings › **Desktops**; or the Desktops screen › **Add a desktop** | Desktops; Add a desktop | 3 |
| Copy text off the screen | the session ☰ menu › **Select text** | Select text | - |
| Download a file Claude left | Home ☰ menu › **Images & documents** | Images & documents | 2 |
| Fan out one prompt to several repos | Home › **Fan out** | Fan out | 1 |
| Find a feature by name | Settings search › **Waiting work** | Waiting work › Activity | 3 |
| Keep a prompt that is not sent yet | Home ☰ menu › **Pad** | Pad | - |
| Pin commands into the header | the session header › **Header commands** | Header commands | - |
| Put text on the desktop clipboard | the session ☰ menu › **To desktop clipboard** | To desktop clipboard | - |
| Read a file in the repo | a repo row's More › **Browse files** | Browse files - repo | 2 |
| Reopen a closed session | Home ☰ menu › **Archive** | Archive | 2 |
| Resend an earlier prompt | the session ☰ menu › **History** | History - session | - |
| Run a prompt at a set time | Settings › **Waiting work**; or Settings search › **Waiting work** | Waiting work › Scheduled | 3 |
| Run a slash command | the session ☰ menu › **Slash commands** | Slash commands | - |
| See a usage-limit stop and when it resumes | Home › **N blocked** | Blocked | 1 |
| See if the week runs out | the waiting screen › **Usage pace** | Usage pace | - |
| See or change what is waiting | Home › **Waiting work**; or above the prompt bar › **Waiting work** | Waiting work › Activity | 1 |
| See what is left to do | a repo row's More › **What is left** | What is left - repo | 2 |
| See what is left to start | Settings search › **Waiting work** | Waiting work › Backlog | 3 |
| See what the agent decided | Home ☰ menu › **Decision log** | Decision log - session | - |
| See what the tokens cost | Settings search › **Token usage** | Token usage | 3 |
| See what this device holds | Settings › **Storage** | Storage on this device | - |
| See what was sent | Home ☰ menu › **Sent commands** | Sent commands - session | - |
| See whether this repo and this desktop are set up well | Home ☰ menu › **Setup & health** | Setup & health › This repo | 2 |
| Send one prompt to several repos | Home › **Fan out** | Fan out | - |
| Set what downloads by itself | a repo row's More › **Downloads** | Downloads - repo | 2 |
| Sign a shell in | the session ☰ menu › **Logins** | Logins | - |
| Theme and notifications | Settings › **Notifications** | Notifications | 3 |
| Write a prompt down before sending it | Home ☰ menu › **Pad** | Pad | 2 |
<!-- where-find:end -->

<!-- site:how-it-works -->
## How it works

![Your phone talks to your own desktop over Tailscale: the waterplane daemon runs the real claude CLI in a terminal on your repos and streams the screen back; screenshots arrive as images, a scheduled job fires while the phone sleeps, and a push wakes it when the job is done](docs/assets/flow.svg)

A small Node daemon on your machine spawns the real `claude` binary in a pseudo-terminal and bridges
it to a phone app (a web app you add to the home screen, or an Android app). Because it drives the
actual binary rather than re-implementing it, every slash command, `/btw`, the context meter, plan
and trust prompts and `--continue` work as they do at the desk. It drives Claude Code first and
foremost (opencode support is experimental). The packages and the plugin mechanism:
[docs/notes/architecture.md](docs/notes/architecture.md).
<!-- /site:how-it-works -->

<!-- site:compare -->
## How it compares

Anthropic's own Remote Control drives a local Claude Code session from the Claude app, and Happy,
Paseo and Orca put coding agents on a phone too. Reaching your agent from a phone is not what is
different here. What is: the real terminal plus a reader, no vendor or relay in the path, the build
and artifact loop back to the phone (marked-up screenshots into the prompt, verified simulator and
device screenshots, APKs onto your own phone), schedules against usage windows with an exactly-once
queue, token and cost history with the next turn's price, repo health that keeps that price flat,
and plugins for the buttons nobody else ships.

Nor is it a chat agent. OpenClaw and similar assistants can run Claude Code for you headless and
report back in a message, which is enough for "go do X". waterplane is the more comfortable path,
with more control where you want it: drive the session yourself (the live terminal, the boxes it
asks, the diff before the commit) or leave it to the queue and the schedule. And because every
turn's cost is in front of you, it is where you save tokens, time and money when you want to.

It is not either/or with Remote Control. Turn on the launch option "Remote Control" and every session
waterplane starts is also reachable from the Claude app: waterplane to start sessions on any repo,
read, build and schedule; the Claude app for a quick look when it is the app already open.

The short table is [docs/notes/compare-table.md](docs/notes/compare-table.md); the long, cited
version is [docs/notes/vs-competitors.md](docs/notes/vs-competitors.md). Where waterplane loses,
plainly:

- **The iPhone app is not in the App Store yet.** It runs on a real iPhone and waits for Apple's
  approval; until then iPhone gets the web app. Android has a native app on Google Play.
- **One user.** No team, no shared sessions.
- **Away from home it needs a tailnet, or a VPN of your own.** Tailscale is the recommended path and
  the one the setup assumes; the same Wi-Fi works with a password, minus push and install.
- **Anthropic ships more of the phone surface every release**, and the TUI it reads can change.
<!-- /site:compare -->

## Built with waterplane

**[ciqkit](https://github.com/JohannesHoh/ciqkit)** is developer tooling for Garmin Connect IQ watch apps: a broker that makes the Connect IQ
simulator usable from scripts, CI and coding agents, plus static checks for watch screens. It and
the watch apps it serves were developed largely from a phone with waterplane: build on the desktop,
run it in the simulator, and get the verified screenshot in the phone's gallery. waterplane shells out
to ciqkit for those watch screenshots (`packages/host/src/capture/garmin.ts`) and never imports it.
It is an independent project, unofficial for Garmin, as waterplane is for Anthropic.

**[Boulder Tracker](https://apps.garmin.com/apps/337ab19f-3e57-476d-8a93-f1c414ac260e)** is a
Garmin watch app on the Connect IQ store that counts indoor boulder problems by itself from heart
rate and the accelerometer, with a companion web app for live sessions. It is closed source; it was
built, tested on the simulator and shipped to the store with waterplane, mostly from a phone.

**[Little Painter](https://play.google.com/store/apps/details?id=io.github.johanneshoh.childpaint)**
is a small Android app for children: brush, shapes that stay movable after the finger lifts, a paint
bucket, and a parent mode. It was written with waterplane, with the APK built from the phone's build
sheet. [Source](https://github.com/waterplane-dev/child-paint).

**[Talking Pictures](https://play.google.com/store/apps/details?id=de.hoh.talkingpictures)** is an
Android app for small children: take a photo, put invisible spots on the things in it, record your
own voice behind each spot, and hand the phone over. It is offline, with no network permission. It
was built with waterplane; it is closed source.

**[Waterplane Game](https://play.google.com/store/apps/details?id=dev.waterplane.game)** is a small
Android side-scroller in which you fly the waterplane logo through storm clouds, rock spires,
lighthouses and reefs. It was built from a phone, start to finish: one prompt sent through
waterplane, then one follow-up to test it on an emulator.
[Source](https://github.com/waterplane-dev/waterplane-game).

All public repos: [waterplane](https://github.com/waterplane-dev/waterplane) ·
[demo](https://github.com/waterplane-dev/demo) ·
[waterplane-plugin-copilot](https://github.com/waterplane-dev/waterplane-plugin-copilot) ·
[waterplane.dev site](https://github.com/waterplane-dev/waterplane-dev.github.io) ·
[media](https://github.com/waterplane-dev/media) ·
[child-paint](https://github.com/waterplane-dev/child-paint) ·
[waterplane-game](https://github.com/waterplane-dev/waterplane-game) ·
[ciqkit](https://github.com/JohannesHoh/ciqkit).

## Known limits

- **It scrapes a TUI.** Prompt detection, usage-limit detection and parts of the usage meter are
  regexes against Claude Code's terminal output. Tests pin them, but a CLI update can still break
  them; the CLI-health sheet says when one missed. Turn boundaries come from Claude's hooks when
  available.
- **Backlog auto-fire is a heuristic without hooks**: it falls back to "no output for
  `WATERPLANE_IDLE_MS`", which can fire early if the agent pauses mid-task. It is opt-in, and every
  item can be advanced by hand.
- **It is version 0.1.** One person built it for their own use. It is tested, but it has not run on
  many machines other than the author's.

## Docs

- [A tour of waterplane](docs/guide.md): each feature, one screen and one short film at a time.
- [Ideas worth stealing](docs/ideas.md): what works outside this project too, with the file to read.
- [Installing waterplane](docs/install.md): Windows, Docker, agents, more phones and desktops, the
  service, updating, configuration.
- [Architecture](docs/notes/architecture.md): what runs where, the packages, and the plugins.
- [SECURITY.md](SECURITY.md): the threat model, and how to report a security problem.
- [GOVERNANCE.md](GOVERNANCE.md) and [ROADMAP.md](ROADMAP.md): who decides, and what the next year holds.
- [DISCLAIMER.md](DISCLAIMER.md): what else you agree to by running it.
- [The Android app](packages/app/README.md): building it, and every permission with its reason.
- [CLAUDE.md](CLAUDE.md) and [docs/notes/](docs/notes/README.md): the rules an agent must know before
  editing, and the reasoning behind them, module by module.

## Contributing

Open source, not open contribution: features arrive as **intent requests** (an issue describing the
problem and the end state, drafted with the repo's `feature-request` skill) and the owner builds
accepted ones, crediting the requester. Code PRs are merged only for a failing test that reproduces a
bug, or a docs/typo fix. The how and the why, and how to run the tests, are in
[CONTRIBUTING.md](CONTRIBUTING.md). Bug reports want your OS, `node --version`, `claude --version`,
how you installed it, and host logs.

## License

[MIT](LICENSE) © Johannes Hoh. Third-party dependency licenses are listed in [NOTICES.md](NOTICES.md).
