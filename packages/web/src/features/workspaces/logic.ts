/**
 * The pure half of the workspace topic ask: what the field says as it is typed, which recent topics
 * show under which cut, and the sentences. No React, no host.
 */
import { folderNameRefusal, type WorkspaceTopic } from "@waterplane/shared";
import { ago } from "../../format.ts";


/** A topic folder is named by the host from the typed words (deterministic slug, never a model call). */
export type TopicVerdict =
  | { kind: "empty" }
  | { kind: "reuse"; name: string }
  | { kind: "new"; typed: string };

/** An exact existing name (the host reuses it as is) is a reuse; anything else typed is a new folder. */
export function topicVerdict(typed: string, topics: readonly WorkspaceTopic[]): TopicVerdict {
  const t = typed.trim();
  if (!t) return { kind: "empty" };
  const hit = topics.find((x) => x.name === t);
  return hit ? { kind: "reuse", name: hit.name } : { kind: "new", typed: t };
}

/** What the field's Start button says about the folder it is about to use. */
export function startWords(v: TopicVerdict): string {
  switch (v.kind) { // closed: a TopicVerdict is built on the phone by `topicVerdict`, never sent by a host
    case "empty": return "Type what this is about, or pick a recent topic below.";
    case "reuse": return `Continues in the folder “${v.name}”.`;
    case "new": return `Starts a new folder for “${v.typed}” — its files stay apart from your other topics.`;
  }
}

/** The cuts a topic list can be held to. `all` is the unfiltered list. */
export type TopicCut = "new";

/** ONE bucketing function: the chip's number and the rows its tap shows come from here (a count is a filter). */
export function topicsIn(topics: readonly WorkspaceTopic[], cut: TopicCut | null): WorkspaceTopic[] {
  return cut === "new" ? topics.filter((t) => t.outboxCount > 0) : [...topics];
}

/** "n of N topics" for a held cut, or null when nothing is hidden. */
export function cutWords(shown: number, all: number): string | null {
  return shown === all ? null : `${shown} of ${all} topic${all === 1 ? "" : "s"}`;
}

/** The line under a topic's name: when it was last touched and how many files wait. */
export function topicSub(t: WorkspaceTopic, now = Date.now()): string {
  const files = t.outboxCount > 0 ? ` · ${t.outboxCount} new file${t.outboxCount === 1 ? "" : "s"}` : "";
  return `${ago(t.mtime, now)}${files}`;
}

/** The sentence over an empty list. */
export const NO_TOPICS = "No topics yet — the first one you start here gets its own folder.";

/** Whether a new workspace keeps local git history (R-workspaces-003). */
export type GitChoice = "local" | "none";

/** The first folder of the code folder setting (it may list several, comma-separated). */
export const firstRoot = (root: string): string => root.split(",")[0]!.trim();

/** The folder a new workspace goes in: its name under the code folder. */
export const workspacePath = (root: string, name: string): string => `${firstRoot(root).endsWith("/") ? firstRoot(root).slice(0, -1) : firstRoot(root)}/${name.trim()}`;

/** What the form still needs before Create can run — said, never greyed. Empty = ready. */
export function newWorkspaceMissing(name: string, root: string): string {
  const n = name.trim();
  if (!firstRoot(root)) return "the desktop has not said which folder it works in yet";
  if (!n) return "name the workspace first";
  if (/[\\/]/.test(n) || n === "." || n === "..") return "a name has no slashes — it is one folder";
  return "";
}

/**
 * What "Make it a repo" still needs before it can run — said, never greyed. Empty = ready. The rule is
 * `@waterplane/shared`'s `folderNameRefusal`, the one the host enforces, as a clause for `Unavailable`.
 */
export function promoteMissing(name: string): string {
  const why = folderNameRefusal(name, "repo name");
  return why ? why.charAt(0).toLowerCase() + why.slice(1).replace(/\.$/, "") : "";
}

/**
 * Is this refusal about the repo's NAME (taken, or not a folder name) rather than about the topic? Then the sheet keeps
 * its name field, so the sentence's "Pick another name" has somewhere to be done. Same words as the host's
 * (`workspacepromote.ts`): the shared folder-name rule, and the taken-name sentence.
 */
export function nameRefusal(refusal: string, typed: string): boolean {
  return refusal === folderNameRefusal(typed, "repo name") || /Pick another name\.$/.test(refusal);
}

/** What the move does, in the order it happens — the lines the confirm sheet states before the second tap. */
export function promoteSteps(topic: string, name: string, git: boolean): string[] {
  return [
    `The folder “${topic}” moves out of the workspace to a folder of its own, “${name.trim() || topic}”, beside it.`,
    "It becomes a git repo with one first commit and no remote.",
    git
      ? "The workspace keeps its saved history of those files; it just stops tracking the folder."
      : "This workspace keeps no history, so nothing is recorded there.",
  ];
}

/** The sentence once it is done: where it went, and the person's next step (waterplane creates no remotes). */
export function promoteDone(name: string, path: string): string {
  return `“${name}” is a repo now${path ? `, at ${path}` : ", beside the workspace"}. To put it on a server, run git remote add in it — nothing was pushed.`;
}
