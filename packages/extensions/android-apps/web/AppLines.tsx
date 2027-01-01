/**
 * The two places outside this screen where an app shows, both drawn by core through the door
 * (`sdk/appsDoor.ts`) and both leading to the same page: the end of a build, and the top of Downloads.
 */
import { ChevronRight } from "lucide-react";
import { shellInstall, useStore } from "@waterplane/sdk";
import { Button } from "@waterplane/kit";
import { familyKey, type BuildRun, type RepoTarget } from "@waterplane/shared";
import { putOn, wants } from "./appRun.ts";
import { buildName, pageHead } from "./appWords.ts";
import { Bar } from "./AppParts.tsx";
import { needsYou, ofRow, type AppRow } from "./appList.ts";
import { useApps, type Apps } from "./useApps.ts";
import { openApps } from "./view.ts";
import "./apps.css";

/** On a finished run that made an app: the way of that build onto this phone, one line per app. */
export function RunLine({ repo, run }: { repo: RepoTarget; run: BuildRun }) {
  const apps = useApps();
  if (!shellInstall.supported() || run.status !== "done") return null;
  const made = (run.artifacts ?? []).filter((a) => /\.apk$/i.test(a.name));
  const rows = apps.rows.filter((r) => made.some((a) => (r.next && r.next.relPath === a.relPath && r.next.repoId === a.repoId)
    || (!!r.pkg && apps.fams.get(`${repo.repoName}\n${familyKey(a.name)}`) === r.pkg)));
  return <>{rows.map((r) => <OneRun key={r.key} apps={apps} row={r} repo={repo} />)}</>;
}

function OneRun({ apps, row, repo }: { apps: Apps; row: AppRow; repo: RepoTarget }) {
  const busy = apps.busy(row);
  const error = ofRow(useStore(wants), row)?.error;
  const open = () => openApps({ kind: "repo", repo: repo.repoName }, row);
  const verb = apps.stop === "access" || apps.stop === "route" ? null : pageHead(row).verb;
  return (
    <div className="aa-run">
      {busy ? (
        <button className="aa-row aa-link" onClick={open}>
          <span className="aa-go">{row.label}<span className="aa-sub">{busy.title}</span><Bar pct={busy.pct} still={!!busy.stuck} /></span>
          <span className="aa-val"><ChevronRight size={16} /></span>
        </button>
      ) : verb && row.next && row.state !== "unsure" ? (
          <Button className="aa-big" variant="primary" onClick={() => row.next && putOn(row.key, row.next)}>
            {row.installed ? "Update" : "Install"} {row.label}{row.next.version ? ` to ${buildName(row.next, row)}` : ""}
          </Button>
        ) : (
          <button className="aa-row aa-link" onClick={open}>
            <span className="aa-go">{row.label} {row.version ?? ""} {row.state === "ok" ? "is on this phone" : row.installed ? "" : "is not on this phone yet"}</span>
            <span className="aa-val"><ChevronRight size={16} /></span>
          </button>
        )}
      {error && !busy && <p className="aa-bad">{error}</p>}
    </div>
  );
}

/** The one row about apps in Downloads. Its number is the "Needs you" group, and the tap opens exactly those. */
export function DownloadsLine() {
  const apps = useApps();
  if (!shellInstall.supported() || !apps.rows.length) return null;
  const n = needsYou(apps.rows).length;
  return (
    <button className="aa-row aa-link" onClick={() => openApps(n ? { kind: "waiting" } : { kind: "all" })}>
      <span className="aa-go"><span className="aa-name">Android apps</span></span>
      <span className="aa-val">{n ? `${n} need${n === 1 ? "s" : ""} you` : ""}<ChevronRight size={16} /></span>
    </button>
  );
}
