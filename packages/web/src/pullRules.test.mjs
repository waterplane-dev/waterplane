// The one write that has a repo's apps come to the phone (pullRules.ts): the set-up offers' tap
// (`enableBuildsRule`) and the Android apps screen's switch (`setAppsRule`).
import test from "node:test";
import assert from "node:assert/strict";
import { cfgs, enableBuildsRule, putCfg, setAppsRule, withApps } from "./pullRules.ts";

function fakeConn() {
  const sent = [];
  return { sent, conn: { liveAsk: (f, blocked) => { sent.push(["ask", f, blocked]); return true; }, liveSend: (f, done, blocked) => { sent.push(["send", f, done, blocked]); return true; } } };
}

test("a rule nobody has read is ASKED for, never written over with defaults", () => {
  cfgs.set(new Map());
  const { sent, conn } = fakeConn();
  const toasts = [];
  assert.equal(enableBuildsRule("/r", "on", conn, (m) => toasts.push(m)), "asked");
  assert.deepEqual(sent.map((s) => [s[0], s[1].t]), [["ask", "pull.get"]]);
  assert.equal(cfgs.get().size, 0, "nothing written");
  assert.match(toasts[0], /tap again/);
});

test("an older desktop has one switch: on flips only enabled + builds, off touches nothing", () => {
  const rule = { enabled: false, builds: false, patterns: ["*.apk", "my typed words"], maxMb: 50 };
  cfgs.set(new Map([["/r", rule]]));
  const { sent, conn } = fakeConn();
  assert.equal(enableBuildsRule("/r", "download-by-itself is on", conn, () => {}), "saved");
  const want = { ...rule, enabled: true, builds: true };
  assert.deepEqual(cfgs.get().get("/r"), want);
  assert.deepEqual(sent, [["send", { t: "pull.save", repoDir: "/r", config: want }, "download-by-itself is on", "no connection — the rule lives on the desktop and was not saved"]]);
});

test("a desktop that knows the apps' switch: only that moves, both ways, files left alone (R-apk-035)", () => {
  const rule = { enabled: false, builds: false, match: ["*.pdf"], maxBytes: 5, apps: false };
  assert.deepEqual(withApps(rule, true), { ...rule, apps: true });
  assert.deepEqual(withApps({ ...rule, enabled: true, apps: true }, false), { ...rule, enabled: true, apps: false });
  assert.equal(withApps(rule, false), rule, "the same answer is no write");
  const old = { enabled: true, builds: true, match: [], maxBytes: 5 };
  assert.equal(withApps(old, false), old, "off on an older desktop would stop the files too");
});

test("the switch waits for a rule the desktop has not said yet, then writes it once (R-apk-035)", async () => {
  cfgs.set(new Map());
  const sent = [];
  const send = (f) => { sent.push(f); if (f.t === "pull.get") setTimeout(() => putCfg("/r", { enabled: false, builds: true, match: ["typed"], maxBytes: 0, apps: false }), 5); return true; };
  assert.equal(await setAppsRule("/r", true, send), "saved");
  assert.deepEqual(sent.map((f) => f.t), ["pull.get", "pull.save"]);
  assert.deepEqual(sent[1].config.match, ["typed"]);
  putCfg("/r", { enabled: false, builds: true, match: ["typed"], maxBytes: 0, apps: true });
  const again = (f) => { sent.push(f); if (f.t === "pull.get") setTimeout(() => putCfg("/r", { enabled: false, builds: true, match: ["typed"], maxBytes: 0, apps: true }), 5); return true; };
  assert.equal(await setAppsRule("/r", true, again), "same");
  assert.equal(sent.filter((f) => f.t === "pull.save").length, 1);
});

test("a rule this phone read long ago is asked for again: a pattern typed elsewhere since is kept", async () => {
  cfgs.set(new Map([["/r", { enabled: true, builds: true, match: ["old"], maxBytes: 0, apps: false }]]));
  let saved;
  const send = (f) => {
    if (f.t === "pull.get") setTimeout(() => putCfg("/r", { enabled: true, builds: true, match: ["old", "typed-elsewhere"], maxBytes: 0, apps: false }), 5);
    else saved = f.config;
    return true;
  };
  assert.equal(await setAppsRule("/r", true, send), "saved");
  assert.deepEqual(saved.match, ["old", "typed-elsewhere"]);
  assert.equal(await setAppsRule("/r", false, () => true, 5), "unsent", "no answer: the old copy is not written back");
});

test("no connection or no answer: nothing is written here either", async () => {
  cfgs.set(new Map());
  assert.equal(await setAppsRule("/r", true, () => false), "unsent");
  assert.equal(await setAppsRule("/r", true, () => true, 5), "unsent");
  cfgs.set(new Map([["/r", { enabled: false, builds: true, match: [], maxBytes: 0, apps: false }]]));
  assert.equal(await setAppsRule("/r", true, () => false), "unsent");
  assert.equal(cfgs.get().get("/r").apps, false);
});
