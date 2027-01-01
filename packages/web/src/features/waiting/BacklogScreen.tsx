/** The screen "Backlog": the page on top (`placeLogic.ts`), over the one list every page reads. */
import { useEffect } from "react";
import { useStore } from "../../sdk";
import { inOneRepo } from "../../waiting";
import { ItemPage } from "./ItemPage";
import { ListPage } from "./ListPage";
import { CutPage, GroupPage } from "./GroupPage";
import { WeekPage } from "./WeekPage";
import { useWaiting } from "./data";
import { readOnOpen } from "./keepActions";
import { topOf } from "./placeLogic";
import { place } from "./store";

export function BacklogScreen() {
  const all = useWaiting();
  const at = useStore(place);
  // A repo's own page shows it also while it is hidden from the list over all of them.
  const list = at.repo ? { ...all, items: [...inOneRepo([...all.items, ...all.aside], at.repo, Date.now())], aside: [] } : all;
  useEffect(readOnOpen, []);
  const page = topOf(at);
  if (page.at === "item") return <ItemPage key={page.id} itemKey={page.item ?? ""} />;
  if (page.at === "cut") return <CutPage key={page.id} cut={page.cut ?? { keys: [], label: "" }} list={list} page={page} />;
  if (page.at === "week") return <WeekPage key={page.id} list={list} repo={at.repo} page={page} />;
  if (page.at === "list") return <ListPage key={page.id} list={list} repo={at.repo} page={page} />;
  return <GroupPage key={page.id} at={page.at} list={list} repo={at.repo} page={page} first={at.pages.length === 1} />;
}
