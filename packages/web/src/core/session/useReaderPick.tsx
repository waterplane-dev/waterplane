/**
 * "Pick lines" in the READER — the terminal's pick (`useTermPick.tsx`) for a
 * view whose lines are not rows but blocks: a paragraph, a list item, a
 * heading, a quote, a code block. Long-press opens the same menu; in pick mode
 * a tap ticks the block under it (its link or button is not followed — the
 * tap is a pick now), and panning scrolls as ever.
 *
 * The tick is a data attribute set on the block itself, so it is drawn where
 * the words are and costs `TranscriptView` nothing. A block the reader
 * re-renders away keeps its text in the pick — it is still quoted — and the
 * bar counts it as out of view, like a terminal row that scrolled off.
 *
 * An ordered list's numbers are the browser's, not the text's, so they are put
 * back on ("4. …", `blockText`) — that number is what the answer sheet keys an
 * item by.
 *
 * An extension may add a line to the menu and a key to the bar
 * (`ReaderActionDef`). It gets the picked blocks as places in the turn's own
 * text (`readerAnchors.ts`), taken when the block was ticked, so one the reader
 * re-rendered away since is still handed over.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { track } from "../../usage";
import { showToast } from "../../toast";
import type { ReaderPick } from "../../sdk/types.ts";
import { readerActions } from "../extensionPoints.ts";
import { bindLongPress, PickBar, PickMenu, type MenuAt } from "./pickUi";
import { blockText, pickAt, pickList } from "./readerAnchors";

/** What counts as one line in the reader (`Markdown.tsx`'s block classes). */
const BLOCKS = ".tr-body .tr-p, .tr-body .tr-list > li, .tr-body .tr-h, .tr-body .tr-quote, .tr-body .tr-code";
const MARK = "tpick";

/** `at`: the same block as a place in an answer, null for one that is not in an answer's text. */
interface Pick { el: HTMLElement; text: string; at: ReaderPick | null }
const pickOf = (el: HTMLElement): Pick => ({ el, text: blockText(el), at: pickAt(el) });

/** `shown`: whether the reader is mounted — the ref is filled only then, and
 *  the listeners are bound to that element, so they rebind when it comes back. */
export function useReaderPick(wrapRef: RefObject<HTMLDivElement | null>, sessionId: string, shown: boolean): { chrome: ReactNode } {
  const [menu, setMenu] = useState<(MenuAt & { el: HTMLElement | null; at: ReaderPick | null }) | null>(null);
  const [picking, setPicking] = useState(false);
  const [picks, setPicks] = useState<Pick[]>([]);
  const pickingRef = useRef(false);
  pickingRef.current = picking;

  const clear = useCallback((ps: readonly Pick[]) => { for (const p of ps) delete p.el.dataset[MARK]; }, []);
  const stop = useCallback(() => { setPicking(false); setPicks((ps) => { clear(ps); return []; }); }, [clear]);
  const closeMenu = useCallback(() => setMenu(null), []);

  // Another session, or the reader going away: its blocks are not on screen.
  useEffect(() => { setMenu(null); stop(); }, [sessionId, shown, stop]);

  // The reader keeps still under a person who is choosing (`useReaderMark.ts`).
  const choosing = picking || !!menu;
  useEffect(() => {
    const el = wrapRef.current;
    if (!el || !choosing) return;
    el.dataset.choosing = "1";
    return () => { delete el.dataset.choosing; };
  }, [wrapRef, choosing]);

  // Long-press to open the menu (not while picking — a tap already picks).
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    return bindLongPress(el, (x, y, target) => {
      if (pickingRef.current) return;
      const el = target instanceof Element ? target : null;
      setMenu({ x, y, el: el?.closest<HTMLElement>(BLOCKS) ?? null, at: pickAt(el) });
    });
  }, [wrapRef, shown]);

  // In pick mode a tap on a block toggles it, and does nothing else.
  useEffect(() => {
    const el = wrapRef.current;
    if (!el || !picking) return;
    const onClick = (e: MouseEvent) => {
      const block = e.target instanceof Element ? e.target.closest<HTMLElement>(BLOCKS) : null;
      if (!block || !el.contains(block)) return;
      e.preventDefault();
      e.stopPropagation();
      setPicks((ps) => {
        if (ps.some((p) => p.el === block)) { delete block.dataset[MARK]; return ps.filter((p) => p.el !== block); }
        block.dataset[MARK] = "1";
        return [...ps, pickOf(block)];
      });
    };
    el.addEventListener("click", onClick, true);
    el.classList.add("tpick-reading");
    return () => { el.removeEventListener("click", onClick, true); el.classList.remove("tpick-reading"); };
  }, [wrapRef, picking, shown]);

  const startPicking = (block: HTMLElement | null) => {
    track("action:readpick.start");
    window.getSelection()?.removeAllRanges();
    setMenu(null);
    if (block) block.dataset[MARK] = "1";
    setPicks(block ? [pickOf(block)] : []);
    setPicking(true);
  };

  /** Document order for the blocks still on screen, then the gone ones. */
  const lines = (): string[] => {
    const live = picks.filter((p) => p.el.isConnected)
      .sort((a, b) => (a.el.compareDocumentPosition(b.el) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
    return [...live, ...picks.filter((p) => !p.el.isConnected)].map((p) => p.text);
  };
  const off = picks.filter((p) => !p.el.isConnected).length;

  // What extensions add: to the menu only over an answer's block, to the bar always, where a tap says what it could not use.
  const from = menu?.at ?? null;
  const menuExtra = from ? readerActions().map((a) => ({
    ...a, label: a.menuLabel,
    run: () => {
      track(`action:readpick.ext.${a.key}.from`);
      window.getSelection()?.removeAllRanges();
      setMenu(null);
      a.run({ sessionId, picks: [from], from: true });
    },
  })) : [];
  const barExtra = picking ? readerActions().map((a) => ({
    ...a, label: a.barLabel,
    run: () => {
      const chosen = pickList(picks.map((p) => p.at));
      if (!chosen.length) { showToast("none of these is from an answer: pick lines the agent wrote"); return; }
      track(`action:readpick.ext.${a.key}`);
      stop();
      a.run({ sessionId, picks: chosen, from: false });
    },
  })) : [];

  return {
    chrome: <>
      {menu && <PickMenu at={menu} onPick={() => startPicking(menu.el)} onCancel={closeMenu} extra={menuExtra} />}
      {picking && <PickBar count={picks.length} off={off} hint="tap paragraphs or list items to pick them" lines={lines} onStop={stop} extra={barExtra} />}
    </>,
  };
}
