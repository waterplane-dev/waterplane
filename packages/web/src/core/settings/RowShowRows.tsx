/**
 * What a session shows on each of the start page's three views, and which simulators stand on two of them. The key
 * on the Sessions and on the Agents view opens Settings cut to that view's rows (`ROW_SETS`). All per device.
 */
import { Info, MonitorSmartphone } from "lucide-react";
import { SetMulti } from "../../SettingsKit.tsx";
import { tilePlugins, useAllPlugins } from "../../features/plugins";
import { HOME_PICKS, ROW_PICKS, ROW_PICK_LABEL, type RowPick } from "../../rowFacts.ts";
import { track } from "../../usage.ts";
import { setPref, usePref } from "../prefs.ts";

const options = (picks: readonly RowPick[]) => picks.map((f) => ({ value: f, label: ROW_PICK_LABEL[f] }));
const ABSENT = <><b>Idle for</b> is read off the conversation log the CLI writes, so it survives a desktop restart; a session that is working, has ended or has not logged a turn yet leaves it out. <b>How it was opened</b> is said only when it was not you tapping New session. <b>Context left</b> is what the CLI last printed.</>;

export function TabFactsRow() {
  return (
    <SetMulti
      id="tab-facts" label="on each session in Sessions" icon={Info}
      value={usePref("tabFacts")} options={options(ROW_PICKS)}
      onChange={(next) => { track("action:sessiontabs.facts"); setPref("tabFacts", next); }}
      note="Added to name, state and repo, also in the open-tabs list over any screen. Per device."
      more={<p>{ABSENT}</p>}
    />
  );
}

export function AgentFactsRow() {
  return (
    <SetMulti
      id="agent-facts" label="on each session in Agents" icon={Info}
      value={usePref("agentFacts")} options={options(ROW_PICKS)}
      onChange={(next) => { track("action:agents.facts"); setPref("agentFacts", next); }}
      note="Added to what each card there says. Its subagents and its question always show. Per device."
      more={<p>{ABSENT}</p>}
    />
  );
}

export function HomeFactsRow() {
  return (
    <SetMulti
      id="home-facts" label="on each session in Cockpit" icon={Info}
      value={usePref("homeFacts")} options={options(HOME_PICKS)}
      onChange={(next) => { track("action:launcher.facts"); setPref("homeFacts", next); }}
      note="Beside the model and the context left, which have their own place on the card. Per device."
      more={<p>{ABSENT}</p>}
    />
  );
}

/** Every running plugin with a picture tile; absent when this desktop has none. */
export function ViewTilesRow({ view }: { view: "sessions" | "agents" }) {
  const list = tilePlugins(useAllPlugins()), key = view === "agents" ? "agentTiles" : "tabTiles", on = usePref(key);
  if (list.length === 0) return null;
  const shared = {
    icon: MonitorSmartphone, value: on, options: list.map((p) => ({ value: p.manifest.id, label: p.tile?.title ?? p.manifest.name })),
    // A plugin that is not running now keeps its place for when it is.
    onChange: (next: string[]) => { track(`action:${view}.tiles`); setPref(key, [...next, ...on.filter((id) => !list.some((p) => p.manifest.id === id))]); },
    note: "Whatever the repo: a repo's own card has its own switch. Each can be folded to one line on the page. Per device.",
    more: <p>A folded one asks the desktop for nothing. The desktop keeps a history of past pictures only while the simulator is also on for a repo.</p>,
  };
  return view === "agents"
    ? <SetMulti id="agent-tiles" label="simulators in Agents" {...shared} />
    : <SetMulti id="tab-tiles" label="simulators in Sessions" {...shared} />;
}
