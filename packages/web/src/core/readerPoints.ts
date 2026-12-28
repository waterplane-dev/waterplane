/**
 * What extensions add to the reader (`TurnActionDef`, `ReaderActionDef`), over any registry: the pure tables, like
 * `featureRun.ts`'s and under its rules (`hideWhen` first, a throw drops or contains that one entry and is said once).
 *
 * `turnActions` is bound by `core/extensionPoints.ts`, the one registry reader, rather than read from it by whoever draws
 * a turn: the archive's reader is drawn by `features/tools`, which the registry imports, so that would close a cycle.
 */
import type { TranscriptTurn } from "@waterplane/shared";
import type { ContributionIcon, CoreApi, FeatureManifest, ReaderActionDef, TurnActionDef } from "../sdk/types.ts";
import { createFailReporter, createHideCheck, type HideCheck } from "./featureRun.ts";

/** One contributed button for one turn's head row. */
export interface TurnActionEntry { key: string; feature: string; icon: ContributionIcon; title: string; run(sessionId: string): void }

/** One contributed line for the reader's long-press menu and key for its pick bar. */
export interface ReaderActionEntry {
  key: string;
  feature: string;
  icon: ContributionIcon;
  menuLabel: string;
  barLabel: string;
  run(ctx: Parameters<ReaderActionDef["run"]>[1]): void;
}

/** Registry order. None for a turn nobody answered: a prompt still waiting for the CLI, a compaction's divider. */
export function createTurnActionTable(features: readonly FeatureManifest[], getCore: () => CoreApi, check?: HideCheck) {
  // The answer per turn object: the reader re-renders every second while a turn runs, and a turn object never changes.
  const defs = features.flatMap((f) => (f.turnActions ?? []).map((d) => ({ feature: f.id, d, offered: new WeakMap<TranscriptTurn, boolean>() })));
  const fail = createFailReporter(true);
  const hidden = check ?? createHideCheck(features, fail);
  const offers = ({ feature, d, offered }: { feature: string; d: TurnActionDef; offered: WeakMap<TranscriptTurn, boolean> }, turn: TranscriptTurn, c: CoreApi): boolean => {
    let yes = offered.get(turn);
    if (yes === undefined) {
      try { yes = d.available ? d.available(turn) === true : true; } catch (e) { yes = false; fail(feature, `turn action ${d.id}`, e, c); }
      offered.set(turn, yes);
    }
    return yes;
  };
  return {
    actions(turn: TranscriptTurn): TurnActionEntry[] {
      if (!defs.length || turn.queued || turn.marker === "compaction") return [];
      const c = getCore();
      const hide = hidden(c);
      return defs.filter((x) => !hide.has(x.feature) && offers(x, turn, c)).map(({ feature, d }) => ({
        key: `${feature}:${d.id}`, feature, icon: d.icon, title: d.title,
        run: (sessionId) => { const cc = getCore(); try { d.run(cc, { sessionId, turn }); } catch (e) { fail(feature, `turn action ${d.id}`, e, cc); } },
      }));
    },
  };
}

/** Registry order. */
export function createReaderActionTable(features: readonly FeatureManifest[], getCore: () => CoreApi, check?: HideCheck) {
  const defs = features.flatMap((f) => (f.readerActions ?? []).map((d) => ({ feature: f.id, d })));
  const fail = createFailReporter(true);
  const hidden = check ?? createHideCheck(features, fail);
  return {
    actions(): ReaderActionEntry[] {
      if (!defs.length) return [];
      const hide = hidden(getCore());
      return defs.filter((x) => !hide.has(x.feature)).map(({ feature, d }) => ({
        key: `${feature}:${d.id}`, feature, icon: d.icon, menuLabel: d.menuLabel, barLabel: d.barLabel,
        run: (ctx) => { const c = getCore(); try { d.run(c, ctx); } catch (e) { fail(feature, `reader action ${d.id}`, e, c); } },
      }));
    },
  };
}

let source: (turn: TranscriptTurn) => TurnActionEntry[] = () => [];

/** `core/extensionPoints.ts`'s, once. */
export function bindTurnActions(s: (turn: TranscriptTurn) => TurnActionEntry[]): void {
  source = s;
}

/** The buttons extensions add to this turn's head row; [] when none does, which leaves the row as it was. */
export const turnActions = (turn: TranscriptTurn): TurnActionEntry[] => source(turn);
