import { useState, type ComponentProps } from "react";
import { ChevronRight } from "lucide-react";
import { core, useStore, type AppsDoorCut } from "@waterplane/sdk";
import { Button, Empty, FilterBar, useOfflineGate } from "@waterplane/kit";
import { askable, grouped, groupOf, needsYou, ofRepo, ofRow, type AppRow, type Group } from "./appList.ts";
import { buildPlan } from "./appFlow.ts";
import { askAgain, buildApp, builds, putOn, turnOn, usedButton, wants } from "./appRun.ts";
import { decided, decidedApps, needsDesktop, settling } from "./appSwitch.ts";
import { ASK_QUESTION, askCard, askedYes, cutWords, GROUP_WORDS, REFUSED, rowLine, rowValue, rowVerb, STUCK_WORDS } from "./appWords.ts";
import { Bar, Offline, StopCard } from "./AppParts.tsx";
import type { Apps } from "./useApps.ts";
import { hold, openPage, setCut } from "./view.ts";

/** Every app in five short groups. What needs the person is on top, each with its one button. */
export function AppsList({ apps, res, cut, held }: { apps: Apps; res: ComponentProps<typeof Empty>["res"]; cut: AppsDoorCut; held: ReadonlyMap<string, Group> | null }) {
  const gate = useOfflineGate({ reads: true });
  const shown = cut.kind === "repo" ? ofRepo(apps.rows, cut.repo)
    : cut.kind === "waiting" ? apps.rows.filter((r) => (ofRow(held, r) ?? groupOf(r)) === "needs") : apps.rows;
  const groups = grouped(shown, held ?? undefined);
  const holdNow = () => hold(new Map(apps.rows.map((r) => [r.key, groupOf(r)])));

  if (!apps.rows.length) {
    return (
      <Empty res={apps.told ? undefined : res} thing="your repos' apps" noun="app list">
        No repo here builds an Android app yet. Once one does, its app shows up here.
      </Empty>
    );
  }
  return (
    <>
      {!apps.told && <Empty res={res} empty={false} noun="app list" />}
      <Offline gate={gate} />
      <StopCard stop={apps.stop} />
      {cut.kind !== "all" && (
        <FilterBar onClear={() => setCut({ kind: "all" })} clearLabel="show all">
          {cutWords(cut, cut.kind === "repo" ? shown.length : needsYou(shown).length, apps.rows.length)}
        </FilterBar>
      )}
      {cut.kind !== "repo" && !apps.stop && <AskOnce apps={apps} guard={gate.guard} />}
      {cut.kind === "waiting" && !shown.length && <p className="aa-text">No app waits for you now.</p>}
      {groups.map((g) => (
        <section key={g.group} aria-label={GROUP_WORDS[g.group]}>
          <h2 className="section aa-sec">{GROUP_WORDS[g.group]}{g.n ? ` · ${g.n}` : ""}</h2>
          {g.rows.map((r) => <AppLine key={r.key} apps={apps} row={r} onAct={holdNow} />)}
        </section>
      ))}
    </>
  );
}

function AppLine({ apps, row, onAct }: { apps: Apps; row: AppRow; onAct: () => void }) {
  const busy = apps.busy(row);
  const want = ofRow(useStore(wants), row);
  const build = ofRow(useStore(builds), row);
  const line = busy ? busy.title : want?.error ?? rowLine(row);
  const rec = want?.recId ?? row.next?.rec?.item.id;
  const verb = apps.stop === "access" || apps.stop === "route" ? null : busy ? null : rowVerb(row);
  const goOn = () => {
    onAct();
    if (busy?.stuck === "ask-again" && rec) askAgain(row.key, rec);
    else if (row.next) putOn(row.key, row.next);
  };
  const act = () => {
    if (!verb) return;
    onAct();
    core().say.track(`action:apps.${verb.verb}`);
    if (verb.verb !== "build") { if (row.next) putOn(row.key, row.next); return; }
    const plan = buildPlan(row, usedButton(row), apps.runs, apps.fams);
    if (plan.kind === "run") buildApp(row, plan); else openPage(row); // the page asks which button, or what it needs
  };
  return (
    <div className="aa-row">
      <button className="aa-go" onClick={() => openPage(row)}>
        <span className="aa-name">{row.label}</span>
        {line && <span className={`aa-sub${(want?.error || row.state === "failed") && !busy ? " bad" : ""}`}>{line}</span>}
        {!busy && build?.error && <span className="aa-sub bad">{build.error}</span>}
        {busy && <Bar pct={busy.pct} still={!!busy.stuck} />}
      </button>
      {busy?.stuck && rec ? <Button className="aa-pill" onClick={goOn} aria-label={`${STUCK_WORDS[busy.stuck]}: ${row.label}`}>{busy.stuck === "retry" ? "Go on" : STUCK_WORDS[busy.stuck]}</Button>
        : verb ? <Button className="aa-pill" onClick={act} aria-label={`${verb.label} ${row.label}`}>{verb.label}</Button>
        : <span className="aa-val">{busy ? "" : line ? "" : rowValue(row)}<ChevronRight size={16} /></span>}
    </div>
  );
}

/** Asked once, about the apps that were here before "updates by itself" came with the install. Never again for the same app. */
function AskOnce({ apps, guard }: { apps: Apps; guard: (verb: string, fn: () => unknown) => () => void }) {
  const [answered, setAnswered] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [refused, setRefused] = useState(false);
  const rows = askable(apps.rows, [...decidedApps(), ...useStore(settling)]);
  if (answered) return <p className="aa-ask" role="status">{answered}</p>;
  if (!rows.length) return null;
  const w = askCard(rows.map((r) => r.label));
  const yes = () => {
    const done = askedYes(rows.map((r) => r.label), rows.filter((r) => r.next && r.state === "update").length);
    setSaving(true);
    setRefused(false);
    void turnOn(rows).then((all) => {
      setSaving(false);
      setRefused(!all);
      if (all) setAnswered(done);
    });
  };
  const no = () => { decided(rows.map((r) => r.pkg ?? "")); setAnswered("They keep asking. Each app's page can switch it on."); };
  return (
    <div className="aa-ask">
      <p><b>{w.lead}</b> {ASK_QUESTION(rows.length)}</p>
      <p className="aa-sub">{refused ? REFUSED : w.names}</p>
      <div className="aa-btns">
        <Button className="aa-pill" onClick={needsDesktop(rows) ? guard("switch that on", yes) : yes}>{saving ? "Saving…" : w.yes}</Button>
        <Button onClick={no}>{w.no}</Button>
      </div>
    </div>
  );
}
