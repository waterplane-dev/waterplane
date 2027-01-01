/**
 * What the start page's box has decided, and who decided it. Pure (node-tested).
 *
 * Every choice carries `by`: `you` (tapped), `words` (filled in from the words, `shared/routewords.ts`) or `default`.
 * The words fill what nobody tapped and never replace a tap. What they fill is worked out anew at every look and never
 * kept (`fillIn`), so it cannot belong to older words, and a repo or session that is gone is dropped, not guessed.
 * What a choice DOES is `startPlan.ts`'s.
 */
import { DEFAULT_GRACE_MIN, PROMPT_ROUTE_SCREENS, isWorkspaceTarget, repoLabel, repoShown, routeAtMs, routeByWords, type LaunchOpts, type PromptRoute, type PromptRouteScreen, type RecentSession, type RepoTarget, type RouteWords, type RouteWorld, type SessionInfo } from "@waterplane/shared";
import { windowIn, type SendWhen } from "../../sendIntent.ts";
import { repoOfCwd } from "../launcher/model.ts";

export type ChoiceBy = "you" | "words" | "default";
export interface Choice<T> { v: T; by: ChoiceBy }

/** The send sheet's WHEN, plus what only this box can hold: the backlog, a repeat (the sheet sets it), and "at a time
 *  nobody could read", which must be asked and never becomes now. */
export type StartWhen = SendWhen | { kind: "backlog" } | { kind: "repeat"; at?: number } | { kind: "time" };
export type StartAct = "run" | "build" | "open";

export interface StartChoices {
  /** Repo ids. Empty: nobody knows yet. */
  repos: Choice<string[]>;
  /** An open session of the one repo; null is a new one. */
  session: Choice<string | null>;
  when: Choice<StartWhen>;
  /** null: the new-session defaults. */
  launch: Choice<LaunchOpts | null>;
  act: Choice<StartAct>;
  screen?: PromptRouteScreen;
  /** What the words fit when they fit several: offered first, never chosen. */
  guesses: string[];
  /** The repo tapped before the page was cut to another one (`recut`): back once every tab is. */
  aside?: Choice<string[]>;
}

export const NO_CHOICES: StartChoices = {
  repos: { v: [], by: "default" }, session: { v: null, by: "default" }, when: { v: { kind: "now" }, by: "default" },
  launch: { v: null, by: "default" }, act: { v: "run", by: "default" }, guesses: [],
};

/** What the choices are read against. `sessions` and `repos` are the lists as they are NOW. */
export interface StartWorld {
  repos: readonly RepoTarget[];
  sessions: readonly SessionInfo[];
  /** The new-session defaults. */
  launch: LaunchOpts;
  /** Model names the default backend offers (`modelChoices`); a suggested one outside them is dropped. */
  models: readonly string[];
}

const open = (w: StartWorld, id: string | null | undefined): SessionInfo | undefined => (id ? w.sessions.find((s) => s.id === id && s.running) : undefined);
const repoOf = (w: StartWorld, id: string | undefined): RepoTarget | undefined => w.repos.find((r) => r.id === id);

/** Is a session one of this repo's? By the app's own rule for the checkout a folder is in (`repoOfCwd`), so a topic folder
 *  is its workspace's. A session in a worktree is its repo's too: that is the repo the desktop names it under. */
export function sessionIn(repos: readonly RepoTarget[], r: RepoTarget, s: Pick<SessionInfo, "cwd">): boolean {
  const at = repoOfCwd(repos, s.cwd);
  return !!at && (at.id === r.id || (r.isPrimary && repoLabel(at) === repoLabel(r)));
}

/** A session fits when it is open and is one of the one repo that is chosen. */
function sessionFits(w: StartWorld, repoIds: readonly string[], id: string | null): boolean {
  const s = open(w, id), r = repoIds.length === 1 ? repoOf(w, repoIds[0]) : undefined;
  return !!s && !!r && sessionIn(w.repos, r, s);
}

/** The answer's WHEN as this box holds it. */
function whenOf(route: PromptRoute, now: number, tz?: string): StartWhen {
  const at = routeAtMs(route.at, now, tz);
  switch (route.when) {
    case "now": return { kind: "now" };
    case "free": return { kind: "idle" };
    case "at": return at === undefined ? { kind: "time" } : atWhen(at);
    case "reset": return windowIn(true);
    case "backlog": return { kind: "backlog" };
    case "repeat": return { kind: "repeat", ...(at !== undefined ? { at } : {}) };
    // A word a newer desktop knows: asked, never started now.
    default: return { kind: "time" };
  }
}
export const atWhen = (at: number): SendWhen => ({ kind: "at", rule: { kind: "once", at, offsetMin: 0 }, graceMin: DEFAULT_GRACE_MIN });

/** What the words mean, over the choices: only where nobody tapped. */
export function applyRoute(c: StartChoices, route: PromptRoute, w: StartWorld, o: { now: number; tz?: string; files: boolean }): StartChoices {
  const known = [...new Set(route.repoIds)].filter((id) => repoOf(w, id));
  // Several repos are a sweep, and a sweep never holds a workspace (`sweepRepos`).
  const swept = known.length > 1 ? known.filter((id) => !isWorkspaceTarget(repoOf(w, id))) : known;
  const guesses = known;
  const mine = c.repos.by === "you";
  const repos: Choice<string[]> = mine ? c.repos : route.sure && swept.length ? { v: swept, by: "words" } : { v: [], by: "default" };
  const session: Choice<string | null> = c.session.by === "you" ? c.session
    : route.sessionId && sessionFits(w, repos.v, route.sessionId) ? { v: route.sessionId, by: "words" } : { v: null, by: "default" };
  const when = whenOf(route, o.now, o.tz);
  const model = w.models.find((m) => m.toLowerCase() === route.model);
  // A picture or a file is something for an agent: neither a build nor a screen takes one.
  const screen = PROMPT_ROUTE_SCREENS.find((s) => s === route.screen);
  const act: Choice<StartAct> = c.act.by === "you" ? c.act
    : !o.files && (route.do === "build" || (route.do === "open" && screen)) ? { v: route.do, by: "words" } : { v: "run", by: "default" };
  return {
    repos, session,
    when: c.when.by === "you" ? c.when : { v: when, by: when.kind === "now" ? "default" : "words" },
    launch: c.launch.by === "you" ? c.launch : model ? { v: { ...w.launch, model }, by: "words" } : { v: null, by: "default" },
    act, ...(screen ? { screen } : {}), guesses, ...(c.aside ? { aside: c.aside } : {}),
  };
}

/** Only what a person picked. */
export function onlyMine(c: StartChoices): StartChoices {
  const mine = <T>(x: Choice<T>, none: Choice<T>): Choice<T> => (x.by === "you" ? x : none);
  return {
    repos: mine(c.repos, NO_CHOICES.repos), session: mine(c.session, NO_CHOICES.session), when: mine(c.when, NO_CHOICES.when),
    launch: mine(c.launch, NO_CHOICES.launch), act: mine(c.act, NO_CHOICES.act), guesses: [],
    ...(c.screen && c.act.by === "you" ? { screen: c.screen } : {}), ...(c.aside ? { aside: c.aside } : {}),
  };
}

/** The repos and open sessions as the list of words reads them. A worktree is its repo's; a shell would run the words. */
export function wordsWorld(byUse: readonly RepoTarget[], sessions: readonly SessionInfo[]): RouteWorld {
  const main = byUse.filter((r) => r.isPrimary);
  return {
    repos: main.map((r) => ({ id: r.id, names: [...new Set([repoShown(r), r.repoName])] })),
    sessions: sessions.flatMap((s) => {
      const r = s.running && s.tabTitle && s.backend !== "shell" ? main.find((x) => sessionIn(byUse, x, s)) : undefined;
      return r ? [{ id: s.id, title: s.tabTitle ?? "", repoId: r.id }] : [];
    }),
  };
}

/** The choices with what the words fill in. `words` null: the setting is off. Read, never written back. */
export function fillIn(c: StartChoices, text: string, words: RouteWords | null, known: RouteWorld, w: StartWorld, o: { now: number; tz?: string; files: boolean }): StartChoices {
  return words && text.trim() ? applyRoute(onlyMine(c), routeByWords(text, words, known, o), w, o) : onlyMine(c);
}

/** The person's answer to one chip, given about the repo `shown` on the button, which is therefore theirs from now on:
 *  words typed later that moved it would throw the tapped session away, or start at the tapped time somewhere else. */
export function pickChoice(c: StartChoices, next: Partial<StartChoices>, shown: Choice<string[]>): StartChoices {
  return { ...c, ...(shown.v.length ? { repos: { v: shown.v, by: "you" as const } } : {}), ...next };
}

/** A repo the person tapped. A session of another repo goes with the old one. */
export function pickRepos(c: StartChoices, ids: string[], w: StartWorld): StartChoices {
  return { ...c, repos: { v: ids, by: "you" }, session: sessionFits(w, ids, c.session.v) ? c.session : { v: null, by: "default" } };
}

/** The page is cut to one repo (`repoCut.ts`): the box starts there, as if tapped, until another is. Read, never written
 *  back, so taking the cut away gives the box back what it had. */
export function standingRepo(c: StartChoices, id: string | null): StartChoices {
  return id === null || c.repos.by === "you" ? c : { ...c, repos: { v: [id], by: "you" } };
}

/** The page was just cut to a repo, or the cut taken away (null). The later choice counts, so a repo tapped before gives
 *  way, and returns with every tab unless another was tapped since. */
export function recut(c: StartChoices, id: string | null): StartChoices {
  if (id !== null) return c.repos.by === "you" ? { ...c, repos: NO_CHOICES.repos, aside: c.repos } : c;
  if (!c.aside) return c;
  const { aside, ...rest } = c;
  return c.repos.by === "you" ? rest : { ...rest, repos: aside };
}

/** The choices as they stand against the lists NOW: a repo or session that has gone since is out, so the button never
 *  names something that is not there. `fallback`: the repo to start from when nobody can be asked (offline, only one). */
export function settle(c: StartChoices, w: StartWorld, fallback?: string | null): StartChoices {
  const kept = c.repos.v.filter((id) => repoOf(w, id));
  const repos: Choice<string[]> = kept.length ? (kept.length === c.repos.v.length ? c.repos : { ...c.repos, v: kept })
    : { v: fallback && repoOf(w, fallback) ? [fallback] : [], by: "default" };
  const session = c.session.v && !sessionFits(w, repos.v, c.session.v) ? { v: null, by: "default" as const } : c.session;
  return repos === c.repos && session === c.session ? c : { ...c, repos, session };
}

/** The repos of this phone's lists, last used first; never used ones follow in the order they came. A session in a
 *  folder inside one (a workspace's topic) is a use of it. */
export function reposByUse(repos: readonly RepoTarget[], sessions: readonly SessionInfo[], recent: readonly RecentSession[]): RepoTarget[] {
  const at = new Map<string, number>();
  const note = (cwd: string, t: number | undefined) => { const p = t ? repoOfCwd(repos, cwd)?.worktreePath : undefined; if (t && p) at.set(p, Math.max(t, at.get(p) ?? 0)); };
  for (const r of recent) note(r.cwd, r.lastActive);
  for (const s of sessions) note(s.cwd, Math.max(s.lastTurnAt ?? 0, s.turnStartedAt ?? 0));
  return repos.map((r, i) => ({ r, i, t: at.get(r.worktreePath) ?? 0 })).sort((a, b) => b.t - a.t || a.i - b.i).map((x) => x.r);
}

/** The one-tap repos under "Which repo?": what the words fit, then the last used. */
export function topRepos(c: StartChoices, byUse: readonly RepoTarget[], n = 3): RepoTarget[] {
  const ids = [...new Set([...c.guesses, ...byUse.filter((r) => r.isPrimary).map((r) => r.id)])];
  return ids.map((id) => byUse.find((r) => r.id === id)).filter((r): r is RepoTarget => !!r).slice(0, n);
}
