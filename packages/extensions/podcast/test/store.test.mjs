// The episodes on the disk: damage, what an earlier run left, the newest thirty, and the saved choices.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { at, desk, gate, PHONE, SECRET } from "./lib.mjs";

const made = async (d) => (await d.make()).episodes[0].id;

test("a damaged episode.json is moved aside and stays; the others are listed, and it is said without its words", async (t) => {
  for (const damage of [(s) => s.slice(0, 80), () => "", () => "[]", (s) => s.replace('"list":[', '"list":["x",'), (s) => s.replace(/"id":"[^"]+"/, '"id":"20200101-000000-aaaaaa"')]) {
    const d = await desk(t), bad = await made(d); d.now += 1000; const good = await made(d);
    const json = join(d.folder(bad), "episode.json"), broken = damage(readFileSync(json, "utf8")); writeFileSync(json, broken);
    await assert.rejects(d.episode(bad), /damaged/); await assert.rejects(d.episode(bad), /no longer on this desktop/);
    d.start(); d.start();
    assert.deepEqual((await d.m.status({}, PHONE)).episodes.map((e) => e.id), [good]);
    const aside = d.files(bad).filter((f) => f.startsWith("episode.json.corrupt-")); assert.equal(aside.length, 1); assert.equal(readFileSync(join(d.folder(bad), aside[0]), "utf8"), broken);
    assert.ok(existsSync(join(d.folder(bad), "ch-01.m4a"))); assert.equal(existsSync(json), false); assert.doesNotMatch(d.api.logs.join(), new RegExp(`vault|${SECRET}`));
  }
});

test("a start clears half-made folders, sounds and offers, touches nothing else, and an episode it was speaking is there to read", async (t) => {
  const d = await desk(t), whole = await made(d); d.now += 1000;
  const v = gate(), render = d.api.voice.render; let n = 0; d.api.voice.render = async (a) => { if (++n > 1) await v.done; return render(a); };
  await d.m.make({ choices: { ...(await d.m.status({}, PHONE)).last } }, PHONE); const s = await d.step("speaking"), id = s.job.episodeId;
  await d.m.sound({ id: whole, chapter: 0 }, PHONE);
  const root = join(d.api.dataDir, "episodes"), half = join(root, "20261226-110000-abcdef"); mkdirSync(half); writeFileSync(join(half, "ch-01.m4a"), "x"); mkdirSync(join(root, "mine")); writeFileSync(join(root, "mine", "note"), "x");
  while (n < 2) await new Promise((r) => setTimeout(r, 5));
  d.start(); v.open();
  assert.equal(existsSync(half), false); assert.ok(existsSync(join(root, "mine", "note"))); assert.equal(existsSync(join(d.api.dataDir, "offers")), false);
  const e = await d.episode(id); assert.match(e.soundWhy, /was interrupted/); assert.deepEqual(e.list.map((c) => c.ms), [2000, null]); assert.equal((await d.episode(whole)).soundWhy, null);
  await new Promise((r) => setTimeout(r, 30)); assert.deepEqual(d.files(id), ["ch-01.m4a", "episode.json"], "the late sound of the old run is not taken in"); assert.deepEqual(d.leftovers(), []);
});

test("the newest thirty are kept, newest first, and one can be deleted", async (t) => {
  const d = await desk(t), ids = []; d.api.voice.on = false;
  for (let i = 0; i < 32; i++) { d.now += 60_000; ids.push(await made(d)); }
  const s = await d.m.status({}, PHONE); assert.deepEqual(s.episodes.map((e) => e.id), ids.slice(2).reverse()); assert.equal(readdirSync(join(d.api.dataDir, "episodes")).length, 30);
  assert.equal((await d.m.remove({ id: ids[10] }, PHONE)).episodes.length, 29); assert.equal(existsSync(d.folder(ids[10])), false); await assert.rejects(d.m.remove({ id: ids[10] }, PHONE), /no longer/); await assert.rejects(d.m.remove({ id: "../config.json" }, PHONE), /no longer/); assert.deepEqual(d.leftovers(), []);
});

test("saved choices that do not parse are moved aside with the daily episode off; a part of another release is its default", async (t) => {
  const d = await desk(t), file = join(d.api.dataDir, "config.json"); await d.m.daily({ on: true, at: "07:00" }, PHONE);
  writeFileSync(file, "{"); d.start(); assert.equal((await d.m.status({}, PHONE)).daily.on, false); d.now = at(2026, 12, 27, 8); await d.it.tick(); assert.equal(d.api.asked.length, 0);
  assert.equal(readdirSync(d.api.dataDir).filter((f) => f.startsWith("config.json.corrupt-")).length, 1);
  writeFileSync(file, JSON.stringify({ last: { span: "decade" }, daily: { on: true, at: "06:30" } })); d.start(); const s = await d.m.status({}, PHONE); assert.deepEqual([s.last.span, s.daily], ["last", { on: true, at: "06:30" }]);
});
