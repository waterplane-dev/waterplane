/**
 * The `CoreApi` of a page that shows ONE extension and nothing of the app round it (`mountAlone.tsx`).
 *
 * Real here: the connection's status, the plugin calls on it, the lists the desktop sends (sessions, repos), the toast and the
 * confirm. **Everything else belongs to the main app**: it says so in one sentence and does nothing, so a tap is never silent
 * and never half done. `takes` is where an extension puts its own way out for one of those (share instead of send, say).
 *
 * The page writes `plugin.*` frames, and one line into a terminal that waits for a password (`typeOnce.ts`, which this core does not
 * offer to the extension). No prompt, no other key, nothing of the send queue's.
 */
import type { ClientMessage, HostMessage, RepoTarget, SessionInfo } from "@waterplane/shared";
import type { CoreApi } from "../sdk/types.ts";
import type { HostConnection } from "../ws.ts";
import { repoOfCwd, sessionRowTitleIn } from "../core/launcher/model.ts";

export const ELSEWHERE = "That is in the main app, not in this one.";
export const NO_LINK = "No connection to the desktop. Try again when it is back.";

/** The lists as the desktop last sent them; `reposAt` 0 = not read yet. */
export interface AloneWorld { sessions: SessionInfo[]; repos: RepoTarget[]; reposAt: number }

/** The sessions after a frame: the whole list comes at the connection only, one that opens, changes or ends comes alone. Null: the frame says nothing of them. */
export function sessionsAfter(list: SessionInfo[], m: HostMessage): SessionInfo[] | null {
  switch (m.t) {
    case "session.list": return m.sessions;
    case "session.created": case "session.updated": return list.some((s) => s.id === m.session.id) ? list.map((s) => (s.id === m.session.id ? m.session : s)) : [...list, m.session];
    case "session.closed": return list.filter((s) => s.id !== m.id);
    default: return null;
  }
}

/** Members the page's extension answers itself, in place of `ELSEWHERE`. */
export type AloneTakes = { [K in "nav" | "launch" | "files" | "compose"]?: Partial<CoreApi[K]> };

export interface AloneDeps {
  conn: Pick<HostConnection, "status" | "send" | "trySend">;
  /** The one sheet this page is. */
  sheet: string;
  world: () => AloneWorld;
  refreshRepos: () => void;
  toast: CoreApi["say"]["toast"];
  confirm: CoreApi["say"]["confirm"];
  takes?: AloneTakes;
}

/** May this page write the frame? A plugin's own calls and streams; and the very frame that `once` holds, which is taken out of it here. */
export const mayWrite = (f: ClientMessage, once?: WeakSet<ClientMessage>): boolean => f.t.startsWith("plugin.") || once?.delete(f) === true;

export function coreAlone({ conn, sheet, world, refreshRepos, toast, confirm, takes = {} }: AloneDeps): CoreApi {
  const elsewhere = (): null => { toast(ELSEWHERE); return null; };
  /** `have`, and `ELSEWHERE` for every other member of that part: called, it says so and answers null. */
  const part = <T extends object>(have: Partial<T>): T => new Proxy(have, {
    get: (t, k) => (k in t ? Reflect.get(t, k) as unknown : typeof k === "string" ? elsewhere : undefined),
  }) as T;
  const live = (f: ClientMessage, blocked?: string): boolean => {
    if (!mayWrite(f)) { toast(ELSEWHERE); return false; }
    if (conn.status !== "open") { toast(blocked ?? NO_LINK); return false; }
    return conn.trySend(f);
  };
  const said = (ok: boolean, done: string): boolean => { if (ok) toast(done); return ok; };

  return {
    conn: {
      get status() { return conn.status; },
      info: { tailscaleIp: null, tailscaleBin: null, httpsUrl: null, lanIps: [], hostPort: 0, root: "", auth: { enabled: false, gateTailscale: false, canManage: false } },
      send: (f) => { if (mayWrite(f)) conn.send(f); else toast(ELSEWHERE); },
      trySend: (f) => mayWrite(f) && conn.trySend(f),
      liveSend: (f, done, blocked) => said(live(f, blocked), done),
      // All or none, as far as this end can know: one frame this page may not write stops the lot.
      liveSendAll: (fs, done, blocked) => said(fs.length > 0 && (fs.every((f) => mayWrite(f)) ? fs.every((f) => live(f, blocked)) : live(fs.find((f) => !mayWrite(f))!)), done),
      liveAsk: live,
    },
    // The one sheet is the page: it is always up, so opening it changes nothing here (it chose its screen before it asked)
    // and closing it leaves it (it went to its first screen before it asked).
    nav: part<CoreApi["nav"]>({
      overlay: sheet as CoreApi["nav"]["overlay"],
      open: (o) => { if (o !== sheet) elsewhere(); },
      close: () => {},
      ...takes.nav,
    }),
    launch: part<CoreApi["launch"]>({ shellCant: () => ELSEWHERE, wire: (o) => o, ...takes.launch }),
    world: {
      get sessions() { return world().sessions; },
      get repos() { return world().repos; },
      get reposAt() { return world().reposAt; },
      get visibleRepos() { return world().repos; },
      repoForCwd: (cwd) => repoOfCwd(world().repos, cwd),
      refreshRepos,
      sessionRepo: (s) => repoOfCwd(world().repos, s.cwd),
      sessionRowTitle: (s) => sessionRowTitleIn(world().repos, s),
      sessionCan: () => false, sessionCant: () => ELSEWHERE, cwdVisible: () => true,
      active: null, activeRepo: null, pending: false, backends: null, recent: [], closed: [], intents: [], launches: [],
      budget: null, billing: null, meter: null, usage: null, usageReadings: [], tokensOpenOn: null, clearTokensOn: () => {}, weekUsdPerPct: null,
      launch: {}, update: null, schedules: [], backlog: [], backlogAuto: false,
    },
    queue: part<CoreApi["queue"]>({ entries: [], blocked: new Map(), goneLanes: () => [] }),
    files: part<CoreApi["files"]>({ ...takes.files }),
    compose: part<CoreApi["compose"]>({ draft: "", gridText: () => "", ...takes.compose }),
    term: { snapshot: () => [], geom: () => ({ cols: 80, rows: 24 }) },
    send: part<CoreApi["send"]>({}),
    say: { toast, track: () => {}, confirm },
  };
}
