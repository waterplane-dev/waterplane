import { useLayoutEffect } from "react";
import { usePref } from "../prefs";
import { goHome } from "../route/home";
import { useSessionTabs } from "../../sessionTabs";
import { track } from "../../usage";
import { LogoScene } from "../Logo";
import { useWide } from "./layout";

/** The least height the button takes, published as `--ui-home-h`, and its width as `--ui-home-w` (`styles/09-strips.css`). */
export const HOME_H = 40;
export const HOME_W = 56;

/**
 * **The top-left button**: the logo with the number of open tabs, in the same place on every phone-layout
 * screen, and the way to the start page from all of them (R-tabs-023). Mounted beside `App` for the reason
 * the strips are: a sheet written next year has it without being told.
 *
 * It spans the connection and machine strips, which start to its right. The bar behind it is what those
 * strips leave: with one of them off the other fills the height, with both off it is this button's own line.
 * On a wide window the start page is the sidebar, always on screen, and there is no such button.
 */
export function HomeButton() {
  return useWide() ? null : <Bar />;
}

function Bar() {
  const n = useSessionTabs((s) => s.all.length);
  const counted = usePref("logoCount");
  // Before paint, so the strips never show for a frame under the logo.
  useLayoutEffect(() => {
    const css = document.documentElement.style;
    css.setProperty("--ui-home-h", `${HOME_H}px`);
    css.setProperty("--ui-home-w", `calc(${HOME_W}px + env(safe-area-inset-left))`);
    return () => { css.removeProperty("--ui-home-h"); css.removeProperty("--ui-home-w"); };
  }, []);
  return (
    <div className="home-bar">
      <button className="home-btn" data-hint="tabs.logo" aria-label={`open tabs, ${n}`}
        title={`the start page, from any screen — ${n} open tab${n === 1 ? "" : "s"}`}
        onClick={() => { track("action:nav.home"); goHome(); }}>
        <LogoScene />
        {counted && n > 0 && <span className="home-n" aria-hidden="true">{n}</span>}
      </button>
    </div>
  );
}
