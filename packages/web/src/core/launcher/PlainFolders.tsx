/**
 * Folders under the desktop's root that the repo scan skipped because they hold
 * no `.git` — said after a rescan, with `git init` one tap away.
 *
 * Discovery lists only git checkouts (`host/repos.ts`), so a folder dragged in
 * with the Finder used to be silently missing however often rescan was pressed.
 * The rescan button now asks `GET /api/plainfolders` and this note names what it
 * skipped. It sits ABOVE the repo list (`ux` §5) and goes when dismissed or when
 * the next rescan finds nothing. Module state, because the launcher unmounts
 * under every sheet.
 */
import { useEffect, useState } from "react";
import { FolderGit2, FolderPlus, X } from "lucide-react";
import { api } from "../../api";
import { showToast } from "../../toast";
import { Row, RowSub, RowTitle } from "../../kit/Row";
import { Button } from "../../kit/Button";

type Folder = { name: string; path: string };

let folders: Folder[] = [];
const subs = new Set<(f: Folder[]) => void>();
function setFolders(f: Folder[]) { folders = f; for (const s of subs) s(f); }

/** Called by the rescan button. Resolves to how many folders were skipped (null: the read failed). */
export function scanPlainFolders(): Promise<number | null> {
  return api.plainFolders()
    .then((r) => { setFolders(r.folders ?? []); return folders.length; })
    .catch(() => null);
}

export function PlainFolders({ refreshRepos }: { refreshRepos: () => void }) {
  const [list, setList] = useState(folders);
  const [busy, setBusy] = useState<string | null>(null);
  /** The folder whose "Use as workspace" is asking git or no git — in words, before anything is written. */
  const [asking, setAsking] = useState<string | null>(null);
  useEffect(() => { subs.add(setList); return () => { subs.delete(setList); }; }, []);
  if (!list.length) return null;

  // One folder at a time: a tap while another is being written SAYS so (never a silent no-op).
  const whenIdle = (go: () => void) => {
    if (busy) { showToast(`still working on ${folders.find((x) => x.path === busy)?.name ?? "a folder"} — one at a time`); return; }
    go();
  };

  const init = (f: Folder) => {
    setBusy(f.path);
    api.initPlainFolder(f.path)
      .then((r) => {
        if (r.error) { showToast(`${f.name}: ${r.error}`); return; }
        setFolders(folders.filter((x) => x.path !== f.path));
        refreshRepos();
        showToast(`${f.name} is a git repo now — listed below`);
      })
      .catch(() => showToast(`${f.name}: the desktop did not answer — nothing changed`))
      .finally(() => setBusy(null));
  };

  const asWorkspace = (f: Folder, git: "local" | "none") => {
    setBusy(f.path);
    api.addWorkspace(f.path, git, f.name)
      .then((r) => {
        if (r.error) { showToast(`${f.name}: ${r.error}`); return; }
        setFolders(folders.filter((x) => x.path !== f.path));
        setAsking(null);
        refreshRepos();
        showToast(`${f.name} is a workspace now — listed under Workspaces`);
      })
      .catch(() => showToast(`${f.name}: the desktop did not answer — nothing changed`))
      .finally(() => setBusy(null));
  };

  return (
    <div className="list">
      <div className="section section-head">
        <span>{list.length === 1 ? "1 folder is" : `${list.length} folders are`} not listed: no git in {list.length === 1 ? "it" : "them"}</span>
        <button className="head-act" aria-label="dismiss" title="dismiss — the next rescan says it again"
          onClick={() => setFolders([])}><X size={13} /></button>
      </div>
      {list.map((f) => (
        <Row key={f.path} kind="wrap" data-slot="plain-folder">
          <Row kind="grow">
            <RowTitle className="mono">{f.name}</RowTitle>
            <RowSub>only folders with git are repos here</RowSub>
          </Row>
          <Button title={`run git init in ${f.name} — adds a .git folder, no commit, your files stay as they are`}
            onClick={() => whenIdle(() => init(f))}>
            <FolderGit2 size={14} /> {busy === f.path ? "running…" : "git init"}
          </Button>
          <Button title={`use ${f.name} as a workspace for questions, research and documents — not a code repo`}
            className={asking === f.path ? "active" : ""} onClick={() => whenIdle(() => setAsking(asking === f.path ? null : f.path))}>
            <FolderPlus size={14} /> Use as workspace
          </Button>
          {asking === f.path && (
            <Row kind="grow" data-slot="plain-ask">
              <RowSub>Keep a local history of changes (git on this desktop, never pushed anywhere), or leave the folder without git?</RowSub>
              <Button onClick={() => whenIdle(() => asWorkspace(f, "local"))}>{busy === f.path ? "running…" : "keep local history"}</Button>
              <Button onClick={() => whenIdle(() => asWorkspace(f, "none"))}>{busy === f.path ? "running…" : "no history"}</Button>
            </Row>
          )}
        </Row>
      ))}
    </div>
  );
}
