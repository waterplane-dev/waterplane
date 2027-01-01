// The podcast's methods end to end over a fake api and a clock moved by hand: making, stopping and failing in each
// step, going deeper, the sound, the daily episode, and who is refused. No model is asked and nothing speaks.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { at, BESIDE, CHILD, CHOICES, chapter, desk, fakeVoice, gate, load, NOON, PHONE, repo, said, script, SECRET, turn, twoRepos, until, wait } from "./lib.mjs";

const TODAY5 = at(2026, 12, 26, 5), YESTERDAY5 = at(2026, 12, 25, 5);
const make = (d, choices = {}) => d.m.make({ choices: { ...CHOICES, ...choices } }, PHONE);

test("one tap: gathered, written, saved, spoken; the head, the sound files and the last choices", async (t) => {
  const d = await desk(t);
  d.api.work = [repo({ turns: [turn({ sessionId: "s1-harbour-vault" })] }), twoRepos()[1]];
  d.api.answer = said(script({ chapters: [chapter({ from: ["s1-harbo", "00000000"] }), script().chapters[1]] }));
  const first = await make(d, { note: "only the vault" });
  assert.equal(first.job.state, "running"); assert.equal(first.job.what, "episode");
  const s = await d.idle(), [head] = s.episodes, e = await d.episode(head.id);
  assert.deepEqual([s.job, s.episodes.length, s.voiceWhy, s.last.note], [{ state: "idle" }, 1, null, "only the vault"]);
  assert.deepEqual([head.title, head.from, head.to, head.projects, head.aspects, head.chapters], ["A vault behind a wall", YESTERDAY5, NOON, ["harbour", "tide-tables"], ["decisions", "technology"], 2]);
  assert.equal(head.ms, 2000 + 1500 + 4000); assert.equal(head.bytes, "sound of 2".length * 2); assert.equal(e.soundWhy, null); assert.equal(e.leftOut, null); assert.equal(e.writtenBy, "Claude Opus 5.6");
  assert.deepEqual(e.list[0].lines.map((l) => [l.who, l.ms]), [["A", 0], ["B", 1000]], "the first chapter begins at once");
  assert.deepEqual(e.list[1].lines.map((l) => [l.who, l.ms, l.next ?? false]), [["B", 1500, true], ["A", 2500, false], ["B", 3500, false], ["A", 4500, false]], "another project: a pause, what comes next, then the chapter");
  assert.equal(e.list[1].lines[0].text, "Next: Tide Tables. One database."); assert.ok(d.api.voice.renders[1].lines[1].gapMs > d.api.voice.renders[1].lines[2].gapMs, "and a moment after it");
  assert.deepEqual(e.list.map((c) => c.sources), [[{ id: "s1-harbour-vault", title: "Session s1-harbour-vault", dir: "/x/harbour", at: NOON - 2 * 3_600_000 }], undefined], "the sessions it was told from, and no empty list");
  assert.equal(e.list[1].lines.at(-1).text, "One thing waits for you. Installing it waits for you.", "what is open is spoken at the end");
  assert.deepEqual(d.files(head.id), ["ch-01.m4a", "ch-02.m4a", "episode.json"]); assert.deepEqual(d.leftovers(), []);
  assert.equal(statSync(join(d.folder(head.id), "episode.json")).mode & 0o777, 0o600);
  assert.deepEqual(d.api.workAsked[0], { from: YESTERDAY5, to: NOON }); assert.equal(d.api.asked.length, 1); assert.equal(d.api.asked[0].writer, "best");
  assert.deepEqual(d.api.voice.renders[0].lines.map((l) => l.voice), ["alba", "george"]); assert.deepEqual(d.api.voice.setups, []);
  const last = d.api.pushes.at(-1); assert.equal(last.event, "status"); assert.equal(last.data.job.state, "idle"); assert.equal(last.data.episodes.length, 1);
  assert.deepEqual(d.api.notes, [], "a person who tapped is not notified");
});

test("nothing asked, answered or written is in a log line, and neither is a failure's own text", async (t) => {
  const d = await desk(t);
  await d.make({ note: SECRET });
  d.api.recentWork = async () => { throw Object.assign(new Error(`cannot read /home/${SECRET}`), { code: "EIO" }); };
  await assert.rejects(make(d), /got in the way \(EIO\)/);
  assert.doesNotMatch(d.api.logs.join("\n"), /swordfish|vault|wall/i); assert.ok(d.api.logs.length);
});

test("the choices are checked: an unknown one is refused, nothing starts and nothing is remembered", async (t) => {
  const d = await desk(t);
  for (const [bad, said] of [[{ span: "ever" }, /the time/], [{ minutes: 7 }, /the length/], [{ voices: "three" }, /voices/], [{ writer: "me" }, /writer/], [{ aspects: ["gossip"] }, /aspects/], [{ aspects: [] }, /at least one thing/],
    [{ repos: [] }, /at least one project/], [{ repos: [5] }, /projects/], [{ note: 5 }, /note/], [{ note: "x".repeat(501) }, /longer than 500/]]) await assert.rejects(make(d, bad), said);
  await assert.rejects(d.m.make(null, PHONE), /does not know/);
  assert.equal(d.api.asked.length, 0); assert.equal(d.api.pushes.length, 0); assert.equal((await d.m.status({}, PHONE)).last.minutes, 10);
});

test("nothing happened: the tap is told so at once, and nobody is asked", async (t) => {
  const d = await desk(t); d.api.work = [repo({ turns: [], commits: [] })];
  await assert.rejects(make(d), /Nothing happened on this desktop since Friday 2026-12-25 05:00/);
  await assert.rejects(make(d, { repos: ["r9"] }), /in the projects you picked/);
  assert.deepEqual(d.api.workAsked.at(-1).repoIds, ["r9"]);
  const s = await d.m.status({}, PHONE); assert.deepEqual(s.job, { state: "idle" }); assert.equal(d.api.asked.length, 0);
});

test("a second tap while one runs is refused; a desktop where nobody can write refuses before it gathers", async (t) => {
  const d = await desk(t), g = gate(); d.api.answer = () => g.done;
  await make(d); await assert.rejects(make(d), /being made right now/);
  g.open(said(script())); await d.idle();
  d.api.writerInfo = () => ({ why: "Claude is not signed in on this desktop." });
  const before = d.api.workAsked.length; await assert.rejects(make(d), /not signed in/); assert.equal(d.api.workAsked.length, before);
  assert.deepEqual((await d.m.status({}, PHONE)).writers[0], { choice: "best", name: "Nobody right now", goes: "Claude is not signed in on this desktop.", price: null });
});

test("stopping the voice ends the render that runs", async (t) => {
  const d = await desk(t);
  let got = null;
  d.api.voice.render = ({ signal }) => new Promise((_, reject) => { got = signal; signal.addEventListener("abort", () => reject(new Error("stopped")), { once: true }); });
  const tap = make(d).catch(() => undefined);
  while (!got) await new Promise((r) => setTimeout(r, 5));
  assert.equal(got.aborted, false);
  await d.m.cancel({}, PHONE);
  assert.equal(got.aborted, true);
  await tap;
  assert.equal(d.api.voice.renders.length, 1);
});

test("stopped while gathering or writing nothing is kept; stopped while speaking the paid words stay and are spoken on a tap", async (t) => {
  const d = await desk(t);
  const slow = gate(); d.api.work = () => slow.done;
  const tap = make(d); await d.step("gathering"); d.m.cancel({}, PHONE); await wait(1); slow.open([repo()]);
  await tap.catch((e) => assert.match(e.message, /stopped/)); assert.equal(d.api.asked.length, 0);

  d.api.work = [repo()]; const pen = gate(); d.api.answer = () => pen.done;
  await make(d); await d.step("writing");
  assert.deepEqual((await d.m.cancel({}, PHONE)).job, { state: "idle" }); assert.equal(d.api.asked.at(-1).signal.aborted, true, "the paid call is ended");
  pen.open(said(script())); await wait(20); assert.deepEqual((await d.m.status({}, PHONE)).episodes, []);

  d.api.answer = said(script()); const v = gate(), render = d.api.voice.render;
  d.api.voice.render = async (a) => { await v.done; return render(a); };
  await make(d); const s = await d.step("speaking"), id = s.job.episodeId;
  assert.equal(s.episodes[0].id, id, "its words can be read while it is spoken"); assert.match((await d.episode(id)).soundWhy, /being spoken right now/);
  await assert.rejects(d.m.remove({ id }, PHONE), /being made right now/);
  const stopped = await d.m.cancel({}, PHONE); assert.deepEqual(stopped.job, { state: "idle" }); assert.equal(stopped.episodes[0].id, id); assert.match((await d.episode(id)).soundWhy, /You stopped the voice/);
  v.open(); await until("the late sound is gone", () => d.leftovers().length === 0); assert.deepEqual(d.files(id), ["episode.json"], "what comes late changes nothing");

  const paid = d.api.asked.length; await d.m.speak({ id }, PHONE); await d.idle();
  const e = await d.episode(id); assert.equal(e.soundWhy, null); assert.ok(e.list.every((c) => c.ms > 0)); assert.equal(d.api.asked.length, paid, "speaking asks no model");
  await assert.rejects(d.m.speak({ id }, PHONE), /has its sound/);
  d.api.voice.on = false; d.api.answer = said(script()); d.now += 60_000; const mute = (await d.make()).episodes[0].id;
  await assert.rejects(d.m.speak({ id: mute }, PHONE), /Read aloud/); assert.deepEqual((await d.m.status({}, PHONE)).job, { state: "idle" });
});

test("a failure while gathering or writing is the job's sentence, and a tap clears it", async (t) => {
  const d = await desk(t);
  for (const [answer, said_] of [[{ ok: false, why: "Automatic work is paused on this desktop." }, /paused/], [said({ title: "T", chapters: [] }), /no chapter that could be used/], [() => { throw new Error(SECRET); }, /got in the way\. Try again/]]) {
    d.api.answer = answer; const s = await d.make();
    assert.equal(s.job.state, "failed"); assert.match(s.job.why, said_); assert.equal(s.job.at, NOON); assert.equal(s.job.what, "episode"); assert.deepEqual(s.episodes, []);
  }
  assert.deepEqual((await d.m.cancel({}, PHONE)).job, { state: "idle" });
  const slow = gate(); d.api.work = () => slow.done;
  const s = await make(d); assert.equal(s.job.step, "gathering", "answered before a slow gathering is over");
  slow.open([]); assert.match((await d.idle()).job.why, /Nothing happened/);
});

test("an answer that is no JSON is repaired once, without the material; a second one is a failure", async (t) => {
  const d = await desk(t);
  d.api.answer = (_, n) => (n === 1 ? said(JSON.stringify(script()).slice(0, -40)) : said(script()));
  assert.equal((await d.make()).episodes.length, 1); assert.equal(d.api.asked.length, 2);
  assert.match(d.api.asked[1].system, /You repair JSON/); assert.doesNotMatch(d.api.asked[1].prompt, /swordfish/);
  d.api.answer = said("Sorry."); const s = await d.make();
  assert.match(s.job.why, /came back broken/); assert.equal(d.api.asked.length, 4);
});

test("a voice that fails leaves an episode to read, with the chapters that were spoken; it is tried once more", async (t) => {
  const d = await desk(t); let n = 0; const render = d.api.voice.render;
  d.api.voice.render = async (a) => { if (++n > 1) throw new Error("The voice program stopped."); return render(a); };
  const s = await d.make(), e = await d.episode(s.episodes[0].id);
  assert.equal(s.job.state, "idle"); assert.equal(n, 3); assert.deepEqual(e.list.map((c) => c.ms), [2000, null]); assert.equal(s.episodes[0].ms, 2000);
  assert.match(e.soundWhy, /stopped after 1 of 2 chapters; the rest is there to read\. The voice program stopped\./);
  await assert.rejects(d.m.sound({ id: e.id, chapter: 1 }, PHONE), /1 of 2 chapters/); assert.deepEqual(d.leftovers(), []);
  d.now += 1000; n = 0; d.api.voice.render = async (a) => { if (++n === 1) throw new Error("busy"); return render(a); };
  assert.equal((await d.episode((await d.make()).episodes[0].id)).soundWhy, null, "one hiccup costs no sound");
});

test("without read aloud, or without its voice, there are words and the way to a voice", async (t) => {
  const d = await desk(t);
  for (const over of [{ on: false }, { ready: false }]) {
    d.api.voice = fakeVoice(over); const s = await d.make(), e = await d.episode(s.episodes[0].id);
    assert.match(s.voiceWhy, /Set up Read aloud in Settings, Look and feel/); assert.match(e.soundWhy, /Set up Read aloud/); assert.equal(s.episodes[0].ms, null); assert.deepEqual(d.api.voice.setups, []);
    d.now += 1000;
  }
  d.api.voice = fakeVoice({ ready: false, setup: { state: "running" } }); assert.match((await d.m.status({}, PHONE)).voiceWhy, /still being set up/);
});

test("the second voice: one that is there, else fetched once, else the first speaks both; a server's own voice is left alone", async (t) => {
  const d = await desk(t);
  const spoken = async (over, choices) => { d.now += 1000; d.api.voice = fakeVoice(over); await d.make(choices); return { by: d.api.voice.renders[0].lines.slice(0, 2).map((l) => l.voice), setups: d.api.voice.setups }; };
  assert.deepEqual(await spoken({ installed: ["alba", "anna", "paul"] }), { by: ["alba", "paul"], setups: [] });
  assert.deepEqual(await spoken({ voice: "george", installed: ["george", "alba"] }), { by: ["george", "alba"], setups: [] });
  assert.deepEqual(await spoken({ installed: ["alba"] }), { by: ["alba", "george"], setups: ["george"] });
  assert.deepEqual(await spoken({ installed: ["alba"], onSetup() {} }), { by: ["alba", "alba"], setups: ["george"] });
  assert.deepEqual(await spoken({ installed: ["alba", "anna"], onSetup() {} }), { by: ["alba", "anna"], setups: ["george"] });
  assert.deepEqual(await spoken({ installed: ["alba"] }, { voices: "one" }), { by: ["alba", "alba"], setups: [] });
  assert.deepEqual(await spoken({ engine: "server" }), { by: [undefined, undefined], setups: [] });
});

test("the sound is offered under a second name: fetched and deleted, the episode still has its own", async (t) => {
  const d = await desk(t), id = (await d.make()).episodes[0].id;
  for (let i = 0; i < 2; i++) {
    const s = await d.m.sound({ id, chapter: 0 }, PHONE);
    assert.deepEqual({ ...s, path: "" }, { path: "", name: "podcast-2026-12-26-ch-01.m4a", mime: "audio/mp4", bytes: 10, ms: 2000 }); assert.match(s.path, /^\/api\/plugin-file\//);
    assert.equal(d.api.offers.at(-1).fetch(), "sound of 2"); assert.deepEqual(d.files(id), ["ch-01.m4a", "ch-02.m4a", "episode.json"]);
  }
  for (const chapter of [2, -1, 0.5, "0", undefined]) await assert.rejects(d.m.sound({ id, chapter }, PHONE), /not in this episode/);
  for (const bad of ["../../config", "", 5, "20261226-120000-ffffff"]) await assert.rejects(d.m.sound({ id: bad, chapter: 0 }, PHONE), /no longer on this desktop/);
  d.api.offerFile = () => { throw new Error("no"); }; await assert.rejects(d.m.sound({ id, chapter: 0 }, PHONE), /got in the way/); assert.deepEqual(d.leftovers(), []);
});

test("deeper: one chapter behind the one asked about, from its own project; earlier ones keep their places", async (t) => {
  const d = await desk(t), id = (await d.make()).episodes[0].id;
  const go = async (chapter, title, question = "") => { d.api.answer = said({ title, lines: chapter.lines ?? [{ who: "A", text: `${title}.` }] }); await d.m.deeper({ id, chapter: chapter.at ?? chapter, question }, PHONE); return d.idle(); };
  await go(1, "D1"); await go(0, "D0", "Why not smaller?"); await go(0, "D0b"); const s = await go(1, "D0 deeper");
  const e = await d.episode(id);
  assert.deepEqual(e.list.map((c) => [c.title, c.deeper?.of ?? null]), [["The vault gets its own account", null], ["D0", 0], ["D0 deeper", 1], ["D0b", 0], ["One database", null], ["D1", 4]]);
  assert.equal(e.list[1].deeper.question, "Why not smaller?"); assert.match(e.list[3].deeper.question, /in more depth/);
  assert.equal(s.episodes[0].chapters, 6); assert.equal(e.soundWhy, null); assert.ok(e.list.every((c) => c.ms > 0));
  assert.deepEqual(d.api.workAsked.at(-1), { from: e.from, to: e.to, repoIds: ["r1"] }); assert.deepEqual(d.api.workAsked[1].repoIds, ["r2"]);
  for (const [i, c] of e.list.entries()) { await d.m.sound({ id, chapter: i }, PHONE); assert.equal(d.api.offers.at(-1).fetch(), `sound of ${c.lines.length}`); }
  assert.equal(d.files(id).length, 7);
});

test("the sound asked for by a chapter's name is that chapter's, also by the number it had before \"go deeper\"", async (t) => {
  const { keyOf } = await load("shared/wire"), d = await desk(t), id = (await d.make()).episodes[0].id;
  const second = (await d.episode(id)).list[1], key = keyOf(second);
  d.api.answer = said({ title: "D", lines: [{ who: "A", text: "More." }] }); await d.m.deeper({ id, chapter: 0, question: "" }, PHONE); await d.idle();
  assert.equal((await d.episode(id)).list[1].title, "D", "number 1 is another chapter now");
  for (const chapter of [1, 2]) {
    assert.match((await d.m.sound({ id, chapter, key }, PHONE)).name, /ch-02\.m4a$/);
    assert.equal(d.api.offers.at(-1).fetch(), `sound of ${second.lines.length}`);
  }
  await assert.rejects(d.m.sound({ id, chapter: 1, key: "gone" }, PHONE), /not in this episode/);
});

test("deeper: failed, the episode is what it was; stopped while speaking, the new chapter stays to read; its refusals", async (t) => {
  const d = await desk(t), id = (await d.make()).episodes[0].id, whole = JSON.stringify(await d.episode(id));
  d.api.answer = said("{}"); await d.m.deeper({ id, chapter: 0, question: "" }, PHONE); const failed = (await d.idle()).job; assert.match(failed.why, /no new chapter/);
  const { keyOf, DEEPER_DEFAULT } = await load("shared/wire"); assert.deepEqual(failed.on, { episodeId: id, key: keyOf((await d.episode(id)).list[0]), question: DEEPER_DEFAULT }, "any phone can say it on that chapter"); assert.equal(JSON.stringify(await d.episode(id)), whole);
  d.api.answer = said({ title: "D", lines: [{ who: "A", text: "More." }] }); const v = gate(), render = d.api.voice.render; d.api.voice.render = async (a) => { await v.done; return render(a); };
  const s = await d.m.deeper({ id, chapter: 0, question: "" }, PHONE); assert.equal(s.job.what, "deeper");
  await d.step("speaking"); assert.equal((await d.episode(id)).list.length, 3); await d.m.cancel({}, PHONE); v.open(); await wait(20);
  const kept = await d.episode(id); assert.deepEqual(kept.list.map((c) => c.ms === null), [false, true, false]); assert.match(kept.soundWhy, /You stopped/); assert.deepEqual(d.files(id), ["ch-01.m4a", "ch-02.m4a", "episode.json"]);
  await assert.rejects(d.m.deeper({ id, chapter: 9, question: "" }, PHONE), /not in this episode/); await assert.rejects(d.m.deeper({ id, chapter: 0, question: "x".repeat(1001) }, PHONE), /longer than 1000/); await assert.rejects(d.m.deeper({ id, chapter: 0 }, PHONE), /could not be read/);
  d.api.work = []; await d.m.deeper({ id, chapter: 0, question: "" }, PHONE); assert.match((await d.idle()).job.why, /no longer on this desktop/);
});

test("deeper: the episode cannot be deleted while it is gathered or written for, and a stop then changes nothing", async (t) => {
  const d = await desk(t), id = (await d.make()).episodes[0].id, whole = JSON.stringify(await d.episode(id)), pen = gate(), slow = gate(), work = d.api.work;
  d.api.work = () => slow.done; d.api.answer = () => pen.done;
  const tap = await d.m.deeper({ id, chapter: 0, question: "" }, PHONE); assert.equal(tap.job.episodeId, id);
  await assert.rejects(d.m.remove({ id }, PHONE), /being made right now/);
  slow.open(work); await d.step("writing"); await assert.rejects(d.m.remove({ id }, PHONE), /being made right now/);
  assert.deepEqual((await d.m.cancel({}, PHONE)).job, { state: "idle" }); pen.open(said({ title: "D", lines: [{ who: "A", text: "More." }] })); await wait(20);
  assert.equal(JSON.stringify(await d.episode(id)), whole);
  assert.deepEqual((await d.m.remove({ id }, PHONE)).episodes, []);
});

test("which projects had work, for each span, and from when on", async (t) => {
  const d = await desk(t), from = async (span) => (await d.m.projects({ span }, PHONE)).from;
  d.api.work = [repo(), repo({ repoId: "r2", name: "busy", turns: [turn(), turn()], commits: [] }), repo({ repoId: "r3", turns: [], commits: [] })];
  assert.deepEqual((await d.m.projects({ span: "yesterday" }, PHONE)).projects, [{ id: "r2", name: "busy", turns: 2, commits: 0 }, { id: "r1", name: "harbour", turns: 1, commits: 1 }]);
  assert.deepEqual([await from("last"), await from("days3"), await from("week")], [YESTERDAY5, at(2026, 12, 23, 5), at(2026, 12, 19, 5)]);
  await assert.rejects(d.m.projects({ span: "ever" }, PHONE), /does not know the time/);
  await d.make(); d.now += 3_600_000; assert.equal(await from("last"), NOON, "since the newest episode ended"); assert.equal(await from("yesterday"), YESTERDAY5);
});

test("pushes come at most as often as said, and the last one is the end", async (t) => {
  const d = await desk(t, { options: { pushEveryMs: 60 } });
  await d.make(); await until("the end is pushed", () => d.api.pushes.at(-1)?.data.job.state === "idle");
  const times = d.api.pushes.map((p) => p.at); for (let i = 1; i < times.length; i++) assert.ok(times[i] - times[i - 1] >= 55, `${times[i] - times[i - 1]} ms`);
});

// ── daily ──

const daily = (d, on = true, time = "07:00") => d.m.daily({ on, at: time }, PHONE);

test("daily: off until switched on, once a day, also across a restart, and it says it is ready", async (t) => {
  const d = await desk(t); d.now = at(2026, 12, 26, 6, 59);
  await d.it.tick(); assert.equal((await d.m.status({}, PHONE)).daily.on, false); assert.equal(d.api.workAsked.length, 0);
  assert.deepEqual((await daily(d)).daily, { on: true, at: "07:00" });
  await d.it.tick(); assert.equal(d.api.asked.length, 0, "a minute early");
  d.now = at(2026, 12, 26, 7, 0); await d.it.tick(); assert.equal(d.api.asked.length, 1);
  assert.deepEqual(d.api.notes, [{ title: "Your podcast is ready", body: "A vault behind a wall", tag: "daily" }]);
  for (const h of [8, 20]) { d.now = at(2026, 12, 26, h); await d.it.tick(); d.start(); await d.it.tick(); }
  await daily(d, true, "21:00"); d.now = at(2026, 12, 26, 21); await d.it.tick(); assert.equal(d.api.asked.length, 1, "one a day, whatever the time is moved to");
  d.now = at(2026, 12, 27, 21, 30); await d.it.tick(); assert.equal(d.api.asked.length, 2); assert.equal(d.api.workAsked.at(-1).from, at(2026, 12, 26, 7));
});

test("daily: a restart in the middle of the paid call does not pay again", async (t) => {
  const d = await desk(t); d.now = at(2026, 12, 26, 6); await daily(d); d.now = at(2026, 12, 26, 7, 5);
  d.api.answer = () => new Promise(() => undefined); void d.it.tick(); await d.step("writing");
  d.api.answer = said(script()); d.start(); await d.it.tick(); assert.equal(d.api.asked.length, 1); assert.deepEqual(d.api.notes, []);
});

test("daily: switched on after its time, it begins tomorrow; a sleeping desktop makes it when it wakes", async (t) => {
  const d = await desk(t); await daily(d); await d.it.tick(); d.now += 60_000; await daily(d); await d.it.tick(); assert.equal(d.api.asked.length, 0);
  d.now = at(2026, 12, 27, 9, 40); await d.it.tick(); assert.equal(d.api.asked.length, 1);
  await daily(d, false); d.now = at(2026, 12, 28, 9); await d.it.tick(); assert.equal(d.api.asked.length, 1);
  for (const bad of [{ on: true }, { on: 1, at: "07:00" }, { on: true, at: "7:00" }, { on: true, at: "24:00" }, null]) await assert.rejects(d.m.daily(bad, PHONE), /could not be read/);
});

test("daily: made of the last choices, but for the time since the last episode and without that day's words; nothing is downloaded", async (t) => {
  const d = await desk(t); await d.make({ span: "week", repos: ["r1"], note: "only today", writer: "cheaper" }); await daily(d);
  d.now = at(2026, 12, 27, 7); d.api.voice = fakeVoice({ installed: ["alba"] }); await d.it.tick();
  const asked = d.api.asked.at(-1); assert.equal(asked.writer, "cheaper"); assert.doesNotMatch(asked.prompt, /only today/); assert.deepEqual(d.api.workAsked.at(-1), { from: NOON, to: d.now, repoIds: ["r1"] });
  assert.deepEqual(d.api.voice.setups, []); assert.equal((await d.m.status({}, PHONE)).last.note, "only today");
});

test("daily: nothing happened is silence, a failure is one notice, a voice that is missing is said", async (t) => {
  const d = await desk(t); await daily(d); d.api.work = []; d.now = at(2026, 12, 27, 7); await d.it.tick(); await d.it.tick();
  assert.deepEqual(d.api.notes, []); assert.deepEqual((await d.m.status({}, PHONE)).job, { state: "idle" }); assert.equal(d.api.workAsked.length, 1);
  d.api.work = [repo()]; d.api.answer = { ok: false, why: "This desktop is paused." }; d.now = at(2026, 12, 28, 7); await d.it.tick(); await d.it.tick();
  assert.deepEqual(d.api.notes, [{ title: "Today's podcast could not be made", body: "This desktop is paused.", tag: "daily" }]);
  d.api.answer = said(script({ chapters: [chapter()] })); d.api.voice.on = false; d.now = at(2026, 12, 29, 7); await d.it.tick();
  assert.match(d.api.notes[1].body, /There is no sound|there is no sound/);
});

test("daily: stopped by a person, no notice; while another job runs it waits for its turn", async (t) => {
  const d = await desk(t); await daily(d); d.now = at(2026, 12, 27, 7); const g = gate(); d.api.answer = () => g.done;
  await make(d); await d.it.tick(); assert.equal(d.api.asked.length, 1); g.open(said(script())); await d.idle();
  const g2 = gate(); d.api.answer = () => g2.done; d.now += 60_000; const run = d.it.tick(); await d.step("writing"); await d.m.cancel({}, PHONE); g2.open(said(script())); await run;
  assert.deepEqual(d.api.notes, []); assert.equal(d.api.asked.length, 2); d.now += 60_000; await d.it.tick(); assert.equal(d.api.asked.length, 2);
});

// ── who, and what a name is worth ──

test("a passive device is refused everywhere; another extension on this desktop is answered", async (t) => {
  const d = await desk(t), id = (await d.make()).episodes[0].id, asked = d.api.asked.length;
  const args = { make: { choices: CHOICES }, episode: { id }, remove: { id }, sound: { id, chapter: 0 }, deeper: { id, chapter: 0, question: "" }, daily: { on: true, at: "07:00" }, projects: { span: "week" } };
  assert.equal(Object.keys(d.m).length, 14);
  for (const m of Object.keys(d.m)) await assert.rejects(d.m[m](args[m] ?? {}, CHILD), /This device cannot use the podcast/, m);
  assert.equal(d.api.asked.length, asked); assert.equal((await d.m.status({}, BESIDE)).episodes.length, 1); assert.equal((await d.m.episode({ id }, BESIDE)).id, id);
});

test("the writers: names as a person says them, where the words go, a price only for a model that was measured", async (t) => {
  const d = await desk(t), of = async (model) => { d.api.writerInfo = () => ({ model, goes: "There." }); const [w] = (await d.m.status({}, PHONE)).writers; return [w.name, w.price?.slice(0, 11) ?? null]; };
  assert.deepEqual(await of("claude-opus-5-6"), ["Claude Opus 5.6", "about $0.50"]); assert.deepEqual(await of("sonnet"), ["Claude Sonnet", "about $0.25"]);
  assert.deepEqual(await of("claude-haiku-4-5-20251001"), ["Claude Haiku 4.5", null]); assert.deepEqual(await of("claude-opus-5-20270101"), ["Claude Opus 5", "about $0.50"]); assert.deepEqual(await of("qwen3:32b"), ["qwen3:32b", null]);
});

test("today's five o'clock is not yesterday's: a night's work belongs to the evening before", async (t) => {
  const d = await desk(t); d.now = at(2026, 12, 26, 2); assert.equal((await d.m.projects({ span: "yesterday" }, PHONE)).from, YESTERDAY5); assert.notEqual(YESTERDAY5, TODAY5);
  assert.ok(readFileSync(new URL("../host/clock.mts", import.meta.url), "utf8").includes("DAY_STARTS = 5"));
});
