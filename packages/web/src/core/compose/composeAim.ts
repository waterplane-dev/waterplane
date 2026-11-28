/**
 * **Where the compose bar's words go** — the pure half of `useCompose.ts`'s
 * aim: the session (or new session) a Send lands in, the session an `other`
 * aim names, and what a screen recalls when its repo comes up.
 *
 * The hook holds the state (`sendWhere`, `sendWhereSid`, `sendMode`) and calls
 * these with the values of the render that asks, exactly as the inline code
 * read them. `composeSendSeed` is the *elsewhere or later…* errand's seed.
 */
import type { SessionInfo } from "@waterplane/shared";
import { WHERE_UNPICKED_TOAST, whereGoneToast, type SendMode, type SendWhere } from "../../composeSend.ts";
import { recallMode, recallScreenAim, recalledWhenNote, type SendMemory } from "../../sendMemory.ts";
import type { SendTarget } from "../../sendIntent.ts";
import type { SendSeed, SendWhen } from "../../sendIntent/sendTypes.ts";
import { baseName } from "../../format.ts";

type AimSession = Pick<SessionInfo, "id" | "cwd" | "running" | "title">;
export type ComposeAim = { target: Extract<SendTarget, { kind: "session" } | { kind: "repo" }> } | { refuse: string };

/**
 * **The session the compose bar is aimed at, or the reason it is not.**
 *
 * One reader for the send, the aim line and the *elsewhere* errand, so the
 * sentence on screen and the place the words land cannot be two answers. A
 * refusal is returned rather than thrown: it becomes a toast with the words
 * left in the box. `refuse: ""` (no session on screen) says nothing.
 */
export function composeAimOf(
  active: Pick<SessionInfo, "id" | "cwd"> | null, where: SendWhere, whereSid: string | null, sessions: readonly AimSession[],
): ComposeAim {
  if (!active) return { refuse: "" };
  if (where === "new") return { target: { kind: "repo", cwd: active.cwd } };
  if (where === "other") {
    if (!whereSid) return { refuse: WHERE_UNPICKED_TOAST };
    const s = sessions.find((x) => x.id === whereSid && x.running);
    // It closed while it was armed. Never silently fall back to the session
    // on screen: that is a different answer to the question somebody asked.
    if (!s) return { refuse: whereGoneToast(sessions.find((x) => x.id === whereSid)?.title ?? null) };
    return { target: { kind: "session", sessionId: s.id, cwd: s.cwd } };
  }
  return { target: { kind: "session", sessionId: active.id, cwd: active.cwd } };
}

/** The session `other` names right now, for the aim line and the strip — a
 *  closed one is `null`, never the session on screen. */
export function aimedSessionOf<S extends AimSession>(where: SendWhere, whereSid: string | null, sessions: readonly S[]): S | null {
  return where === "other" && whereSid
    ? sessions.find((s) => s.id === whereSid && s.running) ?? null
    : null;
}

/**
 * What the bar is armed with when a repo comes up (`sendMemory.ts`). The
 * session `other` named is always dropped (the hook sets it to `null`): it
 * belonged to the repo you were in, and carrying it across would aim this
 * repo's next prompt at a conversation in another one.
 */
export function screenAim(
  screen: { later: boolean; pending: boolean }, mem: SendMemory, cwd: string | null | undefined,
): { mode: SendMode; where: SendWhere } {
  // `+ later`: there is no session on screen to aim at, and nothing to
  // remember — the screen exists to queue a NEW session for when it's free.
  if (screen.later) return { mode: "idle", where: "new" };
  // A `+ new` screen IS the new session: its words go into it, never into
  // yet another one an aim from another screen would post (`recallScreenAim`).
  return { mode: recallMode(mem, cwd), where: recallScreenAim(screen, mem, cwd) };
}

/**
 * **The same words, with the other three answers opened up** — what
 * `openComposeSend` hands the Send sheet, all but its `onPosted` (the hook's:
 * it clears the box the sheet was opened FROM).
 *
 * Seeded to the aim the strip is ON, not to the session on screen. An `other`
 * aim whose session has gone falls back here rather than refusing. `recalled`
 * is how this repo was last sent — a wall-clock rule included, which is the
 * one answer the split button may not carry; SAID in the origin line
 * (`recalledWhenNote`) because the WHEN row opens collapsed.
 */
export function composeSendSeed(o: {
  compose: string; aim: ComposeAim; active: Pick<SessionInfo, "id" | "cwd" | "title">;
  repo: { id: string; repoName?: string } | null; recalled: SendWhen | null;
}): SendSeed {
  const { compose, aim, active, repo, recalled } = o;
  return {
    prompts: compose ? [compose] : [""],
    target: "target" in aim ? aim.target : { kind: "session", sessionId: active.id, cwd: active.cwd },
    cwdHint: active.cwd,
    repoId: repo?.id ?? null,
    ...(recalled ? { when: recalled } : {}),
    origin: recalled && recalled.kind !== "now"
      ? `${active.title} · ${recalledWhenNote(repo?.repoName ?? baseName(active.cwd))}`
      : active.title,
  };
}
