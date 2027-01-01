/** What the ticked items can be told at once: the sentences, then one key per verb with the number it acts on (`pickLogic.ts`). */
import { useState } from "react";
import { Archive, ArchiveRestore, CalendarClock, CalendarX2, Play, RotateCcw, Trash2, type LucideIcon } from "lucide-react";
import { Button, ConfirmButton, askConfirm } from "../../kit";
import { RetimeLayer } from "../../RetimeBar";
import { core } from "../../sdk";
import type { WaitingItem, WaitingPlace } from "../../waiting";
import { bringBackMany, doVerb, dropTimeMany, putAwayMany, removeMany, startInTurnMany } from "./actions";
import { autoNow, findItem } from "./data";
import { pickFoot, type PickAct, type PickVerb } from "./pickLogic";

const ICON: Record<PickVerb, LucideIcon> = { remove: Trash2, putAway: Archive, bringBack: ArchiveRestore, time: CalendarClock, dropTime: CalendarX2, line: Play, one: Play };

/** `done`: something was sent, so nothing is ticked any more. */
export function PickFoot({ at, items, online, done }: { at: WaitingPlace; items: readonly WaitingItem[]; online: boolean; done: () => void }) {
  const [timing, setTiming] = useState<string[] | null>(null);
  const { says, acts } = pickFoot(at, items, { online, auto: autoNow() });
  const run = async (a: PickAct): Promise<void> => {
    if (a.ask && !await askConfirm({ title: a.ask, confirmLabel: a.label })) return;
    core().say.track(`action:waiting.pick.${a.id}`);
    const on = a.items;
    if (a.id === "time") { setTiming(on.map((it) => it.id)); return; }
    const sent = a.id === "remove" ? removeMany(on) : a.id === "putAway" ? putAwayMany(on) : a.id === "bringBack" ? bringBackMany(on)
      : a.id === "one" ? doVerb(findItem(on[0]!.key) ?? on[0]!, { id: a.verb! }) : a.id === "dropTime" || at === "self" ? dropTimeMany(on) : startInTurnMany(on);
    if (sent) done();
  };
  return (
    <>
      {says.length > 0 && <p className="wl-foot-says" role="status">{says.join(" ")}</p>}
      {acts.map((a) => {
        const Icon = at === "notrun" && a.main ? RotateCcw : ICON[a.id];
        const face = <><Icon size={16} aria-hidden /> {a.label}</>;
        return a.confirm ? <ConfirmButton key={a.id} className="key danger" confirm={a.confirm} onConfirm={() => void run(a)}>{face}</ConfirmButton>
          : a.main ? <button key={a.id} className="send" onClick={() => void run(a)}>{face}</button>
            : <Button key={a.id} onClick={() => void run(a)}>{face}</Button>;
      })}
      {timing && (
        <RetimeLayer onCancel={() => setTiming(null)}>
          {core().send.renderRetime(timing, { onSent: () => { setTiming(null); done(); }, onCancel: () => setTiming(null) })}
        </RetimeLayer>
      )}
    </>
  );
}
