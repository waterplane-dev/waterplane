/**
 * "New workspace" — a folder for work that is not a code repo: questions, research, documents. Asks
 * only for a name and whether it keeps local history, in words (R-workspaces-001, -003). It is made
 * inside the code folder, so it is listed with the other places work happens, above the repos.
 */
import { useState } from "react";
import { FolderPlus, Loader2 } from "lucide-react";
import { api, isOffline } from "../../api";
import { Hint, Sheet, Unavailable } from "../../kit";
import { core } from "../../sdk";
import { showToast } from "../../toast";
import { newWorkspaceMissing, workspacePath, type GitChoice } from "./logic";

const ICON = 16;

export function NewWorkspaceSheet() {
  const c = core();
  const root = c.conn.info.root;
  const [name, setName] = useState("");
  const [git, setGit] = useState<GitChoice>("local");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const missing = newWorkspaceMissing(name, root);
  const close = () => c.nav.close("newworkspace");
  const go = async () => {
    setBusy(true); setMsg(null);
    try {
      const r = await api.addWorkspace(workspacePath(root, name), git, name.trim());
      if (r.error) { setMsg(r.error); return; }
      c.world.refreshRepos();
      showToast(`${name.trim()} is a workspace now — listed above your repos`);
      close();
    } catch (e) {
      setMsg(isOffline(e) ? "No connection — a workspace is made on the desktop, so this needs the link. Nothing was written." : `Error: ${String((e as Error)?.message || e)}`);
    } finally { setBusy(false); }
  };
  return (
    <Sheet title="New workspace" icon={<FolderPlus size={ICON} />} onClose={close}>
      <div className="sheet-scroll">
        <div className="form">
                    <input className="search" autoFocus autoCapitalize="sentences" spellCheck={false} placeholder="workspace name" aria-label="Workspace name"
            value={name} onChange={(e) => setName(e.target.value)} />
          <div className="segmented" role="group" aria-label="history">
            <button className={`seg ${git === "local" ? "on" : ""}`} aria-pressed={git === "local"} onClick={() => setGit("local")}>keep local history</button>
            <button className={`seg ${git === "none" ? "on" : ""}`} aria-pressed={git === "none"} onClick={() => setGit("none")}>no history</button>
          </div>
          <Hint>{git === "local"
            ? "History and undo on this desktop only: changes are saved after each session. Nothing is ever pushed anywhere."
            : "The folder is left without git: no history, no undo."}</Hint>
          {busy
            ? <Hint><Loader2 size={13} className="spin" style={{ verticalAlign: "-2px" }} /> Working…</Hint>
            : missing
              ? <Unavailable cants={[{ label: "Create workspace", reason: missing }]} />
              : <button className="send" onClick={go}>Create workspace</button>}
          {msg && <Hint tone="warn">{msg}</Hint>}
        </div>
      </div>
    </Sheet>
  );
}
