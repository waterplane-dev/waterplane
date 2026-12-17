/**
 * Opening the two workspace sheets. Starting the session itself stays the launcher's own path
 * (`core/launch/useLaunch.ts` `openRepo`), handed in as `onPick` — this feature creates no session.
 */
import { core } from "../../sdk";
import type { TopicCut } from "./logic";
import { EMPTY_DRAFT, promoteAsk, promotedCount, topicAsk, topicDraft } from "./store";

/** Ask which topic a new session in `workspace` is about; `onPick` is told the topic (typed words or an existing name). */
export function askTopic(workspace: string, shown: string, onPick: (topic: string) => void, onCancel?: () => void): void {
  topicDraft.set(EMPTY_DRAFT);
  topicAsk.set({ workspace, shown, onPick, onCancel });
  core().nav.open("topic");
}

/** The topic field changed (the only writer of the typed words). */
export function typeTopic(typed: string): void {
  topicDraft.set({ ...topicDraft.get(), typed });
}

/** The "with new files" chip was picked or cleared. */
export function cutTopics(cut: TopicCut | null): void {
  topicDraft.set({ ...topicDraft.get(), cut });
}

export function closeTopicAsk(): void {
  core().nav.close("topic");
}

/** A topic was chosen: the question is answered (Back from the new session never lands on it), then the start runs. */
export function answerTopicAsk(topic: string): void {
  const ask = topicAsk.get();
  if (!ask) return;
  topicDraft.set(EMPTY_DRAFT);
  topicAsk.set(null); // before the close, so the leave hook below does not read this as a cancel
  closeTopicAsk();
  ask.onPick(topic);
}

/** The leave hook of the topic sheet on a CLOSE: a cancel starts nothing, forgets the question, and tells whoever held words. */
export function leaveTopicAsk(): void {
  const ask = topicAsk.get();
  topicDraft.set(EMPTY_DRAFT);
  topicAsk.set(null);
  ask?.onCancel?.();
}

export function openNewWorkspace(): void {
  core().nav.open("newworkspace");
}

/** Open "Make it a repo" for one topic of a workspace. */
export function askPromote(workspace: string, topic: string): void {
  promoteAsk.set({ workspace, topic });
  core().nav.open("promote");
}

export function closePromote(): void {
  core().nav.close("promote");
}

/** The leave hook of the sheet: forget the question (a stale token is never reused: the sheet reads a fresh one). */
export function leavePromote(): void {
  promoteAsk.set(null);
}

/** A topic just left its workspace: the topic list under the sheet re-reads (`TopicSheet`). The only writer of `promotedCount`. */
export function notePromoted(): void {
  promotedCount.set(promotedCount.get() + 1);
}
