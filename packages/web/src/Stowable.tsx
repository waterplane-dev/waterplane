import { createContext, useCallback, useContext, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { ArrowDownToLine, ArrowUpFromLine, type LucideIcon } from "lucide-react";
import { useDialogStep } from "./backStep";
import { Button } from "./kit/Button";
import { coveringKey, sharesFact, stow, stowVersion, subscribeStow, trayAdd, trayEntries, unstow } from "./stow";
import { track } from "./usage";
import { askNotice } from "./Confirm";
import { LS, lsBool, lsSetBool } from "./storage";

/**
 * The hide, made visible: a ghost of the strip flies from where it stood into
 * the hidden-strips button in the terminal's corner group (`StowCorner`), and
 * that button pulses as it lands. A hidden strip that just vanished read as
 * gone; watching it go somewhere says where to get it back (owner, 2026-12-03).
 *
 * DOM only, and nothing here decides anything: with no corner button on screen
 * (covered, or another screen) there is no flight, and the fold has happened
 * either way. Reduced motion keeps the pulse and drops the flight.
 */

/** The strip a hide button sits in. On the session screen every strip is a
 *  child of the screen (`data-whole-bars`, `useWholeBars.ts`); elsewhere, the
 *  last ancestor that is still strip-sized. */
export function stripRectOf(btn: HTMLElement): DOMRect {
  const cap = window.innerHeight * 0.45;
  let el: HTMLElement = btn;
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
    if (p.hasAttribute("data-whole-bars")) break;
    const r = p.getBoundingClientRect();
    if (r.height > cap || r.width > window.innerWidth + 1) break;
    el = p;
  }
  return el.getBoundingClientRect();
}

const FLIGHT_MS = 520;
const PULSE_MS = 1400;

function pulse(target: HTMLElement): void {
  target.classList.remove("stow-landed");
  void target.offsetWidth; // restart the animation on a second hide in a row
  target.classList.add("stow-landed");
  window.setTimeout(() => target.classList.remove("stow-landed"), PULSE_MS);
}

/** Resolves once the ghost has landed and the button has pulsed (a dialog after
 *  it would cover the button it names), at once when there is nowhere to fly. */
export function flyToCorner(from: DOMRect): Promise<void> {
  return new Promise((done) => {
    // Two frames: the fold re-renders, and the corner button appears on the first hide.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const target = document.querySelector<HTMLElement>('[data-hint="term.folded"]');
      if (!target || !target.getClientRects().length) { done(); return; }
      const landed = () => { pulse(target); window.setTimeout(done, PULSE_MS); };
      const to = target.getBoundingClientRect();
      const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      if (still || !from.width || !from.height || typeof document.body.animate !== "function") { landed(); return; }
      const ghost = document.createElement("div");
      ghost.className = "stow-ghost";
      ghost.setAttribute("aria-hidden", "true");
      Object.assign(ghost.style, { left: `${from.left}px`, top: `${from.top}px`, width: `${from.width}px`, height: `${from.height}px` });
      document.body.appendChild(ghost);
      const dx = to.left + to.width / 2 - (from.left + from.width / 2);
      const dy = to.top + to.height / 2 - (from.top + from.height / 2);
      const sx = to.width / from.width;
      const sy = to.height / from.height;
      const anim = ghost.animate([
        { transform: "translate(0, 0) scale(1, 1)", opacity: 0.85 },
        { transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})`, opacity: 0.4 },
      ], { duration: FLIGHT_MS, easing: "cubic-bezier(.5, 0, .2, 1)" });
      const land = () => { ghost.remove(); landed(); };
      anim.onfinish = land;
      anim.oncancel = land;
    }));
  });
}


/** The first hide on this phone explains, once, where hidden strips go — after
 *  the strip has been SEEN flying there, so the words point at something just
 *  watched. Later hides are told by the flight alone. */
function explainStowOnce(): void {
  if (lsBool(LS.stowExplained)) return;
  lsSetBool(LS.stowExplained, true);
  void askNotice({
    title: "Hidden strips wait in the corner",
    lines: [
      "It went into the button that just pulsed, at the start of the terminal's corner group, with a count of hidden strips.",
      "Tap that button to bring it back. A strip also comes back by itself when it has something new.",
    ],
    okLabel: "got it",
  });
}

/**
 * A strip that can be folded away and brought back — one wrapper for every card
 * that stands above the prompt bar (`stow.ts` says why it is a fold, never a
 * close).
 *
 * The strip draws `<StowButton />` at the end of its head — the SAME control,
 * same words, same look on every strip (the owner's ask, 2026-11-01: some
 * strips had a ×, some "fold", in two different faces). Folded, the strip is
 * not rendered at all and is listed behind `<StowCorner />`, ONE button in the
 * terminal's floating corner group that is there only while something is
 * folded — so every folded strip comes back from one place, and that place is
 * on screen in typing room and full screen too (the status line it used to
 * ride is not).
 *
 * Folding exists only where that corner does: the session screen marks itself
 * with `<StowHome>`. Anywhere else (the download strip on the launcher) a
 * `Stowable` draws its strip unfolded and `StowButton` is absent — a fold with
 * no way back on that screen would be a close.
 *
 * `stowKey` is the strip's CONTENT: what it shows that a person would want to
 * read again if it changed, one fact per line. Folding holds while no fact is
 * new, so new content comes back up unasked — and stays up: the fold it broke
 * is dropped, never re-applied when the old content returns.
 */
const FoldCtx = createContext<((from: HTMLElement) => void) | null>(null);
const HomeCtx = createContext(false);

/** The screen that carries `StowCorner` — strips inside it may fold. */
export function StowHome({ children }: { children: ReactNode }) {
  return <HomeCtx.Provider value>{children}</HomeCtx.Provider>;
}

export function Stowable({ slot, stowKey, label, detail, icon, children }: {
  slot: string;
  stowKey: string;
  /** The chip's words — the strip's own title, as drawn. */
  label: string;
  detail?: string;
  icon: LucideIcon;
  children: ReactNode;
}) {
  useSyncExternalStore(subscribeStow, stowVersion);
  const home = useContext(HomeCtx);
  const foldedAs = home ? coveringKey(slot, stowKey) : null;
  const folded = foldedAs != null;
  const fold = useCallback((from: HTMLElement) => {
    track(`action:stow.${slot}`);
    // Measured BEFORE the fold: once stowed the strip is not rendered.
    const was = stripRectOf(from);
    stow(slot, stowKey);
    void flyToCorner(was).then(explainStowOnce);
  }, [slot, stowKey]);
  const heldBy = useRef<string | null>(null);
  useEffect(() => {
    if (foldedAs != null) { heldBy.current = foldedAs; return; }
    // Dropped only when the news grew out of what was folded (a fact shared):
    // another session's strip at the same spot is not that fold's business.
    const held = heldBy.current;
    heldBy.current = null;
    if (held != null && sharesFact(held, stowKey)) unstow(slot, held);
  }, [slot, foldedAs, stowKey]);
  useEffect(() => {
    if (foldedAs == null) return;
    return trayAdd({ slot, label, detail, icon, unfold: () => { track(`action:unstow.${slot}`); unstow(slot, foldedAs); } });
  }, [foldedAs, slot, label, detail, icon]);
  if (folded) return null;
  if (!home) return <>{children}</>;
  return <FoldCtx.Provider value={fold}>{children}</FoldCtx.Provider>;
}

/** The fold control — one face on every strip; no variants on purpose.
 *  Renders nothing outside a `Stowable` on a `StowHome` screen. */
export function StowButton() {
  const fold = useContext(FoldCtx);
  if (!fold) return null;
  return (
    // raw: `onPointerDown` keeps the compose box focused (kit Button would too, but its
    // `.key` face is the header's 44px fingertip, too tall for a strip's head)
    <button className="stow-btn" onPointerDown={(e) => e.preventDefault()} onClick={(e) => fold(e.currentTarget)}
      title="hide this strip — it waits behind the hidden-strips button in the terminal's corner"
      aria-label="hide strip">
      <ArrowDownToLine size={14} /> hide
    </button>
  );
}

/**
 * Where every folded strip comes back from: one button in the terminal's corner
 * group, carrying the count, present only while something is folded. A tap
 * lists exactly those strips (a count is a filter); a row unfolds its strip.
 */
export function StowCorner({ iconSize }: { iconSize: number }) {
  const rows = useSyncExternalStore(subscribeStow, trayEntries);
  const [open, setOpen] = useState(false);
  useEffect(() => { if (!rows.length) setOpen(false); }, [rows.length]);
  useDialogStep(open && rows.length > 0, () => setOpen(false));
  if (!rows.length) return null;
  const n = rows.length;
  const label = `${n} hidden strip${n > 1 ? "s" : ""} — tap to bring ${n > 1 ? "them" : "it"} back`;
  return (
    <span className="stow-corner">
      <Button className={open ? "active" : undefined} data-hint="term.folded"
        onPointerDown={(e) => e.preventDefault()}
        aria-label={label} aria-expanded={open} title={label}
        onClick={() => { track("action:stow.corner"); setOpen((o) => !o); }}>
        <ArrowUpFromLine size={iconSize} /><span className="term-zoom-count">{n}</span>
      </Button>
      {open && (
        <div className="stow-pop" role="menu">
          <div className="stow-pop-head">hidden strips</div>
          {rows.map((r) => {
            const Icon = r.icon;
            return (
              // raw: a menu row that is itself the tap target
              <button key={r.slot} role="menuitem" className="stow-row"
                onPointerDown={(e) => e.preventDefault()} onClick={r.unfold}
                title={`open ${r.label} again`}>
                <Icon size={14} /> <span className="stow-row-label">{r.label}</span>
                {r.detail ? <span className="mono stow-row-detail">{r.detail}</span> : null}
                <span className="stow-row-go">show</span>
              </button>
            );
          })}
        </div>
      )}
    </span>
  );
}
