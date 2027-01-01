/** What is still on this phone, under the session or the work it goes to, in the order it goes out; above it, all of it at once. */
import { useCallback, useState } from "react";
import { ArrowUpDown, ListTodo, RotateCcw, SendHorizontal } from "lucide-react";
import { sessionName } from "@waterplane/shared";
import { Button } from "../../kit";
import { core, useBackStep } from "../../sdk";
import type { WaitingItem } from "../../waiting";
import { Card } from "./Cards";
import { OrderRows } from "./OrderRows";
import { againAll, intoBacklog, sendAll, sendInOrder } from "./unsentActions";
import { canMove, lanesOf } from "./orderLogic";
import { backloggable, triable } from "./logic";

/** `whole`: all that is not sent yet is on the page. The two keys above act on everything, so they stand only there. */
export function UnsentLanes({ items, shown, all, whole, online }: { items: readonly WaitingItem[]; shown: number; all: boolean; whole: boolean; online: boolean }) {
  const [ordering, setOrdering] = useState<string | null>(null);
  const stop = useCallback(() => setOrdering(null), []);
  const lanes = lanesOf(items, core().queue.entries);
  const open = lanes.find((l) => l.id === ordering && l.items.filter(canMove).length > 1)?.id ?? null;
  useBackStep(open !== null, stop);
  const failed = items.filter((it) => it.row?.state === "failed"), again = failed.filter(triable).length, waits = items.some(canMove);
  const inRepos = items.filter((it) => backloggable(it) && !!core().world.repoForCwd(it.repo ?? ""));
  let room = shown;
  return (
    <>
      {online && whole && (waits || again > 0 || inRepos.length > 1) && (
        <div className="wl-all">
          {waits && <Button onClick={sendAll}><SendHorizontal size={15} aria-hidden /> send all</Button>}
          {again > 0 && <Button onClick={againAll}><RotateCcw size={15} aria-hidden /> {again < failed.length ? `try ${again} again` : again > 1 ? "try all again" : "try it again"}</Button>}
          {inRepos.length > 1 && <Button onClick={() => intoBacklog(inRepos)}><ListTodo size={15} aria-hidden /> put {inRepos.length} in the backlog</Button>}
        </div>
      )}
      {lanes.map((l) => {
        const part = l.items.slice(0, Math.max(0, room)), movable = l.items.filter(canMove);
        room -= part.length;
        if (!part.length) return null;
        // Two sessions of one repo are told apart by their names; what opens one yet, or runs without one, has only its place.
        const s = core().world.sessions.find((x) => x.id === l.id), session = s && sessionName(s);
        const order = open === l.id, rest = order ? part.filter((it) => !canMove(it)) : part;
        return (
          <section key={l.id} className="wl-time">
            <div className="wl-time-head"><h3>{session || core().queue.laneLabel(l.entry)}</h3>
              {movable.length > 1 && <button className="wl-link" aria-pressed={order} onClick={() => setOrdering(order ? null : l.id)}>{order ? "done" : <><ArrowUpDown size={15} aria-hidden /> change the order</>}</button>}</div>
            {rest.length > 0 && <Card items={rest} all={all && !!session} />}
            {order && <OrderRows items={movable} onOrder={(keys) => sendInOrder(l.id, keys.map((k) => movable.find((it) => it.key === k)!))} />}
          </section>
        );
      })}
    </>
  );
}
