/**
 * The `together` overlay: **the items that start together, and what a person can do about them.** Behind the card's
 * `check` after a timed send and the backlog's *check these N* (`openSlotCheck`).
 *
 * Opening it starts nothing. The group, its order, which moves are real and every sentence about the check are
 * `togetherLogic.ts`'s (pure, tested); this draws them and wires each verb to the door that already exists: the Send
 * sheet for one item, the re-time editor for all of them, `backlog.swap` for the order, `assess.run` for the check.
 * What holds the check up is said here, on the page, never in a toast (owner, 2026-12-30).
 */
import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, CalendarClock, ClipboardCheck, ListOrdered, Pencil, Settings2, Sparkles } from "lucide-react";
import { estimatePrefix, itemHeadline, repoShown, type BacklogItem, type RepoTarget } from "@waterplane/shared";
import { AttachStrip } from "../../AttachStrip";
import { BL_OFFLINE, realLabel } from "../../backlogFilter";
import { askConfirm } from "../../Confirm";
import { refsIn } from "../../fileRefs";
import { Button, Hint, Sheet, Tag, useNow } from "../../kit";
import type { OutboxEntry } from "../../outbox";
import { RetimeLayer } from "../../RetimeBar";
import { useCore, useQueueEntries, useStore } from "../../sdk";
import { openSettingsAt } from "../../settingsFocus";
import { closeSlotAsk, currentSlotAsk, onSlotAsk } from "../../slotAskStore";
import { useInView } from "../../useInView";
import { askSlotCheck, openAssessResult, openSlotResult } from "./actions";
import { openBacklogCut } from "../../waitingWork";
import { assessBusy, assessRuns, backlog, togetherAsked } from "./store";
import {
  CHECK_ASK, CHECK_ASK_AGAIN, CHECK_WHAT, TOGETHER_ADDED, TOGETHER_ALONE, TOGETHER_LINED_UP, TOGETHER_LINE_UP, TOGETHER_NONE, TOGETHER_OFFLINE,
  TOGETHER_ORDER, atOnce, checkView, heldBySwitch, movesOf, oneByOne, ownStart, togetherAtOnce, togetherAutoOff, togetherCheck, togetherNow,
  togetherTitle, togetherWhen,
  type TogetherAim,
} from "./togetherLogic";

/** How long a moved item says so when the desktop has not answered with the new order. */
const MOVE_MS = 4000;

export function TogetherSheet({ aim }: { aim: TogetherAim & { repo: RepoTarget } }) {
  const core = useCore();
  const now = useNow(30_000);
  const { items: list, auto } = useStore(backlog);
  const { repo } = aim;
  const { slot, items } = togetherNow(list, aim);
  const n = items.length;
  const online = core.conn.status === "open";
  const order = items.map((it) => it.id);
  const orderKey = order.join(" ");
  const repoName = repoShown(repo);
  const track = core.say.track;

  /** The ids the re-time editor was opened on: exactly the group, as it was at the tap. */
  const [retime, setRetime] = useState<string[] | null>(null);
  /** The item a move was asked for, until the list comes back in another order. */
  const [moving, setMoving] = useState<{ id: string; was: string } | null>(null);
  useEffect(() => {
    if (!moving) return;
    const t = setTimeout(() => setMoving(null), MOVE_MS);
    return () => clearTimeout(t);
  }, [moving]);

  // The item just added is what the person came to see: on screen before anything is scrolled, and still there when
  // the check's own state arrives a moment after the page and grows the part above it. A touch ends it.
  const added = useRef<HTMLDivElement>(null), above = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const show = () => added.current?.scrollIntoView({ block: "nearest" });
    const grows = new ResizeObserver(show);
    const stop = () => grows.disconnect();
    if (above.current) grows.observe(above.current);
    show();
    const ends = ["pointerdown", "wheel", "keydown"] as const;
    for (const e of ends) document.addEventListener(e, stop, { capture: true, once: true, passive: true });
    return () => { stop(); for (const e of ends) document.removeEventListener(e, stop, { capture: true }); };
  }, []);

  // Moving the whole group asks the card's question again, about the very items this page is showing.
  useEffect(() => {
    const hush = () => {
      const ask = currentSlotAsk();
      if (ask && togetherNow(backlog.get().items, aim).items.some((it) => it.id === ask.id)) closeSlotAsk();
    };
    hush();
    return onSlotAsk(hush);
  }, [aim]);

  const intentOf = (id: string) => core.world.intents.find((i) => i.id === id);
  /** The item in the Send sheet; `openWhen` lands on its time. Back comes back here. */
  const edit = (id: string, openWhen = false) => {
    track(openWhen ? "action:together.time" : "action:together.edit");
    const i = intentOf(id);
    if (!i) { core.say.toast("that item is gone"); return; }
    core.nav.openSend(core.send.seedFromIntent(i, { openWhen }));
  };
  const byTurns = oneByOne(items, intentOf), loose = atOnce(items, intentOf), stopped = auto ? 0 : heldBySwitch(items, intentOf);
  /** The items that do not wait for the others do from now on. Their time, words and place stay. */
  const lineUp = () => {
    track("action:together.lineup");
    core.conn.liveSendAll(loose.map((it) => ({ t: "intent.update", id: it.id, patch: { serial: true } })), TOGETHER_LINED_UP, BL_OFFLINE);
  };
  const swap = (id: string, otherId: string, what: "up" | "down") => {
    track(`action:together.${what}`);
    // The new order on screen is the receipt; a toast would only stand over the buttons.
    if (core.conn.liveAsk({ t: "backlog.swap", id, otherId }, BL_OFFLINE)) setMoving({ id, was: orderKey });
  };

  return (
    <Sheet title={togetherTitle(n)} icon={<CalendarClock size={18} />} onClose={() => core.nav.close("together")}
      head={<div className="tg-when">{repoName} · {togetherWhen(aim, slot, now)}</div>}>
      <div className="sheet-scroll">
        <div className="tg-all" ref={above}>
          {!online && <Hint tone="warn">{TOGETHER_OFFLINE}</Hint>}
          {n < 2 && <Hint>{n === 1 ? TOGETHER_ALONE : TOGETHER_NONE}</Hint>}
          {stopped > 0 && <Hint tone="warn">{togetherAutoOff(stopped, n)}</Hint>}
          {(n === 0 || stopped > 0) && (
            <Button onClick={() => { track("action:together.backlog"); openBacklogCut(repo.worktreePath); }}>open the backlog</Button>
          )}
          {n >= 2 && online && (
            <Button title={`choose a new time for these ${n}, all at once`}
              onClick={() => { track("action:together.retime"); setRetime(order); }}>
              <CalendarClock size={14} /> move all to another time
            </Button>
          )}
          {n >= 2 && slot && (
            <CheckPart repo={repo} aim={aim} order={order} slot={slot} startsAt={Math.min(...items.map((it) => it.at?.nextAt ?? slot.at))} now={now} />
          )}
          {!stopped && byTurns && <Hint>{TOGETHER_ORDER}</Hint>}
          {loose.length > 0 && (
            <>
              <Hint>{togetherAtOnce(loose.length, n)}</Hint>
              {online && <Button title="each one starts when the one before it is done" onClick={lineUp}><ListOrdered size={14} /> {TOGETHER_LINE_UP}</Button>}
            </>
          )}
        </div>
        <div className="list">
          {slot && items.map((it, idx) => {
            const { earlier, later } = online ? movesOf(items, idx, intentOf) : {};
            const busy = moving?.id === it.id && moving.was === orderKey;
            return (
              <div key={it.id} className="bl-row tg-item" ref={it.id === aim.added ? added : undefined}>
                <div className="bl-head">
                  {byTurns && <span className="bl-num">{idx + 1}</span>}
                  <div className="bl-main">
                    <ItemTitle it={it} added={it.id === aim.added} own={ownStart(it, slot, now)} />
                    <ItemWords text={it.text} />
                    <ItemPictures text={it.text} repoId={repo.id} online={online} />
                  </div>
                </div>
                <div className="tg-acts">
                  <Button title="change its words, where it runs or when" onClick={() => edit(it.id)}><Pencil size={14} /> edit</Button>
                  {busy ? <span className="tg-moving">moving…</span> : (
                    <>
                      {earlier && <Button title="start it before the one above" onClick={() => swap(it.id, earlier, "up")}><ArrowUp size={14} /> up</Button>}
                      {later && <Button title="start it after the one below" onClick={() => swap(it.id, later, "down")}><ArrowDown size={14} /> down</Button>}
                    </>
                  )}
                  <Button title="take it off this moment: choose another time for this one" onClick={() => edit(it.id, true)}><CalendarClock size={14} /> another time</Button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
      {retime && (
        <RetimeLayer onCancel={() => setRetime(null)}>
          {core.send.renderRetime(retime, { onSent: () => setRetime(null), onCancel: () => setRetime(null) })}
        </RetimeLayer>
      )}
    </Sheet>
  );
}

/** The item's name (a machine's wears the mark the backlog gives it), its estimate, and what is particular to it here. */
function ItemTitle({ it, added, own }: { it: BacklogItem; added: boolean; own: string | null }) {
  const title = itemHeadline(it), est = estimatePrefix(it);
  const machine = !!title && !realLabel(it) && it.headlineBy !== "hand";
  if (!title && !est && !added && !own) return null;
  return (
    <>
      {(added || own) && (
        <div className="tg-tags">
          {added && <Tag tone="ok">{TOGETHER_ADDED}</Tag>}
          {own && <Tag>{own}</Tag>}
        </div>
      )}
      {(title || est) && (
        <div className="tg-title">{machine && <Sparkles size={12} />}{title}{est && <span className="tg-est">{est}</span>}</div>
      )}
    </>
  );
}

/** Up to three lines of the item's own words; a tap opens all of them, as in the backlog. */
function ItemWords({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  return (
    <button className={`bl-text bl-text-btn${open ? " open" : ""}`} aria-expanded={open} title={open ? "show three lines" : "show all of it"}
      onClick={() => setOpen((v) => !v)}>
      {text}
    </button>
  );
}

/** The pictures its words name, small; looked up only when it is near the screen (each strip is a listing). */
function ItemPictures({ text, repoId, online }: { text: string; repoId: string; online: boolean }) {
  const outbox = useQueueEntries();
  const has = refsIn(text).length > 0;
  const [seen, box] = useInView(has);
  return has ? <div ref={box}>{seen && <AttachStrip compact text={text} repoId={repoId} outbox={outbox as OutboxEntry[]} online={online} />}</div> : null;
}

/** Where the check of these stands: one state, one sentence, at most one button and one quiet door. */
function CheckPart({ repo, aim, slot, order, startsAt, now }: {
  repo: RepoTarget; aim: TogetherAim; slot: NonNullable<ReturnType<typeof togetherNow>["slot"]>; order: string[]; startsAt: number; now: number;
}) {
  const core = useCore();
  const track = core.say.track;
  const check = togetherCheck(aim, slot);
  const asked = useStore(togetherAsked), busy = useStore(assessBusy);
  const { state, older } = checkView({
    run: useStore(assessRuns).get(repo.worktreePath) ?? null,
    check, order, startsAt, now,
    intents: core.world.intents,
    sent: !!asked && busy.has(asked),
    online: core.conn.status === "open",
    budget: core.world.budget?.verdict ?? null,
  });
  const result = () => { track("action:together.result"); openSlotResult(repo, check); };
  const that = () => { track("action:together.older"); openAssessResult(repo); };
  const ask = async () => {
    if (older && !(await askConfirm({ title: older.title, lines: older.lines, confirmLabel: "replace it", cancelLabel: "keep it", tone: "info" }))) return;
    askSlotCheck(check);
  };
  return (
    <div className="tg-check" role="status">
      {(state.kind === "ready" || state.kind === "held") && state.last && (
        <Hint>{state.last.text} <button className="link-btn" onClick={result}>{state.last.door}</button></Hint>
      )}
      {state.kind === "ready" ? (
        <>
          <Button variant="primary" title={`Claude reads the ${order.length} items and this repo, and writes down what it would change`} onClick={() => void ask()}>
            <ClipboardCheck size={14} /> {state.last ? CHECK_ASK_AGAIN : CHECK_ASK}
          </Button>
          <Hint>{CHECK_WHAT}</Hint>
        </>
      ) : state.kind !== "offline" && <Hint tone={state.kind === "held" ? "warn" : undefined}>{state.text}</Hint>}
      {state.kind === "held" && (
        <Button onClick={() => { track("action:together.budget"); openSettingsAt("budget"); }}><Settings2 size={14} /> change the usage budget</Button>
      )}
      {state.kind === "running" && <Button onClick={result}>{state.door}</Button>}
      {state.kind === "found" && (
        <Button variant={state.decide ? "primary" : undefined} onClick={result}><ClipboardCheck size={14} /> {state.door}</Button>
      )}
      {state.kind === "other" && state.door && <Button onClick={that}>{state.door}</Button>}
      {older && <Hint>{older.text} <button className="link-btn" onClick={that}>open that one</button></Hint>}
    </div>
  );
}
