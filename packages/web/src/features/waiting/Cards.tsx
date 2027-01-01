/** The rows of a page on their cards: plain, or for what starts by itself under what starts it. */
import { useCallback, useState } from "react";
import { ArrowUpDown, Layers } from "lucide-react";
import { core, useBackStep } from "../../sdk";
import { slotChecks, type SlotCheck } from "../../slotCheck";
import { openSlotCheck } from "../../slotAskStore";
import type { WaitingItem } from "../../waiting";
import { ItemRow } from "./ItemRow";
import { OrderRows } from "./OrderRows";
import { OFFLINE, runInOrder } from "./actions";
import { repoNameOf } from "./data";
import { sectionsOf, togetherIn, untimedWork } from "./logic";

/** `picked`: several are being picked, so a tap on a row ticks it. */
interface RowsProps { all: boolean; picked?: ReadonlySet<string> | null; onPick?: (key: string) => void }

export const Card = ({ items, all, said, picked, onPick }: RowsProps & { items: readonly WaitingItem[]; said?: boolean }) =>
  <div className="wl-card">{items.map((it) => <ItemRow key={it.key} it={it} all={all} said={said} tick={picked ? picked.has(it.key) : undefined} onPick={onPick} />)}</div>;

/** What starts by itself, under what starts it. */
export function Timed({ items, shown, repo, online, ...rows }: RowsProps & { items: readonly WaitingItem[]; shown: number; repo: string | null; online: boolean }) {
  const [ordering, setOrdering] = useState(false);
  const stop = useCallback(() => setOrdering(false), []);
  const sections = sectionsOf(items, Date.now(), repoNameOf);
  // Work of one repo trades places on the desktop; anything else has a place of its own.
  const inLine = repo ? untimedWork(items) : [];
  const order = ordering && online && !rows.picked && inLine.length > 1;
  useBackStep(order, stop);
  const repos = [...new Set(items.map((it) => it.repo ?? ""))].filter(Boolean);
  const together = rows.picked ? new Map<string, SlotCheck[]>() : togetherIn(sections, repos.flatMap((r) => slotChecks(core().world.backlog, r)));
  let room = shown;
  return <>{sections.map((s) => {
    const part = s.items.slice(0, Math.max(0, room));
    room -= part.length;
    if (!part.length) return null;
    // The sections without a time come first; the button stands on the first of them.
    const mine = s === sections[0] && !rows.picked && inLine.length > 1;
    const sets = together.get(s.key) ?? [];
    const rest = order ? part.filter((it) => !inLine.includes(it)) : part;
    if (!rest.length && !mine) return null;
    return (
      <section key={s.key} className="wl-time">
        <div className="wl-time-head"><h3>{s.head}</h3>
          {mine && online && <button className="wl-link" aria-pressed={order} onClick={() => setOrdering(!order)}>{order ? "done" : <><ArrowUpDown size={15} aria-hidden /> change the order</>}</button>}
          {sets.map((c) => <button key={c.repoDir + c.scope.key} className="wl-link" onClick={() => openTogether(c)}><Layers size={15} aria-hidden /> {c.ids.length} start together{sets.length > 1 || (rows.all && repos.length > 1) ? ` in ${repoNameOf(c.repoDir)}` : ""}</button>)}
        </div>
        {order && mine && <OrderRows items={inLine} onOrder={(keys) => runInOrder(keys.map((k) => inLine.find((it) => it.key === k)!.id))} />}
        {rest.length > 0 && <Card items={rest} {...rows} said={s.said} />}
      </section>
    );
  })}</>;
}

function openTogether(c: SlotCheck): void {
  core().say.track("action:waiting.together");
  if (!openSlotCheck(c, null)) core().say.toast(OFFLINE);
}
