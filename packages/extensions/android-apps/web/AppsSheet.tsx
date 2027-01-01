import { useEffect } from "react";
import { Boxes } from "lucide-react";
import { useConnStatus, useStore } from "@waterplane/sdk";
import { SheetHead, useRemoteResource } from "@waterplane/kit";
import { AppsList } from "./AppsList.tsx";
import { AppPage } from "./AppPage.tsx";
import { ofRepo, rowAt } from "./appList.ts";
import { readFacts } from "./facts.ts";
import { readInstallLog } from "./installLog.ts";
import { useApps } from "./useApps.ts";
import { stepBack, view } from "./view.ts";
import "./apps.css";

/**
 * **Your repos' apps on this phone.** An app is installed once; from then on it updates itself, and this screen
 * shows only what needs the person. Two levels: the list, and one page per app that every door leads to (a build,
 * a repo, the launcher). `appList.ts` decides what an app's state is, `appWords.ts` words it, `appRun.ts` does it.
 */
export function AppsSheet() {
  const apps = useApps();
  const v = useStore(view);
  const status = useConnStatus();
  // The same store the launcher's count reads; this is only the read's own state (reading, offline, how old).
  const res = useRemoteResource("apps:readiness", readFacts, { cache: { shape: 2 } });
  useEffect(() => { if (status === "open") void readInstallLog(); }, [status]);

  const cut = v.cut.kind === "repo" ? ofRepo(apps.rows, v.cut.repo) : null;
  // A repo's door leads to its app; only a repo with several asks which one.
  const only = !v.page && cut?.length === 1 ? cut[0] : undefined;
  const row = v.page ? rowAt(apps.rows, v.page) : only;
  // The page's app got a new name nobody can match (a repo with several new apps): its repo's apps, never a dead end.
  const instead = v.page && !row && v.repo ? ofRepo(apps.rows, v.repo) : [];

  if (row || (v.page && !instead.length)) {
    return (
      <div className="sheet">
        <SheetHead title={<span className="aa-title">{row?.label ?? "This app"}</span>} onClose={stepBack} />
        <div className="sheet-scroll aa">
          {row ? <AppPage key={row.key} apps={apps} row={row} /> : <p className="aa-text">This app is no longer known here: no repo builds it and it is not on this phone.</p>}
        </div>
      </div>
    );
  }
  return (
    <div className="sheet">
      <SheetHead title={<><Boxes size={16} /> Android apps</>} onClose={stepBack} />
      <div className="sheet-scroll aa"><AppsList apps={apps} res={res} cut={instead.length && v.repo ? { kind: "repo", repo: v.repo } : v.cut} held={v.held} /></div>
    </div>
  );
}
