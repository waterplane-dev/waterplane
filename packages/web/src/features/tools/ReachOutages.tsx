/**
 * **When the phone could not reach this desktop** — the reach guard's outage
 * log, as rows on *This desktop* (R-connection-046). The guard runs on the
 * desktop without the daemon and writes one line per outage with its cause;
 * the host serves it (`GET /api/host/outages`), this draws it.
 *
 * Absent wholesale where there is no guard (Windows, Linux: `supported:
 * false`) and on a host too old to answer. A guard that never ran, or stopped
 * running, is SAID, never drawn as "no outages". Newest first, eight at a
 * time; the pager ends the list (the one control allowed after the rows).
 */
import { useState } from "react";
import { reachCauseWords, reachSpanWords } from "@waterplane/shared";
import { api } from "../../api";
import { Button } from "../../kit";
import { SetNote, SetWarn } from "../../SettingsKit";
import { useRemoteResource } from "../../useRemoteResource";
import { dur, hhmm } from "../../format";
import { outageWhen, readingsLine } from "./logic";

const PAGE = 8;
/** The guard runs every 30 s; a heartbeat older than this means launchd stopped running it. */
const BEAT_STALE_MS = 3 * 60_000;

const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function ReachOutages() {
  const res = useRemoteResource("reach:outages", (signal) => api.hostOutages(signal), { cache: { shape: 1 } });
  const [shown, setShown] = useState(PAGE);
  const d = res.data;
  if (!d || !d.supported) return null;
  const now = Date.now();
  const rows = d.outages.slice(0, shown);
  const more = d.outages.length - rows.length;
  return (
    <section className="set-group">
      <h3 className="set-title">When the phone could not reach it</h3>
      {res.state !== "fresh" ? null : d.beatAt === null ? (
        <SetNote as="p">The reach guard has not run here yet; Setup & health › Checks › This desktop installs it.</SetNote>
      ) : now - d.beatAt > BEAT_STALE_MS ? (
        <SetWarn>The reach guard last checked {dur(d.beatAt)} ago instead of every 30 s; Setup & health › Checks › This desktop reinstalls it.</SetWarn>
      ) : null}
      {d.ongoing && (
        <SetWarn>
          Out of reach since {hhmm(d.ongoing.start)}: {reachCauseWords(d.ongoing.cause)}.
          {d.ongoing.action ? ` ${sentence(d.ongoing.action)}.` : ""}
        </SetWarn>
      )}
      {d.beatAt !== null && d.outages.length === 0 && !d.ongoing && (
        <SetNote as="p">No outage logged since the guard started.</SetNote>
      )}
      {rows.length > 0 && (
        <div className="lrt-rows">
          {rows.map((o) => {
            const read = readingsLine(o.readings);
            return (
              <div className="lrt-row" key={o.id}>
                <span className="lrt-name">{outageWhen(o.start, o.end, now)}</span>
                <span className="lrt-size">{reachSpanWords(o.end - o.start)}</span>
                <span className="lrt-vram">
                  {sentence(reachCauseWords(o.cause))}.{o.note ? ` ${sentence(o.note)}.` : ""}{o.action ? ` ${sentence(o.action)}.` : ""}
                </span>
                {read && <span className="lrt-vram">{read}</span>}
              </div>
            );
          })}
        </div>
      )}
      {more > 0 && (
        <Button className="key" onClick={() => setShown((n) => n + PAGE)} title="Shows the next older outages from the guard's log.">
          show {Math.min(more, PAGE)} older
        </Button>
      )}
    </section>
  );
}
