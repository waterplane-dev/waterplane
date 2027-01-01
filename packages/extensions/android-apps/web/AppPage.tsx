import { useState } from "react";
import { Hammer } from "lucide-react";
import { core, deviceName, repoBuilds, useStore } from "@waterplane/sdk";
import { Button, useOfflineGate } from "@waterplane/kit";
import { whenText } from "@waterplane/shared";
import { ofRow, otherPhones, versionLines, type AppRow } from "./appList.ts";
import { buildPlan, type BuildPlan } from "./appFlow.ts";
import { askAgain, buildApp, builds, dropBuild, putOn, stopUpdate, turnOn, usedButton, wants } from "./appRun.ts";
import { needsDesktop, switchOff } from "./appSwitch.ts";
import { asksWords, KEY_WORDS, pageHead, REFUSED, STUCK_WORDS, switchWords, versionWords, VERB_WORDS } from "./appWords.ts";
import { Bar, Offline, StopCard, Toggle } from "./AppParts.tsx";
import { setLogDeviceName } from "./installLog.ts";
import type { Apps } from "./useApps.ts";

/** How many versions are listed before "show all". */
const FEW = 5;

/** One app: what is on this phone, the one next step, a build on request, the switch, and what was installed when. */
export function AppPage({ apps, row }: { apps: Apps; row: AppRow }) {
  const gate = useOfflineGate({ reads: true });
  const want = ofRow(useStore(wants), row);
  const build = ofRow(useStore(builds), row);
  const busy = apps.busy(row);
  const head = pageHead(row);
  const blocked = apps.stop === "access" || apps.stop === "route";
  const asks = asksWords(row);
  const [saving, setSaving] = useState(false);
  const [refused, setRefused] = useState(false);

  const flip = () => {
    core().say.track("action:apps.auto");
    setRefused(false);
    if (row.auto) { switchOff(row, apps.rows); return; }
    setSaving(true);
    void turnOn([row]).then((ok) => setRefused(!ok)).finally(() => setSaving(false));
  };
  const rec = want?.recId ?? row.next?.rec?.item.id;

  return (
    <>
      <div className="aa-top" role="status">
        <h2>{busy?.title ?? head.title}</h2>
        {(busy ? busy.detail : head.detail) && <p>{busy ? busy.detail : head.detail}</p>}
        {busy && <Bar pct={busy.pct} still={!!busy.stuck} />}
        {busy?.stuck === "ask-again" && rec && <Button className="aa-big" variant="primary" onClick={() => askAgain(row.key, rec)}>{STUCK_WORDS["ask-again"]}</Button>}
        {busy?.stuck === "retry" && row.next && <Button className="aa-big" variant="primary" onClick={() => row.next && putOn(row.key, row.next)}>{STUCK_WORDS.retry}</Button>}
        {busy?.stoppable && rec && <Button className="aa-big quiet" onClick={() => stopUpdate(row, rec)}>Stop the download</Button>}
        {!busy && want?.error && <p className="aa-bad">{want.error}</p>}
        {!busy && !blocked && head.verb && row.next && (
          <Button className="aa-big" variant="primary" onClick={() => row.next && putOn(row.key, row.next)}>{head.verb.label}</Button>
        )}
      </div>
      {row.next && !busy && blocked && <StopCard stop={apps.stop} />}
      {row.auto && apps.stop === "downloads" && <StopCard stop={apps.stop} />}

      {!busy && build?.error && (
        <div className="aa-pad">
          <p className="aa-bad">{build.error}</p>
          <div className="aa-btns">
            {build.runId && <Button onClick={() => openRun(row, build.runId)}>See why</Button>}
            <Button onClick={() => dropBuild(row)}>OK</Button>
          </div>
        </div>
      )}
      {!busy && row.facts && <BuildPart apps={apps} row={row} />}

      <Offline gate={gate} />
      {asks ? (
        <div className="aa-sw still"><span className="set-lbl">{asks.title}</span><span className="aa-sub">{asks.text}</span></div>
      ) : row.installed && (
        <Toggle label="Updates by itself" note={saving ? "Saving…" : refused && !row.auto ? REFUSED : switchWords(row.auto, apps.stop === "downloads")} on={row.auto}
          onChange={!row.auto && needsDesktop([row]) ? gate.guard("switch that on", flip) : flip} />
      )}

      <Versions apps={apps} row={row} />
      <Details row={row} />
    </>
  );
}

function openRun(row: AppRow, run?: string): void {
  const f = row.facts;
  const repo = core().world.repos.find((r) => r.id === f?.repoId) ?? core().world.repos.find((r) => r.repoName === f?.repoName);
  if (repo) repoBuilds.open(repo, run);
  else core().say.toast("That repo is not in this phone's list right now. Reload the start page, then try again.");
}

/** "Build a new version": one tap where one button makes this app, a one-time choice where several could. */
function BuildPart({ apps, row }: { apps: Apps; row: AppRow }) {
  const [picking, setPicking] = useState(false);
  const plan: BuildPlan = buildPlan(row, usedButton(row), apps.runs, apps.fams);
  const label = row.installed || row.next ? "Build a new version" : VERB_WORDS.build;
  const go = () => {
    core().say.track("action:apps.build");
    if (plan.kind === "run") buildApp(row, plan);
    else if (plan.kind === "pick") setPicking(true);
    else openRun(row);
  };
  const primary = !row.next && !row.installed;
  return (
    <div className="aa-pad">
      {picking && plan.kind === "pick" ? (
        <>
          <p className="aa-text flush">Which of the repo's buttons builds this app?</p>
          {plan.from.map((b) => (
            <Button key={b.id} className="aa-big quiet" onClick={() => { setPicking(false); if (b.asks) openRun(row); else buildApp(row, b); }}>{b.name}</Button>
          ))}
        </>
      ) : plan.kind === "none" ? (
        <>
          <p className="aa-text flush">This repo has no button that builds the app.</p>
          <Button className="aa-big quiet" onClick={go}>Add one</Button>
        </>
      ) : (
        <Button className={primary ? "aa-big" : "aa-big quiet"} variant={primary ? "primary" : undefined} onClick={go}><Hammer size={18} /> {label}</Button>
      )}
    </div>
  );
}

function Versions({ apps, row }: { apps: Apps; row: AppRow }) {
  const [all, setAll] = useState(false);
  const lines = versionLines(row, apps.tries);
  const others = otherPhones(row.pkg, apps.log, apps.me, Date.now());
  if (!lines.length && !others.length) return null;
  return (
    <section aria-label="Versions">
      <h2 className="section aa-sec">Versions</h2>
      {(all ? lines : lines.slice(0, FEW)).map((v) => {
        const w = versionWords(v);
        return (
          <div className="aa-row plain" key={`${v.at}:${v.file ?? ""}`}>
            <span className="aa-go"><span className="aa-name">{w.name}</span><span className={`aa-sub${v.ok ? "" : " bad"}`}>{w.how}</span></span>
            <span className="aa-val">{whenText(v.at)}</span>
          </div>
        );
      })}
      {!all && lines.length > FEW && <button className="link-btn aa-more" onClick={() => setAll(true)}>show all {lines.length}</button>}
      {others.map((o) => (
        <div className="aa-row plain" key={o.name}>
          <span className="aa-go"><span className="aa-sub">{o.name} has {o.version ?? "a build without a version"}</span></span>
          <span className="aa-val">{whenText(o.at)}</span>
        </div>
      ))}
    </section>
  );
}

/** The technical facts, folded: nothing here needs the person. */
function Details({ row }: { row: AppRow }) {
  const f = row.facts;
  const [name, setName] = useState(deviceName);
  const facts: [string, string][] = [
    ...(row.pkg ? [["Package", row.pkg] as [string, string]] : []),
    ...(f ? [["Repo", f.repoName] as [string, string]] : row.repo ? [["Repo", row.repo] as [string, string]] : []),
    ...(f ? [["Signed with", KEY_WORDS[f.key] ?? f.key] as [string, string]] : []),
    ...(row.next ? [["Newest file", row.next.name] as [string, string]] : []),
  ];
  return (
    <details className="aa-det">
      <summary>Details</summary>
      <dl>{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      <label className="aa-phone">
        This phone's name in the version lists
        <input value={name} maxLength={60} placeholder="for example: my phone" onChange={(e) => setName(e.target.value)}
          onBlur={() => { if (name.trim() !== deviceName()) setLogDeviceName(name.trim()); }} />
      </label>
    </details>
  );
}
