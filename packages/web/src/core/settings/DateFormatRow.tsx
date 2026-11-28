import { useState } from "react";
import { CalendarDays } from "lucide-react";
import { DATE_FMT_DEVICE, DATE_FMT_PRESETS, cleanDateFmt, dateText as fmtWith } from "@waterplane/shared";
import { SetChoice } from "../../SettingsKit.tsx";
import { saveDateFmt, useDateFmt } from "../../dateFmt.ts";
import { showToast } from "../../toast.ts";
import { track } from "../../usage.ts";

const CUSTOM = "custom";

/**
 * How every date in the app is written (`dateFmt.ts`). Chips are the presets,
 * each LABELLED by today's date in it (a pattern is read by its result, not its
 * letters); "own" opens a field for any pattern. Synced: it follows the person.
 */
export function DateFormatRow() {
  const fmt = useDateFmt();
  const isPreset = DATE_FMT_PRESETS.includes(fmt);
  const [own, setOwn] = useState(isPreset ? "" : fmt);
  const [ownOpen, setOwnOpen] = useState(!isPreset);
  const now = Date.now();
  const value = ownOpen || !isPreset ? CUSTOM : fmt;
  const ownOk = cleanDateFmt(own) !== DATE_FMT_DEVICE;
  return (
    <SetChoice
      id="date-format" label="date format" icon={CalendarDays}
      value={value}
      options={[
        ...DATE_FMT_PRESETS.map((p) => ({ value: p, label: p === DATE_FMT_DEVICE ? "this device's" : fmtWith(now, p), title: p || "the phone's own language settings" })),
        { value: CUSTOM, label: "own pattern" },
      ]}
      onChange={(v) => {
        if (v === CUSTOM) { setOwnOpen(true); return; }
        setOwnOpen(false);
        saveDateFmt(v);
        track("action:dateformat.preset");
        showToast(v ? `dates now read ${fmtWith(now, v)}` : "dates follow this device's language");
      }}
      note={`Every date in the app, on every device you use. This year's dates drop the year. Today: ${fmtWith(now, fmt)}.`}
      more={<p>An own pattern uses <b>yyyy</b> (2026), <b>yy</b> (26), <b>mm</b> (01), <b>m</b> (1), <b>mmm</b> (Jan), <b>dd</b> (06) and <b>d</b> (6); anything else is copied as is, so <b>yyyy.mm.dd</b> reads 2026.11.26. It needs a day and a month. Times stay 24-hour HH:MM.</p>}
    >
      {ownOpen && (
        <div className="set-row">
          <input
            className="guardrail-text" value={own} placeholder="yyyy.mm.dd"
            autoCapitalize="off" autoCorrect="off" spellCheck={false} maxLength={32}
            aria-label="own date pattern"
            onChange={(e) => {
              const next = e.target.value;
              setOwn(next);
              if (cleanDateFmt(next) !== DATE_FMT_DEVICE) { saveDateFmt(next); track("action:dateformat.own"); }
            }}
          />
          <span className="hint">{own.trim() === "" ? "type a pattern, e.g. yyyy.mm.dd" : ownOk ? `reads ${fmtWith(now, cleanDateFmt(own))}` : "needs a day (d or dd) and a month (m, mm or mmm)"}</span>
        </div>
      )}
    </SetChoice>
  );
}
