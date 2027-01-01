/** What `<StartBox deps>` takes from App: objects App already holds, nothing made for it. */
import type { BackendInfo, Intent, LaunchOpts, RecentSession, RepoTarget, SessionInfo } from "@waterplane/shared";
import type { ListRead } from "../../listRead";
import type { Overlay } from "../../routing";
import type { Connection } from "../conn/useConnection";
import type { QueueApi } from "../queue/useQueue";
import type { SendApi } from "../send/useSend";

export interface StartDeps {
  sessions: SessionInfo[];
  recent: RecentSession[];
  /** The repos this phone shows (`view.visibleRepos`), workspaces included. */
  repos: RepoTarget[];
  /** Whether this desktop's repo list was ever read: only then is an empty one a fact. */
  reposRead: ListRead;
  backends: BackendInfo[] | null;
  intents: Intent[];
  /** The new-session defaults. */
  launch: LaunchOpts;
  /** The socket is open. */
  online: boolean;
  liveSendAll: Connection["liveSendAll"];
  send: Connection["send"];
  setOverlay(o: Overlay): void;
  attach(s: SessionInfo): void;
  /** `useQueue`'s return. */
  queue: Pick<QueueApi, "outboxRef" | "entries" | "queueImageUpload" | "removeQueued" | "queueBacklog" | "enterPending">;
  /** `useSend`'s return: App's `sendCore`. */
  sender: Pick<SendApi, "dispatchIntent" | "openSend" | "buildNames">;
}
