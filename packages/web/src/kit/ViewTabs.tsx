import { useEffect, useRef, type ReactNode } from "react";
import { Loader2 } from "lucide-react";

export type ViewTab<K extends string> = {
  key: K;
  label: ReactNode;
  /** A lucide icon, drawn before the label (never instead of it). */
  icon?: ReactNode;
  /** This tab's body is on the wire: the lit tab spins. */
  busy?: boolean;
  title?: string;
  /** Explain mode's `data-hint` key, as on any other control. */
  hint?: string;
};

/**
 * Picks WHICH VIEW the screen shows — a different body, not a cut of the same rows. Drawn as an
 * underlined tab strip across the screen, never as pills: a pill is a filter (`FilterChip`), and
 * a switch that looked like one read as "this narrows the list" while it opened another page
 * (owner, 2026-11-30, vault Use › History / Users / Reach). Same rows in another order, axis or
 * unit is a `FilterChip` with `clears={false}`; a cut is a `FilterChip`. `tools/viewtabs.test.mjs`
 * keeps the three apart.
 */
export function ViewTabs<K extends string>({ tabs, on, onPick, label, nested = false }: {
  tabs: ViewTab<K>[];
  on: K;
  onPick: (key: K) => void;
  /** What the strip switches, for a screen reader ("Use views"). */
  label: string;
  /** A second-level strip under another one: smaller, no rule of its own, so two levels read as two. */
  nested?: boolean;
}) {
  const strip = useRef<HTMLDivElement>(null);
  // A strip that scrolls can open on a late view (Back, a door): keep the lit tab in sight.
  useEffect(() => { strip.current?.querySelector<HTMLElement>(".vtab.on")?.scrollIntoView?.({ block: "nearest", inline: "nearest" }); }, [on]);
  return (
    <div ref={strip} className={`vtabs${nested ? " sub" : ""}`} role="tablist" aria-label={label}>
      {tabs.map((t) => {
        const lit = t.key === on;
        return (
          <button key={t.key} role="tab" aria-selected={lit} className={`vtab${lit ? " on" : ""}`} title={t.title} data-hint={t.hint}
            onClick={() => onPick(t.key)}>
            {t.icon}
            <span className="vtab-label">{t.label}</span>
            {lit && t.busy ? <Loader2 size={12} className="spin" aria-hidden /> : null}
          </button>
        );
      })}
    </div>
  );
}
