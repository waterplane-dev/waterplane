/**
 * What an extension CONTRIBUTES to core's screens: an annotator text reader, tab marks,
 * session-menu items, secret-field fillers and token-ledger views. Split out of `types.ts`,
 * which re-exports every name here, so no importer changes. Types only.
 */
import type { ComponentType } from "react";
import type { ReactNode } from "react";
import type { BackendInfo, SessionInfo } from "@waterplane/shared";
import type { CoreApi } from "./coreapi.ts";
import type { LauncherItemCount } from "./contributions.ts";
import type { ResourceState } from "../useRemoteResource.ts";
import type { DayPoint } from "../kit/chart/stats/splotDay.ts";

/**
 * Text recognition ON THE PHONE for the annotator: when a highlight, box or circle is finished,
 * core crops that mark's area from the clean picture (upscaled for small text, PNG) and asks.
 * The answer becomes the mark's `reads: "…"` — only if the person has not typed words for it
 * meanwhile, and never sent anywhere but the note. `null` or empty = nothing read; a throw, a
 * timeout or an abort is the same absence. `signal` aborts when the mark goes, the annotator
 * closes or 10 s pass. Never a desktop or cloud call (R-images-012, R-images-015).
 */
export interface ImageTextReader {
  read(crop: Blob, opts: { signal: AbortSignal }): Promise<string | null>;
}

/** An icon a contribution draws — wide enough for a lucide-react icon's own propTypes. */
export type ContributionIcon = ComponentType<{ size?: number | string }>;

/**
 * Whether a contributed view or item can open right now: `true`, or the SENTENCE why not ("Live
 * desktop needs macOS for now"). An unavailable entry is still DRAWN, looking like any other — its tap
 * shows the sentence. A greyed-out control is never the message (CLAUDE.md). Called on every render
 * of the header or launcher, so keep it a cheap read of state you already hold; a throw drops the
 * entry and is said once.
 */
export type Availability = true | string;

/**
 * A glyph on a session's tab (the strip and the open-tabs list) while that session waits on something
 * of this extension's — the vault's fingerprint asks the session made. Not a control: the tab's own tap
 * opens the session, whose header then carries the counted key (`MenuItemDef.useCount`) that opens
 * exactly those. The tab's ~85 px have no room for a number; the title says it.
 */
export interface TabMarkDef {
  id: string;
  icon: ContributionIcon;
  /** A HOOK, called once per render per tab: the sentence for the tab's title, or null = no mark. */
  useMark(sessionId: string): { title: string } | null;
}

/**
 * A line in a session's ☰ menu, joining the menu's catalog like a core line: the customize sheet
 * orders and hides it, and it can be pinned into the session header. Its id there is
 * `<manifest id>:<id>` and it is PERSISTED in every device's toolbar config, so renaming either
 * loses that device's placement. A core line never needs this: core lines are `toolbar.ts`'s catalog.
 */
export interface MenuItemDef {
  id: string;
  /** The menu line's words, beside its icon. Short. */
  label: string;
  icon: ContributionIcon;
  /** Lower first among the contributed lines, then registry order. Default 0. They follow the core
   *  lines until a device reorders them. */
  order?: number;
  /** Absent = always available. */
  available?(core: CoreApi): Availability;
  open(core: CoreApi, ctx: { active: SessionInfo }): void;
  /**
   * A HOOK, called once per render by the session header and the menu: what THIS session is waiting on
   * behind this line (the vault's asks this session made). n > 0 draws a counted badge on the menu line
   * AND lifts the line out of the ☰ into the header beside the bell — `LauncherItemDef.useCount`'s
   * grammar, cut to one session. A count is a filter: `openCount` lands on exactly what n counts.
   * Absent, null or n <= 0 = the plain menu line.
   */
  useCount?(active: SessionInfo): LauncherItemCount | null;
  /** The tap while `useCount` says n > 0: exactly what n counts. Absent = `open`. Ignored without `useCount`. */
  openCount?(core: CoreApi, ctx: { active: SessionInfo }): void;
}

/**
 * Where a password asked on a shell's screen (the compose bar's masked field) can come from besides
 * the keyboard — the first: a stored login. Drawn as a button on the masked field's row, only while
 * an ask is up. `open` picks and fetches however it likes (its own sheet, a fingerprint); it ends by
 * calling `ctx.fill(value)`, which puts the value into the MASKED FIELD and nowhere else — never a
 * draft, never history, never sent: the person still taps Send. `fill` returns false, and puts
 * nothing anywhere, once that ask is gone (the prompt answered, another session open) — a password
 * arriving late must never land on whatever is on screen by then. Keep no copy of the value.
 */
export interface SecretFillerDef {
  id: string;
  /** The button's words, beside its icon. Short: it shares the row with Send. */
  label: string;
  icon: ContributionIcon;
  /** Lower first, then registry order. Default 0. */
  order?: number;
  /** Absent = always available. */
  available?(core: CoreApi): Availability;
  /**
   * The button's words for THIS ask, in place of `label` ("fill with mac · johannes" — the one remembered for
   * this prompt); null = not drawn for this ask. Called on every render of the row: a cheap read of state
   * already held. A throw drops the button, said once.
   */
  labelFor?(ctx: SecretFillContext): string | null;
  /**
   * Several buttons from this one entry, each with its own words (the vault's named fill shortcuts), in place of
   * the single button and `labelFor`; [] = none drawn for this ask. A tap runs `openNamed` with that button's id.
   * Called on every render of the row, like `labelFor`: a cheap read of state already held.
   */
  namedFor?(ctx: SecretFillContext): readonly { id: string; label: string }[];
  openNamed?(core: CoreApi, ctx: SecretFillContext, id: string): void;
  open(core: CoreApi, ctx: SecretFillContext): void;
}

/** A contributed filler's button for one ask, as the compose bar draws it (`secretFillers` in the SDK). */
export interface SecretFillerEntry {
  /** `<manifest id>:<entry id>`, for React and `track`. */
  key: string;
  label: string;
  icon: ContributionIcon;
  /** Why it cannot run now, as a sentence (a toast on tap), or null. */
  unavailable: string | null;
  /** Contained: a throw is said once. */
  open(): void;
}

export interface SecretFillContext {
  /** The shell session that asked; null for a masked field that is no session's (the live desktop's protected typing). */
  sessionId: string | null;
  /** The line that asked (`Password:`), as the field's header shows it — or, with no session, what the field is for. */
  askLine: string;
  /** Put `value` into the masked field — true if it landed, false when that ask is gone. */
  fill(value: string): boolean;
}

/**
 * A backend's token ledger as its OWN extension draws it, inside the token statistics sheet
 * (`packages/extensions/token-stats`): a tab beside Claude Code's, a card on "All backends", and the
 * document behind both. The sheet owns the frame — the picker, the overview, the shared "show as"
 * state, the re-read — and the contributing extension owns everything that knows the document's
 * shape, because only it knows its kinds (five for opencode, never folded into claude's four).
 *
 * The document is `GET /api/tokenstats/<id>`, which the host answers generically from the store
 * reader the backend names (`BackendSources.ledger`) — so a view needs no route of its own, and core
 * never reads a field of it. **Never summed with another ledger**: the sheet has no total across
 * tabs, and nothing here hands one view another's document.
 *
 * Read through `ledgers.views()` (registry order; an id of `claude`, or one already taken, is refused
 * and said once). A backend with a view gets no generic ledger tab (`ledgerBackends`).
 */
export interface LedgerViewDef<D = unknown> {
  /** The backend id: the document is `GET /api/tokenstats/<id>`, the phone's copy is keyed by it. */
  id: string;
  /** The chip's and the card's name. */
  label: string;
  /** Whether the tab exists at all: the host answered, and there is something on the other side of
   *  the chip. False ⇒ the chip is ABSENT (never dimmed) and the screen reads as if there were no view. */
  hasData(doc: D | null): boolean;
  /** The "All backends" card's facts, in the ledger's OWN kinds (the sheet totals and splits them;
   *  `absent` is the sentence instead of figures). Drawn whether or not the tab exists. */
  summary(doc: D | null): LedgerSummary;
  /** The re-read button's title while this tab is on screen. */
  rescanTitle: string;
  /** The phone's IndexedDB copy: `shape` versions it (a bump drops every older copy) and `usable`
   *  refuses a truncated or foreign record — a cache MISS, never a document patched up with zeros. */
  cache: { shape: number; usable(doc: unknown): doc is D };
  /** The tab's body. */
  View: ComponentType<LedgerViewProps<D>>;
}

/** What one ledger card states: a sentence, or a total's parts with the last active day. */
export type LedgerSummary =
  | { absent: string }
  | {
      /** Each kind apart, in the ledger's own names — the sheet draws the split, never one kind folded into another. */
      kinds: Record<string, number>;
      turns?: number;
      /** The last local day with anything in it, `YYYY-MM-DD`; null = no dated activity. */
      lastDay: string | null;
      /** The sentence when every kind is zero — readable, nothing counted. */
      nothing: string;
    };

/** What the sheet hands a contributed view. */
export interface LedgerViewProps<D> {
  doc: D | null;
  /** The read, for `Empty`'s wording. */
  res?: { state: ResourceState; age?: number | null; error?: string | null };
  /** The sheet's one chart/values switch, shared by every tab. */
  table: boolean;
  onTable: (v: boolean) => void;
  /** This backend as the host describes it (its model catalogue), when it does. */
  backend?: BackendInfo;
  /** A width to draw at instead of measuring one — static renders only. */
  width?: number;
  /** The sheet's own pieces, so a guest tab reads in the same grammar (an extension cannot import another). */
  parts: LedgerViewParts;
}

/** The token statistics sheet's widgets, lent to a contributed view. */
export interface LedgerViewParts {
  /** One day series as columns, or as a cumulative area. */
  DayChart: ComponentType<{ pts: DayPoint[]; width: number; kind: "area" | "columns"; label?: string }>;
  /** A box whose head is the filter it is cut by. */
  ScopeCard: ComponentType<{ title: string; chips: ReactNode; caption?: ReactNode; children: ReactNode }>;
  /** The span a section is showing, repeated in its head. */
  ScopeTag: ComponentType<{ children: ReactNode; muted?: boolean }>;
}

/**
 * One line another extension adds to an APPROVAL card (a card that asks the person to approve
 * something, drawn by the extension that owns the ask): a fact the person should see before they
 * approve, never a gate. The card's owner draws every contributed line under its own facts, naming
 * none; the contributor never sees the card. A line refuses nothing and delays nothing ("nothing
 * applies itself"): it is words beside the verbs.
 */
export interface ApprovalLineDef {
  id: string;
  /** Lower first, then registry order. Default 0. */
  order?: number;
  /**
   * A React hook (called once per drawn card, every render, in a stable order): the line now, or null
   * for no line. May use its own stores and a ticking clock. A throw drops the line, said once.
   */
  useLine(): ApprovalLine | null;
  /**
   * The signed bytes this line rests on, verbatim as the contributor received them, or null: for an
   * approver that verifies them itself (a native check beside the fingerprint prompt). Never parsed
   * or re-serialised on the way. A throw reads as null.
   */
  attestation?(): string | null;
}

/** A contributed approval line as drawn. `tone`: `quiet` (a fact, no alarm), `ok`, `warn` (worth a look). */
export interface ApprovalLine {
  text: string;
  tone: "quiet" | "ok" | "warn";
  /** A tap on the line opens the contributor's own screen; absent = not tappable. */
  open?: () => void;
  /** Long-press words: what the line is and what a tap does. */
  title?: string;
}

/** A contributed approval line's def, keyed, as the card's owner reads it (`approvalLines` in the SDK). */
export interface ApprovalLineEntry {
  /** `<manifest id>:<def id>`, for React. */
  key: string;
  feature: string;
  useLine(): ApprovalLine | null;
  attestation(): string | null;
}
