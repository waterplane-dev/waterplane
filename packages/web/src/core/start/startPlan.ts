/**
 * What one tap on the start page's button does, and every sentence around it. Pure (node-tested).
 *
 * `planOf` is the one decision: the button's words (`planLabel`), its glyph and the tap all read the same plan, so
 * the button cannot say one thing and do another. Words that the send sheet already has are the send sheet's
 * (`sendLabel`, `offlineLabel`, `sendBlocker`, `whenWords`), never a second wording.
 */
import { whenAt } from "../../waiting/times.ts";
import { repoLabel, repoShown, type PromptRouteScreen, type RepoTarget, type SessionInfo } from "@waterplane/shared";
import { tabLabel } from "../../sessionTabs.ts";
import { whenWords, launchWords, offlineLabel, previewOf, quickTimes, sendBlocker, sendLabel, type SendIntent, type SendNames, type SendTarget, type SendWhen } from "../../sendIntent.ts";
import type { ListRead } from "../../listRead.ts";
import { TITLE } from "../../sheetNames.ts";
import { repoOfCwd } from "../launcher/model.ts";
import { atWhen, type StartChoices, type StartWhen, type StartWorld } from "./startLogic.ts";

type Resets = Parameters<typeof previewOf>[1];

export interface PlanFacts extends StartWorld {
  text: string;
  /** Pictures and files held for this box. */
  files: number;
  /** The repo's build buttons as last listed; null: never listed. */
  builds(cwd: string): readonly { id: string; params?: readonly unknown[] }[] | null;
  resets?: Resets;
  /** `noRepoWords`: said while `repos` is empty. */
  noRepos: string;
}

/** Why there is no repo to pick. "None" is a claim about the desktop, made only once its list was read. */
export function noRepoWords(read: ListRead, online: boolean): string {
  if (read === "unread") return online ? "Waiting for the desktop's list of repos. Your words stay in the box." : "The list of repos comes once the desktop is reached. Your words stay in the box.";
  return read === "empty" ? "No repos on this desktop yet. Your words stay in the box." : "Every repo is hidden on this phone. Your words stay in the box.";
}

export type StartPlan =
  | { do: "send"; intent: SendIntent }
  | { do: "backlog"; dirs: string[] }
  | { do: "open"; screen: PromptRouteScreen; repoId: string | null }
  | { do: "builds"; repoId: string }
  /** The send sheet, seeded: what this box cannot hold (a repeat). */
  | { do: "sheet"; intent: SendIntent }
  /** Something is missing; the tap opens that choice. `why`: said under the box. */
  | { do: "pick"; what: "repo" | "when" | "words"; why?: string }
  /** There is no repo to pick, and `why`: the tap can only say it. */
  | { do: "wait"; why: string };

/** The screens the words may name that are about one repo: opened on it when it is known. */
const OF_REPO: ReadonlySet<PromptRouteScreen> = new Set(["backlog", "gallery", "files"]);
export const NEEDS_REPO: ReadonlySet<PromptRouteScreen> = new Set(["gallery", "files"]);
const SCREEN: Partial<Record<PromptRouteScreen, string>> = {
  usage: TITLE.tokens, backlog: "Backlog", schedules: "what starts by itself", questions: TITLE.questions,
  settings: TITLE.settings, gallery: TITLE.gallery, files: "Files",
};
export const screenName = (s: PromptRouteScreen): string => SCREEN[s] ?? "your apps"; // an extension's screen, behind its door

const tomorrowMorning = (): number => quickTimes().find((q) => q.key === "tom")?.at ?? Date.now();
const isSendWhen = (w: StartWhen): w is SendWhen => w.kind !== "backlog" && w.kind !== "repeat" && w.kind !== "time";

/** The choices as the send sheet's own intent. `refs`: the parked files' paths, already words. */
export function intentOf(c: StartChoices, f: Pick<PlanFacts, "repos" | "sessions">, text: string): SendIntent {
  const dirs = c.repos.v.map((id) => f.repos.find((r) => r.id === id)?.worktreePath).filter((d): d is string => !!d);
  const s = c.session.v ? f.sessions.find((x) => x.id === c.session.v) : undefined;
  const launch = c.launch.v ? { launch: c.launch.v } : {};
  const target: SendTarget = s ? { kind: "session", sessionId: s.id, cwd: s.cwd }
    : dirs.length > 1 ? { kind: "repos", dirs, ...launch } : { kind: "repo", cwd: dirs[0] ?? "", ...launch };
  const w = c.when.v;
  // A repeat is set in the send sheet, which opens on its first start, never on "now".
  const when: SendWhen = isSendWhen(w) ? w : w.kind === "repeat" ? atWhen(w.at ?? tomorrowMorning()) : { kind: "now" };
  // `launchChosen`: the model is on this box's own chip, so the per-launch ask is not posed on top.
  return { prompts: [text], target, when, sequential: target.kind === "repos" && when.kind === "idle", launchChosen: true };
}

export function planOf(c: StartChoices, f: PlanFacts): StartPlan {
  const repoId = c.repos.v[0];
  if (c.act.v === "open" && c.screen && !f.files && (repoId || !NEEDS_REPO.has(c.screen)))
    return { do: "open", screen: c.screen, repoId: OF_REPO.has(c.screen) ? repoId ?? null : null };
  if (!repoId) return f.repos.length ? { do: "pick", what: "repo" } : { do: "wait", why: f.noRepos };
  const cwd = f.repos.find((r) => r.id === repoId)?.worktreePath ?? "";
  if (c.act.v === "build" && !f.files) {
    const list = f.builds(cwd), only = list?.length === 1 ? list[0] : undefined;
    // One that asks for something first has a form, and several are a choice: both are the build screen's.
    if (!only || only.params?.length || !isSendWhen(c.when.v) || c.when.v.kind !== "now") return { do: "builds", repoId };
    return { do: "send", intent: { prompts: [f.text], target: { kind: "shell", cwd, buildId: only.id }, when: { kind: "now" }, sequential: false } };
  }
  if (!f.text.trim() && !f.files) return { do: "pick", what: "words" };
  // A file lands in ONE repo's inbox and its path is in the words, so a second repo could not open it.
  if (f.files && c.repos.v.length > 1) return { do: "pick", what: "repo", why: "A picture or file goes into one repo. Pick one, or take it out." };
  if (c.when.v.kind === "time") return { do: "pick", what: "when" };
  const intent = intentOf(c, f, f.text);
  if (c.when.v.kind === "backlog") return { do: "backlog", dirs: intent.target.kind === "repos" ? intent.target.dirs : [cwd] };
  if (c.when.v.kind === "repeat") return { do: "sheet", intent };
  // The parked files' paths become the words, so a box with only a picture is not an empty prompt.
  const blocker = sendBlocker({ ...intent, prompts: [f.text.trim() || "a picture"] }, previewOf(intent.when, f.resets));
  return blocker ? { do: "pick", what: "when", why: blocker } : { do: "send", intent };
}

/** What a tap would do, without the words it would send: two plans that share it are one promise on the button. */
export function planMeaning(p: StartPlan): string {
  return JSON.stringify("intent" in p ? { do: p.do, ...p.intent, prompts: [] } : p.do === "pick" ? { do: p.do, what: p.what } : p.do === "wait" ? { do: p.do } : p);
}

/** Everything on the button that the person put there: the words and the choices they made. */
export const ownInput = (text: string, c: StartChoices): string =>
  JSON.stringify([text, ...[c.repos, c.session, c.when, c.launch, c.act].map((x) => (x.by === "you" ? x.v : null))]);

/** What the button promises (`planMeaning`), under which input of the person's, and when that last changed without them. */
export interface Shown { meaning: string; own: string; at: number }
/** A tap within this long of such a change was meant for what the button said before it. */
export const LANDED_MS = 400;
/** Whatever changed it (the link that went, the chosen session that closed): it changed under the finger. */
export function shownNext(was: Shown | null, meaning: string, own: string, now: number): Shown {
  if (was?.meaning === meaning) return { ...was, own };
  return { meaning, own, at: was && was.own === own ? now : 0 };
}

/** A session by the name its tab and its row in the list wear, so what is picked here is what is seen below. */
export function sessionName(s: SessionInfo, repos: readonly RepoTarget[]): string {
  const r = repoOfCwd(repos, s.cwd);
  return r ? tabLabel(s, repoLabel(r), repoShown(r)) : tabLabel(s, "");
}
/** "a", "a and b", "a, b and c". */
const listed = (names: readonly string[]): string =>
  names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;

const plural = (n: number, one: string): string => (n === 1 ? one : `${n} ${one}s`);

/** Without the model: its chip stands right above the button, and the repo and the time are what a tap must not get wrong. */
const bare = (i: SendIntent): SendIntent =>
  i.target.kind === "repo" || i.target.kind === "repos" ? { ...i, target: { ...i.target, launch: undefined } } : i;
/** The button's words: what the tap does, never "OK". */
export function planLabel(p: StartPlan, n: SendNames & { repoById(id: string): string }, o: { offline: boolean; resets?: Resets }): string {
  switch (p.do) { // closed: this file makes the plan
    case "send": { const l = sendLabel(bare(p.intent), n, previewOf(p.intent.when, o.resets)); return o.offline ? offlineLabel(l) : l; }
    case "backlog": return p.dirs.length === 1 ? `Add to ${n.repoName(p.dirs[0] ?? "")}'s backlog` : `Add to ${plural(p.dirs.length, "backlog")}`;
    case "open": return `Open ${screenName(p.screen)}${p.repoId ? ` of ${n.repoById(p.repoId)}` : ""}`;
    case "builds": return `Open ${n.repoById(p.repoId)}'s builds`;
    case "sheet": return "Set how often it repeats…";
    case "wait": return "No repo to pick yet";
    case "pick": return p.what === "repo" ? "Pick the repo" : p.what === "when" ? "Pick the time" : "Write what should be done";
  }
}

/** The other ways to give the same words away, as the message box's chevron offers them: now, when it is free, the
 *  backlog. The one the button does already is out, and so is one that would first ask for something. */
export function otherWays(c: StartChoices, f: PlanFacts): { when: StartWhen; plan: Extract<StartPlan, { do: "send" | "backlog" }> }[] {
  const now = planMeaning(planOf(c, f));
  return ([{ kind: "now" }, { kind: "idle" }, { kind: "backlog" }] as const).flatMap((when) => {
    const plan = planOf({ ...c, when: { v: when, by: "you" } }, f);
    return (plan.do === "send" || plan.do === "backlog") && planMeaning(plan) !== now ? [{ when, plan }] : [];
  });
}

/** What the picture sheet can do besides "Add": the button's own plan with that picture in the box, and "when it's free". */
export interface StartOffer { label: string; meaning: string; choices: StartChoices; free: { meaning: string; choices: StartChoices } | null }
/** Null: there is nothing a tap could go on to (no repo to pick, a repeat to set). What was named on a tapped button is
 *  the person's choice from then on (`by: "you"`), so words that change meanwhile cannot send it elsewhere. */
export function startOffer(c: StartChoices, f: PlanFacts, label: (p: StartPlan) => string): StartOffer | null {
  const g = { ...f, files: f.files + 1 }, plan = planOf(c, g);
  if (plan.do !== "send" && plan.do !== "backlog" && plan.do !== "pick") return null;
  const mine: StartChoices = plan.do === "pick" ? c : {
    ...c, repos: { ...c.repos, by: "you" }, session: { ...c.session, by: "you" }, when: { ...c.when, by: "you" }, act: { v: "run", by: "you" },
    ...(c.launch.v ? { launch: { ...c.launch, by: "you" as const } } : {}),
  };
  const idle: StartChoices = { ...mine, when: { v: { kind: "idle" }, by: "you" } }, later = planOf(idle, g);
  const words = plan.do === "backlog" ? "put it in the backlog" : label(plan);
  return {
    label: words.charAt(0).toLowerCase() + words.slice(1), meaning: planMeaning(plan), choices: mine,
    free: plan.do === "send" && plan.intent.when.kind === "now" && later.do === "send" ? { meaning: planMeaning(later), choices: idle } : null,
  };
}

// ── The line under the box ───────────────────────────────────────────

export interface StartNote { tone: "ask" | "plain" | "warn"; text: string; /** The one-tap repos are drawn under it. */ repos: boolean }

export const WHICH_REPO = "Which repo?";

/** The one sentence between the box and the button, or null when the chips say it all. `typing`: words are still coming, so
 *  nothing is asked yet. */
export function startNote(c: StartChoices, p: StartPlan, o: { typing: boolean; offline: boolean }): StartNote | null {
  if (p.do === "wait") return { tone: "plain", text: p.why, repos: false };
  const missing = p.do === "pick" && p.what === "repo" && !p.why;
  if (o.offline) {
    if (missing) return { tone: "ask", text: `No connection, so pick the repo. It starts when the desktop is reached.`, repos: true };
    return c.repos.by === "default" && c.repos.v.length ? { tone: "plain", text: "No connection, so this is the repo you used last. It starts when the desktop is reached.", repos: false } : null;
  }
  if (missing && o.typing) return null;
  if (p.do === "pick" && p.why) return { tone: "warn", text: p.why, repos: p.what === "repo" };
  if (missing) return { tone: "ask", text: WHICH_REPO, repos: true };
  if (p.do === "pick" && p.what === "when") return { tone: "ask", text: "At what time?", repos: false };
  return null;
}

// ── The chips ────────────────────────────────────────────────────────

export type ChipKind = "act" | "repo" | "session" | "when" | "model";
export interface StartChip { kind: ChipKind; label: string; by: "you" | "words" | "default"; /** Several names: drawn whole, over lines. */ wrap?: boolean }

/** One chip per answer that means something for this plan: a session has its own model, a backlog item no session. */
export function startChips(c: StartChoices, p: StartPlan, f: Pick<PlanFacts, "repos" | "sessions" | "launch" | "resets">): StartChip[] {
  const out: StartChip[] = [];
  const repo = (id: string | undefined): RepoTarget | undefined => f.repos.find((r) => r.id === id);
  const one = repo(c.repos.v[0]);
  const running = p.do !== "open" && p.do !== "builds" && !(p.do === "send" && p.intent.target.kind === "shell");
  if (!running) out.push({ kind: "act", label: p.do === "open" ? "a screen" : "a build", by: c.act.by });
  // Several are all named: one tap starts work in each, and one of them may be wrong.
  if (c.repos.v.length && !(p.do === "open" && !p.repoId))
    out.push(c.repos.v.length === 1 && one ? { kind: "repo", label: repoShown(one), by: c.repos.by }
      : { kind: "repo", label: listed(c.repos.v.map((id) => { const r = repo(id); return r ? repoShown(r) : id; })), by: c.repos.by, wrap: true });
  if (!running) return out;
  const w = c.when.v, s = f.sessions.find((x) => x.id === c.session.v);
  if (!c.repos.v.length) { // the repo is still open; a time that was understood is shown already
    if (c.when.by !== "default") out.push({ kind: "when", label: whenLabel(w, f.resets), by: c.when.by });
    return out;
  }
  if (w.kind !== "backlog" && c.repos.v.length === 1) out.push({ kind: "session", label: s ? sessionName(s, f.repos) : "new session", by: c.session.by });
  out.push({ kind: "when", label: whenLabel(w, f.resets), by: c.when.by });
  if (!s && w.kind !== "backlog") out.push({ kind: "model", label: modelLabel(c, f), by: c.launch.by });
  return out;
}

export function whenLabel(w: StartWhen, resets?: Resets): string {
  if (w.kind === "backlog") return "backlog";
  if (w.kind === "repeat") return "repeats";
  if (w.kind === "time") return "at what time?";
  const at = previewOf(w, resets);
  return w.kind === "at" && at !== null ? whenAt(at, Date.now()) : whenWords(w, at);
}
/** Nobody chose a model: a start now takes this phone's defaults, a later one the desktop's own (`repoItemOpts`). */
const modelLabel = (c: StartChoices, f: Pick<PlanFacts, "launch">): string => {
  const l = c.launch.v ?? (c.when.v.kind === "now" ? f.launch : null);
  return l && (l.model || l.effort || l.backend) ? launchWords(l) : "the default model";
};

// ── The receipt ──────────────────────────────────────────────────────

/** What a start of a new session says; every other send says its own (`dispatchPlan.ts`). */
export const startedWords = (repo: string, offline: boolean): string =>
  offline ? `Waits to be sent, then starts in ${repo}.` : `Started in ${repo}.`;
export const filedWords = (repos: readonly string[], offline: boolean): string =>
  `${offline ? "Goes on" : "On"} the backlog of ${listed(repos) || "that repo"}${offline ? " when the desktop is reached" : ""}. Nothing started.`;
