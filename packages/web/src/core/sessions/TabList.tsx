/**
 * **Every open session and pinned file, top to bottom**, in the strip's left-to-right order, uncut by its limit — the
 * strip made READABLE: the whole name wraps instead of ellipsizing, with the repo and the state in words under it. A tap
 * opens it exactly as the tab would; the × asks exactly as the tab's does.
 *
 * One component on two places: the list over any screen (`SessionTabsBar.tsx`, Ctrl+E and the tabs buttons), and the
 * start page's Sessions view (`page`), where the rows are part of a page that scrolls as a whole.
 *
 * **A filter above the list** (`filterStrip`: every typed word, anywhere in what the row says), and with it the
 * keyboard: ↑/↓ (or Ctrl+N/P, or Ctrl+E again) move a highlight, Return opens it, Esc closes. Over a screen the box
 * takes focus only where a keyboard is known — a fine pointer, a hardware key seen, or the Ctrl+E that opened it —
 * because focus on a touch phone is a soft keyboard over half the list nobody asked to type into. On the page it never
 * takes focus by itself, and the highlight is drawn only while the box has it: nobody chose a row by arriving there.
 *
 * **Chips cut it further** (`tabFilters.ts`): what a tab is doing, and a star, a flag, a fan-out or a pinned file.
 *
 * **On the page a row pulled right keeps only its repo**, right again brings every tab back (`repoCut.ts`); the box
 * above starts in that repo meanwhile. The bar over the rows says so, with a button that does the same. Pulled left, the
 * row is shown in Cockpit.
 */
import { memo, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import { CircleDot, FileText, Flag, List, Loader, Split, Star, X } from "lucide-react";
import { sessionOriginWords } from "@waterplane/shared";
import { askConfirm } from "../../Confirm";
import { dateFmt } from "../../dateFmt";
import { repoAccentStyle } from "../../format";
import { FilterBar, FilterChip, SearchBox } from "../../kit";
import { chipText } from "../../kit/chips";
import { useRepoColors } from "../../repoColors";
import { rowFactsOf } from "../../rowFacts";
import { useStore } from "../../sdk/store";
import type { TabMarkDef } from "../../sdk/types";
import { STATUS_LABEL } from "../../sessionFacts";
import {
  askTabAttach, askTabClose, askTabFile, fileTabKey, fileTabLabel, filterStrip, rowLabel, shownRepo, tabCloseAsk, useSessionTabs,
  type SessionTab, type StripTab, type TabsSnapshot,
} from "../../sessionTabs";
import { useHasKeyboard } from "../../ShortcutCard";
import { track } from "../../usage";
import { highlightAt, reanchor, stepHighlight } from "../../tabHighlight";
import { ExtBoundary } from "../ExtBoundary";
import { tabMarks } from "../extensionPoints";
import { usePref } from "../prefs";
import { repoCut, setRepoCut } from "./repoCut";
import { filterTabs, filterWords, tabChips, toggleFilter, type TabFilter } from "./tabFilters";
import { curvesDrawn, SessionParts } from "./SessionParts";
import { useRowPull } from "./useRowPull";
import { ViewGear } from "./ViewGear";

const NOTHING_OPEN = "Nothing is open. “New session” on a repo opens one, and it is listed here.";

const repoOfTab = (x: StripTab): string => (x.kind === "file" ? x.file.repo : x.tab.repo);
/** Where a name's last word starts: it stays with the marks behind it, so a star never stands on a line of its own.
 *  A last word too long to keep whole (a folder's name) breaks as before. */
const tailAt = (name: string): number => { const i = name.lastIndexOf(" ") + 1; return name.length - i > 16 ? name.length : i; };

/** The page's filter, kept while a session or a sheet covers it: coming back to every tab again loses the place. */
const pageFind: { query: string; picks: readonly TabFilter[] } = { query: "", picks: [] };

/** Memoised: on the start page its parent draws again with every message from the desktop, the list only with the tabs. */
export const TabList = memo(function TabList({ page = false, viaKey = false, onClose, onCockpit, none = NOTHING_OPEN }: {
  /** The start page's: the page scrolls, not the list. */
  page?: boolean;
  /** Opened by Ctrl+E: the box takes focus even where no keyboard was known yet. */
  viaKey?: boolean;
  /** Put the list away: a tab was opened, or Esc. Absent on the page. */
  onClose?: () => void;
  /** The page's: go to this session in Cockpit, a pinned file to its repo. One function for good, or the memo is lost. */
  onCockpit?: (repo: string, session: string | null) => void;
  /** What an empty list says; null = nothing yet (nobody has heard from the desktop). */
  none?: ReactNode;
}) {
  const s = useSessionTabs<TabsSnapshot>((x) => x);
  useRepoColors();
  const listId = useId();
  const fileOn = !!s.fileActive && s.files.some((f) => fileTabKey(f) === s.fileActive);
  const keyboard = useHasKeyboard();
  const [typing, setTyping] = useState(false);
  /** Is the keyboard's highlight in play? */
  const ring = !page || typing;
  const [query, setQuery] = useState(page ? pageFind.query : "");
  // What a person chose to see on a row (`tab-facts` in Settings), read at draw time.
  const factPicks = usePref("tabFacts");
  const now = Date.now();
  // A fork's row names the session it came from while that one is still a tab.
  const tabTitleOf = (id: string) => { for (const x of s.all) if (x.kind === "session" && x.tab.id === id) return x.tab.label; return undefined; };
  const oneRepo = useStore(repoCut), cut = page ? oneRepo : null;
  const pull = useRowPull(page ? onCockpit : undefined);
  const base = useMemo(() => (cut === null ? s.all : s.all.filter((x) => repoOfTab(x) === cut)), [s.all, cut]);
  // The chips stay as they were set, also once nothing is in that state: the bar and the empty line say so, and a list
  // that changed its own filter would move under the finger.
  const [picks, setPicks] = useState<readonly TabFilter[]>(page ? pageFind.picks : []);
  useEffect(() => { if (page) Object.assign(pageFind, { query, picks }); }, [page, query, picks]);
  const found = useMemo(() => filterStrip(base, query, (st) => STATUS_LABEL[st], factPicks.includes("prompts")), [base, query, factPicks]);
  const rows = useMemo(() => filterTabs(found, picks), [found, picks]);
  const chips = useMemo(() => tabChips(base, found, picks), [base, found, picks]);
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
  useEffect(() => { if (query || picks.length) { lastAt.current = 0; setHl(null); } }, [query, picks]);
  useEffect(() => {
    if (ring) listRef.current?.querySelector<HTMLElement>(`[data-i="${at}"]`)?.scrollIntoView({ block: "nearest" });
  }, [at, ring]);

  function open(x: StripTab) {
    onClose?.();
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
    // On the page there is nothing to close: Esc empties the box, and an empty one lets go of the keys.
    else if (e.key === "Escape") { e.preventDefault(); if (onClose) onClose(); else if (query) setQuery(""); else e.currentTarget.blur(); }
  }

  // From far down the list, the bar that says what is hidden comes on screen with the cut.
  const findRef = useRef<HTMLDivElement | null>(null), wasCut = useRef(cut);
  useEffect(() => {
    if (cut !== null && cut !== wasCut.current) findRef.current?.scrollIntoView({ block: "nearest" });
    wasCut.current = cut;
  }, [cut]);

  const hidden = s.all.length - rows.length;
  if (page && s.all.length === 0 && cut === null) return <>{none}</>;
  return (
    <>
      <div className={`stab-list-find${page ? " in-page" : ""}`} ref={findRef}>
        <SearchBox className="grow" value={query} placeholder="type to find a tab"
          autoFocus={!page && (viaKey || keyboard)} role="combobox" aria-expanded="true" aria-controls={listId}
          aria-activedescendant={ring && rows[at] ? `${listId}-${at}` : undefined}
          enterKeyHint="go" spellCheck={false} autoCapitalize="off" autoComplete="off"
          onFocus={() => setTyping(true)} onBlur={() => setTyping(false)}
          onChange={(e) => setQuery(e.target.value)} onKeyDown={onKey} />
        {page && <ViewGear view="sessions" />}
        {(viaKey || keyboard) && ring && <span className="stab-list-keys">↑ ↓ to choose · Return opens{page ? "" : " · Esc closes"}</span>}
      </div>
      {chips.length > 0 && (
        <div className="fchips stab-chips" role="group" aria-label="show only tabs that are">
          {chips.map((c) => (
            <FilterChip key={c.key} on={c.on} title={c.on ? `show the tabs that are not ${c.label} again` : `show only the ${c.count} ${c.label}`}
              onClick={() => { track(`action:tabs.filter.${c.key}`); setPicks(toggleFilter(picks, c.key)); }}>
              {c.key === "wait" && <CircleDot size={13} className="stab-chip-wait" aria-hidden />}{chipText(c.label, { count: c.count })}
            </FilterChip>
          ))}
        </div>
      )}
      {(hidden > 0 || cut !== null || picks.length > 0) && (
        <FilterBar clearLabel={page ? "clear filters" : undefined} onClear={() => { setQuery(""); setPicks([]); if (page) setRepoCut(null); }}>
          {rows.length} of {s.all.length}{cut === null ? "" : ` in ${shownRepo(cut)}`}{filterWords(picks)}{query.trim() ? `${picks.length ? " ·" : ""} match “${query.trim()}”` : ""}
        </FilterBar>
      )}
      <ul className={`stab-list${page ? " in-page" : ""}`} id={listId} role="listbox" ref={listRef} {...pull}>
        {s.all.length === 0 && cut === null && <li className="stab-list-none">{none}</li>}
        {rows.length === 0 && (s.all.length > 0 || cut !== null) && <li className="stab-list-none">No open tab{cut === null ? "" : ` in ${shownRepo(cut)}`}{filterWords(picks)}{query.trim() ? `${picks.length ? " ·" : ""} matches “${query.trim()}”` : ""}.</li>}
        {rows.map((x, i) => {
          const sel = ring && i === at ? " sel" : "";
          const on = isOn(x) ? " on" : "";
          const common = { "data-i": i, "data-repo": page ? repoOfTab(x) : undefined, "data-tab": page && x.kind === "session" ? x.tab.id : undefined, id: `${listId}-${i}`, role: "option", "aria-selected": ring && i === at, onClick: () => open(x) };
          if (x.kind === "file") {
            const f = x.file;
            return (
              <li key={fileTabKey(f)} {...common} className={`stab-row stab-file${on}${sel}`} style={repoAccentStyle(f.repo)}>
                <span className="stab-bar" aria-hidden="true" />
                <span className="stab-row-text">
                  <span className="stab-row-label">{fileTabLabel(f.path)}</span>
                  <span className="stab-row-sub"><FileText size={13} className="stab-fico" aria-hidden="true" />{f.repo ? shownRepo(f.repo) : "file"} · pinned file · {f.path}</span>
                </span>
              </li>
            );
          }
          const t = x.tab, name = rowLabel(t), cut = tailAt(name), idle = t.status === "done";
          // The curves end in the same total.
          const spent = factPicks.includes("curves") && curvesDrawn(t.contextSpark) ? undefined : t.spent;
          return (
            <li key={t.id} {...common} className={`stab-row${on}${sel}`} data-state={t.status} style={repoAccentStyle(t.repo)}>
              <span className="stab-bar" aria-hidden="true" />
              <span className="stab-row-text">
                <span className="stab-row-label">
                  {name.slice(0, cut)}<span className="stab-tail">{name.slice(cut)}{" "}
                  {t.fanout && <span className={`stab-kind${t.fanout.tag === "fan-out lead" ? " lead" : ""}`} title={sessionOriginWords(t.origin)?.title}><Split size={12} aria-hidden="true" /> {t.fanout.tag}</span>}
                  {t.starred && <span className="stab-tag starred" role="img" aria-label="starred"><Star size={13} fill="currentColor" /></span>}
                  {t.flagBy && <span className={`stab-tag fu-${t.flagBy}`} role="img" aria-label="flagged for follow up"><Flag size={13} fill="currentColor" /></span>}
                  <TabMarks sessionId={t.id} size={13} /></span>
                </span>
                <span className="stab-row-foot"><span className="stab-row-sub">
                  {/* Idle is most rows, so it has no mark; any other state leads the line with its own. */}
                  {!idle && <>{t.status === "coding"
                    ? <Loader size={13} className="spin stab-spin" aria-hidden="true" />
                    : <span className="stab-led" aria-hidden="true" />}{STATUS_LABEL[t.status]}</>}
                  {/* The name already is the repo on most fan-out rows; the label above says how it was opened. */}
                  {t.fanout && t.label === shownRepo(t.repo) ? "" : `${idle ? "" : " · "}${shownRepo(t.repo)}${idle ? " · " : ""}`}{idle && STATUS_LABEL[t.status]}
                  {rowFactsOf(t, factPicks, now, dateFmt(), tabTitleOf).filter((f) => !(f.key === "origin" && t.origin?.kind === "fanout")).map((f) => <span key={f.key} className="stab-row-fact" title={f.title}> · {f.text}</span>)}
                  {t.fanout?.asked && !t.label.includes(t.fanout.asked.slice(0, 20)) && <span className="stab-row-fact"> · {t.fanout.asked}</span>}
                </span>
              {(spent || t.turns != null) && (
                <span className="stab-row-nums">
                  {spent && <span aria-label={`cost so far ${spent}`}>{spent}</span>}
                  {t.turns != null && <span className="stab-row-turns" aria-label={`${t.turns} turn${t.turns === 1 ? "" : "s"} logged so far`}><List size={12} aria-hidden="true" />{t.turns}</span>}
                </span>
              )}</span>
                <SessionParts s={t} name={t.label} picks={factPicks} before={onClose} />
              </span>
              <button className="stab-x" aria-label={`close ${t.label}`} title="close this session"
                onClick={(e) => { e.stopPropagation(); void close(t); }}>
                <X size={18} />
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
});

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
export function TabMarks({ sessionId, size }: { sessionId: string; size: number }) {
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
