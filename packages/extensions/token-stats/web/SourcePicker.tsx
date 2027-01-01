/**
 * The source picker: one chip per ledger, only when there is a second to pick. Hook-free — every
 * value is a render value of `TokenStatsBody`, which owns the ledger-tab state.
 */
import { Button } from "@waterplane/kit";
import { ALL_TAB, RUNNER_TAB, type SourceId } from "./constants.ts";
import { type GuestLedger } from "./guests.ts";
import { READING_TAB, type readingChips } from "./sourceWords.ts";

/**
 * Scrolls the source row so a lit chip is in sight. The row scrolls rather than wraps, so a tap that
 * opened the sheet on a source far down it (Copilot, past three Claude chips) lit a chip off the
 * right edge. A stable callback ref — no hook (the order is pinned) — runs when a chip BECOMES lit;
 * only the row moves, never the page.
 */
const revealChip = (el: HTMLButtonElement | null) => {
  const row = el?.parentElement;
  if (!el || !row) return;
  const l = el.offsetLeft - row.offsetLeft;
  if (l < row.scrollLeft || l + el.offsetWidth > row.scrollLeft + row.clientWidth) row.scrollLeft = Math.max(0, l - 16);
};

export function SourcePicker({ shown, chips, ledgerTabs, showRunner, runner, overview, extra, readingChip, view, setExtraId, setSource }: {
  shown: readonly GuestLedger[];
  chips: ReturnType<typeof readingChips>;
  ledgerTabs: readonly { id: string; label: string }[];
  showRunner: boolean;
  runner: boolean;
  overview: boolean;
  extra: { id: string; label: string } | null;
  readingChip: ReturnType<typeof readingChips>[number] | null;
  view: SourceId;
  setExtraId: (id: string | null) => void;
  setSource: (id: SourceId) => void;
}) {
  return (
    <div className="ts-filter ts-src" role="group" aria-label="ledger">
      <Button className={!extra && !overview && !runner && !readingChip && view === "claude" ? "active" : undefined}
        onClick={() => { setExtraId(null); setSource("claude"); }}>Claude Code</Button>
      {shown.map((g) => (
        <Button key={g.def.id} ref={!extra && !overview && !runner && !readingChip && view === g.def.id ? revealChip : undefined} className={!extra && !overview && !runner && !readingChip && view === g.def.id ? "active" : undefined}
          onClick={() => { setExtraId(null); setSource(g.def.id); }}>{g.def.label}</Button>
      ))}
      {chips.map((c) => (
        <Button key={c.source} ref={readingChip?.source === c.source ? revealChip : undefined} className={readingChip?.source === c.source ? "active" : undefined}
          onClick={() => setExtraId(READING_TAB + c.source)}>{c.label}</Button>
      ))}
      {ledgerTabs.map((t) => (
        <Button key={t.id} ref={extra?.id === t.id ? revealChip : undefined} className={extra?.id === t.id ? "active" : undefined}
          onClick={() => setExtraId(t.id)}>{t.label}</Button>
      ))}
      {showRunner && (
        <Button className={runner ? "active" : undefined} onClick={() => setExtraId(RUNNER_TAB)}>Local runner</Button>
      )}
      <Button className={overview ? "active" : undefined} onClick={() => setExtraId(ALL_TAB)}>All backends</Button>
    </div>
  );
}
