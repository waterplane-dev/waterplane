import { useEffect, useLayoutEffect, useRef, type UIEvent } from "react";
import { showToast } from "../../toast";
import { homeAsked } from "../route/home";
import { landInCockpit } from "./cockpitLand";
import { cockpitAt } from "./startView";

/**
 * Returning to the start page, from a session or a sheet, mounts its list anew, which would snap it to the top. The saved
 * offset goes back before paint, then `row` (the session just left) is pulled into view if it is off-screen: row order is
 * stable, but sessions opened or closed meanwhile still shift it. `home`: the logo tapped while this list is up takes it
 * to its top. `at`: a session asked for from Sessions (`cockpitAt`) comes before both.
 */
export function useKeptScroll(kept: { top: number }, home: boolean, row: string | null = null, at?: { repo: string | null; sid: string | null; shown(repo: string): string }) {
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => (home ? homeAsked.subscribe(() => ref.current?.scrollTo({ top: 0, behavior: "smooth" })) : undefined), [home]);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.scrollTop = kept.top;
    if (at?.repo) {
      cockpitAt.repo = cockpitAt.sid = null;
      if (!landInCockpit(el, at.repo, at.sid)) showToast(`${at.shown(at.repo)} is hidden here. Its rows are under Hidden, at the end of the list.`);
      return;
    }
    if (!row) return;
    const last = el.querySelector<HTMLElement>(`[data-sid="${CSS.escape(row)}"]`);
    if (!last) return;
    const er = el.getBoundingClientRect(), rr = last.getBoundingClientRect();
    if (rr.top < er.top || rr.bottom > er.bottom) last.scrollIntoView({ block: "center" });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount-only: restore the scroll once when the list mounts, not as rows move
  }, []);
  return { ref, onScroll: (e: UIEvent<HTMLDivElement>): void => { kept.top = e.currentTarget.scrollTop; } };
}
