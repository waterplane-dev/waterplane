/**
 * The strips extensions add at the top of every screen (`DockDef`): the last of the fixed stack, under the connection,
 * machine and session-tab strips.
 *
 * Under them because it comes and goes and they do not: appearing below, it moves the screen and leaves the tabs where
 * the thumb knows them. Mounted beside `App` in `main.tsx` for the reason its neighbours are: `App` returns early once
 * per sheet, and a player has to stay in reach over every one of them.
 *
 * Unlike its neighbours it stays up in typing room and full screen (`html[data-typing]`), at the very top: those modes
 * hide readings, and this may be the only control over something still running, such as a voice talking.
 */
import { useCallback, useEffect, useLayoutEffect, useState, type CSSProperties } from "react";
import type { DockDef } from "../sdk/types.ts";
import { usePluginList } from "../sdk/extensions";
import { keepFocus } from "./compose/ComposeBar";
import { dockPlaces, withShown } from "./dockPlaces.ts";
import { ExtBoundary } from "./ExtBoundary";
import { docks } from "./extensionPoints.ts";

const NONE: ReadonlySet<string> = new Set();

export function DockBar() {
  // `hideWhen` follows which extensions are on.
  usePluginList();
  // Not on the first pass: `docks()` asks `core()`, which `App` binds as it renders.
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const [shown, setShown] = useState(NONE);
  const report = useCallback((key: string, on: boolean) => setShown((s) => withShown(s, key, on)), []);
  const entries = ready ? docks() : [];
  const { at, height } = dockPlaces(entries.map((e) => e.key), shown);

  // Before paint, with the strips themselves: the screen makes room in the frame they appear in.
  useLayoutEffect(() => {
    document.documentElement.style.setProperty("--ui-dock-h", `${height}px`);
    return () => { document.documentElement.style.removeProperty("--ui-dock-h"); };
  }, [height]);

  return (
    <>
      {entries.map((e) => (
        <ExtBoundary key={e.key} feature={e.feature} what="its strip at the top" quiet>
          <Dock id={e.key} def={e.def} at={at.get(e.key)} report={report} />
        </ExtBoundary>
      ))}
    </>
  );
}

/** One strip. Always mounted, so `useShown` keeps its place in the hook order; it draws an element only while shown. */
function Dock({ id, def, at, report }: { id: string; def: DockDef; at: number | undefined; report: (key: string, on: boolean) => void }) {
  const shown = def.useShown();
  // The cleanup also runs when the boundary takes a strip that threw away, so its room goes with it.
  useLayoutEffect(() => {
    report(id, shown);
    return () => report(id, false);
  }, [id, shown, report]);
  if (!shown || at === undefined) return null;
  // A key here is tapped with the keyboard up. Taking focus would end typing room, and the strips it brings back move
  // this one out from under the finger before the click lands.
  return <div className="dock" onPointerDown={keepFocus} style={{ "--dock-at": `${at}px` } as CSSProperties}><DockBody def={def} /></div>;
}

/** `render` in a component of its own, so a hook in it is not one of `Dock`'s that comes and goes. */
const DockBody = ({ def }: { def: DockDef }) => <>{def.render()}</>;
