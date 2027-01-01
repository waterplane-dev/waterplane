/**
 * "Aa" in the corner group: the smaller/bigger pair (`ZoomPair`) in a small popover under the button,
 * so the group spends one button on the text size and not two.
 *
 * It STAYS open while you tap, since a size is found by trying, and closes on a tap anywhere else, Back or
 * Escape. Fixed to the viewport and portalled for the model wheel's reason (`ModelWheel.tsx`): in flow it
 * would refit the terminal, whose size it is there to change. Its taps never take the caret: with the
 * keyboard up a lost caret ends typing room and the whole screen moves under the finger.
 */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useDialogStep } from "../../backStep";
import { ZoomPair } from "../../ZoomPair";

export interface ZoomPopProps {
  /** The next step each way, or null at that end of the ladder. */
  smaller: number | null;
  bigger: number | null;
  onZoom(v: number): void;
  /** What is being sized: "reader" or "console". */
  what: string;
  smallerHint: string;
  biggerHint: string;
  /** The button that opened it: the popover hangs under it, or over it at the foot of the screen. */
  anchor: { current: HTMLElement | null };
  onClose(): void;
}

export function ZoomPop({ smaller, bigger, onZoom, what, smallerHint, biggerHint, anchor, onClose }: ZoomPopProps): ReactNode {
  useDialogStep(true, onClose);
  const ref = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<{ top: number; right: number } | null>(null);
  useLayoutEffect(() => {
    const place = () => {
      const a = anchor.current?.getBoundingClientRect(), el = ref.current;
      if (!a || !el) return;
      const below = a.bottom + 6;
      const top = below + el.offsetHeight + 8 <= window.innerHeight ? below : Math.max(8, a.top - 6 - el.offsetHeight);
      const right = Math.max(8, Math.min(window.innerWidth - a.right, window.innerWidth - el.offsetWidth - 8));
      setAt((was) => (was && was.top === top && was.right === right ? was : { top, right }));
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
    // A step at the end of the ladder swaps a button for a word, which changes its width.
  }, [anchor, smaller, bigger]);
  useEffect(() => {
    // preventDefault: answered here, so `core/layout/escape.ts` adds no Back.
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); onClose(); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return createPortal(<>
    <div className="model-wheel-scrim" onPointerDown={(e) => { e.preventDefault(); onClose(); }} />
    <div ref={ref} className="zoom-pop" role="dialog" aria-label={`${what} text size`} data-hint="term.zoom"
      onPointerDown={(e) => e.preventDefault()} style={at ?? { top: 8, right: 8, visibility: "hidden" }}>
      <span className="zoom-pop-what">{what} text</span>
      <ZoomPair smaller={smaller} bigger={bigger} onZoom={onZoom} what={what} subject={`the ${what}`}
        smallerHint={smallerHint} biggerHint={biggerHint} endClassName="term-zoom-px muted" iconSize={18} />
    </div>
  </>, document.body);
}
