/**
 * **What the Send sheet opens ON** — the seeds `useSend` builds from a row that
 * already exists (a durable intent, a schedule, a re-time's first ticked row)
 * and where a message that already had a destination is aimed now.
 *
 * Pure: no React, no send path. Moved out of `useSend.tsx` unchanged; each
 * function takes the values the hook read at the same moment (its render's
 * `sessions`, the row itself). Imports carry `.ts` so `node --test` loads it
 * straight off the source (`sendSeeds.test.mjs`).
 */
import { DEFAULT_GRACE_MIN, isBacklogRow, scheduleActionText, typedName } from "@waterplane/shared";
import type { Intent, LaunchOpts, ScheduleEntry, SessionInfo } from "@waterplane/shared";
import { editOrigin, itemEditable, itemSteps, onceIn, targetOf, whenOf, type SendSeed, type SendTarget, type SendWhen } from "../../sendIntent.ts";

/**
 * Where a message that already had a destination should be aimed NOW.
 *
 * The session it was written for may have died with the link — a session id
 * is per-boot — so it is only offered while it is still live; otherwise the
 * repo it was written in, which the row has carried all along. That `cwd` is
 * the answer to "I need to select the repo again for which the prompt was
 * meant": nothing here asks a message that has already said.
 */
export function sendTargetFor(sessions: readonly SessionInfo[], sessionId: string | undefined, cwd: string | undefined): SendTarget | undefined {
  const s = sessionId ? sessions.find((x) => x.id === sessionId && x.running) : undefined;
  if (s) return { kind: "session", sessionId: s.id, cwd: s.cwd };
  return cwd ? { kind: "repo", cwd } : undefined;
}

/**
 * The re-time editor's opening WHEN: seeded from the first ticked row's own
 * clock, so the editor opens on a rule somebody already chose rather than on
 * "in 1h".
 */
export function retimeSeedWhen(first: Intent | undefined): SendWhen {
  return first?.trigger.kind === "at"
    ? { kind: "at", rule: first.trigger.rule, graceMin: first.trigger.graceMin, ...(first.holdForHost ? { waitUntilFree: true } : {}) }
    : onceIn(3600e3);
}

/**
 * **The sheet opened ON a backlog item.** One that waits opens as itself: its words, its real time (a held item is
 * held, never "now"), its place, and a save that changes only what was changed (`edit`, `sendEdit.ts`). One that is
 * over cannot be changed on the desktop, so its words open as a NEW item, and `origin` says so.
 */
function seedFromItem(i: Intent, openWhen: boolean): SendSeed {
  const steps = itemSteps(i);
  const base: SendSeed = { prompts: steps.length ? [...steps] : [""], cwdHint: i.cwd || null, origin: editOrigin(i) };
  if (!itemEditable(i)) {
    return { ...base, target: i.target.kind === "session" ? { kind: "repo", cwd: i.cwd } : targetOf(i), when: { kind: "idle" } };
  }
  return {
    ...base, target: targetOf(i), when: whenOf(i), scheduleId: i.id,
    edit: { kind: "item", row: i, ...(openWhen || i.state === "failed" ? { openWhen: true } : {}) },
    // The item holds the words, so a copy closed unchanged is nobody's last one.
    boxKeeps: true,
  };
}

/** The sheet opened ON a rule: what it was, for the difference a save is. The rule holds the words, as an item does. */
const onRule = (s: SendSeed & { target: SendTarget; scheduleId: string }): SendSeed =>
  (s.when ? { ...s, edit: { kind: "rule", id: s.scheduleId, was: { prompts: s.prompts ?? [""], target: s.target, when: s.when } }, boxKeeps: true } : s);

/**
 * An existing schedule, as a send waiting to be re-decided — from the
 * durable row rather than from its `ScheduleEntry` projection (what an
 * Backlog item hands back now that it carries the intent itself).
 * `scheduleId` is what makes the save an UPSERT rather than a second copy.
 * A backlog item is `seedFromItem`'s; `openWhen` is a control about its time.
 */
export function seedFromIntent(i: Intent, opts: { openWhen?: boolean } = {}): SendSeed {
  if (isBacklogRow(i)) return seedFromItem(i, !!opts.openWhen);
  const sweep = i.target.kind === "repos";
  const steps = i.payload.kind === "prompt" ? i.payload.steps : [];
  const text = steps[0] ?? "";
  const seed = {
    // The WHOLE chain, for `seedFromSchedule`'s reason: an edit re-posts
    // whatever this seed produced, so seeding one turn of a three-turn row
    // would delete the other two — words somebody typed, thrown away by an
    // edit they made about the row's TIME.
    prompts: steps.length ? [...steps] : [text],
    // The row's own close-when-done answer comes in with it, so the patch
    // (which carries it absolutely) re-sends it rather than clearing it.
    target: sweep && i.target.kind === "repos" ? { kind: "repos", dirs: i.target.dirs, ...(i.budget ? { budget: i.budget } : {}), ...(i.launch ? { launch: i.launch as LaunchOpts } : {}), ...(i.flagWhenDone ? { flagWhenDone: true } : {}) }
      // A rule for a session stays one: opened as its repo, a save of its words would move it.
      : i.target.kind === "session" ? { kind: "session", sessionId: i.target.sessionId, cwd: i.cwd }
      : { kind: "repo", cwd: i.cwd, ...(typeof i.closeWhenDone === "boolean" ? { closeWhenDone: i.closeWhenDone } : {}), ...(i.flagWhenDone ? { flagWhenDone: true } : {}), ...(i.budget ? { budget: i.budget } : {}), ...(i.launch ? { launch: i.launch } : {}) },
    // Only a name somebody TYPED is carried into the editor. `title` is the
    // host's `text.slice(0, 120)` whenever nobody typed one, and seeding it
    // round-trips a derivation back as a decision.
    when: i.trigger.kind === "at"
      ? {
          kind: "at", rule: i.trigger.rule, graceMin: i.trigger.graceMin ?? DEFAULT_GRACE_MIN,
          name: i.label || typedName(i.title, text) || undefined,
          waitUntilFree: i.serial === true && i.holdForHost === true ? true : undefined,
        }
      : undefined,
    cwdHint: i.cwd || null,
    scheduleId: i.id,
  } satisfies SendSeed;
  return i.payload.kind === "prompt" ? onRule(seed) : seed;
}

export function seedFromSchedule(e: ScheduleEntry): SendSeed {
  const a = e.action;
  const seed = {
    // The WHOLE chain comes back, not its head. An edit re-posts whatever this
    // seed produced, so seeding one turn of a three-turn rule would delete the
    // other two. `[a.text]` is what a rule with no chain means.
    // A build rule has no prose; its own form is the schedule-a-build one
    // (another package) — here it seeds a line that says what it runs.
    prompts: a.kind === "backlog" && a.steps?.length ? [...a.steps] : [scheduleActionText(a)],
    target: a.kind === "fanout" ? { kind: "repos", dirs: a.dirs, ...(a.budget ? { budget: a.budget } : {}), ...(a.launch ? { launch: a.launch } : {}) }
      : { kind: "repo", cwd: a.repoDir, ...(a.kind === "backlog" && typeof a.closeWhenDone === "boolean" ? { closeWhenDone: a.closeWhenDone } : {}), ...(a.kind === "backlog" && a.flagWhenDone ? { flagWhenDone: true } : {}), ...(a.kind === "backlog" && a.budget ? { budget: a.budget } : {}), ...(a.kind === "backlog" && a.launch ? { launch: a.launch } : {}) },
    // `seedFromIntent`'s rule, on the DTO: `e.name` is the host's derived
    // slice unless a person typed one.
    when: {
      kind: "at", rule: e.rule, graceMin: e.graceMin ?? DEFAULT_GRACE_MIN,
      name: typedName(e.name, scheduleActionText(a)) || undefined,
      waitUntilFree: e.waitUntilFree,
    },
    cwdHint: a.kind === "fanout" ? a.dirs[0] ?? null : a.repoDir,
    scheduleId: e.id,
  } satisfies SendSeed;
  return a.kind === "build" ? seed : onRule(seed);
}
