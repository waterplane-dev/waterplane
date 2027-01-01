/**
 * Every writer of the backlog feature's stores, and every frame it sends that
 * is more than one line in a sheet's prop list.
 */
import { withoutPadNotes, type AssessChoices, type AssessRun, type AssessScope, type HostMessage, type RepoTarget } from "@waterplane/shared";
import { autoPlaces } from "../../autoSessions";
import { saveSnap } from "../../localState";
import { LS } from "../../storage";
import { dismissReceipt } from "../../kit";
import { core, mapWith, mapWithout } from "../../sdk";
import { onSlotAskList } from "../../slotAskStore";
import type { SlotCheck } from "../../slotCheck";
import { toastLeadsTo } from "../../toast";
import { assessRunToast } from "./logic";
import { assessBusy, assessRepo, assessRuns, assessScope, assessSlot, backlog, togetherAim, togetherAsked } from "./store";

// ── The host's pushes ────────────────────────────────────────────────

export function onBacklogList(msg: Extract<HostMessage, { t: "backlog.list" }>): void {
  const at = Date.now();
  backlog.set({
    items: msg.items,
    auto: msg.auto,
    waiting: msg.waiting ?? {},
    snapAt: at,
  });
  autoPlaces.set(msg.autoSlots ?? null);
  // So the list is there without a connection, with its age.
  saveSnap(LS.snapBacklog, {
    items: msg.items, auto: msg.auto, idleMs: msg.idleMs, at,
  });
  // The slot check's ask waits for exactly this: the list holding a row a
  // timed send just made, on the clock that send set (`slotAskStore.ts`).
  onSlotAskList(msg.items);
}

/**
 * One repo's newest run, pushed on every state change — and on every live
 * progress reading, about every 1.5 s. **A chatty push nothing on screen reads
 * keeps `prev`**: the only surface that reads `progress` is the assess sheet,
 * so while it is not on top a progress frame for the same running run is
 * dropped. Never swallowed: a status TRANSITION, a different `runId`, a `null`
 * run (discarded), a repo this map has never heard of, or anything at all while
 * the sheet IS open. Stale is not reachable: `openAssessFor` re-asks on open.
 */
export function onAssessState(repoDir: string, sent: AssessRun | null): void {
  const run = sent && withoutPadNotes(sent); // an older desktop's run may still judge pad notes
  const overlay = core().nav.overlay;
  assessRuns.set((prev) => {
    const cur = prev.get(repoDir);
    if (run && cur && overlay !== "assess"
      && cur.runId === run.runId
      && cur.status === "running" && run.status === "running") return prev;
    return run ? mapWith(prev, repoDir, run) : mapWithout(prev, repoDir);
  });
}

/** On (re)connect: which repos have an assessment, and in what state. Asked
 *  rather than pushed on hello — a proposal carries every judged item in full,
 *  and a device that never opens the sheet should not be sent one. */
export function askAssessStates(): void {
  togetherAsked.set(null); // its ack may have died with the old link; the states below say what became of it
  // eslint-disable-next-line local/no-silent-send -- welcome-only: runs from the welcome handler, nobody tapped anything
  core().conn.send({ t: "assess.state" });
}

/** One writer, so the busy set cannot say two things (see the store). */
function noteAssessOp(ackId: string): void {
  assessBusy.set(new Set(assessBusy.get()).add(ackId));
}

/** The receipt for a live assess op: App's `op.ack` calls this with every ack,
 *  and one that is not ours is ignored. */
export function onAssessAck(ackId: string): void {
  if (!assessBusy.get().has(ackId)) return;
  const next = new Set(assessBusy.get());
  next.delete(ackId);
  assessBusy.set(next);
}

// ── Doors ────────────────────────────────────────────────────────────

/**
 * The assessment sheet, and — only when there is nothing to read — the run that
 * fills it. A repo with a run (including one working right now, exactly when
 * you want to look) opens the sheet and spends nothing; the sheet's own
 * *run again* is the way to spend a second run, with the proposal on screen.
 */
export function openAssessFor(repo: RepoTarget, ids?: string[]): void {
  const c = core();
  const dir = repo.worktreePath;
  assessRepo.set(repo);
  assessScope.set(ids?.length ? ids : null);
  assessSlot.set(null);
  // Ask for this repo specifically: the connect-time sweep only carries repos
  // that already had a run, and this may be the first.
  c.conn.liveAsk({ t: "assess.state", repoDir: dir });
  c.nav.open("assess");
  if (assessRuns.get().get(dir)) return;
  runAssessment(dir, ids);
}

/**
 * The assessment sheet on whatever run the repo holds, spending nothing: a
 * finished-run notification's tap. Unlike `openAssessFor` it never starts a
 * run when the repo has none (a restarted host that lost the row).
 */
export function openAssessResult(repo: RepoTarget): void {
  const c = core();
  assessRepo.set(repo);
  assessScope.set(null);
  assessSlot.set(null);
  c.conn.liveAsk({ t: "assess.state", repoDir: repo.worktreePath });
  c.nav.open("assess");
}

/**
 * Start one. `assess.run` is durable on the wire (a retry that arrived twice
 * would pay twice for an agent reading a whole repo) but is sent LIVE rather
 * than queued: a tap with no link is refused with a sentence instead of being
 * replayed into a repo whose state has moved on by the time it flushes.
 * `quiet` is for a screen that shows the run's state itself: no receipt toast. The ack id, or null when not sent.
 */
export function runAssessment(repoDir: string, ids?: string[], scope?: AssessScope | null, quiet = false): string | null {
  const c = core();
  c.say.track("action:assess.run");
  const ackId = c.queue.mintAckId();
  // `ids` is the CUT the caller asked about; omitted entirely when there is
  // none, so an unfiltered run is byte-identical to what this always sent.
  const scoped = ids?.length ? ids : undefined;
  // A slot check names its slot as well as its ids (`AssessScope`); the host
  // re-derives the slot from its own rows and refuses a stale one in words.
  const slot = scoped && scope ? { scope } : {};
  const frame = { t: "assess.run", repoDir, ids: scoped, ...slot, ackId, firstSentAt: Date.now() } as const;
  if (quiet) {
    if (!c.conn.liveAsk(frame, "There is no connection. The check runs on the desktop.")) return null;
    noteAssessOp(ackId);
    return ackId;
  }
  if (!c.conn.liveSend(frame, assessRunToast(scoped), "no connection — the assessment runs on the desktop")) return null;
  // "… the proposal lands here": its row in the feed opens the RESULT, not the run's empty screen.
  const repoId = c.world.repos.find((r) => r.worktreePath === repoDir)?.id;
  if (repoId) toastLeadsTo(assessRunToast(scoped), { assessRepoId: repoId });
  noteAssessOp(ackId);
  return ackId;
}

/**
 * Apply the ticked decisions. Durable on the wire, live on this side: applying
 * starts work against a proposal that has to still be the current one.
 */
export function applyAssessment(run: AssessRun, choices: AssessChoices): void {
  const c = core();
  c.say.track("action:assess.apply");
  const ackId = c.queue.mintAckId();
  if (!c.conn.liveSend({ t: "assess.apply", runId: run.runId, choices, ackId, firstSentAt: Date.now() }, "applying your decisions…",
    "no connection — applying starts work on the desktop and can't be queued from here")) return;
  noteAssessOp(ackId);
}

/**
 * **The page of the items that start together** — from the list's *N start together* and the ask after a timed
 * send (which names the item it `added`). It starts nothing and spends nothing: the check is a button on it, and
 * what is in that check's way is said there in words (`togetherLogic.ts`'s `checkView`), never in a toast.
 */
export function openSlotCheck(c: SlotCheck, added: string | null = null): void {
  const k = core();
  const repo = k.world.repos.find((r) => r.worktreePath === c.repoDir) ?? k.world.repoForCwd(c.repoDir);
  if (!repo) { k.say.toast("that repo is not on this desktop's list any more"); return; }
  togetherAim.set({ repo, check: c, added });
  togetherAsked.set(null);
  // The send's own receipt ("It is in the backlog", Open) would stand over the buttons of the page that shows the item.
  dismissReceipt();
  // Off the link the page says so itself, in words that stay.
  if (k.conn.status === "open") k.conn.liveAsk({ t: "assess.state", repoDir: repo.worktreePath });
  k.nav.open("together");
}

/** *ask Claude to check them*: exactly the items on that page, no receipt toast, since the page says where it stands. */
export function askSlotCheck(c: SlotCheck): void {
  const k = core();
  k.say.track("action:together.check");
  const ackId = runAssessment(c.repoDir, c.ids, c.scope, true);
  if (ackId) togetherAsked.set(ackId);
}

/** The assessment sheet on this group's own run, over that page: *run again* there is this check again. */
export function openSlotResult(repo: RepoTarget, c: SlotCheck): void {
  const k = core();
  assessRepo.set(repo);
  assessScope.set([...c.ids]);
  assessSlot.set(c.scope);
  k.conn.liveAsk({ t: "assess.state", repoDir: repo.worktreePath });
  k.nav.open("assess");
}

/** The assessment sheet's own close — the one place its scope is cleared. */
export function closeAssess(): void {
  assessRepo.set(null);
  assessScope.set(null);
  assessSlot.set(null);
  core().nav.close("assess");
}
