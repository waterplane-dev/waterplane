/**
 * The one mark an extension may set in the reader (`setReaderMark` in the SDK): the block it is at now, such as the
 * paragraph being read aloud. This is the state and the decision about scrolling; `useReaderMark.ts` draws it.
 */
import type { ReaderMark } from "../../sdk/types.ts";
import { createStore } from "../../sdk/store.ts";

/** The mark now. One for the whole app: there is one reader on screen and one thing going on in it. */
export const readerMark = createStore<ReaderMark | null>(null);

const same = (a: ReaderMark, b: ReaderMark) =>
  a.sessionId === b.sessionId && a.turnId === b.turnId && a.block === b.block && a.l0 === b.l0 && a.l1 === b.l1;

/**
 * Mark a block of an answer in the reader, or take the mark away (`null`). Call it as often as you like: the same mark
 * again changes nothing. It is drawn wherever that session's reader is on screen, and again whenever it comes back, so
 * whoever sets it must also clear it when it is done.
 *
 * The reader follows a mark that moves on only for a person who is with it: the block marked before is on screen, or
 * this is the first mark and its turn is. Someone who scrolled away is left where they are, and is followed again once
 * they scroll back to the marked block.
 */
export function setReaderMark(mark: ReaderMark | null): void {
  readerMark.set((prev) => (prev && mark && same(prev, mark) ? prev : mark));
}

/** How long the reader keeps still after the person scrolled or let go of it. */
export const HANDS_QUIET_MS = 1000;

export interface Span { readonly top: number; readonly bottom: number }

/** One pixel row in common is enough: the person can see where it is. */
export const overlaps = (a: Span, b: Span): boolean => a.top < b.bottom && a.bottom > b.top;

/**
 * What the reader does when the mark moves to a block. `stay`: nothing, either because the block is on screen whole or
 * because the person is somewhere else. `wait`: it would follow, but a hand is on the reader or was a moment ago, so ask
 * again once it has been still. `top`/`middle`: scroll, the block's start to the top when it is taller than the screen.
 */
export function followMark(p: {
  /** Is the person with the mark: the block marked before (or, for a first mark, this one's turn) is on screen. */
  withIt: boolean;
  block: Span;
  view: Span;
  /** Since a finger was lifted or the reader was scrolled by hand; 0 while a finger is down. */
  handsQuietMs: number;
}): "stay" | "wait" | "top" | "middle" {
  if (!p.withIt) return "stay";
  if (p.block.top >= p.view.top && p.block.bottom <= p.view.bottom) return "stay";
  if (p.handsQuietMs < HANDS_QUIET_MS) return "wait";
  return p.block.bottom - p.block.top > p.view.bottom - p.view.top ? "top" : "middle";
}
