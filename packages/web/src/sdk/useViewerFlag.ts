import { useEffect } from "react";

/**
 * While a full-screen media viewer (a near-black scrim in both themes) is on screen,
 * `<html data-viewer>` is set. The iOS shell reads it beside `data-theme` so the
 * status bar's clock stays light over the black, whatever the page theme is.
 * Counted, so two viewers stacked clear it only when the last one closes.
 */
const open = { n: 0 };
export function useViewerFlag(on: boolean): void {
  useEffect(() => {
    if (!on || typeof document === "undefined") return;
    open.n += 1;
    document.documentElement.setAttribute("data-viewer", "1");
    return () => {
      open.n -= 1;
      if (open.n <= 0) { open.n = 0; document.documentElement.removeAttribute("data-viewer"); }
    };
  }, [on]);
}
