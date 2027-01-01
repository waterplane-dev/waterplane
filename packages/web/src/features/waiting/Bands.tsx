/** What stands above the groups, each only while it is true: words still on this phone, the switch that is off, words kept from before, how old this is. */
import { useState, type ReactNode } from "react";
import { CloudOff, PauseCircle, Send, Smartphone, Sparkles } from "lucide-react";
import { Button, ConfirmButton, markSent, useSent } from "../../kit";
import { syncSnapshot } from "../../link";
import { core, useCore, useStore } from "../../sdk";
import { LS, lsGet } from "../../storage";
import { goThroughIds, groupOf, inRepo, since, type WaitingItem, type WaitingList } from "../../waiting";
import { goThrough } from "../../waitingWork";
import { autoNow } from "./data";
import { autoKey, dropKeptWords, newItem, switchAuto } from "./listActions";
import { autoOffWords, goesOn, unsentWords } from "./logic";
import { showGroup } from "./nav";

export function Bands({ list, repo }: { list: WaitingList; repo: string | null }) {
  const online = useCore().conn.status === "open";
  const off = autoOffWords(groupOf(list.items, "self", repo).length, groupOf(list.items, "repeats", repo).filter(goesOn).length);
  return (
    <>
      <LastKnown online={online} />
      <Unsent items={list.unsent.filter((it) => inRepo(it, repo))} online={online} />
      {/* One with a start of its own, or one that waits for its files, still does. */}
      <AutoOff online={online}><b>{off.head}</b>{off.rest}</AutoOff>
      <KeptWords repo={repo} />
      {repo && <GoThrough items={list.items} repo={repo} online={online} />}
    </>
  );
}

/** Said once for all it holds back, with the way to switch it on. */
export function AutoOff({ online, children }: { online: boolean; children: ReactNode }) {
  const sent = useSent(autoKey(true)) !== null;
  if (autoNow() !== false) return null;
  return (
    <div className="wl-band"><PauseCircle size={20} aria-hidden /><span>{children}</span>
      {online && (sent ? <span className="wl-said">switching on…</span> : <Button onClick={() => switchAuto(true)}>switch on</Button>)}</div>
  );
}

/** Without the desktop everything here is what it last said. */
export function LastKnown({ online }: { online: boolean }) {
  const at = syncSnapshot().lastSeenAt;
  if (online) return null;
  return <p className="wl-known"><CloudOff size={14} aria-hidden /> {at ? `last known, ${since(at, Date.now())}` : "the desktop has not answered yet"}</p>;
}

function Unsent({ items, online }: { items: readonly WaitingItem[]; online: boolean }) {
  if (!items.length) return null;
  return (
    <div className="wl-band"><Smartphone size={20} aria-hidden /><span><b>{items.length} not sent yet.</b> {unsentWords(items, online)}</span>
      <Button onClick={() => showGroup("unsent")}>see {items.length === 1 ? "it" : "them"}</Button></div>
  );
}

function KeptWords({ repo }: { repo: string | null }) {
  const [words, setWords] = useState(() => (lsGet(LS.backlogDraft) ?? "").trim());
  if (!words) return null;
  const gone = () => { dropKeptWords(); setWords(""); };
  return (
    <div className="wl-band wl-band-tall"><span><b>Kept from before:</b> “{words.length > 160 ? `${words.slice(0, 160)}…` : words}”</span>
      <div className="wl-band-keys">
        <ConfirmButton confirm="throw them away?" onConfirm={gone}>discard</ConfirmButton>
        <Button onClick={() => { newItem(repo, words); gone(); }}><Send size={15} aria-hidden /> use them</Button>
      </div></div>
  );
}

/** One repo's link: N is exactly the ids it sends. It only suggests; a person approves each change on the page it opens. */
function GoThrough({ items, repo, online }: { items: readonly WaitingItem[]; repo: string; online: boolean }) {
  const door = useStore(goThrough);
  const asked = useSent(`waiting:through:${repo}`);
  const target = core().world.repos.find((r) => r.worktreePath === repo);
  if (!door || !target) return null;
  const state = door.states().get(repo) ?? "none";
  const see = () => door.see(target);
  if (state === "running" || (asked && state === "none")) return <button className="wl-link" onClick={see}><Sparkles size={16} aria-hidden /> Claude is going through them…</button>;
  if (state === "undecided") return <button className="wl-link" onClick={see}><Sparkles size={16} aria-hidden /> see Claude's suggestions</button>;
  if (state === "failed") return <button className="wl-link" onClick={see}><Sparkles size={16} aria-hidden /> Claude could not go through them, see why</button>;
  const ids = goThroughIds(items, repo);
  // Nothing to ask about, or nobody to ask: no link at all.
  if (!ids.length || !online) return null;
  return (
    <button className="wl-link" onClick={() => { if (door.ask(target, ids)) markSent(`waiting:through:${repo}`, 10_000); }}>
      <Sparkles size={16} aria-hidden /> ask Claude to go through {ids.length === 1 ? "1 item" : `${ids.length} items`}
    </button>
  );
}
