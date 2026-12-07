/**
 * THE SIDE COLUMN — on a wide window, the session's header and its compose
 * box leave the terminal's top and bottom for a column of their own on the
 * right, so the terminal and the reader get the whole height (owner ask
 * 2026-12-07, R-layout-041).
 *
 * WHEN is a setting that follows the person, `sideColumn` (Settings › Look
 * and feel, EXPERIMENTAL and off by default — owner 2026-12-07: "not sure if i
 * like this new mode yet"), plus a line in the session's ☰ that flips what is
 * on screen once it is opted into:
 *  - `off` (default): never, and no ☰ line.
 *  - `auto`: the session pane (the main pane, not the window: the
 *    sidebar's width is the person's to drag) is at least
 *    `SIDE_COL_MIN_PANE_PX` wide — the column's `SIDE_COL_PX` plus
 *    `TERM_MIN_PX` left to the terminal. 760 px is about 95 columns at the
 *    default text size: the claude TUI draws its boxes for 80 and up. With the
 *    default 320 px sidebar that is a window of 1500 CSS px and up.
 *  - `on`: whenever the layout is wide, however narrow the terminal gets.
 *  - `stacked`: opted in, held off from the ☰ line for now.
 * Never on the phone layout: that is structure, decided by `layout.ts` alone.
 *
 * HOW: no element moves. The screen's flex column WRAPS (`[data-side-col]`,
 * `styles/17-wide-layout.css`): the terminal is ordered first at full height,
 * so everything else flows into a second line beside it. The session element
 * keeps its parent and position, so the xterm is never remounted — switching
 * is one refit, like crossing 1024.
 *
 * WHO WRITES (`useSideColumn.ts`, the hooks; this file is the pure half):
 * `paneFits` has one writer, the ResizeObserver callback in
 * `useSideColumn`, which measures the SCREEN — whose width the column does not
 * change, so turning the column on cannot turn it off again. The attribute is
 * set from `sideColumnOn`, the same pure call the menu line reads.
 */

/** The column's default width, CSS px: a phone's width, which every header row
 *  and the compose key row are drawn for. The person drags it (`SideColGrip.tsx`,
 *  the synced `sideColWidth` pref) between `SIDE_COL_MIN_PX` and `SIDE_COL_MAX_PX`;
 *  CSS gets it as `--sess-col-w` and holds it to `SIDE_COL_TERM_FLOOR_PX` of
 *  terminal at any pane width (`--sess-col`). */
export const SIDE_COL_PX = 420;
/** The narrowest column: the compose key row's buttons still fit two lines. */
export const SIDE_COL_MIN_PX = 320;
/** The widest column. */
export const SIDE_COL_MAX_PX = 800;
/** The least terminal a dragged column ever leaves (`always` on a narrow pane
 *  included): about 60 columns. Mirrored in CSS's clamp. */
export const SIDE_COL_TERM_FLOOR_PX = 480;
/** One arrow-key press on the focused grip; Shift is five. */
export const SIDE_COL_STEP_PX = 16;

/** A dragged or stored width as one the column may take. Not a number → the
 *  default. The pane's own floor is CSS's (it moves with the window). */
export function clampSideCol(w: number): number {
  if (!Number.isFinite(w)) return SIDE_COL_PX;
  return Math.round(Math.min(SIDE_COL_MAX_PX, Math.max(SIDE_COL_MIN_PX, w)));
}

/** The narrowest terminal `auto` leaves, CSS px. */
export const TERM_MIN_PX = 760;

/** The narrowest session pane `auto` gives the column, at the default width. */
export const SIDE_COL_MIN_PANE_PX = SIDE_COL_PX + TERM_MIN_PX;

/** The attribute on the session `.screen` that the CSS reads. */
export const SIDE_COL_ATTR = "data-side-col";

/** `off` (the default: an experiment, opted into) · `auto` · `on` · `stacked`
 *  (opted in, held off from the ☰ line for now — which keeps that line). */
export type SideColumnMode = "off" | "auto" | "on" | "stacked";

/** A stored value as a mode: anything unknown is `off`, the default. */
export function sideColumnMode(v: string | null | undefined): SideColumnMode {
  return v === "auto" || v === "on" || v === "stacked" ? v : "off";
}

/** Is a pane `width` px wide room enough for `auto`, with the column `col` px
 *  wide (the person's dragged width)? A width that is not a number is not. */
export function paneFitsColumn(width: number, col: number = SIDE_COL_PX): boolean {
  return Number.isFinite(width) && width >= clampSideCol(col) + TERM_MIN_PX;
}

/** THE decision: column or stacked. */
export function sideColumnOn(mode: SideColumnMode, fits: boolean, wide: boolean): boolean {
  if (!wide) return false;
  return mode === "on" || (mode === "auto" && fits);
}

/** Is the ☰ line drawn? Only once the experiment is opted into, and only wide. */
export function sideColumnLine(mode: SideColumnMode, wide: boolean): boolean {
  return wide && mode !== "off";
}

/** What a tap on the ☰ line stores: the opposite of what is on screen. Off
 *  is `stacked`, never `off` — that would take the line away with it. */
export function sideColumnFlip(shown: boolean): SideColumnMode {
  return shown ? "stacked" : "on";
}
