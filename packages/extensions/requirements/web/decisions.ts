/**
 * The decisions sheet's state and its ONE writer, beside `data.ts` (the requirements'). A record
 * is written by whoever decided, in the repo, never from the phone; the one write here is the set-up.
 */
import type { RepoTarget } from "@waterplane/shared";
import { core, createStore, featureSheetId } from "@waterplane/sdk";
import type { DecisionList } from "../shared/methods.mts";
import { client, type Read } from "./data.ts";
import { NO_DECISION_CUT, type DecisionCut } from "./decisionCut.ts";
import { readParts } from "./parts.ts";

const DECISIONS_SHEET = featureSheetId("requirements", "decisions");

export interface DecisionView { repo: RepoTarget | null; cut: DecisionCut; q: string; open: string | null; jump: boolean }
const EMPTY: DecisionView = { repo: null, cut: NO_DECISION_CUT, q: "", open: null, jump: false };
export const decisionView = createStore<DecisionView>(EMPTY);
export const decisionLists = createStore<ReadonlyMap<string, Read<DecisionList>>>(new Map());

export function openDecisions(repo: RepoTarget): void {
  decisionView.set({ ...EMPTY, repo });
  core().nav.open(DECISIONS_SHEET);
}

export function closeDecisions(): void {
  decisionView.set(EMPTY);
  core().nav.close(DECISIONS_SHEET);
}

export async function readDecisions(repo: RepoTarget): Promise<void> {
  const res = await readParts((part) => client.read("decisions", { repo: repo.id, part }),
    (ls) => ({ ...ls[0]!, items: ls.flatMap((l) => l.items) }));
  decisionLists.set((m) => new Map(m).set(repo.id, { at: Date.now(), res }));
}

/** The one-time set-up: writes two files, spends nothing. The list is read again before the words, so the screen has changed. */
export async function setUpDecisions(repo: RepoTarget): Promise<void> {
  const res = await client.call("setupDecisions", { repo: repo.id });
  if (res.ok) await readDecisions(repo);
  core().say.toast(res.ok ? res.result.note : `could not set up: ${res.error}`);
}

export const setCut = (cut: Partial<DecisionCut>): void => decisionView.set((v) => ({ ...v, cut: { ...v.cut, ...cut } }));
export const setSearch = (q: string): void => decisionView.set((v) => ({ ...v, q }));
export const clearCut = (): void => decisionView.set((v) => ({ ...v, cut: NO_DECISION_CUT, q: "" }));
export const toggleOpen = (id: string): void => decisionView.set((v) => ({ ...v, open: v.open === id ? null : id }));
export const jumped = (): void => decisionView.set((v) => (v.jump ? { ...v, jump: false } : v));

/** Jump to the record that replaced this one: outside the cut, the cut and the search go. */
export const focusDecision = (id: string, inCut: boolean): void =>
  decisionView.set((v) => ({ ...v, cut: inCut ? v.cut : NO_DECISION_CUT, q: inCut ? v.q : "", open: id, jump: true }));
