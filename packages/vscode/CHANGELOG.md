# Changelog

## 0.9.20 - 2027-01-01

### New

- **Your local models over time**, on All sessions › Local runner while the waterplane desktop is read: when each was loaded, tokens a second, working time, memory held, and each graphics card. The numbers come from the desktop's own record on this machine.
- **A session's charts show dollars over time,** what they went to, and what each subagent used.
- **Token usage shows what waterplane's own AI features cost,** feature by feature.
- **Every chart over time works the same way.** You can zoom, pick a moment, and let it go again with a second click or Escape.

### Fixed

- **A very large health record can be read** instead of failing to open.
- **A cached or missing reading can be asked for again,** and says while it is being read.

## 0.9.19 - 2026-12-28

### New

- **Compactions are split by reason.** The agent readings show how many came from a full context window, from an idle session, from you, or from a cause that is unclear.

### Fixed

- **Opus 5.6 and Sonnet 5.6 turns show a cost** even when the price page has never been read.
- **The local Copilot count covers every VS Code you use,** stable and Insiders, instead of only the first one found.
- **Refresh buttons say that they are asking and what came back.**
- **A very large permissions file opens in seconds instead of minutes.**

## 0.9.18 - 2026-11-28

- Maintenance release.

## 0.9.17 - 2026-11-28

### New

- **The health chart's token line steps by day in commits mode.** A change in usage shows without waiting for the week to end, and the legend says whether it is a weekly or daily average.
- **A preview of the waterplane app in an editor tab, off by default.** Turn on `waterplane.appTab` to try it; it needs a waterplane desktop running on this machine.

### Changed

- **The Marketplace listing opens on what the extension shows**: a new name, description and pictures of the prompt list.

## 0.9.16 - 2026-11-22

### New

- **Ask buttons remember the session they started.** A "last answer" link under each button jumps to that session while it is open, says where it went once it is closed, and says "still starting" while the new session is being created.
- **Downloads show a speed for the app's own engine.** The rate is measured between syncs and is left out when there is no recent reading.

### Fixed

- **Combine pictures no longer makes you wait after "combine & mark".** The full-size picture starts drawing while the preview is on screen, so the tap reuses it instead of spending seconds on "combining…".
- **Token usage always re-reads when asked for fresh figures.** A refresh that landed in the same millisecond as the last scan could be skipped.

## 0.9.15 - 2026-11-22

### New

- **Token usage shows "Cost per limit week".** Every weekly window's list-price dollars print as labelled bars, newest first with the running week marked, plus the median finished week and how far this week is into it. A tap sets the span like a heat box does.
- **90 days has a repo split in Token usage.** Each repo shows its tokens and money over the longer span, and the Anthropic-only view takes local-model tokens off.
- **Repo rows show their dollars again.** All time no longer hides each repo's cost.
- **Speed test draws a live graph.** Download and upload Mbps run over time while the test goes and stay after it, with upload now showing progress and a percent.
- **A tapped commit lists its changed files, and each opens its diff in that commit.** Renames show their old path, and Back lands on the commit still open.
- **Home lets you pin a repo to a chosen place from its ⋯ menu.** Pinned repos lead in the order you placed them, and a divider reading "N not pinned" switches the order of the rest between open sessions and name.
- **The image viewer zooms with the mouse wheel and trackpad pinch at the pointer.** Double-tap zooms at the tapped point and fills the width, and the ceiling follows the picture's own pixels, so a tall contact sheet can be read.
- **Every Setup check finding says when it was first seen.** One already open at a repo's first check says it may be older.

### Fixed

- **Dollar figures from $1,000 up always use a comma.** A German phone no longer shows $16,956 as "$16.956".
- **The Apps sheet's waiting-to-install filter and delete-after-install switch sit on the side gutter** instead of flush against the edge.

## 0.9.14 - 2026-11-21

### New

- **The Watch region opens with one answer.** It reads "Nothing open — all handled", "1 open finding to look at" or "not fully read today — unknown, not clean", with its age and tally. A source that failed to read says so in a sentence and what to do, instead of a card with ignore and fix buttons.
- **Crash rows hand off as "investigate & mark".** The agent checks whether a newer commit already fixes the group, else makes the smallest fix, else marks it seen with what it checked. With two or more open crash groups, "investigate & mark all N" on the verdict card seeds Send and sends nothing.
- **Crash groups are named "app · error".** Checks shows "boulder-app-v3 · Out Of Memory Error" with place, version and count, instead of a raw key or the title repeated three times.
- **Fixed marks sit under one "Marked fixed" heading.** A ? explains it, rows say "seen on vX" and expand a long note on tap, and "Clear mark" now reads "reopen".
- **The connection strip shows a third setting when something is wrong.** It appears when the link is down or connecting, a ping is lost or slow, the link is unprotected, a send is stuck or the desktop is restarting, and stays 30 seconds after so a flapping link does not move the screen.
- **A gear on Connection, This desktop and the open-tabs list opens Settings at the lines at the top.** The main menu also reaches all three.
- **Updates has an "in shell" button beside the hand command.** It puts the command, with its cd into the checkout, into the updates shell's prompt box.
- **Words rescued from a lost draft go to the repo's backlog.** A stranded draft, a sheet draft about to be overwritten or a dictation whose box went is filed as a held, marked row, with a red "N rescued" chip on the repo row. It no longer lands on the pad.
- **A worktree card is titled "Worktree".** A detached one reads "no branch", with the sub-line "a second checkout of".

### Fixed

- **A long prompt scrolled past its first line is confirmed as delivered.** A 69-line report no longer comes back unconfirmed five times while its words are still in the box.
- **A session started from the Setup check returns to it on Back.** The arrow and the gesture both land on the check, with its cut kept, instead of the launcher.
- **Words written while a new session opens are kept.** After New session, annotate and a slow picture upload, the annotator's words land in the session instead of being rescued onto the pad.
- **Restarting on Windows never reports "up" for another install's host on the port.** It names that host's folder and the steps to stop it.
- **A two-finger pan that starts with one finger off the picture pans instead of drawing a box.** A third finger re-bases the pinch.
- **"All done" on the Needs-you heading marks exactly the rows shown.** A bell-cut sheet no longer hides the clear and leaves dozens of single taps.
- **A marked row's note in Watch keeps the detail text size.**

## 0.9.13 - 2026-11-20

### Fixed

- **A setup check that no patch can close offers "ask the agent" again.** The button uses the row's own wording, such as "update the list in this repo", instead of a how-to that repeated the row's sentence, so the card no longer says it twice.

## 0.9.12 - 2026-11-20

### Fixed

- **An unreadable install log is never written over.** If the extension's install log can't be read, it is set aside and the extension says so, instead of treating it as empty and starting a new one. A dismissed notice stays dismissed and names the copy that was kept.
- **Dollar amounts read the same everywhere.** Amounts show two decimals, so $0.5000 is now $0.50 and $123 is $123.40. Amounts under a cent keep two significant digits, and the minus sign comes before the dollar sign.

## 0.9.11 - 2026-11-17

### New

- **A Setup check that ranks what to fix.** Findings are ranked by the weekly saving they promise, with a list of what was checked off and a list of what could not be checked. A trend or concentration too thin to judge is shown as not checked, never as passed. A finding can be waived with a reason and taken back later. In VS Code the Findings node comes first in the tree and opens a Findings tab. Token stats now ends in one line into the Setup check instead of its own insights panel, and the Prompts tab is gone (hand off from the session view).
- **An all-repos view of the Setup check.** It shows group counts that open their repos, with "nothing open" and "not checked" folded away. The auto-compact window is a finding for the machine, not one per repo. The repo menu's Setup check line opens the same cut its number counts.
- **Efficiency rules can be written into your repo.** You see the exact text first, and nothing is written until you confirm. A file that changed since the screen was drawn is refused, as are links and a second instruction file. The write never commits.

### Fixed

- **Copilot moved off the tree into All sessions.** The tree's Copilot row only opened All sessions on Copilot Chat, so it is gone. That tab now starts with your plan and this month's requests on this machine, and has the button that reads GitHub's limit and reset date (still the extension's only network call, still off until you press it).

- **Back returns step by step.** A door onto a sheet that is already lower in the stack now opens it again over the screen you tapped it on. Usage, Setup check and Token stats unwind in order, and so do Repo readings, Setup check and the always-on list. Each drill-down level inside a Setup check card is one Back step.
- **The This repo / All repos switch sits on each card in Skills & plugins.** A changed card shows its own scope pair, every card shows what this repo ends up with, and Save writes each file the cards name. A long scope label wraps inside its segment instead of crossing the pill.
- **VS Code Findings no longer shows stale results.** Older runs are dropped, cached logs are read first, and the tab says "reading the logs" instead of a count. The tree shows the error text when a run fails.
- **Checks that read only files no longer carry a "read: claude" line.** That line is about agents' conversations and only buried CLAUDE.md and settings checks. Checks that read the ledger or carry a saving keep it.

## 0.9.10 - 2026-11-15

### New

- **Fast mode is priced at its own rate.** A fast turn is now charged at the fast price, never the standard one. A model with no fast price shows the turn as unpriced. The per-session cost line shows the fast-mode share next to the subagents', and the all-sessions model rows list it as its own row. Token counts are rescanned once after the update.
- **A Fast mode switch on the model sheet.** It turns fast mode on or off for the session and shows its current state. Turning it on first shows the fast and standard price for the session's model, and notes that auto mode is off while fast mode is on.
- **Re-read days whose readings failed.** Your own readings can be read again for days that failed, without losing a number already read. The phone offers "re-read N failed days" once every older day has an entry, and says so when the same readings failed again. A repo can declare a scratch setup so a bare checkout can run its commands. The setup is approved together with the readings, and never runs at the latest commit.

### Fixed

- **"A new session" is used once.** Words sent after choosing it open one new session, and the next plain Send goes into the session on screen again. Before, the choice stayed for the repo, and every later Send became another new session that waited for the repo to be free. "When it's free" is still remembered.
- **Agent readings start at their title.** Cards no longer have a gutter inside them, and the checklist under "what every turn carries" is no longer indented. Setup cost shows as a figure with its "per" beside it, the split as a bar with a legend, and further readings sit under hairlines.
- **Buttons no longer sit after the last row of a long list.** The add, send, forget and wipe buttons that did now sit above their rows.

## 0.9.9 - 2026-11-15

### New

- **Queued prompts go out while the phone is in the background.** The phone hands its queue to the desktop, and the reconnect question says "sent from the background: N". A push tells you when the desktop's Tailscale link returns after two minutes or more. The catch-up stops are now 1 minute or off, since the frozen page could never run the 5 and 15 minute ones.
- **Agent readings open on a setup-cost headline.** One dollar figure per median session comes first, with tokens under it and the split by whose it is. The region has three views: now, week by week, and test & compare.
- **Compare setups and models.** Sessions can be split by the model they ran on. A "Search test" runs seeded lookup questions against two models, or against a saved baseline, at equal correctness, after a two-tap start on a shown estimate. You can export this desktop's setup block after previewing the exact text, import another one, and read the two side by side.
- **Repo readings say which way is better, and your own readings count.** Every tile says lower, higher, or neither, with the reason. A repo may declare 12 own readings. A reading that declares a target joins the health score. "Read back 20 commits" gives a thin tile a curve at once and goes away when the older days are filled.
- **Search can include archived conversations.** An opt-in switch searches your own prompts, and a hit opens in the archive reader.
- **Lost stores are visible.** Settings > storage lists each store that was corrupt or failed to save, with a hide button. Budget, feature usage and the sent log say so at their top.
- **Slow reads survive leaving the screen.** Skills & plugins and the setup checklist keep running, and a return shows the last answer with its age. A running use count is a live bar with a percent.
- **Host-read sheets show their last copy offline,** with its age. A change made offline is refused with a sentence.
- **Smaller changes.**
  - The desktop sheet always lists the top CPU programs and sessions.
  - The open tabs list has a "N waiting" filter.
  - Send while a dictation is still coming back asks whether to send the transcript unread or read it first.

### Fixed

- **Words sent on a "+ new" screen run in the session it opens.** They no longer become a separate work item that waits for the repo to be free, even after an outage.
- **A queued prompt is no longer typed twice** after the desktop refused a stale send. The receipt reaches the phone, and a re-send hears the same answer.
- **Files search hits no longer replace a folder's listing.** Back, a crumb or a folder row shows that folder's own files.
- **The phone no longer offers the previous CLI proposal** while background agents keep the output busy.
- **The offline "handled needs the host" hint** has its own line and no longer slides over the queued line below it.

### Security

- **A passive device is never given the LAN identity secret,** and the phone keeps none from a passive pairing.

## 0.9.8 - 2026-11-13

### New

- **Running work names MCP tasks apart from agents.** The header pill, the reader's status strip, the turn foot and the turn-finished push say, for example, "1 agent + 2 MCP tasks". An MCP row wears a plug icon, and an MCP task is not counted as a parallel agent.
- **One skill suggestion sets All repos and this repo together.** The reason comes first and the state words are explained once. Apply writes both files with one receipt. Skill uses are counted across every repo on the desktop, and a suggestion that would change nothing is dropped.
- **Skills show where this repo differs.** A repo row follows All repos until a different value is picked there. All repos shows its own value and says where this repo overrides it. The choice between "just me, this desktop" and "everyone with the repo" sits in the save bar, with a one-line meaning.
- **npm and git-checkout installs get an update button.** An npm install updates to the version the phone confirmed, then restarts. A checkout updates when its upstream has new commits. The button refuses in words on uncommitted changes, own commits, a detached HEAD or no upstream. Both say what they skip (no signature check, no roll back) and keep the hand command beside the button.
- **Updates has its own door in Settings,** beside Plugins at the top.

### Fixed

- **A background MCP call no longer reads as done.** When the CLI moves a long MCP call to the background, the session stays running until its task-notification, and the turn-finished push names the MCP tasks.
- **A restarted session replaces its old row** instead of sitting beside it as exited, after a relaunch or a limit resume.
- **Token stats no longer show dollars priced at old rates.** A saved copy priced at other rates waits for the fresh read (a $248 week had read as $130).
- **The "In this repo" heading** over what every turn carries now opens skills & plugins.

## 0.9.7 - 2026-11-13

### New

- **Agent readings show what a session starts with.** The weekly readings add start context (with its parts), read-only looks before the first edit, and requests per committing session. A reading with fewer than five sessions is shown as absent, with the reason.
- **Agent readings over time, with markers.** A new card beside Over time marks changes such as instruction commits, model and CLI versions, and memory or skills listing steps. Tapping a marker compares the 14 days before and after it, with the band of normal variation, worded neutrally.
- **Weekly readings are bar charts.** Tapping a bar picks that week for every reading. Spend and who-did-the-work join them.
- **Dollar figures say where their prices come from.** Status bar tooltips name either Anthropic's price list with the date it was read, or the built-in price table with its date.
- **Fable 5.2 is priced** at $8 in and $40 out, with cache reads at $0.20. Sonnet 5.5 reads the cache at its published $0.10.

### Fixed

- **The Copilot week no longer starts a day early** on the 23- and 25-hour days when the clocks change.

## 0.9.6 - 2026-11-10

### New

- **Repo health reads more of your code.** Eleven new readings cover duplicate code, dead exports, import cycles, files that change together, fixes that follow a change, and tests changed alongside code. A reading that cannot be taken is shown as unknown and lowers coverage, never as a perfect score.
- **Repo health uses the tools you already have.** Vulnerable dependencies, analyzer findings, type strictness and coverage files are read from tools installed on your machine, each with a time limit. A missing tool is reported as absent with its reason, never as zero.
- **Dart and Flutter repos are read in full.** Import graph, test reach, clones and dead exports are now measured, so a Flutter repo no longer scores as if it had none of them.
- **Agent readings per repo and week.** The repo-readings sheet shows exploration cost, rework spend, compactions per committed session and escaped defects, read from your Claude session logs.
- **All sessions opens on the last scan.** The finished figures are kept on disk, so a new window or a reload shows them at once, with their age, while the refresh scan runs.
- **A reading that has not arrived says so.** Session, Always-on, Repo health, All sessions and Prompts show a spinning "Reading ..." line instead of an empty "nothing found" message, and All sessions adds a progress bar while logs are read.
- **Re-reading the logs and measuring repo health show VS Code's own spinner** in the status bar until they finish.

### Fixed

- **The extension starts no program except git.** Native-tool readings no longer try to run anything inside VS Code; each one is shown as absent with that reason.
- **A stopped first health read says so** instead of looking like an empty result.

## 0.9.5 - 2026-11-09

### Changed

- **Rebuilt with the shared waterplane modules of waterplane 0.1.22.** Nothing changes in what the extension shows or reads.

## 0.9.4 - 2026-11-08

### New

- **The file browser reopens in the folder you left.** Each repo remembers its own folder.
- **Every Questions card names the session's conversation beside its title.** Two sessions of one repo can now be told apart.
- **Each row in the tabs list shows its star, flag, prompt count and cost.** The launcher row already did.
- **The shift+tab chip sits at the very end of the key row**, past CLI.

### Fixed

- **A narrowed terminal no longer raises a false "asked you".** A narrowed screen kept the tail of an older, wider frame, and that text could end in a "?". A session that asked nothing showed a question, with the mixed text on its card. The agent's recap is also cut from the question check, so a "?" in it can no longer count as the ask.
- **The footer is no longer published as Claude's proposal.** Letters left on the composer's closing rule made the box run on into the footer. A proposal now needs a box that a rule closes.
- **A cached list no longer says the connection is down when it is up.** The age line read "down" under a strip showing 185 ms. It now says what is true: checking, connection down, no answer, or the host's refusal.
- **A sheet opened during a reconnect now reads the host when the connection returns.** It used to stay on its cached copy.
- **Smaller fixes.** The name fields on the New sheet open a lowercase keyboard, since project, folder and branch names are not sentences.

## 0.9.3 - 2026-11-06

### New

- **Render a changed Markdown file and edit it from its diff.** The diff has a rendered mode and a pencil. The file opens over the diff, so Back lands on that diff, re-read, in the mode you left it.
- **A repo can be shown under a name you choose.** Set it from the repo's own menu ("shown as…"). The name is stored on the host and shown on every device: launcher, tabs, Start sheets, pickers, search and push titles. The folder keeps its name, so nothing has to move to rename it.
- **Every reading on the connection strip has a chart behind its tap.** The health sheet charts ping, route, connection, unsaved items, sends and data by source over 1h, 24h, 7d or 30d. Drops, route moves and what is waiting are listed. Time the app was off screen is drawn as not measured. One sticky range control replaces seven pickers.
- **A crash finding can go to a session to be fixed.** Every finding now names its source.
- **The agent list and launcher have a drag grip.** A shortened agent list scrolls.

### Fixed

- **The context chart no longer slopes.** The window and the running total change only at a request, but the charts joined readings with straight lines, so a compaction read as an hour of draining. Both charts now hold a value until the next reading and drop at a compaction. The scrub and every total keep the real readings.
- **A dynamic workflow's agents are now counted.** They were in no figure: one session read 2 agents and $22 with 83 agents and about $207 spent. They now land on the turn of their Workflow call, and a row reads by what the agent was launched to do.
- **A retry line clears once the session answers.** "Retried (2/8), waiting for the reply" stayed up for the whole retried turn, so a working session looked like a failed retry. It now clears at the first reply.
- **A message sent with ultracode on is no longer left unsubmitted.** The labelled top rule of the composer was not recognised, so the words were read as already typed.
- **Smaller fixes.** The context sheet's name, buttons and age line sit on one edge, and its head scrolls away with the charts on a phone.

## 0.9.2 - 2026-11-04

### New

- **Run the pre-push checks without pushing.** The git view's Sync sheet has a new Run checks button. It runs your repo's own pre-push hook the way a push would, and pushes nothing. Each commit in the not-pushed list is marked with its result. A commit that passed offers Push up to here, which leaves newer commits local. The real push still runs the hook, so a result is only a mark and never blocks you.
- **The always-on list names the hooks that add to context.** A SessionStart or UserPromptSubmit hook in your settings, the repo's settings files or an enabled plugin now shows as its own row. Before, the list looked complete when it was not.

### Fixed

- **"% of week" no longer reads far too small a share.** On a desktop that does little of the week's work, the share was worked out against the whole account's usage, so a cheap session could trip the red spend mark. It is now refused in words when another paired desktop on the same account has done a large part of the week. An optional per-desktop setting adds up every paired desktop instead.
- **The incoming count says how old it is.** A checkout that had not fetched for weeks showed ↓0. The git sheet now fetches when it opens, and a count older than a day reads ↓? with its age in words.
- **Network failures when pulling are one calm notice.** A failed fetch gives its reason, such as a timeout or a transport error. A burst of network failures is one info notice naming every repo. A repo only asks for your attention after three network failures in a row.
- **Smaller fixes.** On Windows under WSL2 the CPU figure now covers all of Windows and no longer prints "0% in the kernel". The upstream-age note in the git review keeps its height when the branch list opens.

## 0.9.1 - 2026-11-02

- **Long or odd lines no longer stall the extension.** Reading a markdown file's front matter, or the activity and stats lines of a running session, could slow to a crawl on a very long line with a repeating pattern. These lines are now read in a single pass, so the time depends only on their length. Results for normal input are unchanged.

## 0.9.0 - 2026-11-02

0.8.0 and 0.7.0 were never published to the Marketplace; their changes ship here.

- **Repo health shows one series, the phone's.** When the repository holds a series the waterplane desktop app measured (`.waterplane/repohealth.jsonl`), that file is the one shown, always, and the refresh button reads it again (`read it again`) instead of measuring a second copy beside it. The two can no longer show different numbers. The extension's own copy is used only for a repository the desktop app has never measured.
- **Repo health reads the repository you are editing in.** A workspace opened on a parent folder (`~/dev`, holding many repositories) used to say "not a git repository". It now reads the repository that holds the active file, and a folder below a repository's root reads that repository. The panel's heading names it.

## 0.8.0 - 2026-10-30

- **Which build is running.** The status-bar tooltip and the panel's footer name this build: version, commit and build time (`0.7.0 · a1b2c3d · 27 Oct 08:42`, with `+ edits` when it was built from uncommitted changes). The repo's build list shows the same line for the build it last installed or published.
- **A cost window over undated records says so.** When part of Claude Code's log carries no date, a window it cannot place them in says how many it left out instead of printing a smaller total; every view words that count the same way.
- **The tree highlights a session only while the panel shows it**, and the note about left-out sessions always opens All sessions.
- **Always-on context lists files the way the phone does.** One row per file — path, then type and who reads it, then what it costs every request and on demand — instead of a four-column table that wrapped every path mid-word and split a skill into two rows. A folder with no instruction files of its own still draws the strip over this desktop's files.

## 0.7.0 - 2026-10-26

- **What every turn carries, measured.** The Session view shows what the conversation's first request actually carried, as Claude Code logged it: instruction files (with `~` paths and their type), the skill listing, MCP instructions, deferred tool names, subagent listing, hook context, and the system prompt and tool schemas (marked undocumented), with the unattributed rest as its own segment. One strip, a meter per row; hover reads a part, a click keeps it.
- **Always-on context draws the phone's strip.** Every file that reaches Claude Code on every request, by size and coloured by what the threshold does with it; MCP servers and other rows with no size are named markers, never a length. Hover reads a file, a click keeps it. **repo** and **desktop** chips cut the strip and the tables, and say how many rows they hide.
- **Listed beside the threshold:** `CLAUDE.local.md`, subagent descriptions (`.claude/agents/*.md`) and `.mcp.json` servers, plus this desktop's own files (user CLAUDE.md, auto-memory, user skills, plugin skills, user MCP servers). A line above `CLAUDE.local.md` and subagent files says what each costs. A repo file's name opens it.
- **The sidebar says the measured figure too.** Each session row ends with its first request's tokens (`first request 61k`), and Always-on context puts the newest session's first request beside the folder's estimate; the tooltip says which is which. The status bar's session tooltip names it as well.
- **Doors between the three views.** Session, Always-on context and All sessions each link to the other two; a costliest-conversation row in All sessions that is one of this folder's sessions opens it in the Session view (**context & cost**). All sessions' rows show each conversation's first request as a bar.

## 0.6.1 - 2026-10-24

- **Clicking the Copilot row no longer asks to sign in to GitHub.** It opens Copilot Chat's token use read off this machine's logs. GitHub's quota figure is its own optional action: the GitHub button on the row, or right-click.
- **The tree counts Copilot on a machine without Claude Code.** All sessions' headline shows Copilot Chat's tokens for the last seven days when Claude Code's logs have none, and Sessions says where Copilot's went instead of only "No Claude Code logs".
- **Always-on context reads skill descriptions the way a YAML loader does.** A `SKILL.md` with a byte-order mark, blank lines before its `---`, a quoted `"description"` key or an empty frontmatter block showed 0 chars every request and its whole text as body; a `>`/`|` description no longer counts the marker. A skill whose frontmatter really has no description says so on its row.
- **Two more Copilot settings are followed:** `chat.useAgentSkills` (off drops Copilot from every skill row) and `chat.includeApplyingInstructions` (off drops Copilot from `.instructions.md` files attached by `applyTo`).

## 0.6.0 - 2026-10-23

- **Token statistics with Copilot and no Claude Code.** All sessions gains a **Copilot Chat** tab: the prompt and output tokens Copilot itself recorded under each answer, per day and per model, with the premium requests beside them — read off this VS Code's chat logs, no desktop needed. On a machine where Claude Code has no logs, the view opens on it instead of an empty Claude screen.

- **All sessions is the phone's token screen itself.** The view used to re-create it from the phone's cards with its own copy of the screen's logic, and fell behind it; it now draws the phone's own body and stylesheet, so every span, switch, chart and sentence is the same and stays the same.
- **Live limits from the waterplane desktop, if you want them.** Off until switched on (the line at the top of All sessions, or `waterplane.desktopUrl`): the view then reads a waterplane desktop on this machine — loopback only — and adds the five-hour and weekly limit windows, the week since the reset, the dollar period, the past-window grids and the other backends' ledgers.

## 0.5.1 - 2026-10-21

- Repo health uses a git that runs, not just the first one on the extension's PATH: each candidate (`git.path`, PATH, and on macOS Homebrew's and the Command Line Tools' git) is tried with `git --version` and the first that works is used. A Mac whose `/usr/bin/git` refuses until Xcode's license is accepted, while the terminal's git works, now measures. `DEVELOPER_DIR` reaches the engine too.

## 0.5.0 - 2026-10-21

- Insight first: the tree leads with **All sessions** and its last seven days (`7 d: here $14 · all $80 · 2 h ago`), before and after a read, then Repo health, Always-on context and Copilot. Sessions sits second and open while a session ran in the last 30 minutes, last and closed otherwise; a fold you set yourself is kept.
- The panel opens on All sessions, or on the Session view while one is live, instead of always on Session; while the panel stays open it keeps the view you left it on. All sessions says how old its reading is (`Read 2 h ago`) beside Re-read every log now, and drops the conversation-count line the footer already had.
- No scan at startup for the headline: each finished log read leaves a small summary in VS Code's storage, shown after a reload with its age; one more than seven days old is not shown. A changed `claudeConfigDir` drops it.
- The status bar shows a session only while one is live; otherwise the last seven days' cost, this repo's when the logs have a priced figure for it (`7 d here $14`), else everything (`7 d all $80`), with the reading's age once it is over a day old.
- A line above the first row of `CLAUDE.md`, `AGENTS.md`, `copilot-instructions.md`, `*.instructions.md`, `.claude/rules` and skill `SKILL.md` files says what the file costs on every request (its Always-on row's reading, in tokens); a click opens Always-on, saving the file updates it.
- Repo health on a Mac whose git is blocked by Xcode's unaccepted license says so in plain words with the fixes (`sudo xcodebuild -license accept`, switching to the Command Line Tools, or `git.path` to another git), and no longer offers Forget, which could not help. The tree's row reads `git blocked: Xcode license`.

## 0.4.1 - 2026-10-21

- The Copilot row shows your plan and this month's premium requests counted from this machine's Copilot Chat logs, with no GitHub sign-in and no network. A click still reads GitHub's own figure, which knows the limit.
- Repo health no longer calls a real repository "not a git repository" when git refuses to read it (dubious ownership / `safe.directory`, a broken Xcode command-line-tools shim, an unknown repository extension). It quotes git's own message, which carries the fix.

## 0.4.0 - 2026-10-20

- Copilot quota in the tree: premium requests and chat usage, read with VS Code's own GitHub sign-in. It is the extension's one network call, so it stays off until you click the row (kept per machine), re-reads every 10 minutes while on, and a right-click turns it off.
- Always-on weighs Copilot's instruction files too (AGENTS.md, `.github/copilot-instructions.md`, `.github/instructions`, skills under `.github` and `.agents`) and names who reads each file and when. Copilot counts only in a folder with a Copilot file of its own; VS Code's instruction settings drop it from a row when turned off.
- Claude's always-on weight now also counts CLAUDE.md `@imports` and unscoped `.claude/rules`.
- Always-on names instruction files one agent carries twice (AGENTS.md copied into CLAUDE.md, or imported and repeated), with the repeated characters and how one copy can serve both agents.
- Repo health states a failed read once instead of quoting the engine's error again on the run's line.
- A folder with no CLAUDE.md or skills says it carries nothing always-on, instead of drawing ~0 tokens over an empty bar.
- Repo health on a folder that is not a git repository says so once, in the view and on the tree's row, instead of quoting the engine's exit twice and offering Forget.
- The listing shows the Repo health view too: a third screenshot, over a fictional repo's generated git history.
- The extension icon has transparent corners instead of a white frame on a dark panel.

## 0.3.0 - 2026-10-19

- A fresh install from the desktop app's install build loads itself: every open window restarts its extensions once, a few seconds after the install (the build's `restart` option, on by default). No more hand reload.
- Repo health is laid out as the phone's: one status line with its details behind a `?`, a sticky jump bar with the refresh button, one weeks | commits x-axis choice for every chart (kept across reloads), and a card per section — score, longest file, the tiles as a two-column grid that opens one tile at a time, always-on weight, size, the table, the repo's own readings.
- Repo health leads with the health score, as the phone does: an absolute 0–100 per week held down by its worst reading, the alert that names it, its line, and the picked week's contributions. Derived from the series the view already read, by the same code the desktop app serves it with — including the per-commit series and the older-engine reason. The tree's Repo health row shows it. Not drawn for a scope.
- Beside the score, a dotted context-per-request line per week, folded off the All sessions log scan once it has run (nothing is scanned for it).
- The tree's Sessions section stays collapsed once you collapse it (a live log write used to re-open it), across reloads too.
- The tree no longer lists Optimisation prompts; the prompts stay beside the views they quote.

## 0.2.0 - 2026-10-16

- Repo health follows the engine's 2026-10-16a definition: escape hatches count only unexplained ones, re-touch counts only rework. A series measured under the old definition is still drawn; a measure refuses to mix the two, and the view offers to forget the extension's copy and re-cut it.
- Two groups, each with its own heading: waterplane's readings, and the repo's own readings declared in `.waterplane-shared/health.json`.
- A reading the repo disabled or replaced says so on its tile, with the repo's reason; entries the file got wrong are listed.
- The extension does not run the commands that file names (it starts only `git`): those readings show as absent with the reason, said once at the top. The desktop app runs them.
- The "why is this metric rising" prompt states what the reading counts, in the same words the phone uses, and any change the repo made to it.

## 0.1.0 - 2026-10-12

First release.

- Status bar: the current session's cost and context percentage; hidden when the folder has no session.
- Panel: per-prompt cost, context window over time with compactions and cold rebuilds, the token and dollar split, all-sessions overview.
- Always-on weight: what `CLAUDE.md` and skill descriptions cost on every turn.
- Six optimisation prompts, copied or typed (not sent) into the active terminal.
- Health tab: repo health over the folder's git history, read by the bundled engine, measured only on a tap; the series lives in VS Code's global storage.
- Subagent lanes under the context chart; subagent cost counted in the session total.
- Activity-bar tree as the one navigation: the recent sessions (cost, context, age, live marker) and the four other views with a one-line headline each. A click opens that view in the panel, an editor tab with no tab bar of its own.
- No telemetry, no network. Dollars are API list prices, not a bill.
