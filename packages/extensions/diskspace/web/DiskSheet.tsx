/**
 * The disk-space sheet: the data volume as one bar (free, and how much of the used part is
 * temporary or AI models), then four lists — temporary (a delete each, plus "clean all"), AI models
 * (a delete each), show-only (sizes, and how to free them by hand) and the on-demand large-file
 * search (show-only). Every delete is asked first (`askConfirm`, the size and what puts it back) and
 * sends the row's ID, never a path.
 *
 * Each row is one line — what it is, its size, a meter against the biggest row of its section — so
 * the eye finds the big ones; what puts a deletable row back is in its confirm, not under every row.
 * Nothing is greyed out: a row being deleted says "deleting…" in place of its button, a running
 * scan says so in a line, and the refresh button always works (the host joins a running scan).
 */
import type { ReactNode } from "react";
import { CircleAlert, CircleCheck, HardDrive, Search, Trash2 } from "lucide-react";
import { useEffect } from "react";
import { useConnStatus, useStore } from "@waterplane/sdk";
import { StaleHead, ago, useNow, Button, Explain } from "@waterplane/kit";
import { LARGE_LIMIT_S, type DiskEntry, type DiskScan, type DiskState, type DiskVolume } from "../shared/wire.mts";
import { barTotals, byWeight, codeButton, codeLine, codeParts, cutDisk, cutLine, diskName, entrySize, largeLine, onDisk, resultLine, scanLine, sideLine, sizeText, splitLabel, sweepable, total, totalText, volumeBar, wslVolumeLine, type VolumeBar } from "./logic.ts";
import { cleanAll, closeDisk, disk, diskPick, pickDisk, removeEntry, rescan, scanCode, scanLarge, scanOnOpen } from "./state.ts";
import "./diskspace.css";

const RECENT_MS = 60 * 60_000;

/** Backticked words as code, the rest as text. */
function Words({ text }: { text: string }) {
  return <>{codeParts(text).map(([t, code], i) => code ? <code key={i} className="dk-code">{t}</code> : t)}</>;
}

function Label({ text }: { text: string }) {
  const [dir, last] = splitLabel(text);
  return <span className="dk-label">{dir && <span className="dk-dir">{dir}</span>}{last}</span>;
}

function Meter({ kb, max }: { kb: number | null; max: number }) {
  if (kb == null || max <= 0) return null;
  return <div className="dk-meter" aria-hidden><span style={{ width: `${Math.max(1, (kb / max) * 100)}%` }} /></div>;
}

function EntryRow({ e, s, max, deletable, group, howShown, onAll, cutOn }: { e: DiskEntry; s: DiskState; max: number; deletable: boolean; group?: string; howShown?: boolean; onAll?: boolean; cutOn?: boolean }) {
  const busy = s.deleting.some((d) => d.id === e.id);
  const sub = [
    // Every disk listed at once: each row says which disk it frees.
    onAll ? diskName(s.scan, e.vol) : cutOn && !e.vol ? "disk not known" : null,
    // A lone row names its group, unless its own label already does (~/Library/Caches/Homebrew).
    group && !e.label.toLowerCase().includes(group.toLowerCase()) ? group : null,
    e.mtime != null ? `changed ${ago(e.mtime)}` : null,
    e.note,
    e.sizeNote && (e.sizeKb == null || e.partial) ? e.sizeNote : null,
    deletable && e.side === "wsl" ? sideLine(e.side) : null,
  ].filter(Boolean).join(" · ");
  return (
    <li className="dk-row">
      <div className="dk-body">
        <div className="dk-line">
          <Label text={e.label} />
          <span className={`dk-size${e.sizeKb == null ? " unknown" : ""}`}>{entrySize(e)}</span>
        </div>
        <Meter kb={e.sizeKb} max={max} />
        {sub && <div className="dk-sub"><Words text={sub} /></div>}
        {!deletable && !howShown && e.regen && <div className="dk-sub dk-how">To free it: <Words text={e.regen} /></div>}
      </div>
      {deletable && (busy
        ? <span className="dk-busy">deleting…</span>
        : <Button className="dk-del" aria-label={`${e.id.startsWith("sim:") ? "erase" : "delete"} ${e.label}`} onClick={() => void removeEntry(e, s.scan?.at ?? null)}>
            <Trash2 size={16} />
          </Button>)}
    </li>
  );
}

/** A section's groups: a group of one is a plain row (its group named in the row's sub line); a
 *  show-only group whose rows all free the same way says how once, under its head. */
function Groups({ rows, s, deletable, onAll, cutOn }: { rows: DiskEntry[]; s: DiskState; deletable: boolean; onAll: boolean; cutOn: boolean }) {
  const max = Math.max(0, ...rows.map((r) => r.sizeKb ?? 0));
  return (
    <>
      {byWeight(rows).map(([g, list]) => list.length === 1
        ? <ul key={g} className="dk-list"><EntryRow e={list[0]!} s={s} max={max} deletable={deletable} group={g} onAll={onAll} cutOn={cutOn} /></ul>
        : <Group key={g} g={g} list={list} s={s} max={max} deletable={deletable} onAll={onAll} cutOn={cutOn} />)}
    </>
  );
}

function Group({ g, list, s, max, deletable, onAll, cutOn }: { g: string; list: DiskEntry[]; s: DiskState; max: number; deletable: boolean; onAll: boolean; cutOn: boolean }) {
  const how = !deletable && list[0]?.regen && list.every((e) => e.regen === list[0]!.regen) ? list[0]!.regen : null;
  return (
    <div className="dk-group">
      <div className="dk-group-head"><span>{g}</span><span className="dk-size">{totalText(total(list))}</span></div>
      {how && <div className="dk-sub dk-how dk-group-how">To free it: <Words text={how} /></div>}
      <ul className="dk-list">{list.map((e) => <EntryRow key={e.id} e={e} s={s} max={max} deletable={deletable} howShown={!!how} onAll={onAll} cutOn={cutOn} />)}</ul>
    </div>
  );
}

function SectionHead({ title, size, explain, children }: { title: string; size?: string; explain?: string; children?: ReactNode }) {
  return (
    <div className="dk-sec">
      <h3 className="dk-sec-title">{title}</h3>
      {size && <span className="dk-sec-size">{size}</span>}
      {explain && <Explain of={title}>{explain}</Explain>}
      {children && <span className="dk-sec-act">{children}</span>}
    </div>
  );
}

function Bar({ bar, legend }: { bar: VolumeBar; legend: boolean }) {
  return (
    <>
      <div className="dk-bar" role="img" aria-label={`${Math.round(bar.usedPct)}% used`}>
        {bar.tempPct > 0 && <span className="dk-seg temp" style={{ width: `${bar.tempPct}%` }} />}
        {bar.modelPct > 0 && <span className="dk-seg model" style={{ width: `${bar.modelPct}%` }} />}
        <span className="dk-seg other" style={{ width: `${bar.usedPct - bar.tempPct - bar.modelPct}%` }} />
      </div>
      {legend && (bar.tempPct > 0 || bar.modelPct > 0) && (
        <div className="dk-legend">
          {bar.tempPct > 0 && <span><i className="temp" />temporary</span>}
          {bar.modelPct > 0 && <span><i className="model" />AI models</span>}
          <span><i className="other" />everything else</span>
          <span><i className="free" />free</span>
        </div>
      )}
    </>
  );
}

/**
 * Several disks: one card each, the fullest first. A tap cuts every list below to what is on that
 * disk (a tap on the picked one shows every disk). The picked card carries the legend.
 */
function Disks({ scan, cut }: { scan: DiskScan; cut: DiskVolume | null }) {
  return (
    <div className="dk-disks">
      {scan.volumes!.map((v) => {
        const on = cut?.key === v.key;
        const bar = volumeBar(v, total(onDisk(scan.temp, v)).kb, total(onDisk(scan.models, v)).kb);
        return (
          <button key={v.key} type="button" className={`dk-vol dk-disk${on ? " on" : ""}${bar?.low ? " low" : ""}`} aria-pressed={on}
            title={on ? `showing only what is on ${v.label} — tap to show every disk` : `show only what is on ${v.label}`}
            onClick={() => pickDisk(on ? null : v.key!)}>
            <div className="dk-vol-free">{v.label} <b>{sizeText(v.freeKb)}</b> free</div>
            <div className="dk-vol-of">of {sizeText(v.totalKb)}{bar ? ` · ${Math.round(bar.freePct)}% free` : ""}</div>
            {bar && <Bar bar={bar} legend={on} />}
          </button>
        );
      })}
    </div>
  );
}

function Volume({ scan }: { scan: DiskScan | null }) {
  const v = scan?.volume ?? null;
  if (!scan) return <div className="dk-vol"><div className="dk-vol-of">Free space: not read yet.</div></div>;
  const second = wslVolumeLine(scan.wslVolume);
  if (!v) return <div className="dk-vol"><div className="dk-vol-of">Free space could not be read.</div>{second && <div className="dk-vol-of">{second}</div>}</div>;
  const { tempKb, modelKb } = barTotals(scan);
  const bar = volumeBar(v, tempKb, modelKb);
  return (
    <div className={`dk-vol${bar?.low ? " low" : ""}`}>
      <div className="dk-vol-free">{v.label ? `${v.label} ` : ""}<b>{sizeText(v.freeKb)}</b> free</div>
      <div className="dk-vol-of">of {sizeText(v.totalKb)}{bar ? ` · ${Math.round(bar.freePct)}% free` : ""}</div>
      {bar && <Bar bar={bar} legend />}
      {second && <div className="dk-vol-of">{second}</div>}
    </div>
  );
}

export function DiskSheet() {
  const v = useStore(disk);
  const pick = useStore(diskPick);
  const status = useConnStatus();
  const now = useNow(5_000);
  useEffect(() => { if (status === "open") void scanOnOpen(); }, [status]);

  const head = (
    <StaleHead title={<><HardDrive size={16} /> disk space</>} onClose={closeDisk} onRefresh={() => void rescan()}
      refreshTitle="scan again" at={v.res?.ok ? (v.res.result.scan?.at ?? null) : null} />
  );
  if (!v.res) return <div className="sheet">{head}<div className="empty">{status === "open" ? "Asking the desktop…" : "No connection — the desktop can't be asked from here."}</div></div>;
  if (!v.res.ok) return <div className="sheet">{head}<div className="empty">The desktop did not answer: {v.res.error}</div></div>;
  const s = v.res.result;
  const scan = s.scan;
  const line = scanLine(s, now, ago);
  const recent = s.results.filter((r) => now - r.at < RECENT_MS).slice(0, 6);
  // One disk picked (the fullest by default): every list below is what is on it, and says so.
  const cut = cutDisk(scan, pick);
  const onAll = !cut && (scan?.volumes?.length ?? 0) > 1;
  const temp = onDisk(scan?.temp ?? [], cut), models = onDisk(scan?.models ?? [], cut), show = onDisk(scan?.show ?? [], cut);
  const sweep = sweepable(temp);
  const tempIdle = sweep.filter((e) => !s.deleting.some((d) => d.id === e.id));
  const large = s.large;
  const largeItems = onDisk(large?.items ?? [], cut);
  const largeMax = Math.max(0, ...largeItems.map((f) => f.sizeKb));
  const allRows = scan ? scan.temp.length + scan.models.length + scan.show.length : 0;
  const hides = cutLine(cut, temp.length + models.length + show.length, allRows);
  const on = cut ? ` on ${cut.label}` : "";
  const walkLine = codeLine(s, now, ago);
  const walkButton = codeButton(s);

  return (
    <div className="sheet">
      {head}
      <div className="sheet-scroll dk">
        {scan && (scan.volumes?.length ?? 0) > 1 ? <Disks scan={scan} cut={cut} /> : <Volume scan={scan} />}
        {hides && <div className="dk-cut"><span>{hides}</span><Button onClick={() => pickDisk(null)}>every disk</Button></div>}
        {(line || s.deleting.length > 0 || recent.length > 0 || (scan?.notes.length ?? 0) > 0) && (
          <ul className="dk-notes">
            {line && <li>{line}</li>}
            {s.deleting.length > 0 && <li>Deleting on the desktop: {s.deleting.map((d) => d.label).join(", ")}.</li>}
            {recent.map((r) => (
              <li key={`${r.id}-${r.at}`} className={r.ok ? "ok" : "bad"}>
                {r.ok ? <CircleCheck size={14} /> : <CircleAlert size={14} />}<span>{resultLine(r, scan?.profile)}</span>
              </li>
            ))}
            {scan?.notes.map((n) => <li key={n}><Words text={n} /></li>)}
          </ul>
        )}

        {scan && (
          <>
            <SectionHead title="Temporary" size={totalText(total(temp))}
              explain="Caches and build output: each rebuilds itself when it is needed again — a slower next build or download. Each delete says what puts it back before it runs. Simulators are erased one at a time, never by clean all: data in their apps does not come back.">
              {tempIdle.length > 0 && (
                <Button onClick={() => void cleanAll(tempIdle, cut?.key ?? null)}>
                  <Trash2 size={14} /> {tempIdle.length === sweep.length ? "clean all" : `clean the other ${tempIdle.length}`}
                </Button>
              )}
            </SectionHead>
            {(walkLine || walkButton) && (
              <div className="dk-walk">
                {walkLine && <div className="dk-sec-line">{walkLine}</div>}
                {s.code?.notes.map((n) => <div key={n} className="dk-sec-line"><Words text={n} /></div>)}
                {walkButton && <Button onClick={() => void scanCode()}><Search size={14} /> {walkButton}</Button>}
              </div>
            )}
            {temp.length === 0
              ? <div className="empty">Nothing temporary found{on}.</div>
              : <Groups rows={temp} s={s} deletable onAll={onAll} cutOn={!!cut} />}

            <SectionHead title="AI models" size={totalText(total(models))}
              explain="Hugging Face and Ollama downloads. Each is downloaded again the next time something asks for that model." />
            {models.length === 0 ? <div className="empty">No Hugging Face or Ollama models found{on}.</div> : <Groups rows={models} s={s} deletable onAll={onAll} cutOn={!!cut} />}

            <SectionHead title="Show only"
              explain="Where else the space is. Nothing here can be deleted from the phone — each row says how to free it by hand." />
            {show.length === 0 ? <div className="empty">{cut ? `None of these folders are${on}.` : "None of these folders exist on this desktop."}</div> : <Groups rows={show} s={s} deletable={false} onAll={onAll} cutOn={!!cut} />}
          </>
        )}

        <SectionHead title="Large files">
          {!large?.running && <Button onClick={() => void scanLarge()}><Search size={14} /> {large ? "search again" : "search"}</Button>}
        </SectionHead>
        <div className="dk-sec-line">{largeLine(large, now, LARGE_LIMIT_S, ago)}{cut && large && !large.running && large.items.length > 0 ? ` ${largeItems.length} of the ${large.items.length} listed are${on}.` : ""}</div>
        {largeItems.length > 0 && (
          <ul className="dk-list">
            {largeItems.map((f) => (
              <li key={f.path} className="dk-row">
                <div className="dk-body">
                  <div className="dk-line"><Label text={f.path} /><span className="dk-size">{sizeText(f.sizeKb)}</span></div>
                  <Meter kb={f.sizeKb} max={largeMax} />
                  {(f.mtime != null || onAll) && <div className="dk-sub">{[onAll ? diskName(scan, f.vol) : null, f.mtime != null ? `changed ${ago(f.mtime)}` : null].filter(Boolean).join(" · ")}</div>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
