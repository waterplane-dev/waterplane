/**
 * The Android apps extension's web half: your repos' apps on this phone. Installed once, then they update
 * themselves; the screen shows what needs you, and every door leads to the same page per app. Imports only
 * `@waterplane/sdk`, `@waterplane/kit`, `@waterplane/shared`, react, lucide-react and its own folder
 * (`local/extension-boundary`). Contract: `shared/wire.mts`.
 *
 * What it contributes to core's chrome:
 *  - the launcher's ☰ line `Android apps`, with the number of apps that need you. A count is a filter: with n
 *    on it the tap opens exactly those (`openCount` → the `waiting` cut), and both are `needsYou` over the one
 *    reading `useApps`. It is NOT lifted into the header beside the bell (`headerKey: false`): it can sit for days.
 *  - `appsDoor`: how core's Downloads and Build sheets show an app and open this screen without naming it.
 *  - `repoActions`: the same screen from the menu of a repo that builds an app.
 *  - `hideWhen`: the line exists only in the Android shell with this extension on — a browser has no
 *    installer to offer, and an entry that opens a screen saying "not here" is worse than none.
 *  - `boot` + `pushes`: the install log's client half and the updates and builds under way, attached once for
 *    the page's life (an overlay returning early in `App.tsx` must not be able to switch either off).
 */
import { createElement } from "react";
import { Boxes } from "lucide-react";
import { featureSheetId, isExtensionEnabled, registerDemoPlugin, shellInstall, type FeatureManifest, type LauncherItemCount } from "@waterplane/sdk";
import { AppsSheet } from "./AppsSheet.tsx";
import { DownloadsLine, RunLine } from "./AppLines.tsx";
import { needsYou, ofRepo } from "./appList.ts";
import { rowsNow, startAppRuns } from "./appRun.ts";
import { onChanged, startInstallLog } from "./installLog.ts";
import { useApps } from "./useApps.ts";
import { keepPlace, openApps } from "./view.ts";
import { demoCalls, demoListed } from "./demofixture.ts";

// The demo desktop lists this builtin as on (`demo/host`), so its answers hold in every demo.
registerDemoPlugin("android-apps", { calls: demoCalls, pushes: () => [], always: true, listed: demoListed });

/** A HOOK (the launcher's `useCount`): the apps that need the person, the list's own first group. */
function useNeedsYou(): LauncherItemCount | null {
  const apps = useApps();
  // Not known yet = no badge at all, never a count that changes a moment later.
  if (!apps.caps) return null;
  const n = needsYou(apps.rows).length;
  return n > 0 ? { n, title: `Android apps: ${n} need${n === 1 ? "s" : ""} you` } : null;
}

export const manifest: FeatureManifest = {
  id: "android-apps",
  // The literal form (`tools/webshape.test.mjs` reads it); `state.ts` opens the same id as APPS_SHEET.
  sheets: [{ id: featureSheetId("android-apps", "main"), persisted: false, render: () => createElement(AppsSheet), keep: keepPlace }],
  launcherItems: [{
    id: "apps",
    label: "Android apps",
    title: "Your repos' Android apps on this phone: install, update, build",
    icon: Boxes,
    open: (c) => { c.say.track("overlay:apps"); openApps({ kind: "all" }); },
    useCount: useNeedsYou,
    openCount: (c) => { c.say.track("overlay:apps"); openApps({ kind: "waiting" }); },
    // An update can wait for days: the ☰ line badge and the ☰ total say it, never a key beside the bell.
    headerKey: false,
  }],
  // Only on a repo that builds an app: one opens its page, several the list of them.
  repoActions: [{
    id: "apps", icon: Boxes, group: "work", // beside Build: that is what makes the app
    label: (r) => { const n = ofRepo(rowsNow(), r.repoName).length; return n ? (n === 1 ? "Android app" : "Android apps") : null; },
    title: () => "This repo's app on this phone: install, update, build",
    run: (r) => openApps({ kind: "repo", repo: r.repoName }),
  }],
  appsDoor: { open: (_c, cut) => openApps(cut), RunLine, DownloadsLine },
  hideWhen: () => isExtensionEnabled("android-apps") === false || !shellInstall.supported(),
  pushes: { changed: () => onChanged() },
  boot: () => {
    const offs = [startInstallLog(), startAppRuns()];
    return () => { for (const off of offs) off(); };
  },
};
