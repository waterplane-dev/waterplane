import { highlightAt, reanchor, stepHighlight } from "./tabHighlight";
import { FileText, Flag, Layers, List, Loader, Split, Star, X } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { useBackStep } from "./backStep";
import { askConfirm } from "./Confirm";
import { repoAccentStyle } from "./format";
import { useRepoColors } from "./repoColors";
import { STATUS_LABEL } from "./sessionFacts";
import { FilterBar, SearchBox } from "./kit";
import { useHasKeyboard } from "./ShortcutCard";
import { registerShortcut } from "./shortcuts";
import {
  askTabAttach, askTabClose, askTabFile, filterStrip, tabsListInBar, isTabsListPress, fileTabKey, fileTabLabel, setFilePinned, shownRepo, tabCloseAsk, tabStripHeight, useSessionTabs,
  type FileTab, type SessionTab, type StripTab, type TabsSnapshot, rowLabel,
} from "./sessionTabs";
import { sessionOriginWords } from "@waterplane/shared";
import { Sheet } from "./Sheet";
import { StripsGear } from "./StripsGear";
import { Logo } from "./core/Logo";
import { AttentionChip } from "./core/launcher/AttentionChip";
import { ExtBoundary } from "./core/ExtBoundary";
import { tabMarks } from "./core/extensionPoints";
import type { TabMarkDef } from "./sdk/types";
import { useWide } from "./core/layout/layout";
import { usePref } from "./core/prefs";
import { dateFmt } from "./dateFmt";
import { rowFactsOf } from "./rowFacts";
import { showToast } from "./toast";
import { track } from "./usage";
import { createStore, useStore } from "./sdk/store";

/**
 * **The session-tab strip** — the third always-on bar, under the connection
 * strip and the local-runner one, and their shape for their reason: `App`
 * returns early once per overlay, so a layer that must be on every screen is
 * mounted beside it in `main.tsx` and talks to it through `sessionTabs.ts`.
 *
 * What it answers is the one question the launcher makes you work for: *what
 * else do I have open, and can I get back to it without leaving this screen?*
 * Everywhere else in this app sessions are a COLUMN grouped by repo — correct
 * for surveying twenty of them, three gestures deep when you are bouncing
 * between two.
 *
 * **The colour is the repo's own** (`format.ts`'s `repoHue`, the same ring and
 * the same pinned answers the launcher headers and every row stripe use),
 * because at three tabs across a phone the label is ~10 characters and the
 * colour is doing most of the identifying. It is a TINT under `--fg` text
 * rather than coloured text: a repo-hued label on a repo-hued ground is the one
 * combination the palette cannot keep readable at 4.5:1 for all 360 hues, and
 * `theme.test.mjs` sweeps the circle for exactly that reason.
 *
 * **The tint is the launcher's own token** (`--repo-fill`, an alpha over
 * whatever is underneath) and the strip's ground is `--bg`, which is the list's
 * ground — so a tab and that repo's group header are not merely the same hue,
 * they are the same colour. They used to be two mixes with two numbers
 * (`--tab-veil` against `--repo-veil`) over two different surfaces, tuned apart
 * and drifting apart, which is what "the colours nearly match" was.
 *
 * Light mode fills HARDER than dark (`--repo-veil-on`), because the same
 * fraction over white washes out to grey while over near-black it is already
 * plain; the WASH stays where it shipped, since that one sits behind text of
 * its own hue on the group header.
 *
 * **The shape says which tab is the front one.** Rounded at the top only,
 * standing on the strip as a rail; the open one is three pixels taller and
 * capped in its own hue. Height rather than brightness alone, because
 * "brightest" is also what a repo with a vivid hue looks like — a selected
 * state that reads as "this tab has a loud colour" is not a selected state.
 *
 * **How many are DRAWN is a second setting, and that one is a limit**
 * (`tabsLimit`, default 10): what it cuts is counted at the strip's end.
 *
 * **How many fit is a setting, and it is not a limit.** `count` is the
 * narrowest a tab gets — `1/N` of the strip, so N of them fill it exactly;
 * everything past N is still there and still reachable — the strip scrolls
 * sideways, and the active tab is scrolled into view when it changes, so a tab
 * opened from the launcher is never off-screen on arrival. With fewer than N
 * open a tab is as wide as its NAME (`.stab`): a fixed `1/N` cut a four-word
 * label off beside an empty half strip, which is the one thing the room was
 * for.
 *
 * **The × asks.** Closing a session ends a running CLI process, which is not
 * something a thumb may do by brushing a 20 px target beside the label it was
 * aiming for — so it goes through `askConfirm` (never `window.confirm`: a
 * native modal blocks the WebView's event loop) and the question names the
 * session and says the conversation is kept.
 *
 * **What each tab is DOING is the launcher's own answer**, not a reading of its
 * own: `sessionFacts.tsx`'s `sessionStatus()` and the five buckets the row
 * badge, the repo roll-up and the status filter already share, wearing the same
 * five colours those badges wear (`--accent` working, `--dead` waiting on you,
 * `--limit` at the limit, `--muted` idle, `--dead` exited). The strip used to
 * hold two booleans of its own, so a session blocked on a question looked
 * exactly like one with nothing left to do.
 *
 * **A running turn SPINS.** The glyph slot carries a dot for the four states
 * that are not going anywhere and the launcher's own `Loader` for the one that
 * is — the same icon `statusPill` puts beside the word *coding*, so the strip
 * and the row say "working" in the same picture. This bar is 34 px of every
 * screen, which is the argument that kept it a static dot: a green dot is a
 * colour among four other colours and reads as a state, not as motion, and
 * "is it still going?" was a question a person answered by leaving the screen.
 * It spins only while a turn actually runs, on the tabs that are actually
 * running one, and `prefers-reduced-motion` stops it dead without taking the
 * mark away — the icon is a different SHAPE from the dot, not only a different
 * behaviour, which is what makes the still version still say something.
 *
 * **Pinned files ride the same strip** (`FileTab`, pinned from the file
 * viewer's header), sorted in among the sessions by the same order
 * (`mergeStrip`) and marked as files: a file icon where a
 * session's state mark goes, a dashed edge where a session's is solid. While
 * one is on screen IT is the front tab, not the session under the viewer.
 *
 * **The list button** at the far left opens the same tabs, in the same order,
 * as a vertical list (`TabsList`): at ~10 characters a tab the strip is for
 * the colour, the list is for READING — whole names, the repo and the state
 * in words, and everything the limit cut from the strip. It sits OUTSIDE the
 * scroller (fixed, the strip padded clear of it), so it never scrolls away and
 * never collides with the strip's sticky scroll cues. It is drawn as a neutral
 * TAB on the strip's baseline with the number of open tabs — a bare list glyph
 * there read as a second burger right above the header's own.
 *
 * **Ctrl+E opens the same list from anywhere** (VS Code's quick open), with a
 * filter box and ↑/↓/Return — and works with the strip switched OFF, so the
 * list and the chord live on `SessionTabsBar`, not on the strip.
 *
 * It renders NOTHING with no sessions and no pins: a strip that is permanently empty is
 * furniture, and the height it publishes goes to zero with it so no screen pads
 * itself clear of a bar that is not there.
 */
export function SessionTabsBar() {
  const enabled = useSessionTabs((s) => s.enabled);
  const any = useSessionTabs((s) => s.tabs.length > 0 || s.files.length > 0);
  const h = tabStripHeight(enabled, any);
  const show = h > 0;

  // The strip's height, published once for every screen to pad itself clear of
  // — `.screen` and `.sheet` add it to their top padding, exactly as they do
  // for the two strips above. A variable rather than a per-screen component, so
  // a sheet written next year clears it without being told.
  useEffect(() => {
    document.documentElement.style.setProperty("--ui-tabs-h", `${h}px`);
    return () => { document.documentElement.style.removeProperty("--ui-tabs-h"); };
  }, [h]);

  // A module store, not local state: the list button may sit in the machine
  // strip (`LocalRtBar`, `TabsListButton`) while this strip is switched off.
  const listOpen = useStore(listOpenStore);
  const setListOpen = (v: boolean | ((o: boolean) => boolean)) => listOpenStore.set(v);
  useBackStep(listOpen, () => setListOpen(false));
  // How the list was opened (a keyboard press focuses its filter even where no
  // keyboard was known yet).
  const viaKey = useStore(viaKeyStore);
  const setViaKey = (v: boolean) => viaKeyStore.set(v);
  const anyRef = useRef(any);
  anyRef.current = any;
  // The last tab closed under the open list: shut it, or its Back step stays.
  useEffect(() => { if (!any) setListOpen(false); }, [any]);
  const openRef = useRef(listOpen);
  openRef.current = listOpen;

  // Ctrl+E from anywhere, VS Code's quick open. Capture phase on `window`, so
  // a focused xterm or compose box does not take the press first (the CLI's
  // own ^E, end of line, is the price — the same trade VS Code's terminal
  // makes). Stands down while an in-app dialog (a close confirm) owns the keys,
  // and with nothing open at all. Lives HERE, not in the strip: the strip can
  // be switched off in Settings, and the chord still finds a tab.
  useEffect(() => {
    const free = () => anyRef.current && !document.querySelector(DIALOGS);
    const onKey = (e: KeyboardEvent) => {
      if (!isTabsListPress(e) || !free()) return;
      e.preventDefault();
      e.stopPropagation();
      // A second press closes it again: the chord is a toggle.
      if (openRef.current) { setListOpen(false); return; }
      setViaKey(true);
      setListOpen(true);
    };
    window.addEventListener("keydown", onKey, true);
    const off = registerShortcut({
      id: "tabs.list", mods: ["ctrl"], key: "E",
      what: () => (openRef.current ? "close the tab list" : "find an open tab"),
      when: free,
    });
    return () => { window.removeEventListener("keydown", onKey, true); off(); };
  }, []);

  return (
    <>
      {show && <Strip listOpen={listOpen} onList={toggleTabsList} />}
      {listOpen && <ListLayer viaKey={viaKey} onClose={() => setListOpen(false)} />}
    </>
  );
}

const listOpenStore = createStore(false);
const viaKeyStore = createStore(false);
function toggleTabsList(): void { viaKeyStore.set(false); listOpenStore.set((o) => !o); }

/**
 * The "all open tabs" button, drawn by the machine strip (`LocalRtBar`) while
 * the tab strip is switched off — the default at phone width. The SAME list,
 * the same count as the strip's own button; absent with nothing open.
 */
export function TabsListButton() {
  const enabled = useSessionTabs((s) => s.enabled);
  const n = useSessionTabs((s) => s.all.length);
  const open = useStore(listOpenStore);
  if (!tabsListInBar(enabled, n > 0)) return null;
  return (
    <button className="lrt-tabs" aria-label="list all open tabs" title="all open tabs as a list"
      aria-expanded={open} onClick={(e) => { e.stopPropagation(); toggleTabsList(); }}>
      <Layers size={11} aria-hidden="true" />
      <span className="lrt-tabs-n">{n}</span>
    </button>
  );
}

/**
 * The home menu's line for the same list — the way to it with every line at the
 * top switched off. Absent with nothing open (the list would shut at once). The
 * count is every open tab, and the list opens on exactly those.
 */
export function TabsMenuItem({ size, onOpen }: { size: number; onOpen: () => void }) {
  const n = useSessionTabs((s) => s.all.length);
  if (n === 0) return null;
  return (
    <button className="more-act" title="open tabs — every open session and pinned file, as a list you can filter"
      onClick={() => { onOpen(); viaKeyStore.set(false); listOpenStore.set(true); }}>
      <Layers size={size} />Open tabs · {n}
    </button>
  );
}

/**
 * The launcher's logo, as the way to the same list at phone width: the mark is the first thing a
 * person taps, and the count in the machine strip did not look like a button. The count on it is
 * that button's own, drawn small on its bottom edge, and the card behind comes and goes with it: without
 * a number it reads as a broken edge. With nothing open there is none, and the list says
 * so. On a wide window the tab strip's button is right there, so the mark stays a mark.
 */
export function TabsLogo({ size, label }: { size: number; label?: string }) {
  const n = useSessionTabs((s) => s.all.length);
  const open = useStore(listOpenStore);
  const counted = usePref("logoCount");
  if (useWide()) return <Logo size={size} label={label} />;
  return (
    <button className={`logo-tabs${counted && n > 1 ? " many" : ""}`} data-hint="tabs.logo" aria-expanded={open}
      aria-label={`open tabs, ${n}`} title="open tabs — every open session and pinned file, as a list you can filter"
      onClick={() => { track("action:nav.logoTabs"); viaKeyStore.set(false); listOpenStore.set(true); }}>
      <Logo size={size} label="" />
      {counted && n > 0 && <span className="logo-tabs-n" aria-hidden="true">{n}</span>}
    </button>
  );
}

/** True while the machine strip must stay up to hold the list button. */
export function useTabsButtonInBar(): boolean {
  return useSessionTabs((s) => tabsListInBar(s.enabled, s.all.length > 0));
}

/** What already owns the keyboard: an in-app dialog (`primaryKey.ts`'s set). */
const DIALOGS = ".bl-modal-backdrop, [role=dialog][aria-modal=true]";

function Strip({ listOpen, onList }: { listOpen: boolean; onList: () => void }) {
  const s = useSessionTabs<TabsSnapshot>((x) => x);
  // Subscribed for the RE-RENDER, not the value: the hue itself is read inside
  // `repoAccentStyle` off `format.ts`'s module state. This strip is mounted
  // beside `App` and does not re-render when its settings do, so without this a
  // palette change repainted the launcher and left the tabs on the old colours
  // until the next session list arrived.
  useRepoColors();
  const ref = useRef<HTMLDivElement | null>(null);
  const fileOn = !!s.fileActive && s.files.some((f) => fileTabKey(f) === s.fileActive);

  // Keep the open session on screen. A tab opened from the launcher, or the
  // eleventh one in the order, is otherwise scrolled past the right edge on
  // arrival — the strip would then be saying nothing about the session you are
  // actually looking at.
  //
  // With NO open session (the launcher, a sheet over it) the strip goes back to
  // its left edge. Nothing else ever resets it, so after the APK's restart into
  // a new bundle the launcher came back with the strip parked mid-way — tabs
  // cut at both edges and the first ones, the ones you were looking at, gone.
  useEffect(() => {
    const strip = ref.current;
    if (!strip) return;
    const el = s.activeId || s.fileActive ? strip.querySelector<HTMLElement>(".stab.on") : null;
    if (el) el.scrollIntoView({ block: "nearest", inline: "nearest" });
    else strip.scrollLeft = 0;
  }, [s.activeId, s.fileActive, s.order, s.strip.length]);

  // The list button grows with its count (215 open is real), and the strip is
  // padded clear of whatever width that is — one number, set on both.
  const allW = { ["--stab-all-w" as string]: `${38 + 7 * String(s.all.length).length}px` };
  return (
    <>
    <button className="stab-all" aria-label="list all open tabs" title="all open tabs as a list" style={allW}
      aria-expanded={listOpen} onClick={onList}>
      <Layers size={14} aria-hidden="true" />
      <span className="stab-all-n">{s.all.length}</span>
    </button>
    <div className="sess-tabs" ref={ref} role="tablist" aria-label="open sessions"
      style={{ ...allW, ["--stab-n" as string]: String(s.count) }}>
      {/* A pinned file on screen is the front tab; the session under the
          viewer is not, or two tabs would both claim to be the one you see. */}
      {s.strip.map((x) => x.kind === "session"
        ? <Tab key={x.tab.id} t={x.tab} active={!fileOn && x.tab.id === s.activeId} />
        : <FileTabView key={fileTabKey(x.file)} f={x.file} active={fileTabKey(x.file) === s.fileActive} />)}
      {/* What the limit cut, said rather than dropped. Words, not a control:
          every one of them is in the launcher, and a count that opened the
          unfiltered list would break the count-is-a-filter rule. */}
      {s.hidden > 0 && (
        <span className="stab-more" title={`${s.hidden} more open — see the launcher, or raise “most tabs shown” in Settings`}>
          +{s.hidden}
        </span>
      )}
    </div>
    </>
  );
}

/** The list with its own subscription — it opens with the strip off too. */
function ListLayer(p: { viaKey: boolean; onClose: () => void }) {
  const s = useSessionTabs<TabsSnapshot>((x) => x);
  useRepoColors();
  const fileOn = !!s.fileActive && s.files.some((f) => fileTabKey(f) === s.fileActive);
  return <TabsList s={s} fileOn={fileOn} {...p} />;
}

/**
 * Every open tab, top to bottom in the strip's left-to-right order, uncut by
 * the limit — the strip made READABLE: the whole name wraps instead of
 * ellipsizing, with the repo and the state in words under it. A tap opens it
 * exactly as the tab would; the × asks exactly as the tab's does.
 *
 * **A filter above the list** (`filterStrip`: every typed word, anywhere in
 * what the row says), and with it the keyboard: ↑/↓ (or Ctrl+N/P, or Ctrl+E
 * again) move a highlight, Return opens it, Esc closes. The box takes focus
 * only where a keyboard is known — a fine pointer, a hardware key seen, or the
 * Ctrl+E that opened it — because focus on a touch phone is a soft keyboard
 * over half the list nobody asked to type into.
 */
function TabsList({ s, fileOn, viaKey, onClose }: {
  s: TabsSnapshot; fileOn: boolean; viaKey: boolean; onClose: () => void;
}) {
  const keyboard = useHasKeyboard();
  const [query, setQuery] = useState("");
  // The facts a person added to a row in Settings (`tab-facts`), read at draw time.
  const factPicks = usePref("tabFacts");
  const now = Date.now();
  // A fork's row names the session it came from while that one is still a tab.
  const tabTitleOf = (id: string) => { for (const x of s.all) if (x.kind === "session" && x.tab.id === id) return x.tab.label; return undefined; };
  // The launcher's "N waiting" chip, here as this list's filter: the count is
  // the tabs whose session waits on a box, and a tap shows exactly those. Off
  // by itself once none waits, so it never leaves an empty list behind.
  const waitN = s.all.filter((x) => x.kind === "session" && x.tab.status === "wait").length;
  const [waitPick, setWaitOnly] = useState(false);
  const waitOnly = waitPick && waitN > 0;
  const rows = useMemo(() => {
    const hit = filterStrip(s.all, query, (st) => STATUS_LABEL[st]);
    return waitOnly ? hit.filter((x) => x.kind === "session" && x.tab.status === "wait") : hit;
  }, [s.all, query, waitOnly]);
  const isOn = (x: StripTab) => x.kind === "file" ? fileTabKey(x.file) === s.fileActive : !fileOn && x.tab.id === s.activeId;
  // The highlight starts on the tab you are on, so the first ↓ is "the next one".
  const rowKey = (x: StripTab) => x.kind === "file" ? fileTabKey(x.file) : x.tab.id;
  const [hl, setHl] = useState<string | null>(() => { const x = s.all.find(isOn); return x ? rowKey(x) : null; });
  const lastAt = useRef(0);
  const keys = rows.map(rowKey);
  const at = highlightAt(keys, hl, lastAt.current);
  // Written on commit, not in render: a render React throws away must not move it.
  useLayoutEffect(() => { lastAt.current = Math.max(0, at); });
  // The highlighted tab closed: the row now drawn becomes the identity.
  useLayoutEffect(() => { const k = reanchor(keys, hl, lastAt.current); if (k !== hl) setHl(k); });
  const listRef = useRef<HTMLUListElement | null>(null);

  const step = (d: number) => setHl(stepHighlight(keys, hl, lastAt.current, d));
  useEffect(() => { if (query || waitOnly) { lastAt.current = 0; setHl(null); } }, [query, waitOnly]);
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-i="${at}"]`)?.scrollIntoView({ block: "nearest" });
  }, [at]);

  function open(x: StripTab) {
    onClose();
    if (x.kind === "file") askTabFile(x.file); else askTabAttach(x.tab.id);
  }
  async function close(t: SessionTab) {
    const ask = tabCloseAsk(t.label, t.status !== "exited");
    if (await askConfirm(ask)) askTabClose(t.id);
  }
  function onKey(e: ReactKeyboardEvent<HTMLInputElement>) {
    if (e.nativeEvent.isComposing) return;
    const ctrl = e.ctrlKey && !e.metaKey && !e.altKey;
    const k = e.key.toLowerCase();
    if (e.key === "ArrowDown" || (ctrl && k === "n")) { e.preventDefault(); step(1); }
    else if (e.key === "ArrowUp" || (ctrl && k === "p")) { e.preventDefault(); step(-1); }
    else if (e.key === "Enter") { e.preventDefault(); const r = rows[at]; if (r) open(r); }
    // preventDefault: the wide layout's Esc (`escape.ts`) steps Back unless
    // the press was already answered — this close IS that Back.
    else if (e.key === "Escape") { e.preventDefault(); onClose(); }
  }

  const hidden = s.all.length - rows.length;
  return (
    <div className="stab-list-layer">
      <Sheet title={`open tabs · ${s.all.length}`} onClose={onClose} actions={<StripsGear before={onClose} />}>
        <div className="stab-list-find">
          <SearchBox className="grow" value={query} placeholder="type to find a tab"
            autoFocus={viaKey || keyboard} role="combobox" aria-expanded="true" aria-controls="stab-list"
            aria-activedescendant={rows[at] ? `stab-row-${at}` : undefined}
            enterKeyHint="go" spellCheck={false} autoCapitalize="off" autoComplete="off"
            onChange={(e) => setQuery(e.target.value)} onKeyDown={onKey} />
          {waitN > 0 && (
            <div className="stab-list-chips">
              <AttentionChip kind="wait" n={waitN} scope={waitN === 1 ? "open tab" : "open tabs"} on={waitOnly}
                onClick={() => setWaitOnly(!waitOnly)} />
            </div>
          )}
          {(viaKey || keyboard) && <span className="stab-list-keys">↑ ↓ to choose · Return opens · Esc closes</span>}
        </div>
        {hidden > 0 && (
          <FilterBar onClear={() => { setQuery(""); setWaitOnly(false); }}>
            {rows.length} of {s.all.length}{waitOnly ? " waiting for your answer" : ""}{query.trim() ? `${waitOnly ? " and" : ""} match “${query.trim()}”` : ""}
          </FilterBar>
        )}
        <ul className="stab-list" id="stab-list" role="listbox" ref={listRef}>
          {s.all.length === 0 && <li className="stab-list-none">Nothing is open. “New session” on a repo opens one, and it is listed here.</li>}
          {rows.length === 0 && s.all.length > 0 && <li className="stab-list-none">No open tab{waitOnly ? " waiting for your answer" : ""} matches “{query.trim()}”.</li>}
          {rows.map((x, i) => {
            const sel = i === at ? " sel" : "";
            const on = isOn(x) ? " on" : "";
            const common = { "data-i": i, id: `stab-row-${i}`, role: "option", "aria-selected": i === at, onClick: () => open(x) };
            if (x.kind === "file") {
              const f = x.file;
              return (
                <li key={fileTabKey(f)} {...common} className={`stab-row stab-file${on}${sel}`} style={repoAccentStyle(f.repo)}>
                  <FileText size={16} className="stab-fico" aria-hidden="true" />
                  <span className="stab-row-text">
                    <span className="stab-row-label">{fileTabLabel(f.path)}</span>
                    <span className="stab-row-sub">{f.repo ? shownRepo(f.repo) : "file"} · pinned file · {f.path}</span>
                  </span>
                </li>
              );
            }
            const t = x.tab;
            return (
              <li key={t.id} {...common} className={`stab-row${on}${sel}`} data-state={t.status} style={repoAccentStyle(t.repo)}>
                {t.status === "coding"
                  ? <Loader size={16} className="spin stab-spin" aria-hidden="true" />
                  : <span className="stab-led" aria-hidden="true" />}
                <span className="stab-row-text">
                  <span className="stab-row-label">
                    {rowLabel(t)}{" "}
                    {t.fanout && <span className={`stab-kind${t.fanout.tag === "fan-out lead" ? " lead" : ""}`} title={sessionOriginWords(t.origin)?.title}><Split size={12} aria-hidden="true" /> {t.fanout.tag}</span>}
                    {t.starred && <span className="stab-tag starred" role="img" aria-label="starred"><Star size={13} fill="currentColor" /></span>}
                    {t.flagBy && <span className={`stab-tag fu-${t.flagBy}`} role="img" aria-label="flagged for follow up"><Flag size={13} fill="currentColor" /></span>}
                    <TabMarks sessionId={t.id} size={13} />
                  </span>
                  <span className="stab-row-sub">
                    {/* The name already is the repo on most fan-out rows; the label above says how it was opened. */}
                    {t.fanout && t.label === shownRepo(t.repo) ? "" : `${shownRepo(t.repo)} · `}{STATUS_LABEL[t.status]}
                    {rowFactsOf(t, factPicks, now, dateFmt(), tabTitleOf).filter((f) => !(f.key === "origin" && t.origin?.kind === "fanout")).map((f) => <span key={f.key} className="stab-row-fact" title={f.title}> · {f.text}</span>)}
                    {t.fanout?.asked && !t.label.includes(t.fanout.asked.slice(0, 20)) && <span className="stab-row-fact"> · {t.fanout.asked}</span>}
                  </span>
                </span>
                {(t.spent || t.turns != null) && (
                  <span className="stab-row-nums">
                    {t.spent && <span aria-label={`cost so far ${t.spent}`}>{t.spent}</span>}
                    {t.turns != null && <span className="stab-row-turns" aria-label={`${t.turns} turn${t.turns === 1 ? "" : "s"} logged so far`}><List size={12} aria-hidden="true" />{t.turns}</span>}
                  </span>
                )}
                <button className="stab-x" aria-label={`close ${t.label}`} title="close this session"
                  onClick={(e) => { e.stopPropagation(); void close(t); }}>
                  <X size={18} />
                </button>
              </li>
            );
          })}
        </ul>
      </Sheet>
    </div>
  );
}

function TabMark({ d, sessionId, size }: { d: TabMarkDef; sessionId: string; size: number }) {
  const m = d.useMark(sessionId);
  if (!m) return null;
  // Its words ride the label for a screen reader; `title` is for a desktop pointer only.
  return <span className="stab-mark" role="img" aria-label={m.title} title={m.title}><d.icon size={size} /></span>;
}

/**
 * What an extension says this session waits on (`TabMarkDef`, the vault's asks): a glyph beside the
 * label, never a control — the tab's tap opens the session, whose header has the counted key.
 */
function TabMarks({ sessionId, size }: { sessionId: string; size: number }) {
  const ms = tabMarks();
  if (!ms.length) return null;
  return (
    <>
      {ms.map((x) => (
        <ExtBoundary key={x.key} feature={x.feature} what="its mark on a session tab">
          <TabMark d={x.d} sessionId={sessionId} size={size} />
        </ExtBoundary>
      ))}
    </>
  );
}

/**
 * One tab. The state words in the title are `STATUS_LABEL`'s — the same ones
 * the launcher's filter chips use — so a tab and the badge it stands for never
 * describe one session in two vocabularies.
 */
function Tab({ t, active }: { t: SessionTab; active: boolean }) {
  async function close(e: React.MouseEvent) {
    // The × sits inside the tab's own tap target, so the stop is what keeps a
    // close from also attaching the session it is closing.
    e.stopPropagation();
    const ask = tabCloseAsk(t.label, t.status !== "exited");
    if (await askConfirm(ask)) askTabClose(t.id);
  }
  return (
    <div
      className={`stab${active ? " on" : ""}`}
      data-state={t.status}
      style={repoAccentStyle(t.repo)}
      role="tab"
      aria-selected={active}
      data-hint="session.tabs"
      title={`${t.label} — ${shownRepo(t.repo)} · ${STATUS_LABEL[t.status]}`}
      onClick={() => askTabAttach(t.id)}
    >
      {/* One glyph slot, five states. The spinner is the launcher badge's own
          icon and only a turn that is actually running gets it; everything
          else is a dot in that state's colour. */}
      {t.status === "coding"
        ? <Loader size={11} className="spin stab-spin" aria-hidden="true" />
        : <span className="stab-led" aria-hidden="true" />}
      <span className="stab-label">{t.label}</span>
      <TabMarks sessionId={t.id} size={11} />
      <button className="stab-x" aria-label={`close ${t.label}`} title="close this session" onClick={close}>
        <X size={12} />
      </button>
    </div>
  );
}

/**
 * One pinned file. A tap opens the viewer on it; the × unpins WITHOUT asking —
 * nothing ends and nothing is lost (the file is where it was) — and the toast
 * names the way back, because a tab that vanishes must say where it went.
 */
function FileTabView({ f, active }: { f: FileTab; active: boolean }) {
  const label = fileTabLabel(f.path);
  function unpin(e: React.MouseEvent) {
    e.stopPropagation();
    setFilePinned(f, false);
    showToast(`unpinned ${label} — pin it again from the file's header`);
  }
  return (
    <div
      className={`stab stab-file${active ? " on" : ""}`}
      style={repoAccentStyle(f.repo)}
      role="tab"
      aria-selected={active}
      data-hint="session.tabs"
      title={`${f.path} — ${f.repo ? shownRepo(f.repo) : "file"} · pinned file`}
      onClick={() => askTabFile(f)}
    >
      <FileText size={11} className="stab-fico" aria-hidden="true" />
      <span className="stab-label">{label}</span>
      <button className="stab-x" aria-label={`unpin ${label}`} title="unpin this file" onClick={unpin}>
        <X size={12} />
      </button>
    </div>
  );
}
