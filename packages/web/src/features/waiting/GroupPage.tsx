/** One group, what is not sent yet, or exactly the items a door named: all of them, drawn as they are scrolled to. */
import { useCallback, useState } from "react";
import { ArrowUpDown, Check, ListChecks } from "lucide-react";
import { Button, FilterChip, Sheet } from "../../kit";
import { core, useBackStep, useCore } from "../../sdk";
import { GROUP_NAME, cutOf, groupOf, inRepo, type WaitingCut, type WaitingList, type WaitingPlace } from "../../waiting";
import { AutoOff, LastKnown } from "./Bands";
import { Card, Timed } from "./Cards";
import { HowCard } from "./HowCard";
import { PickFoot } from "./PickFoot";
import { UnsentLanes } from "./UnsentLanes";
import { READING, UNKNOWN, heardNow, repoNameOf } from "./data";
import { SORT_NAME, chipped, chipsOf, searched, shownOf, sorted, sortsOf } from "./logic";
import { backFromPage, setChip, setSort, showList } from "./nav";
import { canPick } from "./pickLogic";
import type { Page, SortKey } from "./placeLogic";
import { Pop, RepoBar } from "./RepoBar";
import { Scroller } from "./Rows";

const NAME = (at: WaitingPlace): string => (at === "unsent" ? "Not sent yet" : GROUP_NAME[at]);

/** The ticked items while several are picked, else null. Back ends the picking first; the page only after it. */
function usePicked() {
  const [picked, setPicked] = useState<ReadonlySet<string> | null>(null);
  const stop = useCallback(() => setPicked(null), []);
  useBackStep(picked !== null, stop);
  const tick = useCallback((key: string) => setPicked((p) => { const next = new Set(p); if (!next.delete(key)) next.add(key); return next; }), []);
  return { picked, setPicked, stop, tick };
}

/** `first`: the screen was opened on this page, so nothing under it leads to the rest. */
export function GroupPage({ at, list, repo, page, first }: { at: WaitingPlace; list: WaitingList; repo: string | null; page: Page; first: boolean }) {
  const online = useCore().conn.status === "open";
  const { picked, setPicked, stop, tick } = usePicked();
  const here = at === "unsent" ? list.unsent : groupOf(list.items, at);
  const whole = here.filter((it) => inRepo(it, repo)), found = searched(whole, page.q, repoNameOf);
  const chips = chipsOf(at, found);
  // A chip whose last item went is not a page with nothing on it: everything is back.
  const chip = chips.some((c) => c.id === page.chip) ? page.chip : null;
  const sorts = sortsOf(at, found);
  const sort = sorts.includes(page.sort) ? page.sort : "newest";
  const items = sorted(chipped(at, found, chip), sort);
  // What the search or the chip took off the page is not acted on, whatever was ticked before.
  const chosen = picked ? items.filter((it) => picked.has(it.key)) : [];
  const rows = { all: !repo, picked, onPick: tick };
  const start = () => { core().say.track("action:waiting.pick"); setPicked(new Set()); };
  return (
    <Sheet className="wl" title={picked ? `${chosen.length} picked` : <>{NAME(at)} <span className="wl-n">{shownOf(items.length, whole.length)}</span></>} onClose={picked ? stop : backFromPage}
      actions={picked ? <><Button onClick={() => setPicked(new Set(items.map((it) => it.key)))}>all</Button><Button onClick={() => setPicked(new Set())}>none</Button></>
        : canPick(at, items.length) && <Button onClick={start}><ListChecks size={16} aria-hidden /> pick</Button>}
      footer={picked && <PickFoot at={at} items={chosen} online={online} done={stop} />}>
      <Scroller page={page.id} sign={`${repo}\n${page.q}\n${chip}\n${sort}`}>{(shown, more) => (
        <>
          <RepoBar at={at} repo={repo} page={page} />
          <LastKnown online={online} />
          {at === "tap" && <AutoOff online={online}><b>Starting by itself is switched off.</b> What would start by itself is here too.</AutoOff>}
          {first && !picked && <button className="wl-link" onClick={() => showList()}>show everything</button>}
          {(chips.length > 0 || sorts.length > 0) && (
            <div className="wl-cuts">
              {chips.length > 0 && <div className="fchips">
                <FilterChip on={!chip} clears={false} onClick={() => setChip(null)}>all</FilterChip>
                {chips.map((c) => <FilterChip key={c.id} on={chip === c.id} clears={false} onClick={() => setChip(c.id)}>{c.label} {c.n}</FilterChip>)}
              </div>}
              {sorts.length > 0 && <SortKeyButton sorts={sorts} sort={sort} />}
            </div>
          )}
          {at === "self" && !picked && <HowCard repo={repo} online={online} />}
          {!items.length && <p className="wl-none">{page.q.trim() ? `Nothing with “${page.q.trim()}” in it.` : at !== "self" ? "Nothing here." : heardNow() ? "Nothing starts by itself right now." : UNKNOWN}</p>}
          {at === "self" ? <Timed items={items} shown={shown} repo={repo} online={online} {...rows} />
            : at === "unsent" ? <UnsentLanes items={items} shown={shown} all={!repo} whole={items.length === list.unsent.length} online={online} />
              : items.length > 0 && <Card items={items.slice(0, shown)} {...rows} />}
          {more(items.length > shown)}
        </>
      )}</Scroller>
    </Sheet>
  );
}

/** Exactly the items a number elsewhere counted, whatever group each is in. */
export function CutPage({ cut, list, page }: { cut: WaitingCut; list: WaitingList; page: Page }) {
  const online = useCore().conn.status === "open";
  const { items, gone, label } = cutOf([...list.unsent, ...list.items, ...list.aside], cut);
  return (
    <Sheet className="wl" title={label} onClose={backFromPage}>
      <Scroller page={page.id} sign="">{(shown, more) => (
        <>
          <LastKnown online={online} />
          {gone > 0 && !heardNow() ? <p className="wl-none" role="status">{online ? READING : UNKNOWN}</p> : <p className="wl-cut">{items.length} item{items.length === 1 ? "" : "s"}{gone ? `, ${gone} more ${gone === 1 ? "is" : "are"} gone` : ""}
            <button className="wl-link" onClick={() => showList(null)}>show everything</button></p>}
          {items.length > 0 && <Card items={items.slice(0, shown)} all />}
          {more(items.length > shown)}
        </>
      )}</Scroller>
    </Sheet>
  );
}

function SortKeyButton({ sorts, sort }: { sorts: readonly SortKey[]; sort: SortKey }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="wl-link wl-sort" aria-haspopup="dialog" onClick={() => setOpen(true)}><ArrowUpDown size={15} aria-hidden /> {SORT_NAME[sort]}</button>
      {open && <Pop label="Order" onClose={() => setOpen(false)}>{sorts.map((s) => (
        <button key={s} className="wl-pick" aria-pressed={s === sort} onClick={() => { core().say.track("action:waiting.sort"); setSort(s); setOpen(false); }}>
          <span className="wl-pick-name">{SORT_NAME[s]}</span>{s === sort && <Check size={16} aria-hidden />}</button>
      ))}</Pop>}
    </>
  );
}
