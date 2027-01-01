/**
 * Starting from the start page's box, run for real over a fake queue and send core. The one rule everything here is
 * about: what somebody wrote or marked leaves the box only after the send path has taken it.
 *
 *     node --test packages/web/src/core/start/startActions.test.mjs
 */
import "../../../../../scripts/lib-tsload.mjs";
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";

const none = () => {};
const disk = new Map();
globalThis.localStorage = { getItem: (k) => disk.get(k) ?? null, setItem: (k, v) => { disk.set(k, String(v)); }, removeItem: (k) => { disk.delete(k); }, key: (i) => [...disk.keys()][i] ?? null, get length() { return disk.size; } };
globalThis.window ??= Object.assign(globalThis, { addEventListener: none, removeEventListener: none });
globalThis.document ??= { addEventListener: none, removeEventListener: none, visibilityState: "visible",
  documentElement: { setAttribute: none, removeAttribute: none, dataset: {}, style: { setProperty: none, removeProperty: none } } };

const A = await import("./startActions.ts");
const S = await import("./startStore.ts");
const { NO_CHOICES } = await import("./startLogic.ts");
const { planOf } = await import("./startPlan.ts");
const { bindCore } = await import("../api.ts");
const { LS } = await import("../../storage.ts");
const { bindRescue, loadSheetDraft, saveSheetDraft, seedSheetDraftDetailed } = await import("../../outbox.ts");
const { SEND_DRAFT, seedAfterRescue } = await import("../../sendIntent.ts");

const repos = ["a", "b"].map((id) => ({ id, repoName: id, repo: id, worktreePath: `/dev/${id}`, branch: "main", isPrimary: true }));
const sessions = [{ id: "s1", title: "sdk check", cwd: "/dev/a", running: true }, { id: "s2", title: "taxes", cwd: "/dev/b/taxes", running: true }];
const history = [], attached = [];
bindCore({ compose: { pushHistory: (t) => history.push(t) }, world: { sessions }, nav: { overlay: null }, say: { toast: none } });

/** A queue and a send core that keep a log. `answer`: what `dispatchIntent` says. */
function app(over = {}) {
  const log = [], rows = [];
  let n = 0;
  const queue = {
    outboxRef: { current: rows }, entries: rows,
    queueImageUpload: async (repoId, blob, name, lane, cwd) => { log.push(`park ${name} ${lane}`); rows.push({ ackId: `u${++n}`, mode: "upload", status: "queued", cwd }); return { relPath: `.claude/inbox/${name}`, ackId: `u${n}` }; },
    removeQueued: (id) => { const i = rows.findIndex((r) => r.ackId === id); if (i < 0) return false; rows.splice(i, 1); log.push(`out ${id}`); return true; },
    queueBacklog: (o) => { log.push(`backlog ${o.repoDir} ${o.text}`); rows.push({ ackId: `b${++n}`, mode: "backlog", status: "queued" }); return false; },
    enterPending: (a) => log.push(`enter ${a}`), ...over.queue,
  };
  const sender = {
    dispatchIntent: (i, seed) => {
      log.push(`send ${i.target.kind} ${i.prompts[0]}`);
      if (over.answer) return over.answer(i, seed, rows);
      rows.push({ ackId: "c1", mode: "op", status: "queued", op: { t: "session.create" } });
      seed.stay.created("c1");
      return true;
    },
    openSend: (seed) => { log.push(`sheet ${seed.prompts[0]}`); over.sheet?.(seed); }, buildNames: () => "x",
  };
  const d = { log, rows, repos, sessions, recent: [], backends: null, intents: [], launch: {}, online: true, reposRead: "rows", liveSendAll: (f) => { if (!d.online) return false; log.push(...f.map((x) => `${x.t} ${x.id}`)); return true; }, send: (f) => log.push(`${f.t} ${f.id}`), setOverlay: (o) => log.push(`open ${o}`), attach: (s) => attached.push(s.id), queue, sender };
  return d;
}
const facts = () => ({ repos, sessions, launch: {}, models: [], text: S.startWords.get(), files: S.held.files.get().length, builds: () => null });
const chosen = (over = {}) => ({ ...NO_CHOICES, repos: { v: ["a"], by: "you" }, ...over });
function write(text, c = chosen()) { S.setStartWords(text); S.setStartChoices(c); return () => planOf(S.startChoices.get(), facts()); }
const boxIs = (text) => { assert.equal(S.startWords.get(), text); assert.equal(disk.get(LS.startBox) ?? "", text, "and on disk"); };

beforeEach(async () => { S.emptyStartBox(); S.setStartReceipt(null); S.setStartUndoing([]); await S.held.drop(S.held.files.get().map((f) => f.id)); history.length = 0; });

test("R-tabs-024 an accepted start empties the box, joins the history and leaves a receipt that opens the session", async () => {
  const d = app(), plan = write("make it blue");
  await A.startIt(d, plan());
  boxIs("");
  assert.deepEqual(history, ["make it blue"]);
  assert.equal(S.startReceipt.get().text, "Started in a.");
  S.startReceipt.get().open();
  assert.equal(d.log.at(-1), "enter c1");
  assert.deepEqual(S.startChoices.get(), NO_CHOICES);
});

test("R-tabs-024 a refused send keeps every word, on screen and on disk, and no receipt claims a start", async () => {
  for (const answer of [() => false, (_i, seed) => { seed.stay.canceled(); return true; }]) {
    const d = app({ answer }), plan = write("make it blue");
    await A.startIt(d, plan());
    boxIs("make it blue");
    assert.equal(S.startReceipt.get(), null);
    assert.deepEqual(history, []);
    assert.equal(S.starting.get(), false, "and can be started again");
  }
});

test("R-tabs-024 a full queue refuses a backlog row: the words stay, and only the repos that got it are done", async () => {
  const backlog = { repos: { v: ["a", "b"], by: "you" }, when: { v: { kind: "backlog" }, by: "you" } };
  let d = app({ queue: { queueBacklog: () => null } }), plan = write("darker theme", chosen(backlog));
  await A.startIt(d, plan());
  boxIs("darker theme");
  assert.equal(S.startReceipt.get(), null);
  d = app({ queue: { queueBacklog: (o) => (o.repoDir === "/dev/a" ? false : null) } });
  plan = write("darker theme", chosen(backlog));
  await A.startIt(d, plan());
  boxIs("darker theme");
  assert.deepEqual(S.startChoices.get().repos.v, ["b"], "a second tap files only what is missing");
});

test("a start that waits for a question's answer still has its words; they go when the answer comes", async () => {
  let seed;
  const d = app({ answer: (_i, s) => { seed = s; return true; } }), plan = write("make it blue");
  const going = A.startIt(d, plan());
  await new Promise((r) => setTimeout(r, 5));
  boxIs("make it blue");
  seed.stay.created("c9");
  await going;
  boxIs("");
});

test("R-tabs-026 a picture that cannot be queued refuses the start and keeps words and picture", async () => {
  const d = app({ queue: { queueImageUpload: async () => null } }), plan = write("fix this");
  await S.held.hold({ blob: new Blob(["p"], { type: "image/png" }), name: "a.png", note: "red box" });
  await A.startIt(d, plan());
  boxIs("fix this");
  assert.equal(S.held.files.get().length, 1);
  assert.deepEqual(d.log, [], "nothing was sent");
});

test("R-tabs-026 a held picture goes first, in the send's lane, and its path follows the words", async () => {
  const d = app(), plan = write("fix this");
  await S.held.hold({ blob: new Blob(["p"], { type: "image/png" }), name: "a.png" });
  await A.startIt(d, plan());
  assert.equal(d.log[0], "park a.png create:/dev/a");
  assert.match(d.log[1], /^send repo fix this\n.*\.claude\/inbox\/a\.png/);
  assert.equal(S.held.files.get().length, 0);
});

test("R-tabs-026 files that turn up after the tap: the start takes them, or waits for another tap when the button changed with them", async () => {
  let bytes;
  const slow = () => S.held.hold({ blob: new Promise((r) => { bytes = () => r(new Blob(["p"], { type: "image/png" })); }), name: "a.png" });
  let d = app(), plan = write("fix this");
  void slow();
  let going = A.startIt(d, plan(), plan);
  bytes();
  await going;
  assert.equal(d.log[0], "park a.png create:/dev/a");
  boxIs("");
  // Two repos take words, but a picture goes into one: the tapped plan is no plan any more.
  d = app(); plan = write("fix this", chosen({ repos: { v: ["a", "b"], by: "you" } }));
  void slow();
  going = A.startIt(d, plan(), plan);
  bytes();
  await going;
  assert.deepEqual(d.log, []);
  boxIs("fix this");
  assert.equal(S.held.files.get().length, 1);
  assert.equal(S.starting.get(), false);
});

test("R-tabs-025 a session in a folder of its repo is sent to as itself, its picture put into the repo", async () => {
  let to;
  const d = app({ answer: (i) => { to = i.target; return true; } });
  const plan = write("what is still open?", chosen({ repos: { v: ["b"], by: "words" }, session: { v: "s2", by: "words" } }));
  await S.held.hold({ blob: new Blob(["p"], { type: "image/png" }), name: "a.png" });
  await A.startIt(d, plan());
  assert.deepEqual(to, { kind: "session", sessionId: "s2", cwd: "/dev/b/taxes" });
  assert.equal(d.log[0], "park a.png s2");
  boxIs("");
});

test("words typed while the start was on its way were not sent, so they stay", async () => {
  let seed;
  const d = app({ answer: (_i, s) => { seed = s; return true; } }), plan = write("one");
  const going = A.startIt(d, plan());
  await new Promise((r) => setTimeout(r, 5));
  S.setStartWords("one and two");
  seed.stay.created("c1");
  await going;
  boxIs("and two");
});

test("R-tabs-024 Undo takes the row out and puts words, choices and picture back", async () => {
  const d = app(), plan = write("later maybe", chosen({ when: { v: { kind: "backlog" }, by: "you" } }));
  await S.held.hold({ blob: new Blob(["p"], { type: "image/png" }), name: "a.png" });
  await A.startIt(d, plan());
  assert.match(S.startReceipt.get().text, /^On the backlog of a/);
  boxIs("");
  A.undoStart(d);
  boxIs("later maybe");
  assert.equal(S.held.files.get().length, 1);
  assert.deepEqual(d.rows, [], "neither the row nor its upload is left in the queue");
  assert.equal(S.startChoices.get().when.v.kind, "backlog");
  await A.startIt(d, plan());
  assert.equal(d.log.filter((l) => l.startsWith("park")).length, 2, "started again, the picture is uploaded again");
});

/** A timed start that the desktop holds: its row has left the queue, and `says` is what the desktop reports of it. */
async function timed(words = "sweep the logs") {
  const d = app({ answer: (_i, seed, rows) => { rows.push({ ackId: "q1", mode: "op", status: "queued", op: { t: "schedule.save", entry: { id: "e1" } } }); seed.stay.said("Saved."); return true; } });
  const plan = write(words, chosen({ when: { v: { kind: "at", rule: { kind: "once", at: Date.now() + 9e6, offsetMin: 0 }, graceMin: 60 }, by: "you" } }));
  await A.startIt(d, plan());
  d.rows.length = 0;
  d.says = (state, over = {}) => { d.intents = [{ id: "e1", state, ...over }]; A.undoHeard(d); };
  d.says("queued");
  return d;
}

test("R-tabs-024 Undo of a row the desktop holds: the words return on its word, not before", async () => {
  const d = await timed();
  A.undoStart(d);
  assert.equal(d.log.at(-1), "intent.cancel e1", "a call-off, which a row that runs refuses; never a remove");
  A.undoHeard(d);
  boxIs("");
  assert.equal(S.startUndoing.get().length, 1);
  d.says("canceled");
  boxIs("sweep the logs");
  assert.equal(d.log.at(-1), "schedule.remove e1", "called off, so its row goes from the list");
  assert.equal(S.startChoices.get().when.v.kind, "at");
  assert.deepEqual(S.startUndoing.get(), []);
});

test("R-tabs-024 a row that began before the Undo reached it stays begun: no words in the box, and the line says so", async () => {
  const d = await timed();
  A.undoStart(d);
  const sent = d.log.length;
  d.says("running", { startedAt: 5 });
  boxIs("");
  assert.match(S.startReceipt.get().text, /already begun, so it was not taken back/);
  assert.equal(S.startReceipt.get().sent, undefined, "and no second Undo is offered");
  assert.equal(d.log.length, sent, "nothing removes a row that runs");
});

test("R-tabs-024 no word from the desktop is said as that; a late one still counts", async (t) => {
  const d = await timed();
  A.undoStart(d);
  A.undoSilent();
  assert.equal(S.startUndoing.get()[0].silent, undefined, "not yet");
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() + 9000 });
  A.undoSilent();
  assert.equal(S.startUndoing.get()[0].silent, true);
  boxIs("");
  A.undoStart(d); // asked again
  assert.deepEqual([S.startUndoing.get().length, S.startUndoing.get()[0].silent], [1, undefined]);
  d.says("canceled");
  boxIs("sweep the logs");
});

test("R-tabs-024 with no connection nothing is asked and nothing changes", async () => {
  const d = await timed();
  d.online = false;
  A.undoStart(d);
  assert.deepEqual(S.startUndoing.get(), []);
  assert.ok(S.startReceipt.get().sent, "Undo is still there");
  boxIs("");
});

test("R-tabs-024 words typed while the desktop is asked are not written over", async () => {
  const d = await timed();
  A.undoStart(d);
  S.setStartWords("the next thing");
  d.says("canceled");
  boxIs("the next thing");
  assert.equal(history.at(-1), "sweep the logs", "the old ones are under Earlier");
  assert.equal(d.log.at(-1), "schedule.remove e1");
});

test("more choices: the box is as it was until the sheet's send was accepted", async () => {
  let seed;
  const d = app({ sheet: (s) => { seed = s; } });
  write("every monday");
  await S.held.hold({ blob: new Blob(["p"], { type: "image/png" }), name: "a.png" });
  await A.openMore(d, planOf(chosen(), facts()).intent);
  boxIs("every monday");
  assert.equal(S.held.files.get().length, 1, "closing the sheet loses nothing");
  await A.openMore(d, planOf(chosen(), facts()).intent);
  assert.equal(d.log.filter((l) => l.startsWith("park")).length, 1, "the same picture is not uploaded twice");
  seed.onPosted();
  boxIs("");
  assert.equal(S.held.files.get().length, 0);
});

/** `useSend.tsx`'s `openSend`, as far as the draft goes: what it rescues is told to `rescued`; `takes` false = nothing takes it. */
function sheetOf(rescued, takes = true) {
  bindRescue((f) => { if (!takes) return null; rescued.push(f.text); return false; }, () => "/dev/a");
  return (seed) => seedAfterRescue(seed, seedSheetDraftDetailed(SEND_DRAFT, seed.prompts.join("\f"), seed.cwdHint, seed.boxKeeps).result);
}

test("R-queue-028 the send sheet's copy of the box's words is not rescued as a last copy, an edited one is", async () => {
  const rescued = [], open = sheetOf(rescued), d = app({ sheet: open }), more = () => A.openMore(d, planOf(chosen(), facts()).intent);
  write("every monday");
  await more();
  assert.equal(loadSheetDraft(SEND_DRAFT), "every monday");
  // Closed, the box says something else now, and the sheet is opened from it again: also after a reload, for what is a copy is on disk.
  assert.match(disk.get(LS.sheetCopies), /every monday/);
  write("every friday");
  await more();
  assert.deepEqual(rescued, []);
  assert.equal(loadSheetDraft(SEND_DRAFT), "every friday");
  // Another screen opens it: still nobody's last copy.
  open({ prompts: ["from elsewhere"] });
  assert.deepEqual(rescued, []);
  // Edited in the sheet: these words are nowhere else.
  await more();
  assert.deepEqual(rescued, ["from elsewhere"], "and what another screen put there never was a copy");
  saveSheetDraft(SEND_DRAFT, "every friday at nine");
  write("something new");
  await more();
  assert.deepEqual(rescued, ["from elsewhere", "every friday at nine"]);
  // Sent, then the same words typed by hand.
  saveSheetDraft(SEND_DRAFT, "");
  saveSheetDraft(SEND_DRAFT, "something new");
  open({ prompts: ["x"] });
  assert.equal(rescued.at(-1), "something new");
  saveSheetDraft(SEND_DRAFT, "");
  bindRescue(null, () => null);
});

test("R-queue-028 a sheet that had to open on older words does not empty the box when those are sent", async () => {
  let seed;
  const open = sheetOf([], false), d = app({ sheet: (s) => { seed = open(s); } });
  saveSheetDraft(SEND_DRAFT, "half a thought from before");
  write("every monday");
  await A.openMore(d, planOf(chosen(), facts()).intent);
  assert.equal(loadSheetDraft(SEND_DRAFT), "half a thought from before", "nothing took it, so the sheet opens on it");
  seed.onPosted?.();
  boxIs("every monday");
  saveSheetDraft(SEND_DRAFT, "");
  bindRescue(null, () => null);
});

test("R-tabs-024 started from the box after a look at the sheet: the sheet's copy goes with it", async () => {
  const d = app({ sheet: sheetOf([]) }), plan = write("make it blue");
  await A.openMore(d, plan().intent);
  assert.equal(loadSheetDraft(SEND_DRAFT), "make it blue");
  await A.startIt(d, plan());
  assert.equal(loadSheetDraft(SEND_DRAFT), "");
  bindRescue(null, () => null);
});

test("R-tabs-025 the words an \"earlier\" tap wrote over are kept on disk until they are typed over or the box empties", () => {
  const past = ["older prompt", "last prompt"], kept = () => JSON.parse(disk.get(LS.startStash) ?? "null");
  S.setStartWords("half a thought");
  S.stepStartHistory(past, -1);
  assert.equal(S.startWords.get(), "last prompt");
  // The box is unmounted under every sheet and session: what brings the words back is in the store and on disk.
  assert.deepEqual(kept(), { idx: 1, stash: "half a thought" });
  S.stepStartHistory(past, -1);
  S.addStartWords("a marked picture");
  assert.match(kept().stash, /^half a thought[\s\S]*a marked picture$/, "added behind both");
  S.stepStartHistory(past, 1);
  S.stepStartHistory(past, 1);
  assert.match(S.startWords.get(), /^half a thought[\s\S]*a marked picture$/);
  assert.equal(kept(), null);
  S.stepStartHistory(past, -1);
  S.emptyStartBox();
  assert.equal(S.startBrowse.get().idx, -1);
  assert.equal(kept(), null);
});
