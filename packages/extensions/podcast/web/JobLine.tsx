/** What the desktop is making now: the step, since when, and the way to stop it. Drawn where the thing was asked for. */
import { Loader2 } from "lucide-react";
import { useStore } from "@waterplane/sdk";
import { Button, Hint, useBusy } from "@waterplane/kit";
import type { Job } from "../shared/wire.mts";
import { forgetHere } from "./fromHere.ts";
import { cancel, cancelWhy } from "./state.ts";
import { sinceWord, stepWord } from "./words.ts";

export function JobLine({ job }: { job: Extract<Job, { state: "running" }> }) {
  const [busy, run] = useBusy(), why = useStore(cancelWhy);
  return (
    <div className="pc-job">
      <p className="pc-step" role="status"><Loader2 size={18} className="spin" /><span>{stepWord(job)}, {sinceWord(job.since)}</span></p>
      {job.step === "writing" && <Hint>This takes a minute or two. You can leave this screen.</Hint>}
      {/* Once the words are written they stay: then it is only the voice that stops. */}
      <Button onClick={() => void run(() => { forgetHere(); return cancel(); })}>{busy !== null ? "stopping…" : job.step === "speaking" ? "stop the voice" : "cancel"}</Button>
      {why && <Hint tone="warn" role="status">{why}</Hint>}
    </div>
  );
}
