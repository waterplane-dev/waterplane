/** One item on the list: its words, one line, its first picture, and the one button it has (`rowVerb`), or why that cannot run now. */
import { memo, useState } from "react";
import { Check } from "lucide-react";
import { api } from "../../api";
import { useFileMtime } from "../../fileMtime";
import { refsIn } from "../../fileRefs";
import { repoAccentStyle } from "../../format";
import { Button, askConfirm, markSent, useSent } from "../../kit";
import { pickThumbWidth, sized } from "../../media";
import { core } from "../../sdk";
import { cacheThumb } from "../../thumbCache";
import { useThumbSrc } from "../../thumbSrc";
import { rowVerb, type WaitingItem, type WaitingVerb } from "../../waiting";
import { doVerb, openItem } from "./actions";
import { findItem, repoHueName, repoNameOf } from "./data";
import { rowSign } from "./logic";
import { STARTS, useStarting, verbIcon } from "./More";

/** A tap that sends something and leaves the row standing: what it says until the desktop's list does. */
const SENDING_MS = 12_000;
const sendingKey = (key: string): string => `waiting.send:${key}`;
const THUMB_CSS = 52;

/** The item as it is at the tap: a row is not drawn again for a fact it does not show. */
const fresh = (it: WaitingItem): WaitingItem => findItem(it.key) ?? it;

async function tap(it: WaitingItem, v: WaitingVerb): Promise<void> {
  if (v.confirm && !await askConfirm({ title: v.confirm, confirmLabel: v.label })) return;
  if (doVerb(fresh(it), v) && v.id === "sendNow") markSent(sendingKey(it.key), SENDING_MS);
}

function Verb({ it, v }: { it: WaitingItem; v: WaitingVerb }) {
  const starting = useStarting(it), sending = useSent(sendingKey(it.key)) !== null;
  const Icon = verbIcon(v);
  if (starting && STARTS.has(v.id)) return <span className="wl-said">starting…</span>;
  if (sending) return <span className="wl-said">sending…</span>;
  if (v.blocked) return <span className="wl-said">{it.facts.online ? v.blocked : `${v.label}: not connected`}</span>;
  return <Button onClick={() => void tap(it, v)}><Icon size={15} aria-hidden /> {v.label}</Button>;
}

/** A tap on its way to the desktop takes the button away; this is what stands there. */
function Told({ it }: { it: WaitingItem }) {
  const { asked, online } = it.facts;
  return asked && asked !== "change" && online ? <span className="wl-said">{asked === "start" ? "starting…" : "in line…"}</span> : null;
}

function Picture({ it }: { it: WaitingItem }) {
  const [broken, setBroken] = useState(false);
  const ref = refsIn(it.row?.attachText ?? "").find((r) => r.image);
  const repo = ref && it.repo ? core().world.repoForCwd(it.repo) : null;
  const mtime = useFileMtime(repo?.id, ref?.relPath ?? "");
  const url = ref && repo && !broken ? sized(api.artifactUrl(repo.id, ref.relPath), pickThumbWidth(THUMB_CSS), mtime) : null;
  const { src, live } = useThumbSrc(url);
  if (!url) return null;
  return <span className="wl-pic">{src && <img src={src} alt="" loading="lazy" decoding="async" onLoad={() => { if (live && mtime) cacheThumb(url); }} onError={() => setBroken(true)} />}</span>;
}

/** "usmc, started, then no sign of life for an hour, 1 h ago": the repo only when all are shown, the reason of a failure in red. */
function Line({ it, all, said }: { it: WaitingItem; all: boolean; said: boolean }) {
  const repo = !all ? "" : it.repos.length > 1 ? `${it.repos.length} repos` : it.repo ? repoNameOf(it.repo) : "";
  const failed = it.group === "notrun" || !!it.facts.refused || (it.group === "unsent" && it.row?.state === "failed");
  // The reason is red, how long ago it was is not.
  const ago = failed && / ago$|just now$/.test(it.line) ? it.line.lastIndexOf(", ") : -1, cut = ago > 0 ? ago : it.line.length;
  if (said && !repo) return null;
  return (
    <span className="wl-line">
      {it.repo && repo && <span className="wl-dot" style={repoAccentStyle(repoHueName(it.repo))} aria-hidden />}
      {repo}{repo && !said ? ", " : ""}
      {said ? null : failed ? <><span className="wl-why">{it.line.slice(0, cut)}</span>{it.line.slice(cut)}</> : it.line}
    </span>
  );
}

interface ItemRowProps {
  it: WaitingItem;
  /** Every repo is shown, so each row names its own. */
  all: boolean;
  /** The heading above says what the line would. */
  said?: boolean;
  /** Several are being picked: is this one? The whole row ticks it, and nothing opens. */
  tick?: boolean;
  /** Has to stay the same function: a row is not drawn again for a new one. */
  onPick?: (key: string) => void;
}
export const ItemRow = memo(function ItemRow({ it, all, said = false, tick, onPick }: ItemRowProps) {
  const face = <><span className="wl-text"><span className="wl-title">{it.title}</span><Line it={it} all={all} said={said} /></span><Picture it={it} /></>;
  if (tick !== undefined) {
    return (
      <div className="wl-row" data-item={it.key}>
        <button className="wl-open" role="checkbox" aria-checked={tick} onClick={() => onPick?.(it.key)}><span className="wl-tick" aria-hidden>{tick && <Check size={15} />}</span>{face}</button>
      </div>
    );
  }
  const v = rowVerb(it);
  return (
    <div className="wl-row" data-item={it.key}>
      <button className="wl-open" onClick={() => openItem(fresh(it))}>
        {face}
      </button>
      {v ? <Verb it={it} v={v} /> : <Told it={it} />}
    </div>
  );
}, (a, b) => a.all === b.all && a.said === b.said && a.tick === b.tick && rowSign(a.it) === rowSign(b.it));
