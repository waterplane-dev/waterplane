/** A repo or worktree: its git state, its setup verdict, and the CLI install behind it. */
import type { ContextLimitsView } from "../contextweight.js";
import type { RepoHealthIndex } from "../healthindex.js";
import type { RepoInstructionsDoc } from "./alwayson.js";
import { isWatchCheck, type ExposureTriage } from "../exposure.js";
import type { BranchRules } from "../branchmode.js";

/**
 * How this desktop's `claude` got onto the PATH, which is the ONLY thing that
 * decides what the update button may run. Read off the resolved binary path,
 * never configured: an install route people can mistype is an upgrade command
 * aimed at a package manager that does not own the binary.
 *
 * `unknown` is a real answer and the button REFUSES on it, rather than guessing
 * a manager and reporting its complaint as the CLI's.
 */
export type InstallRoute = "brew" | "npm" | "native" | "unknown";

/** Status of the host's `claude-code` install — used by the in-app update banner. */
export interface UpdateInfo {
  /** True when an update is available — from the install route's index OR the CLI's own nag banner. */
  available: boolean;
  /** Which signal raised `available`: the route's own index, or the CLI banner (registry ahead of it). */
  source?: "brew" | "npm" | "cli";
  /** How the binary was installed — decides the upgrade command. Absent until first probed. */
  route?: InstallRoute;
  /** The upgrade command this route would run, as a person reads it ("brew upgrade --cask …").
   *  The phone PRINTS this on the button instead of re-deriving it: two derivations of
   *  "which package manager owns claude" is one of them being wrong on somebody's desktop. */
  applyLabel?: string;
  /** Resolved path of the binary the host spawns (best-effort) — what `route` was read off. */
  binPath?: string;
  /** Installed version (best-effort). */
  current?: string;
  /** Latest version the route's index offers, or the version the CLI nag named (best-effort). */
  latest?: string;
  /** True while an upgrade is in flight. */
  running: boolean;
  /** ms since epoch of last poll. */
  lastChecked?: number;
  /** Last poll/apply error string, if any. */
  lastError?: string;
  /** Outcome of the most recent upgrade invocation. */
  lastResult?: { ok: boolean; message: string; at: number };
  /** Tail of the upgrade's stdout/stderr (live while running, retained briefly after). */
  log?: string[];
}

/** Git review types (Tier 3). */
export interface GitFile {
  path: string;
  code: string;
  staged: boolean;
  from?: string;
}

export interface GitStatus {
  branch: string;
  upstream?: string;
  ahead: number;
  behind: number;
  /** When this worktree last fetched (FETCH_HEAD's mtime, epoch ms) — how old `behind` is: git
   *  counts against the remote-tracking ref, which only a fetch moves, so a repo nobody fetched
   *  for a month read ↓0 while 30 commits waited (2026-11-03). ABSENT = never fetched from this
   *  worktree, no upstream, or an older host. The phone cuts staleness off THIS, never off `behind`. */
  fetchedAt?: number;
  files: GitFile[];
  clean: boolean;
  /** What the remote's own rules demand of the default branch. ABSENT = direct
   *  or unknown (no gh, no auth, non-GitHub, not read yet) — behave as direct. */
  branchRules?: BranchRules;
}

/** One commit as the history view lists it. `at` is the author date, epoch ms. */
export interface GitCommit {
  sha: string;
  short: string;
  author: string;
  at: number;
  subject: string;
  /** Outgoing commits only: what the pre-push checks last said about exactly this commit. */
  check?: GitCheck;
}

/** One file a commit changed (`git show --name-status`, first parent for a merge). `status` is git's
 *  letter: A added, M modified, D deleted, R renamed (`from` = old path), C copied, T type change. */
export interface GitCommitFile {
  path: string;
  status: string;
  from?: string;
}

/** A tapped commit: message + stat, and the files it changed. `files` absent = the list could not
 *  be read (the row draws the body alone); `[]` = the commit changed no file. */
export interface GitShow {
  body: string;
  files?: GitCommitFile[];
}

/** One run of the pre-push hook over one commit (host `prepushcheck.ts`). Information only: the
 *  real push still runs the hook. */
export interface GitCheck {
  ok: boolean;
  at: number;
}

/**
 * The branch's commits against its upstream, in three disjoint lists:
 * `incoming` is on the upstream and not here (what a pull brings), `outgoing`
 * is here and not on the upstream (what a push sends), `shared` is the recent
 * history both have. `incoming` is only as fresh as the desktop's last fetch —
 * `fetchedAt` says when that was, ABSENT when the desktop cannot tell.
 * No upstream ⇒ `upstream` absent, both directions empty, `shared` is the
 * branch's own recent history. Each list is capped; `*Total` is the real count.
 */
export interface GitLog {
  branch: string;
  upstream?: string;
  incoming: GitCommit[];
  incomingTotal: number;
  outgoing: GitCommit[];
  outgoingTotal: number;
  shared: GitCommit[];
  fetchedAt?: number;
  /** There is a pre-push hook to run; absent = none. `testsCommit`: it tests the commit it is
   *  given, so any outgoing commit can be checked and pushed up to. Otherwise it tests the working
   *  tree and only the newest commit can be checked. */
  prePush?: { testsCommit: boolean };
}

/**
 * The push the desktop is running (or last ran) in one worktree. A push runs
 * the repo's pre-push hook — the full local CI here, tens of minutes — so it
 * is a job on the host that the phone starts and then asks after, never one
 * request held open across it.
 */
export interface GitPushState {
  running: boolean;
  /** Epoch ms the push started. */
  startedAt: number;
  /** Present once it ended: what `git push` said. */
  result?: { ok: boolean; output?: string; error?: string; finishedAt: number };
  /** What the push has printed so far — absent from a host that does not stream it. */
  progress?: GitPushProgress;
  /** This job runs the hook alone and pushes nothing. */
  check?: boolean;
}

/**
 * A push's output as it streams, read by the host (`pushprogress.ts`): the
 * local-CI hook's steps, the e2e runner's count, and the last few lines.
 * `steps` is empty for a hook whose format the host does not know — the tail
 * is still there.
 */
export interface GitPushProgress {
  steps: { name: string; state: "running" | "ok" | "failed" | "skipped" | "done"; secs?: number; why?: string }[];
  /** e2e scripts finished (and of those failed) of the total the runner announced. */
  e2e?: { done: number; failed: number; total: number };
  /** The latest lines printed, colour codes out, oldest first. */
  tail: string[];
}

export interface GitBranch {
  name: string;
  current: boolean;
  upstream?: string;
  /** Checked out in a different worktree — can't switch to it from here. */
  inUseElsewhere: boolean;
}

/** One topic folder of a workspace, newest first (`GET /api/workspace/topics` answers `{ topics }` of these). */
export interface WorkspaceTopic { name: string; mtime: number; outboxCount: number }

/** The answer of "Make it a repo" (`POST /api/workspace/promote`): the new repo's folder and id, and what the workspace kept. */
export interface PromoteResult { path?: string; name?: string; id?: string; keptInWorkspaceHistory?: boolean; warning?: string; error?: string }

/** A git repo / worktree that a session can be started in. */
export interface RepoTarget {
  id: string;
  /** `"workspace"` = a general-purpose folder (R-workspaces-001), not a code repo: no origin probe,
   *  never a `hasOrigin`. ABSENT = a repo (an older host never sends it). */
  kind?: "workspace";
  /** Workspaces only: the folder is a local git folder (history and undo, never a remote).
   *  ABSENT or false = no git feature. */
  git?: boolean;
  repoName: string;
  branch: string;
  isPrimary: boolean;
  worktreePath: string;
  /** Set only when another discovered clone has the same `repoName`: the
   *  shortest trailing part of THIS clone's parent path that tells the two apart
   *  (`garmin/`), the same on every worktree of the clone. Read it through
   *  `repoLabel`, never print `repoName` alone where a person picks a repo.
   *  ABSENT = no twin (or an older host). */
  where?: string;
  /** The name a person gave this repo to be SHOWN instead of its folder's (`repoShown`).
   *  Host-stored per clone, so every device agrees; the same on every worktree of the clone.
   *  Display only: ids, paths, group keys and colours stay on `repoName`. ABSENT = show the
   *  folder name (nobody set one, or an older host). */
  displayName?: string;
  /** Outbox artifacts dropped since this repo's outbox was last opened — the
   *  "something to look at" badge. The inbox is deliberately NOT counted: it
   *  holds what the phone itself uploaded. */
  outboxCount: number;
  /**
   * The instant `outboxCount` was measured against — the oldest of this repo's
   * per-subdir "seen" marks, so a file the badge counted can never fall outside
   * it.
   *
   * On the wire because a count on a control is a FILTER, and a filter needs the
   * EDGE the number came from, not an approximation of it. Tapping "42" used to
   * open the gallery's own default window and show none of them; carrying the
   * window fixed that, and carrying the actual boundary is what makes the grid
   * show those 42 rather than those 42 plus everything older. Absent = this repo
   * has no outbox marker yet, i.e. nothing has ever been counted.
   */
  outboxSeenAt?: number;
  /** Files with uncommitted changes (staged, unstaged or untracked — `git status
   *  --porcelain -uall`), respecting .gitignore. It is the size of the list the
   *  git view opens, so the badge and the sheet it opens cannot disagree. */
  changedCount: number;
  /** Commits on this branch not on its upstream, and the other way round — the
   *  same `## a...b [ahead N, behind M]` header the git view prints. ABSENT when
   *  the branch has no upstream (nothing to count against), never 0 for that. */
  ahead?: number;
  behind?: number;
  /** When this worktree last fetched (FETCH_HEAD's mtime) — how old `behind` is; same field and
   *  rule as `GitStatus.fetchedAt`. ABSENT = never fetched here, no upstream, or an older host. */
  fetchedAt?: number;
  /** Whether the repo has an `origin` remote — where the git view pushes. `false`
   *  = local only, nothing to push to (the launcher says so). ABSENT = not known
   *  (an older host, or a count not taken yet) — never drawn as "no remote". */
  hasOrigin?: boolean;
  /** A git job the desktop is running in this worktree right now — a push (its
   *  pre-push checks take minutes) or a pull — so the launcher's git button can
   *  spin while it runs. ABSENT = none running (or an older host). */
  gitRunning?: "push" | "pull" | "check";
  /** The last pull or push of a verb here FAILED and nobody has handled it —
   *  derived on the host from its attention store with `needsYou`, so this
   *  chip, the bell and the feed row are one predicate. `id` is the feed
   *  item's (the git view's done sends `notification.handle` with it); `error`
   *  is the full failure text. ABSENT = none (or an older host). */
  gitFailed?: { verb: "pull" | "push"; at: number; error: string; id: string;
    /** A failed push's branch (`NotificationItem.branch`); absent = older host or detached HEAD. */
    branch?: string };
  /** EVERY unhandled failed pull/push here, newest first (`gitFailed` is its head): a repo
   *  keeps one failed push per branch, and a tapped failure must open on ITSELF. ABSENT = an
   *  older host — the git view then shows `gitFailed`. */
  gitFailures?: NonNullable<RepoTarget["gitFailed"]>[];
  /** The newest build entry here whose last run FAILED, unhandled — same
   *  predicate as `gitFailed`. ABSENT = none (or an older host). */
  buildFailed?: { buildId: string; name: string; at: number; error?: string; id: string };
  /** A build command the desktop is running in this worktree right now (the
   *  newest, when several are), so the launcher's build button can spin while
   *  it runs. The live `build.run` frames take over once the phone has seen
   *  this run settle. ABSENT = none running (or an older host). */
  buildRunning?: { runId: string; name: string };
  /** What the host's own setup sweep last concluded about this worktree, when it
   *  has looked at all. Absent = never checked (a repo discovered seconds ago,
   *  or a host with the watcher switched off) — which is NOT the same as clean,
   *  so the UI must not badge on its absence. */
  setup?: RepoSetupState;
  /**
   * Whether an ENGINE can read this worktree — the gate on the repo-health
   * control.
   *
   * It used to mean "`tools/repohealth.mjs` exists in this worktree", and that
   * was the same question while the tool could only measure its own checkout.
   * It is not any more: the engine takes `--root=<path>` and derives what a
   * repo is written in, so the host answers with whichever engine it RESOLVED
   * — the worktree's own copy if it has one, else this desktop's bundled one.
   * `false` therefore means the desktop is holding no engine at all, which is
   * a fix beside the daemon and not a file to copy into the repo. The name is
   * unchanged on purpose: the wire is versioned, and renaming a field to
   * record a widened meaning costs every older client the control.
   *
   * **Absent means this HOST is older than the feature, NOT that the tool is
   * missing.** Read raw, `undefined` is falsy, so every repo on a desktop one
   * version behind would quietly lose a control that would work there, with no
   * sentence anywhere on the path — the mistake `local/no-raw-optional-cap`
   * exists to stop on `BackendInfo.caps`. Resolve it through
   * `repoHealthAvailability()` in `shared/repohealth.ts`, which has the third
   * state and the words for it.
   */
  hasRepoHealth?: boolean;
  /**
   * The live session whose agent made this worktree (`isolation: "worktree"`),
   * read off the CLI's own `subagents/*.meta.json`. The launcher draws the
   * worktree under that session's row. Absent = no live owner known; the row
   * stays with the repo's other worktrees.
   */
  ownerSessionId?: string;
  /**
   * The repo's health score (`shared/healthindex.ts`): one number out of 100
   * over the repo-health series, against fixed good values, every metric read
   * lower-is-better except tests changed with code (higher-is-better). `deltaWeek` is null on a gap or first scored week; `move`
   * is a CALLED move only (`assessHealthMove`); `mean`, `cappedBy` and `alert`
   * are absent from a host older than the absolute score. Absent = unknown —
   * no series or an older host — never 0.
   */
  healthIndex?: RepoHealthIndex;
  /** Nobody has seen this repo's set-up page: a primary checkout with no seen mark, opt-in choice
   *  or sent time on this desktop. ABSENT = seen, a linked worktree, or an older host. */
  setupUnseen?: true;
}

/**
 * A general-purpose workspace (not a code repo): no remote, build, push, health or setup readings
 * (R-workspaces-002). THE test for the target kind — the phone's grouping and wording and the host's
 * filters ask this, never a string literal of their own. Tolerates null: a lookup that found nothing.
 */
export function isWorkspaceTarget(t: Pick<RepoTarget, "kind"> | null | undefined): boolean {
  return t?.kind === "workspace";
}

/**
 * A primary code repo: the only kind of target the repo readings (setup check, health, repo pickers,
 * "many repos") are about. Not a worktree, not a workspace (R-workspaces-002: the host leaves
 * workspaces out of every reading, so a picker that lists one asks for a reading that does not exist).
 */
export function isCodeRepo(t: Pick<RepoTarget, "kind" | "isPrimary">): boolean {
  return t.isPrimary && !isWorkspaceTarget(t);
}

/**
 * Whether a secondary worktree can go without losing anything — the answer to
 * `GET /api/repos/:id/worktree/leftover`, re-derived by the remove itself.
 *
 * A worktree nobody is in reads as clutter, and the only thing that makes
 * deleting one safe is knowing nothing lives ONLY there: no commit that is not
 * on the primary checkout's branch (by patch, so a cherry-picked agent commit
 * counts as landed), no uncommitted or untracked file, nothing in its
 * gitignored outbox/inbox, and no session running inside it. Each number is
 * the fact; `blockers` is the same facts as sentences, empty exactly when the
 * remove would go ahead.
 */
export interface WorktreeLeftover {
  branch: string;
  /** The branch the repo's primary checkout is on — "landed" means on this. */
  base: string;
  /** Commits on this worktree's HEAD whose SHA is not on `base`. */
  ahead: number;
  /** Of those, the ones whose CHANGE is not on `base` either (`git cherry`). */
  unlanded: number;
  /** `git status --porcelain` entries, untracked included. */
  uncommitted: number;
  /** Files under its `.claude/outbox/` + `.claude/inbox/` — gitignored, so no commit holds them. */
  transport: number;
  /** Sessions this host lists whose cwd is inside it. */
  sessions: number;
  /** The live session whose agent made it (`isolation: "worktree"`) is still open. */
  ownerLive: boolean;
  /** Minutes since git last touched it (its HEAD, index or reflog), or null when unreadable. */
  idleMinutes: number | null;
  /** Every reason it is not safe to remove, in words. Empty ⇔ safe. */
  blockers: string[];
}

/**
 * The setup checklist boiled down to what a repo row can show: the host checks
 * repos on its own (see host `setupwatch.ts`) so a repo that appeared while
 * nobody was looking still gets inspected, and this is the rollup the phone
 * badges from. Only REPO-scope checks count — a missing host-wide Gemini key is
 * not a fact about this repo and must not chip every row in the list.
 *
 * **The badge's GATE and the badge's STYLE are different questions, and both
 * are answered from the two numbers below — there is deliberately no third
 * field for either.**
 *
 *  - *Whether* the launcher chip renders is `issues > 0`. It was `!ok` once, and
 *    that was wrong in a way nothing complained about: most of these checks can
 *    only ever warn (context weight, tracked transport files, a `.env` that
 *    slipped through), so a repo whose setup sheet was full of amber showed
 *    nothing at all on the row that opens it. Measured when the context-weight
 *    row landed: the sheet said 35k chars of always-on instructions, the row
 *    said nothing. A thing to look at is still something to do, and it belongs
 *    on the row.
 *  - *How* it renders is `!ok` — red "issue" when something is genuinely broken,
 *    amber "thing to look at" when the findings are all warns.
 *  - *What the chip does NOT answer* is "where is the checklist" — it is a
 *    FINDINGS badge and is absent exactly when there is nothing to report, which
 *    includes a repo nobody has inspected. The repo's expanded menu carries a
 *    `repo setup · N` entry drawn whatever the verdict is; the two are not
 *    alternatives, and neither one's gate may be widened into the other's job.
 *
 * A separate `failing` field existed for a few hours and was deleted: it was the
 * exact complement of `ok` (`summarize()` computed one as `every(≠fail)` and the
 * other as `some(=fail)`), so it was a second wire name for one fact — and
 * `SetupWatcher`'s constructor, which rebuilds entries from `.waterplane/setup.json`,
 * did not read it back. After every `npm run restart` (routine here) a genuinely
 * failing repo therefore wore the amber style for up to `RECHECK_MS` = 6 hours.
 * Derive the style from `ok`; don't add the field back.
 */
export interface RepoSetupState {
  /** No repo-scope check is failing (warns allowed) — same rule as
   *  `ComplianceReport.ok`. The badge's STYLE, never its gate. */
  ok: boolean;
  /** Repo-scope checks that are not passing (fails + warns). The badge's GATE. */
  issues: number;
  /** Distinct one-tap fix ids among those issues. */
  fixable: number;
  /** When the worktree was last inspected. */
  checkedAt: number;
  /** When this worktree was first seen by the host — a repo the sweep has just
   *  met is the case this whole path exists for. */
  firstSeenAt: number;
}

/**
 * One row of the repo setup checklist — is this repo wired the way waterplane expects?
 * `status`: pass (compliant) · warn (works but should be fixed) · fail (broken/missing).
 * `fix`, when set, is the id to pass to the fix endpoint to auto-remediate.
 */
export interface ComplianceCheck {
  id: string;
  label: string;
  status: "pass" | "warn" | "fail";
  /** Human-readable explanation of the current state. */
  detail: string;
  /** Fix action id (POST .../compliance/fix) when auto-remediable, else null. */
  fix: string | null;
  /**
   * Exposure SUMMARY row only: triage marks whose crash group / finding is not in the newest reading. Kept (the
   * group may return), never auto-pruned; the phone lists them as "marked, not in today's reading" with Clear.
   */
  staleMarks?: Array<{ triageId: string; triage: ExposureTriage }>;
  /** Exposure SUMMARY row only: when the newest reading was taken (ISO), so the phone can say its age itself. */
  readAt?: string;
  /** Exposure SUMMARY row only: the measures this reading could NOT take, with the collector's reason. A measure
   *  here is unknown, never clean: the phone heads the region with it instead of "nothing needs you". */
  notMeasured?: Array<{ measure: string; why: string; unreachable: boolean }>;
  /** `"host"` when the check is about the HOST, not this repo (the Gemini
   *  credential is one key for the whole daemon). Repo rollups skip these:
   *  otherwise one unset env var reads as "every repo is misconfigured".
   *  Absent = repo scope. */
  scope?: "host";
  /**
   * `context-weight` only: the always-on chars this check measured, as a
   * FIGURE rather than only as prose inside `detail`.
   *
   * One subject is now read by two clocks. This check weighs the WORKING TREE
   * as it stands; the repo-health series weighs the last commit it measured.
   * The sheet prints both side by side and reconciles neither, because an
   * uncommitted CLAUDE.md edit is precisely what a reader wants to see there.
   * Carried as a number because the alternative was prising it back out of
   * `detail` with a regex — a parser that would break silently the first time
   * anyone reworded the sentence.
   *
   * Absent on every other check, and on this one when there is no CLAUDE.md to
   * weigh. Never 0 for "not measured".
   */
  alwaysOnChars?: number;
  /**
   * `context-weight` only: the row is a warn because two always-on files repeat each other and for
   * no other reason (the weight itself is lean). The repeat has its own finding
   * (`repo.instruction-overlap:*`), so the weight finding must not say it a second time.
   */
  overlapOnly?: boolean;
  /**
   * A thing to CONSIDER, not a finding: a cost reading against a line
   * somebody chose (`context-weight`, `auto-compact`), where nothing is broken
   * and "leave it as it is" is a legitimate answer. It keeps its `warn`
   * status — the fact is still on that side of the line — but it is never
   * counted in the badge or "Fix all", and it may be `ignored` per repo.
   * Absent = an ordinary check. Which ids carry it is `ADVISORY_CHECKS`.
   */
  advisory?: true;
  /**
   * The person said "ignore this here" (`advisory` rows only). The row is
   * still measured and still sent — hiding it on the host would make "stop
   * ignoring" a guess about what it would say — the phone draws it folded.
   */
  ignored?: true;
  /**
   * A daily WATCH reading — what the outside world says about the repo's dependencies, stores and
   * published surface (an OpenSSF Scorecard row, say) — rather than a convention the repo itself is
   * wired to. The phone draws it in the readings sheet's `watch` region, not the set-up checklist;
   * the badge counts it exactly as before. Exposure rows are watch rows by their `exposure` field
   * (`isWatchCheck`), so only other contributors set this. Absent = a convention check.
   */
  watch?: true;
  /**
   * An exposure-watch finding (`id` is `exposure:<key>`), carried as data so the phone can show the
   * measure, what crosses the line and since when without prising it out of `detail`. Only the
   * exposure rows have it; the summary row (`exposure`) does not.
   */
  exposure?: {
    key: string;
    /** The repo's name as the watch knows it. */
    name: string;
    measure: string;
    subject: string;
    version?: string;
    severity?: "critical" | "high" | "moderate" | "low" | "info";
    level: "alert" | "digest";
    sources: string[];
    since?: string;
    /** D3: crash group id (what a triage mark sticks to), and the app version reporting it. */
    group?: string;
    appVersion?: string;
    /** A seen / investigating / fixed mark on this finding, with who and when. */
    triage?: ExposureTriage;
    /** The line this measure crosses, in words. Absent for a measure with no wording: never invented. */
    threshold?: string;
  };
  /**
   * A person (or a built-in decision) accepted this finding. It is still measured and still sent,
   * because hiding it on the host would make "stop accepting" a guess about what the row would say;
   * the phone draws it under "Accepted (n)". `builtIn` = shipped with waterplane, not typed by
   * anyone, and nothing in the accepts file overrides it.
   */
  accepted?: {
    reason: string;
    at: string;
    until?: { version?: string } | { date?: string } | { change?: string };
    builtIn?: true;
    /** Set by a `fixed` triage mark (`applyTriage`), not by an accept: the phone offers "Clear mark", not "stop accepting". */
    byMark?: true;
  };
}

/** The checks that are a thing to consider rather than a finding, and the only
 *  ones a person may ignore per repo. One list, read by both ends. */
export const ADVISORY_CHECKS: readonly string[] = ["context-weight", "auto-compact", "apk-install", "exposure", "skill-frontmatter"];

/** The checks about how good the repo's agent setup is (what the agent reads and how it behaves),
 *  as against the plumbing a `waterplane install` lays down. One list, read by both ends. */
export const SETUP_QUALITY_CHECKS: readonly string[] = ["context-weight", "skill-frontmatter", "auto-compact", "env-gitignored"];

/** Which group a checklist row belongs to: `quality` (the list above), `watch` (the daily outside
 *  view, `isWatchCheck`) or `install` (everything `waterplane install` sets up). */
export function setupRowKind(c: Pick<ComplianceCheck, "id"> & Partial<ComplianceCheck>): "quality" | "watch" | "install" {
  if (SETUP_QUALITY_CHECKS.includes(c.id)) return "quality";
  return isWatchCheck(c as ComplianceCheck) ? "watch" : "install";
}

/**
 * Whether one check is a FINDING — the predicate behind every setup number.
 *
 * Repo scope and not passing, which is exactly what the host's `summarize()`
 * counts into `RepoSetupState.issues`. It lives here because the phone filters
 * the same list to decide which rows to SHOW, and a badge that counts 3 beside
 * a sheet that lists 4 is a count that does not open what it counted — the
 * failure "a count on a control is a filter" names. One predicate feeding both
 * the number and the cut is the only shape in which they cannot disagree.
 *
 * Host scope is excluded for the reason `summarize()` gives: one unset
 * GEMINI_API_KEY is a fact about the daemon, and counting it would flag every
 * repo on the machine at once.
 *
 * An accepted exposure finding is not one either: it is still measured and
 * sent, and the phone draws it under "Accepted (n)", but a decision a person
 * already made must not keep the badge lit.
 */
export function isSetupFinding(c: ComplianceCheck): boolean {
  return c.scope !== "host" && c.status !== "pass" && !c.advisory && !c.ignored && !c.accepted;
}

/**
 * Whether one check is an open thing to CONSIDER: an advisory row on the wrong
 * side of its line that nobody has ignored. Never a finding (see
 * `isSetupFinding`), so never counted — but still a row that offers its
 * remedy, because "consider" is a suggestion you can take, not one you can't.
 * An accepted finding is neither a consider nor a finding (see `isSetupFinding`).
 */
export function isSetupConsider(c: ComplianceCheck): boolean {
  return c.scope !== "host" && c.status !== "pass" && !!c.advisory && !c.ignored && !c.accepted;
}

/** Full compliance report for one repo/worktree. */
export interface ComplianceReport {
  repoId: string;
  repoName: string;
  /** True when no check is failing (warns allowed). */
  ok: boolean;
  checks: ComplianceCheck[];
  /**
   * The context-weight thresholds this repo is measured against, and which
   * layer each came from (repo override > host env > shipped default).
   *
   * On the report rather than on the `context-weight` check, because it is true
   * of the repo whether or not that row is present: a repo with no CLAUDE.md
   * has nothing to weigh and no row, and the sheet must still be able to show —
   * and change — the line that will apply the moment it gets one.
   */
  contextLimits?: ContextLimitsView;
  /** When this repo's own override was written, or null when it has none. Shown
   *  ("set 3 days ago"), never used to decide anything. */
  contextLimitsSetAt?: number | null;
  /** What the `auto-compact` fix writes on this host — the Settings choice, or
   *  `AUTO_COMPACT_SUGGESTED` when nobody chose. Absent from an older desktop,
   *  which always wrote the suggested value. */
  autoCompactDefault?: string;
  /**
   * One-shot confirm tokens, one per `CONFIRM_GATED_FIXES` id this report offers, minted by the
   * host for THIS worktree (`host/confirmgate.ts`). The phone echoes the one for the fix its
   * second tap confirms (`POST …/compliance/fix` `{ fixes: [id], confirm }`); without it the host
   * refuses the fix. Absent from an older desktop, which needed none.
   */
  confirm?: Record<string, string>;
  /** Every always-on row of this repo and this desktop, for the list under `context-weight`. Absent from an older desktop. */
  instructions?: RepoInstructionsDoc;
}

/** Result of ignoring (or un-ignoring) one advisory check in one repo.
 *  `ok:false` = nothing was stored, and `error` says why. */
export interface ComplianceIgnoreResult {
  ok: boolean;
  error?: string;
  report?: ComplianceReport;
}

/** Accept (or stop accepting) one exposure finding. `until` ends the accept: a newer version than
 *  the one accepted, a date, or the finding's text changing (`change`); none means until undone. */
export interface ComplianceAcceptRequest {
  id: string;
  accept: boolean;
  reason?: string;
  until?: { version: string } | { date: string } | { change: true };
}

/** Mark (or, with `clear`, unmark) one exposure finding or crash group as seen / investigating / fixed. `id` is a
 *  check id (`exposure:<key>`) or a triage id. `fixedIn` is required for "fixed". */
export interface ComplianceTriageRequest {
  id: string;
  state?: "seen" | "investigating" | "fixed";
  fixedIn?: string;
  commit?: string;
  note?: string;
  clear?: boolean;
}

/** Result of an accept request; same shape as the ignore result. */
export type ComplianceAcceptResult = ComplianceIgnoreResult;

/** Result of writing (or clearing) one repo's context-weight thresholds.
 *  `ok:false` means NOTHING was written — an out-of-range number is refused in
 *  words rather than stored as a repaired value the user never chose. */
export interface ComplianceLimitsResult {
  ok: boolean;
  error?: string;
  /** The re-run report, so the row re-states itself against the new line. */
  report?: ComplianceReport;
  limits?: ContextLimitsView;
}

/** Result of applying one or more fix actions, with the refreshed report. */
/** The desktop's own checklist (`GET /api/host/setup`): the `scope: "host"` rows, which no repo's checklist lists. */
export interface HostSetupReport {
  checks: ComplianceCheck[];
}

/** `POST /api/host/setup/fix`: what ran, in its own words, and the rows re-read. */
export interface HostSetupFixResult {
  ok: boolean;
  applied: string[];
  notes: string[];
  checks: ComplianceCheck[];
}

/** One checkbox on the new-project sheet: a core choice or a fix an extension or plugin offers there. */
export interface NewProjectOption {
  id: string;
  label: string;
  /** One sentence: what ticking it writes into the new project. */
  hint: string;
  /** Ticked until this phone chose otherwise. */
  on: boolean;
  /** The extension or plugin that offers it; absent = core's own. */
  from?: string;
}

/** `GET /api/repo/options`: the boxes, and the one-shot token the create echoes (`host/confirmgate.ts`). */
export interface NewProjectOptions {
  options: NewProjectOption[];
  confirm: string;
}

export interface ComplianceFixResult {
  ok: boolean;
  applied: string[];
  notes: string[];
  error?: string;
  report?: ComplianceReport;
}

/**
 * Which repo a readings screen (setup check, Repo readings, repo health) falls back to when it is
 * handed none: the active session's repo unless that is a workspace (a session in a workspace is not
 * a reading on a workspace, R-workspaces-002), else the first primary code repo.
 */
export function defaultReadingsRepo<T extends Pick<RepoTarget, "kind" | "isPrimary">>(w: { activeRepo: T | null; repos: readonly T[] }): T | null {
  const a = w.activeRepo;
  return (a && !isWorkspaceTarget(a) ? a : null) ?? w.repos.find(isCodeRepo) ?? null;
}
