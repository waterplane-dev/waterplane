/**
 * `CoreApi`: what a feature may ask of the core, and the shapes its members take
 * (uploads, queue options, connection facts). Split out of `types.ts`, which
 * re-exports every name here, so no importer changes. Types only.
 */
import type { LauncherItemCount, LauncherItemDef, SessionViewDef } from "./contributions.ts";
export type { LauncherItemCount, LauncherItemDef, SessionViewDef };
import type {
  AuthState, BackendInfo, BacklogItem, BillingStatus, BudgetVerdict, PeriodState, ClientMessage, ClosedSession, Intent, LaunchIntent, LaunchOpts,
  MeterSummary, RecentSession, RepoTarget, Rescued, ScheduleEntry, SessionBudget, SendBlockReason, SessionInfo, StoreLoss, SweepScope, UpdateInfo, UsageBudget, UsageInfo, UsageReading,
} from "@waterplane/shared";
import type { OutboxEntry } from "../outbox.ts";
import type { Overlay } from "../routing.ts";
import type { LeaveReason } from "../backStep.ts";
export type { LeaveReason };
import type { SettingsGroupId } from "../settingsIndex.ts";
import type { SendSeed, SendTarget } from "../sendIntent.ts";
import type { RenderRetime } from "../RetimeBar.tsx";
import type { capReason, hasCap } from "../backendCaps.ts";
import type { askConfirm } from "../Confirm.tsx";
import type { showToast } from "../toast.ts";
import type { track } from "../usage.ts";

/**
 * The ClientMessages the host answers with `op.ack` — the durable ACTIONS.
 * Everything else stays fire-and-forget: an op is only worth queuing when
 * running it twice would be visibly wrong (two claude processes in one
 * worktree, an N-repo sweep run twice, a second full build).
 *
 * `session.reopen` is NOT one of them: nothing sends it and the host has no
 * handler, so an entry queued as that op would never be acked and would retry
 * until it aged out. Every reopen goes through `session.create` with
 * `resumeSessionId` (which resumes THAT conversation, not just the directory's
 * most recent one).
 */
// `intent.run` joins the set because it IS one host-side (`routes/work.ts`
// declares `durable: true`), and because it is now the ONE message behind
// "run it now" on a launch, a work item, a schedule and a build — four taps
// that were four ops, of which three were already durable and one was not.
// `intent.post` joins because it is the strongest of them host-side: `ok` is
// not sent until the row is on the desktop's DISK, which is the moment the
// phone may forget the words, and that promise is worth nothing if the message
// carrying it is dropped by a socket that was not open. It is the path a
// CHAINED send takes (`when.kind === "after"`) — the one shape whose trigger
// `backlog.add` cannot express — and its `intent.id` is a second at-most-once
// key that outlives the ack ledger, so a replay finds the row rather than
// queueing the work twice.
// `intent.requeue` joins for a reason the others do not have: it is the one
// backlog mutation that is SAFE TO DELIVER LATE. Every other one is live-only
// because a decision replayed an hour on is a decision about a situation that
// has moved on — but the host refuses a re-queue of anything that is not still
// `failed`, so a frame that lands an hour after the tap either finds the row
// exactly as the person left it or is refused outright. That refusal is the
// mechanism, not a courtesy, and it is what lets the button be drawn with the
// tunnel down instead of greyed out with its reason in a `title`.
//
// `backlog.name` joins on the same argument reached from the other end: a
// naming pass never writes over a field whose author is `hand`, and writing the
// same title onto the same row twice is the same row. There is no situation a
// late delivery can have moved on from — the worst it can do is spend one short
// toolless call on rows somebody has named in the meantime, which the pass
// itself then leaves alone.
//
// `signin.continue` joins on the `intent.requeue` argument: the host types only
// into sessions STILL waiting in the sign-in episode when the frame lands (the
// rest are named back in the receipt, never typed into), so a late delivery
// finds the situation as the person left it or is refused.
export type DurableOp = Extract<ClientMessage, { t: "session.create" | "fanout.run" | "fanout.followup" | "build.run" | "schedule.save" | "schedule.run" | "intent.run" | "intent.post" | "intent.requeue" | "backlog.name" | "signin.continue" }>;

/** A sheet id: every overlay a feature can own is already a member of `Overlay`
 *  in `routing.ts`, because the route stack and Back key on it. An in-repo
 *  EXTENSION's sheet ids are `feature:<manifest id>/<name>` (`featureSheetId`),
 *  and its `SheetDef.persisted` is always `false`. */
export type SheetId = NonNullable<Overlay>;

export type { SettingsGroupId };

/** What the phone knows about how it reached the desktop — the welcome frame's
 *  facts, for the Connection settings and the host tools. */
/** What `compose.seedDraft` did: `already` — the words were in the draft, nothing added;
 *  `leftCli` — CLI mode was on and is now off, so the box (and the words) show;
 *  `joined` — the draft already held words, which stay first. */
export interface SeedOutcome { leftCli: boolean; already: boolean; joined: boolean }

export interface ConnInfo {
  tailscaleIp: string | null;
  tailscaleBin: string | null;
  httpsUrl: string | null;
  lanIps: string[];
  hostPort: number;
  root: string;
  auth: AuthState;
  /** The browser certificate's name and end (ms), sent only to a socket that arrived by that name. Absent otherwise. */
  tlsName?: string;
  tlsNameUntil?: number;
}

/** `queueBacklog`'s argument: one backlog item, queued durably. */
export interface QueueBacklogOpts {
  text: string; repoDir: string; label?: string; fire?: boolean; autoFire?: boolean; targetSessionId?: string;
  /**
   * The WHOLE chain, `steps[0]` repeating `text`.
   *
   * A chain used to be N items, one per turn, which the repo's queue then ran
   * in order — right by accident, and wrong once every item opens its own
   * conversation: step 2 would land in a fresh session that had never seen
   * step 1. One item carrying the chain is what the host's `deliverChain`
   * runs, and the repeat of `text` is what keeps an older desktop running turn
   * one instead of nothing.
   */
  steps?: string[];
  /** The new session picks up the repo's last conversation (`--continue`). */
  resume?: boolean;
  /** The item's own *close its session when done*; absent follows the global
   *  setting (`Intent.closeWhenDone`), `false` is a real "keep it open". */
  closeWhenDone?: boolean;
  /** "Flag for follow up when done" (`BacklogItem.flagWhenDone`); absent = off. */
  flagWhenDone?: boolean;
  /** The budget the session this item opens is BORN with (`BacklogItem.budget`).
   *  Absent is none; it is not part of the launch options. */
  budget?: SessionBudget;
  /** The model/effort/backend the session this item opens starts with
   *  (`Intent.launch`) — already through `wireLaunch`. Absent = the desktop's
   *  new-session defaults. */
  launch?: LaunchOpts;
  /** Let this one row past the usage budget as it is added (`intent.waive`'s
   *  waiver, granted by the host). Absent = it waits for the budget. */
  pastBudget?: boolean;
  /** The row waits for a tap: nothing starts it by itself, whatever the backlog's auto switch says (`Intent.manual`). */
  hold?: boolean;
  /** The app filed these words from a rescue (`shared/rescued.ts`): marks the row, counts it on the launcher. */
  rescued?: Rescued;
  /** A fresh id the caller just minted (`queue.mintAckId`), with `track` so it can be followed
   *  (`fireFate`). Never an id that was sent before: the host re-acks that and runs nothing. */
  ackId?: string;
  track?: boolean;
}

/** Ordered background-upload buffer for the session image-annotate flow. */
export interface UploadBuf {
  repoId: string;
  /** relPath (or ref with note) per slot, in picked order; null = failed/pending. */
  slots: (string | null)[];
  started: number; // uploads dispatched
  done: number;    // uploads finished
  closed: boolean; // no more images will be added to this batch
  submit: boolean; // fire the compose send once the batch drains
  /** "queue": instead of submitting, add the compose text + refs as an auto-fire
   *  backlog item targeting `target` (runs when that session next goes idle). */
  queue?: boolean;
  ctrl: AbortController; // aborts every in-flight upload in this batch
  /** ackIds of the send-queue entries this batch parked — what "cancel uploads"
   *  has to drop, now that the bytes go through the queue rather than straight
   *  out over HTTP. */
  ackIds: string[];
  target?: { id: string; cwd: string }; // session the images were annotated for (submit target, immune to later nav)
  finalized?: boolean; // guard: refs already dropped into compose/submitted — never twice
  /** Why a slot came back empty. "Upload failed" is the one message here that
   *  says nothing about what to do next — the two real causes (this device
   *  couldn't PARK the bytes, or the image couldn't be read at all) want
   *  different reactions, so the first slot to fail records which it was. */
  fail?: string;
}

/** Byte-level progress of the uploads in flight, for the strip. */
export interface UploadProgress { sent: number; total: number; pct: number; kbps: number | null; waiting: boolean }

/** The upload buffer: image bytes on their way to the desktop's inbox. The
 *  bytes ride the send queue, so this is the queue's, not a feature's. */
export interface UploadApi {
  /** The progress label, null when nothing is in flight. */
  readonly uploading: string | null;
  /** How many uploads are parked — the only upload state Send still waits on. */
  readonly parking: number;
  readonly upProg: UploadProgress | null;
  /** The current batch, if one is open or draining. */
  current(): UploadBuf | null;
  /** The current OPEN batch for this repo, or a new one. */
  ensureUploadBuf(repoId: string): UploadBuf;
  queueUpload(buf: UploadBuf, src: Blob | Promise<Blob>, name: string,
    note?: string | Promise<string | undefined>, size?: { w: number; h: number }): void;
  /** Finish a batch once every slot has landed and it is closed. Idempotent. */
  settleUploads(buf: UploadBuf): void;
  cancelUploads(): void;
}

/**
 * What a feature may ask of the core. Each member IS the function of the same
 * name in `App.tsx`, not a wrapper around it — which is what keeps "one socket",
 * "one send path" and "one download button" true with features in the tree.
 */
/** A one-tap way back to the place a person left for a shell (`launch.focusShell`'s `back`). */
export interface ReturnTo {
  /** The place, as the chip says it after "back to" — the sheet's own name, lower case. */
  label: string;
  /** Re-open that place (a sheet's own opener, which restores its own state). */
  open(): void;
}

export interface CoreApi {
  conn: {
    /** The socket's own status, read live — never a copy taken at render. */
    readonly status: "connecting" | "open" | "closed";
    /** The ONE socket. A bare write from a tap is `local/no-silent-send`'s
     *  business; a tap goes through `liveSend`/`liveAsk` or the queue. */
    send(frame: ClientMessage): void;
    /** Write now or not at all — false, nothing queued, unless the socket is OPEN (a live question). */
    trySend(frame: ClientMessage): boolean;
    liveSend(frame: ClientMessage, done: string, blocked?: string): boolean;
    liveSendAll(frames: ClientMessage[], done: string, blocked?: string): boolean;
    liveAsk(frame: ClientMessage, blocked?: string): boolean;
    /** How the phone reached the desktop, as of the last welcome. */
    readonly info: ConnInfo;
  };
  /** The ONE send path. Durable ops and typed words go nowhere else. */
  queue: {
    /** A fresh ackId for a LIVE op the host acks by it (`assess.run`/`apply`):
     *  never queued, never retried — only what lets `op.ack` name the op. The
     *  queue core's own sends mint theirs inside it. */
    mintAckId(): string;
    /** The repo a queued row was written in, by id (null when unknown). */
    repoIdOf(e: OutboxEntry): string | null;
    /** Retire ONE row with no cascade — its words are safely somewhere else
     *  now (a re-fire made them a work item), and nothing may send it twice. */
    drop(ackId: string): void;
    /** Arm (with `armAll`, every held row too) and send; how many went. */
    flush(armAll?: boolean): number;
    /** Why nothing is sending right now, in words — or `fallback`. */
    idleReason(fallback?: string): string;
    /** New queued opens run one session at a time per repo — the preference
     *  and its switch (written through to the flusher's ref at once). */
    readonly serial: { readonly on: boolean; set(on: boolean): void };
    queueOp(op: DurableOp, laneKey: string, text: string,
      opts?: { cwd?: string; focus?: boolean; frontOfLane?: boolean; ackId?: string; serial?: boolean; track?: boolean }): boolean;
    submitInput(id: string, cwd: string, text: string, kind: "prompt" | "command", holdUntilIdle?: boolean): boolean;
    /** The send queue as of the last render. Components read `useQueueEntries()`. */
    readonly entries: readonly OutboxEntry[];
    /** Why each held lane is not sending — named, never a grey. */
    readonly blocked: ReadonlyMap<string, SendBlockReason>;
    /** Lanes whose session the desktop says is gone. */
    goneLanes(): string[];
    /** The one-line description of a queued entry, as the queue strip words it. */
    laneLabel(e: OutboxEntry): string;
    /** Answer a choice box on screen (typed via the queue). */
    answerPrompt(s: SessionInfo, data: string, label: string, submitBox?: boolean, choice?: number): void;
    /** One backlog item, queued durably. null = refused (it names an image that
     *  will never arrive): leave the words where they are. */
    queueBacklog(opts: QueueBacklogOpts): boolean | null;
    /** What a person does to a queued row. Each IS App's function of that name. */
    verbs: {
      sendQueuedNow(ackId: string): void;
      toggleHoldQueued(ackId: string): void;
      toggleSerialQueued(ackId: string): void;
      removeQueued(ackId: string, opts?: { mayHaveRun?: boolean }): boolean;
      editQueued(ackId: string, text: string): boolean;
      /** true = moved (false: gone, or refused in a toast). */
      retargetQueued(ackId: string, to: { sessionId: string; cwd: string; mode?: "input" | "backlog"; targetSessionId?: string }): boolean;
      restoreQueued(ackId: string): void;
      retryFailedQueued(): void;
      moveQueued(ackId: string, dir: -1 | 1): void;
      addPromptToQueuedCreate(ackId: string, text: string): void;
      scheduleQueueRows(scheduleId: string): OutboxEntry[];
      dropScheduleQueue(rows: readonly OutboxEntry[]): void;
    };
    uploads: UploadApi;
    /** Park bytes for a repo's inbox in `lane`; resolves to the path they WILL
     *  have, or null when this device could not hold them. The one upload path
     *  outside the batch buffer (`uploads`). */
    queueImageUpload(repoId: string, blob: Blob, filename: string, lane: string, cwd: string): Promise<{ relPath: string; ackId: string } | null>;
  };
  nav: {
    /** The overlay on top as of the last render — what the chatty-push guards
     *  (`build.output`) compare against. */
    readonly overlay: Overlay;
    open(o: SheetId): void;
    /** **A sheet may only close ITSELF** (`closeSheet` in App): a close that
     *  lands after the sheet's own action opened the next one is a no-op. */
    close(self: SheetId): void;
    attach(s: SessionInfo): void;
    /** Open a session straight into the READER (the launcher row's own verb,
     *  `useTermFeed`'s `openReader`): read mode set before the attach, and the
     *  turn outline up unless `outline` is false. */
    openReader(s: SessionInfo, outline?: boolean): void;
    /** **The one session close** (`useSessionVerbs`' `closeSession`): a
     *  running session is asked about first (`session.closecheck`, which
     *  confirms only when something would be lost), then `session.remove` —
     *  it lands in *Recently closed*. A person's tap only; never a new path. */
    closeSession(s: SessionInfo): void;
    openRepo(t: RepoTarget): void;
    openSend(seed: SendSeed): void;
    startSessionWithPrompt(cwd: string, title: string, prompts: string[], sequential?: boolean,
      launchOverride?: LaunchOpts, resume?: boolean, onCancel?: () => void, budget?: SessionBudget,
      /** Told the create's ackId once it is minted (after any launch ask) — what `lastAsk.ts` remembers. */
      onCreated?: (createAck: string) => void): void;
    /** The backlog, scoped to one worktree — and, with `ids`, cut to exactly
     *  those rows under `label` (a count is a filter). */
    openBacklogCut(cwd: string, ids?: string[], label?: string): void;
    /** A tapped alert from this plugin: opens its first launcher item (the vault's home shows live
     *  asks). Unknown id = nothing, and false — so a caller can land the tap somewhere else. */
    openPlugin(pluginId: string): boolean;
    /** One repo's health chart (the readings sheet's `repohealth` door). */
    openRepoHealth(repo: RepoTarget): void;
    /** The repo-readings checklist on one repo (null = the sheet's own choice), aimed; the setup feature's `openSetup`. */
    /** The skills & plugins switch on one repo, on its This repo tab or (`target: "all"`) its All repos tab; Claude Code only. */
    openSkills(repoId: string, target?: "repo" | "all"): void;
    /** The New sheet, on its project or clone tab (`newSheetTab.ts`); no tab = its first. */
    openNew(tab?: "repo" | "clone"): void;
    /** The Setup check sheet on a repo (null = machine and account), on a scope. */
    openSetupCheck(repoId: string | null, aim?: { scope?: "repo" | "machine" | "account"; weight?: "finding"; screen?: string }): void;
    openSetup(repoId: string | null, aim?: { region?: "setup" | "series" | "optins" | "watch" | "agents"; focus?: "findings" | "context-weight" }): void;
    /** The context & cost sheet for ONE session by id (null = the attached one); never attaches. */
    openContext(sessionId: string | null): void;
    /** Automation (the `schedule` sheet), cut to exactly these rules under `label`;
     *  `repoDir` when the cut IS one repo's, so the sheet's foot speaks for that repo. */
    openScheduleCut(ids: string[], label: string, repoDir?: string): void;
    /** A backlog row was fired by hand: jump to the session it lands in once
     *  the host says it is running (App's `wantNavRef` + fire-nav effect). */
    followFire(id: string): void;
    /** The pad, scrolled to one note and flashing it. */
    openPadAt(noteId: string): void;
    /** A Send seed is being composed — the sheet the annotator replaced is the
     *  Send sheet's, so closing it goes back there. */
    sendSeeded(): boolean;
    /** Activity, cut to these queue rows (or these row keys) under `label` —
     *  a count is a filter — or the whole list with no cut. */
    openActivity(cut?: { entries: readonly OutboxEntry[]; label: string } | { keys: readonly string[]; label: string }): void;
    /** The git screen (working tree) of one repo. */
    openGit(repoId: string): void;
    /** The build sheet of one repo (`features/build`'s `openBuildFor`); with
     *  `schedule`, a build rule's form opens on arrival (its card's *edit*). */
    /** The assessment sheet of one repo, READING its last run — never starting one
     *  (`features/backlog`'s `openAssessResult`; a notification tap lands here). */
    openAssess(repo: RepoTarget): void;
    openBuild(repo: RepoTarget, opts?: { schedule?: ScheduleEntry; run?: string }): void;
  };
  /** Session launch options and the one way to open a session in a folder. */
  launch: {
    /** Change the launcher's default options (persisted). */
    setOpt(patch: Partial<LaunchOpts>): void;
    /** The wire gate: strip what this host never described (`launchFor`). */
    wire(o: LaunchOpts): LaunchOpts;
    /** Returns the pending screen's session id it opened, or null when the tap
     *  waits on a launch question — seed that screen's words with
     *  `compose.seedDraft(id, …)`, never `insert` (the box is being left). */
    openCwd(cwd: string, title: string, resume?: boolean, resumeMode?: "continue" | "pick" | "fork",
      launchOverride?: LaunchOpts, resumeSessionId?: string): string | null;
    /** Kill this session and start it again on `patch`, as ONE durable
     *  `session.create` with `replaceSessionId` — the model sheet's relaunch.
     *  `quiet`: no sheet closed, no toast, focus only if `s` is on screen.
     *  `prompt`: the new session's first prompt, inside the same op. */
    relaunch(s: SessionInfo, patch: Partial<LaunchOpts>, opts?: { quiet?: boolean; prompt?: string }): void;
    /**
     * Switch to a plain shell tab on the desktop — for a sheet whose job is half on the phone and
     * half at a prompt (a command to run, a code to confirm). `key` is the caller's own name for
     * "its" shell: the tab it went to last is REUSED while alive, else a running shell in `cwd`
     * (default: the host root), else a fresh one is opened. `back` puts a one-tap "back to
     * <label>" on THAT shell's screen only, which calls `back.open()` — so a sheet and its shell
     * are one tap apart both ways. Never asks which model. Returns the shell's session id
     * (`pending:<ack>` while its open is still queued) — hand it to `compose.seedDraft(id, …)` to put
     * a line in that shell's box; null, with a toast, when this desktop has no shell (`shellCant`
     * says so ahead of the tap).
     */
    focusShell(key: string, opts?: { cwd?: string; title?: string; back?: ReturnTo }): string | null;
    /** Why this desktop cannot open a shell, as a sentence for `Unavailable` — or null. */
    shellCant(): string | null;
    /** Open a companion shell for `s` (its folder, its own tab, closed with `s`) — the burger's
     *  "companion shell". Returns its session id (`pending:<ack>` while queued) for
     *  `compose.seedDraft`; null, with a toast, when this desktop has no shell. */
    openCompanionShell(s: SessionInfo): string | null;
  };
  /** The terminal on screen. */
  term: {
    /** The local scrollback reconstruction; [] with no xterm mounted. */
    snapshot(): string[];
    /** The terminal's last reported grid — what a spawn is sized to. */
    geom(): { cols: number; rows: number };
  };
  /** The compose bar and the terminal on screen — App's, and read or added to
   *  here, never replaced: typed words are the last copy (`local/no-draft-clobber`). */
  compose: {
    /** The compose draft as of the last render. */
    readonly draft: string;
    /** Add to the draft (App's `insertCompose`) — never overwrites it. */
    insert(text: string): void;
    /** Add to session `sid`'s draft — the box if it is on screen, else its
     *  stored draft, read when that screen comes up. Use it after a navigation
     *  (`nav.attach`, `launch.openCwd`), where `insert` would type into the box
     *  being left and the incoming draft would replace it. Appends; the same
     *  words already there are not added twice (`already`). Leaves CLI mode,
     *  whose pad hides the box (`leftCli` — say so where it matters). */
    seedDraft(sid: string, text: string, opts?: { ownLine?: boolean }): SeedOutcome;
    /** Grow the box from exactly `from` to `to` — the demo's typing, one key at
     *  a time. Refuses (false, nothing changed) when the box no longer holds
     *  `from`: someone typed, and their words are the last copy. */
    typeOn(from: string, to: string): boolean;
    /** The compose bar's Send, as a tap on it: the box's words to the session on
     *  screen, now. Reads the box as of the last render. */
    send(): void;
    /** The live terminal grid as text; "" when no xterm is mounted (reader
     *  view, a sheet on top). Read it BEFORE opening a sheet, which unmounts it. */
    gridText(): string;
    /** Record a sent command in the compose history (↑ recalls it). */
    pushHistory(text: string): void;
    /** `outbox.ts`'s `removePadNotes` — the ONE pad delete (a tombstone, so the
     *  delete travels to the other device). A delete the store refuses is SAID by
     *  this binding (`padRemoveRefusal`: the note is still on the pad), so a
     *  caller's own receipt goes BEFORE the call, never after it. */
    removePadNotes(ids: readonly string[]): void;
    /** `outbox.ts`'s sheet drafts — the annotator's and the gallery's round
     *  trip into the Send sheet and the pad goes through the sheet's persisted
     *  draft. `seed` rescues first (`seedSheetDraft`), `append` only adds. */
    loadSheetDraft(key: string): string;
    seedSheetDraft(key: string, text: string, cwd?: string | null): "seeded" | "kept" | "refused";
    appendSheetDraft(key: string, ref: string): void;
  };
  world: {
    readonly sessions: SessionInfo[];
    readonly repos: RepoTarget[];
    /** When the host last answered for `repos` (epoch ms, 0 = never on this device): an empty
     *  `repos` is "not read yet" until then and "none" after — ask `listRead`, never the length. */
    readonly reposAt: number;
    readonly visibleRepos: RepoTarget[];
    readonly active: SessionInfo | null;
    readonly activeRepo: RepoTarget | null;
    readonly backends: BackendInfo[] | null;
    readonly recent: RecentSession[];
    readonly closed: ClosedSession[];
    readonly intents: Intent[];
    readonly launches: LaunchIntent[];
    readonly budget: { budget: UsageBudget; verdict: BudgetVerdict; periods?: PeriodState[]; loss?: StoreLoss } | null;
    /** Which billing profile the desktop's claude runs under (`billing.status`); null until the host says. */
    readonly billing: BillingStatus | null;
    readonly meter: MeterSummary | null;
    /** The last `/usage` reading (features/tokens owns it); null until the host has said. */
    readonly usage: UsageInfo | null;
    /** One reading per usage SOURCE with something to say (claude first); empty until the host has said. */
    readonly usageReadings: UsageReading[];
    /** The source a tap on a usage-chip segment asked the token statistics to open on; null = unfiltered. */
    readonly tokensOpenOn: string | null;
    /** The token statistics' `all` button and its close: forget `tokensOpenOn`. */
    clearTokensOn(): void;
    /** The launcher's current default launch options. */
    readonly launch: LaunchOpts;
    readonly update: UpdateInfo | null;
    /** The rule list (`features/schedule`), for the backlog's schedule chips. */
    readonly schedules: ScheduleEntry[];
    /** The backlog's rows (`features/backlog`) — Activity reads their check verdicts. */
    readonly backlog: BacklogItem[];
    /** The backlog's global auto switch (`backlog.list`'s `auto`, snapshotted) — the Automation foot reads it. */
    readonly backlogAuto: boolean;
    repoForCwd(cwd: string): RepoTarget | null;
    /** Rescan the host root for repos (and their setup badges). */
    refreshRepos(): void;
    /** The screen is a queued `session.create` (the pending session). */
    readonly pending: boolean;
    /** The launcher's visibility rule: not in a hidden repo, inside the focus window. */
    cwdVisible(cwd: string): boolean;
    sessionRepo(s: SessionInfo): RepoTarget | null;
    sessionRowTitle(s: SessionInfo): string;
    /** Absent optional caps INHERIT (`backendCaps.ts`) — ask, never read raw. */
    sessionCan(s: { backend?: string } | null | undefined, cap: Parameters<typeof hasCap>[2]): boolean;
    sessionCant(s: { backend?: string } | null | undefined, cap: Parameters<typeof capReason>[2]): string | null;
  };
  files: {
    /** The ONE download path (`download.ts`'s queue) — never an `<a download>`. */
    /** `src`: a file a plugin offered outside every repo (`api.offerFile`'s `path`) — fetched from
     *  there; `repoId`/`relPath` then only name the Downloads row (e.g. the plugin id and the file name). */
    downloadArtifact(f: { repoId: string; relPath: string; name: string; size?: number; mtime?: number; src?: string }): void;
    openArtifact(f: { repoId: string; relPath: string; name?: string; size?: number; mtime?: number }): void;
    viewImage(im: { repoId: string; relPath: string }, sessionId?: string): void;
    /** Upload straight to the repo's inbox; resolves to the refs that landed.
     *  `lane` defaults to the repo's `create:` lane (the Start sheet's). */
    attachForInbox(repo: RepoTarget, files: File[], lane?: string): Promise<string[]>;
    /** Attach files to the session ON SCREEN as the compose bar's paperclip
     *  does: pictures through the annotator, the rest uploaded with their paths
     *  in its box. `annotate: false` skips the annotator: every file goes
     *  straight up, its path in the box. `facts`: per file, what it is in words; sent beside its path. */
    attachFiles(files: File[], repoId: string, opts?: { annotate?: boolean; facts?: readonly string[] }): void;
    /** Open the annotator; the result lands back in the send or pad sheet. `facts` as for `attachFiles`. */
    annotate(repo: RepoTarget, files: File[], returnTo: "send" | "pad", facts?: readonly string[]): void;
    /** The outbox/inbox sweep for one repo; its × comes back to `back`. */
    openSweep(repoId: string, scope: SweepScope, back: SheetId): void;
    /** The annotator on an image a backlog row names; the marked copy swaps
     *  the path in the row. */
    editBacklogImage(it: BacklogItem, relPath: string): void;
    /** The repo tree opened straight into `file`, whose close returns to `back`. */
    browseTo(repoId: string, file: string, back: Overlay): void;
    /** Open a picture at a URL in the annotator (the session flow) — a
     *  desktop screenshot, a gallery file. */
    annotateUrl(url: string, name: string, repoId: string): void;
    /** The viewer on a repo file, returning to `back` when it closes. */
    openFileFrom(f: { repoId: string; relPath: string; mtime?: number }, back: SheetId): void;
  };
  /** The send core's pieces a sheet draws or seeds with — the one send surface
   *  (`SendSheet`), never a copy of it. */
  send: {
    /** The When editor for re-timing rows that exist (`SendSheet` in its
     *  re-time mode), drawn by the list that asked. */
    renderRetime: RenderRetime;
    /** A rule, as a send waiting to be re-decided (upserts on its id). */
    seedFromSchedule(e: ScheduleEntry): SendSeed;
    /** The same seed off the durable row (a timed row's *when*, an Activity edit). */
    seedFromIntent(i: Intent): SendSeed;
    /** Where a message that already had a destination should be aimed NOW:
     *  its session while that is live, else the repo it was written in. */
    targetFor(sessionId: string | undefined, cwd: string | undefined): SendTarget | undefined;
  };
  say: {
    toast: typeof showToast;
    track: typeof track;
    /** `Confirm.tsx` — never `window.confirm`. */
    confirm: typeof askConfirm;
  };
}
