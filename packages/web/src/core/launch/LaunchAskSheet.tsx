/**
 * "What should this one run?" — asked at the moment a session is started,
 * because the answer is not always the same one twice.
 *
 * The new-session defaults on the settings screen are a good answer for the
 * session you are not thinking about. They are the wrong shape for a person who
 * runs a cheap model for a quick question and an expensive one for the work
 * after it: changing a default, opening a session and changing it back is three
 * screens and one thing to forget, and forgetting it is silent — the session
 * starts, looks right, and is running the wrong binary until something about
 * the output feels off. So this is the same two controls, moved to where the
 * decision actually is, behind a switch (`waterplane.launchAsk`) that is OFF by
 * default: an app that asks a question nobody wanted is worse than one that
 * assumes.
 *
 * **Just this launch.** Answering here does not write the defaults back. That
 * is deliberate and is said on the sheet: a picker that quietly re-points the
 * defaults would make the NEXT session inherit a choice made for this one, which
 * is exactly the silent drift the sheet exists to remove. The settings screen
 * stays the one place a default is set.
 *
 * **…but it does REMEMBER.** Not writing the defaults back is not the same as
 * forgetting: re-posing the question with the same wrong-for-you answer
 * pre-filled every launch is the switch's cost paid again for a decision already
 * made, and it is why this sheet read as broken. The pair answered here is kept
 * per device in `LS.launchLast` and is where the two controls START next time
 * (`launchAskStart` — pure, tested, and it drops a pair whose backend this host
 * does not describe). The stored defaults remain what a launch that was never
 * asked about runs, which is the claim they were always making.
 *
 * **Closing starts nothing.** This sheet stands between a tap and a
 * `session.create`; there is no session yet and no queued op, so the × is a
 * cancel and says so. Nothing here is durable and nothing is sent from here —
 * `onStart` hands the opts back to the one create constructor
 * (`App.createOp` → `wireLaunch`), so a backend this host never described is
 * still stripped on the way to the wire.
 */
import { useEffect, useState } from "react";
import { Play, RefreshCw, Wallet } from "lucide-react";
import type { Effort, LaunchOpts, SessionBudget } from "@waterplane/shared";
import { SheetHead } from "../../Sheet";
import { LaunchPicker, launchOf, pickHasWheel } from "../../LaunchPicker";
import { BudgetField } from "../../BudgetField";
import { budgetChipWords, capOnBackend, keptOnEdit, launchSpendUnit, launchWindowsOff, type KeptCap } from "../../budgetInput";
import { CantInline } from "../../Unavailable";
import { backendUnavailable, launchAskStart, showBackendPicker, startableInstead, type BackendList } from "../../backendCaps";
import { LS, lsJson, lsSetJson } from "../../storage";
import { Hint } from "../../kit/Hint";
import { SetWarn } from "../../SettingsKit";

interface Props {
  /** What is about to be opened, for the sentence at the top. */
  title: string;
  /** Every backend this host described, or null when it described none. */
  backends: BackendList;
  /** The stored defaults — where the two controls START, never where they end. */
  defaults: LaunchOpts;
  /** A budget the caller already chose (the Send sheet's) — where the field STARTS. */
  budget?: SessionBudget;
  /** Start it, with the opts as answered here. `budget` is the answer too: a cap,
   *  or null for none — never undefined, so a cleared field cannot fall back to
   *  the caller's. */
  onStart: (launch: LaunchOpts, budget: SessionBudget | null) => void;
  /** Ask the desktop to look again at a backend that said unavailable. The
   *  answer is a fresh backends list, which re-renders this sheet. */
  onRecheck?: () => void;
  /** Close without starting anything. */
  onClose: () => void;
}

export function LaunchAskSheet({ title, backends, defaults, budget: startBudget, onStart, onRecheck, onClose }: Props) {
  // Set by "Check again", so the sheet can say it LOOKED when the sentence stays.
  const [asked, setAsked] = useState(false);
  // Read ONCE, in the initialiser: the sheet is mounted per ask, so the stored
  // pair is the starting point of this ask and never a value that changes under
  // the person while they are looking at it.
  const [start] = useState(() => {
    const last = lsJson<{ backend?: string; model?: string; effort?: Effort } | null>(LS.launchLast, null);
    const pair = launchAskStart(backends, defaults, last);
    // Effort rides with the remembered pair: kept only when the pair itself
    // was, so a dropped backend never leaves its effort behind on another.
    const kept = !!last && pair.backend === last.backend && pair.model === last.model;
    return { ...pair, effort: kept ? last.effort ?? defaults.effort : defaults.effort };
  });
  const [backend, setBackend] = useState<string | undefined>(start.backend);
  const [model, setModel] = useState<string | undefined>(start.model);
  const [effort, setEffort] = useState<Effort | undefined>(start.effort);
  const wheel = pickHasWheel(backend);
  // The caller's cap was chosen without this sheet's backend (the remembered pair may differ):
  // it crosses by the same rule as a tap on the picker — `capOnBackend`, the launch ask's shape
  // of `capOnStart` — and a cap that cannot ride is SET ASIDE in `kept`, never deleted:
  // `kept.said` names it, and picking a backend that carries it brings it back (design round 4).
  const [budgetStart] = useState(() => capOnBackend(startBudget, null, backends, null, start.backend));
  const [budget, setBudget] = useState<SessionBudget | null>(budgetStart.budget);
  const [kept, setKept] = useState<KeptCap | null>(budgetStart.kept);
  // Bumped when a cap is set aside or restored, so the open field shows what the cap now is
  // rather than holding the old number under the new backend's unit.
  const [budgetKey, setBudgetKey] = useState(0);
  const pickBackend = (to: string | undefined) => {
    if (to === backend) return;
    setBackend(to);
    const r = capOnBackend(budget, kept, backends, backend, to);
    if (r.budget !== budget) setBudgetKey((k) => k + 1);
    setBudget(r.budget);
    setKept(r.kept);
  };
  // Collapsed behind its chip, like the Send sheet's: most launches want none,
  // and a field this size is a screen of furniture between the model and Start.
  const [budgetOpen, setBudgetOpen] = useState(!!startBudget);
  const pickBackends = showBackendPicker(backends);
  // The host says this backend cannot start now (e.g. its runner is not
  // reachable): it stays listed, and the sentence REPLACES the Start button —
  // a launch that would fail is not offered, and the reason is on screen.
  const blocked = backendUnavailable(backends, backend);
  // …and the agents that CAN start here, offered by name rather than left for the person to find in the picker.
  const instead = startableInstead(backends, backend);
  // A refusal like "being installed right now" ends by itself a minute later, and the
  // hint below promises Start comes back on its own: keep asking while the sheet is up
  // and blocked. The host floors each probe at 2 s; the answer re-renders this sheet.
  useEffect(() => {
    if (!blocked || !onRecheck) return;
    const t = setInterval(onRecheck, 5_000);
    return () => clearInterval(t);
  }, [blocked, onRecheck]);
  return (
    // One question, one verb: Ctrl/Cmd+Return presses Start (`primaryKey.ts`).
    <div className="sheet" data-primary-key="">
      <SheetHead title="Start with…" onClose={onClose} />
      {/* Its own scroller: `#root` is fixed and clips, so on a phone shorter
          than the wheel + chips (an iPhone 17 is) Start was below the edge
          with nothing to scroll. */}
      <div className="sheet-scroll">
      <Hint>
        {title} — {pickBackends ? "which binary and which model" : "which model"}{wheel ? " and effort" : ""} this session runs.
        Just this one: your new-session defaults don’t change, and everything else about the
        launch ({wheel ? "permission mode" : "effort, permission mode"}) still comes from them.
      </Hint>
      <div className="form">
        <LaunchPicker backends={backends} defaults={defaults} nowLead="Starts on"
          value={{ backend, model, effort }}
          onChange={(p) => { pickBackend(p.backend); setModel(p.model); setEffort(p.effort); }} />
        {/* What this session may spend, subagents included — blank is none.
            Just this launch, like the model: nothing here is remembered. A
            percent unit is converted at the window's measured rate once the
            session is running, so it says so (no session to calibrate yet). */}
        <div className="sched-days budget-chip-row">
          <button className={`row-chip${budget ? " on" : ""}`} aria-pressed={budgetOpen} onClick={() => setBudgetOpen(!budgetOpen)}>
            <Wallet size={13} /> {budget ? budgetChipWords(budget) : "budget…"}
          </button>
        </div>
        {kept && <SetWarn>{kept.said}</SetWarn>}
        {budgetOpen && (
          <BudgetField key={budgetKey} initial={budget} onChange={setBudget}
            onEdit={() => setKept(keptOnEdit)} // any edit replaces a kept cap, parsed or not: nothing comes back over it
            windowsOff={launchWindowsOff(backends, backend)} spendUnit={launchSpendUnit(backends, backend)}
            calFor="A percent is converted from dollars at the window's measured rate once this session is running — until there is a fresh usage reading, nothing is held." />
        )}
        <Hint>
          Closing this starts nothing — nothing is queued until you press Start.
        </Hint>
      </div>
      </div>
      {/* Outside the scroller: Start is the verb the sheet exists for, and the
          wheel + chips + version row are taller than a desktop browser's
          side column too — it must never be below the edge. */}
      <div className="sheet-actions">
      {blocked ? (
        <>
          <div className="act-cants"><CantInline>{blocked}</CantInline></div>
          {instead.length > 0 && <Hint>Start it with another program this desktop has instead?</Hint>}
          {instead.map((b) => (
            <button key={b.id} className="send" onClick={() => { pickBackend(b.id); setModel(undefined); setEffort(undefined); }}>
              <Play size={14} /> Use {b.label}
            </button>
          ))}
          {onRecheck && (
            <button className="send" onClick={() => { setAsked(true); onRecheck(); }}>
              <RefreshCw size={14} /> Check again
            </button>
          )}
          {asked && <Hint>Asked the desktop to look again — if the sentence above is still here, it is still not reachable. This sheet keeps asking every few seconds; Start appears here by itself once it is.</Hint>}
        </>
      ) : (
      <button className="send" onClick={() => {
        // Remembered before the tap is resumed, and as a PAIR — `onStart`
        // hands control back to the caller that posed the question, which may
        // unmount this sheet on the same frame.
        lsSetJson(LS.launchLast, { backend, model, ...(wheel ? { effort } : {}) });
        onStart(launchOf(defaults, { backend, model, effort }), budget);
      }}>
        <Play size={14} /> Start {title}
      </button>
      )}
      </div>
    </div>
  );
}
