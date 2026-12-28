/** What stands above the newest episode: the way to a new one, or what is being made now, or why the last one was not made. */
import { Plus } from "lucide-react";
import { useStore } from "@waterplane/sdk";
import { Button, Hint } from "@waterplane/kit";
import type { Status } from "../shared/wire.mts";
import { makeFailure, onChapter } from "./formLogic.ts";
import { JobLine } from "./JobLine.tsx";
import { deeperAsk, openForm, unfolded } from "./state.ts";
import { timeWord } from "./words.ts";

export function Top({ s }: { s: Status }) {
  const asked = useStore(deeperAsk), open = useStore(unfolded), job = s.job, newest = s.episodes[0];
  if (job.state === "running") {
    if (onChapter(job, asked, open, newest?.id)) return <Hint>A chapter is being explained. A new episode can be made after that.</Hint>;
    // The newest one's own card is right below, so only an older one is named.
    const older = job.episodeId !== newest?.id ? s.episodes.find((e) => e.id === job.episodeId) : undefined;
    return (
      <section className="pc-card" aria-label="being made now">
        {older && <h2 className="pc-head">{older.title}</h2>}
        <JobLine job={job} />
      </section>
    );
  }
  const failed = makeFailure(job);
  return (
    <>
      {failed && <Hint tone="warn" role="status">It was not made ({timeWord(failed.at)}). {failed.why}</Hint>}
      {newest && <Button className="pc-new" title="new episode: pick what it is about" onClick={openForm}><Plus size={18} /> New episode</Button>}
    </>
  );
}
