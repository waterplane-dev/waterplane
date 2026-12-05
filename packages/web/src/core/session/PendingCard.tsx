import type { ReactNode } from "react";
import { AlertTriangle, CloudOff, Hourglass, Loader2, Play, RotateCw } from "lucide-react";
import { blockedReasonText } from "@waterplane/shared";
import { startableInstead } from "../../backendCaps";
import { StowCorner } from "../../Stowable";
import { pendingCardHintParts, pendingCardLine, pendingLead, pendingOpenState, pendingSpins } from "./pendingWords.ts";
import { Button } from "../../kit/Button";
import { SHEET } from "../../sheetNames";
import type { BackendInfo } from "@waterplane/shared";
import type { Connection } from "../conn/useConnection";
import type { QueueApi } from "../queue/useQueue";

const ICON = 16;

export function PendingCard({ pendingEntry, entries, blocked, status, backends, repoName, title, retryPendingCreate }: {
  pendingEntry: QueueApi["pendingEntry"];
  entries: QueueApi["entries"];
  blocked: QueueApi["blocked"];
  status: Connection["status"];
  backends: BackendInfo[] | null;
  repoName?: string;
  title: string;
  retryPendingCreate: QueueApi["retryPendingCreate"];
}): ReactNode {

    const failed = pendingEntry?.status === "failed";
    const onWire = pendingEntry?.status === "pending";
    // Online but not going out: say what holds it (the budget, auto-send off, …).
    const held = !onWire && status === "open" && pendingEntry ? blocked.get(pendingEntry.ackId) : undefined;
    const st = pendingOpenState({ entry: pendingEntry, linkOpen: status === "open", held: !!held, now: Date.now() });
    const repo = repoName || title;
    // A first prompt already rides inside the create (or is chained behind it): "write it now" would be stale.
    const ack = pendingEntry?.ackId;
    const hasPrompt = !!(pendingEntry?.op?.t === "session.create" && pendingEntry.op.prompt)
      || (!!ack && entries.some((e) => e.createAck === ack));
    // Refused because its program cannot start here (not installed): name the agents
    // that can, one tap each. A NEW session only — a resume belongs to its own program.
    const failedOp = failed && pendingEntry?.op?.t === "session.create" ? pendingEntry.op : null;
    const instead = failedOp && !failedOp.resume ? startableInstead(backends, failedOp.launch?.backend) : [];
    return (
      <div className={`term-pending${failed ? " failed" : ""}`} role="status" data-state={failed ? "failed" : st}>
        <span className="term-pending-icon">
          {failed ? <AlertTriangle size={16} /> : pendingSpins(st) ? <Loader2 size={16} className="spin" />
            : st === "silent" || st === "nolink" ? <CloudOff size={16} /> : <Hourglass size={16} />}
        </span>
        <div className="term-pending-body">
          <div className="term-pending-line">
            {failed
              ? <>{pendingLead(repo)} was not started — {pendingEntry?.reason || "the desktop refused it"}</>
              : held
                ? <>{pendingLead(repo)} — not opened yet: {blockedReasonText(held)}</>
                : pendingCardLine(st, repo)}
          </div>
          <div className="term-pending-hint">
            {failed && instead.length > 0
              ? "Start it with another program this desktop has instead? Anything typed here goes with it."
              : failed
              ? `Anything typed here is still in the queue and can be re-aimed from ${SHEET.activity}.`
              : (() => { const [m, more] = pendingCardHintParts(st, hasPrompt); return <>{m}{more ? <span className="term-pending-more"> {more}</span> : null}</>; })()}
          </div>
          {failed && (
            <div className="term-overlay-acts">
              {instead.map((b) => (
                <Button key={b.id} title={`open this session with ${b.label} instead`} onClick={() => retryPendingCreate(b.id)}>
                  <Play size={14} /> use {b.label}
                </Button>
              ))}
              <Button title="try this open again" onClick={() => retryPendingCreate()}>
                <RotateCw size={14} /> try again
              </Button>
            </div>
          )}
        </div>
        {/* A strip folded on this screen comes back from here, not from a corner group drawn over
            the line (`Stowable.tsx`); absent while nothing is folded. */}
        <StowCorner iconSize={ICON} />
      </div>
    );
  }
