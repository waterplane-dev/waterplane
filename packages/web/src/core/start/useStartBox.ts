/** What `StartBox.tsx` draws: the stores read against the lists as they are now, what the words fill in, the boxes' own wiring. */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { parseRouteWords, repoLabel, repoShown, type RepoTarget } from "@waterplane/shared";
import { modelChoices } from "../../backendCaps";
import { useBuildLists } from "../../features/build";
import { noteStartNext } from "../../features/images";
import { useUsage } from "../../features/tokens";
import { loadCmdHistory } from "../../localState";
import { repoBuilds, useAppsDoor, useStore } from "../../sdk";
import { DEVICE_TZ } from "../../sendIntent";
import { showToast } from "../../toast";
import { useVoice, type Voice } from "../../useVoice";
import { useFileDrop } from "../compose/useFileDrop";
import { usePref } from "../prefs";
import { repoCut } from "../sessions/repoCut";
import type { StartDeps } from "./types";
import { fillIn, pickChoice, recut, reposByUse, settle, standingRepo, topRepos, wordsWorld, type StartChoices } from "./startLogic.ts";
import { LANDED_MS, intentOf, noRepoWords, ownInput, planLabel, planMeaning, otherWays, planOf, sessionName, shownNext, startChips, startNote, startOffer, type PlanFacts, type Shown, type StartChip, type StartNote, type StartPlan } from "./startPlan.ts";
import { CHANGED, openBuilds, openMore, openNamed, startIt, undoHeard, undoSilent } from "./startActions.ts";
import {
  ADDED_ONLY, AFTER_ADD_MS, emptyStartBox, endStartBrowse, held, resetChoices, setStartAfterAdd, setStartChoices, setStartOffer, setStartWords, startAfterAdd, startBrowse, startChoices, starting, startReceipt, startUndoing, startWords, stepStartHistory,
} from "./startStore.ts";
import { UNDO_WAIT_MS } from "./startUndo.ts";

/** The box is one per app, so its recordings find it again after a reload (`VoiceBox.home`). */
const VOICE_BOX = "start";
/** No key for this long: the words are all there, so a missing repo is asked for. */
const QUIET_MS = 600;
export type Choosing = "repo" | "session" | "when" | "model" | "act" | "ways" | null;

export interface StartBoxState {
  text: string; empty: boolean; /** The repo the page is cut to, by its name: where these words will start. */ at: string | null; plan: StartPlan; label: string; note: StartNote | null; chips: StartChip[];
  top: RepoTarget[]; facts: PlanFacts; choices: ReturnType<typeof settle>; byUse: RepoTarget[];
  choosing: Choosing; choose(c: Choosing): void;
  go(): void; more(): void; /** The same words, given away another way: each line acts. */ ways: { label: string; plan: StartPlan; run(): void }[]; voice: Voice; dropProps: ReturnType<typeof useFileDrop>;
  history: { count: number; idx: number; step(dir: -1 | 1): void }; clear: { armed: boolean; empty: boolean; run(): void };
  type(next: string): void;
}

export function useStartBox(d: StartDeps, focus: () => void): StartBoxState {
  const text = useStore(startWords), kept = useStore(startChoices), cut = useStore(repoCut);
  const files = useStore(held.files), receipt = useStore(startReceipt);
  const on = usePref("startRoute"), list = usePref("routeWords");
  const words = useMemo(() => (on ? parseRouteWords(list) : null), [on, list]);
  // A tab may sit in a worktree; something new starts in the repo itself.
  const cutRepo = useMemo(() => (cut === null ? undefined : d.repos.find((r) => r.isPrimary && repoLabel(r) === cut)), [cut, d.repos]);
  const standing = cutRepo?.id ?? null, raw = useMemo(() => standingRepo(kept, standing), [kept, standing]);
  const wasCut = useRef(standing);
  useEffect(() => {
    if (standing === wasCut.current) return;
    wasCut.current = standing;
    const c = startChoices.get(), next = recut(c, standing);
    if (next !== c) setStartChoices(next);
  }, [standing]);
  const builds = useBuildLists(), usage = useUsage(), door = useAppsDoor();
  const [choosing, choose] = useState<Choosing>(null);
  useEffect(() => { void held.settled(); }, []);

  const byUse = useMemo(() => reposByUse(d.repos, d.sessions, d.recent), [d.repos, d.sessions, d.recent]);
  const models = useMemo(() => modelChoices(d.backends, d.launch.backend).aliases, [d.backends, d.launch.backend]);
  const facts: PlanFacts = { repos: d.repos, sessions: d.sessions, launch: d.launch, models, text, files: files.length, builds, resets: usage ?? undefined, noRepos: noRepoWords(d.reposRead, d.online) };
  const world = useRef(facts);
  world.current = facts;
  const known = useMemo(() => wordsWorld(byUse, d.sessions), [byUse, d.sessions]);
  const filled = (c: StartChoices, f: PlanFacts): StartChoices => fillIn(c, f.text, words, known, f, { now: Date.now(), tz: DEVICE_TZ, files: f.files > 0 });
  // Offline, or with one repo there is: the one used last stands there, marked as not chosen, and can be changed.
  const standIn = !d.online || d.repos.length === 1 ? byUse[0]?.id : null;
  const choices = settle(filled(raw, facts), facts, standIn);
  const plan = planOf(choices, facts);
  /** The plan of this very moment, read off the stores: a start that had to wait for its files compares it with the tapped one. */
  const factsNow = (): PlanFacts => ({ ...world.current, text: startWords.get(), files: held.files.get().length });
  const choicesNow = (): StartChoices => filled(standingRepo(startChoices.get(), standing), factsNow());
  const planNow = (): StartPlan => { const f = factsNow(); return planOf(settle(choicesNow(), f, standIn), f); };
  const shown = useRef<Shown | null>(null), meaning = planMeaning(plan), own = ownInput(text, raw);
  useLayoutEffect(() => { shown.current = shownNext(shown.current, meaning, own, Date.now()); }, [meaning, own]);
  const empty = !text.trim() && !files.length;

  const [quiet, setQuiet] = useState(true);
  useEffect(() => { setQuiet(false); const t = setTimeout(() => setQuiet(true), QUIET_MS); return () => clearTimeout(t); }, [text]);
  const voice = useVoice({
    read: () => startWords.get(), write: (next) => { endStartBrowse(); setStartWords(next); }, key: () => VOICE_BOX, home: VOICE_BOX,
  });
  const talking = voice.listening || voice.transcribing;

  // A build the words asked for: the desktop's list says whether there is one to start or several to pick from.
  const buildCwd = choices.act.v === "build" ? d.repos.find((r) => r.id === choices.repos.v[0])?.worktreePath : undefined;
  useEffect(() => { if (buildCwd && d.online) repoBuilds.ask(buildCwd); }, [buildCwd, d.online]);

  // An Undo waits for the desktop's word, which comes with its rows; with none in time, the line says that.
  const undoing = useStore(startUndoing);
  useEffect(() => { undoHeard(d); });
  useEffect(() => {
    const next = undoing.filter((u) => !u.silent).map((u) => u.at + UNDO_WAIT_MS - Date.now());
    if (!next.length) return;
    const t = setTimeout(undoSilent, Math.max(0, Math.min(...next)) + 20);
    return () => clearTimeout(t);
  }, [undoing]);

  // ── The buttons under the box ──
  const { idx } = useStore(startBrowse);
  const past = useMemo(loadCmdHistory, [receipt, idx === -1]);
  const [armed, setArmed] = useState(false);
  const type = useCallback((next: string) => {
    endStartBrowse(); setArmed(false); setStartWords(next);
    // Emptied by hand, its chips are gone from the screen: an answer picked for the old words must not wait unseen for the next ones.
    if (!next && !held.files.get().length) resetChoices();
  }, []);
  const step = (dir: -1 | 1): void => { setArmed(false); stepStartHistory(past, dir); };
  const clear = (): void => {
    if (!armed) { setArmed(true); showToast(files.length ? "Tap clear again to empty the box, its pictures and files too" : "Tap clear again to empty the box"); return; }
    setArmed(false);
    emptyStartBox();
    void held.drop(files.map((f) => f.id));
  };

  const n = { repoName: (cwd: string) => { const r = d.repos.find((x) => x.worktreePath === cwd); return r ? repoShown(r) : cwd.split("/").pop() ?? cwd; },
    sessionTitle: (id: string) => { const s = d.sessions.find((x) => x.id === id); return s ? sessionName(s, d.repos) : "that session"; }, buildName: d.sender.buildNames,
    repoById: (id: string) => { const r = d.repos.find((x) => x.id === id); return r ? repoShown(r) : "that repo"; } };
  const label = planLabel(plan, n, { offline: !d.online, resets: facts.resets });

  const heardFirst = (): boolean => {
    if (!talking) return false;
    showToast(voice.listening ? "The microphone is still on. Tap it to finish, then start." : "What you said is still being read. It is in the box in a moment.");
    return true;
  };
  const act = (p: StartPlan): void => {
    switch (p.do) { // closed: `startPlan.ts` makes the plan
      case "send": case "backlog": void startIt(d, p, planNow, choicesNow); break;
      case "open": openNamed(d, p.screen, p.repoId, door ? () => door.open({ kind: "all" }) : null); break;
      case "builds": openBuilds(d, p.repoId); break;
      case "sheet": void openMore(d, p.intent); break;
      case "wait": showToast(p.why); break;
      case "pick": if (p.what === "words") focus(); else choose(p.what); break;
    }
  };
  const justChanged = (): boolean => Date.now() - (shown.current?.at ?? 0) < LANDED_MS;
  const go = (): void => {
    if (heardFirst()) return;
    if (justChanged()) { showToast(`The button has just changed: ${label}. Tap again if that is right.`); return; }
    setArmed(false);
    act(plan);
  };
  const labelOf = (p: StartPlan): string => planLabel(p, n, { offline: !d.online, resets: facts.resets });
  const ways = choosing !== "ways" ? [] : otherWays(choices, facts).map((w) => ({
    label: labelOf(w.plan), plan: w.plan,
    run: () => { if (justChanged()) { showToast("These have just changed. Look again, then tap."); return; } choose(null); if (heardFirst()) return; setStartChoices(pickChoice(startChoices.get(), { when: { v: w.when, by: "you" } }, choices.repos)); act(w.plan); },
  }));

  // ── "Add & start" on the picture sheet ──
  // Every render, since the sheet reads it once this box is gone from the screen.
  useLayoutEffect(() => { const o = startOffer(choices, facts, labelOf); setStartOffer(o); noteStartNext(o && { label: o.label, free: !!o.free }); });
  const after = useStore(startAfterAdd);
  useEffect(() => {
    if (!after) return;
    setStartAfterAdd(null);
    // The person went somewhere else first, or another start is still on its way: nothing starts behind their back.
    if (Date.now() - after.at > AFTER_ADD_MS || starting.get()) { showToast(ADDED_ONLY); return; }
    if (heardFirst()) return;
    const was = startChoices.get();
    setStartChoices(after.choices);
    const p = planNow();
    if (planMeaning(p) === after.meaning) act(p); else { setStartChoices(was); showToast(CHANGED); }
  }, [after]); // eslint-disable-line react-hooks/exhaustive-deps -- one tap, one start: only the tap itself runs it
  const more = (): void => { if (!heardFirst()) void openMore(d, intentOf(choices, facts, text)); };

  return {
    text, empty, at: cutRepo ? repoShown(cutRepo) : null, plan, label, note: startNote(choices, plan, { typing: !quiet || talking, offline: !d.online }), chips: startChips(choices, plan, facts),
    top: topRepos(choices, byUse), facts, choices, byUse, choosing, choose, go, more, ways, voice, dropProps: useFileDrop("start"),
    history: { count: past.length, idx, step }, clear: { armed, empty, run: clear }, type,
  };
}
