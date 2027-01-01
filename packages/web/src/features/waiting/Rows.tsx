/** The scrolling half of a page: where it was scrolled to comes back with it, and a long list is drawn as it is scrolled. */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { scrolls } from "./nav";

/** So many rows at once; "Finished" has hundreds. */
export const ROWS_STEP = 60;

/**
 * `sign` says what is shown (repo, search, chip, order): a different one starts at the top again. `children` gets how
 * many rows may be drawn, and what stands after them while there are more.
 */
export function Scroller({ page, sign, children }: { page: number; sign: string; children: (shown: number, more: (left: boolean) => ReactNode) => ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(() => scrolls.get(page)?.shown ?? ROWS_STEP);
  const last = useRef(sign);
  useLayoutEffect(() => { if (box.current) box.current.scrollTop = scrolls.get(page)?.top ?? 0; }, [page]);
  useLayoutEffect(() => {
    if (last.current === sign) return;
    last.current = sign;
    scrolls.delete(page);
    setShown(ROWS_STEP);
    if (box.current) box.current.scrollTop = 0;
  }, [sign, page]);
  const more = (left: boolean) => (left ? <More key={shown} onNear={() => setShown((n) => n + ROWS_STEP)} /> : null);
  return (
    <div className="sheet-scroll wl-scroll" data-scroll-own ref={box} onScroll={(e) => scrolls.set(page, { top: e.currentTarget.scrollTop, shown })}>
      {children(shown, more)}
    </div>
  );
}

/** Nothing to see: the end of what is drawn, told before it comes into view. */
function More({ onNear }: { onNear: () => void }) {
  const end = useRef<HTMLDivElement>(null);
  const near = useRef(onNear);
  near.current = onNear;
  useEffect(() => {
    const el = end.current;
    if (!el) return;
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) near.current(); }, { root: el.closest(".wl-scroll"), rootMargin: "0px 0px 1200px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return <div ref={end} className="wl-more" aria-hidden />;
}
