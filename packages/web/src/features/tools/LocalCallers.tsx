/**
 * **Who used the local models**, on *This desktop* (R-local-models-007): the sessions, each a door
 * into it, and the programs that belong to no session, named so that "no session" is never a riddle.
 * The host records them (`host/localcallers.ts`, `GET /api/localusage/callers`).
 */
import { useState } from "react";
import { Bot, ChevronRight, Cpu } from "lucide-react";
import type { LocalCaller } from "@waterplane/shared";
import { Button } from "../../kit";
import { SetNote } from "../../SettingsKit";
import { callerName, callerWhen, callerWhere, placeOf } from "./logic";

const PAGE = 6;

/** What a tap on a session does, or why there is nothing to open. */
export type CallerDoor = { open: () => void; title: string } | { cant: string };
export interface CallerWorld {
  repos: Parameters<typeof placeOf>[1];
  door: (c: LocalCaller) => CallerDoor;
}

export function LocalCallerRows({ rows, model, world }: { rows: readonly LocalCaller[]; model?: string; world: CallerWorld }) {
  const [shown, setShown] = useState(PAGE);
  const now = Date.now();
  const more = rows.length - shown;
  return (
    <div className={`lrt-rows${model === undefined ? "" : " lrt-callers"}`}>
      {rows.slice(0, shown).map((c) => {
        const door = c.kind === "session" ? world.door(c) : null;
        const where = [callerWhere(c, placeOf(c.cwd, world.repos)), ...(door && "cant" in door ? [door.cant] : [])].join(" · ");
        const words = (
          <>
            <span className="lrt-name">{c.kind === "session" ? <Bot size={12} aria-hidden="true" /> : <Cpu size={12} aria-hidden="true" />} {callerName(c)}</span>
            {door && "open" in door && <ChevronRight size={14} aria-hidden="true" className="lrt-agent-go" />}
            <span className="lrt-vram">{callerWhen(c, model, now)}</span>
            <span className="lrt-vram">{where}</span>
          </>
        );
        return door && "open" in door
          ? <button key={c.key} className="lrt-row lrt-agent-row" onClick={door.open} title={door.title}>{words}</button>
          : <div key={c.key} className="lrt-row">{words}</div>;
      })}
      {more > 0 && <Button onClick={() => setShown((s) => s + PAGE * 2)}>show {Math.min(more, PAGE * 2)} more of {rows.length}</Button>}
    </div>
  );
}

/** What the list cannot know, said once. */
export function LocalCallersNote({ since, why }: { since: number; why?: string }) {
  return (
    <SetNote more="The desktop looks every 3 seconds at which programs are connected to the runner, and counts one only when the runner's own log shows a request running at that moment. Where two could have asked and only one did, neither is listed. A session's program keeps counting for it after it was sent to the background.">
      {why ?? `Recorded since ${new Date(since).toLocaleDateString([], { day: "numeric", month: "short" }).replace(/\.$/, "")}. A single request of a few seconds can be missed.`}
    </SetNote>
  );
}
