# integrations

### R-integrations-001 · shipped
The desktop reads the local Ollama runner passively (throughput, time, memory per model) and shows it in the local runner usage view.
- asked: 2026-09-18
- shipped: 3a6b9322

### R-integrations-002 · shipped
The opencode usage view groups usage by provider, each in its own unit (Copilot per prompt, local runners by answer time, APIs by token), never as one mixed token total.
- asked: 2026-09-26
- shipped: d6f0e8f9

### R-integrations-003 · shipped
Fixes to the local Copilot reader apply to both waterplane and the VS Code extension from one shared implementation.
- asked: 2026-10-21
- shipped: 6d01e574

### R-integrations-004 · requested
Non-Claude backends reach the same level of integration and support as Claude, Copilot first, then Gemini CLI, while Claude's behaviour stays byte-identical and heuristic readings that cannot be determined show as absent, never a wrong number.
- asked: 2026-10-21, 2026-10-22, 2026-10-23

### R-integrations-005 · shipped
The repo skill text uses the live API address of the running host instead of a hardcoded port.
- asked: 2026-10-27
- shipped: 0322545d


### R-integrations-006 · shipped
VS Code shows the same findings as a tree and a tab; a remedy copies or types its prompt and never sends.
- asked: 2026-11-16 (owner, setup check plan PLAN.md §8)
- shipped: setup check plan 2026-11-16; tests: packages/vscode/test/findings.test.mjs

### R-integrations-007 · shipped
The VS Code extension opens the waterplane app in an editor tab, framed from the desktop already running on this machine: the same app, never a second UI. It starts no desktop, is refused in remote windows and says why when nothing answers; VS Code may frame the app only when it is served from this desktop's unproxied loopback. Links open in the browser after VS Code's own question, and text shown in the tab can be copied to the clipboard.
- asked: 2026-11-24 (owner: "do the copyText cleanup first, then build the tab"), 2026-11-24, 2026-11-25
- shipped: 2026-11-24; tests: packages/vscode/test/apptab.test.mjs, packages/web/src/vscodeShell.test.mjs

### R-integrations-008 · shipped
The VS Code extension's sidebar opens the waterplane app from a named row, the first one, and not from an unlabelled icon in the view's title.
- asked: 2026-11-25 (owner, with the sidebar's screenshot: "i can not see any new functionality")
- shipped: 2026-11-25; test: packages/vscode/test/apptab.test.mjs
### R-integrations-009 · requested
Voice input works inside the VS Code extension, as the microphone input of other coding extensions does; where the microphone cannot be used, a tap says so.
- asked: 2026-11-24

### R-integrations-010 · shipped
In the VS Code extension the app is always the desktop (wide) layout, never the phone one, however narrow its tab is.
- asked: 2026-11-27 (owner: "the vscode work does not need to handle phone layout - this is for desktop users")
- shipped: 2026-11-27; test: packages/web/src/core/layout/layout.test.mjs


### R-integrations-011 · shipped
Until the owner is happy with it, the VS Code extension's app tab is a preview that is off by default: there is no "Open waterplane" row or palette entry, the command opens nothing, and the listing does not advertise it. The `waterplane.appTab` setting turns it on.
- asked: 2026-11-28 (owner: "can we disable our new features until im happy with it and run a full release train with the old limited functionality?")
- shipped: 2026-11-28; test: packages/vscode/test/apptab.test.mjs, packages/vscode/test/integration/suite.cjs
