import { intentKind, type Intent } from "@waterplane/shared";
import { buildRunFromSchedule } from "../buildSchedule.ts";
import { intentProse, intentTitle } from "./activityIntentWords.ts";
import { clip, intentRowKey } from "./activityPieces.ts";
import type { ActivityInput, ActivityRow } from "./activityTypes.ts";

/** One piece of work the desktop holds. Read, never worked out: its state and its reason are the desktop's own. */
export function intentRow(i: Intent, input: Pick<ActivityInput, "intents">): ActivityRow {
  const prose = intentProse(i);
  const build = intentKind(i) === "build";
  const from = build ? buildRunFromSchedule(i, input.intents ?? []) : null;
  return {
    key: intentRowKey(i.id), id: i.id, state: i.state, blockReason: i.blockReason ?? null,
    title: clip(intentTitle(i)), fullText: prose, attachText: build ? null : prose,
    cwd: i.cwd || null, sessionId: i.sessionId ?? null,
    at: i.settledAt ?? i.startedAt ?? i.createdAt, createdAt: i.createdAt,
    actions: [], subject: { source: "intent", intent: i },
    ...(from ? { fromSchedule: from } : {}),
  };
}
