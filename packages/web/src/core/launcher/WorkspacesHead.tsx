/**
 * The heads that keep workspaces apart from repos on Home (R-workspaces-002): "Workspaces" above the
 * workspace rows, with "New workspace" in it — above the list, never after its last row — and
 * "Repos" where the code repos begin, drawn only when a workspace is listed above them.
 */
import { FolderPlus } from "lucide-react";
import { track } from "../../usage";
import { openNewWorkspace } from "../../features/workspaces";

export function WorkspacesHead() {
  return (
    <div className="section section-head">
      <span>Workspaces</span>
      <button className="head-act head-act-wide" aria-label="New workspace" title="new workspace — a folder for questions, research and documents; no code project needed"
        onClick={() => { track("action:workspace.new"); openNewWorkspace(); }}><FolderPlus size={15} /><span className="head-act-n">New workspace</span></button>
    </div>
  );
}

export function ReposHead() {
  return <div className="section section-head"><span>Repos</span></div>;
}
