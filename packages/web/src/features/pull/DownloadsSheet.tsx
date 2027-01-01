/**
 * Downloads (`pull`) over `pull.ts`'s records: the wiring to the core and the feature's store, and
 * which of its two pages is showing. The second page is one Back step over the first.
 */
import { useEffect, useState } from "react";
import { useAppsDoor, useBackStep, useCore, useStore } from "../../sdk";
import { autoPull, pulls, setAutoPull } from "../../pull";
import { installStatus } from "../../nativeInstall";
import { NO_INSTALL, type InstallCaps } from "../../installPolicy";
import { isNativeShell } from "../../hostUrl";
import { track } from "../../usage";
import { cfgs, rulesFor, usePullRecords } from "./store";
import { putCfg } from "./actions";
import { byItselfWords, reposOn, ruleRepos, splitDownloads } from "./sectionsLogic";
import { MainPage } from "./MainPage";
import { ByItselfPage } from "./ByItselfPage";
import { PhoneSettings } from "./PhoneSettings";

export function DownloadsSheet() {
  const core = useCore();
  const door = useAppsDoor();
  const configs = useStore(cfgs);
  const records = usePullRecords();
  // The repo whose menu was tapped. Read at MOUNT only: the sheet is a fresh mount per open.
  const [forRepo] = useState(() => rulesFor.get() ?? undefined);
  const [page, setPage] = useState<"main" | "rules">(forRepo ? "rules" : "main");
  useBackStep(page === "rules", () => setPage("main"));
  const [auto, setAuto] = useState(autoPull());
  const online = core.conn.status === "open";
  const repos = ruleRepos(core.world.repos, forRepo);
  const dirs = repos.map((r) => r.worktreePath).join("\n");
  const load = (repoDir: string) => core.conn.liveAsk({ t: "pull.get", repoDir });
  // Both pages need every listed rule: the top row counts them, the second page draws them.
  // eslint-disable-next-line react-hooks/exhaustive-deps -- once per repo list and reconnect; `load` is not stable
  useEffect(() => { if (online && dirs) for (const d of dirs.split("\n")) load(d); }, [online, dirs, page]);

  // What this PHONE will allow, asked of the phone: the access is granted and taken back in its Settings.
  const [caps, setCaps] = useState<InstallCaps>(NO_INSTALL);
  useEffect(() => {
    let live = true;
    void installStatus().then((r) => { if (live) setCaps(r.caps); });
    return () => { live = false; };
  }, []);
  // Ask the folder what it actually holds, once: "saved to Downloads/…" is otherwise a memory.
  useEffect(() => { void pulls.verifyAllSaved(); }, []);

  const sections = splitDownloads(records, !!door?.DownloadsLine);
  const dismiss = (id: string) => core.conn.liveSend({ t: "pull.dismiss", id }, "dismissed");

  // The switch alone would let a running transfer finish, so those that came by themselves pause (R-downloads-015).
  const autoOff = () => {
    track("action:pull.auto.queue");
    const running = records.filter((r) => !r.local && r.state === "downloading");
    setAutoPull(false); setAuto(false);
    for (const r of running) pulls.pause(r.item.id);
    core.say.toast(`Nothing comes to ${isNativeShell() ? "this phone" : "this browser"} by itself now. "What comes by itself" turns it back on.`);
  };

  if (page === "rules") {
    return <ByItselfPage
      auto={auto} onAuto={(on) => { setAutoPull(on); setAuto(on); }}
      repos={repos} configs={configs} rulesFor={forRepo} online={online} onLoad={load}
      // Rules are small and idempotent, and a lost one is re-saved by the next tap: a live send.
      onSave={(repoDir, config) => {
        if (core.conn.liveSend({ t: "pull.save", repoDir, config }, "auto-download rule saved",
          "no connection — the rule lives on the desktop and was not saved")) putCfg(repoDir, config);
      }}
      onBack={() => setPage("main")}
    >
      <PhoneSettings caps={caps} finished={records.filter((r) => r.state === "done" && !r.evicted)} onShowFiles={() => setPage("main")} />
    </ByItselfPage>;
  }
  return <MainPage
    sections={sections}
    ctx={{
      repos: core.world.repos,
      caps,
      siblings: records.map((r) => ({ name: r.item.name, pkg: r.pkg, pkgVersion: r.pkgVersion, mtime: r.item.mtime })),
      onDismiss: dismiss,
      ...(auto ? { onAutoOff: autoOff } : {}),
    }}
    byItself={byItselfWords({ auto, hasApps: !!door?.DownloadsLine && [...configs.values()].some((c) => c.apps), on: reposOn(repos, configs) })}
    onByItself={() => setPage("rules")}
    AppsLine={door?.DownloadsLine}
    online={online}
    onDismissAll={(ids, done) => core.conn.liveSendAll(ids.map((id) => ({ t: "pull.dismiss" as const, id })), done,
      "no connection — the desktop's list would bring these back, so nothing was deleted")}
    onClose={() => core.nav.close("pull")}
  />;
}
