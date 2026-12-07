# diagnostics

### R-diagnostics-001 · shipped
Repo health checks run with configurable alerts for config bloat and skill-file usage, config-grooming prompt templates are offered in fan-out, the main view shows warnings for repos with health/quality issues, and a navigation button (the badge, landing on the Setup check cut to the findings) leads directly to where an issue can be fixed. A button can automatically fix all validation findings at once, and thresholds are configurable per repo through the UI.
- asked: 2026-09-12, 2026-09-12
- shipped: 9dc4fed, aa20495, d620752, 44fc0b0, 540fa52

### R-diagnostics-002 · shipped
The /api/health endpoint reports ptys.masters equal to the number of active sessions.
- asked: 2026-09-25
- shipped: 071595d

### R-diagnostics-003 · shipped
Every Claude session waterplane starts is handed a current skill telling it what waterplane offers a repo (outbox, builds, its conditions), so no per-repo skill file goes out of date.
- asked: 2026-09-27
- shipped: 2efac477
- note: Owner moved from a per-repo skill file with an outdated-detector and fix button to a skill handed at spawn.

### R-diagnostics-004 · shipped
Setup checklist inspects and verifies that APK files are present in the repo.
- asked: 2026-09-28
- shipped: 0151a4c

### R-diagnostics-005 · shipped
Each diagnostic view has a clear title with the total cost chart at the top.
- asked: 2026-10-03
- shipped: 9d0747e

### R-diagnostics-006 · shipped
The doctor reports the WSL idle state correctly by asking Windows for the keep-alive task.
- asked: 2026-10-09
- shipped: aeae7b6e

### R-diagnostics-007 · shipped
The log view has a Copy Log button and a button sending the log to a CLI session for fixing; the log opens directly below the clicked row.
- asked: 2026-10-14
- shipped: ffb1d83b

### R-diagnostics-008 · shipped
A checkbox dialog with the cursor on Submit is still recorded as an open dialog in the health record, even when the footer wraps over two rows at 46 columns and includes 'ctrl+g to edit in Vim' or another short hint.
- asked: 2026-10-17, 2026-10-17, 2026-10-24, 2026-10-24, 2026-10-24
- shipped: 5cb8f255

### R-diagnostics-009 · requested
The doctor reports whether the npm install route (npm i -g waterplane) can work on this desktop, beyond the existing npm-version row.
- asked: 2026-10-19
- note: The ask said 'nom package' = the npm package for installing waterplane.

### R-diagnostics-010 · shipped
Each CLI health signal has a fixture current for the installed CLI version, harvested from the live host once per version as one redacted sample (chrome verbatim, prose and secrets masked), and written into the repo only on explicit request.
- asked: 2026-10-20
- shipped: d1d922d1, f69cd06b

### R-diagnostics-011 · shipped
A failing CLI health row has an "inspect in a session" button that sends its facts and fixture paths to a new session in the checkout; it shows only on a developer's git-checkout install, never for regular users.
- asked: 2026-10-21
- shipped: aee461a2

### R-diagnostics-012 · shipped
The deliver.submit signal reports a prompt's turn start correctly on current CLI versions, so rule misses are not false alarms.
- asked: 2026-10-21
- shipped: 01fca91a

### R-diagnostics-013 · requested
Each screen-reading signal (prompt.box, prompt.submit, askbox.enrich, context.meter, limit.reset) has at least one real captured match fixture from a current Claude CLI release; harvested captures are checked for paths, names and secrets before commit.
- asked: 2026-10-21

### R-diagnostics-014 · shipped
The app shows which skills are loaded into context and when each was used, per conversation and per subagent.
- asked: 2026-10-21
- shipped: ad8ac0e0

### R-diagnostics-015 · shipped
Repo health readings work after install and show measured results instead of a module-not-found error; a repo's own engine that cannot load falls back to the desktop's.
- asked: 2026-10-24
- shipped: fe9c0b9c, fddf1cd4

### R-diagnostics-016 · requested
When a connection problem happens, logs are kept ready so the cause can be investigated.
- asked: 2026-10-24

### R-diagnostics-017 · shipped
A CLI version with no fixture proof shows its screen signals as unverified rather than behind, and harvest debt is its own figure that does not reset the per-commit health series on every CLI release.
- asked: 2026-10-30
- shipped: ba0afd09

### R-diagnostics-018 · shipped
The VS Code extension and the web app show the same repo-health data for a repo from one shared source, so the two never drift apart.
- asked: 2026-11-02
- shipped: 5065458f

### R-diagnostics-019 · requested
Every CLI signal and screen reader the host depends on has proof on the installed claude version: a repo fixture, a host capture, or a live good from that version, and every kept capture is either a fixture or has a stated reason it was refused.
- asked: 2026-11-11

### R-diagnostics-020 · shipped
The background link's ups and downs are logged with timestamps on both sides: the host records every notify-link open, close and alert, and the phone app keeps its own link log and sends it to the host on each reconnect.
- asked: 2026-11-15, 2026-11-16
- shipped: 6a0b59e11, a87704502

### R-diagnostics-021 · shipped
The Setup check keeps a check that the claude CLI is installed and signed in.
- asked: 2026-11-16
- shipped: 1986adad9

### R-diagnostics-022 · shipped
The context-weight finding shows the WeightTwin as its evidence.
- asked: 2026-11-16
- shipped: a107bcc47

### R-diagnostics-023 · shipped
A check that only reads files shows no scope line about backends it does not read.
- asked: 2026-11-16
- shipped: 0e0022255

### R-diagnostics-024 · shipped
The signal confirming a prompt reached the composer reports degraded only when prompts really fail to arrive, and reads a multi-line prompt scrolled past the composer on current Claude CLI versions.
- asked: 2026-11-21
- shipped: b345036a6

### R-diagnostics-025 · shipped
The CLI health board reports the conversation-log reader as healthy when it reads correctly on the installed Claude CLI version, including for a session that has had no prompt yet, and flags only real misses.
- asked: 2026-12-01
- shipped: 33657912c


### R-diagnostics-026 · shipped
When the Setup check shows two or more findings whose answer is a prompt for the agent, one button above them hands all of them to ONE session as one prompt (the Send sheet opens; nothing is sent), so a person need not start a session per finding. It counts exactly the findings on screen and says which ones it leaves out.
- asked: 2026-12-07 (phone screenshot of the exposure-watch findings)
- shipped: fb78f4d27
