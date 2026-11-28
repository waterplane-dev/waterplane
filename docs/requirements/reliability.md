# reliability

### R-reliability-001 · shipped
Typed text, annotated images, and prompts are not lost during errors, timeouts, or send/connectivity failures.
- shipped: 664187d, f479df9

### R-reliability-002 · shipped
Timeout errors do not navigate to white or blank pages; app remains usable.
- shipped: 664187d4

### R-reliability-003 · shipped
UI (question box, answer box) remains stable without flickering during send attempts and reconnection; stale dialogs/question cards no longer redraw or block console visibility.
- shipped: 4b18afc

### R-reliability-004 · shipped
Commands can be submitted consistently without the system resetting, blocking, or becoming unresponsive.
- shipped: fe18ee6

### R-reliability-005 · shipped
Sends are delivered to the server immediately, with the server handling retries for failed sends.
- shipped: fe18ee6, 469c983

### R-reliability-006 · shipped
Error screen displays a retry button.
- asked: 2026-09-24
- shipped: 664187d

### R-reliability-007 · shipped
PTY processes are freed when a preflight check completes, without being kept open.
- asked: 2026-09-25
- shipped: 071595d

### R-reliability-008 · shipped
CLI sessions do not exit unexpectedly.
- asked: 2026-09-30
- shipped: 305e0fc

### R-reliability-009 · requested
Waterplane works robustly and reliably for other open source users who clone and run it.
- asked: 2026-10-04, 2026-10-05

### R-reliability-010 · shipped
Messages between phone and host are delivered at most once, tracked in an ack ledger so nothing is applied twice.
- asked: 2026-10-04
- shipped: 664187d

### R-reliability-011 · requested
The app holds up under load and the full test suite passes.
- asked: 2026-10-08

### R-reliability-012 · requested
The project passes a security review with no unaddressed high-impact issues.
- asked: 2026-10-08

### R-reliability-013 · shipped
waterplane keeps running on the Mac and comes back up on its own after a crash.
- asked: 2026-10-15
- shipped: 009dff3

### R-reliability-014 · shipped
An intent blocked for a reason the phone does not know shows a readable fallback sentence, never the word 'undefined'.
- asked: 2026-10-30
- shipped: 57c5dff7

### R-reliability-015 · shipped
Sessions stuck on errors (sign-in required, network send error, token limit) are handled by one generic recovery mechanism shared by all causes, and temporary technical errors retry automatically without user action.
- asked: 2026-11-02
- shipped: 0b84920e, a16bedbf, 59fead43

### R-reliability-016 · shipped
Host ready-waits, prompt asks and prompt delivery share one injected wait clock, so timed waits behave the same everywhere and run in virtual time under test.
- asked: 2026-11-13
- shipped: 4e73af3bd, 341fdb1ce

### R-reliability-017 · shipped
A write the disk takes only part of is never taken for a whole one. The browser certificate is complete or the command says it failed and the folder is as it was; the update lock holds a full process id or does not exist, so one still being written reads as another update and never as a dead one, and one its holder has let go never refuses an update for longer than a minute; a wire recording keeps whole lines only and stops out loud at the first it cannot write, and never cuts a line another host wrote to the same file.
- asked: 2026-11-25, 2026-11-25 (the review's lows)
- shipped: 095f652eb, 52fe4403c
### R-reliability-018 · shipped
Screens remove the event listeners and timers they add when they are cleaned up, so reopening a screen never stacks duplicates, and a repository check fails on one added in an effect without a matching cleanup.
- asked: 2026-11-26
- shipped: 14e703cee

