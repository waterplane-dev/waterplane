# ci-cd

### R-ci-cd-001 · shipped
GitHub Actions are disabled and CI/CD runs locally instead.
- shipped: c74402f

### R-ci-cd-002 · requested
The circled build entry triggers a new OTA deliverable build.
- asked: 2026-10-03

### R-ci-cd-003 · shipped
Releases and pushes are blocked while npm packages (including dev dependencies and the app shell) have open high or critical vulnerabilities, and supply-chain safeguards check packages before publishing.
- asked: 2026-10-07
- shipped: 6be88da

### R-ci-cd-004 · requested
A full test sweep runs again after each version increase, before release.
- asked: 2026-10-07

### R-ci-cd-005 · requested
Push guards finish quickly while still verifying the change thoroughly before it is pushed.
- asked: 2026-10-08, 2026-10-09

### R-ci-cd-006 · shipped
The npm package is published with a provenance attestation via npm trusted publishing, with no long-lived npm token, from the npm-publish.yml workflow in the public repo; the workflow is live in .github/workflows and guarded to run only there.
- asked: 2026-10-09, 2026-10-10, 2026-10-18, 2026-10-19
- shipped: a6bdfe33

### R-ci-cd-007 · shipped
The pre-push check passes in full, including the web typecheck, the e2e suite and the android-hello template Gradle build without timing out beside other scripts, so pushing main to origin/main succeeds, also from the phone's git screen.
- asked: 2026-10-12, 2026-10-17, 2026-10-17, 2026-10-18, 2026-10-18, 2026-10-19
- shipped: 9e095de1

### R-ci-cd-008 · shipped
A script reports when screen fixtures are out of date with the CLI screens they capture.
- asked: 2026-10-16
- shipped: 9156e413

### R-ci-cd-009 · shipped
Public-tree code never names the experimental vault extension (not shipped by default), so the pre-push check passes and the push goes through.
- asked: 2026-10-16
- shipped: 1ae14bba

### R-ci-cd-010 · shipped
Test runs leave no temp directories behind.
- asked: 2026-10-17
- shipped: ff45e7a

### R-ci-cd-011 · shipped
An end-to-end script that fails under load but passes when re-run alone is reported as a load flake and does not block a push; scripts run with no locale, like the launchd service.
- asked: 2026-10-20
- shipped: bfd51b60, 3759768a, 8a2b94d6

### R-ci-cd-012 · shipped
Only one full test suite runs per machine at a time, so two sessions never run the gate on the same code at once.
- asked: 2026-10-20
- shipped: 3759768a

### R-ci-cd-013 · shipped
The pre-push gate runs once per code version and identical code reuses the result; when a branch's code changes, a newer run cancels the older one.
- asked: 2026-10-20
- shipped: 3759768a (the gate itself is ~/.local-ci/prelude.sh, outside this repo: tree-hash cache + newer push supersedes)

### R-ci-cd-014 · shipped
A build card links to its last run, opening the Build sheet with that run unfolded.
- asked: 2026-10-25
- shipped: 18a1e09c

### R-ci-cd-015 · shipped
Every data-hint in the UI names a hint that exists in the hint catalog, so the pre-push e2e suite passes and pushes are not blocked.
- asked: 2026-10-25
- shipped: 4d930308

### R-ci-cd-016 · shipped
Public repos' GitHub Actions workflows default to read-only token permissions with write access granted per job only where needed.
- asked: 2026-10-26
- shipped: 15c0ea03

### R-ci-cd-017 · requested
Every workflow in the public repos pins each action to a commit SHA, every downloaded install script is pinned by hash, and Dependabot keeps those pins current; public repos with dependency manifests have a Dependabot config.
- asked: 2026-10-26, 2026-10-29

### R-ci-cd-018 · shipped
The pre-push gate ends by listing the test files still flaky, so flaky tests that needed a retry stay visible without blocking the push.
- asked: 2026-10-27
- shipped: f9f6a7f0

### R-ci-cd-019 · shipped
The e2e smoke and LAN tests start their own host on a free port and pass reliably.
- asked: 2026-10-28
- shipped: f6734c55

### R-ci-cd-020 · shipped
The build sheet shows a fire's note before any run is listed, shows the desktop's refusal reason when a build is refused, never guesses a run, and a receipt naming no run says so instead of spinning.
- asked: 2026-10-30
- shipped: 4b9825e9, 4b90e29e, ab083add, e828f7aa

### R-ci-cd-021 · shipped
The release train rebuilds and pushes the static demo at waterplane.dev/demo by default, so the public demo shows the current look.
- asked: 2026-11-20
- shipped: 7b27d2cf9

### R-ci-cd-022 · shipped
The build fails when a module bundled into the VS Code extension imports code it cannot carry, such as node-only code.
- asked: 2026-11-22
- shipped: 588c3265e

### R-ci-cd-023 · shipped
Every repository guard check fails when a path in its hand-maintained list no longer matches any file, so a guard cannot silently stop firing.
- asked: 2026-11-26
- shipped: 2f121e618

