/** The Details row, while editing an item: its one name, its kind, what it costs and what it is worth. Closed, it says what is set. */
import { ChevronDown, ChevronRight } from "lucide-react";
import { categoryLabel, ITEM_CATEGORIES, ITEM_VALUES, MAX_ESTIMATE_CHARS, MAX_HEADLINE_CHARS } from "@waterplane/shared";
import { Hint } from "../kit/Hint";
import { detailsWords, nameHint } from "../sendIntent";
import type { SendSheetModel } from "./useSendSheet";

/** One of a few words, or none: a second tap on the chosen one takes it off. */
function Pick<T extends string>({ head, of, value, word, onChange }: {
  head: string; of: readonly T[]; value: T | ""; word: (v: T) => string; onChange: (v: T | "") => void;
}) {
  return (
    <>
      <div className="section section-head"><span>{head}</span></div>
      <div className="sched-days" role="group" aria-label={head}>
        {of.map((v) => (
          <button key={v} className={`row-chip${v === value ? " on" : ""}`} aria-pressed={v === value} onClick={() => onChange(v === value ? "" : v)}>{word(v)}</button>
        ))}
      </div>
    </>
  );
}

export function DetailsSection({ m }: { m: SendSheetModel }) {
  const { seed, details: d, setDetails, open, setOpen } = m;
  if (seed.edit?.kind !== "item" || !d) return null;
  const shown = open === "details";
  return (
    <>
      <button className="send-sum" aria-expanded={shown} onClick={() => setOpen(shown ? null : "details")}>
        <span className="send-sum-k">Details</span>
        <span className="send-sum-v">{detailsWords(d)}</span>
        {shown ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
      </button>
      {shown && (
        <div className="send-exp send-details">
          <div className="section section-head"><span>Name</span></div>
          <input className="search" aria-label="Name" value={d.name} maxLength={MAX_HEADLINE_CHARS} placeholder="its first words"
            onChange={(e) => setDetails({ ...d, name: e.target.value })} />
          <Hint>{nameHint(seed.edit.row, d.name)}</Hint>
          <Pick head="Kind" of={ITEM_CATEGORIES} value={d.category} word={categoryLabel} onChange={(category) => setDetails({ ...d, category })} />
          <div className="section section-head"><span>Estimate</span></div>
          <input className="search" aria-label="Estimate" value={d.estimate} maxLength={MAX_ESTIMATE_CHARS} placeholder="~$3 · 20 min"
            onChange={(e) => setDetails({ ...d, estimate: e.target.value })} />
          <Pick head="Value" of={ITEM_VALUES} value={d.value} word={(v) => v} onChange={(value) => setDetails({ ...d, value })} />
        </div>
      )}
    </>
  );
}
