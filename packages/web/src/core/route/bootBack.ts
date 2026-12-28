/**
 * Back on the screens in front of `App` (Welcome, `HostSetup.tsx`): `useRoute` is not mounted there, so a history entry pushed by
 * a screen of theirs would be popped with nobody listening. Same stack, same landing (`landRoute.ts`), no route to set.
 */
import { useEffect } from "react";
import { isBackHeld, routeStack, setRouted } from "../../backStep.ts";
import { defineShellGlobal } from "../../shellBridge.ts";
import { landPop, landRoute } from "./landRoute.ts";

/** `window.shellBack()`: is there a screen of ours to go back to? If so, go. (`useRoute.ts` says why the shell asks.) */
export const installShellBack = (): (() => void) => defineShellGlobal("Back", () => {
  if (routeStack.depth <= 0 || isBackHeld()) return false;
  history.back();
  return true;
}, "");

/** While `on`: this screen is the bottom of the stack, and Back closes what was opened over it (`useBackStep`, `useDialogStep`). */
export function useBootBack(on: boolean): void {
  useEffect(() => {
    if (!on) return;
    landRoute(null, null, null, true);
    const onPop = (): void => { landPop(); };
    window.addEventListener("popstate", onPop);
    setRouted(true);
    const off = installShellBack();
    return () => { off(); setRouted(false); window.removeEventListener("popstate", onPop); };
  }, [on]);
}
