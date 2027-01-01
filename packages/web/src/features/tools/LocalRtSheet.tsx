import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { Activity, Bot, ChevronRight, Cpu, Monitor, Fan, Gauge, HardDrive, Loader, MemoryStick, PowerOff, Thermometer } from "lucide-react";
import {
  acquireLocalRtWatch, cpuTempSeries, diskToShow, ejecting, evictLocalModel, fanSeries, gbText, gpuTempSeries, heldBytes, heldSeries,
  localRtState, machineText, useDiskMark, useLocalRt,
  type LocalRtSnapshot,
} from "../../localRt";
import { AgentsSection } from "../../AgentsSection";
import { useAgents } from "../../agentCount";
import { useLink } from "../../link";
import { agoText, dur, hhmm, until } from "../../format";
import { SheetHead } from "../../Sheet";
import { StripsGear } from "../../StripsGear";
import { localCallersElsewhere, localCallersOf, localSessionsOn, speedText, type ProcRow, type SessionCpuRow } from "@waterplane/shared";
import { ConfirmButton } from "../../Confirm";
import { Empty } from "../../Empty";
import { SetWarn, SetNote } from "../../SettingsKit";
import {
  absentWords, cpuSplitText, diskLow, diskRowText, diskSize, diskText, diskUsedPct, holdTop, loadText, memNote, memSlices, procFoldText, programRows, rssSumText, slowAgeSec, swapText, tempText,
  topSessions, uptimeText, TOP_LISTS_LEAD, TOP_LISTS_MORE, type HeldRow,
} from "./sysStat";
import { GuardUnloadedNote, ReachOutages } from "./ReachOutages";
import { LocalCallerRows, LocalCallersNote, type CallerWorld } from "./LocalCallers";
import { callersAsRead, callersLine } from "./logic";
import { api } from "../../api";
import { useRemoteResource } from "../../useRemoteResource";
import { Button, CopyButton } from "../../kit";
import { useStore } from "../../sdk";
import { useBackStep } from "../../backStep";
import { SUBJECT_TITLE, type DesktopSubject } from "./logic";
import { DeskHistory, LiveChart, liveWait, useDeskHistory } from "./DeskHistory";
import { GB, fansAsDrawn, gbWords } from "./deskHistoryLogic";
import { LocalModelsHistory } from "./LocalModelsHistory";

/**
 * **This desktop, in full** — the tap destination for every reading on the
 * strip. One order for the whole and for a cut to one subject: the figures of
 * now, the charts, then the long lists of rows; and each figure once, where a
 * reader looks first. With a local model resident, that model is the hero at
 * the top (it is the thing holding gigabytes on its own); with none, the
 * runner's state is a short section at the bottom, because "holding nothing"
 * is not a headline.
 *
 * The strip has 22 px and can only show a shape and a number; every one of
 * those numbers invites a question it has no room to answer. "18.2 GB" held by
 * WHAT, and for how much longer? "12%" of a machine with how much left? This is
 * where the four readings become four sections, and where the tap lands
 * directly — each strip segment carries its own focus, which is scrolled to and
 * flashed, because a sheet that silently opens mid-document reads as one that
 * opened at the wrong place.
 *
 * Three rules this screen holds, each of which is a way it could read
 * plausibly and wrongly:
 *
 *  • **An absent eviction time renders NOTHING.** The runner does not always
 *    say when it intends to drop a model, and both available inventions are
 *    claims: "never" would tell somebody their 18 GB is permanent, and "now"
 *    would tell them it is about to be free. A blank cell is the honest answer
 *    and it is what `wire/localrt.ts` made the field optional for.
 *
 *  • **Offline is said in the past tense, with its age.** This app renders from
 *    snapshots on purpose, so a screen showing a snapshot has to say how old it
 *    is — and a memory readout is the kind that looks exactly as authoritative
 *    at two hours old as at two seconds.
 *
 *  • **Everything else here is a readout — the eject button is the one
 *    exception, and it is a real one.** There is still no "free up memory" and
 *    no switch that stops a model from being loaded again; nothing here
 *    decides FOR the desktop. But a person looking at 20 GB resident and a
 *    count of who is using it has already made the decision, and making them
 *    walk to the desktop to act on their own read is the failure this button
 *    exists to close. It is a `ConfirmButton` (never `window.confirm`), it
 *    names what it is about to do, and the session count is said BEFORE the
 *    tap, not discovered after.
 *
 * Tokens per second is on the model's row when the runner logged it (`LoadedModel.speed`).
 *
 * ── The desktop half (`sysStat.ts`) ─────────────────────────────────────────
 *
 * The sections below "The desktop" exist because this screen used to say
 * **"memory free 1.1 GB of 64.0 GB"** about a machine holding no local model at
 * all, and had no answer to the question that provokes. `os.freemem()` counts
 * untouched pages, so a healthy Mac reports nearly nothing free for ever; the
 * same minute measured 33 GB available and 23 `claude` processes holding
 * 11.7 GB of it. Four things are drawn now — the CPU split against the load
 * average, where the memory went, which programs hold it, and the temperature —
 * and every one of them keeps this file's existing rules: an absent reader
 * renders a SENTENCE or nothing (never a 0°C, never a zero-width slice), a
 * reading taken on the slower cadence says its age, and nothing on the screen
 * acts on any of it.
 */

const ICON = 16;

const tempAxis = (v: number) => `${Math.round(v)}°C`;
const rpmAxis = (v: number) => `${Math.round(v)} rpm`;

interface Props {
  onClose: () => void;
  /** Which strip reading sent the user here; scrolled to and flashed once. */
  focus?: DesktopSubject;
  /** A row in the agents section, tapped: that session. */
  onOpenSession?: (id: string) => void;
  /** What the rows of who used a local model need: the repos' names, and the way into a session. */
  callers: CallerWorld;
}

export function LocalRtSheet({ onClose, focus, onOpenSession, callers }: Props) {
  const s = useLocalRt<LocalRtSnapshot>((x) => x, true);
  const leaving = useStore(ejecting);
  const online = useLink((x) => x.online);
  // The sheet holds interest of its own: it may well be open with the strip
  // switched off, and a screen entirely about a live reading that quietly shows
  // a frozen one is worse than a screen that says it has nothing.
  useEffect(() => acquireLocalRtWatch(), []);

  // Who used the local models. A desktop that predates the record answers 404: `known` is null and the
  // card falls back to the count its reading carries.
  const who = useRemoteResource("localcallers", (signal) => api.localCallers(signal), { cache: { shape: 1 }, offline: !online });
  const rereadWho = useRef(who.reload);
  rereadWho.current = who.reload;
  useEffect(() => {
    const t = setInterval(() => rereadWho.current({ quiet: true }), 10_000);
    return () => clearInterval(t);
  }, []);
  const known = who.data?.available ? { ...who.data, rows: callersAsRead(who.data.rows, who.state === "fresh") } : null;

  // A reading that was tapped opens its own subject and nothing else (R-desktop-033); the rest is one button away.
  const [whole, setWhole] = useState(false);
  const subject = focus ?? null;
  const cut = whole ? null : subject;
  const hist = useDeskHistory({ machine: cut !== "agents", agents: !cut || cut === "agents" });
  const wholeOver = whole && subject !== null;
  useBackStep(wholeOver, () => setWhole(false));
  const on = (...k: DesktopSubject[]) => !cut || k.includes(cut);
  /** What explains a number: on the whole screen, not in a cut to one subject. */
  const why = (n: ReactNode) => (cut ? null : n);

  const focusRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const el = focusRef.current;
    if (!focus || !el || cut) return; // a cut starts with its subject: nothing to scroll to
    const land = () => el.scrollIntoView({ block: "start" });
    land();
    el.classList.add("nh-flash");
    // The charts above arrive after the sheet does and push a lower section (memory, disk) off the
    // screen again: land once more whenever something above grows, until the flash ends or a finger takes over.
    const grow = new ResizeObserver(land);
    for (const sib of el.parentElement?.children ?? []) if (sib !== el) grow.observe(sib);
    const stop = () => grow.disconnect();
    window.addEventListener("pointerdown", stop, { once: true });
    window.addEventListener("wheel", stop, { once: true, passive: true });
    const t = window.setTimeout(() => { el.classList.remove("nh-flash"); stop(); }, 1400);
    return () => { window.clearTimeout(t); stop(); window.removeEventListener("pointerdown", stop); window.removeEventListener("wheel", stop); };
  }, [focus, cut]);

  const r = localRtState({
    last: s.last, disabled: s.disabled, online,
    askedAt: s.askedAt, answeredAt: s.answeredAt, now: s.now,
  });
  const ats = s.samples.map((x) => x.at);
  // Fans by the labels the latest reading names: a fan that stopped being
  // reported is not drawn as a line that ends, it is simply not listed now.
  const fanLines = (r.sample?.sys?.thermal?.fans ?? []).map((f) => ({ key: `fan-${f.label}`, label: f.label, series: fanSeries(s.samples, f.label) }));
  const models = r.sample?.models ?? [];
  // The machine's own numbers, absent wholesale on a host that predates them
  // and section by section on a platform with no reader for one.
  const sys = r.sample?.sys;
  const slices = memSlices(sys?.mem, r.sample?.memTotal ?? 0);
  const swap = swapText(sys?.mem);
  // The two expensive readers run on a slower cadence than the poll, so a
  // sample can repeat a reading taken seconds earlier. Said, rather than drawn
  // as current — the rule this whole readout exists to keep.
  const procAge = sys?.procs && r.sample ? slowAgeSec(sys.procs.at, r.sample.at) : null;
  const thermAge = sys?.thermal && r.sample ? slowAgeSec(sys.thermal.at, r.sample.at) : null;
  const diskAge = sys?.disks && r.sample ? slowAgeSec(sys.disks.at, r.sample.at) : null;
  const diskMark = useDiskMark();
  // Which row says it is on the strip: the strip's own rule, and only while the strip measures at all.
  const diskShown = s.mode === "off" ? null : diskToShow(r.sample, diskMark);
  // The busiest programs and sessions, always listed. Each list is HELD across
  // readings (`holdTop`): one that leaves the top stays TOP_HOLD_MS, saying so.
  // Keyed on the process table's own clock, so a repeated reading is a no-op.
  const agentRows = useAgents((x) => x.rows);
  const heldProcs = useRef<HeldRow<ProcRow>[]>([]);
  const heldSessions = useRef<HeldRow<SessionCpuRow>[]>([]);
  const procsAt = sys?.procs?.at ?? 0;
  if (sys?.procs) {
    heldProcs.current = holdTop(heldProcs.current, sys.procs.byCpu, (p) => p.name, procsAt);
    heldSessions.current = sys.procs.bySession
      ? holdTop(heldSessions.current, sys.procs.bySession, (r) => r.sessionId, procsAt)
      : [];
  }
  const programs = sys?.procs ? programRows(sys.procs.byCpu, heldProcs.current, procsAt) : [];
  const hot = sys?.procs ? topSessions(heldSessions.current, procsAt, (id) => agentRows.find((a) => a.id === id)?.label) : [];

  const elsewhere = known ? localCallersElsewhere(known.rows, models.map((m) => m.name)) : [];
  const modelsPart = (
    <>
        <section className={`set-group${models.length > 0 ? " lrt-hero" : ""}`} ref={focus === "models" ? focusRef : undefined}>
          <h3 className="set-title">{models.length > 1 ? `Loaded now, ${gbText(heldBytes(models))} together` : models.length > 0 ? "Loaded now" : "Local models"}</h3>
          <GuardUnloadedNote loaded={models.map((m) => m.name)} />
          {models.length > 0 ? (
            <>
              <div className="lrt-rows">
                {models.map((m) => {
                  const rows = known ? localCallersOf(known.rows, m.name) : null;
                  const using = known ? localSessionsOn(known.rows, m.name) : m.sessionsUsing;
                  return (
                  <Fragment key={m.name}>
                  <div className="lrt-row">
                    <span className="lrt-name mono">{m.name}</span>
                    <span className="lrt-size">{gbText(m.size)}</span>
                    {m.speed && !r.stale && <span className="lrt-speed"><Gauge size={12} aria-hidden="true" /> {speedText(m.speed, (at) => agoText(Date.now() - at))}</span>}
                    {/* Only when the host answered the join at all (`localrt.ts`'s
                        `installSessionModels`) — absent, never a guessed zero, on
                        a host that never wired it (see `wire/localrt.ts`). This is
                        also the sentence a tap should read BEFORE arming the
                        eject button below, which is why it sits beside the size
                        rather than folded into the confirm label alone. */}
                    {rows ? (rows.length > 0 || !known?.why) && <span className="lrt-size">{callersLine(rows)}</span> : m.sessionsUsing != null && (
                      <span className="lrt-size">
                        {m.sessionsUsing === 0
                          ? "no session runs on it"
                          : `${m.sessionsUsing} active session${m.sessionsUsing === 1 ? "" : "s"}`}
                      </span>
                    )}
                    {leaving.includes(m.name) ? <span className="lrt-size"><Loader size={12} className="spin" /> ejecting…</span> : <ConfirmButton className="link-btn lrt-eject" title={`unload ${m.name} now`}
                      confirm={using ? <>{using} active — eject anyway?</> : <>eject?</>}
                      confirmTitle={using
                        ? `${using} session${using === 1 ? "" : "s"} on ${m.name} will reload it from disk on the next reply`
                        : undefined}
                      onConfirm={() => evictLocalModel(m.name)}>
                      <PowerOff size={12} aria-hidden="true" /> eject
                    </ConfirmButton>}
                    {/* Kept apart from the total on purpose: on a unified-memory
                        Mac these are the same number, and on a discrete-GPU box
                        the difference between them is the whole story. */}
                    <span className="lrt-vram">
                      <HardDrive size={11} aria-hidden="true" /> {gbText(m.vram)} on GPU
                    </span>
                    {/* ABSENT renders nothing. "never" and "now" are both claims
                        the runner did not make.
                        An instant that has ALREADY PASSED relative to the
                        reading it came with is not a countdown either: `until()`
                        answers "now" for it, so a stale sample rendered "evicts
                        in now" — ungrammatical, and a present-tense claim made
                        from an old reading. Past its own sample, the cell says
                        what it actually knows. */}
                    {m.expiresAt != null && (
                      <span className="lrt-evict">
                        {r.sample != null && m.expiresAt > r.sample.at
                          ? <>leaves memory in {until(m.expiresAt)}</>
                          : <>was due to leave memory by then</>}
                      </span>
                    )}
                  </div>
                  </Fragment>
                  );
                })}
              </div>
            </>
          ) : (
            // Four different reasons there is no list, and they are four
            // different sentences. `localRtState` already picked which one.
            <SetNote as="span">{r.text}</SetNote>
          )}
        </section>
    </>
  );
  /** Under the charts: a card's count, opened, is exactly the rows with its name over them. */
  const callersPart = (
    <>
        {models.length > 0 && known && (
          <section className="set-group">
            <h3 className="set-title">Who used {models.length > 1 ? "them" : "it"}</h3>
            <Empty res={who} empty={false} noun="list of who used it" />
            {models.map((m) => {
              const rows = localCallersOf(known.rows, m.name);
              return rows.length > 0 && (
                <Fragment key={m.name}>
                  {models.length > 1 && <span className="lrt-name mono">{m.name}</span>}
                  <LocalCallerRows rows={rows} world={callers} model={m.name} />
                </Fragment>
              );
            })}
            <LocalCallersNote since={known.since} why={known.why} />
          </section>
        )}
        {elsewhere.length > 0 && known && (
          <section className="set-group">
            <h3 className="set-title">{models.length > 0 ? "Also used a local model" : "Used a local model"}</h3>
            {models.length === 0 && <Empty res={who} empty={false} noun="list of who used it" />}
            <LocalCallerRows rows={elsewhere} world={callers} />
            {models.length === 0 && <LocalCallersNote since={known.since} why={known.why} />}
          </section>
        )}
    </>
  );
  const heldPart = (
    <>
      {liveWait(ats)}
      <LiveChart ats={ats} what="Memory held by local models" lines={[{ key: "held", label: "held", series: heldSeries(s.samples), scale: 1 / GB }]} fmt={gbWords}
        sub="Across: time. Up: memory held; lower leaves room for more. A gap: the runner did not answer." />
    </>
  );
  /** The models over time: off the desktop's record, or, where it keeps none, this phone's own readings of a loaded one. */
  const modelsOverTime = hist.none ? models.length > 0 && heldPart : <LocalModelsHistory data={hist} led={!cut} />;
  const cpuLoadOnly = sys?.cpu ? null : (
    <div className="lrt-row">
      <span className="lrt-name"><Cpu size={11} aria-hidden="true" /> CPU load</span>
      <span className="lrt-size">{Math.round(r.sample?.cpuPct ?? 0)}%</span>
      <span className="lrt-vram">the one-minute load average over the core count — a queue length, not a utilization figure</span>
    </div>
  );
  const gpuHeld = r.sample?.gpuMemInUse != null && (
    <div className="lrt-row">
      <span className="lrt-name"><HardDrive size={11} aria-hidden="true" /> GPU memory in use</span>
      <span className="lrt-size">{gbText(r.sample.gpuMemInUse)}</span>
    </div>
  );
  /** A cut's own figures of now, right over its charts. The whole screen says them in the line at its top. */
  const factsPart = r.sample && (
    <section className="set-group">
      <div className="lrt-rows">
        {/* Two different questions, never one standing in for the other: "how much of the machine is busy" is a delta between
            two readings, the load average is how long the queue is. The first sample of a watch has no delta. */}
        {cut === "cpu" && (sys?.cpu ? (
          <div className="lrt-row">
            <span className="lrt-name"><Cpu size={11} aria-hidden="true" /> CPU busy</span>
            <span className="lrt-size">{Math.round(sys.cpu.userPct + sys.cpu.sysPct)}%</span>
            <span className="lrt-vram">{cpuSplitText(sys.cpu)}</span>
          </div>
        ) : cpuLoadOnly)}
        {/* ABSENT, not 0 — today that is every host but Apple Silicon (`host.ts`'s `readGpuStat`), never a borrowed CPU number. */}
        {cut === "cpu" && r.sample.gpuPct != null && (
          <div className="lrt-row">
            <span className="lrt-name"><Gauge size={11} aria-hidden="true" /> GPU busy</span>
            <span className="lrt-size">{Math.round(r.sample.gpuPct)}%</span>
          </div>
        )}
        {/* Available FIRST where the host measured it: free memory read 1.1 GB on a machine with 33 GB going spare. */}
        {cut === "memory" && (
          <div className="lrt-row">
            <span className="lrt-name"><MemoryStick size={11} aria-hidden="true" /> memory {sys?.mem?.availableBytes != null ? "available" : "free"}</span>
            <span className="lrt-size">{gbText(sys?.mem?.availableBytes ?? r.sample.memFree)}</span>
            <span className="lrt-vram">
              of {gbText(r.sample.memTotal)}
              {sys?.mem?.availableBytes != null ? ` · ${gbText(r.sample.memFree)} of it untouched` : ""}
            </span>
          </div>
        )}
        {cut === "memory" && gpuHeld}
      </div>
    </section>
  );
  const cores = sys?.cpu?.cores ?? [], split = cut ? null : cpuSplitText(sys?.cpu);
  /** What the CPU is doing in detail: the cores, the queue, the sessions and the programs behind it. */
  const cpuPart = r.sample && on("cpu") && (
    <>
      <section className="set-group">
        <h3 className="set-title">CPU in detail</h3>
        <div className="lrt-rows">
          {!cut && cpuLoadOnly}
          {/* One bar per logical core: "25% busy" is either four cores flat out or sixteen ticking over. */}
          {(cores.length > 0 || split) && (
            <div className="lrt-row lrt-cores">
              <span className="lrt-name"><Activity size={11} aria-hidden="true" /> {cores.length > 0 ? "per core" : "what it does"}</span>
              {cores.length > 0 && (
                <span className="sys-cores" aria-hidden="true">
                  {cores.map((pct, i) => (
                    <span className="sys-core" key={i} title={`core ${i + 1}: ${pct}%`}>
                      <span className="sys-core-fill" style={{ height: `${Math.max(2, Math.min(100, pct))}%` }} />
                    </span>
                  ))}
                </span>
              )}
              {cores.length > 0 && <span className="lrt-vram">{cores.filter((p) => p >= 80).length} of {cores.length} cores above 80%</span>}
              {split && <span className="lrt-vram">{split}</span>}
            </div>
          )}
          {sys && (
            <div className="lrt-row">
              <span className="lrt-name"><Gauge size={11} aria-hidden="true" /> load</span>
              <span className="lrt-size">{sys.loadavg[0].toFixed(2)}</span>
              <span className="lrt-vram">{loadText(sys)} · up {uptimeText(sys.uptimeSec)}</span>
            </div>
          )}
        </div>
      </section>
      {(hot.length > 0 || programs.length > 0) && (
        <section className="set-group">
          <h3 className="set-title">What is using it</h3>
          <div className="lrt-rows">
            {/* Every process under a session's pane summed, so a test run a session started counts as that session's. */}
            {hot.map((h) => (
              <button key={`hot-${h.id}`} className="lrt-row lrt-agent-row" onClick={() => onOpenSession?.(h.id)} title={`open ${h.label}`}>
                <span className="lrt-name"><Bot size={12} aria-hidden="true" /> {h.label}</span>
                <ChevronRight size={14} aria-hidden="true" className="lrt-agent-go" />
                <span className="lrt-vram lrt-agent-doing">{h.detail}</span>
              </button>
            ))}
            {programs.map((p) => (
              <div className="lrt-row" key={`c-${p.key}`}>
                <span className="lrt-name mono">{p.name}</span>
                <span className="lrt-size">{p.cpu}</span>
                <span className="lrt-vram">{p.detail}</span>
              </div>
            ))}
          </div>
          <SetNote more={TOP_LISTS_MORE}>{TOP_LISTS_LEAD}{procAge != null && ` Read ${procAge}s before the rest.`}</SetNote>
        </section>
      )}
      {!sys?.procs && !on("memory") && <section className="set-group"><span className="set-note">{sys?.procsNote ?? absentWords(r.sample, "its programs")}</span></section>}
    </>
  );
  const historyPart = <DeskHistory data={hist} on={on} samples={s.samples} />;
  const agentsPart = <AgentsSection ref={focus === "agents" ? focusRef : undefined} onOpenSession={onOpenSession} />;
  const restPart = (
    <>
        {/* ── Where the memory has gone ──────────────────────────────────────
            The section this whole change exists for. "memory free 1.1 GB of
            64.0 GB" on a desktop holding no model at all is alarming,
            unactionable and very nearly meaningless — `os.freemem()` counts
            untouched pages only. The bar adds up to the machine, every slice
            says what it IS, and the caption leads with what is genuinely
            available. */}
        {on("memory") && (slices.length > 0 || (!cut && gpuHeld)) && (
          <section className="set-group" ref={focus === "memory" ? focusRef : undefined}>
            <h3 className="set-title">Where the memory has gone</h3>
            {slices.length > 0 && <div className="sys-bar" role="img"
              aria-label={slices.map((s) => `${s.label} ${gbText(s.bytes)}`).join(", ")}>
              {slices.map((s) => (
                <span className={`sys-seg sys-${s.tone}`} key={s.key} style={{ width: `${s.pct}%` }} />
              ))}
            </div>}
            <div className="lrt-rows">
              {slices.map((s) => (
                <div className="lrt-row" key={s.key}>
                  <span className="lrt-name">
                    <span className={`sys-dot sys-${s.tone}`} aria-hidden="true" /> {s.label}
                  </span>
                  <span className="lrt-size">{gbText(s.bytes)}</span>
                  <span className="lrt-vram">{s.what}</span>
                </div>
              ))}
              {/* Swap only where there IS a swap file. A nearly-full one is the
                  most actionable number on this screen — this desktop measured
                  8.8 GB of 10 GB in use while it looked idle. */}
              {swap && (
                <div className="lrt-row">
                  <span className="lrt-name"><HardDrive size={11} aria-hidden="true" /> swap</span>
                  <span className="lrt-size">{swap}</span>
                  <span className="lrt-vram">
                    pages the machine pushed out to disk — swap filling up is what slows a desktop
                    down long before the memory number does
                  </span>
                </div>
              )}
              {!cut && gpuHeld}
            </div>
            {why(<SetNote more={<>
              {sys?.mem && <p>{memNote(sys.mem, r.sample?.memFree ?? 0)}</p>}
              <p>Free memory understates what is really available, because the file cache and the compressor are not in it. That is why this app warns about a second local model in a sentence and never refuses to start one.</p>
              {r.sample?.gpuPct != null && <p>GPU figures are the driver's own and count the whole machine, not only what a local model holds. A desktop this app cannot read them from shows none.</p>}
            </>}>These are the operating system's numbers.</SetNote>)}
          </section>
        )}

        {/* ── What is holding it ─────────────────────────────────────────────
            The answer to the question the readout above provokes. Rows are
            folded BY PROGRAM: twenty-three `claude` processes holding 11.7 GB
            is the answer somebody is looking for, and twenty-three identical
            rows is not. */}
        {on("memory") && <section className="set-group">
          <h3 className="set-title">What is holding it</h3>
          {sys?.procs ? (
            <>
              <div className="lrt-rows">
                {sys.procs.byMem.map((p) => (
                  <div className="lrt-row" key={`m-${p.name}`}>
                    <span className="lrt-name mono">{p.name}</span>
                    <span className="lrt-size">{gbText(p.rssBytes)}</span>
                    <span className="lrt-vram">{procFoldText(p)} · {p.cpuPct.toFixed(0)}% CPU</span>
                  </div>
                ))}
              </div>
              {why(<SetNote more={rssSumText(sys.procs.rssSumBytes, r.sample?.memTotal ?? 0)}>
                The {sys.procs.byMem.length} biggest of {sys.procs.count} processes{procAge != null ? `, read ${procAge}s before the rest` : ""}.
              </SetNote>)}
            </>
          ) : (
            // Switched off, unreadable, or a host that predates this — three
            // different facts, and the host words which. Never "nothing is
            // running", which is not a thing this can mean.
            // raw: a host-sent note may be "" (?? keeps it); SetNote would drop the empty box
            <span className="set-note">{sys?.procsNote ?? absentWords(r.sample, "its programs")}</span>
          )}
        </section>}

        {/* ── Disk space ─────────────────────────────────────────────────────
            One row per VOLUME, not per folder: home, the code root and the
            state dir are usually the same disk, and `holds` says so. Each bar
            is the whole volume, used against free, never fitted. */}
        {on("disk") && <section className="set-group" ref={focus === "disk" ? focusRef : undefined}>
          <h3 className="set-title">Disk space</h3>
          {sys?.disks ? (
            <>
              {sys.disks.volumes.map((v) => (
                <div className="sys-disk" key={v.path}>
                  <div className="lrt-row">
                    <span className="lrt-name"><HardDrive size={11} aria-hidden="true" /> {v.name}</span>
                    <span className="lrt-size">{diskSize(v.availBytes)} free</span>
                    <span className="lrt-vram">
                      {diskRowText(v)}
                    </span>
                  </div>
                  <div className="sys-bar" role="img" aria-label={`${v.name}: ${diskText(v)}`}>
                    <span className={`sys-seg ${diskLow(v) ? "sys-disk-low" : "sys-app"}`} style={{ width: `${diskUsedPct(v)}%` }} />
                    <span className="sys-seg sys-available" style={{ flex: 1 }} />
                  </div>
                  {diskLow(v) && (
                    <SetWarn>
                      {v.name} is nearly full{cut ? "." : " — builds, model downloads and the swap file are what fill the last of a disk, and a full one fails them part-way."}
                    </SetWarn>
                  )}
                  {v === diskShown && (
                    <SetNote as="span">
                      Under your limit of {diskMark} GB, so the desktop strip shows it. Change the limit in Settings › Look and feel.
                    </SetNote>
                  )}
                </div>
              ))}
              {why(<SetNote more="On a Mac free leaves out purgeable space (local snapshots, files iCloud can fetch again), so Finder may say more is free. What this app itself keeps on the desktop is listed on the Storage screen.">
                Free is what a program could still write.{diskAge != null ? ` Read ${diskAge}s before the rest.` : ""}
              </SetNote>)}
            </>
          ) : (
            // raw: a host-sent note may be "" (?? keeps it); SetNote would drop the empty box
            <span className="set-note">
              {sys?.disksNote ?? absentWords(r.sample, "its disks")}
            </span>
          )}
        </section>}

        {/* ── Temperature and fans ───────────────────────────────────────────
            Absent on macOS by default, and the sentence says why: the SMC
            sensors are root-only and a daemon that spawns your CLI has no
            business asking for a password. An unexplained blank reads as a bug
            in this app, which is why the note is as load-bearing as the row. */}
        {on("cpu") && <section className="set-group">
          <h3 className="set-title">Temperature and fans</h3>
          {sys?.thermal ? (
            <>
              <div className="lrt-rows">
                {tempText(sys.thermal.cpuTempC) && (
                  <div className="lrt-row">
                    <span className="lrt-name"><Thermometer size={11} aria-hidden="true" /> CPU</span>
                    <span className="lrt-size">{tempText(sys.thermal.cpuTempC)}</span>
                  </div>
                )}
                {tempText(sys.thermal.gpuTempC) && (
                  <div className="lrt-row">
                    <span className="lrt-name"><Thermometer size={11} aria-hidden="true" /> GPU</span>
                    <span className="lrt-size">{tempText(sys.thermal.gpuTempC)}</span>
                  </div>
                )}
                {sys.thermal.fans.map((f) => (
                  <div className="lrt-row" key={f.label}>
                    <span className="lrt-name"><Fan size={11} aria-hidden="true" /> {f.label}</span>
                    <span className="lrt-size">{f.rpm} rpm</span>
                  </div>
                ))}
              </div>
              {why(<SetNote as="span">
                Read by <span className="mono">{sys.thermal.source}</span>, a sensor tool this app does not own{thermAge != null ? `, ${thermAge}s before the rest` : ""}.
                {sys.thermal.fans.length === 0 ? " It reported no fans: a fanless machine, or a VM." : ""}
              </SetNote>)}
            </>
          ) : (
            <>
              {/* raw: a host-sent note may be "" (?? keeps it); SetNote would drop the empty box */}
              <span className="set-note">
                {sys?.thermalNote ?? absentWords(r.sample, "its temperature")}
              </span>
              {sys?.thermalFix?.map((cmd) => (
                <div className="cmd-copy" key={cmd}>
                  <code>{cmd}</code>
                  <CopyButton title="copy command" text={cmd} />
                </div>
              ))}
            </>
          )}
        </section>}
        {on("cpu") && sys?.thermal && (
          <>
            <LiveChart ats={ats} what="Temperature" top={100} fmt={tempAxis} rows sub="Across: time. Up: °C; lower is better."
              lines={[{ key: "cpu-t", label: "CPU", series: cpuTempSeries(s.samples) }, { key: "gpu-t", label: "GPU", series: gpuTempSeries(s.samples) }]} />
            <LiveChart ats={ats} what="The fans" whole fmt={rpmAxis} rows sub="Across: time. Up: turns a minute; lower is quieter." lines={fansAsDrawn(fanLines)} />
          </>
        )}

    </>
  );
  const notHerePart = (
    <>
        <section className="set-group">
          <h3 className="set-title">When the speed is missing</h3>
          <SetNote as="span">
            Tokens per second is shown while exactly one local model is loaded: the runner writes the
            speed to its log without naming the model, so with two loaded nobody can say whose it is.
          </SetNote>
        </section>
    </>
  );

  return (
    <div className="sheet">
      <SheetHead title={cut ? SUBJECT_TITLE[cut] : "This desktop"} icon={<Monitor size={ICON} />} onClose={wholeOver ? () => setWhole(false) : onClose}><StripsGear /></SheetHead>
      <div className="sheet-body">
        {/* The machine in one line. A cut's own figures stand on its cards instead; a loaded model has its card right below. */}
        {(!cut || !r.sample) && <p className={`lrt-verdict${r.stale ? " stale" : ""}`}>
          {r.sample ? machineText(r.sample, r.stale) : r.text}
        </p>}
        {/* The age line, and only when the reading is not current. A timestamp
            printed beside a live number is noise; printed beside a stale one it
            is the entire difference between a readout and a lie. */}
        {r.stale && r.at != null && (
          <SetNote as="p">
            Read {dur(r.at)} ago, at {hhmm(r.at)}
            {online ? "" : " — this device is not connected to the desktop right now"}.
            {s.seenAt != null && s.seenAt !== r.at ? ` Last frame from the desktop ${dur(s.seenAt)} ago.` : ""}
          </SetNote>
        )}

        {cut ? (
          <>
            {cut === "agents" && <><AgentsSection part="count" />{historyPart}<AgentsSection part="rows" onOpenSession={onOpenSession} /></>}
            {cut === "models" && <>{modelsPart}{modelsOverTime}{callersPart}</>}
            {(cut === "cpu" || cut === "memory") && <>{factsPart}{historyPart}{cpuPart}{r.sample && restPart}</>}
            {/* Its few rows are its figures of now. */}
            {cut === "disk" && <>{r.sample && restPart}{historyPart}</>}
            <div className="set-group"><Button onClick={() => setWhole(true)}>everything about this desktop</Button></div>
          </>
        ) : (
          <>
            {models.length > 0 && modelsPart}
            {/* One bar of spans moves every chart of the record, so they stand together under it. */}
            {historyPart}
            {modelsOverTime}
            {agentsPart}
            {models.length > 0 && callersPart}
            {cpuPart}
            {r.sample && restPart}
            <ReachOutages />
            {models.length > 0 ? notHerePart : <>{modelsPart}{callersPart}</>}
          </>
        )}
      </div>
    </div>
  );
}
