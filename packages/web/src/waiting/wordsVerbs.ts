/** What can be done about words still on this phone: an entry of its send queue. */
import type { ActivityActionId } from "../activity/activityTypes.ts";
import type { WaitingItem } from "./types.ts";
import { answer, primary, verb, type WaitingVerb, type WaitingVerbId } from "./verbKit.ts";

export function wordsButton(it: WaitingItem): WaitingVerb | null {
  const gone = it.row?.blockReason === "sessionGone";
  if (gone) return verb("retarget", "choose a session", { tone: "primary" });
  if (it.facts.question) return answer;
  const ids = new Map(it.row?.actions.map((a) => [a.id, a] as const));
  const send = ids.get("sendNow");
  if (it.row?.state !== "failed") return null;
  if (send && !send.disabledReason) return verb("sendNow", "again", { tone: "primary" });
  const edit = ids.get("edit");
  return edit && !edit.disabledReason ? verb("edit", "rewrite", { tone: "primary" }) : null;
}

/** The queue's own verbs, in this list's words; one that can never apply to the entry is left out. */
const WORDS: Partial<Record<ActivityActionId, readonly [WaitingVerbId, string]>> = {
  answer: ["answer", "answer"], sendNow: ["sendNow", "send now"], hold: ["hold", "wait for the agent"], retarget: ["retarget", "choose a session"],
  edit: ["edit", "rewrite it"], fix: ["fix", "fix its files and send"], confirmDone: ["confirmDone", "it did run"], open: ["open", "open the session"],
  discard: ["discard", "delete"],
};

export function wordsVerbs(it: WaitingItem): WaitingVerb[] {
  const out: WaitingVerb[] = [];
  const failed = it.row?.state === "failed";
  for (const a of it.row?.actions ?? []) {
    const to = WORDS[a.id];
    if (!to) continue;
    const [id, label] = to;
    // Sending words again that may have run is how they run twice; never, whatever the row says.
    if (id === "sendNow" && (it.facts.mayHaveRun || it.group === "running")) continue;
    // Only "send now" keeps its reason: for the rest it says what the entry is, not what stands in the way.
    if (a.disabledReason && !(id === "sendNow" && !failed)) continue;
    if (id === "open" && !it.facts.sessionOpen) continue;
    out.push(verb(id, id === "sendNow" && failed ? "try again" : id === "hold" && holds(it) ? "send without waiting" : label, {
      ...(a.disabledReason ? { blocked: sentence(a.disabledReason) } : {}),
      // One the background link wrote asks its own question (`removeRelayedStuck`): not two in a row.
      ...(id === "discard" ? { tone: "danger", ...(a.label === "discard" ? { confirm: it.facts.mayHaveRun ? "Delete this? It may have run already." : "Delete these words? They were not sent." } : {}) } : {}),
      ...(id === "confirmDone" ? { confirm: "Did it run? It is filed as done then." } : {}),
    }));
  }
  if (it.group === "finished") return it.putAway ? [verb("bringBack", "bring back", { tone: "primary" }), ...out.filter((v) => v.id === "discard")] : out;
  // Failed, or nobody knows whether it ran: it can leave the list with its words kept. Never while something may still happen to it.
  const over = it.group === "tap" || it.group === "notrun" || (it.group === "unsent" && failed);
  const all = over ? [...out.filter((v) => v.id !== "discard"), verb("putAway", "put away"), ...out.filter((v) => v.id === "discard")] : out;
  return primary(all, it.facts.mayHaveRun ? ["open", "edit"] : ["answer", "sendNow", "edit"]);
}
const holds = (it: WaitingItem): boolean => it.row?.subject.source === "queue" && !!it.row.subject.entry.holdUntilIdle;
const sentence = (s: string): string => `${s[0]!.toUpperCase()}${s.slice(1)}${/[.!?]$/.test(s) ? "" : "."}`;
