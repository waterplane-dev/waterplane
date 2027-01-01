# Changelog

Notable changes. This project has no release branches — `main` is the supported
version — so entries are grouped by the release they shipped in. A fixed security
vulnerability in what ships is listed under a **Security:** bullet of the release that
fixed it, with its CVE or GHSA id when one exists.

## 0.1.52

### New

- **The start page has a box that starts work.** Type or dictate what you want done. Repo and time are filled in from your own words, by a list you can edit in Settings, without a model call. You see where it goes before you tap Start.
- **The start page has three views.** Sessions shows every open tab, Cockpit is the page of repos, and Agents shows who is working, what waits for you, how the desktop is doing and what starts next. Each view lets you choose which details a session shows.
- **Waiting work is one list.** Activity, Queued, Scheduled and Backlog are now one Backlog with six groups, such as "Waits for your tap" and "Starts by itself". Every number opens exactly the items it counts. An item is edited in the same sheet you send from, with voice and pictures.
- **The prompt pad is gone.** Its notes move to the backlogs of their repos, and the start page's box takes its place.
- **Read aloud and podcasts go on in the background.** The lock screen shows what plays, and a headset's keys work it. This needs the new Android app.
- **Listen to part of a conversation as a short podcast (experimental).** Long-press in the reader and pick "Podcast from here". It says who writes it and about what it costs first.
- **The Android apps screen is one list with one page per app.** Installing an app once turns on its later updates, and a problem is shown with one sentence and one way to fix it.
- **Charts show what happened, in one look.** A session's charts show dollars over time, what they went to and what each subagent used. Token usage, this desktop and your local models have new charts too, and you can zoom and pick in all of them.
- **The desktop keeps a record of itself.** Processor, memory, disk, graphics cards and local models are noted once a minute and kept for 90 days.
- **Token usage shows what waterplane's own AI features cost,** feature by feature.
- **Halt shows what it would stop before you tap it,** with uncommitted files named.
- **A calmer session header.** The name leads, the buttons are one row, and one line says how full the context is.
- **A shut-down iPhone or Watch simulator can be erased with one tap** under Disk space.

### Fixed

- **A start tapped while offline no longer runs an item a second time.**
- **After a usage limit, nothing is typed before a reset time that is known.**
- **A session that waits to try again reads as working, not as done.**
- **A wait of more than 24 days no longer ends at once.**
- **The terminal shows signs that Android phones drew as empty boxes or emoji.**
- **The same failing call in a loop is pointed out after 5 times, not 20.**
- **The start page's box can still send pictures when the phone's storage is full.**

## 0.1.51

A security release: 0.1.50 with the fixes below and nothing else. Please update, above all if other people can reach your desktop over a shared Wi-Fi or tailnet.

### Fixed

- **Security: four ways to freeze or overload the desktop are closed.** The WebSocket library `ws` is now 8.23.4. Before, a device that could reach waterplane's port might do this without signing in (CVE-2026-162250, CVE-2026-162251, CVE-2026-162252, CVE-2026-162253). None of them gives access to your data or your sessions.
- **Security:** unit names are fully escaped before read aloud searches for them (found by CodeQL). Nobody could make use of it, and what is read aloud stays the same.
- **Security:** for people who build the Android app, the build tooling uses `tar` 8.1.12, which fixes six advisories. The app itself does not contain it.

## 0.1.50

### New

- **A podcast about what your agents built (experimental).** It tells you what was built, why, and what was hard, in two voices made on your own desktop. Ask in the middle of it, typed or by voice, and the same voices answer. An episode is one paid call to Claude, about $0.50 at list price with Opus, and sends the picked projects' prompts, answers, commits and decision records to it. The price is on the button. Off by default: switch it on under Settings › Plugins.
- **The Decisions list offers to set a repo up.** In a repo whose agent was never told to write decision records, it now says so and has a "set up" button.
- **The podcast demo speaks with real voices,** so you can hear it without a desktop.
- **The VS Code extension is updated to 0.9.19,** with compactions split by reason and prices for the newest models.

### Fixed

- **The "set up" buttons for decisions and requirements say "setting up…"** while the desktop works, so a second tap no longer answers "already there".

## 0.1.49

### New

- **Answers can be read aloud (beta).** The headphones button on an answer plays a short spoken summary first, or the answer as it is written. The voice runs on your own desktop, after one download of about 233 MB. A summary is an extra model call, and the player says who writes it before the first one. English only for now. Switch it off under Plugins.
- **A run over several repos gets a lead session.** It reads the other sessions, steers them and answers ordinary questions. Permissions, plans, trust and anything destructive stay with you. You can switch it off for a run.
- **Finished sessions close by themselves** after two quiet hours, and reopen where they left off. One with anything left in it stays open. On by default; the switch is in Settings.
- **The live desktop now works on Linux with GNOME.** You can see and control it from your phone, and with control on you can unlock it without the password. So far it has been tried only on Ubuntu 26.04 with GNOME 50 in a virtual machine.
- **You can see which sessions used a local model.** They are listed under the model on This desktop, one tap away, and other programs that used it are named too.
- **A desktop can wait a week before it takes a new version.** The switch is off by default, and "update now" takes a waiting version early.
- **The context sheet warns when a conversation has stopped compacting itself.**
- **The desktop strip shows free disk space when it runs low,** under 20 GB unless you set another limit.
- **You can choose the dictation model on the phone,** and download one that is missing.
- **The newest Claude models can be picked by exact version,** including Opus 5.6, Sonnet 5.6 and Fable 5.2.

### Fixed

- **A tap now shows on the button or row you tapped,** and every copy button says that it copied.
- **Unlocking the desktop sign-ins with your fingerprint works again when the app starts.**
- **Opus 5.6 and Sonnet 5.6 turns show a cost** even when the desktop has never read Anthropic's price page.
- **A long or malformed document no longer freezes the reader** for seconds.
- **A notification no longer closes a prompt you are editing** without asking first.
- **Back from a conversation opened from search returns to where you were,** not to a list you never opened.
- **The first prompt is no longer typed into Claude Code's "Trust this repository?" question.** That question is left to you.
- **A model that Ollama runs on its own servers is no longer called local and free.**
- **The screenshot button no longer hangs on GNOME 50.**
- **Session titles on This desktop are no longer squeezed to one letter** on narrow screens.

### Security

- **Only a desktop you allow can put code into the phone app.** Every desktop after the first also needs your fingerprint or screen lock. This needs the new Android or iPhone app.
- **A desktop can no longer pose as another one to get its new sign-in** when you pair again.
- **Locking the desktop ends every pairing code made while it was open.** Such a code could be used for up to 10 minutes afterwards.
- **A paired desktop can no longer turn your desktop's own request back on it,** or fill its memory with an endless answer.
- **Traffic meant for your own computer no longer goes through a proxy.** With one configured, prompts, sign-in links and local model conversations could be sent to it.
- **Approving a project's new MCP server is always left to you.** A lead session or an answering plugin could have approved it.
- **Removing a phone also ends its browser notifications.**

## 0.1.48

### New

- **You can set when Claude Code auto-compacts.** A button beside /compact sets the window for this repo or every repo, checks it against Claude Code's own /context, and warns when a setting is not working.
- **The agents graph now goes back weeks.** The desktop records how many agents are running and keeps 90 days, so you can pick a range from an hour to 90 days and step through it.
- **Simulator pictures can go straight to the annotator.** Select live or past pictures in an enlarged tile. Each takes its details along, including the app and device where the simulator reports them.
- **Dictation pauses your music or podcast.** Playback resumes when the mic closes. This needs the new Android app.
- **Messages from another Claude session have their own card.** It names the sender instead of showing raw tags as your own words.
- **New files say when they were made or changed.** The times appear in the new-files strip and the full-screen viewer.
- **The launcher asks once about a GitHub star.** It waits for a week and 20 prompts of real use, and either answer ends it.

### Fixed

- **Ultracode and the mode now update during a turn.** A long list of agents no longer hides the mode.
- **Checklists in an answer no longer turn into buttons** while shells or agents are running.
- **An answered question no longer shows as "asked you"** while the work carries on.
- **The context chart no longer mistakes an idle compaction for the limit.** Agent readings also count full-window, idle and manual compactions separately.
- **A blank screen after returning to the Android app now recovers.** This needs the new app.
- **Marking several photos one by one no longer fails to decode them as easily,** and Back no longer passes through empty screens afterwards.
- **Links that opened in a browser are no longer reported as failed.**
- **A repo keeps its main checkout's name** when a linked worktree sits beside it.

## 0.1.47

### New

- **Workspaces hold the work that does not belong in a repo.** They are listed above your repos, and one called Workspace is set up for you. You can also add a new one or use a folder you already have.
- **Each topic in a workspace gets its own folder.** New session asks for a new or recent topic, and files you send and get back stay with it. Where the workspace uses local git, the topic is committed when the session ends, leaving out files over 25 MB.
- **A topic can become a repo when it grows.** "Make it a repo" on its row moves the folder out and commits it. It creates no remote.
- **Workspaces also work with a local model.** It can fetch web pages there. If Claude Code is signed out and Ollama has a model, a new workspace session uses it unless you pick another.
- **You can turn a picture before you send it.** A key in the marking screen rotates it a quarter turn, and your marks turn with it.
- **Decision records are easier to start and find.** A repo's set-up page and new projects offer to set them up, and a switch at the top moves between requirements and decisions.

## 0.1.46

### New

- **On a Mac, the desktop checklist can install a guard that keeps it reachable.** When memory runs critically short it unloads local models and stops known model runners. When Tailscale is cut off while the internet works, it restarts Tailscale. Your phone gets a notification of either.
- **This desktop says when the phone could not reach it, and why.** The list comes from that guard, so it is there on a Mac only. After a reconnect, a short note names the cause once.
- **A repo's menu opens its decision records.** Each one shows the reason and what was rejected. They can be searched and filtered by who decided. A repo without records has no such line.
- **A simulator's past pictures show where something changed.** Red marks sit under the slider, and two buttons jump to the previous or next change. Each simulator has its own timeline, and a ticking clock rarely counts as a change.
- **You can dictate the message while marking a picture.** A microphone sits beside the message row, which now says "type".
- **A desktop run from a checkout can try each new Claude Code version by itself.** It starts a real test session, and the phone hears when it fails. It is off by default (`WATERPLANE_CLI_SMOKE=1`), because it uses your plan.

### Fixed

- **Prompts reach a new session again with Claude Code 2.1.348.** The grey hint in its empty input box was read as typed text, so every send was refused.
- **A refused message keeps the desktop's reason.** Retries used to replace it with "the desktop hasn't answered yet".
- **The phone leaves a Wi-Fi route that stops answering.** It moves to Tailscale, where there is one, instead of waiting on an empty reader. The reader also no longer says "no turns yet" when it could not load them.
- **Short dictated clips no longer come back in a language you do not speak.** A clip heard as another language is read again in your microphone languages.
- **The floating buttons leave the reader more room.** When folded at the side they take a narrow margin, and the status line uses the space beside them at the top.
- **A session you have not opened yet no longer sinks to the end of the tabs.** It is sorted by when it started.

## 0.1.44

### New

- **Pair another phone now asks what is on the other phone first.** It then shows the one QR code that fits and says what the camera will open. The default is now a link that opens the app over Tailscale.
- **Keep favourite files one tap away.** Star a file in the file viewer, and a heart in the session header drops down that repo's list.
- **Claude's proposals can be sent as they are again.** A send button queues the words unchanged, and the pen still puts them in the message box for editing first.
- **Disk space can clear Docker's unused images and build cache.** They show as one temporary row. Containers and volumes are left alone.
- **Android system images in Disk space say which emulators use them,** or that none does.
- **Alt+K opens and closes the launcher's menu.** On a Mac it is ⌥K.
- **The launcher search and the open-tabs list find a session by its id.**

### Fixed

- **The floating buttons no longer hide tables in the reader.** When they sit near the top, the reader starts below them.
- **The live desktop header stays on one row on a phone.** The title shortens, and close is now an X at the top right.
- **The live desktop typing box is tidier on a phone.** Its buttons line up on the left, and close is on the first row.
- **The demo no longer saves its sample files to your device on its own.** In the demo, a file is saved only when you tap.

## 0.1.43

### New

- **A simulator tile can scrub back through its past pictures.** The enlarged tile has a slider and older/newer steps, says when each picture was on screen and offers a way back to live. Pictures are kept on the computer, even while no phone is watching. Switching the tile off on its last repo deletes them.
- **Simulator tiles are now tabs in the session header.** A tap opens the enlarged tile. Past two tabs they show icons only, with the latest picture where there is one.
- **A wide window can put the header and compose box beside the terminal.** The terminal and reader then run the full window height. It is experimental and off by default, under Settings › Look and feel. The column's edge drags to resize it.
- **Live desktop takes your own shortcuts.** Save chords under ★ and send them with one tap from the key row. While you hold a modifier, the row also offers digits and a one-key box to finish the chord.
- **A zoomed live desktop no longer goes black when you pan.** The last picture seen stays behind the live one, with options to mark old parts and load around the view. Another option, off by default, keeps a low-resolution picture of the whole desktop live.
- **Setup check can hand all its findings to one agent.** With two or more findings an agent can answer, one button sends them to a single session instead of one session each.
- **Tapping a picture in the draft opens the annotator on it.** Before, marking it was one tap further, behind the viewer.

### Fixed

- **Tapping Claude's proposal no longer sends it.** The words go into the message box, below anything you have typed, so you can edit them first.
- **The session screen leaves more room for the terminal on a short phone.** The header, status line, attachment and bars take less height, and some rows now scroll sideways.
- **Mark & send no longer squeezes the picture away on a short phone.** The tool rail is also a single column that scrolls.
- **A busy repo card on a phone no longer stacks its chips in one tall column.** They fill the room beside and under New session, aligned to the right.
- **Reopening the live desktop after a dropped link no longer silently loses the whole-desktop picture.**
- **Links chips come back after a failed read.** It is retried every 10 seconds instead of hiding every repo's chip until the next reconnect.

## 0.1.42

### New

- **The pair sheet can show a browser QR for a phone with neither the app nor Tailscale.** It carries only the plain Wi-Fi address, and the browser signs in with the LAN password. The card says in one sentence that plain http is unencrypted and warns when no LAN password is set. It has a copy row, and this QR never expires. Each QR switch now has its own icon and title.
- **The iPhone app now has the same native features as the Android app.** The lock uses Face ID or Touch ID with the Secure Enclave. Push alerts arrive through Apple's push service. Pulled files download in the background. The share sheet sends to waterplane. The app updates its web bundle over the air. Wi-Fi and tailnet detection work.
- **The new-files strip hides like every other strip.** There is no question any more. The strip flies into the hidden-strips corner button, and the first hide on a phone explains this once. Hides you set earlier are still honoured, and Settings still undoes them.
- **Send unread survives more.** It now outlasts a reload and a walk to another session. If the compose box is gone, the words become a work item pinned to that session and run when it is free. Pictures, a changed aim and the phone's own recogniser are covered too.

### Fixed

- **Screen Recording and Accessibility grants for the desktop helper survive a rebuild on a Mac.** The helper is signed with a local certificate. This build asks you to grant both one last time. It also builds for the right chip when Node runs under Rosetta on Apple silicon.
- **A report regenerated at the same path now reloads in the open viewer.** Before, the old text and the old read mark stayed on screen.
- **A phone's late-arriving Tailscale address is bound when it appears.** Before, a missing address at boot stayed unbound.
- **A plugin's shut-down action shows a power icon, not the play triangle.**
- **Several boxes no longer touch the right screen edge.** They are the filter bars, readings jump bar, activity verbs, search rows and the backlog's move column.
- **Installing an update installs the commit the list showed.** The rollback confirm says which date's state comes back and what stays as it is.

### Security

- **A Tailscale-looking source address on the Wi-Fi door no longer skips the LAN password.** Peers are now trusted by the door they came through. Only the Tailscale address the host really bound counts, and the Tailscale IP comes from `tailscale ip -4`. Logging in through the https serve door now sets a Secure cookie and HSTS.
- **Pairing codes are burned when redeemed on a socket they may not cross.** Only a TLS socket at the browser certificate's name counts as one they may.
- **A self-update rollback no longer brings back sign-ins, keys, LAN passwords or queued work.** Before, a revoked phone's token could return. The update key also survives a descriptor shortage and a second daemon.
- **A single device can no longer flood the relay.** It is held to 8 waiting and 120 started messages per 10 minutes, and the phone retries when it reconnects.
- **A clock set back no longer skips the app lock.** A missing sensor alone no longer opens it. Boot never deletes plain tokens on an unproven sealed copy.
- **The Windows launcher no longer picks up `npm` from the caller's folder.** `--model` is refused unless it is a plain model id.
- **Plugins from outside the repo can no longer auto-fire.** An offered file download that is interrupted no longer deletes the file. Plugin installs and updates are held to the commit shown.
- **A hostile repo can no longer start a program through its git config while the disk-space plugin checks build output.** The requirements plugin's setup no longer writes through a symlink or outside the worktree.

## 0.1.41

### New

- **Plugin pictures on repo cards are easier to manage.** They now sit in a full-width strip under the chips, each with its own on/off switch for this phone. Turning one off folds it to one line and fetches nothing. Drag the grip all the way up to hide every plugin tile, and tap the enlarge key on any tile to open its larger view and buttons. A tile with no picture takes one line instead of an empty box.
- **A tile can offer a choice of what it shows.** Pick from a compact row of options beside the picture, on the card or in the enlarged view.
- **Tiles say which session is using them.** The card and the enlarged view show "Used by" with the session's tab name, and tapping it opens that session. Some tile actions now ask for a second tap before they run.
- **Simulator tiles are easier to find.** A plugin's card lists the repo cards its tile is on and lets you add one. On a repo's set-up page, Simulators is now the first section. A Connect IQ, Android, iOS or watchOS repo is offered the matching simulator tile there while its plugin is missing or off.
- **A compaction summary shows as a divider in the reader.** The summary is folded under it like a tool call, no longer shown as a prompt. Find and copy include its text.
- **The agent strip and This desktop graph show sessions waiting on their subagents.** They appear as a second number and are not counted in the total.
- **You choose how long to hide the new-files strip.** The X asks whether to hide it for these files, this session, every session of this repo or everywhere. Settings › Look and feel › new files strip shows what is hidden and brings it back.

### Fixed

- **Commit now says it is committing, and why, while the pre-commit hook runs.** Before, a tap looked dead and the second tap read "Still working". A failed commit or branch request no longer leaves the sheet busy forever.
- **The model wheel no longer reads "9 of 8".** It counts only listed models and says when a session's model is drawn as an extra spoke. Fast mode drops "turn on" once the CLI has refused it.
- **The enlarged tile sheet no longer sits flush against the screen edges.** Its switches, action rows and notes now have the side gutter.

### Security

- **Updated `ws` to 8.23.0.** It handles the phone socket on the host and fixes a memory exhaustion bug triggered by pong frames (GHSA-37g9-w4hg-h9qr).
- **Updated `cross-spawn` to 7.1.2.** It fixes command injection through Windows batch files in the dev tooling and the Capacitor CLI.
- **Updated `minimatch` to 11.0.9, plus `glob` and `tar` in the app's tooling.** The `minimatch` update fixes GHSA-cf2h-pxjq-68xw and GHSA-c859-jr93-m5j4.

## 0.1.40

### New

- **Plugins can show a picture on a repo's card.** Switch it on per repo on the repo's set-up page (it is off by default). You can refresh the picture, tap to enlarge it and use the plugin's actions beside it, or turn on auto-update on your phone, which warns you what it costs.
- **Switching views now uses tabs.** Apps, Setup & health, Waiting work, Connection, Archive, Pull and the repo and agent readings show underlined tabs, so they no longer look like filters.

### Fixed

- **Signing in from a shell no longer offers a link that only works on the desktop.** During `claude auth login`, the app now leaves out the Open button for the desktop-only sign-in page and keeps the printed code link.

## 0.1.39

### Fixed

- **The npm package builds again.** The 0.1.38 npm build failed on a type error that appeared on Linux, and that error is fixed.

## 0.1.38

### New

- **You can choose your date format.** Settings › Appearance › date format offers presets or your own pattern, syncs it, and applies it to the dates the app shows.
- **Session rows can show more facts.** In Settings › Appearance, pick any of opening time, open for, idle for, model and context left, separately for the open-tabs list and the Home session card.
- **Session rows say how each session was opened.** For example, a row shows when it was run by hand, chained, resumed or started late. A plain New session tap adds nothing.
- **Header counts are quieter and show the whole number.** The badges are grey with no "9+" cap, and "numbers on buttons" in Settings › Appearance hides them.
- **Activity counts open exactly what they count.** Tap "already ran" or "more elsewhere" on a repeated prompt to list those copies, then go back to the earlier list.
- **A backlog row's time can be changed from its edit form.** "when & where…" opens the row's own Send sheet.
- **The token line in the health chart steps by day in commits mode.** A change in usage now shows without waiting for the week to end.
- **The VS Code extension can preview the app in a tab.** It is off by default, can be turned on with `waterplane.appTab`, and always uses the wide layout.

### Fixed

- **Chains wait for background work to finish.** A session that ends its turn with agents, workflows or background shells still working now stays running and says what it waits for.
- **The share sheet shows its rows again.** With many sessions and repos, its lists could shrink to nothing so that none could be picked.
- **A chain or sweep refused part-way no longer sends steps twice.** Only the unsent rest stays in the box, and a message names what was queued.
- **A note that could not be deleted now says so.** Full or private phone storage could leave it on the pad without a word.
- **Back returns to your place in a list.** A sheet you come back to is no longer scrolled to the top.
- **Dictation no longer lands on older text.** Words arriving while you type are added to the newest draft.
- **Hidden shell links stay hidden.** New plain links no longer bring the bar back, while a sign-in code or the wait for one still does.
- **Fan-out presets synced from another phone appear at once.** The sheet no longer needs reopening.
- **Damaged upload records no longer block unrelated sends.**
- **A Tailscale serve address added while the desktop is running works without a restart.**

### Security

- **A forged host name can no longer put a proxied request under the desktop's own rate limit.**

## 0.1.37

### New

- **Each repo has a set-up page.** It is offered once over a repo's first session and stays in the repo menu. You tick what you want, including a Links pin and, for Android repos, download and install by itself. With no repos yet, the first-run card offers a new project, a clone or another folder.
- **New projects can be set up further as they are created.** Tick boxes for what else this desktop can set up, extensions included, and it is done before the first commit.
- **Every repo card gets a health score without any setup.** The hourly check takes a repo's first reading. Repos without tests or source still show no score.
- **A laptop browser can open the app over plain LAN with real HTTPS.** `waterplane lan-cert issue|show|remove` manages a certificate for one name, and phones that are already paired are not affected.
- **Recently closed shows stars and follow-up flags.** You can toggle them on a row and filter the list to either.
- **Remote desktop can copy a screenshot on the desktop.** A second button beside the camera puts the picture in the desktop's own clipboard.
- **The logo opens your open tabs on a phone.** It shows how many there are, and you can hide the number from its card or in Settings.
- **You can arrange the session screen more freely.** Drag the floating buttons anywhere, resize the agent rows and outline in the reader, and press Alt+G on a keyboard to toggle full screen.
- **Gallery, Downloads and Links do more.** "Browse files" opens the repo's file tree from the gallery, each Downloads section has "delete all", and Links can look at the cloud through a named sign-in command when gcloud is signed out.
- **The leave-the-app dialog offers "Copy link".** This needs the new APK.

### Fixed

- **Sessions stopped by a reboot no longer vanish.** They are listed under Recently closed with their prompts and tab name, marked "stopped unexpectedly".
- **Back closes what is on top and keeps the screen.** Dialogs, hint cards and popovers close first, and a dialog with typed words stays and says so.
- **Send & run on a picture waits for your dictation.** Words that arrive while it asks are no longer sent past or cleared.
- **Combine pictures saves faster on a busy page.** The JPEG no longer waits for an idle moment.
- **Sessions find tools in `~/.local/bin`.** Sessions and builds started by the desktop now have it on their PATH.
- **`/fast` works while a session is busy.** It is sent at once, and a refusal from the CLI is shown.
- **Screenshots work in more cases on macOS.** The desktop helper takes the picture when Node is refused the screen, and a refusal says which setting to allow.
- **Repo cards draw cleanly.** Chips no longer cover New session in a narrow pane, and the frame and colour edge are no longer cut by lines and gaps.
- **Costs read consistently.** Dollar amounts show two decimals, and a cost notice no longer keeps coming back for some sessions.
- **A nearly full disk no longer leaves half-written files.** The browser certificate, update lock and recordings are written completely or report an error.
- **A prompt that appears while the screen is being read is no longer missed.**

### Security

- **Other websites can no longer put the app in a frame.**
- **A name your local network answers for is no longer trusted by its address.** A web page using a `.local` or short host name could connect as if it were on the desktop itself or on Tailscale. Such connections now need the password or a device token, and a password sign-in there ends after 12 hours.
- **`*.ts.net` names are trusted on the desktop only on real front-door ports.** A hand-made forward on another port no longer counts unless its origin is listed in the allowed origins.

## 0.1.36

### New

- **Ask buttons remember the session they started.** A "last answer" link under the button jumps to that session while it is live, says where it went once it is closed, and says "still starting" while the new session is queued. It is on the Setup & health findings (ask the agent, fix in this repo), the repo readings and the CLI health inspect button.
- **Downloads show a speed for the app's own engine.** The service reports bytes only, so the rate is measured between syncs and left out when there is no recent reading.

### Fixed

- **Combine pictures no longer makes you wait after "combine & mark".** The full-size picture is drawn while the preview is on screen, and the tap uses it when nothing has changed. Two screenshots side by side took seconds of "combining…" before.

## 0.1.35

### New

- **Token usage shows what each limit week cost.** "Cost per limit week" lists every weekly window's list-price dollars as labelled bars, newest first, with the running week marked, the median finished week and how far this week is into it. A tap sets the span, as a box does.
- **Token usage splits 90 days by repo.** Each day's per-repo tokens and money are kept, so a span past 35 days adds up the days. Local-model tokens stay apart, so the Anthropic-only view can leave them out.
- **Token usage rows show their dollars when counted in tokens.** By-model and by-repo rows carry their list-price cost.
- **Disk space shows one card per real disk.** The fullest comes first and is picked by default. Lists, large files and "clean all" follow the picked disk and say "n of N", with an every-disk button. A delete reads free space on its own disk.
- **Disk space appears much sooner.** Temporary and AI-model rows, the ones with a delete button, arrive as soon as they are sized (14 s here instead of waiting two minutes on one big folder). Rows not yet sized say "still being measured".
- **Disk space is faster on a Mac and on Windows (WSL).** The Mac large-file search asks Spotlight and answers in under a second. On WSL, rows are listed first and sized after: first rows in 29 s instead of 258 s, and no folder is left at "size unknown". The launcher's This desktop menu has a Disk space line.
- **Home repos can be pinned to a chosen place.** The ⋯ menu's "Pin…" offers the places between the other pins, named by their neighbours. A divider marks the unpinned rest and switches their order between open sessions and name.
- **The Commits screen shows a commit's changed files.** Each file opens its diff in that commit, and Back returns to the commit still open.
- **The speed test draws a live graph.** Download and upload Mbps over time are drawn while the run goes and kept after it. Upload now reports progress and a percent.
- **The image viewer zooms with the wheel and pinch.** Zoom follows the pointer, a double-tap zooms at the tapped point and fills the width, and the ceiling follows the picture's own pixels, so a tall contact sheet can be read.
- **Every Setup check finding says when it was first seen.** One already open at a repo's first check says it may be older.

### Fixed

- **Dollar figures from $1,000 up always use a comma.** A German phone showed $16,956 as "$16.956".
- **Token usage repo rows show their dollars again** under All time.
- **Disk space on Linux counts each disk once.** Btrfs subvolumes and bind mounts no longer list one disk as four, and a row whose disk is unknown says so. A Linux or WSL desktop no longer offers a Mac's Ollama models for delete.
- **The Apps sheet keeps its side gutter.** The waiting-to-install filter and the delete-after-install switch were flush with the edge.
- **The Scorecard head keeps its left gutter.**
- **The Desktop extension is called "Remote desktop" throughout**, instead of sitting next to "This desktop".

## 0.1.34

### New

- **A restart no longer reports success for someone else's host.** If another install is answering on the port, the Windows launcher now refuses to restart, names that host's folder and gives the steps to stop it. The updates screen shows the command to run by hand and has an "in shell" button that drops it into the updates shell's prompt box.
- **Crash reports hand off to the agent in one tap.** "Investigate & mark" asks the agent to check whether a newer commit already fixes the crash, make the smallest fix if not, and mark the result. With two or more open crash groups, one button covers them all.
- **The watch screen opens with one answer.** It reads "Nothing open — all handled", "1 open finding to look at" or "not fully read today", with its age. Crash groups are titled by app and error, and every fixed mark sits under one "Marked fixed" heading.
- **Words rescued from a lost draft go to the repo's backlog.** They are held and marked there, with a red "N rescued" chip on the repo row, instead of landing on the pad.
- **The connection strip shows a third setting when something is wrong.** It appears for a down link, slow or lost pings, an unprotected link, a stuck send or a restarting desktop, and stays 30 seconds so it doesn't flicker.
- **A gear on Connection, This desktop and the open-tabs list opens Settings at the top lines.** The main menu also reaches all three.

### Fixed

- **Peer reports no longer come back unconfirmed.** Long prompts that scroll past the first line of the composer are now recognised as delivered.
- **A session started from the Setup check returns to it on Back.**
- **Annotator words no longer land on the pad after a New session.** If the session opens while the picture uploads, they are appended to that session.
- **Two-finger pan in the annotator no longer draws a box** when one finger is off the picture.
- **"All done" on the Needs-you heading clears exactly the rows shown**, instead of leaving dozens of single taps.
- **Watch rows read cleanly.** Crash rows no longer repeat the title, finding actions sit in one row, and "Clear mark" is now "reopen".
- **Worktree cards say "Worktree"**, with "no branch" for a detached one.

## 0.1.33

No user-facing changes in this release.

## 0.1.32

### New

- **Backlog rows carry an estimate and a value.** Each row can show a cost and time guess (for example "~$3 · 20 min") and a high, medium or low value before its title. Agents are told to fill both.
- **Backlog sorts and filters by value or cost.** Sort by value or cheapest, and filter by value and cost bucket. Chips show the counts for each.
- **A new session waiting for the desktop shows its prompts on the page.** The prompt written for it and anything chained behind it appear as the same rows as Activity, with rewrite and discard.
- **The tab strip is hidden by default on a phone.** The open-tabs button moves to the desktop strip while the tab strip is off, and returns to the strip when you switch it back on.
- **The launcher head row is tidier.** Fan out, Waiting work and Close sessions are icon keys, and Find repos moves into the Find group in the menu. The Search key folds into the quick filter line, and its transcript search opens already searching the words you typed.
- **A lone leftover worktree keeps its explainer and remove button inside its card.**
- **The static demo at waterplane.dev/demo/ is rebuilt with each release.**

### Security

- **An unlocked kids' phone no longer receives plugin pushes or offered files.** The security notes now say plainly that an unlock is not a sandbox: an unlocked device can start a session, which keeps running after the phone relocks.

### Fixed

- **The Android app's background link gives up a dial that never answers** after 30 seconds and tries again, instead of staying "connecting" for hours. This needs a new APK.
- **The Close sessions per-row Close/Keep toggle no longer spills past the screen edge.**
- **The confirm dialog now appears above the open-tabs list.**
- **A setup check no patch can close offers "ask the agent" again,** with the row's own wording, instead of repeating its sentence twice.
- **Updating a Windows checkout from a session ends with the new version running.** The update button installs and builds through Windows, and the command it shows is the one that works.
- **The desktop host stalls less.** Seven checks that blocked every session while they ran (opt-ins, secrets listing, skill writes, the Tailscale check, dictation lookup, backend list, session sweep) no longer do.

## 0.1.31

### New

- **Waiting work is one screen.** Activity, Queued, Backlog and Scheduled are tabs of a single Waiting work screen. Every old door opens it on its own tab, and switching tabs is not a Back step.
- **Setup & health is one screen.** The Setup check, repo readings and Skills & plugins sit together under This repo and This desktop tabs, with sections for Checks, Health score, Watch, Opt-ins, Skills and Sessions. Connection is also one screen, with Health and Speed test tabs.
- **Settings opens on six folded sections.** Its search also finds screens and says where else they live, and a setting result jumps to its row.
- **Send has a "More ways to send" menu.** It lists Send now, Send when free, Send at a time, Add to backlog, Start a new session when free and Keep on the pad. Each acts on that one prompt.
- **Close sessions is one ticked list.** Finished sessions are ticked, filters fold under Narrow down, and the receipt says "Closed N sessions. They are in Archive." with an Open Archive button.
- **A new session waiting for the desktop reads as one calm state.** One line says what is waiting and why (not answering, no connection, starting the CLI). The extra controls are gone while it waits.
- **The Android app shows a storm instead of the link-down banner.** The logo's plane holds over rough water and lands once the link has stayed up. Hide lasts one outage, and the plain banner comes back after it. This needs a new APK.
- **Finished assessments, builds and backlog items notify with a tap target.** The tap opens the result, the build sheet or the backlog cut.
- **Repo cards use a neutral card with a coloured edge** in both dark and light mode, instead of a tinted wash.
- **A stuck relayed row has a way out.** "Remove from the list" asks first, says the prompt may have run, and cancels and sends nothing.
- **Copilot Chat gets its own tab in VS Code.** It shows the plan, this month's count and GitHub's quota windows, with read and stop buttons.

### Security

- **Repeated wrong passwords on the LAN wait, then lock, per untrusted source.**
- **An unlocked kids' phone can no longer change the code root.**

### Fixed

- **Pictures load over a pinned LAN route** when Tailscale is off on the phone, instead of saying the host was unreachable.
- **The reader no longer stacks its own requests** on a stalled link. It shows what the terminal shows rather than a copy turns behind.
- **A long prompt logged in pasted-content tags no longer shows twice.** The stale "CLI has not started it yet" row is gone.
- **`/clear` keeps following the session.** The next prompt no longer lands in another session or runs twice.
- **After a host restart, re-attached Claude sessions start idle.** The phone no longer counts 84 of 91 sessions as working and raises the red agent-count toast.
- **A question box printed last is no longer missed under load.**
- **A dictation longer than 30 seconds no longer loops one sentence or drops words.**
- **A file past the newest 300 in the outbox is no longer called missing.**
- **The CLI's "Fast mode unavailable" refusal reads as off**, and the sheet says why.
- **Keyboard up: the bars under the terminal are whole or not drawn,** and the compose key row stays above the keyboard. Session header and compose keys are icon-only again.
- **Only words or Return call off a pending network retry.** Esc, Ctrl-U, shift-tab and arrows no longer do.
- **Receipts appear only when the result is out of sight.** Closing sessions, or a build settling under its own open sheet, no longer pops one.
- **The Assess sheet is clearer.** With nothing to retire, the verdict opens, and titles alone make Apply available.
- **Dollar amounts read the same everywhere:** `$0.50` and `$123.40`.
- **Installer and doctor hints are clearer.** A failed Node download names the mirror it tried, and a `node_modules` installed from WSL is named as the cause on Windows.
- **The desktop host no longer stalls every session** while it reads shell detail or stamps a build.

### Removed

- **Verified capture is gone** from the repo menu. The desktop screenshot button stays.

## 0.1.30

### New

- **A Setup check ranks what to fix.** One sheet lists findings for a repo, with a checked-off list, a waived list and a list of what could not be checked. Each finding opens the evidence it rests on, and the cost of a finding is shown as a week's saving where one can be measured.
- **The Setup check covers all repos.** An all-repos view groups findings by kind, shows counts that open their repos, and folds away repos with nothing open. A main-menu line and the repo menu open it.
- **Efficiency rules can be written into a repo.** The Setup check shows the text first, then adds it to the repo's instruction file only after you confirm. It never commits, and it refuses links and files it cannot safely rewrite.
- **Findings can be waived and taken back.** A waived finding says why, and taking it back clears the waiver or tells you why it could not.
- **The Setup check is in VS Code and the CLI.** A Findings tab lists the checked-off and not-checked rows, and `setup-check` prints the same from the command line without a running host. The VS Code prompts tab is gone; hand off from the session view instead.
- **Skills and plugins choose their scope on each card.** A changed card shows its own "This repo / All repos" pair and what the repo ends up with. Save writes each file the cards name.
- **The phone's background link keeps its own log.** It records connects, drops, retries and alerts, and sends them to the host after each reconnect, so a late alert can be traced. This needs a new APK.

### Fixed

- **Back returns step by step.** Opening a sheet that is already lower in the stack puts it on top again, so Back goes through the screens you came from (usage, Setup check, token stats). Each drill-down level inside the Setup check is one Back step.
- **A check that reads only files no longer shows a "read / not read" backends line.** On a CLAUDE.md or settings check it meant nothing and buried the card.
- **Waive and take-back reach the right place.** Exposure rows with `@`, `/`, `+` or `#` in their key are recognised, and the badge moves at once.
- **Counts agree everywhere.** A group's repo count is the same on every screen, and the usage sheet's spend count matches the cut its button opens.
- **Thin data is "not checked", never "passed".** A trend or concentration too thin to judge, and a machine with no reading, say so.
- **Context-weight no longer fires on a repeat alone.** The overlap finding says it instead. An overlap no request carried gets no saving, and an auto-compact window set by the environment is reported once for the machine.
- **VS Code Findings are quieter and faster.** Stale runs are dropped, cached logs are read first, and the tab no longer repeats counts or a caveat.
- **A long scope label wraps inside its segment** instead of crossing the switch.
- **Release download counts no longer include each file's one self-check download.**

## 0.1.29

### New

- **Fast mode is priced at its own rate.** The CLI records which requests ran in fast mode, so they are charged at the fast price, never the standard one. A fast request on a model with no fast price stays unpriced. The session cost line shows the fast-mode share, and the all-sessions model list gives it its own row.
- **The model sheet has a Fast mode switch.** It shows the current state. Turning it on first shows the fast and standard price for the session's model, and warns that auto mode is off while fast mode is on.
- **A repo's own readings can be re-read after a failure.** Once every older day has an entry, a "re-read N failed days" button runs the failed days again. A number already read is never lost to a new failure, and the answer says when the same readings failed again.
- **A repo can declare a scratch setup for its readings.** A bare checkout can then run its commands. It is approved together with the readings, never at the latest commit.
- **The Scorecard shows the score over time.** A fixed 0–10 line covers every run, with past public runs read back by commit. Dragging along it names the run's date, score, commit and which checks moved.

### Fixed

- **Plain Send after "a new session" goes into the session on screen.** Before, a remembered "new session" aim turned every later Send in that repo into another new item that waited for the repo to be free. Now "a new session" applies once, and "when it's free" stays remembered.
- **Agent readings cards start at their title.** The gutter inside a card and the checklist indent are gone. Setup cost reads as a figure with its "per" beside it, and the split shows as a bar with a legend.
- **A day whose readings were not run no longer stays in the re-read list.** Days not approved or read only at the latest commit leave it. Only a budget cut keeps a day there.
- **Buttons no longer sit after the last row of a long list.** "Add" and send buttons, the phone copy's forget, the export wipe and the pull pattern input now sit above their rows.

## 0.1.28

### New

- **Messages you queue while away are sent from the background.** The Android app and the browser app send your queued prompts to the desktop once the link is back, even if the app is not in front. A note says "Sent N to <desktop>" and how many still wait for you to review. The Android notification offers "Send N" for the ones held for your OK, and on Android 12 and newer it asks for the phone's unlock first.
- **A push tells you when the desktop's link returns.** After an outage of two minutes or more, one notification says it is back. It can be turned off per kind.
- **Sending while a dictation is not back yet asks you.** You can send the transcript unread the moment it returns, or read it first. The phone's own recogniser adds a quality warning.
- **The agent readings open on a setup-cost headline.** It shows what a typical session pays to start, in dollars and tokens, split by whose the context is. There are three views: now, week by week, and test and compare.
- **You can compare two setups.** Export this desktop's setup as a block, check the exact text before it leaves, then import another desktop's block. The two sit side by side. You can also compare readings by model.
- **A search test runs seeded lookup questions against your setup.** It compares two models, or a setup against a saved baseline, at equal correctness. You see the estimate in dollars and tokens and confirm with two taps before it starts.
- **A repo's own readings can be read back over older commits.** A tile gets a curve without waiting for new days. A repo can declare up to 12 readings and set a target, and a reading with a target counts in the health score.
- **Every repo reading says which way is better.** Lower, higher or neither, with the reason.
- **Skills use is counted.** Skill loads per session show as a weekly line and a fourth reading on the token stats card.
- **Search can include archived conversations.** An opt-in switch searches your prompts in them, and a hit opens in the archive reader.
- **Skills & plugins and the setup checklist keep running when you leave the screen.** Coming back shows the last answer with its age. A run that ends while you are elsewhere gives a toast that opens it.
- **More screens work offline.** They show the last copy with its age, and a change while the link is down is refused with a sentence.
- **Lost stores are visible.** Settings > storage lists each corrupt or unsaved store with a button to hide the record. The budget, feature usage and sent log say so at their top, and the queue bar says when the phone could not save the queue.
- **The open tabs list has a "N waiting" filter.** One tap shows only the tabs waiting for your answer.
- **The desktop sheet always lists the top CPU programs and sessions.** One that drops out of the top 3 stays for 30 seconds and says when it left.
- **One side margin on every screen.** Lines and chips no longer sit on the screen edge.

### Fixed

- **Words sent on a "+ new" screen now run in the session it opens.** Before, after an outage they could become a separate item that waited two hours.
- **Skills use counts show a live progress bar.** Before, a count in progress was refused.
- **A files search no longer leaves its hits in the folder listing.** Back, a crumb or a folder row shows the folder's own list.
- **The phone no longer offers an out-of-date command-line proposal** while background agents keep the output busy.
- **The questions card keeps its offline hint on its own line.** The button no longer slides over the queued line.
- **Repo readings no longer fail on four own readings** whose descriptions were too long.
- **A passive device no longer gets the desktop's LAN identity secret** at pairing.
- **A budget cap saved after a lost budget file shows its value** instead of "not known".
- **Catch-up refreshes after hiding the app stop at about five minutes.** Stored 5 and 15 minute steps now count as 1 minute.

## 0.1.27

### New

- **Skills & plugins suggestions now set "All repos" and "this repo" together.** The recommend call counts skill uses across every repo on this desktop. It gives a value for each level, never raises "All repos", keeps skills a repo references, and drops changes that do nothing. Apply writes the all-repos file and then this repo's file, with one receipt.
- **The skills & plugins screen explains itself.** A one-line meaning sits beside "just me, this desktop" and "everyone with the repo", and switching between them keeps your draft. The reason comes first, and each state word is explained once. The choice of repo file moved to the save bar.
- **A repo row follows "All repos" until you pick a different value there.** "All repos" shows its own value and says where this repo overrides it. Skills opens the repo readings, and the "In this repo" heading there opens skills & plugins.
- **npm and git-checkout installs get an update button.** An npm install gets the version the phone confirmed and restarts. A checkout is due when its upstream has new commits. The button refuses in words on uncommitted changes, your own commits, a detached HEAD or no upstream. Otherwise it fast-forwards, installs, builds and restarts. Both say what they skip (no signature check, no roll back) and keep the hand command beside the button.
- **Settings has an Updates door beside Plugins.** It opens the same sheet as the updates door in Tools.
- **Background MCP calls are named apart from agents.** The header pill, the reader's status strip, the turn foot and the turn-finished push say "1 agent + 2 MCP tasks", and an MCP row wears a plug icon. A call the CLI moved to the background keeps the session running until it finishes.

### Fixed

- **A restarted session replaces its old row instead of sitting beside it as exited.** Before, a relaunch or a limit resume left the same conversation in the tabs twice.
- **Token stats no longer show a saved copy priced at old rates.** Once the phone holds the desktop's price list, the screen waits a few seconds for the fresh read. Before, a week could read $130 instead of $248.

## 0.1.26

### New

- **Dollar figures now come from Anthropic's published price list.** The host reads the price page once a day and at boot, and keeps the last good read. Token stats and the VS Code status bar say which list priced a figure and when it was read. Past spend re-prices when the rates change. A desktop setup row shows the state, and `WATERPLANE_PRICE_FETCH=0` turns it off.
- **A "skills & plugins" screen switches skills and plugins on and off per repo.** You edit a draft, pick the level, and save to one named settings file. Each row shows its weight and how often it was used. Skills an author has locked count nothing and say so. Doors lead to it from the context-weight row and the request breakdown.
- **Recommend suggests which skills to switch off.** It is one tapped call that returns a pre-ticked list with the savings. Nothing applies until you tap Apply.
- **Token stats have an "Agent readings over time" card.** It shows start context, looks before the first edit, requests per committing session and subagent start, by day or week. Markers show where instructions, model, CLI version, memory or skills changed. Tapping a marker compares 14 days before and after, with the band of normal variation.
- **Disk space ships in the release, off until you switch it on.** It now covers Linux and Windows through WSL, including Windows caches and old temp files. The scan runs in two parts, so rows appear as soon as the fast part is measured.
- **Links ships in the release, off until you switch it on.** Its cloud search uses this desktop's gcloud sign-in.
- **Snippets can be ticked and inserted together, one per line.** A plain tap on a row still inserts one at once. The most recently used come first on this phone. A person with no list sees eight starter snippets.
- **Local dictation can be set up from a tap.** The Settings row shows the state, model choice, progress and any failure reason. The installer has an optional `--dictation` step. The fallback pill says the phone recogniser is weaker and may send audio to Google.
- **A busy CPU on the desktop sheet names the culprits.** At 80% or more it lists the top three programs and the coding sessions behind it. Tapping a session opens it.
- **The speed-test sheet has a connection test.** It makes 20 timed round trips and gives the median, jitter, best and worst, lost packets and a one-sentence verdict. Connection health and the desktop's edit form have doors to the connection test, the speed test and the desktop addresses.
- **Reader tables wrap long prose columns instead of scrolling sideways.** Short cells stay on one line. A toggle goes back to one line per row.
- **The model wheel button shows a Sparkles badge when the CLI confirmed ultracode is on.**

### Fixed

- **A retry now wakes the phone when the link drops in a pocket.** Before, a lost socket could stay lost for minutes until the screen came on.
- **A prompt no longer overtakes the picture it names.** A failed upload holds back the prompt that names it. The host also waits up to 5 minutes for fresh inbox files before typing.
- **The first prompt sent on a new screen while offline now rides inside the create.** The desktop types it once the link is back, even if the link comes back only briefly.
- **Words written on a pending screen that nothing can reach any more go to the pad.** Before, they were lost after the X or a retry.
- **The close check no longer reads an unknown unmerged count as nothing to lose.** It now says so. It also measures against the right base branch in repos that don't use main or master.
- **The update button no longer refuses because an agent ran an install in some repo.** Only an install that names the CLI's package counts.
- **The network retry card keeps its text readable.** The line and error sit above the buttons, and Retry now also works while waiting.
- **The request chip stays hidden while the link is connecting.** The header already says so.
- **Screens that also run in a desktop browser say "this device", not "this phone".**

## 0.1.25

### New

- **A "proposals" strip on the launcher shows work that scripts have suggested.** It reads like "3 proposals wait for you" and sits above the lists. Tapping it opens exactly those backlog rows, and the filter bar says "n of N" with a clear button. Each row says who proposed it and offers schedule beside fire. The strip goes as each row is fired, scheduled or deleted.
- **A script with no session can propose work to an agent's backlog.** The row stays manual and you get one notification for it, which opens that row. Notification settings list the new `proposal` kind.
- **Every session pane now carries `WATERPLANE_SESSION_ID`.** An agent or its script can name its own session, which fixes the conflict error when several sessions run in one repo.
- **The repo readings sheet has an "agents" region.** It shows exploration cost, rework spend, compactions per committed session and escaped defects, per repo and per week. It reads your Claude session logs and says why when a reading can't be taken.
- **The health index has eleven new entries.** They cover duplicate code, dead exports, import cycles, co-change, fix-after-change and tests changed with code. A reading that can't be taken counts as unknown, never as 100.
- **Flutter repos now get import-graph, test-reach, clone and dead-export readings.** Before, they scored as nothing for these.
- **Two more readings of your own are available.** One counts shipped requirements that a test names. The other is the end-to-end flaky rate, which is absent with a reason when there are fewer than 10 logged runs.
- **Edit desktop has a test under each address.** The tailnet test says how long it took and which folder answered. The Wi-Fi test says whether this desktop proved itself, and offers the address the desktop reports now.
- **The re-cut option is offered for any engine that supports it.** Before, only the bundled engine had it.
- **The VS Code extension keeps the last scan for the next open.** It shows "loading" instead of "absent" and reports progress natively. A stopped first health read now says so.

### Fixed

- **The re-cut button now sits under the refusal it answers, not above it.**
- **The VS Code extension no longer runs any program except git for its health readings.** Native readings there now show as absent with the reason, instead of stopping the extension.

## 0.1.24

Folds 0.1.23, which was tagged but never released.

### New

- **The installer ends with this desktop's URL and port and opens it in the browser.** It opens only when the host started, the doctor check passed and a screen is available, never over SSH. Pass `--no-open` to skip it.
- **A new session on an agent whose CLI is missing opens the Start sheet.** It lists "Use <agent>" for every agent that can start on this desktop. The failed-start card offers the same choice and sends your words along to the agent you pick. The backend list marks a missing CLI as unavailable, so the phone knows before you launch.
- **Plugin cards use coloured tags.** Stable is green, Beta orange, Experimental and failed red, Private purple, and Installed neutral.
- **Each place on a plugin card is a tap path plus what is there.** For example "Home screen › a repo's ⋯ menu". Only a place that really opens has an Open button.
- **An "About" fold on each plugin shows its README.** The READMEs now open with what the plugin does and where to find it, in plain words.
- **The Apps door is no longer listed as a second place when a launcher line opens the same sheet.** Its path names the Downloads, Build and Pull sheets, and the repo readings path uses the button's own name.

### Fixed

- **"GitHub Copilot is not installed" no longer reads like the editor extension.** The message now says "The GitHub Copilot CLI is not installed" and names the `copilot` command that is missing from the PATH.
- **The mark & send row no longer breaks labels mid-word.** The six actions form a grid of whole words, at most three across, and the primary button fills the gap in the last row.
- **Plugin status lines are no longer shortened.** They print as the plugin wrote them, so a path like `/opt/.../copilot` is no longer cut to "copilot".

## 0.1.22

Folds 0.1.21, which was tagged but never released.

### New

- **Gallery filter chips and the combine bar keep their height.** Only the grid shrinks, so the chip row is no longer cut off and the combine strip no longer scrolls when there are many files.
- **Back from a plugin's Settings returns to Plugins.** Settings underneath stays unfiltered.
- **The plugin manager shows every plugin as a card.** Each card has a switch, a Beta label, and a short summary of what it does and where it appears.
- **The screenshot item is gone from the menu and from Settings.** The camera button in the live desktop view is the one way to take a screenshot.

### Fixed

- **An unlisted slash command is no longer pressed again into its own view.** Return is not sent up to five times into the view the first press opened. The composer letting go now counts as delivered, and 20 more view and setting commands are recognised.
- **/workflows, /tasks, /loops and /artifacts are no longer reported as "Return was swallowed".** They are views inside the CLI.

## 0.1.20

### New

- **The Files browser reopens in the folder you left, per repo.** Each repo remembers its own place.
- **Every Questions card names the session's conversation beside its title.** Two sessions of one repo can now be told apart.
- **Each row in the tabs list shows its star, flag, prompt count and cost.** They match the launcher row.
- **The shift+tab chip sits at the very end of the key row, past CLI.**
- **The name fields on the New sheet open a lowercase keyboard.** Project, folder and branch names are not sentences.

### Fixed

- **A cached list says the link is down only when it is.** The age line used to say so under a strip reading 185 ms. It now says checking, link down, no answer, or the host's refusal. A sheet opened during a reconnect reads the host when the link comes back instead of staying on its cache.
- **A session no longer reports "asked you" on a turn that asked nothing.** After a pane was narrowed, the leftover tail of an old wider frame ended up on the card. A "?" in the CLI's recap can no longer count as the question.
- **A torn closing rule no longer publishes the footer as Claude's proposal.** A proposal now needs a complete box and both reads from the same frame.
- **The Wi-Fi name is shown with Tailscale on.** The name was empty even with the permission granted, because the VPN was read instead of the Wi-Fi network. It is read again when the app resumes.

## 0.1.19

### New

- **A changed Markdown file can be shown rendered and edited from its diff.** The diff gets a rendered mode and a pencil. Back from the file lands on that diff, re-read, in the mode you left it.
- **A repo can be shown under a name you choose.** Set it from the repo's menu with "shown as…". It appears on every device in the launcher, tabs, Start sheets, pickers, search and push titles. Folders, ids and paths keep their own names.
- **Every reading on the connection strip has a chart behind its tap.** The health sheet charts ping, route, connection, unsaved items, and sends and data by source over 1h, 24h, 7d and 30d. Drops, route moves and what is waiting are listed, and time the app was off screen shows as not measured.
- **The connection charts share one sticky range control.** It says once how to read a value and what not measured looks like. A chart waits for three measured minutes before it draws.
- **A crash finding can be sent to a session to be fixed.** Every finding names its source.
- **The context sheet's head scrolls away with its charts on a phone.** The conversation name and the two doors no longer hold a quarter of the screen. They sit on one gutter with the charts.
- **The launcher's top gets a drag grip once it needs a second line, and the agent list gets the header's grip.** A shortened agent list scrolls.

### Fixed

- **A session that was retried no longer looks like the retry failed.** "Retried (2/8), waiting for the reply" clears as soon as the first reply arrives, not at the end of the turn.
- **Subagents of a dynamic workflow are now counted everywhere.** One session showed 2 agents and $22 when 83 agents and about $207 had been spent. Each agent's row says what it was launched to do.
- **The context charts no longer slope between readings.** The window holds and steps at each request, and a compaction drops straight to its measured size instead of reading as an hour of draining.
- **A message was sometimes not delivered when ultracode was on.** The composer's labelled top rule was not recognised, so text that matched the proposal was taken as already typed and sent as an empty box.

## 0.1.18

### New

- **Another desktop that is waiting on you is named on the launcher.** A chip beside the desktop key shows what is waiting elsewhere. One tap switches to that desktop and lands on the item. The background connection now watches every saved desktop, and an alert starts with the desktop's name.
- **Pair and use a desktop on Wi-Fi without Tailscale.** Pairing by code is sealed, so the code never crosses the network in the clear. The phone pins the desktop's key and refuses a swapped one in words. Over-the-air updates are signed by the desktop and checked on the phone.
- **Lock the app with your fingerprint or screen lock.** Saved sign-ins can be sealed behind the same prompt. Settings says what locking costs each desktop before you choose, and offers a way out if the seal gets stuck.
- **Run the pre-push checks without pushing.** In the git view, Run checks shows a verdict on each unpushed commit. A commit that passed offers Push up to here, which leaves newer commits local.
- **The git sheet says how old the incoming count is, and fetches when it opens.** A stale zero now reads ↓? instead of claiming you are up to date.
- **The first screen says what the app is.** It tells you the desktop half comes first and gives the pair command. It also says to scan the QR with the phone's camera app.
- **Plain HTTP addresses are warned about.** The phone refuses fingerprints and over-the-air updates there and says why.
- **The queue strip folds away.** Queued, sending and not-delivered rows go behind the corner button. A row that is moving keeps the fold, and a new row or a failure brings it back.

### Fixed

- **The "% of week" no longer reads wildly high on a desktop that does little of the week's work.** It refuses a figure that a paired desktop has outspent, and says so where the share would be. Settings can count every paired desktop instead.
- **A plan with no 5-hour window says so in one row** instead of showing an empty bar and a complaint about a missing reset time.
- **Reconnecting to a desktop without voice dictation no longer crashes the page.**
- **A signing-key conflict on an app install no longer offers a retry that cannot work.** The card explains the conflict, and the button says to uninstall the old copy first and what that costs in data.
- **A network failure while pulling is one info notice naming every repo.** A repo is filed as needing you only after three failures in a row, and a failed fetch says why.
- **The upstream-age note in the git sheet keeps its height when the branch list opens.**

## 0.1.17

### Fixed

- **A long build name no longer wraps one word per line in the build sheet.** The params line and the time line of a run row now sit under its name instead of beside it, so the name keeps the full row width.

## 0.1.16

### New

- **Exposure watch reads code-scanning alerts.** CodeQL's open alerts on a watched repo now reach the watch, one row for each rule (a rule that fired 13 times is one row). High or critical alerts, and any open over 14 days, raise an alert. A repo with code scanning switched off is never nagged.
- **The findings-only cut says what it hides.** Over open medium advisories it now gives the number of rows to consider, instead of saying the rest of the checklist is hidden.

### Fixed

- The context meter no longer stalls on a long screen row that repeats the word *context*. About 8 KB of it took roughly 10 seconds to read, and it is now linear.
- The spinner phrase and the tray stats row are read in linear time, so a pathological line can no longer slow the session screen.
- A front-matter line ending in CRLF is still not read as a key line, and it no longer costs polynomial time.

### Security

- The VS Code extension's `follow-redirects` is updated to 1.16.2 (GHSA-mrwp-f3q8-3g9p).

## 0.1.15

### New

- **Sessions blocked on something outside them are one list.** The launcher's *N at limit* chip is now *N blocked*: signed out, waiting on a network retry, out of credit or at the usage limit. The chip opens exactly the sessions it counted, and the sheet groups them sign-in, network, spend, usage limit, with each one's own controls. Backlog auto-fire, schedules and queued work no longer type into a signed-out session or one mid network retry.
- **One sign-in brings the stopped sessions back, when you say so.** A signed-out account stops every session; the desktop now notices the sign-out, pushes *Signed out — N sessions stopped*, watches for the sign-in, and then asks *continue the N sessions that stopped?*. Nothing is typed until you tap. A session that a first-timer opens signed out says to send `/login`, with a one-tap button.
- **A network outage retries as one wave.** When several sessions give up on the network together, the first retry goes alone and the rest follow once it gets through; the held ones show whose retry they wait behind.
- **No recovery types over your words.** A usage-limit, network or sign-in continue never types into a desktop composer holding half-typed words; the row says it is held and why.
- **Pick a window into the compose bar** (desktop browsers): any window or screen, attached like a pasted screenshot, through the browser's own picker.
- **Android apps is an extension.** The Apps screen moved into the optional built-in `android-apps`, which switches itself on when this desktop has an Android repo; a phone talking to a desktop without one hears nothing about installing apps. One card per app: build, download, install.
- **Rescan names folders it skipped** for having no git, with *git init* one tap away.
- **Always-on file lists** in Repo readings and VS Code are drawn like the session's *what every turn carries*.
- **Copilot and local models:** a setup row for skills Copilot cannot load, a *ready for Copilot & local models* preset, and a guide. `claude-local` sessions start without your settings file by default.
- **Strips fold from one control**, and one corner button brings every folded strip back. *Copy reference* puts the session's address on the clipboard. A second Ctrl+E closes the tab list, and the chord works with the tab strip off.

### Fixed

- The CLI's dim proposal in the composer is no longer published as the agent's question.
- A signed-out turn ends the turn instead of looking busy until the next hook.
- A session stuck in a tool loop is flagged for follow-up, never stopped.
- A trust box painted over typed words is answered and the words go again; a trust box is a wall unless the backend auto-accepts trust.
- A plan with no 5-hour window collapses that figure and the session choices, and says why.
- A weekly wall's bare clock time is kept as a lower bound; `/btw` counts as a turn that starts nothing.
- A ledger in another extension's shape is a sentence in token stats, not a blank panel.
- Nested bullets under a numbered item stay inside it in the reader; a templated Gradle `versionName` is not read as a version, and a build repeating an older version says so.
- Twenty-eight regular expressions rewritten to run in linear time (CodeQL polynomial-ReDoS alerts), behaviour pinned by differential tests.

## 0.1.14

0.1.13 and 0.1.12 were tagged but never released; their changes ship here.

### New

- **Token stats step back through earlier weeks.** The weekly limit chart has older and newer arrows at its two edges, over the desktop's 30 days of kept usage. A past week shows no rate or projection, and the running window's figure hides while you look back.
- **Repo health reads the import graph.** Two new series: the files caught in import cycles (the largest cycles listed with their members) and imports per file at the 95th percentile, with the file that imports most. TypeScript `paths`, `baseUrl` and workspace packages are resolved, so a missed edge does not hide a cycle; an import inside a comment or a string is not an edge, and a file whose imports cannot be read makes the reading absent rather than smaller.

### Fixed

- A push that lost a race to another push of the same commit says it landed, instead of showing a failure for work that is on the remote, and leaves git's tracking branch and upstream as a successful push would. A remote that moved to anyone else's commit, or one that does not answer the check in time, is still a refusal.
- The context badge no longer reads a meter figure that the conversation itself shows, such as a quoted line, a diff row or a tool result.
- The always-on overhead is read from the session's first request even when that request names no model; it is absent rather than a bigger, later figure.

## 0.1.13

0.1.12 was tagged but never released; its changes ship here.

### New

- **A PR-mode push is safer and says what it did.** In a repo that takes changes only through a pull request, the push goes to its own `wp/` branch and never to the default branch, which is read from GitHub. Main moves back only if nothing was committed after the push; a commit that landed late is named by its sha. A retry after a failed PR open reuses the branch already pushed, and an unknown default branch is refused in words instead of pushing plain.
- **Merge when green keeps your choice, and the desktop tidies after the merge.** The pull request card merges by the method you picked, or lets the desktop choose if you picked none. A merge you asked for survives a desktop restart, and once GitHub says it is merged the desktop tidies the checkout once. You get one notice with the receipt, and something is filed for you only when part of the tidy needs a person.
- **A failed push names its branch and opens on itself.** The git view and What's new say which branch failed. A tapped push notification opens that failure, and a push clears only its own branch's failure, once git shows the commit on the remote. A repeated network error is one log line an hour, and a notification too large for the push service is cut to fit and resent smaller.
- **The git view opens on the right repo, and Back keeps it.** The toolbar's diff and untracked count open the session's repo. A reload or an update restart lands on the repo you had open, and the branch list shows the current branch's upstream (a branch whose upstream is gone shows none).
- **A build sheet shows its own run.** Starting a build selects its run, and a refused or dismissed start says so with the desktop's reason instead of reading *Starting* for ever. A run that left the list opens nothing and says why.
- **Budget caps follow the backend you switch to.** A cap the new backend cannot carry is set aside, not deleted, says what it was, and comes back when you switch back. Editing the field discards a set-aside cap.
- **Native-unit amounts read right.** A small positive amount in a backend's own unit prints as *<0.1* and never as 0.
- **Pausing a schedule is its own switch.** A paused rule stays paused when you edit it or give it a new time, and an older desktop's paused rule is read as paused.
- **Backlog and queue sheets keep your place.** The backlog cut you were on is the one Back returns to, every in-session door opens it on the session's repo, and a repo you opened it from stays in the cut. The send queue's sentences read right in singular and plural, and a failed send tells *not submitted* from *not confirmed*.

### Fixed

- **Token stats no longer print a span they cannot stand behind.** When some records carry no date, claude's ledger says how many it could not place. A calendar span, the trend or a budget over that range says why it refuses, one past-window box refuses without blanking the others, and the undated count reads the same on every screen.
- The week boundary, daily averages and hourly charts keep the right days across a daylight-saving change, including the repeated hour in autumn.
- A launcher whose repo list is still loading says it is waiting, instead of *No repos under host root*, and the git view on a host with no repos no longer waits for ever.
- The setup checks run in the background when a session opens, and an older check never replaces a fresher result.
- A screen you leave (gallery viewer, token-stats history, diff sides, scrollback, found desktops, leftover worktrees) now cancels its request on the desktop instead of letting it finish unwanted.
- A backlog row, build, fan-out, health-index or budget state this phone does not recognise is shown as a sentence instead of breaking the sheet.
- Leaving a session returns to a launcher sheet only when it comes back whole, and an exited session clears its agents and shells.
- The Docker entrypoint and the WSL setup check the Claude installer script against a pinned sha256 before running it.

## 0.1.12

### New

- **Two repos with the same folder name are told apart.** When the desktop finds two clones that share a folder name, everywhere you pick or read a repo (the launcher, the repo picker, the send and schedule sheets, Activity, the week-end burn) names each with the shortest part of its path that differs, e.g. *ciqkit · garmin/* and *ciqkit · out-ciqkit/*. The launcher lists them as two groups instead of merging them into one.
- **The week-end burn and a repo's backlog link both ways.** A row the burn wrote says *from the week-end burn* and opens the burn. The repo's backlog says what the burn is doing there, counts its rows (the count opens exactly those) and opens the burn sheet. Each repo in the burn sheet opens its backlog on the burn's rows.
- **The week-end burn says how it works, and you write its prompt.** Numbered steps say when sessions start, what each is told, and when it stops. You can replace the default task, add a line per repo, and see the exact prompt each repo's sessions get before anything runs. The safety rules (one change, tests, commit, never push) are always added.
- **A turn out of network retries is stalled, not failed.** It stays running with *retry now* and the retry switch on its row, the desktop probes every 30 minutes, and work queued behind it says why it waits. The desktop now listens for the CLI's `StopFailure`, since an API error never sends `Stop`.
- **The git view's *explain* runs on the desktop.** Leaving the screen no longer loses the brief: a notification says when it is ready, and reopening shows the running job or the last answer.
- **A button that files a backlog row opens the backlog on that row.**
- **Plugin API 2.4:** `api.sessionOf` says which live session a requesting process belongs to.

## 0.1.11

The first public release since 0.1.6. 0.1.10 was tagged but never released; its changes, and those of 0.1.7 to 0.1.9, ship here.

### New

- **The backlog lists the newest rows first.** A sort switch above the list picks *newest first* (the default) or *run order*, and the phone remembers the choice. The number on each row is still its place in the run order. Dragging and the move arrows appear only in run order, and the *on a clock* filter always shows run order.
- **Repos that take changes only through a pull request.** The desktop reads each repo's own branch rules on GitHub. Where they require a pull request, the git view's push becomes *Push & open PR*: your commits go to a `wp/` branch with a PR, and main moves back. Open PRs show above the history with merge, auto-merge, close and the failing check's log, and a PR's checks notify you. A repo without such rules pushes as before, and the desktop never calls GitHub for it.
- **A turn the CLI gave up on a network error is retried.** When claude ends a turn on a transient API error (no connection, DNS, 5xx, overloaded), the desktop types `continue` again on a widening ladder (20 s up to 10 min) and shows the countdown with *turn off*. Settings › Sessions › *retry on network errors* (on by default).
- **Re-check on the watch runs the exposure watch.** On Repo readings › watch, *re-check* now runs the watch for that repo on the desktop and says what it found, instead of re-reading the last daily run.
- **Other backends beside your spend.** Where the month and week went also lists every other backend over the same span in its own unit, never summed with claude's; a budget can be set in a backend's own unit. An opencode turn shows its subagents' tokens and cost, and an opencode session stopped at a dated limit is reopened at the reset.
- **Trend proposals ask first.** *Assess and propose improvements* lists its proposals and posts only the ones you pick as backlog rows.

### Fixes

- **Security:** CodeQL fixes: complete regex escaping in the VS Code extension's git reader and the release tooling, and a backslash escaped before a pipe in generated tables. No shipped path was exploitable.
- The phone no longer sits on "connecting" when a WebSocket handshake never completes: each dial has a timeout and dials again.
- Back from a session started from a backlog cut returns to that cut, not the bare launcher.
- A backlog row called off (by you, an assessment or its own agent) reads *withdrawn* or *called off*, not *failed*, and offers no action the desktop would refuse.
- The git view: a running pull or push hides the stored failure, and *done* says what it clears.
- A long build failure scrolls inside the build sheet instead of pushing *done* off screen; a failed build reads *failed* beside the hammer.
- The Scorecard sheet's refresh says whether Scorecard has a newer scan, and the date is the scan's.
- VS Code extension (0.8.0): the tree highlights the session only while the panel shows one.

## 0.1.10

Tagged but never released; it ships in 0.1.11.

### New

- **A `! cmd` line in the reader opens the session's shell.** A code span or shell fence starting with `!` gets a shell button: it opens the session's companion shell and puts the command there, on its own line, without running it. With no shell on the desktop it copies the command instead.
- **Mark a crash or finding.** Exposure findings carry a mark — seen, investigating, or fixed in a version — set from the phone or by an agent; a crash fixed in a version that comes back there or later alerts as a regression.
- **Which build is running.** The app-update screen names the shell and the web bundle builds, and each build entry's row says which build it last produced. The VS Code extension (0.8.0) shows the same line.
- **Capture: set up with AI.** The capture sheet can seed a new session that writes and verifies the capture targets.

### Fixes

- **Security:** the installer pins Node 24.22.1, the 2026-10-20 security release.
- A session's agent reaches its own desktop's API (`$WATERPLANE_API`), not whichever host wrote the shared plugin file last.
- The VS Code build entry's *install latest* installs the vsix it just packaged.
- A document tile in the new-files strip shows its name and folder.

## 0.1.9

### Breaking

- **Node 22.12 or newer.** Node 20 reached end of life on 2026-04-30; the host, the doctor and `engines` now refuse anything older than 22.12. The release installer already pins a current Node.

### New

- **What's new.** One place that opens every new thing, with its state.
- **What every turn carries.** The context sheet, Repo readings and token stats show the always-on part of each request — CLAUDE.md, skills, subagents, MCP servers and this desktop's files — measured on a session's first request and drawn as a strip, with doors between the three views. The VS Code extension (0.7.0) draws the same views.
- **Exposure watch.** A daily, model-free reading of a repo's dependencies, runtimes, settings and store listings. Findings show as Repo readings rows you can accept with a reason, a new finding pushes once, and an unprotected default branch can be fixed with one tap. An optional OpenSSF Scorecard reading sits beside it, scored locally for private repos.
- **Offline terminals.** Every session's terminal screen is cached for offline, not only the one you had open, and the offline card points at the cached transcript.
- **Git Explain.** The desktop explains what a push sends and what a pull brings. It says it is an AI call, and what it cost.
- **A push a branch rule refused says so in words**, with the remote's rules and a link to their page. A failed push clears once its commits are upstream, however they got there.
- **Tabs list from anywhere.** Ctrl+E opens it, with type-to-filter and arrow/Return navigation, even with the tab strip switched off.
- A build rule's card opens its last run. The menu's activity badge counts desktop rows that wait on a person, and Activity lands on what is open.

### Fixes

- **Security:** the iOS shell pins Capacitor 8.5.2 (GHSA-rvm3-566m-v7fv). The Android APK already shipped with the fix in 0.1.8.
- **Security:** the VS Code extension's publish tooling resolves `@azure/msal-node` 7.1.0 (GHSA-xcx6-jx8p-x3h5). It was never part of the shipped extension.
- Filters and bulk actions sit above their lists: backlog, commit form, sweep, Week-end burn.
- Week-end burn (was *This week's burn*): the sheet scrolls, has one start line, hides agent worktrees unless picked and tells twin clone names apart by path.
- New settings are findable: *Push information too*, Automation and the Downloads switches.

## 0.1.8

0.1.7 was tagged but never released; its changes ship here.

### New

- **Notifications split into *needs you* and *information*.** Only what needs you counts on the bell and buzzes the phone; a tap on the bell opens exactly those, and each one has *done*. Information stays readable in the feed and is pushed only when Settings › Notifications › *Push information too* is on. What needs you is the same on every device and survives a desktop restart.
- **Failed pulls, pushes and builds show on the repo.** A git pull or push the desktop ran that failed raises *Push failed · repo* and a red *push failed* / *pull failed* / *build failed* chip on that repo's buttons; the git view and build sheet show the stored failure until it is fixed or marked done.
- **A schedule can run a build.** *Run on a clock…* in a build entry's editor sets when it runs; the entry then shows its clock (*every weekday 07:00 · next in 3h*). The Schedules sheet is now **Automation**, and its foot lists what runs on its own without a clock.
- **Downloads are kept once.** A file saved to the phone's Downloads no longer keeps a second copy inside the app (a per-phone switch, on by default). APKs still install from the Downloads copy. Needs this release's APK.
- **This week's burn.** Settings → Sessions → *This week's burn* lets you pick repos to spend leftover weekly budget on before the reset: a stop line, a start time, and one backlog row per picked repo. Picking is the approval — nothing starts on its own, and *Same as last week* is one tap. A once-a-week nudge says when you are on pace to leave budget unused.
- **Every notification tap lands somewhere.** An alert with no session or file behind it used to open the bare launcher; now it opens the screen it is about (a health move opens that repo's health chart, a burn alert opens token stats), or its own row in the feed. Needs this release's APK.

### Fixes

- **Sends no longer stick at "the desktop hasn't answered yet".** After the phone's keyboard had opened and closed a few times, the desktop could misread an empty input box as holding text (`──⏵⏵ auto mode on …`) and refuse every send to that session, retrying forever. It now reads the screen at the pane's real size. Affected every release since 0.1.0.
- A prompt claude is holding in its own queue is no longer reported as lost.
- The composer's backlog button counts waiting and failed rows as two numbers, and a tap opens exactly those rows.
- The fan-out prompt has a clear button (two taps, with *put it back* until you type).
- The LAN address chips skip VM bridges and tunnels.
- Combined screenshots keep each panel at the chosen upload width, instead of the whole collage, so four phone screens side by side stay readable.

## 0.1.6

### New

- **Sync every repo at once.** A sync button in the launcher header pulls, pushes or syncs every repo that has an origin and an upstream, the git view's three buttons over the whole list. Pulls run three at a time and pushes one at a time, each with its pre-push checks on the desktop. The run continues if you close the sheet, and Stop drops what is still waiting.

### Fixes

- **waterplane is on npm.** 0.1.5's npm publish was refused because the package did not name its repository, which npm needs to check the provenance. `npm i -g waterplane` now installs this release, with a provenance attestation.

## 0.1.5

### New

- **A plugin manager on the phone.** Settings › Tools › plugins lists the plugins published in the waterplane-dev GitHub organisation, each with a maturity label. Install one, update one, or add a plugin by its repository URL. Only plugins with no dependencies of their own can be installed this way, and nothing installs or updates by itself: every change waits for your tap and ends in a receipt.
- **Update waterplane from the phone.** For installs made with `install.sh`, Settings › Tools › updates has an update button and a roll-back to the previous version, and says when the restart is done. The desktop checks once a day for a new version; that check can be switched off. Installs from npm or a git checkout show the exact command to run instead of a button.
- **The GitHub Copilot CLI plugin is available as a preview.** Install it from the plugin manager to drive Copilot sessions from the same phone: its launch modes, slash commands, plan box, context window and usage show up where they do for `claude`, and the conversation archive lists its conversations too. What a backend cannot do is said in words next to the control instead of the control being greyed out.
- **"When idle" on the CLI restart banner.** Arm a restart of the CLI and it fires once the session has nothing running.
- **The words in a marked area, read on the phone.** A new optional extension, text in marks (off until you switch it on), reads the text inside a highlight, box or circle you draw in the annotator (English and German) and writes it into that mark's note, unless you have already typed one. Switching it on downloads its engine (about 8 MB) from your desktop once; the reading runs on the phone.
- **Send offers to restart onto the newer `claude` first.** When a session still runs an older `claude` than the one installed, a plain Send asks: "Restart, then send" reopens the same conversation on the new version with your words as its first prompt; "Send on <old>" sends as before and is not asked again for that version.
- **The context sheet has a Skills chart.** It shows which skills entered a window, when, and what brought them in.
- **Closed sessions look like open ones.** "Recently closed" in the launcher and the conversation archive draw each row as the session's own card, including the context spark it ended with.
- **Small things.** A day axis on a chart names days (one dated tick per day, not 12:00 / 00:00). The files viewer shows the token and character count of instruction files. The annotator toolbar picks the top or the left edge, whichever leaves the picture larger, and wraps instead of scrolling. The floating terminal toolbar has uniform 36 px buttons. The Android app follows the phone's light or dark setting. Back from the annotator on a desktop, the caret is at the end of the compose box. A skill's description is read the way a YAML loader reads it, so the context weight no longer counts a skill with a byte-order mark or a quoted key as all body.
- **VS Code extension 0.6.0 and 0.6.1.** All sessions shows the same token stats as the phone, with live limits from a local desktop, and token stats work on a machine with Copilot and no Claude Code. In 0.6.1 the Copilot row opens Copilot Chat's token use without asking to sign in to GitHub.

### Fixes

- **Repo readings work on an installed release.** 0.1.4's release left out a file the health engine imports, so every reading on an `install.sh` or npm install failed with `ERR_MODULE_NOT_FOUND`. The release build now refuses to ship an engine with a missing import.
- **Re-running `install.sh` says what it did.** It names the run up front and at the end: a first install, an update from the version you had ("updated 0.1.4 -> 0.1.5"), or the same version again because there is nothing newer.
- **Starting a session on a desktop without Claude Code now says so.** You get "Claude Code isn't installed" and how to install it, instead of a bare "[exited]".
- **A session started while its CLI is being updated says so.** A package-manager upgrade removes the command for a few minutes; a session opened then (Claude Code, opencode or any other backend) is refused with "being updated, start it again once it is done" instead of `[exited]`, and the update button will not start a second install over one already running.
- **Security hardening (third pass).** Repo files that are links pointing out of the repo are refused rather than followed (inbox, outbox, `.env`, screenshots). A repo's own committed health engine, and the build listings a repo supplies, run only after a one-time approval you give. Thumbnails run under a deny policy. Origin and Host checks, the login rate limit and device-token minting are tighter, the release APK is no longer remote-debuggable or backed up, and several commands no longer pass values through a shell.
- **Answers and queue rows say what happened.** An answer is shown as queued only when the link is down, a failed queue row says it needs trying again, and a question cut at the host's length cap is marked as cut.
- **Unavailable controls say why in text** instead of being greyed out.
- **Idle and agent state is steadier.** A redraw over an idle prompt no longer clears "idle", an agent that woke after its notification ends when the CLI marks it finished, and a dynamic workflow's agents are read so the reader stops saying idle over one.
- **Dictation comes back after a dropped link.** The desktop's speech recogniser is asked again when the link returns.
- **A `tmux kill-server` typed inside a session can no longer kill the host's own tmux server.**
- **Repo readings:** the worktree toggle is gone (a worktree's readings are its repo's history again), and a pending health approval holds both verbs in one box.
- **A gated desktop's refusal to a tokenless probe counts as an answer** on the LAN route, so the host is no longer shown as unreachable.
- **A header pin for a plugin is one icon that opens its menu**, not the whole panel. The setup button for the build list reads "write build list", with what it writes said in text under the finding.

## 0.1.4

0.1.3 was tagged but never published; its notes below ship with this release.

### New

- **Every device can show your tabs in the same order.** On by default: the tab order and which sessions you opened most recently are shared between your devices, so a tab sits in the same place on the phone and on the desktop. The switch is per device, in Settings › Appearance › "same tab order on every device"; a device that turns it off keeps its own order.
- **A data saver or battery saver offers, once, to stop sharing the tab order.** When this app's data saver, the phone's data saver or Android's battery saver comes on, you are asked once per saver spell whether to stop sharing; nothing changes unless you say yes. Detecting Android's battery saver needs this release's APK.
- **A list button at the left edge of the tab strip shows every open tab as a vertical list.** It carries the number of open tabs. Names wrap in full, the repo and state are in words under each, rows wear their repo's tint, and tapping a row opens it.
- **Bookmark a conversation and find it again.** A session's menu has a bookmark line with a one-line note. The archive has a "Bookmarks (n)" filter, a toggle and note on each row, and a "read" button that opens the conversation read-only without starting `claude`.
- **The key row sends any key combination.** Ctrl, Alt and Shift stay held for the next key (tap once to hold, twice to lock, three times to let go). A new Keys list has `claude`'s own shortcuts, one tap each. The row also offers the shortcuts the CLI names on screen, such as "shift+tab to cycle".
- **The session header can be shortened by dragging.** A grip under the header clips it from the bottom (status line first, title last) and a tap shows it all again. It is remembered per device. The star and follow-up flag moved to the title row.
- **The context sheet names the dearest subagents and warns when one grows large.** It lists the five costliest agents with requests, peak window, tokens and cost. You get one push when a running agent passes a line you set (200k to 500k), and an "interrupt and re-plan" button on the large-agent card. It only warns; it never stops an agent.
- **The launcher lists repos with the most open sessions first.** Alphabetical order is still a choice in Settings; a device that already chose it keeps it.
- **"Assess and propose improvements" on the health index posts its proposals as held backlog rows.** Each proposal is a row you can fire, edit or delete. The session itself changes no file.
- **Repo health quotes git's refusal and handles committed bundles.** A repo git refuses to read is no longer called "not a git repository"; git's own words and suggested fix are shown, and a failed read is said once. Files marked `linguist-generated` or `linguist-vendored` in `.gitattributes` no longer count as your longest file. A repo with no `CLAUDE.md` now scores instead of showing no score. When a repo's own copy of the health engine fails, the readings offer a prompt to switch to the desktop's engine.
- **The desktop view (experimental) goes fully fullscreen.** Fullscreen covers the status strips too. The controls sit behind one draggable round handle, and Android hides its status and navigation bars (older APKs keep theirs). The desktop typing box no longer auto-capitalises or autocorrects. The extension's settings row now carries an "experimental" tag.
- **`claude` update checks work for the native install.** The host asks npm for new versions, on the channel `claude` itself follows, so the update banner no longer depends on the CLI printing its own nag.

### Fixes

- **A restart says why.** The restart toast and strip name the reason and the new build, for example "desktop restarting (npm run restart · new build ad1f6b9) · 12 s · usually ~30 s".
- **Pasting a picture next to the annotator asks instead of replacing your marks.** One paste handler now decides, so a screenshot pasted while another is being marked can no longer wipe that one's marks.
- **Ctrl/Cmd+Return in the annotator sends the picture first, then the prompt.**
- **A stopped download can be removed from the strip itself.** A file the desktop no longer has reads "no longer on the desktop" instead of "tap retry".
- **A finished fan-out target whose session has closed no longer reads "starting…".**
- **Repo headers in the launcher scroll away with their rows.** A tall header (two chip rows) no longer peeks out under the next one.
- **Connection health is clearer.** The unconfirmed-prompts banner can be cleared where it stands, and the median-ping note counts only the replies that came back.
- **The Send sheet's option groups have visible headings** ("What it waits for", "How many at once", and so on).
- **The installer explains a missing `claude`, then carries on.** It also says why `npm i -g` can fail and what to use instead.
- **The context-weight row no longer mentions Copilot in a Claude-only repo.** Copilot is weighed only where the repo has its own Copilot instruction file.

### Docs

- The Impressum page and footer links, a GDPR paragraph and a controller address are on the site's privacy pages. The site header and footer say waterplane is open source and link the repo.
- The comparison docs now say iOS uses the web app rather than "No".

## 0.1.3

### Fixes

- **The installer names everything missing at once.** Before downloading
  anything it lists what this machine lacks (claude, tmux, git, Tailscale), so
  one round of fixes is enough instead of one re-run per missing piece.
- **A Mac account without admin rights is told what to ask for.** The installer
  and `doctor` say which of tmux, the Xcode Command Line Tools and Tailscale an
  administrator has to install, and never offer a `brew install` that would fail
  because Homebrew belongs to another account.
- **`doctor` no longer calls Apple's git stand-in "git present".** Without the
  Xcode Command Line Tools, `/usr/bin/git` only offers to install them; the row
  now fails and names `xcode-select --install`.
- **The npm package is published.** 0.1.2's publish job failed after building
  the package, so 0.1.2 never reached npm despite its note above; 0.1.4 is the
  first version there, published by this repository's CI with provenance.

### Docs

- `docs/install.md`: installing on a Mac without admin rights, and the `EACCES`
  fix for `npm i -g`.

## 0.1.2

### New

- **Edit or cancel a waiting prompt from the next-prompt strip.** A pencil opens
  the prompt composer over the row's full words; cancel puts the words back on
  the pad, so nothing typed is lost.
- **Clear the health board's warnings you have read.** A two-tap "clear N
  warnings" hides what you saw; the next new miss brings its row back.

### Fixes

- **Switching a session's model or effort no longer changes the defaults for
  new sessions.** The model wheel, the model sheet and a relaunch only change
  the session they act on; defaults are set in Settings. A launch with no model
  set now starts on the account's default, not on whatever the CLI's own
  `/model` last saved.
- **One tap on the CLI-restart banner is one relaunch.** A double tap no longer
  opens a second `claude` on the same conversation, a relaunch keeps the
  session's own model, effort and mode, and the phone says when the desktop
  restarts.
- **Pasting a screenshot that is already open for marking no longer uploads it
  twice.**
- **A shell's link card stays folded** instead of flipping open and shut.
- **The installer explains a missing `claude`.** It prints the install command,
  says what `claude` needs (a paid plan, an API key, or a local Ollama model),
  and offers to continue without it; a local-only setup is no longer reported
  as broken.
- **The npm package can be built on Linux.** The release build used a
  macOS-only `tar` option, so 0.1.1 never reached npm; 0.1.2 is the first
  version published there, by this repository's CI with provenance.

## 0.1.1

### Fixes

- **The release tarball carried an extension that is not part of the open-source
  project.** 0.1.0 was built with a private extension switched on; 0.1.1 ships
  only what this repository contains. A release build now refuses an extension
  the public tree leaves out, and the installer no longer names one.
- **No more `tar: Ignoring unknown extended header keyword` lines on Linux.**
  The tarball is built without macOS extended attributes.
- **`waterplane doctor` sees a port taken on the Tailscale address.** It said
  "port 8770 is free" while another host held it there, and the service then
  restarted in a loop.
- **The port-in-use exit no longer tells an installed user to run
  `npm run restart`**, which only exists in a checkout.

## 0.1.0 — first public release

Everything below already existed privately; this is what the first public
version contains, plus the work done to make it fit to publish.

### Features

- **Sessions** — spawn and attach real `claude` CLI sessions per repo, worktree
  or branch over one WebSocket; model / effort / permission mode per session;
  fork a session; adopt sessions started in your own terminal; survive a host
  restart via `--continue`, or live inside tmux with `USMC_TMUX=1`.
- **Reader view** — a plain-DOM alternative to the terminal for the same
  session, parsed from Claude's own conversation log, with an outline, find bar
  and an unread watermark.
- **Backlog** — queued instructions that fire into fresh worktrees (parallel) or
  one session (queue), with turn boundaries taken from Claude's hooks.
- **Usage-limit auto-continue** — detect the limit, resume at the reset time,
  and reopen the conversation with `--continue` when the CLI exited outright.
- **Builds** — saved shell build commands runnable from the phone with no Claude
  session, so a rate limit doesn't stop you shipping an APK.
- **Git** — diffs, stage/unstage, commit, branch create/switch/delete, push.
- **Images and files** both directions, with annotation, zoom and swipe.
- **Prompt detection and one-tap approve**, Web Push notifications, voice
  dictation, slash palette, search, speed test, usage meter, LAN password gate,
  write-only secret entry.
- **Decision oracle** (optional, off by default) — a second model suggests an
  answer to routine prompts; never for permission, destructive or plan prompts.

### Security

- **Same-origin guard on `/api/*` and the WebSocket.** Previously the WS had no
  `Origin` check and the API answered `access-control-allow-origin: *`. Since
  loopback and Tailscale peers are trusted without a password, any web page open
  in a browser on the host — or on any tailnet device — could open a socket,
  spawn a session and execute code, without ever being on the tailnet. Both
  `Origin` and `Host` (DNS rebinding) are now checked, with `Sec-Fetch-Site` as
  the backstop for cross-origin GETs, and no `/api` GET mutates state.
- **Worktree containment.** `newWorktree` accepted a `basePath` off the request
  body with no guard; it is now confined to the scan root, and the containment
  check compares realpath-resolved paths.
- LAN password minimum raised from 4 to 8 characters.
- The file viewer no longer renders dotenv files, so the secret sheet's "never
  shown back" promise holds for the app's own surfaces.

### Safety

- `bypassPermissions` and `dontAsk` require an explicit confirmation, mark the
  control as dangerous, and show a standing indicator while armed.
- `install-service.sh` warns before baking an inherited `USMC_ALLOW_PUBLIC=1`
  into a service that then runs on every login, and ships an uninstaller.

### First run

- **`npm run doctor`** — preflight for the failures that are otherwise silent:
  logged-out `claude`, missing `node-pty`, no Tailscale IP, no secure context,
  busy port. Also runs at boot; `USMC_PREFLIGHT=0` opts out.

### Project

- `npm test` runs every `e2e-*.mjs` via `scripts/run-e2e.mjs`; the previous
  hand-maintained list had drifted to a third of the suite. CI runs the full
  suite on Linux and macOS.
- README rewritten against the code, `.env.example` completed, and SECURITY.md,
  NOTICES.md, CONTRIBUTING.md, issue/PR templates added.
- Public name is **UNSUCK AMC**. `usmc` remains only as an internal identifier
  (`USMC_*` env vars, the `.usmc/` state directory, npm workspace names).

### Since the first private snapshot (2026-10-07)

- **Windows from a Windows checkout.** Build in PowerShell, and `npm run
  restart` / `stop` / `start` / `doctor` / `dev` run the host inside WSL2 from
  the same checkout (`scripts/windows/host.mjs`): `setup` turns on mirrored
  networking and installs the pinned Node and a Linux `claude` in the distro
  without sudo; a hidden PowerShell keeper restarts a crashed host;
  `autostart` starts it at every logon. Under WSL a Windows-style
  `WATERPLANE_ROOT` (`c:/dev`) is its `/mnt/c` mount, and the Windows
  `tailscale.exe` is found through interop (MagicDNS name, `tailscale serve`).
  `npm run restart` run inside WSL (a session on the phone) hands off to
  Windows, and a restart never leaves two keepers starting two daemons.
  See `docs/notes/distribution.md`.

- **The host no longer freezes for minutes on a slow disk.** On WSL reading a
  Windows drive, three paths held the event loop on synchronous file and git
  calls: the setup sweep's git probes and folder walks (Android, APK, build
  scan — and every restart re-checking every repo), the artifact walk behind the gallery search and each turn end's
  new-image scan, and a `git status` per repo on every listing. All three now
  run in the background or are reused while fresh. The boot doctor no longer
  reports a slow `claude`/`git`/`curl` lookup as "not found".

- **The usage gauge reads again in an untrusted folder.** claude 2.1.293's
  unnumbered trust box made the usage probe press "No, exit", so the phone
  showed `? / ? wk`. The probe now walks to "Yes". The phone's answer card no
  longer highlights "No, exit" as the primary button on that box.

- **`WATERPLANE_ROOT` and `WATERPLANE_STATE_DIR` in `.env` are honoured.** They
  were read from the process environment only — a root set in the repo `.env`,
  as `.env.example` said to, was silently ignored. The repo and per-user `.env`
  now count for both.

- **Installable without a checkout.** `npm run release:build` makes one
  platform-independent tarball (production deps, all node-pty prebuilds) plus an
  npm package; `deploy/install.sh.tmpl` renders the `curl | sh` installer, which
  downloads a pinned Node (`deploy/node-version`) and the tarball, verifies both
  checksums, and stops with a sentence when `claude` is missing (this drives
  Claude Code first; opencode is experimental). The new `waterplane` command
  runs `start`, `doctor`, `version`, `service install|uninstall|status` (launchd,
  systemd user unit, WSL guidance) and `update [--check|--rollback]`, an
  explicit, checksum-verified self-update that never runs on its own. `doctor`
  gains WSL checks and now exits 1 when a check fails. Windows is supported
  through WSL only. See `docs/notes/distribution.md`.

- **Two Android builds with two keys.** `dev` (`<appId>.dev`, the owner's
  build: self-update, quiet installs) and `play` (the canonical app id: never
  installs itself, every install asks, and the page says so in words). The
  location prompt now follows an in-app explanation. The owner's app moves to a
  new id once; `packages/app/README.md` has the migration.

- **Open source, not open contribution.** Features arrive as intent requests,
  drafted and checked by the contributor-side `feature-request` skill; code PRs
  are merged only for a failing test or a docs fix (CONTRIBUTING.md).
  `npm run release:public` builds the public repo's snapshot from an allow-list
  and refuses to write while its secret and personal-data scan has hits.

- **USMC is now waterplane.** Every brand-bearing value — env
  prefix, config and state dirs, storage keys, cookie, WS subprotocol, pairing
  scheme, launchd label, app id — now has one source,
  `packages/shared/src/brand.ts`, with the old USMC names kept in its `LEGACY`
  table and read as fallbacks: an existing install keeps working unchanged, and
  a knob set under its old `USMC_*` name is reported once at boot with the name
  to use instead. The docs, the skills and the visible strings follow the new
  name; history in this file keeps the name it was written under.

- **The model picker was a typed field, offering nothing, over a list that had
  gone stale.** Two separate faults, visible as one blank box. The host's
  `claude` descriptor names no models on purpose — the catalogue belongs on the
  side where a person picks from it, so that there are not two tables that must
  agree — but `modelChoices` could not tell that deliberate empty from
  opencode's "nobody asked ollama", so the day a desktop described two backends
  the new-session model control silently became a free-text box: the list was
  still correct, still shipped, and unreachable from the only control that shows
  it. Claude's empty catalogue now falls back to that list; a non-empty one from
  the host still wins wholesale, and every other backend keeps the free-text
  rule. Meanwhile the control offered `aliases || ids` and never both, so the
  version list was unreachable by construction too, and the ids themselves had
  drifted far enough to be missing the model the app was running on while still
  offering a `[1m]` variant the installed binary does not name. The ids are now
  read off that binary's own strings (the re-derivation is a one-liner in the
  file, and the shape is pinned by a test), and `ModelField.tsx` is one
  drop-down with *Aliases* and *Versions* as groups — with a stored id the
  catalogue does not name shown as ITSELF, because a `<select>` whose value
  matches no option renders as the first one and would have read back "default"
  for a model that is set.

- **New sessions can ask which backend and model to run, instead of applying
  the defaults silently.** The defaults are a good answer for the session you
  are not thinking about, and the wrong shape for running a cheap model for a
  quick question and an expensive one for the work after it: doing that against
  a default is three screens, and forgetting the last one is silent — the
  session starts, looks right, and is on the wrong binary until the output feels
  off. `usmc.launchAsk` (synced, off by default) puts the same two controls
  where the decision is. The answer applies to **that launch only** — it never
  writes the defaults back, or the next session would inherit a choice made for
  this one. It is never asked on a **resume** (a resumed conversation carries
  the launch it was recorded with; asking there offers to continue it under a
  different binary) and never over a caller that already decided; both refusals
  are one pure, tested predicate rather than a condition inline. Nothing is
  queued while the question is up, so closing it starts nothing. The gate is
  every fresh start's, not `openCwd`'s: the launcher's repo row and the Start
  sheet each build their own create, so gating the one function whose name says
  "open a session" left the switch doing nothing for the tap people actually
  use. `createOp.test.mjs` now reads the source for that too — a fourth way to
  start a session, or an existing one that stops asking, fails by name.

- **The context curve is drawn while the session is working, not only after
  it stops.** The launcher row's miniature was rebuilt on the turn boundary and
  on a sweep that skipped anything younger than `IDLE_PING_MS` — two callers,
  one condition: the session went quiet. A session mid-turn, spinner repainting
  every frame, was therefore never refreshed, so a new session's row carried no
  curve for the whole of its first turn — blank on exactly the session whose
  context was climbing fastest — and a restored session that had printed nothing
  to this host process carried none either. The sweep's gates belong to the
  limit scan, which reads the SCREEN and must not read a half-drawn repaint; the
  miniature reads the CLI's log, which does not care. It now refreshes ahead of
  both, for one `statSync` per live session per sweep. `e2e-ctxgraph.mjs` pins
  it with a session poked often enough that it is never quiet.

- **A name nobody typed no longer survives an edit.** The card only titles
  itself when somebody actually named the schedule (`typedName`) — but the
  editor seeded itself with the stored `name`, which is the host's
  `text.slice(0, 120)` when nobody did. Edit the prompt, save, and the old
  fragment no longer prefixed the new words, so it came back wearing the
  authority of a chosen name: a mid-word slice of a prompt that no longer
  existed, crowning the row on both surfaces. Both seeds now re-derive through
  the same predicate, and the round trip is pinned by a test.

- **Three more places said a wall clock in the desktop's locale.** The skip
  verdict stored on the row (`skipped the 9/17/2026, 4:00:00 PM run`) printed
  beside the phone's own rendering of that same instant, which the card appends
  from `occurrence`; the save and skip toasts did the same. The verdict drops the
  date (the instant already travels as a number) and the toasts say a duration —
  `saved · next run in 2h 10m` — which reads the same in every locale.

- **Smaller ones from the same review:** the *see them in Activity* hand-off
  labelled its filter "that have already run" over rows whose own verdict says
  they never did (a one-off the desktop slept through is missed, not run) — it
  says *been and gone*, like the sentence it is tapped from; the schedules chip
  called its pool "armed rules" and then printed the unarmed count twice when
  nothing was armed at all; and the four schedule verbs that leave the sheet
  (*now*'s siblings — skip next, session, repo session, the spent hand-off) are
  in the feature catalogue, so "which button does nobody press" can see them.

- **A schedule card no longer prints the same sentence three times, in three
  lengths.** Its header showed `name` and its body showed the first 110
  characters of the prompt — and `name` is not a name: when nobody types one the
  host fills it with the prompt's own first line cut at 120. So one string was cut
  twice and ellipsised again by CSS at whatever width the phone was, and a card
  ended on *"already fi"*. `typedName` in `@usmc/shared` is the single test for
  "did somebody type this, or is it a slice of the text underneath it" — the
  backlog's `realLabel` is now a delegate to it, the card asks it of `name`, and
  Activity asks it of `Intent.title` (a schedule row there was a 120-character
  fragment of its own prompt). A derived name is simply not rendered; the prose is
  the title, which is what it had all along. The prompt itself is now clamped by
  LINES and not by characters, in the app's ONE three-line clamp with a tap to
  open it, in the UI font rather than mono — monospace says *this is a command*,
  and a scheduled prompt is a sentence.

  The card also answered one question in two vocabularies. The `SyncChip` says
  WHERE the rule is stored, the tag beside it says WHEN it fires, the rule line
  says WHAT it is — so *no next run* became `not armed`, the word the launcher
  chip and this sheet's own filter bar already use for that bucket, and the
  `one-off`/`repeats` chip went away because `describeRule` now leads with the
  kind (*every Thu · 16:00*, matching *once · …*). That matters more than it
  sounds: the section headings are not sticky, so a card scrolled past one has
  only its own lines to say which kind it is.

  Offline, the verbs that need the host are still absent rather than dimmed — but
  the reason is one fact about the link, and printing it under every card in the
  list buried the per-row facts that actually differ (this save is queued, that
  one gave up). It is said once now, in the sheet's banner, naming every verb the
  dead link takes away and naming *edit* as the one that still works because a
  save is a durable op. Two dead branches went with it: `spent` was constantly
  false on every card that renders (the list is cut by the negation of the same
  function, against the same clock, with no timer to change it), and the foot's
  sentence stopped claiming the spent one-offs *ran* — `isSpentOnce` reads the
  clock and nothing else, so one the desktop slept through never fired and
  Activity buckets it as failed. It now says they have *been and gone — run or
  missed, Activity's row says which*, under a `History` icon: a green tick over a
  missed run is the same lie in an icon.

- **A one-off that has been and gone is no longer a schedule.** Schedules listed
  every prompt that had already fired, and the launcher's chip counted them: ten
  spent one-offs put a permanent *10 not armed* on a desktop holding nothing
  pending, and tapping it opened *showing the not armed · 10 of 10* — a filter
  naming a state with no way out. A one-off cannot be re-armed (`nextFireAt`
  answers null for ever), so it is not a thing that is going to happen; it is an
  account of a thing that did, which is Activity's row, for its whole life, with
  what it produced and where it ran. `isStandingSchedule` is the cut, and it is
  the SAME function on both sides — the chip counts with it and the sheet lists
  with it, so the badge and the list cannot disagree. The sheet names the spent
  ones in a sentence at its foot with a tap that opens exactly those rows in
  Activity, and the empty state says so rather than reading as *your schedules
  are gone*. A one-off still in the FUTURE with nothing armed is unaffected: that
  one really was switched off and the switch really does undo it.

- **The same row now gets the same answer on both screens.** Activity refused
  *run it now* on a spent one-off while the schedule sheet offered it, for the
  same row and the same tap — and the sheet was right: the host revives the row
  in place and fires it, which is exactly what you want for a schedule missed
  while the desktop slept. Both surfaces now take their verdict, and their
  sentence, from one string in `@usmc/shared`; Activity also reads *spent* off
  the shared edge rather than its own, which called a one-off spent while the
  host still had it armed inside its grace window.

- **No wall clock is written into a wire string any more.** `missed — the host
  was not running at 9/10/2026, 9:52:00 PM` was formatted on the desktop, in the
  desktop's locale, and read on a phone two lines under `Do., 10. Sept., 21:52`
  — one instant, two formats, one card. The instant travels as a number and the
  phone prints it (the schedule row now shows the occurrence it missed); the
  sentences keep the grace window, which is a duration somebody configured and
  reads the same everywhere.

- **"At this rate" now has an answer in both halves of the usage screen, and a
  96% cache share has a verdict on it.** The two live windows projected a *full
  around HH:MM* only when the window filled before its reset, and said nothing
  at all otherwise — which is the ordinary case for the five-hour one, and reads
  as a projection that could not be made rather than as the good news it is. A
  window that sees itself out now says so in the unit it has an answer in: *on
  track for ~13% by the reset at that rate*. The instant, where there is one, is
  written like every other on that screen — the weekly projection lands days out
  and a bare `15:25` for it was the wrong-day reading the parse refuses to make
  upstream — and it carries the distance ("in 26h") beside it, because a date is
  only an answer after you have done the subtraction. Same arithmetic for both
  branches, still absent from a flat rate, a rate falling, fewer than two
  readings twenty minutes apart in the current window, or a reading whose reset
  has already passed.

  The other question that screen provoked and could not answer: whether being
  96% cache reads is the cache working or the same bloated conversation being
  re-read for ever. The SHARE cannot tell those apart and is no longer asked to
  — a cache read bills at a tenth of the input rate, so a high share is the
  cheap shape of the same traffic and the only way to lower it is to re-send
  that context at full price. Two ratios under it can: reads per written token
  against what a write has to earn back (derived from the tier mix actually
  written, ~1.4 reads at the 5-minute rate and ~2.2 at the 1-hour one — below it
  the caching is losing against sending the tokens fresh, which is sessions
  dying before their prefix is re-read and not a context that is too big), and
  the context an average turn carried against the ~200k where this desktop's own
  logs found the spend concentrating. Sentences, never a gate, and the mean is
  always stated as a mean: the distribution behind it was 1.4% of conversations
  holding 76% of every token.

- **A `Stop` hook is the CLI asking to end the turn — and a hook may answer no.**
  A session was spinning `✻ Crafting… (9m 35s · ↓ 34.5k tokens)` while the
  reader two taps away said "idle — nothing running", and the queue typed a
  prompt into it that was never confirmed and was retried four times. Nothing
  was wrong with the hook pipe: every keep-going loop (a `/goal` hook, a
  checklist driver) works by blocking the `Stop` and sending the next step back
  in, and when that happens no `UserPromptSubmit` follows — the continuation
  arrives in the conversation as a meta message, so nothing on the wire says the
  turn resumed. A Stop is now settled against the screen before it is believed:
  the CLI's own working line still printing after it means the turn is carrying
  on, and the hold is re-earned every pass, so a continuation that stops without
  a second Stop cannot leave a session wrongly busy either. One matcher for that
  line, shared with the phone's reader, because the interlock that keeps a
  queued prompt out of a live turn hangs off the answer. The same watch covers
  the other half of the complaint, reported an hour later: `/compact` announces
  nothing whatsoever — no hook of any kind — and grinds for minutes, so the
  screen is the only witness there is. Work the CLI is visibly doing is now
  published as work, whoever failed to mention it.

- **A highlighter that sends the words, not a picture of them.** Marking a
  screenshot on a phone has always had one hole in it: the marked copy is
  re-encoded down to the link's width on the way up, so the band drawn round an
  error message survives and the eight-pixel text inside it does not — the agent
  receives a picture of a sentence it cannot read, plus a note saying only where
  the sentence is. The new marker tool swipes translucent ink along a line of
  text (multiplied into the image, so the words underneath stay legible) and the
  band is then READ on the host, from the clean image at the resolution the
  phone still holds, so the prompt carries
  `highlight over "TypeError: cannot read x of undefined"` verbatim. Fewer
  tokens than an image to squint at, and the one part of a screenshot that
  cannot be misread. It uses the same Gemini key the decision oracle does and
  none of its machinery — it decides nothing, is asked for by hand once per
  mark, and what it read is shown on the bar and is editable before anything is
  sent, because a transcription nobody checked is a sentence the prompt
  asserts. No key, no network or no legible words are four different sentences
  and the mark still says where to look (`USMC_OCR=0` turns it off with a key
  set).
- **A marked image now names its marks.** The note beside an uploaded picture
  was a list of sentences with no handle on it — the prompt log has a message
  whose six marks arrived as six identical copies of `red circle at left`, so
  "this one is wrong" pointed at one of six and a reply could not point back.
  Marks are numbered now, in the words and on the image, from one list, so the
  `#2` in the prompt and the 2 painted next to the mark cannot drift; an exact
  twin (a double tap) collapses to one; the colour is stated only when marks
  differ in colour, since six "red"s on six numbered marks is six tokens buying
  nothing; and the pixel grid the agent ACTUALLY receives is appended, which is
  what makes the percentages convertible at all — absent, never guessed, when
  the final size is not a fact. A collage also says what it is
  (`collage of 3 panels in one row, left to right, numbered 1-3`): the panel
  numbers used to exist as pixels and nowhere else.

- **A queued backlog item now says why it is still queued.** The row looked
  identical whether the backlog was waiting exactly as designed or was stuck on
  something only the daemon could see: auto-fire switched off, no session open
  for the repo, the session it was queued for gone, another item holding that
  session, the agent mid-turn, the agent parked on a question. From the phone
  those six are indistinguishable, which made "is this thing working?" a trip to
  the desktop — the same gap the download queue's "why is nothing moving" line
  already closed. Each queued row carries the reason now, computed by the host
  from the very ladder that decides whether to fire (and the per-session half is
  the function `readyForAutoFire` itself delegates to, so the explanation cannot
  drift from the behaviour). It is deliberately live-only: the offline snapshot
  does not carry it, because "the session is working" read from a cache
  describes a session that may have ended an hour ago. The reason also keeps
  itself current — it describes a session, and a session moves without the
  backlog moving — and where one tap fixes it (no session open for the repo, or
  only a session you opened by hand, which auto-fire will never type into) the
  line IS that tap.

- **"Hold until idle" waits for a session that can actually run the prompt.** It
  waited for the turn to end and nothing else, so a session parked on a question,
  showing a dialog it could not parse, or blocked on a usage limit counted as
  idle — and the parked text was typed INTO the dialog, where it neither ran nor
  answered. On sessions that report turn boundaries the hold happened to hold;
  on the ones that do not, "no output" is the guess used for "not working", and a
  session waiting for an answer is perfectly silent — so exactly the sessions
  with no hook pipe were the ones this hit. The park now clears on the same three
  facts the backlog has always gated auto-fire on, which is the point: "queue for
  this session" and "hold until idle" are one intent said two ways.

- **Your settings follow you, instead of following one browser.** Prompt
  templates, fan-out presets, header commands, the prompt pad, the toolbar
  layout and the new-session defaults all lived in localStorage, so they existed
  on exactly one device: written on the phone, absent on the desktop, and gone
  entirely if the PWA was reinstalled — while a host that already persists the
  backlog, the ack ledger and the audit log sat on the other end of the socket.
  They are kept there now and reconciled on every connect (which is also what
  pushes edits made while the tunnel was down — there is no separate queue). The
  host stores opaque strings and never parses them, so a UI change does not need
  a daemon upgrade; conflicts are last-write-wins on the writing client's
  timestamp, with the loser told the winning value rather than left holding a
  version nobody else has. Only an allow-list of keys travels: the send queue,
  the paired host address and everything describing this device's link stay
  local, because a second device replaying another device's queue is a prompt
  typed twice. Settings → "Synced with the host" says what is covered and can
  force this device's copy onto the others.

- **A delivered prompt is no longer reported as lost because the screen was
  slow.** Typing into a session checks that the text echoed in the composer, and
  that check looked exactly once, 500 ms after writing. A session that is WORKING
  redraws its composer on the TUI's own schedule, so the text was frequently
  there and simply not painted yet — and the verdict for "written but never
  seen" is `unconfirmed`, the one result that is deliberately never retried. The
  prompt sat in the composer of a healthy session while the queue showed "not
  delivered · typed, but never appeared on screen". The check now re-reads the
  screen for up to 4 s; looking again is free, it is retyping that stacks copies,
  and nothing about the at-most-once guarantee changes. Alongside it, a backlog
  item can no longer be marked done DURING its own delivery: it flips to
  `running` before the text is typed, and the silence fallback read the quiet of
  a session waiting to be typed into as a finished turn.

- **The queued-messages rows are readable on a phone again.** Seven icon buttons
  claimed the whole width of a 360 px screen, leaving the message itself a column
  about one word wide — so a queued prompt rendered as a vertical stack of single
  words, exactly when reading it is the point (deciding whether it is still worth
  sending). The row wraps now: the text keeps a floor of 240 px and the buttons
  drop onto their own line below it.

- **Auto-download survives a bad link, and says what it is doing.** A queued
  APK sat at "Tiptoi · 24.0 MB" with a retry button that did nothing, and the
  row could not say whether it had 0 or 18 of those megabytes. Both halves are
  fixed. A `fetch` against a dead Tailscale path does not error, it HANGS, and a
  hung fetch pinned the one active-download slot — so the queue stopped and every
  retry tap returned immediately without starting anything. There are now two
  fuses (no response headers, then no bytes mid-stream, both re-armed per chunk)
  plus a watchdog for the case the fuses were frozen with the page by the phone
  backgrounding the app; a record left `downloading` by a killed page is revived
  on boot instead of spinning forever; `navigator.onLine` gates only the
  automatic path, because it stays true the whole time a tunnel is dead, so a tap
  always gets a real attempt; and the queue is re-tried on a timer, on wake, and
  when the socket comes back. An attempt that moved bytes resets the attempt
  count, so a link handing over 40 KB per try is never given up on — only one
  that delivers nothing, or an HTTP verdict that will not change (403/404/410).
  Pause is its own state (it used to be re-queued and restarted instantly), and a
  download aged out after a week stays `done` with its bytes cleared rather than
  quietly re-downloading itself. On the host, `if-range` is honoured: a resume
  against a REBUILT file at the same path now gets the whole body back instead of
  a 206 the client would append to the old prefix, which produced a corrupt
  artifact that looked complete. Every row carries a status sentence —
  `12.3 of 24.0 MB · 41% · 380 KB/s · 31s left`, `retrying in 12s · resumes at
  12.3 MB`, `paused · 12.3 MB kept`, `stopped at 63% · tap to retry` — with a bar
  that only animates while bytes actually move, a `resume all` button, and a line
  saying in words why nothing is downloading when nothing is.

- **Questions can be answered with no connection, and the answer sends itself
  when there is one.** A session parking on a choice was the one thing the
  offline queue did not cover: the question reached the phone in whatever
  seconds of tunnel there were, and then every route to answering it was gone —
  the approve bar's buttons wrote straight to the socket, so a tap on a dead
  link went into an in-memory queue and died at the next reload, leaving the bar
  on screen, still tappable, still doing nothing, and the session blocked. Taps
  now go through the same durable send queue as everything else, and a new
  **Questions** sheet (the "N waiting" chip on the launcher, which is a button
  now) lists every pending question across sessions and answers them from the
  snapshot, offline, with the age of what you are reading stated out loud.
  What makes a late answer safe is that it names the question it answers: an
  answer is a KEYSTROKE, and "2" means the option you read only while that exact
  box is up — four minutes later it answers something else, or drops a stray
  digit into the composer that the next Return submits. Each queued answer
  therefore carries a fingerprint of the question, and the host refuses to type
  it once that box is gone (`input.ack` state `stale`, naming the question so
  the refusal is actionable) instead of aiming the keystroke at whatever
  replaced it. Because the refusal is exact, an answer is deliberately NOT
  bounded by the queue's 30-minute TTL — a question answered in a tunnel with
  the link back an hour later is the case this exists for, and the session is
  still sitting on it. Answers also jump their lane: prose queued behind one
  would otherwise be typed into the open dialog rather than run.

- **A log of every command the app typed into a session, and a link into the
  session to check it.** Automation drives a session through the same PTY a
  person does — a backlog item firing, a fan-out target, an oracle auto-answer,
  a usage-limit `continue` — so all of it lands in the scrollback looking exactly
  like something you wrote, and afterwards there was nothing to consult but the
  scrollback itself, which is the evidence under suspicion. Settings-free: the
  launcher's `sent` button lists everything, the `sent` toolbar item narrows it
  to the session you are in. Each row names the source, whether the app or you
  decided it, the exact text, and how the delivery ENDED — `unsubmitted` (the
  text is sitting in the composer, un-run) stays distinct from `ok`, because a
  log that called both "sent" would state the one thing that is untrue. Tapping
  a row opens the session, so the claim can be checked rather than believed.
  One entry per command, not per PTY write (a delivery types the text and the
  Return separately and re-presses Return up to five times); persisted to
  `<root>/.usmc/sent.json`, so it still answers the question after the restart
  that made you ask it.

- **The gallery says what is already on the phone, and the download queue says
  when a file was made.** An outbox tile looked identical whether its bytes were
  still on the host, in flight, or long since downloaded — so the way to find out
  was to tap "to phone" again and spend the 90 MB a second time. Each tile now
  carries an auto-download badge next to the read mark, deliberately in a
  different vocabulary (a phone icon for "on this phone", a spinner and percent
  while it arrives, "queued"/"stalled" otherwise) because "did I read this" and
  "do I have this" are different questions and the eye mark answering both is how
  the double download happened. The viewer's "to phone" button follows the same
  state: already downloaded turns into "on phone · save", in-flight is disabled
  with its percent, a stalled one offers a retry. In the Auto-download sheet each
  queued file now shows when it was produced (with the exact timestamp on hold),
  which is the only way to tell this build's APK from this morning's when both
  carry the same name.

- **An annotated image no longer dies with the page.** Marking up a screenshot,
  typing a prompt and tapping "send & run" used to start a plain HTTP upload
  from the tab's memory — and the bytes existed nowhere else, because the marked
  copy had just been drawn on a canvas. A tunnel blip in that window is exactly
  what makes the reconnect watchdog reload the page, so the prompt came back
  (drafts are persisted per keystroke) pointing at an image that had never
  reached the host, and the annotation had to be redone from scratch. Every
  attached file now goes into the send queue first — bytes to IndexedDB, intent
  to the outbox, the path it will land at handed back immediately — and the
  upload is retried from there across a reload, a killed tab or a dead link,
  with the prompt naming it queued behind it. Same rule for picked files and the
  gallery/backlog annotate flow. On top of that, the last-resort reload is now
  vetoed while the annotator is open: everything else the app holds survives a
  reload, and markup in progress does not.

- **Prompts no longer disappear between "sent" and the composer.** The submitting
  Return used to be the client's job: the host wrote the text, answered "ok", the
  phone dropped the message from its queue, and 50 ms later fired the Return as a
  separate, unacknowledged message. Everything about that gap is hostile on a
  phone — an undeliverable send is parked in memory, and the reconnect watchdog
  *reloads the page*, which is exactly when the tunnel is flapping — so a link
  that died in it left the prompt sitting typed-but-unsent in the session with
  nothing left to retry and the app saying "sent". The Return now happens on the
  host, which can see whether it worked: the same delivery path the backlog and
  fan-out use types the prompt, checks it echoed on screen, presses Return and
  re-presses until the turn provably starts. A receipt now means *the prompt is
  running*. When it can't be confirmed the app says which of the two it was —
  "in the composer, Return didn't take" (open the session and press Return) or
  "typed but never appeared on screen" (check before re-sending) — and the text
  stays in the recovery bar either way. Typing at a session that is already
  working still goes straight in; it does not wait for the agent to finish.

- **The send queue stops giving up on a slow link.** A receipt deadline that
  passes now widens the next one, and an op's deadline is sized from the measured
  round trip instead of a fixed 20 seconds — eight missed windows used to go by
  in under a minute on a relayed Tailscale path and permanently fail a message
  the host had already delivered. A socket that drops mid-send puts its messages
  back immediately rather than holding the session's queue for the full window.
  And the queue's size limit no longer silently drops the oldest message: settled
  entries go first, and anything that has to be pushed out lands in the recovery
  bar with a reason.

- **New: Settings → Tools → connection health.** The speed test says how fast the
  link is now; this says what it has been doing to your prompts. Round trip,
  time spent with no connection, forced reloads, how long messages actually wait
  before they run, and — from the host — socket close codes, receipts the tunnel
  ate, and the outcome of every delivery it attempted. It opens with a one-line
  verdict, because "prompts go missing sometimes" has four different causes and
  the numbers underneath are what tell them apart. Everything is local: the
  device half in the browser, the host half in `.usmc/netstats.json`.

- **Auto-download keeps only the newest version of an artifact.** An APK named
  with its build hash is a new path every rebuild, so an afternoon of builds
  queued five 23 MB files that were all the same thing — and the phone, which
  downloads one at a time, spent 115 MB of a roaming link to reach the one it
  actually wanted, sitting last in the queue. Every queued item now carries a
  `family` (directory + extension + the name with the variable tokens — hashes,
  build numbers, timestamps, `v2`-style versions — folded out), and a new file
  drops the older queue entries that share it, cancelling a download already in
  flight for them: those bytes are a build that has been replaced. Only strictly
  older entries go, so two files written in the same second both survive; only
  the variable tokens are folded out, so `app-release.apk` never eats
  `app-debug.apk`; and a file already downloaded to the phone is never touched.
  Off per repo with `newest only: off` in Auto-download → Rules.

- **The Android app updates its own UI — no more pushing APKs for web changes.**
  Carrying the UI inside the APK is what makes it survive a dead tunnel, but on
  its own it also froze the UI at APK build time, which is the wrong half of that
  trade: the shell is what must be local, not the *version* of it. The daemon now
  publishes what it is serving (`/api/webbundle`: a build id plus per-file size
  and sha256, from the same directory it already serves at `/`), and the app
  checks on launch and every 30 minutes, downloads, verifies every file and hands
  the result to a small native plugin that points Capacitor's WebView at it. A
  new APK is only needed when `packages/app` itself changes — the Java, the
  manifest, the icons.

  **The build id is a content hash, not a timestamp.** `npm run restart` rebuilds
  constantly, and an id that moved on every build would have the phone
  re-downloading ~1 MB over a roaming link to arrive at a byte-identical bundle.
  Identical sources now produce an identical id and no download at all. It ships
  as `build-id.txt` INSIDE the bundle, so "which build am I running?" is answered
  by reading a file out of whatever bundle is being served — APK or download —
  rather than by bookkeeping that can drift.

  **A downloaded bundle cannot brick the app.** Every file is sha256-checked and
  a mismatch aborts the whole update (a bundle mixed from two builds is worse
  than no update); a finished download is *staged* for the next launch rather
  than applied under a live session; and every launch increments a counter that
  the web app zeroes only once it has actually rendered — three launches that
  never get there and the native side falls back to the bundle inside the APK,
  which is never deleted and needs no network. Settings → App version has the
  same revert as a button. Installing a new APK also wins by itself: Capacitor
  drops the stored path when the binary version changes, so a sideloaded build is
  never shadowed by an older download. The origin is `http://localhost` either
  way, so the send queue, drafts, the paired host and cached transcripts all
  survive an update. The sha256s are protection against a truncated transfer, not
  against a hostile host — the daemon already runs `claude` on your machine, and
  the bundle only ever comes from the host you paired with.

- **An Android APK, so a dead tunnel can no longer take the whole app away.**
  The PWA is served by the daemon, which means the *application itself* is on
  the far side of the tunnel: a reload, the reconnect watchdog, or Chrome
  restoring a discarded tab re-fetches `index.html` from a host that isn't
  answering, and the entire app is replaced by the browser's
  `ERR_CONNECTION_TIMED_OUT` page — send queue, drafts, prompt pad and cached
  transcripts all still sitting in localStorage, all unreachable, because the
  code that reads them is gone. Over plain `http://100.x` there isn't even a
  service worker to cache a shell against it. `packages/app` is a Capacitor
  wrapper that ships the *existing* web bundle inside an APK, so the shell is a
  local asset: there is no navigation left that can fail, `http://localhost` is
  a secure context whether or not `tailscale serve` was ever run, and a cold
  start with the network fully off lands in the working app. Verified on an
  emulator against the live daemon — paired, connected (15 live sessions over
  the WebSocket), then force-stopped and cold-started in airplane mode into the
  full UI, then reconnected on its own when the network came back
  (`.claude/outbox/android-apk/`).

  **Capacitor, explicitly not Ionic Framework** — they are different products
  and the difference decides everything: Ionic Framework is a UI component
  library, so adopting it would mean rewriting ~30 sheets, the xterm.js terminal
  host, the gallery and the annotator (a reimplementation by another name),
  while Capacitor is the native runtime from the same team and ships
  `packages/web/dist` verbatim, with zero UI changes. A Bubblewrap/TWA wrap was
  rejected because a TWA *is* Chrome — same secure-context rules, same
  navigation, so the shell still arrives over the tunnel and nothing is fixed.

  In the shell the page origin is the APK's own asset server, so `/api` and
  `/ws` are re-aimed at the paired host: the rules are pure functions in
  `shared/hosturl.ts` (pinned by `e2e-hosturl.mjs`) and the client patches
  `fetch`/`XHR`/`sendBeacon` once at boot rather than editing ~60 call sites, so
  a `fetch("/api/…")` written next month is correct in the APK the day it is
  written. **Only** `/api` and `/ws` are ever re-aimed — the shell's own assets
  stay local by construction, since serving them off the host is the exact
  failure the APK removes. **No host-side change:** the shell's
  `http://localhost` origin already passed the same-origin guard, which was not
  widened. In the browser every one of these functions is a no-op and the PWA
  behaves precisely as before. Known limits (LAN password gate, Web Push,
  background downloads) are listed in `packages/app/README.md`.

- **A queued "open a session" now carries the work it was queued for.** Tapping
  a repo with the tunnel down queued a bare `session.create` — an empty terminal
  scheduled for later, with no way to say what should run in it and no way to
  add one afterwards (the queue sheet refused to edit an action). The offline
  tap now opens the start sheet instead, which takes a CHAIN of prompts: the
  first rides inside the create op (typed host-side by `deliverToNewSession`),
  and each further one waits in the same `create:<cwd>` lane until `op.ack`
  names the session, then is delivered only after the previous turn has ended —
  so "read the failing test" → "fix it" → "commit" written on a train arrives as
  three turns, not one glued composer line. A queued create can also be tapped
  to write/rewrite its first prompt, and `+` appends more. If the create is
  discarded, refused or ages out, the prompts behind it fail with a reason
  (text kept, re-aimable) instead of parking their lane on a session that will
  never exist. No wire change — `PROTOCOL_VERSION` stays 1.

- **Queued work no longer gives up because the tunnel was down.** Every delivery
  attempt arms a receipt window; when it expired the entry went back in the
  queue with the attempt COUNTED, so eight six-second windows — under a minute
  of a bad link — burned the whole give-up budget and left "open a session here"
  permanently `not delivered · delivery kept failing · 8 attempts`. An attempt
  is now rolled back when the socket wasn't open (nothing reached a host that
  could answer it), durable ACTIONS get a 20 s window instead of a keystroke's
  6 s (the host answers on accept, so it is pure round-trip budget and a DERP
  relay eats more than 6 s), and a `failed` entry can be retried by hand from
  the queue sheet — same ackId, so the host's ledger still guarantees it runs at
  most once. Before, a failed action could only be deleted: an action has no
  text to restore into a compose box.

- **Text typed in a sheet survives the page dying.** The compose bar persisted
  every keystroke per session, but the two places you write text BEFORE a
  session exists — the prompt pad's editor and "start a session with this
  prompt" — kept theirs in React state only. Those are exactly the screens used
  with no tunnel, on a phone that kills backgrounded tabs and reloads itself
  when a reconnect goes nowhere, so a paragraph was lost with nothing to
  restore. Both now write through to `usmc.compose.sheets` on every keystroke;
  an interrupted pad note reopens its editor with the text still in it.

- **The plain-HTTP door no longer strands you on the browser's error page.**
  Symptom: the app is replaced by `ERR_CONNECTION_TIMED_OUT` and there is no way
  back. Cause: `http://100.x:8770` is not a secure context, so there is no
  service worker, so there is no cached app shell — any navigation while the
  tunnel is down (a reload, or Chrome discarding and restoring the tab) has
  nothing to fall back on. Three fixes: the same-origin guard now trusts our OWN
  discovered `tailscale serve` front door on whatever port it landed on
  (`--https=443` claims one slot per machine, so a busy host gets fronted
  elsewhere — and the guard refusing it made the app advertise an HTTPS address
  it then 403'd, which is exactly how you end up staying on plain HTTP); the
  "switch to HTTPS" banner now snoozes for a week instead of being dismissible
  forever; and `ws.ts`'s last-resort reload probes `/api/health` twice when no
  service worker controls the page, so a link that answered once but died in the
  next 200 ms can't navigate the app into oblivion.

- **The inbox takes every kind of file, not just images.** The whole upload path
  was image-shaped: the phone's picker said `accept="image/*"`, every attach flow
  ran the file through the annotator, and the host's serve gate only handed back
  a short list of extensions — so a PDF, a spreadsheet, a zip or a voice memo
  either couldn't be picked at all or could be written into `.claude/inbox` and
  then never fetched back. Now: a **paperclip button** next to the camera in the
  compose bar (and in the backlog add sheet, the start-a-session sheet, and the
  toolbar as `file`) opens an any-type picker whose files skip the annotator (a
  PDF has nothing to draw on) and go straight up, with their paths in the prompt;
  the host serves them back with a real content-type (office formats, audio,
  archives, fonts, source files), and the gallery viewer PLAYS audio and shows a
  PDF inline instead of offering a dead "Open …" link. Two details that were
  quietly broken: an umlaut in a document name **threw at `setRequestHeader`**
  (an HTTP header is Latin-1) and killed the upload before it started — the name
  is percent-encoded now and decoded host-side; and the upload ceiling moved to
  64 MB, since a scanned PDF clears 32 MB routinely. Serving widened, **discovery
  did not**: `DISCOVERABLE` (what the gallery walks the tree for) stays
  deliverables-only, because putting source and config extensions in it floods
  the "this repo" tab and the per-turn new-file notifications with every
  `src/*.ts` in the repo — while the curated outbox scope lists whatever an agent
  drops there. `.env` files stay refused on every transport route.
  (`host/files.ts`, `host/api.ts`, `web/App.tsx`, `web/Gallery.tsx`,
  `web/StartSheet.tsx`, `web/Backlog.tsx`, `e2e-docs.mjs`.)

- **Auto-download: repos push files to the phone, resumably.** The inbox worked
  in one direction — the phone could send images into a repo, but a 90 MB APK
  coming back was a manual tap that restarted from zero every time the tunnel
  blinked. A repo can now carry a rule (`<repoDir>/.usmc/autopull.json`: scope,
  glob-ish patterns, a size cap, build outputs on/off) saying what is worth
  fetching, and the host queues every match to a persisted, host-wide queue
  (`<root>/.usmc/pulls.json`) — persisted because the file almost always lands
  while nothing is connected, and a restart that emptied the queue would drop
  exactly the pull you were waiting for. The phone downloads it two ways:
  **Background Fetch** where it exists (Android Chrome, installed PWA), which
  keeps running with the app CLOSED and is started from the push handler, so an
  overnight build is simply already there; and a **resumable Range loop**
  everywhere else (iOS included), which persists the accumulated bytes plus the
  offset to IndexedDB as it goes and resumes with `Range: bytes=<n>-` after a
  dead spot, a reload, or the OS killing the tab. The gallery grew a "to phone"
  button for the manual case. Settings → Data usage → auto-download, or the
  download strip next to the send-queue bars. (`host/autopull.ts`,
  `web/pull.ts`, `web/PullSheet.tsx`, `public/sw.js`, `e2e-autopull.mjs`.)

- **Big artifacts stream instead of being buffered.** The artifact endpoint read
  the WHOLE file into a Buffer, so a 300 MB APK was 300 MB of host RAM per
  request — and worse, every resumed range re-read all of it to hand back the
  last few MB. Anything over 2 MB is now piped off disk with real range support
  (`accept-ranges`, 206 with a correct `content-range`, and **416** for an
  unsatisfiable range — a 200 there would make a resuming client append a full
  copy to what it already had and call the result complete). Small text
  artifacts keep the buffered path so they still get br/gzip.

- **Start a session with its first prompt — and queue the whole thing offline.**
  Tapping a repo with no tunnel queued a `session.create` and nothing else: a
  prompt for that session could not be queued at all, because there is no
  session id to address until the create lands. The prompt now travels INSIDE
  the create (`session.create.prompt`), so "open a session in this repo and do
  this" is one durable op — de-duped by the same persisted ackId ledger, and
  typed by the same at-most-once `deliverPrompt()` path the fan-out uses (a
  retry can never produce two sessions or two copies of the instruction). The
  new sheet is the repo row's notebook button, and the prompt pad grew a fourth
  target for it (`web/StartSheet.tsx`, `host/deliver.ts` `deliverToNewSession`).

- **Images queue offline too.** The compose box survived a dead tunnel; the
  picture attached to it did not — `api.uploadInbox` is a plain POST, so an
  image picked while offline died at the fetch and the prompt naming it pointed
  at a file that never arrived. Uploads are now a queue mode of their own: the
  bytes go to IndexedDB (a photo is megabytes, and localStorage is where the
  send queue itself lives), the entry sits in the SAME lane as the prompt that
  references it, and the flusher does the POST when the link is back — so the
  file is in `.claude/inbox` before the agent is told to look at it. The path is
  minted client-side so the prompt can name it immediately; if the host renames
  the file anyway, every queued message that mentioned the prediction is
  rewritten to follow it. A re-sent upload carries `x-dedupe`, so a tunnel that
  dropped mid-POST can't leave two copies of the same screenshot.

- **Auto-send is a button on the queue bar.** "Will send when the connection is
  back" still needed a tap on *Send now*, because the two switches that decide
  it (auto-send, ask-on-reconnect) were three screens away in Settings. The bar
  now carries an `auto on/off` toggle that drives both, so queued work really
  does go out the moment the link returns. Same state as the Settings pair, not
  a third setting.

- **Inbox/outbox paths in the conversation are the file now.** A prompt or an
  agent reply that names `.claude/inbox/1000073847.png` used to be dead text in
  the reader view — the file was one tap away in the gallery, but you had to go
  find it. Those paths (`.claude/inbox/`, `.claude/outbox/`, a top-level
  `.outbox/`, bare, in backticks, or as a markdown link target) now render as
  the file itself: a server-made thumbnail for an image, a chip for anything
  else, tapping through to the full-screen viewer (annotate / ref path from
  there) or a tab for a document. Matching is narrow on purpose — only paths
  containing a transport dir, so an ordinary source path in a diff stays text.
  The gallery's document preview gets the same treatment, so an outbox report
  that points at the screenshots next to it shows them inline
  (`web/fileRefs.ts`, `Markdown.tsx` `FileRefCtx`).

- **Uploads report bytes, and shrink themselves on a slow link.** The compose
  bar blocks on image uploads ("Send waits for uploads") and all it showed was a
  spinner and a file count — indistinguishable from a hang while a 4 MB phone
  screenshot crawled up a roaming uplink. Uploads now go through XHR for
  `upload.onprogress`, so the strip shows percent, bytes, rate and an ETA over a
  determinate bar. And before the bytes go out, the image is re-encoded to a
  width picked from the link: an EWMA of the *measured* upload rate when there
  is one (the only number that reflects the real Tailscale path, DERP relay and
  all), else `navigator.connection`. A picker sits right above the annotator's
  send buttons — and in Settings → Data usage — because auto can't know the
  content: a 4K UI screenshot with 10px text needs full size, a photo never
  does. Per device, sticky (`web/uploadScale.ts`).

- **The offline queue is now per-session, manageable, and asks before it
  fires.** Three fixes to the same feature:
  - *One message per session at a time.* The reconnect flush wrote every queued
    entry to the socket at once. For two messages typed for the SAME session
    while offline that is a corruption: the PTY composer concatenates the writes
    into one line ("fix the testsadd a changelog") and the Returns that follow
    submit the mush plus a stray blank. Delivery is now serialized per session
    (`shared/queue.ts` `selectSendable`) — the next entry is released only once
    the previous one is acked and its Return has gone out. Different sessions
    still drain concurrently, and a stale head no longer holds its lane hostage.
  - *"Queue for this session" survives being offline.* The compose bar's queue
    modes wrote `backlog.add` straight to the socket, which the ws layer drops
    when it can't connect — the one send path that skipped the durable outbox,
    so a work item queued on a dead tunnel was simply gone. Those items now go
    through the same store and the same receipts; `backlog.add` takes an `ackId`
    and the host de-dupes it (`backlog.ack`), so a reconnect re-send can't add
    the item twice.
  - *A reconnect asks before it sends.* Text typed offline was written against
    what the session looked like then — by the time the link is back the agent
    may have finished, asked something else, or moved on. "Back online — send N
    messages you queued while offline?" offers Send / Review / Hold. A message
    sent with the link UP is never held by this, and the prompt can be turned
    off (Settings → Install & offline → "ask on reconnect").

  New **Queued messages** sheet ("Manage" on the queue bar, also in Settings):
  the whole queue grouped by session in delivery order, each entry editable,
  reorderable within its session, sendable on its own, restorable into the
  compose box, or discardable. The queue bar now renders on the launcher too —
  a queue built while offline is global, so "did that go?" shouldn't require
  finding the right session first.

- **The HTTPS front door is discovered, not assumed to be 443.** `tailscale
  serve --https=443` claims one slot on the whole machine, and a host may
  already serve something else there. The doctor's secure-context check and the
  phone's Connection shortcut both hardcoded `https://<tailscale name>` — which,
  on such a host, opens a different app entirely. Both now use
  `net.ts serveHttpsUrl()`, which parses `tailscale serve status --json` and
  matches on the **proxy target**, returning that listener's URL with its real
  port (`welcome.httpsUrl`). The old check matched a substring of the status
  text, which the proxy target itself contains — so any serve config at all read
  as "we are fronted".

- **Offline command queuing, with automatic submission.** Send a prompt while
  the tunnel is down and it is kept — in localStorage, so a reload or the phone
  killing the tab doesn't lose it — then delivered and *submitted* by itself the
  moment the host is reachable again. The compose bar shows "N queued — will
  send when the connection is back", with "Send now" and "Manage" escapes, and a
  toast confirms the flush. Auto-send is a switch (Settings → Install & offline)
  for when you'd rather review before it fires.

  Two invariants made this safe rather than a duplicate-prompt generator:
  - *The host de-duplicates delivery receipts.* `session.input` keeps a bounded,
    expiring ledger of ackIds; a re-send of one it already handled is re-ACKed
    with the original verdict and NOT typed again. Retrying without this would
    have re-run the prompt — the client-side twin of the at-most-once rule
    `deliver.ts` enforces for the backlog.
  - *The submitting Return waits for the receipt.* It used to fire 50 ms after
    the text and hope; if the socket died in between, the prompt sat unsent in
    the composer while the UI said "sent". It is now written only once the host
    confirms the text landed, exactly once per message.

  The outbox is now the single send path — nothing reaches the socket that isn't
  in it — so there is exactly one thing to retry. A message the previous tab left
  in flight is re-queued on load instead of being surfaced as "not delivered".
  Verified by `scripts/e2e-queue.mjs`, which drives the whole offline → reconnect
  → deliver → submit path against a real PTY.

- **Install as an app.** Settings → Install & offline captures the browser's
  install offer and gives it a button, instead of leaving it to Chrome's
  easily-missed mini-infobar. iOS gets the Share → Add to Home Screen wording
  (Safari fires no install event). Over plain HTTP it explains that a service
  worker — hence installing and the offline shell — needs a secure context, and
  points at the `tailscale serve` fix.

- **Bandwidth: the phone now moves a fraction of the bytes.** Four independent
  cuts, aimed at a roaming/hotel link:
  - *Image thumbnails.* The gallery grid, the new-image strip and the backlog
    attachment row pointed an `<img>` at the ORIGINAL artifact. Across this
    machine's outbox dirs that is 1170 images averaging 607 KB (worst case
    14 MB), so one scroll of a 300-row grid was well over 100 MB. `?thumb=<w>`
    on the artifact/inbox routes now returns a screen-sized JPEG — a real
    3.25 MB screenshot is 18 KB at 320 px and 63 KB at 640 px. No image library
    was added: it shells out to `sips` (macOS, built in), ImageMagick or ffmpeg,
    caches by path+mtime+size+width under `<root>/.usmc/thumbs`, and falls back
    to serving the original whenever it can't produce one. `download=1` and the
    annotator always get the real file, and the full-screen viewers load a
    screen-width copy with an explicit "full res" tap.
  - *WebSocket compression.* permessage-deflate on `/ws`. The PTY stream is the
    largest continuous byte source in the app — tens of KB of repetitive ANSI
    per TUI repaint, inflated another ~33% by the base64 framing — and the
    deflate window carries across frames, so a repeat repaint costs almost
    nothing. Browsers offer the extension by default; no client change.
  - *HTTP compression + caching.* br/gzip on JSON and the app bundle (722 KB →
    ~165 KB brotli), ETag/304 on artifacts and the shell, `immutable` on
    versioned thumbnails and Vite's content-hashed assets. A revisited gallery
    now costs nothing instead of re-downloading images the phone already had.
  - *Pagination.* The gallery asked for 300 rows at once; it now pages 60 at a
    time with a "load more" button.
  Disable any of it with `USMC_THUMBS=0` / `USMC_COMPRESS=0` /
  `USMC_WS_COMPRESS=0`. Verified by `scripts/e2e-thumbs.mjs`.

- **Data saver (Settings → Data usage).** A per-device toggle that asks the host
  for smaller image copies and multiplies the reader view's background poll
  interval by 4. "Full res" stays one tap away everywhere.

- **Outbox files say whether you already looked at them.** The gallery grid
  badges every artifact `new` / opened (eye) / downloaded (arrow): a per-device
  mark in localStorage (`usmc.artMarks`, same shape as the reader view's unread
  watermark — no host round trip, no wire change), set when a file is rendered
  in the viewer and upgraded when the download button is tapped. Marks are
  validated against the file's mtime, so an agent that regenerates `report.md`
  in place makes it `new` again. The `new` badge only shows in the outbox tab —
  the repo/all-repos tabs list arbitrary existing files, where "never opened in
  USMC" is the boring default; there only a positive opened/downloaded mark
  shows.

- **The mark-&-send sheet closes on the tap, not after the encode.** "Send to
  repo" / "Send & run" used to sit on `Sending…` while `canvas.toBlob` encoded a
  phone-sized screenshot to PNG — seconds of a blocked screen before the sheet
  handed off to the (already backgrounded) upload. The annotator now derives the
  file name/note synchronously and passes the still-encoding blob as a promise,
  which the upload buffer awaits inside its slot, so the sheet closes (or
  advances to the next image in a batch) immediately and the compose box is
  typeable while the image uploads. `canvas.toBlob` snapshots the bitmap at call
  time, so the encode is unaffected by the sheet going away.

- **Build buttons wired up for the repos that actually ship something.** The
  Garmin monorepo gets beta ship (all nine beta apps, plus one-tap per app for
  the three that also have store listings), PROD ship per app for those three,
  and build-only/compile-check buttons; a new `ship-prod.sh` in that repo is the
  non-interactive prod counterpart of its existing `ship-betas.sh`, and it
  refuses to start when the app's declared `LATEST_WATCH_VERSION` doesn't match
  the version the run would build — the store submit would have rejected it
  anyway, but only after bumping the version. Android/Flutter/Ionic repos get
  APK buttons; a release button is only wired where the artifact is actually
  signed. Connect IQ `.iq`/`.prg` packages are now recognised as build
  deliverables, so a Garmin build's output is downloadable from the phone.

- **Fixed: a successful build could report no artifact at all.** The
  post-build scan `stat`ed every entry it walked against a flat 40k budget, so
  in a repo with a large data tree (47k entries, 41k of them under one asset
  dir) whether the APK was found came down to directory read order. The walk now
  reads dirents and only `stat`s candidate files, visits output-looking dirs
  first, and has a much higher bound — and it no longer follows symlinks, which
  could previously send it round a cycle until the budget ran out.

- **Fan-out: run one prompt in several repos at once.** "Repos & worktrees →
  fan out" takes a prompt or slash command, a set of repos, and starts a FRESH
  `claude` session in each — the maintenance sweep (`/init` everywhere, "what did
  this project cost this month?") that used to be one repo tap and one retyping
  per project. Delivery reuses the backlog's echo-confirmed, at-most-once path,
  each target reports starting / running / done / failed, and tapping a target
  opens its session like any other. Repos are started a few at a time
  (`USMC_FANOUT_CONCURRENCY`, default 6) so a big sweep can't stampede the host.
  A run stays drivable afterwards: "follow up in N sessions" types a second
  instruction ("now commit that") into the sessions it already spawned — all of
  them or a ticked subset — with the same at-most-once delivery. It never spawns
  anything, so a target whose session you closed is reported rather than quietly
  restarted from scratch.

- **Fixed: a fanned-out prompt could land in every session without ever being
  run.** Delivery pressed Return once and treated "the terminal produced more
  output" as proof it had been submitted — but the CLI repaints constantly, so
  that test passes whether or not the keystroke landed. A 12-repo sweep came back
  with every repo marked *running* while every session sat holding an un-run
  prompt. Sessions that report turn boundaries (the normal case) now prove the
  turn actually started before delivery is called done, re-pressing Return until
  it does; if it never takes, the target says the prompt is sitting in the
  composer waiting for a Return instead of claiming work is under way. Retyping
  is still never attempted — that's what used to send the same prompt ten times.

- **Fixed: a fan-out could skip repos entirely.** Readiness waited for the
  terminal to fall silent for over a second, which a booting `claude` on a
  machine starting six of them at once may never do — those repos timed out
  un-fed. It now uses the same exact "no turn in flight" signal the backlog uses,
  and waits longer before giving up.

- **Documents in the gallery now render, and download.** Opening a `.md` or text
  artifact used to show a single "Open …" link — on a phone that meant a browser
  tab or a save-as dialog, for a file the agent wrote to be read. Markdown is now
  formatted in place (with a source toggle), other text shows as monospace
  source, and every open file has a download button.

- **Fixed: a backlog item could be typed into a session over and over.** The
  check that confirmed an instruction had echoed in the composer ANSI-stripped a
  fixed byte window off the tail of the terminal capture, but a single claude-TUI
  repaint is tens of kilobytes — so text plainly visible on screen read as "not
  echoed" and got retyped on top of itself, three times per attempt and once per
  retry, up to ~15 copies of the same prompt. Delivery now reads the rendered
  screen (the capture replayed through a headless terminal) and writes the
  instruction at most once: if it can't be confirmed, the item is flagged for you
  to check instead of being re-sent automatically.

- **Fixed: phantom approve bars, and garbled one-tap option labels.** Prompt
  detection scanned an ANSI-stripped byte window, so repaint fragments were
  surfaced verbatim as option labels ("My recommendation(B") and a numbered list
  in Claude's own prose ("1. Now: … 2. Then: …") flickered an approve bar in and
  out mid-answer. A candidate is now re-checked against the rendered screen
  before anything is published, and a real choice box must carry a selection
  cursor or the "Enter to confirm · Esc to cancel" footer.

- **New project scaffold** — "New → repo" now creates a project that is ready
  for phone use: `git init` on `main` with an initial commit, `.gitignore`,
  `README.md`, a `CLAUDE.md` documenting the outbox convention, and the
  `.claude/inbox` / `.claude/outbox` / `.usmc` dirs. An optional one-line
  description seeds the README/CLAUDE.md; a "set up for phone use" toggle falls
  back to the old bare `git init`.
