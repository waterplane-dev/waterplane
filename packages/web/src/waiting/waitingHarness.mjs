/** Shared fixtures of the waiting tests: real-looking rows, on a Wednesday at 14:00 local time. */
import { waitingItems } from "./index.ts";

export const NOW = new Date(2027, 2, 10, 14, 0, 0).getTime();
export const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
export const at = (d, h, m = 0) => new Date(2027, 2, d, h, m).getTime();
export const GARDEN = "/dev/todo-garden", TRAIL = "/dev/trail-log";

export const deps = {
  isEditableEntry: (e) => e.status === "queued" && e.mode !== "upload" && !e.answer,
  isCreateOp: (e) => e.mode === "op" && e.op?.t === "session.create",
  repoName: (cwd) => cwd.split("/").pop(),
};

let n = 0;
/** A backlog item as the desktop keeps it: waits for its repo unless told otherwise. */
export const work = (over = {}) => ({
  id: `w${++n}`, cwd: GARDEN, payload: { kind: "prompt", steps: ["Sort the beds by sowing date"] },
  target: { kind: "repo", fresh: true }, trigger: { kind: "idle" }, auto: true, serial: true,
  state: "queued", createdAt: NOW - 3 * DAY, ...over,
});
export const blocked = (blockReason, over = {}) => work({ state: "blocked", blockReason, ...over });
export const failed = (detail, over = {}) => work({ state: "failed", settledAt: NOW - 3 * HOUR, result: { at: NOW - 3 * HOUR, ok: false, detail }, ...over });
const WEEKLY = { kind: "weekly", days: [1], hour: 9, minute: 0 };
export const rule = (over = {}, trigger = {}) => work({
  label: "Weekly dependency check", origin: "schedule", state: "blocked", blockReason: "notYet",
  trigger: { kind: "at", rule: WEEKLY, ...trigger }, nextAt: at(15, 9), ...over,
});
export const build = (over = {}) => work({ payload: { kind: "build", cmd: "./gradlew assembleDebug", name: "Debug APK" }, title: "Debug APK", ...over });
export const launch = (over = {}) => work({
  origin: "launch", trigger: { kind: "files", needs: [".claude/inbox/map.png"], deadlineAt: NOW + HOUR }, missing: [".claude/inbox/map.png"],
  state: "blocked", blockReason: "filesMissing", ...over,
});
/** A started sweep: its settled head and one child per state given. */
export const sweep = (states, over = {}, child = {}) => {
  const id = `sw${++n}`;
  return [
    work({ id, groupId: id, origin: "fanout:run", target: { kind: "repos", dirs: states.map((_, k) => `/dev/r${k}`) }, trigger: { kind: "now" }, state: "done", settledAt: NOW - HOUR, ...over }),
    ...states.map((state, k) => work({
      id: `${id}#${k}`, groupId: id, origin: "fanout", cwd: `/dev/r${k}`, title: `r${k}`, order: k, trigger: { kind: "now" }, state,
      ...(["done", "failed", "canceled"].includes(state) ? { settledAt: NOW - HOUR } : {}),
      ...(state === "running" ? { sessionId: `s-r${k}`, startedAt: NOW - HOUR } : {}), ...child,
    })),
  ];
};
export const session = (over = {}) => ({ id: "deploy-1", cwd: GARDEN, title: "todo-garden", tabTitle: "deploy", running: true, remoteControl: false, createdAt: NOW - DAY, ...over });
export const entry = (over = {}) => ({ ackId: `a${++n}`, sessionId: "deploy-1", cwd: GARDEN, text: "Ship the sorted list", ts: NOW - 5 * MIN, status: "queued", mode: "input", ...over });

export const list = (over = {}) => waitingItems({ now: NOW, online: true, deps, ...over });
/** The one item made of `intents` (and the world around it). */
export const one = (intent, over = {}) => {
  const { items } = list({ intents: Array.isArray(intent) ? intent : [intent], ...over });
  if (items.length !== 1) throw new Error(`${items.length} items, not one`);
  return items[0];
};
/** The one thing made of a queue entry, wherever it landed. */
export const said = (e, over = {}) => {
  const { items, unsent } = list({ outbox: [e], sessions: [session()], ...over });
  return [...items, ...unsent][0] ?? null;
};
