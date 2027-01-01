/** The next seven days as a picture: what has a time, on the two usage windows. The chart is the one the Send sheet draws. */
import type { ScheduleEntry } from "@waterplane/shared";
import { Sheet } from "../../kit";
import { useCore } from "../../sdk";
import { ScheduleWeekBar } from "../../ScheduleWeekBar";
import { groupOf, type WaitingItem, type WaitingList } from "../../waiting";
import { LastKnown } from "./Bands";
import { repoNameOf } from "./data";
import { weekEntries } from "./logic";
import { backFromPage } from "./nav";
import { Scroller } from "./Rows";
import type { Page } from "./placeLogic";

export function WeekPage({ list, repo, page }: { list: WaitingList; repo: string | null; page: Page }) {
  const c = useCore();
  const items: WaitingItem[] = [...groupOf(list.items, "self", repo), ...groupOf(list.items, "repeats", repo)];
  const entries: ScheduleEntry[] = weekEntries(items);
  const title = new Map(items.map((it) => [it.id, it.title]));
  return (
    <Sheet className="wl" title="The next 7 days" onClose={backFromPage}>
      <Scroller page={page.id} sign={`${repo}`}>{() => (
        <>
          {repo && <p className="wl-none">{repoNameOf(repo)}</p>}
          <LastKnown online={c.conn.status === "open"} />
          <ScheduleWeekBar entries={entries} usage={c.world.usage} title={(e) => title.get(e.id) ?? e.name} />
          {!entries.length && <p className="wl-none">Nothing here has a time.</p>}
        </>
      )}</Scroller>
    </Sheet>
  );
}
