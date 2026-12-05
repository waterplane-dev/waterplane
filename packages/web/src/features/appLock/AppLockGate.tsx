/**
 * What the lock does to the page: watches the app go and come back, and while
 * locked draws the card over everything and takes the rest out of reach.
 * `App` stays mounted under it, so sends, notifications and updates carry on.
 */
import { useEffect, useLayoutEffect } from "react";
import { createPortal } from "react-dom";
import { holdBack } from "../../backStep";
import { sayIfCannotLock } from "./actions";
import { LockScreen } from "./LockScreen";
import { useAppLock } from "./store";

/** A hardware keyboard still reaches the app's document-level shortcuts past `inert`. */
function swallowKey(e: KeyboardEvent): void {
  if (e.target instanceof Element && e.target.closest(".app-lock")) return;
  e.stopImmediatePropagation();
  // Tab keeps its default: everything but the card is inert, so it can only land on the card.
  if (e.key === "Tab") return;
  e.preventDefault(); // Enter on a focused control outside the card is a click: stop the default too
}

/** Everything in `body` but the card: `#root`, and the layers that live beside it (model wheel, receipts). */
function outsideCard(): HTMLElement[] {
  return Array.from(document.body.children).filter((el): el is HTMLElement => el instanceof HTMLElement && !el.querySelector(".app-lock") && !el.classList.contains("app-lock"));
}

/**
 * The card alone, before `App` exists: nothing here dials. In `#root` and not a portal, or the
 * boot trap reads an empty root as a boot that failed and paints over it.
 */
export function SealGate() {
  useLayoutEffect(() => {
    holdBack(true);
    return () => holdBack(false);
  }, []);
  return <LockScreen />;
}

export function AppLockGate() {
  const isLocked = useAppLock();

  useEffect(() => { sayIfCannotLock(); }, []);

  // Layout, not passive: nothing under the card may take a tap in its first frame.
  useLayoutEffect(() => {
    if (!isLocked) return;
    const held = outsideCard().filter((el) => !el.hasAttribute("inert"));
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur(); // the keyboard goes with it
    for (const el of held) el.toggleAttribute("inert", true);
    holdBack(true);
    window.addEventListener("keydown", swallowKey, true);
    return () => {
      for (const el of held) el.toggleAttribute("inert", false);
      holdBack(false);
      window.removeEventListener("keydown", swallowKey, true);
    };
  }, [isLocked]);

  return isLocked ? createPortal(<LockScreen />, document.body) : null;
}
