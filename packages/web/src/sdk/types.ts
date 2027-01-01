/**
 * The contract between `App.tsx` (the core) and a feature under `features/`.
 *
 * A feature is a folder that DECLARES what it adds — sheets, toolbar commands,
 * wire-message handlers, a boot hook — in one `manifest`, and reaches the rest
 * of the app only through `CoreApi`. Everything here is a TYPE: the values are
 * App's own functions, rebound on every render (`core/api.ts`), so a feature
 * calls the one socket, the one send queue and the one download path rather
 * than a copy of any of them. Reasoning: docs/notes/web-architecture.md.
 */
import type { ComponentType, ReactNode } from "react";
import type { HostMessage, RepoTarget, SessionInfo } from "@waterplane/shared";
import type { AppsDoor } from "./appsDoor.ts";
import type { LauncherItemDef, SessionViewDef } from "./contributions.ts";
import type { CoreApi, SheetId, SettingsGroupId, LeaveReason } from "./coreapi.ts";
import type {
  ApprovalLineDef, DockDef, FirstScreenDef, ImageTextReader, LedgerViewDef, MenuItemDef, ReaderActionDef, SecretFillerDef, TabMarkDef, TurnActionDef,
} from "./contribtypes.ts";
// The facade: every name that lived here still imports from here.
export type {
  ConnInfo, CoreApi, DurableOp, LauncherItemCount, LauncherItemDef, LeaveReason, QueueBacklogOpts, ReturnTo,
  SeedOutcome, SessionViewDef, SettingsGroupId, SheetId, UploadApi, UploadBuf, UploadProgress,
} from "./coreapi.ts";
export type {
  ApprovalLine, ApprovalLineDef, ApprovalLineEntry, Availability, ContributionIcon, DockDef, FirstScreenDef, ImageTextReader, LedgerSummary, LedgerViewDef, LedgerViewParts, LedgerViewProps,
  MenuItemDef, ReaderActionDef, ReaderMark, ReaderPick, SecretFillContext, SecretFillerDef, SecretFillerEntry, TabMarkDef, TurnActionDef,
} from "./contribtypes.ts";
/** Wire-message handlers, by `t`. They run AFTER App's own switch has handled
 *  the same frame, in registry order; a throw is contained to its feature. */
export type MessageHandlers = {
  [K in HostMessage["t"]]?: (msg: Extract<HostMessage, { t: K }>, core: CoreApi) => void;
};

export interface SheetDef {
  id: SheetId;
  /** Must agree with `PERSISTED_OVERLAYS` in `routing.ts` — `tools/webshape.test.mjs`
   *  checks it. Whether a reload may land back on this sheet is a route fact,
   *  and the route owns it; this is the feature saying which it expects. */
  persisted: boolean;
  /** `null` falls through to the screen underneath, exactly like `overlayViews`. */
  render: (core: CoreApi) => ReactNode | null;
  /** Runs once when this sheet stops being the one on top — clear a scope, drop
   *  a focus. Not on unmount of App. `reason` is the route's own decision
   *  (`backStep.ts`'s `announceLeaves`): `"close"` — gone, Back will not return to it
   *  (a covered sheet an unwind removes is told this too);
   *  `"cover"` — another screen was pushed over it and Back returns here. A handler
   *  that ignores the argument behaves as before (it runs on both). */
  onLeave?: (reason: LeaveReason) => void;
  /** Called when another screen is pushed OVER this sheet, before `onLeave`:
   *  returns what puts back the focus `onLeave` is about to drop, so a Back to
   *  this sheet shows what was on it (`backStep.ts`'s `keepCovered`). */
  keep?: () => () => void;
}

/** A toolbar entry's action. The item itself (label, icon) is still declared in
 *  `toolbar.ts`, which owns order and pinning; this is what its tap runs. */
export interface CommandDef {
  id: string;
  run: (core: CoreApi) => void;
}

/**
 * Rows a feature adds to one Settings group, in `order` (then registry order):
 * `order < 0` is drawn at the HEAD of the group, before the core's own rows,
 * `order >= 0` at its END; in Tools, `-10 <= order < 0` opens the door rack
 * (`core/settings/SettingsSheet.tsx` says where each band lands). `render` returns an element — any hook goes in
 * the component it returns, because it is called during the settings sheet's
 * render, after App's early return. Every row id it draws must be in
 * `settingsIndex.ts` (`settingsIndex.test.mjs` reads feature `*Settings.tsx`).
 */
export interface SettingsRowsDef {
  group: SettingsGroupId;
  order: number;
  render: (core: CoreApi) => ReactNode;
  /** An EXTENSION's catalogue entries for the row ids `render` draws (in
   *  `group`): it cannot add lines to `settingsIndex.ts`, and a row drawn
   *  without one is hidden by every search. In-repo features use the file. */
  rows?: readonly { id: string; label: string; keywords?: string }[];
}

/**
 * A session-toolbar item a feature draws itself (a stateful one — the generic
 * button is `toolbar.ts`'s entry plus a `CommandDef`). The item's id, label and
 * icon are still declared in `toolbar.ts`, which owns order and pinning.
 * `null` = not shown now; the core falls back to its own arm only when no
 * feature declares the id at all.
 */
export interface ToolbarItemDef {
  id: string;
  render: (core: CoreApi, ctx: {
    /** Drawn as a menu line (label shown), not as a header pin. */
    label: boolean;
    /** Shut the menu behind the tap (no-op for a pin). */
    dismiss(): void;
    /** Open the ☰ menu: how a pin whose content is a panel hands over to the menu line. */
    openMenu(): void;
    active: SessionInfo | null;
  }) => ReactNode | null;
}

/** One entry in a repo's "⋯" menu (main worktree only), drawn by the launcher's repo group. */
export interface RepoActionDef {
  id: string;
  icon: ComponentType<{ size?: number | string }>; // wide enough for a lucide-react icon's own propTypes
  /** The menu line, or null = not offered for this repo. Never a grey control: say nothing or say why. */
  label(repo: RepoTarget, core: CoreApi): string | null;
  title?(repo: RepoTarget): string;
  run(repo: RepoTarget, core: CoreApi): void;
  /** Which part of the menu it stands in: "work" beside Build and Backlog; absent = "Set up". */
  group?: "work";
}

/** One section on a repo's set-up page: the extension draws it, the page places it. */
export interface RepoSetupSectionDef {
  id: string;
  render: (repo: RepoTarget) => ReactNode | null;
}

/** What a repo chip says: a count, the cut it stands for, and the sentence under it. */
export interface RepoChipCount<F> {
  n: number; filter: F; title: string;
  /** A short word drawn before the number ("requirements 111") — a `title` is invisible on a phone. Keep it one word. */
  label?: string;
  /** The chip's whole words, number included ("2 waiting"), when the number does not simply follow `label`. Wins over `label`. */
  text?: string;
}

/** A count chip on a repo's group row. A count is a filter: the tap opens exactly those rows. */
export interface RepoChipDef<F = unknown> {
  id: string;
  icon: ComponentType<{ size?: number | string }>; // wide enough for a lucide-react icon's own propTypes
  /** A HOOK, called once per render by the core's chip component. null or n <= 0 = no chip. */
  useCount(repo: RepoTarget): RepoChipCount<F> | null;
  /** Open the sheet cut to `filter`; that sheet says "n of N — clear" (kit `FilterBar`). */
  open(repo: RepoTarget, filter: F, core: CoreApi): void;
}

/**
 * Words a row in a repo's setup checklist uses, contributed by an extension whose HOST half
 * contributes the row (`api.setupCheck`). The core's own fixes and guidance keys are refused.
 */
export interface SetupRowDef {
  /** The check id the host's row carries. */
  check: string;
  /** The fix id that row names — the one the Fix button runs. */
  fix?: string;
  /** The button's verb ("set up"). Absent: the generic "fix". */
  fixVerb?: string;
  /** The hand-to-agent verb ("update the list in this repo"). Absent: the generic one. */
  agentVerb?: string;
  /** What the agent is told for this check (`remedyPrompt`). Absent: the generic fallback. */
  guidance?: string;
  /** When set, the row's single hand-to-agent button calls this instead of opening Send with
   *  `remedyPrompt` — the extension's own path. Bulk hand-over still quotes `guidance`. */
  agent?(repo: RepoTarget, core: CoreApi): void;
}

export interface FeatureManifest {
  /** Equals the folder name under `features/` — `webshape.test.mjs` checks it. */
  id: string;
  sheets?: readonly SheetDef[];
  commands?: readonly CommandDef[];
  messages?: MessageHandlers;
  settings?: readonly SettingsRowsDef[];
  toolbarItems?: readonly ToolbarItemDef[];
  /** Runs once when App mounts. May return a cleanup. */
  boot?: (core: CoreApi) => void | (() => void);
  /** Menu lines in a repo's "⋯" menu. */
  repoActions?: readonly RepoActionDef[];
  /** Sections on a repo's set-up page (`set up this repo`), after the opt-in rows; one that has nothing to show for the repo draws null. */
  repoSetupSections?: readonly RepoSetupSectionDef[];
  /** Count chips on a repo's group row. */
  repoChips?: readonly RepoChipDef<any>[];
  /** Words for setup rows this extension's host half contributes. */
  setupRows?: readonly SetupRowDef[];
  /** `plugin.push` handlers by event, heard only when `msg.plugin === manifest.id`. A handler
   *  writes a store; it never forces an App render. A throw is contained and said once. */
  pushes?: Record<string, (data: unknown, core: CoreApi) => void>;
  /** Token ledgers drawn inside the token statistics sheet, one tab each (`LedgerViewDef`). */
  ledgerViews?: readonly LedgerViewDef<any>[];
  /** Segments in the session header beside `[Claude | Shell]` (`SessionViewDef`). */
  sessionViews?: readonly SessionViewDef[];
  /** Lines in the launcher's ☰ menu (`LauncherItemDef`). */
  launcherItems?: readonly LauncherItemDef[];
  /** Lines in a session's ☰ menu that join its catalog (`MenuItemDef`). */
  menuItems?: readonly MenuItemDef[];
  /** Buttons on the masked password field's row (`SecretFillerDef`). */
  secretFillers?: readonly SecretFillerDef[];
  /** Lines on another extension's approval cards (`ApprovalLineDef`). */
  approvalLines?: readonly ApprovalLineDef[];
  /** Marks on a session's tab in the strip and its row in the open-tabs list (`TabMarkDef`). */
  tabMarks?: readonly TabMarkDef[];
  /** Strips at the top of every screen, under core's own (`DockDef`). */
  docks?: readonly DockDef[];
  /** Buttons in a turn's head row in the reader (`TurnActionDef`). */
  turnActions?: readonly TurnActionDef[];
  /** A line in the reader's long-press menu and a key in its pick bar (`ReaderActionDef`). */
  readerActions?: readonly ReaderActionDef[];
  /** Screens an app with no desktop saved offers on Welcome (`FirstScreenDef`). */
  firstScreens?: readonly FirstScreenDef[];
  /** Reads the words inside a mark on an image, on the phone (`ImageTextReader`). Consulted only
   *  while this extension is switched on (`isExtensionEnabled(id)`); the first such one wins. */
  imageText?: ImageTextReader;
  /** True ⇒ its lines in core's chrome and their badge share are left out (`featureRun.ts` `createHideCheck`). */
  hideWhen?: (core: CoreApi) => boolean;
  /** Opens this extension's screen of the phone's own apps (`appsDoor.ts`; core reads it via `useAppsDoor()`). */
  appsDoor?: AppsDoor;
  /** Opens this extension's screen on one repo from the card of an opt-in offer, by offer id (core reads it via `useOptInDoor()`). */
  optInDoors?: Readonly<Record<string, (core: CoreApi, repoName: string) => void>>;
}
