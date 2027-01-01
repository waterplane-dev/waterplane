/**
 * What an item has to say beside its words (`facts.ts`), drawn: the line on top with its way out, and the inside of the
 * fold "More". Used by the item's own page and, through `slot.ts`, by the Send sheet.
 */
import { useState } from "react";
import {
  Archive, ArchiveRestore, ArrowRight, ArrowUpToLine, CalendarClock, CalendarX2, CheckCheck, Download, ExternalLink, FileUp, Flame, Gauge, Hammer, Hourglass,
  KeyRound, MessageCircleQuestion, OctagonX, Pause, Pencil, Play, PlugZap, RotateCcw, SearchCheck, SendHorizontal, Share2, Shuffle, SkipForward, SquareCheck,
  Trash2, X, type LucideIcon,
} from "lucide-react";
import { autoSlotsBusy, budgetReasonText, netStalledText, sessionName } from "@waterplane/shared";
import { NetRetrySwitch } from "../../NetRetrySwitch";
import { autoPlaces, autoSlotSessions, slotSessionState } from "../../autoSessions";
import { Button, ConfirmButton, RowSub, RowTitle, useNow, useSent } from "../../kit";
import { core, useCore, useStore } from "../../sdk";
import { CantInline } from "../../Unavailable";
import type { ItemMoreProps, ItemPartProps } from "../../itemSlot";
import type { WaitingItem, WaitingVerb, WaitingVerbId } from "../../waiting";
import { closeForRoom, doNextStep, doVerb, openItem, openSessionById, startingKey } from "./actions";
import { findItem, useWaiting } from "./data";
import { moreFacts, restOf, topDoor, topLine, type Door, type Fact, type FactWorld, type Surface } from "./facts";

const VERB_ICON: Record<WaitingVerbId, LucideIcon> = { // closed: `WaitingVerbId` is the app's own
  start: Play, inTurn: Hourglass, again: RotateCcw, redo: RotateCcw, edit: Pencil, retarget: Shuffle, dropTime: CalendarX2, letPast: Gauge, holdBudget: Gauge,
  first: ArrowUpToLine, check: SearchCheck, validate: SearchCheck, continue: ArrowRight, done: SquareCheck, stop: OctagonX, callOff: X, remove: Trash2,
  putAway: Archive, bringBack: ArchiveRestore, bringFirst: ArchiveRestore, pause: Pause, resume: Play, skipNext: SkipForward, answer: MessageCircleQuestion, signin: KeyRound,
  open: ExternalLink, holder: ExternalLink, retryNet: PlugZap, download: Download, openRule: CalendarClock, openBuild: Hammer, followUp: Share2, openPace: Flame,
  openPeer: ExternalLink, sendNow: SendHorizontal, hold: Hourglass, fix: FileUp, confirmDone: CheckCheck, discard: Trash2,
};
/** "again" looks the same on a build as on a prompt, whichever way it starts. */
export const verbIcon = (v: WaitingVerb): LucideIcon => (v.again ? RotateCcw : VERB_ICON[v.id]);

/** What the facts need to know of the world. Read at the moment it is asked, so a handler may call it too. */
export function factWorld(surface: Surface): FactWorld {
  const { world } = core(), slots = autoPlaces.get(), v = world.budget?.verdict;
  return {
    now: Date.now(), surface,
    ruleName: (id) => world.schedules.find((e) => e.id === id)?.name ?? null,
    itemTitle: (id) => findItem(id)?.title ?? null,
    budget: v?.blocked ? budgetReasonText(v).replace(/^paused\s*[-—]\s*/, "").replace(/^./, (c) => c.toUpperCase()) : null,
    places: slots ? { max: slots.max, busy: autoSlotsBusy(slots).length } : null,
    netNote: (id) => { const n = world.sessions.find((s) => s.id === id)?.netRetry; return n ? netStalledText(n, Date.now()) : null; },
  };
}

/** Was it just told to start, and has the desktop's list not said so yet? */
export function useStarting(it: WaitingItem | null): boolean {
  const told = useSent(startingKey(it?.key ?? "")) !== null;
  if (!it || !it.facts.online || it.group === "running" || it.facts.refused) return false;
  return told || it.facts.asked === "start" || it.facts.asked === "again";
}

function go(d: Door, it: WaitingItem): void {
  switch (d.go.to) {
    case "verb": doVerb(it, { id: d.go.id }); return;
    case "pace": core().nav.open("weekburn"); return;
    case "rule": case "item": {
      const other = findItem(d.go.id);
      if (other) openItem(other);
      else core().say.toast("That one is not in the list any more.");
      return;
    }
    case "places": return; // opens in place
  }
}

/** The automatic sessions at work, each with its own close: the list is exactly what the line counted. */
export function Places() {
  const c = useCore(), rows = autoSlotSessions(useStore(autoPlaces), c.world.sessions);
  if (!rows.length) return <div className="wi-note">None of them is at work any more.</div>;
  return (
    <div className="wi-rows">
      {rows.map(({ s, closeWhenDone }) => (
        <div key={s.id} className="wi-row">
          <button className="wi-row-open" onClick={() => openSessionById(s.id)}>
            <RowTitle>{sessionName(s) || s.title}</RowTitle><RowSub>{slotSessionState(s, closeWhenDone)}</RowSub>
          </button>
          {c.conn.status === "open" && <ConfirmButton className="key" confirm="close it?" onConfirm={() => closeForRoom(s)}><X size={14} /> close</ConfirmButton>}
        </div>
      ))}
    </div>
  );
}

/** Why it does not go, in one sentence, with the way out beside it. Draws nothing when nothing stands in the way. */
export function TopLine({ it, surface, without }: { it: WaitingItem; surface: Surface; /** Verbs the footer has already. */ without?: readonly WaitingVerbId[] }) {
  const [open, setOpen] = useState(false), starting = useStarting(it);
  if (starting) return <div className="wi-top" role="status">Starting…</div>;
  const line = topLine(it, surface), door = topDoor(it);
  const shown = door && !(door.go.to === "verb" && without?.includes(door.go.id)) ? door : null;
  if (!line) return null;
  const places = shown?.go.to === "places";
  // Without the desktop the sessions cannot be closed, and its last word on them is old.
  return (
    <>
      <div className="wi-top" role="status">
        <span>{line}</span>
        {shown && (!places || it.facts.online) && <Button aria-expanded={places ? open : undefined} onClick={() => (places ? setOpen(!open) : go(shown, it))}>{shown.label}</Button>}
      </div>
      {places && open && <Places />}
      {/* R-connection-025: says itself when the desktop forces it off. */}
      {it.facts.netStalled && <div className="wi-net"><NetRetrySwitch label="retry on network errors" /></div>}
    </>
  );
}

function FactLine({ it, f, still }: { it: WaitingItem; f: Fact; still?: boolean }) {
  return (
    <div className="wi-fact">
      <span className="wi-fact-k">{f.label}</span>
      {f.text && <span className="wi-fact-v">{f.text}</span>}
      {f.door && <Button onClick={() => go(f.door!, it)}>{f.door.label}</Button>}
      {f.long && (f.id === "earlier" ? <span className="wi-fact-long">{f.long}</span>
        : <details className="wi-more-text"><summary>all it said</summary><div className="wi-fact-long">{f.long}</div></details>)}
      {f.steps && (it.facts.online && !still
        ? <div className="wi-verbs">{f.steps.map((label, n) => <Button key={n} onClick={() => doNextStep(it, n)}><ArrowRight size={14} /> {label}</Button>)}</div>
        : <span className="wi-fact-long">{f.steps.join("\n")}</span>)}
    </div>
  );
}

/** One verb as a button; the main one of a footer is the filled one at its right. What it acts on is the item as it is at the tap. */
export function VerbKey({ it, v, foot, after }: { it: WaitingItem; v: WaitingVerb; foot?: boolean; after: (id: WaitingVerbId) => void }) {
  const Icon = verbIcon(v), face = <><Icon size={16} /> {v.label}</>, main = foot && v.tone === "primary";
  const run = () => { if (doVerb(findItem(it.key) ?? it, v)) after(v.id); };
  if (v.confirm) return <ConfirmButton className={main ? "send" : v.tone === "danger" ? "key danger" : "key"} confirm={v.confirm} onConfirm={run}>{face}</ConfirmButton>;
  return main ? <button className="send" onClick={run}>{face}</button> : <Button variant={v.tone === "danger" ? "danger" : undefined} onClick={run}>{face}</Button>;
}

/** In the place of every verb while the sheet holds a change: it would act on the item as it is saved. */
const UNSAVED = "Save or discard your change first.";

/** The inside of "More": the facts, then what can be done. `after` runs once a verb has done its work. */
export function MoreBody({ it, surface, after, unsaved }: { it: WaitingItem; surface: Surface; after: (id: WaitingVerbId) => void; unsaved?: boolean }) {
  useCore(); useNow(30_000);
  const starting = useStarting(it), all = restOf(it, surface), verbs = unsaved ? [] : all.filter((v) => !(starting && STARTS.has(v.id)));
  const cant = new Map<string, string[]>();
  for (const v of verbs) if (v.blocked) cant.set(v.blocked, [...(cant.get(v.blocked) ?? []), v.label]);
  return (
    <div className="wi-more">
      {moreFacts(it, factWorld(surface)).map((f) => <FactLine key={f.id} it={it} f={f} still={unsaved} />)}
      {unsaved && all.length > 0 && <div className="wi-note" role="status">{UNSAVED}</div>}
      <div className="wi-verbs">{verbs.filter((v) => !v.blocked).map((v) => <VerbKey key={v.id} it={it} v={v} after={after} />)}</div>
      {[...cant].map(([why, labels]) => <div key={why} className="wi-cant"><CantInline>{labels.join(", ")}: {why}</CantInline></div>)}
    </div>
  );
}

/** What a second tap would only do twice. */
export const STARTS: ReadonlySet<WaitingVerbId> = new Set(["start", "again", "redo", "continue"]);

// ── In the Send sheet ───────────────────────────────────────────────────────

const useItem = (id: string): WaitingItem | null => { useWaiting(); return findItem(id); };

export function SheetTop({ item }: ItemPartProps) {
  const it = useItem(item.id);
  return it && <TopLine it={it} surface="sheet" without={[]} />;
}

/** These open a sheet over this one, which Back returns from: closed now, its entry would stay underneath, empty. */
export const OPENS_OVER: ReadonlySet<WaitingVerbId> = new Set(["answer", "followUp", "openPace", "openBuild", "openRule"]);
/** These go somewhere else or show their own answer right here; the sheet stays under them. */
const STAYS: ReadonlySet<WaitingVerbId> = new Set([...OPENS_OVER, "check", "validate", "letPast", "holdBudget", "first", "skipNext", "retryNet", "holder", "open", "signin"]);
export function SheetMore({ item, leave, unsaved }: ItemMoreProps) {
  const it = useItem(item.id);
  return it && <MoreBody it={it} surface="sheet" unsaved={unsaved} after={(id) => { if (!STAYS.has(id)) leave(); }} />;
}
