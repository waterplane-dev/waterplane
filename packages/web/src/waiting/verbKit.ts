/** What a verb of a waiting item is, and how one is made. Which item has which: `verbs.ts`, `wordsVerbs.ts`. */
/** Every verb there is. What each one sends is the table at the top of `verbs.ts`. */
export type WaitingVerbId =
  | "start" | "inTurn" | "again" | "redo" | "edit" | "retarget" | "dropTime" | "letPast" | "holdBudget" | "first"
  | "check" | "validate" | "continue" | "done" | "stop" | "callOff" | "remove" | "putAway" | "bringBack" | "bringFirst"
  | "pause" | "resume" | "skipNext"
  | "answer" | "signin" | "open" | "holder" | "retryNet" | "download" | "openRule" | "openBuild" | "followUp" | "openPace" | "openPeer"
  | "sendNow" | "hold" | "fix" | "confirmDone" | "discard";

export interface WaitingVerb {
  id: WaitingVerbId;
  label: string;
  tone: "primary" | "plain" | "danger";
  /** It is lost when the desktop is away: nothing keeps it for later. */
  needsLink: boolean;
  /** Why it cannot be done now, as a sentence to show in its place. Absent = a tap works. */
  blocked?: string;
  /** The question to ask first. */
  confirm?: string;
  /** It runs something a second time, whichever way it starts. */
  again?: true;
}

export type Extra = Partial<Pick<WaitingVerb, "tone" | "needsLink" | "blocked" | "confirm" | "again">>;
export const verb = (id: WaitingVerbId, label: string, x: Extra = {}): WaitingVerb => ({ id, label, tone: "plain", needsLink: false, ...x });
export const LINK = { needsLink: true } as const;
export const answer = verb("answer", "answer", { tone: "primary" });

/** The first of `ids` that works becomes the main one. */
export function primary(list: WaitingVerb[], ids: readonly WaitingVerbId[]): WaitingVerb[] {
  const at = ids.map((id) => list.findIndex((v) => v.id === id && !v.blocked)).find((n) => n >= 0);
  return at == null ? list : list.map((v, n) => (n === at ? { ...v, tone: "primary" } : v));
}
