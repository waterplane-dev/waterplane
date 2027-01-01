/** Items to put in order, by arrow or by drag. The new order is shown at the tap; whoever owns it is asked by `onOrder`. */
import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, GripVertical } from "lucide-react";
import { Button } from "../../kit";
import type { WaitingItem } from "../../waiting";
import { moved } from "./orderLogic";

/** How long a new order is believed before the list that came back has the last word. */
const BELIEVE_MS = 6_000;

export function OrderRows({ items, onOrder }: { items: readonly WaitingItem[]; /** False: not sent, so nothing moves. */ onOrder: (keys: string[]) => boolean }) {
  const own = items.map((it) => it.key), sign = own.join("\n");
  const [want, setWant] = useState<{ keys: string[]; of: string } | null>(null);
  const [drag, setDrag] = useState<{ key: string; keys: string[] } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const same = (a: readonly string[]) => a.length === own.length && a.every((k) => own.includes(k));
  const keys = drag && same(drag.keys) ? drag.keys : want && want.of === sign && same(want.keys) ? want.keys : own;
  const rows = keys.map((k) => items.find((it) => it.key === k)!);

  useEffect(() => {
    if (!want) return;
    const t = window.setTimeout(() => setWant(null), BELIEVE_MS);
    return () => window.clearTimeout(t);
  }, [want]);

  const settle = (next: string[]): void => {
    const now = want && want.of === sign ? want.keys : own;
    if (next.join("\n") !== now.join("\n") && onOrder(next)) setWant({ keys: next, of: sign });
  };
  const live = useRef(settle);
  live.current = settle;

  // On the window: a touch that starts on the grip belongs to the grip, and the scroller never hears it move.
  const held = drag?.key ?? null;
  const latest = useRef<string[]>([]);
  useEffect(() => {
    if (!held) return;
    const move = (e: PointerEvent): void => {
      const all = [...(box.current?.querySelectorAll<HTMLElement>("[data-order]") ?? [])];
      const to = all.findIndex((el) => { const r = el.getBoundingClientRect(); return e.clientY < r.bottom; });
      const from = latest.current.indexOf(held), at = to < 0 ? all.length - 1 : to;
      if (from < 0 || from === at) return;
      latest.current = moved(latest.current, from, at);
      setDrag({ key: held, keys: latest.current });
    };
    const end = (e: PointerEvent): void => { if (e.type === "pointerup") live.current(latest.current); setDrag(null); };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
    return () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", end); window.removeEventListener("pointercancel", end); };
  }, [held]);

  return (
    <div className="wl-card" ref={box}>
      {rows.map((it, i) => (
        <div key={it.key} className={`wl-row wl-order${held === it.key ? " held" : ""}`} data-order={it.key}>
          <span className="wl-grip" aria-hidden onPointerDown={(e) => { e.preventDefault(); latest.current = keys; setDrag({ key: it.key, keys }); }}><GripVertical size={18} /></span>
          <span className="wl-text"><span className="wl-title">{it.title}</span></span>
          {i > 0 && <Button aria-label={`move “${it.title}” up`} onClick={() => settle(moved(keys, i, i - 1))}><ArrowUp size={17} aria-hidden /></Button>}
          {i < rows.length - 1 ? <Button aria-label={`move “${it.title}” down`} onClick={() => settle(moved(keys, i, i + 1))}><ArrowDown size={17} aria-hidden /></Button> : <span className="wl-nokey" />}
        </div>
      ))}
    </div>
  );
}
