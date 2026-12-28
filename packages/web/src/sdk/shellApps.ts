/**
 * Opens another app of this phone by its name (`ShellAppsPlugin.java`). A plain navigation to `scheme://…` goes to whichever
 * app claims the scheme; this goes to the named one or to nobody.
 *
 * "opened": Android started it. "missing": it is not there, or does not open that address. "other": an app
 * of that name is there, signed with another key than the one that was opened first, and was not opened. "cannot": this app shell is too old,
 * or this is no app shell; the caller decides what else to do.
 */
import { nativePlugin } from "../shellBridge.ts";

interface AppsPlugin { open(o: { package: string; url: string }): Promise<{ opened?: boolean; other?: boolean }> }
export type AppOpened = "opened" | "missing" | "other" | "cannot";

export async function openApp(pkg: string, url: string): Promise<AppOpened> {
  const p = nativePlugin<AppsPlugin>("Apps");
  if (typeof p?.open !== "function") return "cannot";
  try { const r = await p.open({ package: pkg, url }); return r.opened === true ? "opened" : r.other === true ? "other" : "missing"; } catch { return "missing"; }
}
