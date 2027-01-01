/** What `TokenStatsBody` is handed: the document, the reads' settled state and every optional door. */
import { type ReactNode } from "react";
import {
  type BillingProfile, type MeterSummary, type PeriodState, type TokenConvo, type TokenStatsDoc, type UsageBudget,
  type UsageHistoryDoc, type UsageInfo, type UsageReading,
} from "@waterplane/shared";
import { type ResourceState } from "@waterplane/kit";
import { type SourceId } from "./constants.ts";
import { type GuestLedger } from "./guests.ts";
import { type SpanSel } from "./span.ts";
import { type TokenFocus } from "./tokenFocus.ts";

/** What the core knows about the account's billing: the profile, and the budget with its dollar periods. */
export interface SpendView {
  profile: BillingProfile | null;
  budget: UsageBudget | null;
  periods: PeriodState[] | null;
}

export interface TokenStatsBodyProps {
  /** A Setup check door's aim: the span, the box to scroll to, the conversations to cut the costliest list to. */
  focus?: TokenFocus | null;
  /** Doors to what every turn carries (always-on context); drawn first in the scroll region. */
  doors?: ReactNode;
  /** The one line into the Setup check (phone only; VS Code has its own Findings view). */
  findingsLine?: ReactNode;
  afterOverTime?: ReactNode; // drawn after the Over time box: the phone's agent readings, none in VS Code
  /** Drawn first in the NOW block, above the limit windows — the VS Code panel's headline. */
  lead?: ReactNode;
  /** Drawn above one ledger tab's own view, by its id (VS Code: Copilot's plan and GitHub quota on Copilot Chat), or above the local runner's (`RUNNER_TAB`: its minute-by-minute charts). */
  ledgerLead?: (id: string) => ReactNode;
  /**
   * Whether this render has the desktop's live account readings at all. False draws no limit
   * windows, no week-since-reset card and no dollar period — the VS Code panel with no waterplane
   * host to ask: a bar with no reading would be a box claiming nobody scraped yet, which is a
   * different fact from "this side cannot scrape". The live spans need no flag: with no reading
   * there is no cut, so no chip.
   */
  liveWindows?: boolean;
  /** The usage readings per source (`world.usageReadings`): a source with one and no ledger gets a chip (`SourceWindows`). */
  readings?: readonly UsageReading[];
  /** The source the launcher chip's tap filtered this sheet to; null for a lone-claude tap or a plain open. */
  openedOn?: string | null;
  /** The `all` button: forget `openedOn` (the core's `clearTokensOn`). */
  onClearOn?: () => void;
  doc: TokenStatsDoc | null;
  /** Just enough of the read for `Empty` to word itself; a preview passes a
   *  settled one — which is why `inflight` is optional here and absent means
   *  "nothing is out", the only honest reading for a render with no host. */
  res: { state: ResourceState; age?: number | null; error?: string | null; inflight?: boolean; };
  /** The ledgers other extensions draw (`LedgerViewDef`), each with the document the host
   *  answered (null while it is being read). Optional so a static render needs only claude's. */
  guests?: readonly GuestLedger[];
  /** One tab per other backend that keeps a ledger of its own, and the sheet's rescan counter. */
  ledgerTabs?: { id: string; label: string }[];
  /** Ledger tab ids answered on this machine, not by the desktop (the VS Code panel's Copilot Chat):
   *  read even while `online` is false. */
  localLedgers?: readonly string[];
  fresh?: number;
  /** Both live windows, or null when nothing has been scraped yet. Optional so
   *  a static render of the charts needs no host snapshot. */
  usage?: UsageInfo | null;
  /** The billing profile and dollar periods. Absent (a static render, an older core) = a subscription's screen as ever. */
  spend?: SpendView;
  /** The host's own metered calls; drawn as one line under the totals when it has any. */
  hostSpend?: MeterSummary | null;
  /** A kept-readings history to draw instead of reading one — static renders
   *  only, same reason as `initialRange`. */
  usageHistory?: UsageHistoryDoc | null;
  /** The socket's verdict. Passed down so the history read is skipped rather
   *  than left to time out with the tunnel down. */
  online?: boolean;
  onRefreshUsage?: (quiet?: boolean) => void;
  /** Absent = no sheet head at all: the page around the body (the VS Code panel) owns the title and the re-read. */
  onClose?: () => void;
  onRescan: () => void;
  /** Which window the charts open on. Only a static render passes it — the
   *  "render it and look at it" step cannot click a filter chip, and a chart
   *  nobody can see rendered is a chart nobody checked. */
  initialSpan?: SpanSel;
  /** Which source the screen opens on. Same reason as `initialRange`, and the
   *  same rule: nothing in the app passes it, so every real open starts on
   *  Claude. */
  initialSource?: SourceId;
  /** The costliest-conversations list's doors — `TopConvos`. All optional: a
   *  static render has no session to start and no sheet to open. */
  nameOf?: (id: string) => string | undefined;
  onExplain?: (c: TokenConvo, title: string) => void;
  isLive?: (id: string) => boolean;
  /** Door to the context & cost sheet on a top-conversation row; falls back to `isLive`. */
  canOpen?: (id: string) => boolean;
  onOpenConvo?: (id: string) => void;
}
