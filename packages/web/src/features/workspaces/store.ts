/**
 * The question the launcher's New session asks of a workspace: which topic. Written only by `actions.ts`.
 * Module state, so the sheet survives the launcher unmounting under it; null = nothing is being asked.
 */
import { createStore } from "../../sdk";
import type { TopicCut } from "./logic";

export interface TopicAsk {
  /** The workspace's absolute path (a `RepoTarget.worktreePath`). */
  workspace: string;
  /** Its name as the person sees it. */
  shown: string;
  /** Start the session in this topic — the launcher's own create path, handed in by the caller. */
  onPick: (topic: string) => void;
  /** Told when the question is dismissed without a topic — a caller holding typed words puts them back (`askLaunchFirst`). */
  onCancel?: () => void;
}

export const topicAsk = createStore<TopicAsk | null>(null);

/** The topic "Make it a repo" was asked for (`PromoteSheet`). Written only by `actions.ts`; null = nothing is being asked. */
export interface PromoteAsk { workspace: string; topic: string }
export const promoteAsk = createStore<PromoteAsk | null>(null);

/** Bumped when a topic left its workspace, so a topic list still under the sheet re-reads (`TopicSheet`). */
export const promotedCount = createStore(0);

/**
 * The topic sheet's own words and cut. Module state, not component state: "Make it a repo" opens over the
 * sheet and the sheet is unmounted while covered, so what was typed must outlive it (CLAUDE.md: never lose
 * typed words). Written only by `actions.ts`; cleared when the question is asked anew, answered or closed.
 */
export interface TopicDraft { typed: string; cut: TopicCut | null }
export const EMPTY_DRAFT: TopicDraft = { typed: "", cut: null };
export const topicDraft = createStore<TopicDraft>(EMPTY_DRAFT);
