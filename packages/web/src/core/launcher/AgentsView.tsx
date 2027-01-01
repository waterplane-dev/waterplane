/**
 * The start page's third view (R-tabs-031): who works, what waits for you, how the desktop is, what starts next. Calm on
 * top, the detail one tap away: a session's card opens it, a tile opens *This desktop* cut to that subject, and the whole
 * of that screen is the last row. It measures nothing of its own: every number is another screen's, read from its store.
 */
import { useEffect, type ReactNode } from "react";
import { Bot, Boxes, Check, ChevronRight, CircleDot, Cpu, HardDrive, Hourglass, Loader, MemoryStick, type LucideIcon } from "lucide-react";
import { datePattern, dayTimeText, lastLocalUse, type AgentCountHistory, type DiskVolume, type SessionInfo } from "@waterplane/shared";
import { api } from "../../api";
import { askHalt } from "../../features/halt";
import { ViewTiles } from "../../features/plugins";
import { AGENTS_SUB, agentsTitle, diskText, openLocalRt } from "../../features/tools";
import { rowFactsOf } from "../../rowFacts";
import { openWaiting } from "../../waitingWork";
import { when as itemWhen } from "../../waiting";
import { ago, baseName, dur, repoAccentStyle, stalenessNote, when } from "../../format";
import { Button } from "../../kit/Button";
import { statsOf, stepPts } from "../../kit/chart/time/steps";
import { TimeChart } from "../../kit/chart/time/TimeChart";
import { niceTop } from "../../kit/chart/time/timeGeom";
import { useHistory, useTimeView } from "../../kit/chart/time/useTimeView";
import { useLink } from "../../link";
import {
  acquireLocalRtWatch, cpuBusyPct, cpuSeries, diskToShow, freshSample, gbText, heldBytes, memAvailBytes, memTight, useDiskMark, useLocalRt, type LocalRtSnapshot,
} from "../../localRt";
import { askTabAttach, shownRepo, useSessionTabs, type SessionTab, type TabsSnapshot } from "../../sessionTabs";
import { shortModel } from "../../sessionFacts";
import { track } from "../../usage";
import { useRemoteResource } from "../../useRemoteResource";
import { agentLists, agentsHeadline, busiestSession, cpuAtLimit, machineLine, underName, waitText, workSince } from "./agentsWords";
import { nextTimed, timedKeys } from "../waitingCounts";
import { dateFmt } from "../../dateFmt";
import { usePref } from "../prefs";
import { curvesDrawn, SessionParts } from "../sessions/SessionParts";
import { ViewGear } from "../sessions/ViewGear";
import { LauncherChrome } from "./LauncherChrome";
import { OfflineCard } from "./LauncherHead";
import { agentsScroll } from "./startView";
import { StartTop } from "./StartTop";
import type { LauncherProps } from "./types";
import { useKeptScroll } from "./useKeptScroll";
import type { LauncherModel } from "./useLauncherModel";

/** "Thu 08:00" within the week, the date after it. */

export function AgentsView({ p, m, tabs, showList }: { p: LauncherProps; m: LauncherModel; tabs: ReactNode; showList: () => void }) {
  const list = useKeptScroll(agentsScroll, false);
  const lists = agentLists(p.sessions, p.backends);
  const all = useSessionTabs<TabsSnapshot>((x) => x).all;
  const byId = new Map<string, SessionTab>();
  for (const x of all) if (x.kind === "session") byId.set(x.tab.id, x.tab);
  // What a person added to each session (`agent-facts` in Settings), and the simulators they put on this page.
  const picks = usePref("agentFacts"), tileIds = usePref("agentTiles");
  const info = new Map(p.sessions.map((x) => [x.id, x]));
  const nameOf = (id: string): string | null => byId.get(id)?.label ?? null;
  const online = useLink((x) => x.online);

  // The desktop is measured while this page is up, also with the strip switched off.
  useEffect(() => acquireLocalRtWatch(), []);
  const rt = useLocalRt<LocalRtSnapshot>((x) => x, true);
  const mark = useDiskMark();
  const s = online ? freshSample(rt.last, rt.now) : null;
  const hot = cpuAtLimit(cpuSeries(rt.samples)), tight = !!s && memTight(s), lowDisk = diskToShow(s, mark);
  const busy = lists.working.length + lists.subagents > 0;
  const top = busiestSession(s), topName = top && nameOf(top.id);

  const next = nextTimed(m.work.items, Date.now(), NEXT), first = next[0], withTime = timedKeys(m.work.items);
  const line = machineLine({ cpu: !!s && hot, memory: tight, disk: !!lowDisk, busiest: topName, next: first && !busy ? itemWhen(first.nextAt!, Date.now()) : null });
  // An empty list is a claim: said only once this desktop has been heard from.
  const heard = p.reposAt > 0 || p.sessions.length > 0;

  const card = (id: string, cwd: string, icon: ReactNode, sub: string, o: { rest?: ReactNode; num?: ReactNode } = {}) => {
    const open = () => { track("action:agents.open"); askTabAttach(id); };
    const t = byId.get(id), repo = t?.repo ?? baseName(cwd), ses = info.get(id);
    const facts = ses ? rowFactsOf(ses, picks, Date.now(), dateFmt(), (o) => nameOf(o) ?? undefined) : [];
    // The curves end in the same total.
    const spent = picks.includes("curves") && curvesDrawn(ses?.contextSpark) ? undefined : t?.spent;
    return (
      <li key={id} className="ag-card" style={repoAccentStyle(repo)}>
        {/* raw: the whole head of the card is the door, and holds two columns no kit row has */}
        <button className="ag-head" title="open this session" onClick={open}>
          <span className="ag-text"><b>{t?.label ?? repo}</b><span className="ag-sub">{icon}{underName(t?.label ?? repo, shownRepo(repo), sub)}{facts.map((f) => <span key={f.key} title={f.title}> · {f.text}</span>)}</span></span>
          {o.num ?? (spent && <span className="ag-num" aria-label={`cost so far ${spent}`}>{spent}</span>)}
        </button>
        {ses && <SessionParts s={ses} name={t?.label ?? repo} picks={picks} onOpen={open} />}
        {o.rest}
      </li>
    );
  };

  return (
    <>
      <LauncherChrome off={m.navMenu}>
        <StartTop p={p} m={m} tabs={tabs} sessionsUp showList={showList} />
        {p.banners}
      </LauncherChrome>
      <div className="list start-page agents-page" ref={list.ref} onScroll={list.onScroll}>
        <OfflineCard p={p} />
        {heard && (
          <header className="ag-top">
            <div className="ag-top-line"><h2>{agentsHeadline(lists)}</h2><ViewGear view="agents" /></div>
            {online ? line && <p>{line}</p> : <p>As last seen: this phone is not connected to the desktop.</p>}
          </header>
        )}

        {lists.waits.length > 0 && (
          <Part title="Waits for you">
            <ul className="ag-list">
              {lists.waits.map((x) => card(x.id, x.cwd, <CircleDot size={13} className="ag-wait" aria-hidden />, x.asking?.at ? `asked ${ago(x.asking.at)}` : "", {
                rest: (
                  <>
                    <div className="ag-ask">
                      <p>{waitText(x) ?? "A dialog is open on its screen."}</p>
                      <Button variant="primary" onClick={() => { track("action:agents.answer"); askTabAttach(x.id); }}>answer</Button>
                    </div>
                    <Subagents of={x} />
                  </>
                ),
              }))}
            </ul>
          </Part>
        )}

        {m.blockedTotal > 0 && (
          <button className="ag-line" title="see why, and steer them" onClick={() => { track("overlay:limits"); p.route.setOverlay("limits"); }}>
            <Hourglass size={16} aria-hidden /><span>{m.blockedTotal} blocked: a limit, a sign-in or the network</span><ChevronRight size={16} aria-hidden />
          </button>
        )}

        {busy && (
          <Part title="Working now" side={<Button onClick={askHalt} title="stop every agent on this desktop, after showing what would stop">stop all</Button>}>
            {lists.working.length === 0 && <p className="ag-none">Only the subagents above.</p>}
            <ul className="ag-list">
              {lists.working.map((x) => {
                const since = workSince(x), subs = x.agents ?? [];
                const sub = [since ? dur(since) : subs.length ? "waits for its subagents" : x.shells ? "a command in the background" : "starting", subs.length ? `${subs.length} subagent${subs.length === 1 ? "" : "s"}` : ""].filter(Boolean).join(" · ");
                return card(x.id, x.cwd, <Loader size={13} className="spin ag-spin" aria-hidden />, sub, {
                  rest: <Subagents of={x} />,
                });
              })}
            </ul>
          </Part>
        )}

        {!busy && lists.finished.length > 0 && (
          <Part title="Finished last">
            <ul className="ag-list">{lists.finished.map((x) => card(x.id, x.cwd, <Check size={13} className="ag-done" aria-hidden />, x.lastTurnAt ? when(x.lastTurnAt) : ""))}</ul>
          </Part>
        )}

        <ViewTiles view="agents" ids={tileIds} />

        <Part title="This desktop">
          {s ? (
            <div className="ag-tiles">
              <Tile icon={Cpu} name="CPU" tone={hot ? "hot" : ""} value={`${Math.round(cpuBusyPct(s))}%`} pct={cpuBusyPct(s)} focus="cpu"
                note={top && topName ? `Busiest session: ${topName}, ${top.cores}${s.sys ? ` of ${s.sys.cores}` : ""} core${top.cores === 1 && !s.sys ? "" : "s"}` : s.sys ? `${s.sys.cores} cores` : ""} />
              <Tile icon={MemoryStick} name="Memory" tone={tight ? "warn" : ""} value={`${gbText(memAvailBytes(s))} free`} pct={100 - (memAvailBytes(s) / s.memTotal) * 100} focus="memory"
                note={`of ${gbText(s.memTotal)}${s.sys?.procs?.byMem[0] ? `. ${s.sys.procs.byMem[0].name} holds ${gbText(s.sys.procs.byMem[0].rssBytes)}` : ""}`} />
              <DiskTile s={s} low={lowDisk} />
              <ModelsTile s={s} />
            </div>
          ) : <p className="ag-none">{online ? "Reading the desktop…" : "No reading without a connection."}</p>}
        </Part>

        {next.length > 0 && (
          <Part title="Next" side={withTime.length > next.length && <Button onClick={() => { track("action:agents.timed"); openWaiting({ keys: withTime, label: `${withTime.length} at a set time` }); }}
            title="everything that starts at a set time">all {withTime.length} at a set time</Button>}>
            <ul className="ag-list">
              {next.map((it) => (
                <li key={it.key}>
                  {/* raw: the whole card is the door, and holds a time column no kit row has */}
                  <button className="ag-next" title="read all of it, change its time or stop it" onClick={() => { track("action:agents.next"); openWaiting({ item: it.key }); }}>
                    <b>{itemWhen(it.nextAt!, Date.now())}</b>
                    <span className="ag-text"><span className="ag-title">{it.title.slice(0, TITLE_MAX)}</span>{it.repo && <span className="ag-sub">{shownRepo(baseName(it.repo))}</span>}</span>
                    <ChevronRight size={16} aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          </Part>
        )}

        <DayChart />

        <button className="ag-line" title="every reading of this desktop on one screen" onClick={() => openLocalRt(undefined)}>
          <span>Everything about this desktop</span><ChevronRight size={16} aria-hidden />
        </button>
      </div>
    </>
  );
}

/** How many of what starts next are shown, and how much of each one's words. */
const NEXT = 3, TITLE_MAX = 160;

function Part({ title, side, children }: { title: string; side?: ReactNode; children: ReactNode }) {
  return <section className="ag-part"><div className="ag-part-head"><h3>{title}</h3>{side}</div>{children}</section>;
}

function Tile({ icon: Icon, name, value, note, pct, tone, focus }: {
  icon: LucideIcon; name: string; value: string; note: string; pct?: number; tone: "" | "warn" | "hot"; focus: "cpu" | "memory" | "disk" | "models";
}) {
  return (
    <button className={`ag-tile ${tone}`} title={`${name}: open the detail`} onClick={() => openLocalRt(focus)}>
      <span className="ag-tile-name"><Icon size={15} aria-hidden /> {name}</span>
      <b>{value}</b>
      {pct !== undefined && <span className="ag-bar" aria-hidden><i style={{ width: `${Math.min(100, Math.max(0, pct))}%` }} /></span>}
      {note && <span className="ag-sub">{note}</span>}
    </button>
  );
}

type Sample = NonNullable<LocalRtSnapshot["last"]>;

/** The disk that is under the person's limit, else the first one: the colour and the number are about the same disk. */
function DiskTile({ s, low }: { s: Sample; low: DiskVolume | null }) {
  const main = s.sys?.disks?.volumes[0], d = low ?? main;
  if (!d) return null;
  return <Tile icon={HardDrive} name="Disk" tone={low ? "warn" : ""} value={`${diskText(d.availBytes)} free`} pct={100 - (d.availBytes / d.totalBytes) * 100} note={`of ${diskText(d.totalBytes)}${d === main ? "" : `, ${d.name}`}`} focus="disk" />;
}

function Subagents({ of }: { of: SessionInfo }) {
  if (!of.agents?.length) return null;
  return (
    <ul className="ag-subs">
      {of.agents.map((a) => (
        <li key={a.id}>
          <Bot size={16} aria-hidden />
          <span className="ag-text"><span>{a.what}</span><span className="ag-sub ag-doing">{[shortModel(a.model), a.doing].filter(Boolean).join(" · ")}</span></span>
          <span className="ag-num">{dur(a.startedAt)}</span>
        </li>
      ))}
    </ul>
  );
}

/** Only on a desktop with a local runner: elsewhere "none loaded" would be about something that is not there. */
function ModelsTile({ s }: { s: Sample }) {
  const who = useRemoteResource("localcallers", (signal) => api.localCallers(signal), { cache: { shape: 1 } });
  if (!s.reachable) return null;
  const n = s.models.length;
  const last = (who.data?.available ? who.data.rows : []).map((c) => ({ c, at: lastLocalUse(c) ?? 0 })).sort((a, b) => b.at - a.at)[0];
  const note = n ? s.models.map((x) => x.name).join(", ") : last?.at ? `Last used ${ago(last.at)}${last.c.title ?? last.c.program ? `: ${last.c.title ?? last.c.program}` : ""}` : "";
  return <Tile icon={Boxes} name="Local models" tone="" value={n ? `${gbText(heldBytes(s.models))} held` : "None loaded"} note={note} focus="models" />;
}

/** The last 24 hours as the desktop recorded them; absent on a desktop that keeps no record. */
function DayChart() {
  // Read, cut and worded as *This desktop*'s own agents chart does it, so the two never name another peak or another minute.
  const { doc: h, res: rec } = useHistory<AgentCountHistory>("agentcount", useTimeView("24h"), api.hostAgentCount);
  const pts = h ? stepPts(h, h.total) : [], peak = statsOf(pts)?.max ?? 0;
  if (!h || !peak) return null;
  // An old copy is not "the last 24 hours": then the title says which, and the line under it how old and why.
  const old = rec.state === "cached" && !rec.inflight ? stalenessNote(rec, "count") : null;
  return (
    <Part title={old ? `Agents at once, 24 hours up to ${dayTimeText(h.to, datePattern())}` : "Agents at once, last 24 hours"}>
      <button className="ag-chart" title="other spans, and which sessions" onClick={() => openLocalRt("agents")}>
        <b>{agentsTitle(pts, h)}</b>
        <span className="tc-sub">{AGENTS_SUB}</span>
        <TimeChart still legend={false} h={104} label="agents at once over 24 hours" span={{ from: h.from, to: h.to }} stepMs={h.stepMs} top={niceTop(peak, true)} fmt={(v) => String(Math.round(v))}
          series={[{ key: "agents", label: "at work", color: "var(--chart-1)", pts }]} />
      </button>
      {old && <p className="ag-sub">{old}</p>}
    </Part>
  );
}
