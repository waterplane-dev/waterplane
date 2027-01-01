/**
 * What the start page's box does with the app: starts its words, opens the screen they
 * named, takes a start back. Every send is `dispatchIntent` or `queueBacklog`; the order around it is `startSend.ts`'s,
 * every decision `startLogic.ts` / `startPlan.ts` / `startUndo.ts`'s.
 */
import { repoShown, type PromptRouteScreen, type RepoTarget } from "@waterplane/shared";
import { withUploadSize } from "../../annNote";
import { showToast } from "../../toast";
import { track } from "../../usage";
import { effectiveMaxWidth, scaleForUpload } from "../../uploadScale";
import { SEND_DRAFT, type SendIntent, type SendTarget } from "../../sendIntent";
import { openBuildFor } from "../../features/build";
import { bindStartSink, markedRef, openBrowseFor, openGalleryFor } from "../../features/images";
import { openBacklogIn, openSchedules } from "../../waitingWork";
import { core } from "../../sdk";
import { clearSheetDraft, isSheetCopy, loadAdoptions } from "../../outbox";
import { repoOfCwd } from "../launcher/model.ts";
import { adoptedSession } from "../queue/adoptions";
import { fireAcksStore } from "../queue/fireFate.ts";
import { pendingLaneId } from "../queue/logic.ts";
import type { StartDeps } from "./types";
import type { HeldFile } from "./heldFiles.ts";
import type { StartChoices } from "./startLogic.ts";
import { filedWords, noRepoWords, planMeaning, startedWords, type StartPlan } from "./startPlan.ts";
import { handOver, type Handed, type Sent } from "./startSend.ts";
import {
  addStartWords, emptyStartBox, held, setStartAfterAdd, setStartChoices, setStartReceipt, setStarting, setStartUndoing, setStartWords,
  startChoices, starting, startOfferNow, startReceipt, startUndoing, startWords, type SentRecord, type StartUndoing,
} from "./startStore.ts";
import { UNDO_BACK, UNDO_BACK_ELSEWHERE, UNDO_SAID, UNDO_WAIT_MS, sentRow, undoSteps, undoWord, type SentRow } from "./startUndo.ts";

// ── Files ────────────────────────────────────────────────────────────

const HELD_FAILED = "That file could not be read, so it is not in the box. Pick it again.";
const HELD_IN_MEMORY = "This phone's storage is full: the file is in memory only. Start while the desktop is connected, or free some space.";

/** What the annotator, a paste, a drop or a picker hands this box (`filesForStart`). */
bindStartSink({
  hold: async (f, replaces) => {
    const h = await held.hold({
      ...f,
      // Shrunk now, not at the start: what is held is what is sent, and the note names the size the agent gets.
      prepare: async (raw, name, note) => {
        const s = await scaleForUpload(raw, name, effectiveMaxWidth().width);
        const size = s.width && s.height ? { w: s.width, h: s.height } : f.size ?? null;
        return { blob: s.blob, name: s.name, ...(note ? { note: withUploadSize(note, size) } : {}) };
      },
    }, replaces);
    if (!h) showToast(HELD_FAILED); else { setStartReceipt(null); if (!h.kept) showToast(HELD_IN_MEMORY); }
    return !!h;
  },
  // Read at the tap: the choices are the ones its button named.
  go: (mode) => {
    const o = startOfferNow.get(), to = mode === "free" ? o?.free : o;
    if (!to) return () => {};
    const at = Date.now();
    return () => setStartAfterAdd({ meaning: to.meaning, choices: to.choices, at });
  },
  // "Text only" on a picture that was held already: its words come instead of it.
  text: (block, replaces) => { addStartWords(block); if (replaces) void held.drop([replaces]); },
});

// ── The start ────────────────────────────────────────────────────────

/** Files already put into the queue for a repo, by their bytes: "More choices" parks them and the sheet may be closed
 *  again, and the next try must name the same path instead of sending a second copy. */
const parkedOnce = new WeakMap<Blob, Map<string, { relPath: string; ackId: string }>>();
/** The three steps both ways out of the box share. */
function steps(d: StartDeps, repo: RepoTarget | undefined, cwd: string, uploads: string[]) {
  return {
    park: async (f: HeldFile, lane: string) => {
      if (!repo) return null;
      const was = parkedOnce.get(f.blob)?.get(repo.id);
      // Gone from the queue is delivered; failed is not.
      if (was && d.queue.outboxRef.current.find((e) => e.ackId === was.ackId)?.status !== "failed") return was;
      const p = await d.queue.queueImageUpload(repo.id, f.blob, f.name, lane, cwd);
      if (p) { uploads.push(p.ackId); parkedOnce.set(f.blob, new Map(parkedOnce.get(f.blob)).set(repo.id, p)); }
      return p;
    },
    unpark: (ackId: string) => {
      if (!uploads.includes(ackId)) return;
      d.queue.removeQueued(ackId);
      for (const f of held.files.get()) for (const [id, p] of parkedOnce.get(f.blob) ?? []) if (p.ackId === ackId) parkedOnce.get(f.blob)?.delete(id);
    },
    ref: markedRef,
  };
}
/** After a refusal: a row the person took out of the queue would refuse every later try under the same path. */
const forgetParked = (files: readonly HeldFile[]): void => files.forEach((f) => parkedOnce.delete(f.blob));

/** A start waiting on a question the app asked on top (which topic, a hosted model): dropped when that question is gone
 *  from the screen without an answer. */
const asking: { drop: (() => void) | null } = { drop: null };
const upper = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
const repoAt = (d: StartDeps, cwd: string): RepoTarget | undefined => d.repos.find((r) => r.worktreePath === cwd);
/** Where an intent goes, and the repo whose inbox its files land in. A session may sit in a folder of its repo (a topic). */
function aimOf(d: StartDeps, t: SendTarget): { cwd: string; repo: RepoTarget | undefined } {
  const cwd = t.kind === "repos" ? t.dirs[0] ?? "" : t.cwd;
  return { cwd, repo: t.kind === "session" ? repoOfCwd(d.repos, cwd) ?? undefined : repoAt(d, cwd) };
}
const shown = (d: StartDeps, cwd: string): string => { const r = repoAt(d, cwd); return r ? repoShown(r) : cwd.split("/").pop() || cwd; };

export const CHANGED = "The button has just changed, so nothing was started. Look at it, then tap again.";

/** The one tap. Nothing leaves the box before the send path has taken it. `now`: the plan as it stands once every held file
 *  is known; where that is another one than was tapped, nothing starts. `chosen`: the choices on screen, kept for an Undo. */
export async function startIt(d: StartDeps, plan: Extract<StartPlan, { do: "send" | "backlog" }>, now: () => StartPlan = () => plan, chosen: () => StartChoices = startChoices.get): Promise<void> {
  if (starting.get()) {
    if (!asking.drop || core().nav.overlay) return;
    asking.drop();
    await Promise.resolve();
  }
  setStarting(true);
  try {
    await held.settled();
    if (planMeaning(now()) !== planMeaning(plan)) { showToast(CHANGED); return; }
    const files = [...held.files.get()], words = startWords.get();
    const choices = chosen();
    const target = plan.do === "send" ? plan.intent.target : null;
    const { cwd, repo } = aimOf(d, plan.do === "send" ? plan.intent.target : { kind: "repos", dirs: plan.dirs });
    if (files.length && !repo) { showToast("That repo is not on this desktop any more. Pick another one."); return; }
    // The lane the words will travel in, so the files are there first (`parkLane`).
    const lane = target?.kind === "session" ? target.sessionId : target?.kind === "repo" && plan.do === "send" && plan.intent.when.kind === "now" ? `create:${cwd}` : cwd;
    const before = new Set(d.queue.outboxRef.current.map((e) => e.ackId));
    const uploads: string[] = [];
    const out: { said: string; sentText?: string; create: string | null; rows: SentRow[] } = { said: "", create: null, rows: [] };
    const r = await handOver({ text: words, files, lane }, {
      ...steps(d, repo, cwd, uploads),
      send: async (text) => {
        const res = plan.do === "backlog" ? fileIt(d, plan.dirs, text, out) : await dispatch(d, plan.intent, text, out);
        out.rows = d.queue.outboxRef.current.filter((e) => !before.has(e.ackId) && e.mode !== "upload").map(sentRow);
        return res;
      },
    });
    if (!r.ok) { forgetParked(files); if (r.why) showToast(r.why); return; }
    settle(d, r, { files, words, choices, uploads, rows: out.rows, create: out.create,
      text: out.said ? upper(out.said) : startedWords(shown(d, cwd), !d.online),
      ...(d.online ? {} : { sentText: out.sentText ?? (out.said ? undefined : startedWords(shown(d, cwd), false)) }) });
  } finally { asking.drop = null; setStarting(false); }
}

/** After an accepted send: history, the files let go, the box empty, the receipt in its place. */
function settle(d: StartDeps, r: Extract<Sent, { ok: true }>, o: { files: SentRecord["files"]; words: string; choices: SentRecord["choices"]; uploads: string[]; rows: SentRow[]; create: string | null; sentText?: string; text: string }): void {
  core().compose.pushHistory(r.text);
  // "More choices" left its copy in the send sheet, and the words went from here instead.
  if (isSheetCopy(SEND_DRAFT)) clearSheetDraft(SEND_DRAFT);
  if (r.partly) {
    // Part of a sweep was refused (said by the send path): the words stay, for the repos that did not get them.
    const left = d.repos.filter((x) => r.partly!.includes(x.worktreePath)).map((x) => x.id);
    setStartChoices({ ...startChoices.get(), repos: { v: left, by: "you" } });
    return;
  }
  void held.drop(o.files.map((f) => f.id));
  // Typed while the files were being put away: those words were not sent, so they stay.
  const now = startWords.get();
  if (now === o.words) emptyStartBox();
  else if (now.startsWith(o.words)) setStartWords(now.slice(o.words.length).trimStart());
  const { create } = o, session = startReceiptSession(d, o.choices);
  setStartReceipt({
    text: o.text, sentText: o.sentText,
    ...(create ? { open: () => openStarted(d, create) } : session ? { open: session } : {}),
    sent: { rows: o.rows, uploads: o.uploads, words: o.words, choices: o.choices, files: o.files },
  });
}

/** The session a send went into, as the receipt's "open". */
function startReceiptSession(d: StartDeps, c: SentRecord["choices"]): (() => void) | null {
  const id = c.session.v;
  return id ? () => { const s = core().world.sessions.find((x) => x.id === id); if (s) d.attach(s); else showToast("That session has closed."); } : null;
}
function openStarted(d: StartDeps, create: string): void {
  if (d.queue.outboxRef.current.some((e) => e.ackId === create)) { d.queue.enterPending(create); return; }
  const id = adoptedSession(loadAdoptions(), pendingLaneId(create)), s = id ? core().world.sessions.find((x) => x.id === id) : undefined;
  if (s) d.attach(s); else showToast("That session has closed.");
}

function dispatch(d: StartDeps, intent: SendIntent, text: string, out: { said: string; create: string | null }): Promise<Handed> {
  return new Promise<Handed>((done) => {
    const { cwd, repo } = aimOf(d, intent.target);
    const canceled = (): void => { showToast("Nothing was started. Your words are still here."); done(false); };
    asking.drop = canceled;
    const r = d.sender.dispatchIntent({ ...intent, prompts: [text] }, {
      cwdHint: cwd || null, repoId: repo?.id ?? null,
      stay: { said: (t) => { out.said = t; }, created: (ack) => { out.create = ack; done(true); }, canceled },
    });
    const kept = typeof r === "object" ? (r.target.kind === "repos" ? r.target.dirs : []) : null;
    if (kept) done({ keep: kept });
    // A new session may ask first (a workspace's topic, a hosted model): `created` or `canceled` answers then.
    else if (r === false || intent.target.kind !== "repo" || intent.when.kind !== "now") done(r === true);
  });
}

function fileIt(d: StartDeps, dirs: readonly string[], text: string, out: { said: string; sentText?: string }): Handed {
  const done: string[] = [];
  let offline = false;
  for (const dir of dirs) {
    const q = d.queue.queueBacklog({ text, repoDir: dir, label: text.slice(0, 40), hold: true, track: true });
    if (q === null) return done.length ? { keep: dirs.filter((x) => !done.includes(x)) } : false;
    offline ||= q;
    done.push(dir);
  }
  out.said = filedWords(done.map((x) => shown(d, x)), offline);
  out.sentText = filedWords(done.map((x) => shown(d, x)), false);
  return done.length > 0;
}

/** Take the last start back. What never left this phone is out at once, and the words return; for a row the desktop holds
 *  they return only on its word that the row was called off before it started (`undoHeard`). */
export function undoStart(d: Pick<StartDeps, "queue" | "intents" | "liveSendAll">): void {
  const sent = startReceipt.get()?.sent;
  const steps = sent && undoSteps(sent.rows, d.queue.outboxRef.current, fireAcksStore.get(), d.intents);
  if (!sent || !steps) { showToast("Too late to undo: it has begun."); return; }
  track("action:start.undo");
  const rows = steps.filter((s) => s.from === "desktop"), mine = steps.filter((s) => s.from === "queue");
  // The desktop's first: with no link nothing has been touched yet.
  if (rows.length && !d.liveSendAll(rows.map((s) => ({ t: "intent.cancel", id: s.id })), "Asked the desktop to take it back.", "No connection, and the desktop has it already. Undo works when it is reached.")) return;
  // A row the queue will not give back says why itself.
  const out = mine.filter((s) => d.queue.removeQueued(s.ackId)).length, left = mine.length - out;
  if (rows.length) { setStartUndoing([...startUndoing.get().filter((u) => u.sent !== sent), { sent, rows, left, at: Date.now() }]); return; }
  if (!left) putBack(d, sent);
  else if (out) saidOf(sent, UNDO_SAID.part);
}

/** Words, files and choices into the box again. False: it holds something else by now, and nothing may be written over that. */
function putBack(d: Pick<StartDeps, "queue">, sent: SentRecord): boolean {
  const line = startReceipt.get();
  if (startWords.get() || held.files.get().length || starting.get() || (line?.sent && line.sent !== sent)) return false;
  // The files' own rows go too, where they have not left yet; the box holds the bytes itself.
  for (const u of sent.uploads) if (d.queue.outboxRef.current.some((e) => e.ackId === u && e.status === "queued")) d.queue.removeQueued(u);
  forgetParked(sent.files);
  void held.restore(sent.files);
  setStartWords(sent.words);
  setStartChoices(sent.choices);
  setStartReceipt(null);
  return true;
}
/** How an Undo ended, in the start's own line, or as a toast once that is gone. */
function saidOf(sent: SentRecord, text: string): void {
  const line = startReceipt.get();
  if (line?.sent === sent) setStartReceipt({ text, ...(line.open ? { open: line.open } : {}) }); else showToast(text);
}

/** The desktop's word on every Undo that waits for one, read off its rows as they are now. */
export function undoHeard(d: Pick<StartDeps, "queue" | "intents" | "send">): void {
  for (const u of startUndoing.get()) {
    const word = undoWord(u.rows.map((r) => r.id), d.intents, u.left);
    if (!word) continue;
    setStartUndoing(startUndoing.get().filter((x) => x !== u));
    const said = word !== "back" ? UNDO_SAID[word] : putBack(d, u.sent) ? UNDO_BACK : UNDO_BACK_ELSEWHERE;
    if (word === "back") showToast(said); else saidOf(u.sent, said);
    // Called off, so nothing starts it any more: out of its list as well. A row that ran stays where it is.
    for (const r of u.rows) if (r.clear && d.intents.some((i) => i.id === r.id && i.state === "canceled" && !i.startedAt)) d.send(r.clear);
  }
}
/** Nothing heard in time: said as that. A late word still ends it. */
export function undoSilent(): void {
  const late = (u: StartUndoing): boolean => !u.silent && Date.now() - u.at >= UNDO_WAIT_MS;
  if (startUndoing.get().some(late)) setStartUndoing(startUndoing.get().map((u) => (late(u) ? { ...u, silent: true } : u)));
}

// ── A screen, the builds, today's sheet ──────────────────────────────

/** Core's own screens. The one that is not here is an extension's, behind its door (`useAppsDoor`). */
const PLACES: Partial<Record<PromptRouteScreen, (d: StartDeps, repo: RepoTarget | undefined) => void>> = {
  usage: (d) => d.setOverlay("tokens"), questions: (d) => d.setOverlay("questions"), settings: (d) => d.setOverlay("settings"),
  backlog: (_, repo) => openBacklogIn(repo?.worktreePath ?? null), schedules: () => openSchedules(),
  gallery: (_, repo) => { if (repo) openGalleryFor(repo.id); }, files: (_, repo) => { if (repo) openBrowseFor(repo.id); },
};
/** Open what the words named, and let the words go: they were the way there. "Earlier" brings them back. */
export function openNamed(d: StartDeps, screen: PromptRouteScreen, repoId: string | null, apps: (() => void) | null): void {
  const repo = d.repos.find((r) => r.id === repoId);
  const ours = PLACES[screen];
  if (!ours && !apps) { showToast("That screen belongs to an extension that is switched off. Settings › Desktops and connection › plugins switches it on."); return; }
  track("action:start.open");
  core().compose.pushHistory(startWords.get());
  emptyStartBox();
  if (ours) ours(d, repo); else apps?.();
}
/** The repo's builds: the words stay, since no build was started. */
export function openBuilds(d: StartDeps, repoId: string): void {
  const repo = d.repos.find((r) => r.id === repoId);
  if (repo) openBuildFor(repo);
}

/** Today's send sheet with everything the box knows: repeats, chains, several repos, budgets. The box empties when the
 *  sheet's send is accepted, not before: closed again, the box is as it was, its files still its own. They are put in
 *  the queue first, since the sheet's words name them by path. */
export async function openMore(d: StartDeps, intent: SendIntent): Promise<void> {
  if (starting.get()) return;
  setStarting(true);
  try {
    await held.settled();
    const files = [...held.files.get()], words = startWords.get();
    const { cwd, repo } = aimOf(d, intent.target);
    if (files.length && !repo) { showToast(d.repos.length ? "Pick the repo first: a picture or file goes into one repo." : noRepoWords(d.reposRead, d.online)); return; }
    const r = await handOver({ text: words, files, lane: intent.target.kind === "session" ? intent.target.sessionId : `create:${cwd}` }, {
      ...steps(d, repo, cwd, []),
      send: (text) => {
        d.sender.openSend({ boxKeeps: true, prompts: [text], ...(cwd ? { target: intent.target } : {}), when: intent.when, sequential: intent.sequential, cwdHint: cwd || null, repoId: repo?.id ?? null,
          onPosted: () => { if (startWords.get() === words) emptyStartBox(); void held.drop(files.map((f) => f.id)); } });
        return true;
      },
    });
    if (!r.ok) { forgetParked(files); if (r.why) showToast(r.why); }
  } finally { setStarting(false); }
}
