/**
 * The side column's hooks and its one store (`sideColumn.ts` is the pure half
 * and the reasoning, R-layout-041).
 */
import { useLayoutEffect, type RefObject } from "react";
import { createStore, useStore } from "../../sdk/store.ts";
import { prefRef, usePref } from "../prefs.ts";
import { useWide } from "./layout.ts";
import { paneFitsColumn, sideColumnOn, SIDE_COL_ATTR } from "./sideColumn.ts";
import { SIDE_COL_VAR } from "./SideColGrip.tsx";

/** Does the session pane on screen fit `auto`'s column? One writer: the
 *  ResizeObserver callback below. */
export const paneFits = createStore<boolean>(false);

/** Column or stacked for the session on screen — the screen's attribute and
 *  the ☰ line both read this. */
export function useSideColumnShown(): boolean {
  return sideColumnOn(usePref("sideColumn"), useStore(paneFits), useWide());
}

/** Keeps `data-side-col` on `ref`'s element in step with the setting and its
 *  width; returns whether the column is drawn and its stored width (the grip's). */
export function useSideColumn(ref: RefObject<HTMLElement | null>): { shown: boolean; width: number } {
  const shown = useSideColumnShown();
  const colW = usePref("sideColWidth");
  // The stored width to CSS; a drag writes the same variable live (`SideColGrip.tsx`).
  useLayoutEffect(() => {
    document.documentElement.style.setProperty(SIDE_COL_VAR, `${colW}px`);
  }, [colW]);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => paneFits.set(paneFitsColumn(el.getBoundingClientRect().width, prefRef("sideColWidth").current));
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref, colW]);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (shown) el.setAttribute(SIDE_COL_ATTR, "");
    else el.removeAttribute(SIDE_COL_ATTR);
  }, [ref, shown]);
  return { shown, width: colW };
}
