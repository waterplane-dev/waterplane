/**
 * **Opt-ins, as this desktop can see them** — one row per offer in the shared
 * catalog (`OPT_INS`), answering "is this already on in this repo?".
 *
 * Offers are NOT findings. A repo without a pre-push hook is not broken, so
 * nothing here touches `compliance.ts`'s checks, the setup badge, `summarize()`
 * or `ComplianceCheck`; `inspectRepo` neither calls this nor learns of it.
 *
 * **Probes are filesystem + local git, cheap and bounded, and never paid:** no
 * network, no model, no gcloud, no spawning the repo's own code. Each `detail`
 * is one sentence naming what was read. A probe that cannot read answers
 * `unknown` with the reason — never a guessed on/off. `gcp-cleanup` is always
 * `unknown`: the registry's policy lives in the cloud and this desktop cannot
 * see it; the person's own word (`choice: "done"`) is how it is closed.
 *
 * The person's word (`declined` / `done`) is stored apart in `setupprefs.ts`
 * and only STAMPED onto the row here; it never changes `state`.
 *
 * `security-review` needs the intent store, which this module must not import:
 * the route hands in `standingPrompts`.
 *
 * **Was it already sent?** Every agent/schedule offer's words end in its marker
 * (`optInMarker`), so a send is found by the marker in what this desktop holds:
 * posted work rows and live sessions' histories (the route hands them in as
 * `sightings`), plus the time `setupprefs.ts` remembered from a session's
 * history as it was recorded (`noteOptInSends`) — a closed session's history
 * is deleted with it. That stamps `row.sent`, which never changes `state`:
 * sent is not on. The two `apk-*` offers read core's `apkRepoFacts` with the repo's download rule
 * and the synced install list, both handed in by the route (absent ⇒ `unknown`). `requirements` asks the plugin registry
 * through `setupcontrib.ts` whether its fix is registered; `links` asks the links extension
 * (`api.optIn`), whose pins core never reads.
 */
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { existsSync, lstatSync, readFileSync, readdirSync, realpathSync, statSync, type Dirent } from "node:fs";
import { join } from "node:path";
import {
  DEFAULT_AUTOPULL, OPT_INS, OPT_IN_PICKS_FILE, OPT_IN_PICKS_MAX_BYTES, REPOHEALTH_OWN_FILE, cleanOptInPicks, isStandingSchedule, optInMarkedIds, optInMarker, ruleRecurs,
  type AppRepoFacts, type AutoPullConfig, type BranchRules, type HistoryEntry, type Intent, type Lifecycle, type OptInAnswer, type OptInPick, type OptInRow, type OptInSent, type OptInSentStatus, type OptInState,
} from "@waterplane/shared";
import { readdir as readdirAsync, readFile as readFileAsync, stat as statAsync } from "node:fs/promises";
import { apkRepoFacts, appModulesAsync } from "./apkcheck.js";
import { matches } from "./autopull.js";
import { repoSharedDir, repoStateDir } from "./branddirs.js";
import { seriesPathOf } from "./healthwatch.js";
import { contributedFixIds, contributedOptIn, contributedTileState, type TileState } from "./plugins/setupcontrib.js";
import { canReadRepoHealth } from "./repohealth.js";
import { exposureWatchProbe } from "./exposurewatch.js";
import { cachedBranchRules } from "./branchrules.js";
import { LOCAL_CI_SWITCH, isRunnableHook } from "./localcistatus.js";
import { containedReal } from "./paths.js";
import { noteOptInSent, optInChoices, optInSentTimes } from "./setupprefs.js";

export interface OptInDeps {
  /** Prompt text of every standing (recurring, live) schedule aimed at this
   *  worktree; `null` = the intent store cannot be read. */
  standingPrompts(worktree: string): string[] | null;
  /** Fix ids registered right now. Defaults to the plugin registry's. */
  fixIds?(): string[];
  /** What the plugin behind an offer says. Defaults to the plugin registry's. */
  plugin?(id: string, worktree: string): Promise<OptInAnswer | null>;
  /** The person's words. Defaults to the prefs store. */
  choices?(worktree: string): Record<string, "declined" | "done">;
  /** Where this offer's words are held right now (`optInSightings`); `null` = could not be read. */
  sightings?(worktree: string): OptInSighting[] | null;
  /** When a send was last remembered. Defaults to the prefs store. */
  sentTimes?(worktree: string): Record<string, number>;
  /** The CACHED branch rules (never a network read). Defaults to `branchrules.ts`'. */
  rules?(worktree: string): BranchRules | undefined;
  /** This repo's download rule; absent ⇒ the probe answers `unknown`. */
  pullRule?(worktree: string): AutoPullConfig;
  /** The packages the phone lets install by themselves (synced); `null` = no phone sent the list. */
  installAllow?(): string[] | null;
  /** Where a plugin's picture tile stands. Defaults to the plugin registry's. */
  tileState?(pluginId: string): TileState | null;
  /** Does this worktree hold a Connect IQ app / an Android app / an iOS or watchOS app? Default: the file walks below. */
  looksLike?(kind: "garmin" | "android" | "apple", worktree: string): Promise<boolean>;
}

/** One place an offer's marked words are held right now. */
export interface OptInSighting { id: string; at: number; status: OptInSentStatus }

const FILE_CAP = 256 * 1024;
const SCAN_FILES = 50;

type Probe = { relevant: boolean; state: OptInState; detail: string; partial?: true };

function read(p: string): string | null {
  try {
    if (statSync(p).size > FILE_CAP) return null;
    return readFileSync(p, "utf8");
  } catch { return null; }
}

const execFileP = promisify(execFile);

// Async: the GET runs on the loop that pumps every PTY (`tools/hostsyncpins.test.mjs`).
async function git(wt: string, args: string[]): Promise<string | null> {
  try {
    return (await execFileP("git", args, { cwd: wt, encoding: "utf8", timeout: 3000 })).stdout.trim();
  } catch { return null; }
}

const isGitRepo = async (wt: string) => (await git(wt, ["rev-parse", "--git-dir"])) !== null;

function unfit(detail: string): Probe { return { relevant: false, state: "off", detail }; }

function requirements(wt: string, deps: OptInDeps): Probe {
  const ids = (deps.fixIds ?? contributedFixIds)();
  if (!ids.includes("requirements")) return unfit("The requirements extension is not loaded on this desktop, so the offer cannot be set up.");
  // The extension's own "set up" rule (`isSetUp`): its skill file or its build state.
  const skill = ".claude/skills/requirements/SKILL.md";
  const state = "docs/requirements/.state.json";
  if (existsSync(join(wt, skill))) return { relevant: true, state: "on", detail: `${skill} exists.` };
  if (existsSync(join(wt, state))) return { relevant: true, state: "on", detail: `${state} exists.` };
  return { relevant: true, state: "off", detail: `Neither ${skill} nor ${state} exists.` };
}

function decisions(wt: string, deps: OptInDeps): Probe {
  const ids = (deps.fixIds ?? contributedFixIds)();
  if (!ids.includes("decisions")) return unfit("The requirements extension is not loaded on this desktop, so decision records cannot be set up.");
  // The extension's own rule: its skill file, or a record already in the folder (a repo that keeps them by hand).
  const skill = ".claude/skills/decisions/SKILL.md";
  if (existsSync(join(wt, skill))) return { relevant: true, state: "on", detail: `${skill} exists.` };
  let records = 0;
  try { records = readdirSync(join(wt, "docs/decisions")).filter((f) => /^\d{4}-\d{2}-\d{2}-.+\.md$/.test(f)).length; } catch { /* no folder */ }
  if (records) return { relevant: true, state: "on", detail: `docs/decisions/ holds ${records} record${records === 1 ? "" : "s"}.` };
  return { relevant: true, state: "off", detail: `Neither ${skill} nor a record in docs/decisions/ exists.` };
}

function repoHealth(wt: string): Probe {
  if (!canReadRepoHealth(wt)) return unfit("No repo-health engine is available for this repo on this desktop.");
  const p = seriesPathOf(wt);
  return p
    ? { relevant: true, state: "on", detail: `A measured series exists (${p.slice(wt.length + 1)}).` }
    : { relevant: true, state: "off", detail: "No series file has been written yet; nothing has been measured." };
}

async function repoHealthOwn(wt: string): Promise<Probe> {
  if (!canReadRepoHealth(wt)) return unfit("No repo-health engine is available for this repo on this desktop.");
  const rel = REPOHEALTH_OWN_FILE;
  const onDisk = existsSync(join(repoSharedDir(wt), "health.json"));
  const committed = await git(wt, ["show", `HEAD:${rel}`]);
  if (committed === null) {
    if (!(await isGitRepo(wt))) return { relevant: true, state: "unknown", detail: `${rel} could not be read from git: this is not a git repo.` };
    return onDisk
      ? { relevant: true, state: "off", partial: true, detail: `${rel} is written but not committed, and only committed readings run.` }
      : { relevant: true, state: "off", detail: `${rel} does not exist at HEAD.` };
  }
  try {
    const o = JSON.parse(committed) as { readings?: unknown };
    if (Array.isArray(o?.readings) && o.readings.length > 0) {
      return { relevant: true, state: "on", detail: `${rel} is committed at HEAD with ${o.readings.length} reading${o.readings.length === 1 ? "" : "s"}.` };
    }
    return { relevant: true, state: "off", detail: `${rel} is committed at HEAD but declares no readings.` };
  } catch {
    return { relevant: true, state: "unknown", detail: `${rel} at HEAD is not valid JSON, so its readings could not be counted.` };
  }
}

function securityReview(wt: string, deps: OptInDeps): Probe {
  const marker = optInMarker("security-review");
  const prompts = deps.standingPrompts(wt);
  if (prompts === null) return { relevant: true, state: "unknown", detail: "The schedule store could not be read, so a standing review could not be looked for." };
  return prompts.some((t) => t.includes(marker))
    ? { relevant: true, state: "on", detail: "A recurring schedule in this repo carries the security-review marker." }
    : { relevant: true, state: "off", detail: "No recurring schedule in this repo carries the security-review marker." };
}

async function localCi(wt: string): Promise<Probe> {
  if (!(await isGitRepo(wt))) return unfit("This is not a git repo, so there is no push to check.");
  const hooksPath = await git(wt, ["config", "core.hooksPath"]);
  if (hooksPath) {
    const dir = hooksPath.startsWith("/") ? hooksPath : join(wt, hooksPath);
    if (existsSync(join(dir, "pre-push"))) return { relevant: true, state: "on", detail: `core.hooksPath (${hooksPath}) contains a pre-push hook.` };
  }
  const gp = await git(wt, ["rev-parse", "--git-path", "hooks"]);
  if (gp && existsSync(join(gp.startsWith("/") ? gp : join(wt, gp), "pre-push"))) {
    return { relevant: true, state: "on", detail: "The git hooks directory contains a pre-push hook." };
  }
  if (existsSync(join(wt, ".husky", "pre-push"))) return { relevant: true, state: "on", detail: ".husky/pre-push exists." };
  for (const f of ["lefthook.yml", "lefthook.yaml"]) {
    if ((read(join(wt, f)) ?? "").includes("pre-push")) return { relevant: true, state: "on", detail: `${f} configures a pre-push hook.` };
  }
  if ((read(join(wt, ".pre-commit-config.yaml")) ?? "").includes("pre-push")) {
    return { relevant: true, state: "on", detail: ".pre-commit-config.yaml mentions pre-push." };
  }
  return { relevant: true, state: "off", detail: "No pre-push hook found in the git hooks, .husky, lefthook or pre-commit config." };
}

function npmSupplyChain(wt: string): Probe {
  if (!existsSync(join(wt, "package.json"))) return unfit("There is no package.json at the root.");
  const rc = read(join(wt, ".npmrc"));
  if (rc === null) return { relevant: true, state: "off", detail: existsSync(join(wt, ".npmrc")) ? ".npmrc is too large to read." : "There is no root .npmrc." };
  const lines = rc.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith("#") && !l.startsWith(";"));
  const val = (k: string) => {
    for (const l of lines) {
      const m = /^([^=\s]+)\s*=\s*(.*)$/.exec(l);
      if (m && m[1] !== undefined && m[2] !== undefined && m[1].replace(/_/g, "-") === k) return m[2].trim();
    }
    return null;
  };
  const scripts = val("ignore-scripts") === "true";
  const age = val("min-release-age") !== null;
  if (scripts && age) return { relevant: true, state: "on", detail: "The root .npmrc sets ignore-scripts=true and min-release-age." };
  const missing = [!scripts && "ignore-scripts=true", !age && "min-release-age"].filter(Boolean).join(" and ");
  return { relevant: true, state: "off", detail: `The root .npmrc is missing ${missing}.` };
}

const DEPLOY_RE = /gcloud\s+(run\s+deploy|builds\s+submit|artifacts)/;

function gcpCleanup(wt: string): Probe {
  const found: string[] = [];
  for (const f of ["cloudbuild.yaml", "cloudbuild.json"]) if (existsSync(join(wt, f))) found.push(f);
  const files = ["package.json", "Makefile"];
  try {
    for (const n of readdirSync(join(wt, "scripts"), { withFileTypes: true })) {
      if (n.isFile() && files.length < SCAN_FILES) files.push(`scripts/${n.name}`);
    }
  } catch { /* no scripts dir */ }
  for (const f of files) {
    const t = read(join(wt, f));
    if (t && DEPLOY_RE.test(t)) found.push(f);
  }
  if (!found.length) return unfit("No sign of a Google Cloud deploy (cloudbuild file, or gcloud run deploy / builds submit in package.json, Makefile or scripts/).");
  return { relevant: true, state: "unknown", detail: `Deploys to Google Cloud (found in ${found.join(", ")}); this desktop cannot see the registry's cleanup policy, so say when it is done.` };
}

/** Offered only where the remote's rules require `local-ci` unpinned (any token's status counts) and a hook exists.
 *  Rules not read yet ⇒ unfit, never a guess. State = the repo-local git switch. */
async function localCiStatus(wt: string, deps: OptInDeps): Promise<Probe> {
  if (!(await isGitRepo(wt))) return unfit("This is not a git repo.");
  const r = (deps.rules ?? cachedBranchRules)(wt);
  if (!r) return unfit("This desktop has not read the remote's rules yet, so it cannot tell whether a local-ci status is wanted.");
  if (r.mode !== "pr-checks" || !r.requiredChecks.includes("local-ci")) return unfit("The remote's rules do not require a local-ci status.");
  if (r.pinnedChecks?.includes("local-ci")) return unfit("The remote pins local-ci to one GitHub App, so a status posted from here would not count.");
  if (!isRunnableHook(wt, (await git(wt, ["rev-parse", "--git-path", "hooks/pre-push"])) ?? "")) return unfit("There is no runnable pre-push hook here, so there is nothing to report.");
  const on = (await git(wt, ["config", "--get", "--type=bool", LOCAL_CI_SWITCH])) === "true";
  return { relevant: true, state: on ? "on" : "off", detail: on ? `${LOCAL_CI_SWITCH} is on in this repo's git config.` : `${LOCAL_CI_SWITCH} is not set in this repo's git config.` };
}

async function exposureWatch(wt: string): Promise<Probe> {
  if (!(await isGitRepo(wt))) return unfit("This is not a git repo, so there is nothing for the watch to look up.");
  return { relevant: true, ...exposureWatchProbe(wt) };
}

const NO_APP = "No Android app module found in this repo.";

/** The repo's app modules as `apkRepoFacts` reads them. The build list is not needed here. */
function appFacts(wt: string, pull: AutoPullConfig): Promise<AppRepoFacts[]> {
  return apkRepoFacts({ id: "", repoName: "", worktreePath: wt }, [], pull, matches);
}

async function apkDownload(wt: string, deps: OptInDeps): Promise<Probe> {
  const rule = deps.pullRule?.(wt);
  const apps = await appFacts(wt, rule ?? DEFAULT_AUTOPULL);
  if (!apps.length) return unfit(NO_APP);
  if (!rule) return { relevant: true, state: "unknown", detail: "This repo's download rule could not be read." };
  if (!rule.enabled) return { relevant: true, state: "off", detail: "This repo's download rule is off, so each new build stays on the desktop until you download it." };
  const app0 = apps[0];
  if (!app0) return unfit(NO_APP);
  const apk = app0.newestApk;
  if (app0.autoPull.newestMatches === false && apk) {
    const why = rule.maxBytes > 0 && apk.size > rule.maxBytes ? "it is over the rule's size cap" : "it is outside the rule's patterns";
    return { relevant: true, state: "off", partial: true, detail: `The download rule is on but does not take the newest APK (${apk.rel}): ${why}. Downloads › rules changes it.` };
  }
  return { relevant: true, state: "on", detail: "This repo's download rule is on." };
}

async function apkInstall(wt: string, deps: OptInDeps): Promise<Probe> {
  const apps = await appFacts(wt, DEFAULT_AUTOPULL);
  if (!apps.length) return unfit(NO_APP);
  const named = apps.filter((a) => a.pkg);
  if (!named.length) return { relevant: true, state: "unknown", detail: "The app's package name is not a literal in its gradle file, so it could not be looked up." };
  const allow = deps.installAllow?.() ?? null;
  if (!allow) return { relevant: true, state: "unknown", detail: "No phone has told this desktop which apps may install by themselves." };
  const off = named.filter((a) => ![a.pkg!, ...(a.variants ?? [])].some((p) => allow.includes(p)));
  return off.length
    ? { relevant: true, state: "off", detail: `Off for ${off.map((a) => a.pkg).join(", ")}: a new build waits until you tap install.` }
    : { relevant: true, state: "on", detail: `On for ${named.map((a) => a.pkg).join(", ")}. Android's own permission to install is per phone; the app's card there shows it.` };
}

const WALK_SKIP = new Set(["node_modules", "build", "bin", "dist", "gen", ".git", "Pods", "DerivedData", "Carthage"]);
const WALK_MAX_DIRS = 300;

/** Is there a folder, at most three down from `root`, whose entries `hit` accepts? Bounded (300 folders),
 *  async, skips dot and build folders, never follows a link out of the tree (`isDirectory` on a Dirent
 *  is false for a symlink). The one walk behind the tile offers. */
async function someFolder(root: string, hit: (dir: string, ents: Dirent[]) => Promise<boolean>): Promise<boolean> {
  let dirs = 0;
  const walk = async (dir: string, depth: number): Promise<boolean> => {
    if (dirs++ >= WALK_MAX_DIRS) return false;
    let ents: Dirent[];
    try { ents = await readdirAsync(dir, { withFileTypes: true }); } catch { return false; }
    if (await hit(dir, ents)) return true;
    if (depth >= 3) return false;
    for (const e of ents) {
      if (!e.isDirectory() || e.name.startsWith(".") || WALK_SKIP.has(e.name) || /\.(?:xcodeproj|xcworkspace)$/.test(e.name)) continue;
      if (await walk(join(dir, e.name), depth + 1)) return true;
    }
    return false;
  };
  return walk(root, 0);
}

/** A file's text when it is at most `cap` bytes, else null. */
async function smallText(p: string, cap = FILE_CAP): Promise<string | null> {
  try { return (await statAsync(p)).size <= cap ? await readFileAsync(p, "utf8") : null; } catch { return null; }
}

/** A Connect IQ app: a `manifest.xml` whose root is `<iq:manifest`, at most three folders down (a
 *  monorepo's `apps/<name>/`). */
export async function hasConnectIqApp(root: string): Promise<boolean> {
  return someFolder(root, async (dir, ents) => {
    for (const e of ents) {
      if (e.name === "manifest.xml" && e.isFile() && /<iq:manifest\b/.test((await smallText(join(dir, e.name))) ?? "")) return true;
    }
    return false;
  });
}

/** A project file is big (several MB in a large app); it is read, never run. */
const PBXPROJ_CAP = 8 * 1024 * 1024;
/** An iOS / iPadOS / watchOS target in a project.pbxproj: its SDK, deployment target or supported platforms. */
const PBX_APPLE_SIM = /\bSDKROOT = "?(?:iphoneos|watchos)\b|\b(?:IPHONEOS|WATCHOS)_DEPLOYMENT_TARGET = |\bSUPPORTED_PLATFORMS = "[^"]*\b(?:iphone|watch)(?:os|simulator)\b/;
/** A Swift package declaring an iOS or watchOS platform: `.iOS(.v17)`, `.watchOS("10.0")`. */
const SWIFTPM_APPLE_SIM = /\.(?:iOS|watchOS)\s*\(/;

/** Something an iPhone, iPad or Watch simulator runs: an Xcode project (`*.xcodeproj`, also the one a
 *  `*.xcworkspace` sits beside, a Flutter or React Native `ios/`) with an iOS or watchOS target, or a
 *  `Package.swift` declaring one, at most three folders down. Reads text only. */
export async function hasAppleSimApp(root: string): Promise<boolean> {
  return someFolder(root, async (dir, ents) => {
    for (const e of ents) {
      if (e.isDirectory() && e.name.endsWith(".xcodeproj")) {
        if (PBX_APPLE_SIM.test((await smallText(join(dir, e.name, "project.pbxproj"), PBXPROJ_CAP)) ?? "")) return true;
      } else if (e.isFile() && e.name === "Package.swift") {
        if (SWIFTPM_APPLE_SIM.test((await smallText(join(dir, e.name))) ?? "")) return true;
      }
    }
    return false;
  });
}

type TileKind = "garmin" | "android" | "apple";
const TILE_KIND: Record<string, { kind: TileKind; plugin: string; what: string; none: string }> = {
  "garmin-tile": { kind: "garmin", plugin: "ciqkit", what: "Garmin simulator", none: "No Connect IQ manifest.xml (iq:manifest) within three folders of the repo root." },
  "android-tile": { kind: "android", plugin: "android-emulator", what: "Android emulator", none: "No Android app module (com.android.application or applicationId in a build.gradle)." },
  "ios-tile": { kind: "apple", plugin: "xcode-simulator", what: "Xcode simulator", none: "No Xcode project with an iOS or watchOS target, and no Package.swift declaring one, within three folders of the repo root." },
};

function looksLike(kind: TileKind, w: string): Promise<boolean> {
  if (kind === "garmin") return hasConnectIqApp(w);
  if (kind === "apple") return hasAppleSimApp(w);
  return appModulesAsync(w).then((m) => m.length > 0);
}

/** A plugin's picture tile on this repo's card: fits a repo that holds that kind of app while the plugin
 *  is missing or off here (that is how a person learns it exists). Once it runs with a tile, the set-up
 *  page's Simulators section is its switch, so the offer steps back (`relevant: false`) rather than draw
 *  a second one; its detail says whether this card shows it (the host's `plugin-tile-repos.json`, read). */
async function tileOffer(id: string, wt: string, deps: OptInDeps): Promise<Probe> {
  const k = TILE_KIND[id]!;
  const fits = await (deps.looksLike ?? looksLike)(k.kind, wt);
  if (!fits) return unfit(k.none);
  const t = (deps.tileState ?? contributedTileState)(k.plugin);
  if (!t) return { relevant: true, state: "off", detail: `The ${k.plugin} plugin is not on this desktop: add it under Settings › Plugins, then this card can show the ${k.what}.` };
  if (!t.enabled) return { relevant: true, state: "off", detail: `${t.name} is switched off on this desktop (Settings › Plugins).` };
  if (!t.live) return { relevant: true, state: "unknown", detail: `${t.name} is on but not running, so its tile cannot be shown right now.` };
  const here = realOf(wt);
  return t.repos.some((r) => r === wt || realOf(r) === here)
    ? { relevant: false, state: "on", detail: `${t.name} shows its tile on this repo's card (Simulators, on this page).` }
    : { relevant: false, state: "off", detail: `${t.name} runs here; switch its tile on under Simulators, on this page.` };
}

/** Off with the extension off too: the card then says where it is switched on. */
async function links(wt: string, deps: OptInDeps): Promise<Probe> {
  const a = await (deps.plugin ?? contributedOptIn)("links", wt);
  return { relevant: true, ...(a ?? { state: "off" as const, detail: "The links extension is off on this desktop, so no links are kept." }) };
}

/** One row per catalog entry, in catalog order. Never throws: a probe that does becomes `unknown`. */
export async function inspectOptIns(worktree: string, deps: OptInDeps): Promise<OptInRow[]> {
  const choices = (deps.choices ?? optInChoices)(worktree);
  let held: OptInSighting[] = [];
  try { held = deps.sightings?.(worktree) ?? []; } catch { /* unreadable ⇒ only what was remembered */ }
  let remembered: Record<string, number> = {};
  try { remembered = (deps.sentTimes ?? optInSentTimes)(worktree); } catch { /* none */ }
  const probes: Record<string, () => Probe | Promise<Probe>> = {
    "requirements": () => requirements(worktree, deps),
    "decisions": () => decisions(worktree, deps),
    "repo-health": () => repoHealth(worktree),
    "repo-health-own": () => repoHealthOwn(worktree),
    "security-review": () => securityReview(worktree, deps),
    "local-ci": () => localCi(worktree),
    "npm-supply-chain": () => npmSupplyChain(worktree),
    "gcp-cleanup": () => gcpCleanup(worktree),
    "exposure-watch": () => exposureWatch(worktree),
    "links": () => links(worktree, deps),
    "apk-download": () => apkDownload(worktree, deps),
    "apk-install": () => apkInstall(worktree, deps),
    "local-ci-status": () => localCiStatus(worktree, deps),
    "garmin-tile": () => tileOffer("garmin-tile", worktree, deps),
    "android-tile": () => tileOffer("android-tile", worktree, deps),
    "ios-tile": () => tileOffer("ios-tile", worktree, deps),
  };
  return Promise.all(OPT_INS.map(async (d) => {
    let p: Probe;
    try { p = (await probes[d.id]?.()) ?? { relevant: false, state: "unknown", detail: "This desktop has no probe for this offer." }; }
    catch (err) { p = { relevant: true, state: "unknown", detail: `The probe failed: ${err instanceof Error ? err.message : String(err)}` }; }
    const row: OptInRow = { id: d.id, ...p };
    const c = choices[d.id];
    if (c) row.choice = c;
    const sent = sentOf(d.id, held, remembered[d.id]);
    if (sent) row.sent = sent;
    return row;
  }));
}

/**
 * What an agent asked to look suggested (`optInLookPrompt`), off the repo's own state dir. Repo bytes:
 * a plain file inside the worktree, bounded, strictly cleaned, and only ever SHOWN. Anything else is none.
 */
export function readOptInPicks(worktree: string): OptInPick[] {
  try {
    const p = containedReal(worktree, join(repoStateDir(worktree), OPT_IN_PICKS_FILE));
    if (!p) return [];
    const st = lstatSync(p);
    if (!st.isFile() || st.size > OPT_IN_PICKS_MAX_BYTES) return [];
    return cleanOptInPicks((JSON.parse(readFileSync(p, "utf8")) as { picks?: unknown } | null)?.picks);
  } catch { return []; }
}

function realOf(p: string): string { try { return realpathSync(p); } catch { return p; } }

/** The prompt texts of the live recurring schedules whose cwd is `worktree` — the route's `standingPrompts`. */
export function standingPromptsOf(intents: readonly Intent[], worktree: string, now = Date.now()): string[] {
  const wt = realOf(worktree);
  const out: string[] = [];
  for (const i of intents) {
    if (i.archived || i.payload.kind !== "prompt" || i.trigger.kind !== "at") continue;
    if (!ruleRecurs(i.trigger.rule) || !isStandingSchedule({ rule: i.trigger.rule, nextAt: i.nextAt, lastOccurrence: i.lastOccurrence }, now)) continue;
    if (realOf(i.cwd) !== wt) continue;
    out.push(i.payload.steps.join("\n"));
  }
  return out;
}

const ROW_STATUS: Record<Lifecycle, OptInSentStatus> = {
  queued: "waiting", blocked: "waiting", starting: "waiting", running: "running", done: "done", failed: "failed", canceled: "canceled",
};

/**
 * The last send of one offer: the newest place its words are held now, else
 * the remembered time as `ended`. A remembered time NEWER than everything held
 * means a later send whose session already closed — that one wins.
 */
export function sentOf(id: string, held: readonly OptInSighting[], rememberedAt?: number): OptInSent | undefined {
  let best: OptInSighting | undefined;
  for (const h of held) if (h.id === id && (!best || h.at > best.at)) best = h;
  if (rememberedAt && (!best || rememberedAt > best.at)) return { at: rememberedAt, status: "ended" };
  return best ? { at: best.at, status: best.status } : undefined;
}

/** Where marked words are held now: posted prompt rows in this worktree (by
 *  lifecycle) and live sessions' histories (`open`). The route's `sightings`. */
export function optInSightings(
  worktree: string,
  intents: readonly Intent[],
  sessions: readonly { cwd: string; history: readonly HistoryEntry[] }[],
): OptInSighting[] {
  const wt = realOf(worktree);
  const out: OptInSighting[] = [];
  for (const i of intents) {
    if (i.payload.kind !== "prompt" || realOf(i.cwd) !== wt) continue;
    for (const id of optInMarkedIds(i.payload.steps.join("\n"))) out.push({ id, at: i.createdAt, status: ROW_STATUS[i.state] ?? "waiting" });
  }
  for (const s of sessions) {
    if (realOf(s.cwd) !== wt) continue;
    for (const e of s.history) for (const id of optInMarkedIds(e.text)) out.push({ id, at: e.sentAt, status: "open" });
  }
  return out;
}

/** A session's history changed: remember any offer whose words it was sent,
 *  so the card still knows once the session (and its history) is gone. */
export function noteOptInSends(cwd: string, entries: readonly HistoryEntry[]): void {
  for (const e of entries) for (const id of optInMarkedIds(e.text)) noteOptInSent(cwd, id, e.sentAt);
}
