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
import { DEFAULT_GRACE_MIN, scheduleActionText, typedName } from "@waterplane/shared";
import type { Intent, LaunchOpts, ScheduleEntry, SessionInfo } from "@waterplane/shared";
import { onceIn, type SendSeed, type SendTarget, type SendWhen } from "../../sendIntent.ts";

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
 * An existing schedule, as a send waiting to be re-decided — from the
 * durable row rather than from its `ScheduleEntry` projection (what an
 * Activity row hands back now that it carries the intent itself).
 * `scheduleId` is what makes the save an UPSERT rather than a second copy.
 */
export function seedFromIntent(i: Intent): SendSeed {
  const sweep = i.target.kind === "repos";
  const steps = i.payload.kind === "prompt" ? i.payload.steps : [];
  const text = steps[0] ?? "";
  return {
    // The WHOLE chain, for `seedFromSchedule`'s reason: an edit re-posts
    // whatever this seed produced, so seeding one turn of a three-turn row
    // would delete the other two — words somebody typed, thrown away by an
    // edit they made about the row's TIME.
    prompts: steps.length ? [...steps] : [text],
    // The row's own close-when-done answer comes in with it, so the patch
    // (which carries it absolutely) re-sends it rather than clearing it.
    target: sweep && i.target.kind === "repos" ? { kind: "repos", dirs: i.target.dirs, ...(i.budget ? { budget: i.budget } : {}), ...(i.launch ? { launch: i.launch as LaunchOpts } : {}), ...(i.flagWhenDone ? { flagWhenDone: true } : {}) }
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
    origin: "Editing a schedule",
  };
}

export function seedFromSchedule(e: ScheduleEntry): SendSeed {
  const a = e.action;
  return {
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
    origin: "Editing a schedule",
  };
}
