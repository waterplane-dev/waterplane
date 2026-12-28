/** A place another app asks for (`openPlace.ts`): looked up in this app's lists, opened, and nothing more. */
import test, { beforeEach, mock } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({
  resolve(spec, ctx, next) {
    if (spec.endsWith("sdk/hostName.ts")) return { url: `data:text/javascript,export const otherDesktopAt=(at)=>at==="http://other:8770"%3F"Laptop":null`, shortCircuit: true };
    return next(spec, ctx);
  },
});
const { bindCore } = await import("../api.ts");
const { ON_OTHER_DESKTOP, REPO_GONE, SESSION_GONE, openPlace } = await import("./openPlace.ts");

const { AWAY_FOR_MS, FILLED, leaveForFill } = await import("../compose/fillAway.ts");

const calls = [];
let world, over = 0; // `over`: the sheets over the session
const part = (own = {}) => new Proxy(own, { get: (t, k) => k in t ? t[k] : ((...a) => { calls.push([String(k), ...a]); }) });
beforeEach(() => {
  calls.length = 0;
  world = { sessions: [{ id: "s1" }], repoForCwd: (c) => (c === "/r/shop" ? { worktreePath: c } : null) };
  bindCore({ world, nav: part({ get overlay() { return over > 0 ? "pull" : null; }, attach: (s) => { calls.push(["attach", s]); if (over > 0) over--; } }), say: part(), conn: part(), queue: part(), send: part(), launch: part(), compose: part() });
});
const none = () => false;

test("R-navigation-026: each place opens its screen, and no call but that is made", () => {
  openPlace({ k: "session", id: "s1" }, none);
  openPlace({ k: "backlog", cwd: "/r/shop", id: "i1" }, none);
  openPlace({ k: "devices" }, none);
  openPlace({ k: "downloads" }, none);
  assert.deepEqual(calls, [["attach", { id: "s1" }], ["openBacklogCut", "/r/shop", ["i1"]], ["open", "devices"], ["open", "pull"]]);
  const ext = []; openPlace({ k: "extension", id: "notes" }, (id) => ext.push(id) > 0);
  assert.deepEqual(ext, ["notes"]); assert.equal(calls.length, 4);
});

test("R-navigation-026: a session that lies under two sheets is what is on the screen in the end", () => {
  mock.timers.enable({ apis: ["setTimeout", "Date"] });
  try { over = 2; openPlace({ k: "session", id: "s1" }, none); for (let i = 0; i < 20; i++) mock.timers.tick(300); assert.equal(over, 0); assert.equal(calls.length, 2, "and no more once it is"); }
  finally { over = 0; mock.timers.reset(); }
});

test("R-navigation-026: what is not in the lists is waited for, then said; another desktop's is said at once", () => {
  mock.timers.enable({ apis: ["setTimeout", "Date"] });
  try {
    openPlace({ k: "session", id: "s2" }, none); openPlace({ k: "backlog", cwd: "/r/gone", id: "i1" }, none);
    mock.timers.tick(3000); assert.deepEqual(calls, []);
    world.sessions = [{ id: "s2" }];
    mock.timers.tick(300); assert.deepEqual(calls, [["attach", { id: "s2" }]], "a cold start: the list comes later");
    for (let i = 0; i < 60; i++) mock.timers.tick(300);
    assert.deepEqual(calls.slice(1), [["toast", REPO_GONE]]);
    openPlace({ k: "session", id: "s9" }, none); for (let i = 0; i < 60; i++) mock.timers.tick(300);
    assert.deepEqual(calls.at(-1), ["toast", SESSION_GONE]);
  } finally { mock.timers.reset(); }
  calls.length = 0;
  openPlace({ k: "session", id: "s2", at: "http://other:8770" }, none);
  assert.deepEqual(calls, [["toast", ON_OTHER_DESKTOP("Laptop")]]);
});

test("R-navigation-027: that a password was typed is said only for the terminal a filler left from, once, and not for ever", () => {
  const toasts = (p) => { calls.length = 0; openPlace(p, none); return calls.filter((c) => c[0] === "toast").map((c) => c[1]); };
  const back = { k: "session", id: "s1", filled: "yes" };
  assert.deepEqual(toasts(back), [], "any app can send that");
  leaveForFill("s2"); assert.deepEqual(toasts(back), [], "another terminal's");
  leaveForFill("s1"); assert.deepEqual(toasts({ k: "session", id: "s1" }), []);
  assert.deepEqual(toasts(back), [FILLED.yes]);
  assert.deepEqual(toasts(back), [], "once");
  leaveForFill("s1"); assert.deepEqual(toasts({ ...back, filled: "unsure" }), [FILLED.unsure]);
  leaveForFill("s1", Date.now() - AWAY_FOR_MS - 1); assert.deepEqual(toasts(back), []);
});
