/**
 * The start page's top line, the same on both views (R-tabs-027): the two views, then the week's usage, the bell and the
 * ☰, which stand still when the view changes. Cockpit has Settings before them. What follows is there only while it
 * applies, and takes a second line. Not on a wide window's Cockpit view, whose sidebar keeps a bar of its own.
 */
import type { ReactNode } from "react";
import { Settings } from "lucide-react";
import { CliHealthChip } from "../../features/cliHealth";
import { ElsewhereChip, HostSwitchKey } from "../../features/hosts";
import { useHostPush } from "../../features/hostTools";
import { BellButton } from "../../features/notifications";
import { Button } from "../../kit/Button";
import { NavMenu, NoApprovals, UsageKey } from "./LauncherHead";
import { LauncherItemKeys } from "./LauncherItems";
import type { LauncherProps } from "./types";
import type { LauncherModel } from "./useLauncherModel";

const ICON = 16;

type SetOverlay = LauncherProps["route"]["setOverlay"];

export function SettingsKey({ setOverlay }: { setOverlay: SetOverlay }) {
  const push = useHostPush();
  return (
    <Button className={push === "insecure" ? "danger" : ""} aria-label="settings"
      title="settings — notifications, launch defaults, plugins, tools" onClick={() => setOverlay("settings")}><Settings size={ICON} /></Button>
  );
}

export function StartTop({ p, m, tabs, sessionsUp, showList, children }: {
  p: LauncherProps; m: LauncherModel; tabs: ReactNode; sessionsUp: boolean; showList: () => void; children?: ReactNode;
}) {
  const { setOverlay } = p.route;
  return (
    <header className={`topbar launcher-top start-top${sessionsUp ? "" : " with-settings"}`}>
      {tabs}
      {!sessionsUp && <SettingsKey setOverlay={setOverlay} />}
      <UsageKey sessions={p.sessions} setOverlay={setOverlay} week />
      <BellButton size={ICON} />
      <NavMenu m={m} sessionsUp={sessionsUp} help showList={showList} setOverlay={setOverlay} refreshRepos={p.launchCore.refreshRepos} />
      {children}
      <NoApprovals mode={p.launch.permissionMode} setOverlay={setOverlay} />
      <CliHealthChip />
      <LauncherItemKeys size={ICON} />
      <ElsewhereChip />
      <HostSwitchKey />
    </header>
  );
}
