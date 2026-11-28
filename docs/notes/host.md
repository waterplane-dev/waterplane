# Architecture & host module map — index

_Full rationale split out of CLAUDE.md. Index: [docs/notes/README.md](README.md). This file was ~870 KB; it is now one file per area of the host, named for the `host-*` skill that owns the code (plus `frame`, `screen` and `shared`). Text moved verbatim._

## Area files

- [host/frame.md](host/frame.md) — routes, `main.ts`, `api.ts`, env and the server factories, the auth boundary, paths, the host module map and the CLAUDE.md entries in full (203767 bytes)
- [host/core.md](host/core.md) — a live session: backends, `deliver.ts`, settle, screenlog, agents, background shells, `recover/`, halt, ask rules, the `sessions/` slices (157628 bytes)
- [host/screen.md](host/screen.md) — what is read off the rendered claude screen: choice boxes, limit and spend walls, the permission mode, key hints, the CLI health record (51026 bytes)
- [host/work.md](host/work.md) — durable work: backlog, `intents/` and the rung ladder, scheduling, peers, fan-out, assessment readings, pre-push check (175174 bytes)
- [host/spenders.md](host/spenders.md) — every unattended model call: `sidecar.ts`, review, `assess.ts`, naming, commit messages, Explain, prompt overrides, the lookup probe (69052 bytes)
- [host/ledgers.md](host/ledgers.md) — what this desktop counts on disk: context, tokens, cost, budgets, billing, usage sources, the API retry (83890 bytes)
- [host/machine.md](host/machine.md) — the machine the phone drives: files, builds, telemetry, dictation, repo health, setup checks, context weight, worktrees, PR mode (95786 bytes)
- [host/shared.md](host/shared.md) — `packages/shared` modules and their measurements: wire, hosts, pairing, intent, pricing, period, session cost, block (38995 bytes)

## Old anchors

Every heading that moved and was linked, old `host.md#anchor` → new place. Written so an old deep link can be found.

- `#sessions-slices--the-per-slice-ownership-inventory` → [host/core.md#sessions-slices--the-per-slice-ownership-inventory](host/core.md#sessions-slices--the-per-slice-ownership-inventory)
- `#nametab--the-four-words-a-session-tab-wears` → [host/spenders.md#nametab--the-four-words-a-session-tab-wears](host/spenders.md#nametab--the-four-words-a-session-tab-wears)
- `#sessionsnamenow--naming-a-conversation-because-somebody-asked` → [host/spenders.md#sessionsnamenow--naming-a-conversation-because-somebody-asked](host/spenders.md#sessionsnamenow--naming-a-conversation-because-somebody-asked)
- `#deliverts` → [host/core.md#deliverts](host/core.md#deliverts)
- `#shellsts--the-full-discriminator-and-kill-walk-through` → [host/core.md#shellsts--the-full-discriminator-and-kill-walk-through](host/core.md#shellsts--the-full-discriminator-and-kill-walk-through)
- `#recover--the-recovery-primitives` → [host/core.md#recover--the-recovery-primitives](host/core.md#recover--the-recovery-primitives)
- `#sessionbudgetts--a-sessions-own-budget` → [host/ledgers.md#sessionbudgetts--a-sessions-own-budget](host/ledgers.md#sessionbudgetts--a-sessions-own-budget)
- `#a-weekly-wall-gave-up-the-same-afternoon-it-started` → [host/work.md#a-weekly-wall-gave-up-the-same-afternoon-it-started](host/work.md#a-weekly-wall-gave-up-the-same-afternoon-it-started)
- `#askrulests-host--shared--ask-rules-a-box-before-an-irreversible-command` → [host/core.md#askrulests-host--shared--ask-rules-a-box-before-an-irreversible-command](host/core.md#askrulests-host--shared--ask-rules-a-box-before-an-irreversible-command)
- `#the-side-channel-and-the-one-answer-dispatcher-wp1b` → [host/core.md#the-side-channel-and-the-one-answer-dispatcher-wp1b](host/core.md#the-side-channel-and-the-one-answer-dispatcher-wp1b)
- `#moved-out-of-skill-host-ledgers-2026-10-17` → [host/ledgers.md#moved-out-of-skill-host-ledgers-2026-10-17](host/ledgers.md#moved-out-of-skill-host-ledgers-2026-10-17)
- `#moved-out-of-skill-host-machine-2026-10-17` → [host/machine.md#moved-out-of-skill-host-machine-2026-10-17](host/machine.md#moved-out-of-skill-host-machine-2026-10-17)
- `#the-health-score-kept-current-by-healthwatchts` → [host/machine.md#the-health-score-kept-current-by-healthwatchts](host/machine.md#the-health-score-kept-current-by-healthwatchts)
- `#promptsts--customising-the-unattended-prompts-without-editing-core` → [host/spenders.md#promptsts--customising-the-unattended-prompts-without-editing-core](host/spenders.md#promptsts--customising-the-unattended-prompts-without-editing-core)
- `#the-slot-check--sharedintentslotts-and-the-assessments-conflictsplit` → [host/work.md#the-slot-check--sharedintentslotts-and-the-assessments-conflictsplit](host/work.md#the-slot-check--sharedintentslotts-and-the-assessments-conflictsplit)
- `#moved-out-of-skill-host-work-2026-10-17` → [host/work.md#moved-out-of-skill-host-work-2026-10-17](host/work.md#moved-out-of-skill-host-work-2026-10-17)
- `#peers--delegating-a-job-to-another-waterplane-host` → [host/work.md#peers--delegating-a-job-to-another-waterplane-host](host/work.md#peers--delegating-a-job-to-another-waterplane-host)
- `#the-local-model-gate--rung-455-localmodel` → [host/work.md#the-local-model-gate--rung-455-localmodel](host/work.md#the-local-model-gate--rung-455-localmodel)
- `#packagesshared` → [host/shared.md#packagesshared](host/shared.md#packagesshared)
- `#moved-out-of-skill-shared-2026-10-17` → [host/shared.md#moved-out-of-skill-shared-2026-10-17](host/shared.md#moved-out-of-skill-shared-2026-10-17)
- `#what-a-lift-leaves-behind-after-the-reset--leftoverof-and-the-leftover-ceiling` → [host/work.md#what-a-lift-leaves-behind-after-the-reset--leftoverof-and-the-leftover-ceiling](host/work.md#what-a-lift-leaves-behind-after-the-reset--leftoverof-and-the-leftover-ceiling)
- `#repohealthts-and-repohealthreadts-in-shared--one-subject-two-failure-modes` → [host/machine.md#repohealthts-and-repohealthreadts-in-shared--one-subject-two-failure-modes](host/machine.md#repohealthts-and-repohealthreadts-in-shared--one-subject-two-failure-modes)
- `#what-every-turn-carries--measured-per-session` → [host/machine.md#what-every-turn-carries--measured-per-session](host/machine.md#what-every-turn-carries--measured-per-session)
- `#modules-claudemd-links-here-for-and-this-file-never-covered` → [host/frame.md#modules-claudemd-links-here-for-and-this-file-never-covered](host/frame.md#modules-claudemd-links-here-for-and-this-file-never-covered)
- `#agent-readings--agentreadingsts-agentscants-agentclassts` → [host/work.md#agent-readings--agentreadingsts-agentscants-agentclassts](host/work.md#agent-readings--agentreadingsts-agentscants-agentclassts)
- `#claudemd-entries-in-full` → [host/frame.md#claudemd-entries-in-full](host/frame.md#claudemd-entries-in-full)
- `#themeoverlayts--a-forks-look-and-name-config-dirthemejson` → [host/frame.md#themeoverlayts--a-forks-look-and-name-config-dirthemejson](host/frame.md#themeoverlayts--a-forks-look-and-name-config-dirthemejson)
- `#smart-pick--removed-2026-10-16` → [host/spenders.md#smart-pick--removed-2026-10-16](host/spenders.md#smart-pick--removed-2026-10-16)
- `#context-weight--what-a-repo-costs-to-have-open` → [host/machine.md#context-weight--what-a-repo-costs-to-have-open](host/machine.md#context-weight--what-a-repo-costs-to-have-open)
- `#ctxwindowts` → [host/ledgers.md#ctxwindowts](host/ledgers.md#ctxwindowts)
- `#ctxlogts` → [host/ledgers.md#ctxlogts](host/ledgers.md#ctxlogts)
- `#tokenstatsts` → [host/ledgers.md#tokenstatsts](host/ledgers.md#tokenstatsts)
- `#costwindowts` → [host/ledgers.md#costwindowts](host/ledgers.md#costwindowts)
- `#the-per-session-stores-and-the-sweep-that-bounds-them` → [host/core.md#the-per-session-stores-and-the-sweep-that-bounds-them](host/core.md#the-per-session-stores-and-the-sweep-that-bounds-them)
- `#a-clock-may-name-a-session-because-the-conversation-outlives-it` → [host/work.md#a-clock-may-name-a-session-because-the-conversation-outlives-it](host/work.md#a-clock-may-name-a-session-because-the-conversation-outlives-it)
- `#putting-a-failed-row-back-in-the-queue` → [host/work.md#putting-a-failed-row-back-in-the-queue](host/work.md#putting-a-failed-row-back-in-the-queue)
