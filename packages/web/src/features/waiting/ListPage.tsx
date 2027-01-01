/** The list: six groups, three items each, and what stands above them (`Bands.tsx`). */
import { Archive, ChevronRight, CirclePlay, Clock, Hand, Plus, Repeat, TriangleAlert, type LucideIcon } from "lucide-react";
import { Button, Sheet } from "../../kit";
import { TITLE } from "../../sheetNames";
import { GROUP_NAME, OPEN_GROUPS, groupOf, type WaitingGroup, type WaitingItem, type WaitingList } from "../../waiting";
import { Bands } from "./Bands";
import { ItemRow } from "./ItemRow";
import { UNKNOWN, heardNow, repoNameOf } from "./data";
import { newItem } from "./listActions";
import { searched, shownOf } from "./logic";
import { backFromPage, showGroup } from "./nav";
import type { Page } from "./placeLogic";
import { RepoBar } from "./RepoBar";
import { Scroller } from "./Rows";

const ICON: Record<WaitingGroup, LucideIcon> = { notrun: TriangleAlert, tap: Hand, running: CirclePlay, self: Clock, repeats: Repeat, finished: Archive };
const ORDER: readonly WaitingGroup[] = [...OPEN_GROUPS, "finished"];
/** How many of a group stand on the list; the rest are one tap away. */
const HEAD = 3;

export function ListPage({ list, repo, page }: { list: WaitingList; repo: string | null; page: Page }) {
  const found = searched(list.items, page.q, repoNameOf);
  const q = page.q.trim();
  const all = ORDER.map((g) => ({ g, items: groupOf(found, g, repo), whole: groupOf(list.items, g, repo).length }));
  // "Starts by itself" stands there empty too: how things start is set behind its heading.
  const groups = all.filter((x) => x.items.length || (x.g === "self" && !q)), none = all.every((x) => !x.items.length);
  return (
    <Sheet className="wl" title={TITLE.waiting} onClose={backFromPage} actions={<Button onClick={() => newItem(repo)}><Plus size={16} aria-hidden /> new</Button>}>
      <Scroller page={page.id} sign={`${repo}\n${page.q}`}>{() => (
        <>
          <RepoBar at={null} repo={repo} page={page} />
          <Bands list={list} repo={repo} />
          {groups.map(({ g, items, whole }) => <Group key={g} g={g} items={items} whole={whole} all={!repo} />)}
          {none && !q && heardNow() && <p className="wl-none">Nothing is waiting here. “new” adds something.</p>}
          {none && q && <p className="wl-none">Nothing with “{q}” in it.</p>}
          {!repo && list.hidden > 0 && <p className="wl-none">{list.hidden} more in repos you hide</p>}
          {!repo && list.elsewhere > 0 && <p className="wl-none">{list.elsewhere} more in other repos: the start page is set to one repo</p>}
        </>
      )}</Scroller>
    </Sheet>
  );
}

function Group({ g, items, whole, all }: { g: WaitingGroup; items: readonly WaitingItem[]; whole: number; all: boolean }) {
  const Icon = ICON[g];
  const n = g === "finished" ? 0 : HEAD;
  return (
    <section className="wl-group" data-group={g}>
      <button className="wl-head" onClick={() => showGroup(g)}>
        <Icon size={19} className={`wl-i-${g}`} aria-hidden /><span>{GROUP_NAME[g]}</span> {items.length > 0 && <span className="wl-n">{shownOf(items.length, whole)}</span>}
        <span className="wl-go">{items.length > n ? "see all " : ""}<ChevronRight size={17} aria-hidden /></span>
      </button>
      {!items.length && <p className="wl-quiet">{heardNow() ? "Nothing starts by itself right now." : UNKNOWN}</p>}
      {n > 0 && items.length > 0 && <div className="wl-card">{items.slice(0, n).map((it) => <ItemRow key={it.key} it={it} all={all} />)}</div>}
    </section>
  );
}
