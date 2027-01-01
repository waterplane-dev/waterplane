/**
 * What a queued row IS, read off its fields: may its words be rewritten, does it open a session,
 * does it start work in a repo. Pure (no store) — the half of `outbox.ts` that only reads a row,
 * re-exported from there so every caller keeps its import.
 */
import type { OutboxEntry } from "../../outbox";   // type-only: erased before node sees it
import { isRelayedLive } from "../../relayedRow.ts";

/**
 * May this queued entry's text be rewritten in the Backlog?
 *
 * Text entries and work items: always. An OP is a payload, not prose — a
 * `build.run` names a saved command by id, so "tap to rewrite" there could only
 * corrupt it. A fan-out run or follow-up IS carried by its text, and so is a
 * `session.create` that carries a first prompt: what a queued open is FOR is
 * the prompt that runs once the CLI is up, and a queue you cannot put that
 * prompt into (or fix, once the link has been down for twenty minutes) is a
 * queue holding an empty terminal. The caller rewrites the payload field
 * alongside `text` — `op.text` for a fan-out, `op.prompt` for a create.
 */
export function isEditableEntry(e: OutboxEntry): boolean {
  if (e.status !== "queued") return false;
  // The background link already wrote this one: the desktop holds the OLD words.
  if (isRelayedLive(e)) return false;
  // An upload is bytes, not prose: its `text` is a label ("file · shot.jpg").
  if (e.mode === "upload") return false;
  // An answer is a KEYSTROKE ("2\r", "\x1b") bound to one question box by
  // fingerprint. There is nothing to edit — the meaning is the option that was
  // tapped, not the character — and a hand-typed replacement would be delivered
  // against a fingerprint it no longer matches. Change your mind by discarding
  // it and tapping another option.
  if (e.answer) return false;
  if (e.mode !== "op") return true;
  const t = e.op?.t;
  return t === "fanout.run" || t === "fanout.followup" || t === "session.create";
}

/** Is this the op that OPENS a session? Its lane (`create:<cwd>`) is where the
 *  prompts meant to run afterwards queue up, so the queue UI needs to tell it
 *  apart from a fan-out or a build. */
export function isCreateOp(e: OutboxEntry): boolean {
  return e.mode === "op" && e.op?.t === "session.create";
}

/**
 * Can the Send sheet open this entry as itself: its words AND where they go? A file, an answer and a saved command have
 * no words; a follow-up to a sweep goes to sessions the sheet cannot name, and a sweep without its repos to none.
 */
export function opensInSheet(e: OutboxEntry): boolean {
  if (e.mode === "upload" || e.answer) return false;
  if (e.mode !== "op") return true;
  const op = e.op;
  switch (op?.t) {
    case "session.create": return true;
    case "fanout.run": return "dirs" in op && Array.isArray(op.dirs) && op.dirs.length > 0;
    case "intent.post": return op.intent.payload.kind === "prompt";
    case "schedule.save": return op.entry.action.kind !== "build";
    default: return false;
  }
}
