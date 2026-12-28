---
name: host
description: "waterplane host daemon (packages/host/src) — START HERE for any host change: the generated map from module to the `host-*` sub-skill holding its rules (core, work, spenders, ledgers, machine), when the answer is `heuristics` or `protocol` instead, and the frame every host task touches: `routes/`, `env.ts`, `main.ts`, `server/`, `acks.ts`, `api.ts`, the persistence rule (`jsonstore.ts`) and the two gates beside the security boundary (`passive.ts`, `confirmgate.ts`). Load BEFORE reading or editing anything under packages/host, then the one sub-skill it names."
---

# waterplane host — router and frame

**Which sub-skill holds a module** (by `tools/skillmap.mjs`; two lines = both).

- `host-core` — agentpoll.ts, agents.ts, answergate.ts, apiretry.ts, askrules.ts, askwatch.ts, authgate.ts, binguard.ts, blockpush.ts, boxes.ts, boxkit.ts, boxread.ts, budgetwatch.ts, builtin.ts, claude-endpoint.ts, claude-local.ts, claude.ts, claudebin.ts, claudemodels.ts, composer.ts, composerrules.ts, convid.ts, core.ts, ctxseries.ts, deliver.ts, deliverknobs.ts, deliverproof.ts, deliverreturn.ts, deliverrun.ts, deliverscreen.ts, delivertypes.ts, derive.ts, drive.ts, echo.ts, endsession.ts, giveuplatch.ts, halt.ts, haltall.ts, health.ts, idlewatch.ts, knobs.ts, launchfiles.ts, limitretry.ts, links.ts, livemode.ts, livesources.ts, loopwatch.ts, netretrycfg.ts, overhead.ts, passive.ts, pluginapi.ts, pluginassets.ts, pluginfiles.ts, pluginloader.ts, pluginregistry.ts, pluginroutes.ts, pluginrpc.ts, pluginstreams.ts, ptydata.ts, ptyenv.ts, record.ts, recoverwrite.ts, rediscover.ts, reopened.ts, resume.ts, roster.ts, screenlog.ts, sessionSearch.ts, sessions.ts, settle.ts, setupcontrib.ts, shell.ts, shells.ts, sidechannel.ts, signinwait.ts, sourceanswer.ts, sourceverbs.ts, timers.ts, tmux.ts, toolloop.ts, turn.ts, types.ts, waitclock.ts, wall.ts, wavegate.ts
- `host-ledgers` — agentclass.ts, agentcountlog.ts, agentlogs.ts, agentmarkers.ts, agentreadings.ts, agentscan.ts, besidespend.ts, billing.ts, billingwire.ts, budget.ts, burnwatch.ts, claudeconfig.ts, convlog.ts, costwindow.ts, ctxagents.ts, ctxcursor.ts, ctxlog.ts, ctxproject.ts, ctxupdate.ts, ctxwindow.ts, localledger.ts, logread.ts, meter.ts, periodspend.ts, pricefetch.ts, pricegap.ts, recentwork.ts, sessionbudget.ts, tokenscan.ts, tokenstats.ts, transcript.ts, transcriptlog.ts, transcriptparse.ts, transcriptscreen.ts, transcriptturns.ts, turnagents.ts, turnlog.ts, usage.ts, usagelog.ts, usagerecord.ts, usagesourcelog.ts, usagesources.ts
- `host-machine` — agentwatch.ts, alwayson.ts, androidenv.ts, apkcheck.ts, apnspush.ts, appready.ts, artifacts.ts, attentionstore.ts, autopull.ts, branchrules.ts, builds.ts, buildscan.ts, buildversions.ts, collect.ts, compactsettings.ts, compliance.ts, confirmgate.ts, contextlimits.ts, decisionlog.ts, dictate.ts, dictatechoice.ts, dictatesetup.ts, discover.ts, diskwatch.ts, doctor.ts, doctorclaude.ts, doctormac.ts, doctorproc.ts, doctorwsl.ts, efficiencywrite.ts, eraseen.ts, exposure.ts, exposurepush.ts, exposurerun.ts, exposurewatch.ts, files.ts, git.ts, gitfetchfail.ts, gitlog.ts, gitnotify.ts, healthwatch.ts, host.ts, hostclip.ts, hoststore.ts, httpio.ts, landedbase.ts, linkback.ts, linklog.ts, localcallers.ts, localcistatus.ts, localrt.ts, localusage.ts, net.ts, netstats.ts, newproject.ts, notifyprefs.ts, notifytypes.ts, ocrlocal.ts, optins.ts, prepushcheck.ts, prmergestore.ts, protectmain.ts, prpush.ts, prs.ts, ptycap.ts, pushlanded.ts, pushprogress.ts, pushreach.ts, pushsend.ts, pushverdict.ts, reachguard.ts, reachguardscript.ts, readers.ts, repohealth.ts, repohealthapproval.ts, repohealthscopes.ts, reponames.ts, repos.ts, reposkill.ts, reposkilltext.ts, secrets.ts, sentlog.ts, settings.ts, setupprefs.ts, setupshare.ts, setupwatch.ts, signkey.ts, slash.ts, speedtest.ts, stateignore.ts, store.ts, sysstat.ts, tailnetpeers.ts, tailscaleguard.ts, thumbs.ts, toolchain.ts, transportsurvey.ts, tree.ts, uistats.ts, update.ts, webbundle.ts, webpush.ts, wincpu.ts, workspace.ts, workspacebackend.ts, workspacedefault.ts, workspacegit.ts, workspacemake.ts, workspacepromote.ts, workspacetopic.ts, worktreeleftover.ts, worktreeowner.ts
- `host-spenders` — assess.ts, changebrief.ts, clismoke.ts, commitmsg.ts, explainjob.ts, hassapply.ts, hassexec.ts, hassinput.ts, hassrun.ts, hassstore.ts, naming.ts, pluginask.ts, probe.ts, prompts.ts, review.ts, sidecar.ts, sidecarclaude.ts, sidecarlocal.ts, sidecarname.ts, sidecaropenai.ts, sidecarprobe.ts, sidecarroute.ts, sidecarstream.ts, sidecartasks.ts, sidecartrust.ts, themeoverlay.ts
- `host-work` — adapters.ts, agentbuild.ts, agentexposure.ts, agentfanout.ts, agentfollowup.ts, agentintents.ts, agentpeer.ts, apijobs.ts, apiweekburn.ts, archive.ts, archivesearch.ts, backlog.ts, backlogcore.ts, backlogedits.ts, backlogfinished.ts, backlogfollowup.ts, backlogknobs.ts, backlogsessions.ts, backlogstore.ts, backlogtitles.ts, backlogwording.ts, bookmarks.ts, clock.ts, contract.ts, convfork.ts, disk.ts, fanout.ts, fanoutlead.ts, fire.ts, jobs.ts, ladder.ts, localslot.ts, manager.ts, onboard.ts, onboardroutes.ts, personlink.ts, promptby.ts, requeue.ts, slowjobs.ts, store.ts, watch.ts, weekburn.ts, workassess.ts, workbacklog.ts, workbuild.ts, workintent.ts, workschedule.ts, write.ts
- `heuristics` — prompt.ts, question.ts, askbox.ts, login.ts, shelllinks.ts, limit.ts, limitlog.ts, clihealth.ts, context.ts, permmode.ts, keyhints.ts, limitretry.ts, spendwall.ts, planbox.ts, clisuggest.ts, netlog.ts, headlessauth.ts, promptbase.ts, promptmerge.ts, promptnav.ts, clifixtures.ts, render.ts

**By symptom**:

- prompt unconfirmed, or twice → `host-core` (`deliver.ts`, `settle.ts`)
- deferred work late or twice → `host-work`
- daemon spent money → `host-spenders`
- token, context, cost or limit figure wrong → `host-ledgers`
- CLI screen misread → `heuristics`
- uploads, builds, screenshots, dictation → `host-machine`
- the wire, an ackId, a new message type, tmux (`tmuxreq.ts`, `tmuxscroll.ts`, `termqueries.ts`), `opendeliveries.ts` → `protocol`
- a plugin answered a box → `host-core`

**Splitting `sessions.ts`, `intents/manager.ts`, `main.ts`, `deliver.ts`:** load `refactoring`; cut: [host-architecture.md](../../../docs/notes/host-architecture.md).

**The security boundary is CLAUDE.md, not a skill** (`origin.ts`, `auth.ts`, `paths.ts`, `scaffold.ts`, the containment guards). Companions (`deviceledger.ts`, `lanid.ts`, `authroutes.ts`, `ratelimit.ts`, `loginguard.ts`, `bindguard.ts`, `pair.ts`, `pairpake.ts`, `lantls.ts`, `lanca.ts`, `x509.ts`, `der.ts`, `updatekey.ts`) are in
[protocol-and-security.md](../../../docs/notes/protocol-and-security.md). Two gates bite route edits: `passive.ts` is the default-deny allowlist (`passiveAllows`) for a passive token: a new route is REFUSED until added there; `confirmgate.ts` is the server half of "the second tap IS the consent" (`CONFIRM_GATED_FIXES`, `/api/onboard`,
`PUT /api/askrules`) — every consent route uses it.

**The frame every host task touches:**

- `routes/` — the client-message table, keyed by `t` (`session`, `work/`, `system`).
  `durable: true` wraps the handler in `durableOp`; `contain: "cwd"` resolves the client's directory
  through `containRepoDir` first. **An unknown `t` is ignored, never thrown**.
- `env.ts` — `ROOT` + the three `.env` loads, **`main.ts`'s FIRST import** so every `WATERPLANE_*`
  knob a module reads at import sees the files; the merge is `envfiles.ts`: the shell beats every
  file, a later file an earlier. Never import a host module
  ahead of it in `main.ts`, and keep its own imports env-free. `rootchoice.ts`: root precedence env > `root.json` > auto, read ONCE at boot, env-free; `root.json` lives in the config dir (never `.env`/state dir); only `AuthManager.canManage` (loopback + Tailscale) writes it; `branddirs.ts` alone spells legacy dir names.
- `main.ts` — entry point: boot-order constructions, `ctx` assignments, `handleClientMessage`, `main()`; exports nothing.
- `server/` (`ctx.ts`, `clients.ts`, `intentDeps.ts`, `intentEvents.ts`, `billingwire.ts`, `scan.ts`, `deliveries.ts`, `wsops.ts`, `liveness.ts`, `sessionEvents.ts`, `http.ts`, `shutdown.ts`, `firstapp.ts`, `ctxseal.ts`, `clismoke.ts`, `plugins.ts`, `bgrelay.ts`, `bind.ts`, `listen.ts`, `preflight.ts`) — `main.ts`'s pieces, factories over `ServerCtx`
  (`ctx.ts`, types only). A factory reads `ctx.<x>` at CALL time, never destructures it at
  construction, and registers nothing at import; `main.ts` sets each member after its
  definition. **`containRepoDir()` (`wsops.ts`) is the ONE gate on a
  client-named directory** — inside `ROOT` or a discovered worktree, else refuse, never guess.
  `durableOp()` = at-most-once per ackId; **thrown ⇒ not remembered, `ok:false` ⇒ remembered**.
  `shutdown.ts`'s flush ORDER is behaviour, pinned by `hostpins`. `firstapp.ts` runs AFTER
  `intents.start()` (a job resumes into a running store), never under `DOCTOR`.
  `deliveries.ts`' `startPrompt` re-queues only a provably-`retry` failure.
- `acks.ts` — the ackId ledger: persisted, TTL 45 min, flushed on SIGTERM.
- `slot.ts` — the ONE place a module-level mutable singleton lives. Helpers: `proc.ts`, `pathx.ts` (PATH scan). `restartnote.ts` says who sends the next SIGTERM and why; `wirerecord.ts` is record mode (`WATERPLANE_WIRE_RECORD`).
- `jsonstore.ts` — save with `writeJsonAtomic` (tmp, fsync, rename, mode before bytes), load with `readJsonGuarded`: a corrupt or unreadable file moves to `<name>.corrupt-<ts>`, never overwritten; no raw parse in a saving file, no `writeFileSync`. Bytes to an fd: `writeAll` (`writeall.ts`), never a bare `writeSync`.
- `cli/` — selfupdate runs by explicit command only, `statesnap.ts` is taken by `update` before it switches versions and restored by `--rollback` (a newer host may have converted the stores), `releasesig.ts` is pinned to `deploy/release-pubkey.pem` ⇒ [distribution.md](../../../docs/notes/distribution.md).
- `api.ts` — the HTTP frame: CORS reflection, preflight, dispatch over `routes/apiroutes.ts`'s one
  table. A route is `route(method, pattern, handler)` in a domain table (`routes/apisystem.ts`,
  `apihost.ts`, `apisession.ts`, `apistats.ts`, `apirepofiles.ts` + `apirepowork.ts` under the
  `/api/repos/:id/*` scope; helpers `apiio.ts`, matcher `apitable.ts`). A handler returns
  `false` for "not mine"; first match wins; HTTP tables also take MOUNT entries (`peers/routes`, `peers/agentpeer`, `agent*`, `onboardroutes`) and `/api/plugin/:id/*`; a new route is a line in
  `host/test/apiroutes.test.mjs`. Outside `routes/`, only `api.ts` and `main.ts` (`dispatch`) import it.
  Artifact GET ranges: `host-machine` (`files.ts`).
