// Two host-pushed lists that are READ offline: a repo's build commands and the
// schedules.
//
// Both are host state, both were kept in socket-fed React state only, and both
// are looked at almost exclusively when the link is bad — the build sheet is the
// escape hatch for a rate-limited or unreachable desktop, and "what runs
// tonight" is asked from a train. With no socket they rendered EMPTY, and an
// empty list is a claim: the build sheet told a repo with five commands that it
// had none and offered to spend tokens working them out again.
//
// A source check: no host, no daemon, just the invariants that have no other guard.
// (Moved from scripts/e2e-offlinelists.mjs.)
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";

const base = new URL("./", import.meta.url);
const src = (p) => readFileSync(new URL(p, base), "utf8");
const has = (p) => existsSync(new URL(p, base));
/** Every .ts/.tsx under a src/ folder, as one string ("" before it exists). */
const dirSrc = (d) => (has(d)
  ? readdirSync(new URL(d, base), { recursive: true }).filter((f) => /\.tsx?$/.test(f)).sort().map((f) => src(`${d}/${f}`)).join("\n")
  : "");

const check = (cond, label) => test(label, () => assert.ok(cond, label));

const app = src("App.tsx");
const build = src("BuildSheet.tsx");
// The build list's state left App for `features/build/` on the shared SDK
// helpers (`sdk/repoRun.ts` over `sdk/cached.ts`). Each property is asserted
// against the file that now OWNS it — grepping App for a property that moved
// would go green the moment it moved, the opposite of what this is for.
const buildStore = src("features/build/store.ts");
const buildIdx = src("features/build/index.ts");
const buildView = src("features/build/BuildButtonsSheet.tsx");
const repoRun = src("sdk/repoRun.ts");
const cached = src("sdk/cached.ts");
// The schedule list's state is leaving App for `features/schedule/`: its checks
// read App PLUS that folder, so each property is found wherever it lives now —
// and the negative checks see a copy left behind in either.
const schedHome = `${app}\n${dirSrc("features/schedule")}`;
const local = src("localState.ts");
const storage = ["storage.ts", "storage/keysPrefs.ts", "storage/keysWork.ts", "storage/keysView.ts"].map(src).join("\n");

// ── The keys exist, and only in the registry ────────────────────────
check(/snapBuilds:\s*lsKey\("snap\.builds"\)/.test(storage) && /snapSchedules:\s*lsKey\("snap\.schedules"\)/.test(storage),
  "both snapshot keys are declared in storage.ts (the one place a storage key literal may live)");

// ── Seeded from the cache, not from empty ───────────────────────────
// The state initialisers are the whole feature: everything downstream renders
// whatever these hold at first paint, which offline is all it will ever hold.
check(/repoRunStore<BuildConfig, BuildRun>\(\{\s*load:\s*loadBuildsSnap,\s*save:\s*saveBuildsSnap\s*\}\)/.test(buildStore)
  && /const cfgs = cachedList<C>\(io\)/.test(repoRun)
  && /createStore<CachedLists<T>>\(fromSnap\(io\.load\(\)\)\)/.test(cached),
  "the build feature seeds the per-repo build commands from the device cache");
check(/(useState<ScheduleEntry\[\]>\(\(\)\s*=>\s*|createStore<ScheduleEntry\[\]>\()loadSchedulesSnap\(\)\.v\)/.test(schedHome),
  "the schedule list is seeded from the device cache");
check(!/useState<Map<string, BuildConfig\[\]>>\(new Map\(\)\)/.test(app)
  && !/createStore<[^>]*BuildConfig\[\][^>]*>\(new Map\(\)\)/.test(buildStore)
  && !/useState<ScheduleEntry\[\]>\(\[\]\)/.test(schedHome) && !/createStore<ScheduleEntry\[\]>\(\[\]\)/.test(schedHome),
  "…and neither starts empty (the regression that puts the false claim back)");

// ── Written back when the host confirms them ────────────────────────
// A seed with nothing writing to it is a cache that is empty for ever.
check(/"build\.list":[^\n]*builds\.onList\(msg\.repoDir, msg\.builds, msg\.runs\)/.test(buildIdx)
  && /onList\(repoDir, list, rs\) \{\s*cfgs\.put\(repoDir, list\)/.test(repoRun)
  && /io\.save\(repoDir, list\)/.test(cached),
  "`build.list` writes the repo's commands to the cache");
// In App it was one `case` line; in `features/schedule/` the handler calls the
// action that writes — both halves are asserted, so a handler that stopped
// calling it (or an action that stopped saving) fails.
check(/"schedule\.list":?[^\n]*saveSchedulesSnap\(msg\.entries\)/.test(schedHome)
  || (/"schedule\.list": \(msg\) => onScheduleList\(msg\.entries\)/.test(schedHome)
    && /function onScheduleList\(entries: ScheduleEntry\[\]\): void \{[^}]*saveSchedulesSnap\(entries\)/.test(schedHome)),
  "`schedule.list` writes the schedules to the cache");

// ── Each cached list can say how old it is ──────────────────────────
// A cached list that cannot state its age reads as current, and a build command
// deleted at the desk last week then looks exactly like a live one.
// Inline or hoisted into `const listAt` (the schedule-edit handover reads it too).
check(/stamps\.set\(repoDir, at\)/.test(cached)
  && (/listAt=\{cfgs\.at\.get\(dir\) \?\? 0\}/.test(buildView)
    || (/const listAt = cfgs\.at\.get\(dir\) \?\? 0;/.test(buildView) && /listAt=\{listAt\}/.test(buildView))),
  "the build sheet is told when its list was last confirmed");
check(/listAt/.test(build) && /ago\(listAt\)/.test(build), "the build sheet renders that age");

// ── Two different nothings ──────────────────────────────────────────
// "The host says this repo has none" and "this device has never seen this
// repo's list" are different facts, and printing the first for the second is
// the original bug: a repo with five commands, told it had none, on the very
// screen you reach for when the tunnel is down.
check(/builds\.length === 0 && \(online \?/.test(build),
  "the build sheet's empty state branches on whether the host actually said so");
// ── The cache stays bounded, and never caches a transient ───────────
check(/BUILD_SNAP_REPOS/.test(local), "the per-repo build cache is capped");
check(/running: _running/.test(local),
  "the schedule cache drops `running` (a row claiming days later to be running something)");
