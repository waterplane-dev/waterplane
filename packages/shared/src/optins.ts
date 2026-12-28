/**
 * **Opt-ins** — the advanced things a repo can turn on, as one catalog both ends
 * read.
 *
 * The repo-setup checklist is hygiene: a fact against a line, pass/warn/fail,
 * counted in the badge. Most of what waterplane can do for a repo is not that —
 * a requirements list, a weekly security review, a pre-push hook are worth
 * having, and a repo without them is not BROKEN. Putting them on the checklist
 * would make a warn nobody can close, so they live here instead: a list of offers, each with
 * three states the person controls — **on**, **off**, **not for me** — and
 * counted in nothing.
 *
 * One registry, so the host's probe (`host/optins.ts`) and the phone's card
 * (`OptInRegion.tsx`) are keyed by the same id and worded by the same strings.
 *
 * **Nothing here applies itself.** Every action is a tap: a `fix` runs the
 * host's existing idempotent setup fix, `open` lands on the screen that already
 * does the job, `agent` and `schedule` SEED the Send sheet — the words, the
 * repo, and for a schedule the clock and the model — and nothing is sent until
 * the person sends it there, where all of it can still be changed.
 *
 * **A probe answers `on`, `off` or `unknown`, never a guess.** `unknown` is an
 * offer the desktop cannot check (a cloud registry's policy); the person can
 * mark it done, and that is stored as THEIR word (`choice: "done"`) and shown as
 * such, never as a probe that passed.
 */
import { CONFIRM_GATED_FIXES } from "./autocompact.js";
import { BRAND } from "./brand.js";
import type { ScheduleRule } from "./schedule.js";

/** What the probe found. `unknown` = this desktop cannot tell. */
export type OptInState = "on" | "off" | "unknown";

/** What the PERSON said about one offer in one repo. Absent = nothing. */
export type OptInChoice = "declined" | "done";

/**
 * What became of the last time this offer's own words were sent in this repo,
 * as far as this desktop can see — found by the marker (`optInMarker`), never
 * by a label or a guess:
 *
 * - `waiting` / `running` / `done` / `failed` / `canceled` — a posted work row
 *   (backlog item or schedule) carrying the marker, by its own lifecycle.
 * - `open` — a live session in this repo was sent the words.
 * - `ended` — this desktop saw the words sent once, and nothing it holds now
 *   still carries them (the session closed, the row was cleared).
 */
export type OptInSentStatus = "waiting" | "running" | "done" | "failed" | "canceled" | "open" | "ended";

export interface OptInSent {
  /** When the words were sent or the row was posted (ms epoch). */
  at: number;
  status: OptInSentStatus;
}

const SENT_STATUSES: readonly OptInSentStatus[] = ["waiting", "running", "done", "failed", "canceled", "open", "ended"];

/** What a tap on the offer's verb does. */
export type OptInAction =
  /** Run the host's own setup fix with this id (`POST …/compliance/fix`). */
  | { kind: "fix"; fix: string }
  /** Open the screen that already does this job. */
  | { kind: "open"; to: "series" | "install" | "links" }
  /** A plugin whose picture tile fits this repo, while it is missing or off here: the door is the plugin
   *  manager (that plugin's settings when it is installed). Once it runs, the offer is not drawn: the
   *  set-up page's Simulators switch is the one control. */
  | { kind: "open"; to: "tile"; plugin: string }
  /** Turn this repo's download rule on, keeping the rest of it (`pull.save` — the same write the
   *  Apps and Downloads screens make). */
  | { kind: "download" }
  /** Seed the Send sheet: these words, a new session in this repo. */
  | { kind: "agent" }
  /** Seed the Send sheet with a standing weekly rule and a model. */
  | { kind: "schedule"; days: number[]; hour: number; minute: number; graceMin: number; model: string };

/** What an offer gives, in the order the set-up page draws the groups. */
export type OptInGroup = "phone" | "safer" | "track" | "quality";

export const OPT_IN_GROUPS: readonly { id: OptInGroup; title: string }[] = [
  { id: "phone", title: "On your phone" },
  { id: "safer", title: "Safer" },
  { id: "track", title: "Keep track" },
  { id: "quality", title: "Quality" },
];

/** The longest `OptInDef.short` (a test holds it). */
export const SHORT_MAX = 70;

export interface OptInDef {
  id: string;
  group: OptInGroup;
  /** Ticked in advance on the set-up page. Only ever a free tick (`optInKind`). */
  preset?: true;
  title: string;
  /** One plain line (at most `SHORT_MAX` characters): what the person gets. The set-up page draws this and nothing else until a tap. */
  short: string;
  /** What it is and why someone would want it — one or two sentences. */
  pitch: string;
  /** What it spends, said plainly. Never a dollar figure nobody measured. */
  cost: string;
  /** The verb on the card, lower case. */
  verb: string;
  action: OptInAction;
  /** The words handed to the agent (`agent`/`schedule` only), with `{repo}`
   *  for the repo's name. Ends with the marker line where the host probes for
   *  it (`optInMarker`). */
  prompt?: string;
}

/** One offer as one repo answers it — the host's half. */
export interface OptInRow {
  id: string;
  /** False = this offer does not fit this repo (no package.json for an npm
   *  policy, say). Shown only behind a count, never as an offer. */
  relevant: boolean;
  state: OptInState;
  /** What the probe saw, one sentence — names the file it read. */
  detail: string;
  choice?: OptInChoice;
  /** The last send of this offer's words in this repo. Absent = this desktop
   *  never saw one, which is not proof nobody did it by hand. */
  sent?: OptInSent;
  /** The probe saw the work begun but not finished (written, not committed).
   *  `state` stays `off`: half done is not on. */
  partial?: true;
}

/** `GET /api/repos/:id/optins`. */
export interface OptInReport {
  repoId: string;
  repoName: string;
  rows: OptInRow[];
  checkedAt: number;
  /** What an agent asked to look suggested (`optInLookPrompt`), read off the repo's own file. Shown
   *  on the row and never applied by the host. Absent = no readable suggestion, or an older host. */
  picks?: OptInPick[];
  /** One-shot confirm token per `CONFIRM_GATED_FIXES` id an offer here runs, minted by this read
   *  (`host/confirmgate.ts`). Absent = nothing gated is offered, or an older host. */
  confirm?: Record<string, string>;
}

/** One suggestion about one offer, and why, in one line. */
export interface OptInPick {
  id: string;
  want: boolean;
  why: string;
}

/** The file in the repo's state dir the looking agent writes, and the caps its reader holds. */
export const OPT_IN_PICKS_FILE = "setup-picks.json";
export const OPT_IN_PICKS_MAX_BYTES = 16 * 1024;
export const OPT_IN_PICK_WHY_MAX = 200;

/**
 * What an offer is on the set-up page, derived from its action so there is no
 * second list: `free` runs right away, `paid` becomes its own work item, `door`
 * opens the screen that already does the job (or has its own confirm).
 */
export type OptInKind = "free" | "paid" | "door";

export function optInKind(d: Pick<OptInDef, "action">): OptInKind {
  switch (d.action.kind) {
    case "agent": case "schedule": return "paid";
    case "download": return "free";
    case "fix": return CONFIRM_GATED_FIXES.includes(d.action.fix) ? "door" : "free";
    default: return "door";
  }
}

/** `POST /api/repos/:id/optins/choice` `{ id, choice }` (`choice: null` clears). */
export interface OptInChoiceResult {
  ok: boolean;
  error?: string;
  report?: OptInReport;
}

/**
 * The line a seeded prompt ends with, so the host can tell a standing schedule
 * this card made from any other one without matching on a label a person may
 * have retyped. It is in the words on purpose: the person sees it before
 * sending, and deleting it only means the card reads "off" — a reading that
 * degrades to absent, never to a wrong "on".
 */
export function optInMarker(id: string): string {
  return `(${BRAND.slug} opt-in: ${id})`;
}

/**
 * The offers whose marker one text carries — the host's reader of "was this
 * sent". A text carrying more than one is the walk-through (it quotes every
 * prompt it offers) and answers `[]`: an interview about an offer is not the
 * offer being sent.
 */
export function optInMarkedIds(text: string): string[] {
  if (!text.includes(`(${BRAND.slug} opt-in: `)) return [];
  const ids = OPT_INS.filter((d) => text.includes(optInMarker(d.id))).map((d) => d.id);
  return ids.length === 1 ? ids : [];
}

const SECURITY_PROMPT = `Weekly security review of {repo}. Read-only for this repo: change no file, commit nothing, push nothing.

1. Open the newest \`.claude/outbox/security-review-*.md\`, if there is one. Say for each of its findings whether the fix is on the default branch, only on another branch (then it is still open) or missing.
2. Read what changed since that report, or in the last 8 days without one (\`git log --since=… --stat\`, then the diffs that touch auth, input handling, file paths, shell/process spawning, network listeners, requests to addresses from outside, secrets or dependencies).
3. Check the dependency manifests and lockfiles for new or bumped packages, install scripts and known-vulnerable versions (\`npm audit --omit=dev\` or the ecosystem's equivalent, if it runs offline-safe).
4. Look for secrets committed by accident (keys, tokens, .env files) in the changed files.
5. If this machine has a skill or a knowledge base for security reviews, use it: run its checks, and record there what you found or cleared, in the way it asks for. That record is the one thing you may write and commit outside this repo.

Write the findings to \`.claude/outbox/security-review-<YYYY-MM-DD>.md\`: each finding with severity (high/medium/low), the file and line, why it matters, and a proposed fix as words. If nothing was found, write that and what you checked. Do not fix anything — the person decides.

${"{marker}"}`;

/**
 * The catalog, in the order the cards are drawn. Add an offer here, give it a
 * probe in `host/optins.ts`, and both ends pick it up.
 */
export const OPT_INS: readonly OptInDef[] = [
  {
    id: "requirements",
    group: "track",
    preset: true,
    title: "Requirements list",
    short: "A list of what this repo must do, checked before changes.",
    pitch: "A list of what this repo is expected to do, rebuilt from your own prompts and commits, so an agent checks it before changing behaviour you rely on.",
    cost: "Setting it up writes two files and spends nothing. Each later build is one paid run, and the setup checklist's row says when one is due.",
    verb: "set it up",
    action: { kind: "fix", fix: "requirements" },
  },
  {
    id: "decisions",
    group: "track",
    preset: true,
    title: "Decision records",
    short: "Why it is built this way, and what was turned down.",
    pitch: "One short file per decision (technical, product or business), written by the agent as it works or taken from your own words, with the reason and the rejected alternatives. Read on the phone beside the requirements.",
    cost: "Setting it up writes a small skill and an empty docs/decisions/ and spends nothing. Each record is a few lines the agent writes while it is already working.",
    verb: "set it up",
    action: { kind: "fix", fix: "decisions" },
  },
  {
    id: "repo-health",
    group: "quality",
    title: "Repo health series",
    short: "A weekly trend of size, churn and tests.",
    pitch: "Size, complexity, churn and test readings for this repo, measured weekly and drawn as a trend, so a slow slide shows up before it hurts.",
    cost: "Spends no tokens: a local tool runs once a week while the desktop is up, the first time by itself. Declining this keeps an unmeasured repo unmeasured.",
    verb: "open the series",
    action: { kind: "open", to: "series" },
  },
  {
    id: "repo-health-own",
    group: "quality",
    title: "Your own health readings",
    short: "Weekly numbers only this repo knows, like test count.",
    pitch: "Numbers only this repo knows about itself (test count, bundle size, open TODOs), measured beside the standard ones in the same weekly series.",
    cost: "One agent session to propose them. The readings themselves spend no tokens.",
    verb: "propose readings",
    action: { kind: "agent" },
    prompt: `Propose 2-4 repo-specific health readings for {repo}: numbers this repo knows about itself that a generic metric cannot (for example test count, bundle size, number of TODO/FIXME, count of skipped tests).

They are declared in \`{shared}/health.json\` as
{ "readings": [ { "key": "testCount", "name": "Tests", "means": "one sentence", "better": "higher" | "lower", "unit": "tests", "run": ["node", "tools/health/testcount.mjs"] } ] }
\`run\` is an argv array (no shell), run from the repo root, and must print ONE JSON number or {"value": n} to stdout; anything else makes the reading absent.

Show me the readings you propose and the small scripts behind them before writing anything. Only declarations that are committed run, so after I agree, write the files and tell me to commit them.

{marker}`,
  },
  {
    id: "security-review",
    group: "safer",
    title: "Weekly security review",
    short: "A weekly security look at what changed.",
    pitch: "Every Monday a session reads the week's changes and dependency bumps and writes its findings to the outbox. It changes nothing; you decide what to fix.",
    cost: "One Fable session a week, the most capable and most expensive model, picked on purpose. You can change the model, day and time, and each run's cost shows on its row.",
    verb: "schedule it",
    action: { kind: "schedule", days: [1], hour: 9, minute: 0, graceMin: 12 * 60, model: "fable" },
    prompt: SECURITY_PROMPT,
  },
  {
    id: "local-ci",
    group: "quality",
    title: "Checks before every push",
    short: "Tests and lint run on your desktop before each push.",
    pitch: "A git pre-push hook that runs this repo's tests and lint on your desktop, so a broken push is caught without paying for hosted CI minutes.",
    cost: "One agent session to set it up. After that the hook runs locally and spends no tokens.",
    verb: "set it up",
    action: { kind: "agent" },
    prompt: `Set up a local pre-push check for {repo}, so tests and lint run on this desktop before every push instead of in hosted CI.

1. Find the commands this repo already uses to lint, type-check and test (package.json scripts, Makefile, pyproject, CI config).
2. Propose one pre-push hook: what it runs, in what order, roughly how long it takes. Keep it fast enough that people will not skip it; slow suites can be a separate command.
3. Show me the hook before installing it. Prefer a committed hooks directory (\`git config core.hooksPath\`) so it survives a fresh clone, and say how to bypass it in an emergency.

Do not change the tests or the lint rules themselves.

{marker}`,
  },
  {
    id: "npm-supply-chain",
    group: "safer",
    title: "Safer npm installs",
    short: "Blocks install-time code and brand-new package versions.",
    pitch: "An .npmrc that stops dependencies running code at install time and waits a few days before taking a freshly published version, when most hijacked releases are caught.",
    cost: "One short agent session. It spends nothing afterwards.",
    verb: "set it up",
    action: { kind: "agent" },
    prompt: `Harden npm installs in {repo} with a committed \`.npmrc\`:

- \`ignore-scripts=true\`: no dependency runs code at install time. First list which dependencies have install scripts (preinstall/install/postinstall) and say, per one, whether it works without it (prebuilds) or needs a replacement step in our own build.
- \`min-release-age=7\`: a version must be a week old before \`npm install\` picks it. Check the installed npm version supports it and say so if it does not.

Show me the file and the list before writing. \`npm ci\` from the lockfile is unaffected; say that in a comment in the file.

{marker}`,
  },
  {
    id: "gcp-cleanup",
    group: "track",
    title: "Registry cleanup policy (GCP)",
    short: "Stops old deploy images piling up as a storage bill.",
    pitch: "Cloud Run scales to zero; its Artifact Registry does not. One image per deploy piles up and bills as storage until a cleanup policy deletes the old ones.",
    cost: "One agent session. The policy usually lowers the storage bill. The desktop cannot check it from here, so mark it done once it is set.",
    verb: "set it up",
    action: { kind: "agent" },
    prompt: `{repo} deploys to Google Cloud. Check its Artifact Registry repositories and set a cleanup policy so images stop piling up:

1. List the registry repos this project deploys to and their size (\`gcloud artifacts repositories list\`, and describe each one).
2. Propose a policy (keep the 5 most recent versions, delete older than 7 days) and show it with \`--dry-run\` first.
3. Never delete the image the live Cloud Run revision serves; a keep-recent rule protects it. Name that digest.

Apply with \`--no-dry-run\` only after I agree. The size metric lags about 24h after a delete; say so.

{marker}`,
  },
  {
    id: "exposure-watch",
    group: "safer",
    preset: true,
    title: "Exposure watch",
    short: "A daily look for new advisories on this repo.",
    pitch: "Once a day this desktop looks up what the outside world now says about this repo: published advisories on its dependencies, deprecations and, for a private repo, a local Scorecard run. Findings land under watch.",
    cost: "Spends no tokens and makes no AI call: a daily job runs gh and npm audit-type lookups and, for a private repo, Scorecard locally. A tap only adds this repo to the list it reads.",
    verb: "watch this repo",
    action: { kind: "fix", fix: "exposure-watch" },
  },
  {
    id: "links",
    group: "phone",
    title: "Links",
    short: "This repo's sites one tap away, with up or down.",
    pitch: "This repo's web addresses (dev server, live site, admin console, store page) one tap from its row, each with up or down. The desktop finds what it can; you pin the ones worth keeping, or type one in.",
    cost: "Spends no tokens. Looking runs a few local commands, and gcloud where it is signed in.",
    verb: "open this repo's links",
    action: { kind: "open", to: "links" },
  },
  {
    id: "apk-download",
    group: "phone",
    preset: true,
    title: "Android app: download by itself",
    short: "New Android builds arrive on your phone by themselves.",
    pitch: "Each new build of this repo's app comes to your phone as soon as the desktop has finished it, and continues where it stopped when the connection drops.",
    cost: "Spends no tokens. It uses the phone's data: one APK per build, up to the size cap in this repo's download rule.",
    verb: "turn it on",
    action: { kind: "download" },
  },
  {
    id: "apk-install",
    group: "phone",
    title: "Android app: install by itself",
    short: "Downloaded builds install without a tap.",
    pitch: "A downloaded build installs without a tap. Android asks once, the first time the app is installed from here; every update after that is quiet.",
    cost: "Spends no tokens. The phone has to allow installs; the app's card checks that and asks for it. Turning it on there also turns the download on.",
    verb: "open the app's card",
    action: { kind: "open", to: "install" },
  },
  {
    id: "garmin-tile",
    group: "phone",
    title: "Garmin simulator on the card",
    short: "The Connect IQ simulator's watch on this repo's card.",
    pitch: "A tap makes it big, with its buttons. Needs ciqkit and the ciqkit plugin on this desktop.",
    cost: "Spends no tokens. Looking never starts or touches the simulator; the picture is read only while the card is on screen.",
    verb: "add the plugin",
    action: { kind: "open", to: "tile", plugin: "ciqkit" },
  },
  {
    id: "android-tile",
    group: "phone",
    title: "Android emulator on the card",
    short: "The running Android emulator's screen on this repo's card.",
    pitch: "A tap makes it big, with its buttons. Needs the Android SDK and the android-emulator plugin on this desktop.",
    cost: "Spends no tokens. Looking never starts an emulator; the picture is read only while the card is on screen.",
    verb: "add the plugin",
    action: { kind: "open", to: "tile", plugin: "android-emulator" },
  },
  {
    id: "ios-tile",
    group: "phone",
    title: "iPhone or Watch simulator on the card",
    short: "A booted Xcode simulator's screen on this repo's card.",
    pitch: "A tap makes it big, with its buttons. Needs Xcode and the xcode-simulator plugin on this desktop.",
    cost: "Spends no tokens. Looking never boots a simulator; the picture is read only while the card is on screen.",
    verb: "add the plugin",
    action: { kind: "open", to: "tile", plugin: "xcode-simulator" },
  },
  {
    id: "local-ci-status",
    group: "quality",
    title: "Report local checks to GitHub",
    short: "Tells GitHub your local checks passed after a push.",
    pitch: "This repo's rules require a local-ci status before a pull request can merge. After a push from this phone's push button, the desktop tells GitHub the checks passed. It is the honor system: the status says the pre-push hook did not fail the push, not that anyone verified the tests. It covers pushes from this phone's push button, not pushes an agent or a terminal makes.",
    cost: "One GitHub API call after each push from the phone; no tokens.",
    verb: "report it",
    action: { kind: "fix", fix: "local-ci-status" },
  },
];

const BY_ID = new Map(OPT_INS.map((d) => [d.id, d]));

export function optInDef(id: string): OptInDef | undefined {
  return BY_ID.get(id);
}

/** The words for an `agent`/`schedule` offer, for one repo — `null` for an
 *  offer the agent does not run. */
export function optInPrompt(id: string, repoName: string): string | null {
  const d = BY_ID.get(id);
  if (!d?.prompt) return null;
  return d.prompt.replaceAll("{repo}", repoName).replaceAll("{marker}", optInMarker(id))
    .replaceAll("{shared}", BRAND.sharedDirName).replaceAll("{skill}", BRAND.skillName);
}

/** The standing weekly rule a `schedule` offer seeds, in the phone's zone. */
export function optInRule(id: string, tz: string): ScheduleRule | null {
  const a = BY_ID.get(id)?.action;
  if (a?.kind !== "schedule") return null;
  return { kind: "weekly", days: [...a.days], hour: a.hour, minute: a.minute, tz };
}

/**
 * Which offers the sheet draws where — ONE function feeding every count and
 * every cut, so the number on a control and the list it opens cannot disagree.
 *
 * - `offered`: relevant, not on, not declined, not marked done, and never
 *   started here — the untouched cards.
 * - `started`: the same, but its words were sent here or the probe saw it
 *   half done — the cards a person has to be told they already began.
 * - `active`: on by probe, or marked done by the person.
 * - `declined`: the person said *not for me*.
 * - `unfit`: does not fit this repo. Behind a count, never an offer.
 *
 * Rows the phone has no definition for (a newer desktop) are dropped: a card
 * with no words is not an offer.
 */
export interface OptInCut {
  offered: OptInRow[];
  started: OptInRow[];
  active: OptInRow[];
  declined: OptInRow[];
  unfit: OptInRow[];
}

export function optInCut(rows: readonly OptInRow[]): OptInCut {
  const cut: OptInCut = { offered: [], started: [], active: [], declined: [], unfit: [] };
  for (const r of rows) {
    if (!BY_ID.has(r.id)) continue;
    if (r.choice === "declined") cut.declined.push(r);
    else if (r.state === "on" || r.choice === "done") cut.active.push(r);
    else if (!r.relevant) cut.unfit.push(r);
    else if (r.sent || r.partial) cut.started.push(r);
    else cut.offered.push(r);
  }
  return cut;
}

/** How an active row says it is on — the probe's word or the person's, never
 *  one dressed as the other. */
export function optInActiveWords(r: OptInRow): string {
  return r.state === "on" ? "on" : "marked done by you";
}

/**
 * The *walk me through it* prompt: an agent that INTERVIEWS and then posts
 * each picked offer as its OWN piece of work — never one long session doing
 * all of them, which would re-send every earlier step on every turn of the
 * next (`sessioncost.ts`).
 *
 * Only `agent`/`schedule` offers can be posted by an agent; the others
 * are a tap on the phone, so they are named as such and left alone.
 */
export function optInWalkPrompt(offered: readonly OptInRow[], repoName: string): string | null {
  const defs = offered.map((r) => BY_ID.get(r.id)).filter((d): d is OptInDef => !!d);
  if (defs.length === 0) return null;
  const postable = defs.filter((d) => d.action.kind === "agent" || d.action.kind === "schedule");
  const taps = defs.filter((d) => d.action.kind !== "agent" && d.action.kind !== "schedule");
  const lines: string[] = [
    `Walk me through the optional features ${BRAND.displayName} offers for ${repoName}. Do NOT set any of them up in this session.`,
    "",
    "1. For each one below, look at the repo briefly and tell me in one or two lines whether it fits here and what it would take. Then ask me which ones I want, in ONE question.",
    `2. For each one I pick, post its prompt (quoted below, unchanged) as its own new-session work item in this repo, using the ${BRAND.skillName} skill's way of posting work for later. A schedule one is posted as a weekly schedule with the model named. Do not run them here.`,
    "3. Finish with a list of what you posted, and nothing else.",
    "",
  ];
  for (const d of postable) {
    const when = d.action.kind === "schedule"
      ? ` — weekly, ${dayName(d.action.days)} ${pad2(d.action.hour)}:${pad2(d.action.minute)}, model ${d.action.model}`
      : "";
    lines.push(`## ${d.title}${when}`, d.pitch, d.cost, "", "Prompt:", "```", optInPrompt(d.id, repoName) ?? "", "```", "");
  }
  if (taps.length) {
    lines.push("These are a tap on the phone's Opt-ins screen, not something to post. Just say whether they fit:");
    for (const d of taps) lines.push(`- ${d.title}: ${d.pitch}`);
  }
  return lines.join("\n").trimEnd();
}

/**
 * *Let an agent look first*: read the repo, write one file of suggestions, set
 * nothing up. Only offers the page draws with a tick are asked about, and no
 * offer's own prompt is quoted, so nothing here reads as that offer being sent
 * (`optInMarkedIds`). `null` = nothing to suggest about.
 */
export function optInLookPrompt(offered: readonly OptInRow[], repoName: string): string | null {
  const defs = offered.map((r) => BY_ID.get(r.id)).filter((d): d is OptInDef => !!d && optInKind(d) !== "door");
  if (defs.length === 0) return null;
  return [
    `Look at ${repoName} and suggest which of the optional ${BRAND.displayName} features below fit it. Set NONE of them up: this is read-only, and I decide on my phone.`,
    "",
    "- Change no file except the one named below, install nothing, run no build or script of this repo, commit nothing, push nothing.",
    "- Read what you need to judge the fit (README, manifests, CI config, recent commits), briefly.",
    `- Then write \`${BRAND.stateDirName}/${OPT_IN_PICKS_FILE}\` in this repo's root, replacing it if it is there, with exactly this JSON and one entry per feature:`,
    "",
    "```json",
    `{ "picks": [ { "id": "${defs[0]!.id}", "want": true, "why": "one plain sentence about this repo" } ] }`,
    "```",
    "",
    `\`want\` is true or false. \`why\` is one line of at most ${OPT_IN_PICK_WHY_MAX} characters and names what you saw here. Use the ids exactly as written. If you cannot tell for one, leave it out.`,
    "",
    "The features:",
    ...defs.map((d) => `- \`${d.id}\` ${d.title}: ${d.pitch} Cost: ${d.cost}`),
    "",
    "Finish by saying the file is written, in one line.",
  ].join("\n");
}

/** Strict reader for the suggestions, from the file or off the wire: ids outside the catalog, rows
 *  missing a part and repeats are dropped (the first stands), never repaired; `why` is one capped line. */
export function cleanOptInPicks(x: unknown): OptInPick[] {
  if (!Array.isArray(x)) return [];
  const out = new Map<string, OptInPick>();
  for (const raw of x) {
    if (!raw || typeof raw !== "object") continue;
    const o = raw as Record<string, unknown>;
    if (typeof o.id !== "string" || !BY_ID.has(o.id) || out.has(o.id)) continue;
    if (typeof o.want !== "boolean" || typeof o.why !== "string") continue;
    const line = [...o.why.replace(/[\s\p{Cc}\p{Cf}]+/gu, " ").trim()];
    if (!line.length) continue;
    const why = line.length > OPT_IN_PICK_WHY_MAX ? `${line.slice(0, OPT_IN_PICK_WHY_MAX - 1).join("").trimEnd()}…` : line.join("");
    out.set(o.id, { id: o.id, want: o.want, why });
  }
  return [...out.values()];
}

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
function dayName(days: number[]): string {
  return days.length === 0 ? "every day" : days.map((d) => DAYS[d] ?? "?").join(", ");
}
function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/** Strict reader for a row off the wire: unknown state/choice dropped, never rounded. */
export function cleanOptInRow(x: unknown): OptInRow | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  if (typeof o.id !== "string" || typeof o.relevant !== "boolean") return null;
  if (o.state !== "on" && o.state !== "off" && o.state !== "unknown") return null;
  const row: OptInRow = { id: o.id, relevant: o.relevant, state: o.state, detail: typeof o.detail === "string" ? o.detail : "" };
  if (o.choice === "declined" || o.choice === "done") row.choice = o.choice;
  const sent = o.sent as Record<string, unknown> | null | undefined;
  if (sent && typeof sent === "object" && typeof sent.at === "number" && Number.isFinite(sent.at) && sent.at > 0
    && SENT_STATUSES.includes(sent.status as OptInSentStatus)) {
    row.sent = { at: sent.at, status: sent.status as OptInSentStatus };
  }
  if (o.partial === true) row.partial = true;
  return row;
}
