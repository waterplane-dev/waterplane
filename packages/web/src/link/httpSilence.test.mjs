import { test } from "node:test";
import assert from "node:assert/strict";
import { HttpSilence, onHttpSilent, ridesRoute, watchSilence } from "./httpSilence.ts";

const fuse = (started, now) => ({ started, now, answered: false, fused: true });

test("two fuses with no answer since they started: the route is silent", () => {
  const s = new HttpSilence();
  s.ended({ started: 0, now: 10, answered: true, fused: false });
  assert.equal(s.ended(fuse(100, 12_100)), false, "one could be a slow endpoint");
  assert.equal(s.ended(fuse(200, 20_200)), true);
  assert.equal(s.ended(fuse(300, 20_300)), true, "still silent, so a caller that held back is asked again");
});

test("an answer of any status in between clears it", () => {
  const s = new HttpSilence();
  s.ended(fuse(0, 12_000));
  s.ended({ started: 5_000, now: 13_000, answered: true, fused: false });
  assert.equal(s.ended(fuse(6_000, 18_000)), false, "it started before the answer");
  assert.equal(s.ended(fuse(14_000, 26_000)), false);
});

test("a cancel or a transport error is not a silence", () => {
  const s = new HttpSilence();
  for (let i = 0; i < 5; i++) assert.equal(s.ended({ started: i, now: 20_000, answered: false, fused: false }), false);
});

test("a route move forgets the old route's requests", () => {
  const s = new HttpSilence();
  s.ended(fuse(0, 12_000));
  s.reset(12_500);
  assert.equal(s.ended(fuse(1_000, 13_000)), false, "it ran on the old route");
  assert.equal(s.ended(fuse(13_000, 25_000)), false);
  assert.equal(s.ended(fuse(13_100, 25_100)), true);
});

test("only a relative /api/ address rides the route", () => {
  assert.equal(ridesRoute("/api/transcript?id=x"), true);
  assert.equal(ridesRoute("https://192.168.0.5:8771/api/health"), false, "the LAN probe names its own address");
  assert.equal(ridesRoute("/assets/index.js"), false);
});

test("the listener hears a silent route only while the socket is healthy", () => {
  let heard = 0, healthy = false;
  onHttpSilent(() => { heard++; });
  const wire = { progress() {}, end() {} };
  const die = (url = "/api/repos") => watchSilence(url, wire, () => healthy).end({ answered: false, fuseMs: 12_000 });
  die(); die(); die();
  assert.equal(heard, 0, "a dead socket is the socket's own failure");
  healthy = true;
  die("https://192.168.0.5:8771/api/health");
  assert.equal(heard, 0);
  die();
  assert.equal(heard, 1);
});
