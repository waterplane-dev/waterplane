/** On "Starts by itself": how that works here, with its switches, and the door to the next seven days as a picture. */
import { useEffect, useState } from "react";
import { CalendarRange, ChevronDown, ChevronRight, ChevronUp, Download, Flame, ListOrdered, MessageCircleQuestion, Play, SlidersHorizontal } from "lucide-react";
import { autoSlotsBusy } from "@waterplane/shared";
import { autoPlaces, autoSlotSessions } from "../../autoSessions";
import { usePullRules } from "../../automationSlot";
import { useSent } from "../../kit";
import { core, useCore, useStore } from "../../sdk";
import { SetAction, SetSwitch } from "../../SettingsKit";
import { isSlotAskOff, onSlotAsk, setSlotAskOff } from "../../slotAskStore";
import { CantInline } from "../../Unavailable";
import { paceSetUp } from "../../waiting";
import { autoNow, repoNameOf } from "./data";
import { autoKey, switchAuto, switchOnePerRepo } from "./listActions";
import { Places } from "./More";
import { showWeek } from "./nav";
import { pace } from "./store";

const STATE = { on: "by themselves", off: "switched off", unknown: "not known yet" };

export function HowCard({ repo, online }: { repo: string | null; online: boolean }) {
  const [open, setOpen] = useState(false);
  useCore();
  const auto = autoNow();
  return (
    <div className="wl-card wl-how">
      <button className="wl-fold" aria-expanded={open} onClick={() => setOpen(!open)}>
        <SlidersHorizontal size={18} aria-hidden /><span>How they start</span>
        <span className="wl-go">{STATE[auto === null ? "unknown" : auto ? "on" : "off"]} {open ? <ChevronUp size={17} aria-hidden /> : <ChevronDown size={17} aria-hidden />}</span>
      </button>
      {open && <div className="wl-how-in"><How repo={repo} online={online} auto={auto} /></div>}
      <button className="wl-fold" onClick={showWeek}><CalendarRange size={18} aria-hidden /><span>The next 7 days as a picture</span>
        <span className="wl-go"><ChevronRight size={17} aria-hidden /></span></button>
    </div>
  );
}

function How({ repo, online, auto }: { repo: string | null; online: boolean; auto: boolean | null }) {
  const c = core(), rules = usePullRules(), week = useStore(pace);
  const onSent = useSent(autoKey(true)) !== null, offSent = useSent(autoKey(false)) !== null;
  const switching = (auto === false && onSent) || (auto === true && offSent);
  return (
    <>
      {online && auto !== null
        ? <SetSwitch label="Start by themselves" icon={Play} on={auto} state={switching ? "switching…" : undefined} onChange={() => switchAuto(!auto)}
            note="One after another in each repo, when it is free and the usage budget allows it. Off: items wait for your tap, and repeating prompts for a repo do not run. Repeating sweeps and builds go on." />
        : <CantInline>{auto === null ? "The desktop has not said yet whether items start by themselves." : `Starting by themselves is ${auto ? "on" : "switched off"}. It can only be changed with the desktop connected.`}</CantInline>}
      <SetSwitch label="Messages from this phone wait their turn" icon={ListOrdered} on={c.queue.serial.on} onChange={() => switchOnePerRepo(!c.queue.serial.on)}
        note="A new message waits while another session works in the same repo." />
      <AskAgain repo={repo} />
      <AtWork />
      {rules && <SetAction label="Downloads by themselves" icon={Download} opens onClick={() => (repo ? rules.open(repo) : c.nav.open("pull"))} />}
      {week?.available && !paceSetUp(week) && <SetAction label="Use up the week" icon={Flame} opens onClick={() => c.nav.open("weekburn")} note="Starts work by itself before the weekly usage would go unused." />}
    </>
  );
}

/** Only where "don't ask in this repo" was tapped: this is the one way back. */
function AskAgain({ repo }: { repo: string | null }) {
  const [, again] = useState(0);
  useEffect(() => onSlotAsk(() => again((n) => n + 1)), []);
  const off = core().world.repos.map((r) => r.worktreePath).filter((d) => (!repo || d === repo) && isSlotAskOff(d));
  return <>{off.map((d) => (
    <SetSwitch key={d} label={`Ask after a timed send in ${repoNameOf(d)}`} icon={MessageCircleQuestion} on={false} onChange={() => { core().say.track("action:waiting.askAgain"); setSlotAskOff(d, false); }}
      note="When others start at the same time, it asks whether to look at them together." />
  ))}</>;
}

/** The automatic sessions at work: as many as the number says, each with its close. */
function AtWork() {
  const facts = useStore(autoPlaces), sessions = useCore().world.sessions;
  if (!facts) return null;
  const busy = autoSlotSessions(facts, sessions).length;
  return (
    <div className="wl-atwork">
      <p>{busy} of {facts.max} automatic session{facts.max === 1 ? "" : "s"} at work{autoSlotsBusy(facts).length >= facts.max ? ". The next one starts when one of them is done." : ""}</p>
      {busy > 0 && <Places />}
    </div>
  );
}
