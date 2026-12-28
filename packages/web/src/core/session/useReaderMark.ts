/**
 * Draws the reader's mark (`readerMark.ts`) and follows it. One data attribute on the marked block, set from outside
 * React like the pick's tick (`useReaderPick.tsx`): marking the next paragraph every few seconds then costs a lookup in
 * one block, not a new render of forty turns.
 *
 * React keeps the attribute for as long as it keeps the element, and does not know to put it on a new one, so it is set
 * again after every render of the reader. With no mark that is a comparison and nothing else.
 */
import { useEffect, useLayoutEffect, useRef, type MutableRefObject, type RefObject } from "react";
import { markedIn } from "./readerAnchors";
import { followMark, HANDS_QUIET_MS, overlaps, readerMark, type Span } from "./readerMark";
import type { ReaderMark } from "../../sdk/types.ts";

/** The attribute `07-reader.css` draws. */
const MARK = "rmark";
/** How long a scroll of ours may take before a scroll counts as the person's again. */
const OWN_SCROLL_MS = 1500;

/** `stickRef`: the reader's "follow the tail" switch, off once the mark takes the screen away from the tail. */
export function useReaderMark(bodyRef: RefObject<HTMLElement | null>, stickRef: MutableRefObject<boolean>, sessionId: string): void {
  const drawn = useRef<HTMLElement[]>([]);
  const sid = useRef(sessionId);
  sid.current = sessionId;

  const mine = (): ReaderMark | null => {
    const m = readerMark.get();
    return m && m.sessionId === sid.current ? m : null;
  };
  const draw = () => {
    const body = bodyRef.current, m = mine();
    if (!m && !drawn.current.length) return;
    const now = body && m ? markedIn(body, m) : [];
    for (const el of drawn.current) if (!now.includes(el)) delete el.dataset[MARK];
    for (const el of now) el.dataset[MARK] = "1";
    drawn.current = now;
  };
  // After EVERY render, on purpose: a new element has no mark yet.
  useLayoutEffect(draw);

  useEffect(() => {
    const body = bodyRef.current;
    if (!body) return;
    let last = mine();
    let fingers = 0, handAt = -Infinity;
    /** Our own scroll: where to, since when, and whether it got there. */
    let own: { to: number; at: number; there: boolean } | null = null;
    /** What the person must be able to see to be followed, while a follow waits for their hand to be still. */
    let owed: HTMLElement[] | null = null;
    let timer: number | undefined;

    const gliding = () => own !== null && performance.now() - own.at < OWN_SCROLL_MS;
    // Choosing blocks is a hand on the reader too, with no finger down between two taps (`useReaderPick.tsx`).
    const quiet = () => (fingers > 0 || body.closest("[data-choosing]") ? 0 : performance.now() - handAt);
    const span = (el: Element): Span => el.getBoundingClientRect();
    const seen = (els: readonly HTMLElement[]) => { const v = span(body); return els.some((el) => el.isConnected && overlaps(span(el), v)); };

    /** Follow to the block drawn now, for a person who can see one of `from`. */
    const follow = (from: HTMLElement[], sure: boolean) => {
      clearTimeout(timer);
      owed = null;
      const first = drawn.current[0], end = drawn.current[drawn.current.length - 1];
      if (!first || !end || !body.clientHeight) return;
      const view = span(body);
      const block = { top: span(first).top, bottom: span(end).bottom };
      const go = followMark({ withIt: sure || seen(from), block, view, handsQuietMs: quiet() });
      if (go === "stay") return;
      if (go === "wait") {
        owed = from;
        timer = window.setTimeout(() => follow(from, false), HANDS_QUIET_MS);
        return;
      }
      const room = view.bottom - view.top;
      const want = body.scrollTop + block.top - view.top - (go === "top" ? 0 : (room - (block.bottom - block.top)) / 2);
      const to = Math.round(Math.max(0, Math.min(want, body.scrollHeight - body.clientHeight)));
      own = { to, at: performance.now(), there: false };
      stickRef.current = false;
      // A page nobody sees does not animate (Chromium), so it would stay behind for good and look like a person who scrolled away.
      body.scrollTo({ top: to, behavior: document.visibilityState === "visible" ? "smooth" : "auto" });
    };

    const moved = () => {
      const m = mine(), was = drawn.current;
      // Measured before the mark moves. Still on the way to the block before counts as being with it.
      const sure = !!last && (gliding() || (!!owed && seen(owed)) || seen(was));
      const before = owed ?? was;
      draw();
      const first = !last;
      last = m;
      if (!m) { clearTimeout(timer); owed = null; return; }
      const turn = first ? drawn.current[0]?.closest<HTMLElement>(".tr-turn") : null;
      follow(first ? (turn ? [turn] : []) : before, sure);
    };

    const down = (e: TouchEvent) => { fingers = e.touches.length; own = null; };
    const up = (e: TouchEvent) => { fingers = e.touches.length; handAt = performance.now(); };
    const wheel = () => { own = null; handAt = performance.now(); };
    // Every scroll that is not ours is the person's: a finger and its momentum, a wheel, a key, the scrollbar, a jump from
    // the outline. The reader keeping up with its own tail counts too, which costs a second's wait and nothing else.
    const scrolled = () => {
      if (own && gliding()) {
        // It may report its last position twice, so arriving does not end it; moving on from there does.
        const at = Math.abs(body.scrollTop - own.to) < 2;
        // Landing near the end must not switch the tail on: the reader's own handler, before this one, takes it for a person who went there.
        if (at || !own.there) { own.there = at; stickRef.current = false; return; }
      }
      own = null;
      handAt = performance.now();
    };
    const passive = { passive: true } as const;
    body.addEventListener("touchstart", down, passive);
    body.addEventListener("touchend", up, passive);
    body.addEventListener("touchcancel", up, passive);
    body.addEventListener("wheel", wheel, passive);
    body.addEventListener("scroll", scrolled, passive);
    const stop = readerMark.subscribe(moved);
    return () => {
      stop();
      clearTimeout(timer);
      body.removeEventListener("touchstart", down);
      body.removeEventListener("touchend", up);
      body.removeEventListener("touchcancel", up);
      body.removeEventListener("wheel", wheel);
      body.removeEventListener("scroll", scrolled);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the refs are stable and `mine`/`draw` read only refs; a new session is a new reading
  }, [sessionId]);
}
