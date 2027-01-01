/**
 * From the box to the send queue, in the one order that loses nothing: park every held file in the lane its words will
 * travel in, put the paths behind the words, hand the words over, and only then let go of the files and the words.
 * A file that cannot be parked, or a send that is refused, takes the parked ones back and leaves the box as it was.
 *
 * No send path of its own: `send` is `dispatchIntent` / `queueBacklog` (`startActions.ts`), `park` is the queue's
 * `queueImageUpload`. Pure of React and of the app, so node tests the order (`startSend.test.mjs`).
 */
import type { HeldFile } from "./heldFiles.ts";

/** `false`: refused, nothing went. `keep`: part of it went, and these words (and repos) did not. */
export type Handed = boolean | { keep: string[] };

export interface SendSteps {
  park(f: HeldFile, lane: string): Promise<{ relPath: string; ackId: string } | null>;
  /** Take back a parked file. */
  unpark(ackId: string): void;
  ref(relPath: string, note?: string): string;
  send(text: string): Handed | Promise<Handed>;
}

export type Sent = { ok: true; text: string; partly?: string[] } | { ok: false; why?: string };

export const PARK_REFUSED = "This phone could not put the picture or file aside, so nothing was started. Your words and files are still here. Try again while the desktop is connected, or free some space on the phone.";

/** The words with the files' paths behind them, one per line. */
export const wordsWith = (text: string, refs: readonly string[]): string => [text.trim(), ...refs].filter(Boolean).join("\n");

export async function handOver(o: { text: string; files: readonly HeldFile[]; lane: string }, s: SendSteps): Promise<Sent> {
  const parked: { ackId: string; ref: string }[] = [];
  const back = (): void => { for (const p of parked) s.unpark(p.ackId); };
  for (const f of o.files) {
    const p = await s.park(f, o.lane).catch(() => null);
    if (!p) { back(); return { ok: false, why: PARK_REFUSED }; }
    parked.push({ ackId: p.ackId, ref: s.ref(p.relPath, f.note) });
  }
  const text = wordsWith(o.text, parked.map((p) => p.ref));
  const r = await s.send(text);
  // The send path has said why (a toast of its own).
  if (r === false) { back(); return { ok: false }; }
  return { ok: true, text, ...(r === true ? {} : { partly: r.keep }) };
}
