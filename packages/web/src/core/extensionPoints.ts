/**
 * The ONE registry reader for the extension points that are not a sheet or a wire message: repo
 * actions, repo chips, session views, launcher items, the reader's actions, setup-row words and the token statistics sheet's ledger views (bound into
 * `ledgers.views()`, sdk, because the extension that draws them reaches core only through the SDK). Consumers (`RepoGroup`) import from here and
 * never the registry (`local/feature-boundary`); the setup-row words are BOUND into `setupRemedy.ts`'s
 * `setupRows()` for `SetupSheet`, the same way and for the same reason as the ledger views.
 *
 * Every table is LAZY. `features/setup` imports `SetupSheet`, which imports this, which would import
 * the registry, which imports `features/setup` — built at module load that is a cycle reading an
 * undefined `FEATURES`. Built on first call, the registry is long since initialised.
 */
import { logTag } from "@waterplane/shared";
import type { RepoTarget, SessionInfo } from "@waterplane/shared";
import { FEATURES } from "../features/registry.ts";
import { bindSetupRows, setupRowLookup, type SetupRowLookup } from "../setupRemedy.ts";
import { core } from "./api.ts";
import {
  createFailReporter, firstScreenEntries, createHideCheck, createLauncherItemTable, createMenuItemTable, createSecretFillerTable, createRepoActionTable, createRepoChipTable, createSessionViewTable, menuItemCatalog, setupRowDefs, dockEntries, type ContributedEntry, type DockEntry, type FirstScreenEntry, type HideCheck, type RepoActionItem,
} from "./featureRun.ts";
import { bindTurnActions, createReaderActionTable, createTurnActionTable, type ReaderActionEntry } from "./readerPoints.ts";
import { bindLedgerViews } from "../sdk/ledgers.ts";
import { bindSecretFillers } from "../sdk/secretFillers.ts";
import { approvalLineEntries, bindApprovalLines } from "../sdk/approvalLines.ts";
import { bindImageTextFeatures, bindPluginList } from "../sdk/extensions.ts";
import { pluginsLive, pluginsOn } from "../features/plugins";
import { bindMenuCatalog } from "../toolbar.ts";
import type { FeatureManifest, LedgerViewDef, SecretFillContext, TabMarkDef } from "../sdk/types.ts";

let actionTable: ReturnType<typeof createRepoActionTable> | null = null;
let chipTable: ReturnType<typeof createRepoChipTable> | null = null;
let rows: SetupRowLookup | null = null;
let views: readonly LedgerViewDef<any>[] | null = null;
let sessionViewTable: ReturnType<typeof createSessionViewTable> | null = null;
let launcherItemTable: ReturnType<typeof createLauncherItemTable> | null = null;
let menuItemTable: ReturnType<typeof createMenuItemTable> | null = null;
let secretFillerTable: ReturnType<typeof createSecretFillerTable> | null = null;
let hideCheck: HideCheck | null = null;

/** Built on first call and kept: what the tables above do with a `let` each. */
function lazy<T>(make: () => T): () => T {
  let made: { v: T } | null = null;
  return () => (made ??= { v: make() }).v;
}

/** ONE `hideWhen` check for every table below (and the ☰ catalog): a predicate that throws is said
 *  once per feature, not once per table. */
const hide: HideCheck = (c) => (hideCheck ??= createHideCheck(FEATURES, createFailReporter(true)))(c);

/** The menu lines extensions offer for this repo, registry order. */
export const repoActions = (repo: RepoTarget): RepoActionItem[] => (actionTable ??= createRepoActionTable(FEATURES, core, hide)).actions(repo);

/** The views extensions add to a session's header segment (`SessionViewDef`); [] when none does,
 *  which leaves the header exactly as it was. */
export const sessionViews = (sessionId: string): ContributedEntry[] =>
  (sessionViewTable ??= createSessionViewTable(FEATURES, core, hide)).views(sessionId);

/** The buttons extensions add to the launcher's header row (`LauncherItemDef`); [] when none does. */
export const launcherItems = (): ContributedEntry[] => (launcherItemTable ??= createLauncherItemTable(FEATURES, core, hide)).items();

/**
 * A tapped alert from plugin `pluginId` (a vault fingerprint ask has no session): open its screen
 * through its first launcher item, which for the vault is the home that shows live asks. An unknown
 * id, or an item that is unavailable right now, does nothing beyond the app being open. True if opened.
 * An item that lands an alert elsewhere than a tap in the menu says so (`LauncherItemDef.openFromNotice`).
 */
export const openPluginFromNotification = (pluginId: string): boolean => openFirstItem(pluginId, true);
/** The same screen, asked for by a tap that is no alert's. */
export const openExtensionScreen = (id: string): boolean => openFirstItem(id, false);
function openFirstItem(id: string, notice: boolean): boolean {
  const e = launcherItems().find((x) => x.feature === id && !x.unavailable);
  if (!e) return false;
  if (notice && e.openFromNotice) e.openFromNotice(); else e.open();
  return true;
}

/** The ☰ lines extensions add for this session (`MenuItemDef`), each keyed by its catalog id. */
export const menuItems = (active: SessionInfo): ContributedEntry[] => (menuItemTable ??= createMenuItemTable(FEATURES, core, hide)).items(active);
// `toolbar.ts` is imported by the registry's own features (`toolbarCfg`), so it reads the contributed
// catalog through a binding rather than importing this module — the same cycle as `setupRows`.
// Not cached: `hideWhen` can change with the plugin list.
bindMenuCatalog(() => menuItemCatalog(FEATURES, core, hide));

/** The buttons extensions add to the masked password field's row (`SecretFillerDef`); [] when none does. */
export const secretFillers = (ctx: SecretFillContext): ContributedEntry[] =>
  (secretFillerTable ??= createSecretFillerTable(FEATURES, core, hide)).items(ctx);
// The same buttons for an extension's own masked field (the live desktop's protected typing).
bindSecretFillers(secretFillers);

const approvalFail = createFailReporter(true);
/** The lines extensions add to another extension's approval cards (`ApprovalLineDef`); not cached: `hideWhen` follows the plugin list. */
bindApprovalLines(() => approvalLineEntries(FEATURES, hide(core()), (f, what, e) => approvalFail(f, what, e, core())));

/** What Welcome offers beside connecting a desktop (`main.tsx` hands it to `HostSetup`, which the registry's own features import). */
export const firstScreens = (at: { paired: boolean; passive: boolean }): FirstScreenEntry[] => firstScreenEntries(FEATURES, at);

/** The strips at the top of every screen (`core/DockBar.tsx`); not cached: `hideWhen` follows the plugin list. */
export const docks = (): DockEntry[] => dockEntries(FEATURES, hide(core()));

// Whoever draws a turn asks `readerPoints.ts`, never this module (the archive's reader is a registry feature's).
const turnTable = lazy(() => createTurnActionTable(FEATURES, core, hide));
bindTurnActions((turn) => turnTable().actions(turn));

/** What extensions do with words chosen in the reader (`ReaderActionDef`): its long-press menu and its pick bar; [] when none does. */
export const readerActions = (): ReaderActionEntry[] => readerTable().actions();
const readerTable = lazy(() => createReaderActionTable(FEATURES, core, hide));

let marks: { key: string; feature: string; d: TabMarkDef }[] | null = null;
/** Every tab mark def (`TabMarkDef`), registry order; [] when none, which leaves a tab as it was. */
export const tabMarks = () => (marks ??= FEATURES.flatMap((f) => (f.tabMarks ?? []).map((d) => ({ key: `${f.id}:${d.id}`, feature: f.id, d }))));

/** Every repo chip def drawn on this pass, registry order (`hideWhen` leaves a feature's out). */
export const repoChips = () => (chipTable ??= createRepoChipTable(FEATURES, core, hide)).chips();

/** The contributed setup-row words. */
export const setupRows = (): SetupRowLookup => {
  if (!rows) {
    rows = setupRowLookup(setupRowDefs(FEATURES));
    if (rows.refused.length) console.error(`${logTag} setup rows refused (they name a core guidance key or fix): ${rows.refused.join(", ")}`);
  }
  return rows;
};
// `SetupSheet` reads them through `setupRemedy.ts`'s `setupRows()`, never this module: it is drawn
// by `features/setup`, which the registry imports, so importing this would close a cycle.
bindSetupRows(setupRows);

/**
 * Every contributed ledger view, registry order. An id of `claude` (the sheet's own first tab) or one
 * an earlier manifest took is refused — two tabs reading one document would be one ledger counted
 * twice on the screen that exists to refuse that — and said once.
 */
export function ledgerViewDefs(features: readonly FeatureManifest[]): { views: LedgerViewDef<any>[]; refused: string[] } {
  const out: LedgerViewDef<any>[] = [];
  const refused: string[] = [];
  for (const f of features) {
    for (const v of f.ledgerViews ?? []) {
      if (v.id === "claude" || out.some((o) => o.id === v.id)) refused.push(`${f.id}:${v.id}`);
      else out.push(v);
    }
  }
  return { views: out, refused };
}

bindLedgerViews(() => {
  if (!views) {
    const r = ledgerViewDefs(FEATURES);
    if (r.refused.length) console.error(`${logTag} ledger views refused (claude, or an id already taken): ${r.refused.join(", ")}`);
    views = r.views;
  }
  return views;
});

// `useExtensionEnabled`/`isExtensionEnabled` (sdk) read the host's plugin list through this binding:
// sdk/ never imports a feature. `pluginsOn` starts from this host's cached last list (`features/plugins/logic.ts`).
bindPluginList(pluginsOn, pluginsLive);

// The annotator asks `sdk/extensions.ts`'s `useImageTextReader()`, never this module: importing the
// registry from the annotator closes a cycle through `features/images`.
bindImageTextFeatures(() => FEATURES);
