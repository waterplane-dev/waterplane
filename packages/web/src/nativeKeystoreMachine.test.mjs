/**
 * The machine report handed to the shell with every fingerprint sheet, pinned without a phone.
 *
 *     node --test packages/web/src/nativeKeystoreMachine.test.mjs
 *
 * A shell that checks the report natively must ALWAYS get a `machineEnvelope` key, so its line can
 * say "none given" rather than nothing; an older shell must get exactly what it got before.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { bindMachineEnvelope, nativeKeystore, withMachineEnvelope } from "./nativeKeystore.ts";
import { bindApprovalLines } from "./sdk/approvalLines.ts";

const NEW_SHELL = { machineStatus: async () => ({ pinned: false, highestCounter: 0 }) };

test("a phone with no approval line is not asked: no machine key at all", () => {
  // Runs first: the module's own default source, and no approval line registered.
  bindApprovalLines(() => []);
  const o = { alias: "k" };
  assert.equal(withMachineEnvelope(o, NEW_SHELL), o);
});

test("by default the report is the first approval line's attestation", () => {
  const entry = (a) => ({ key: "x", feature: "x", useLine: () => null, attestation: () => a });
  bindApprovalLines(() => [entry(null), entry("ENV1"), entry("ENV2")]);
  try {
    assert.deepEqual(withMachineEnvelope({}, NEW_SHELL), { machineEnvelope: "ENV1" });
    bindApprovalLines(() => [entry(null)]);
    assert.deepEqual(withMachineEnvelope({}, NEW_SHELL), { machineEnvelope: null });
  } finally {
    bindApprovalLines(() => []);
  }
});

test("before App has rendered the prompt still opens: the registry's throw is no report, never a refusal", () => {
  // The sealed sign-ins' card is drawn instead of App, so nothing has bound `core()` yet.
  bindApprovalLines(() => { throw new Error("core() before App bound it"); });
  try {
    assert.deepEqual(withMachineEnvelope({ alias: "signin" }, NEW_SHELL), { alias: "signin", machineEnvelope: null });
  } finally {
    bindApprovalLines(() => []);
  }
});

test("an older shell is handed the prompt text unchanged", () => {
  bindMachineEnvelope(() => "ENV");
  try {
    const o = { alias: "k", title: "t" };
    assert.equal(withMachineEnvelope(o, {}), o);
    assert.equal(withMachineEnvelope(o, null), o);
  } finally {
    bindMachineEnvelope(() => null);
  }
});

test("a new shell always gets the key: the bound report, else null", () => {
  assert.deepEqual(withMachineEnvelope({ alias: "k" }, NEW_SHELL), { alias: "k", machineEnvelope: null });
  bindMachineEnvelope(() => "ENV");
  try {
    assert.deepEqual(withMachineEnvelope({ alias: "k" }, NEW_SHELL), { alias: "k", machineEnvelope: "ENV" });
    // The caller's own report wins; an empty one does not count as one.
    assert.deepEqual(withMachineEnvelope({ machineEnvelope: "MINE" }, NEW_SHELL), { machineEnvelope: "MINE" });
    assert.deepEqual(withMachineEnvelope({ machineEnvelope: "" }, NEW_SHELL), { machineEnvelope: "ENV" });
    bindMachineEnvelope(() => { throw new Error("boom"); });
    assert.deepEqual(withMachineEnvelope({}, NEW_SHELL), { machineEnvelope: null });
    bindMachineEnvelope(() => 42);
    assert.deepEqual(withMachineEnvelope({}, NEW_SHELL), { machineEnvelope: null });
  } finally {
    bindMachineEnvelope(() => null);
  }
});

test("wrap, unwrap and authenticate carry the report to a new shell", async () => {
  const seen = [];
  const spy = (name, ret) => async (o) => { seen.push([name, o.machineEnvelope]); return ret; };
  globalThis.Capacitor = { Plugins: { ShellKeystore: {
    ...NEW_SHELL,
    wrap: spy("wrap", { ctB64: "", nonceB64: "" }),
    unwrap: spy("unwrap", { dataB64: "" }),
    authenticate: spy("authenticate", { method: "biometric" }),
  } } };
  bindMachineEnvelope(() => "ENV");
  try {
    assert.equal(nativeKeystore.machineCheckInShell(), true);
    await nativeKeystore.wrap({ alias: "k", dataB64: "AA==" });
    await nativeKeystore.unwrap({ alias: "k", ctB64: "x", nonceB64: "y" });
    await nativeKeystore.authenticate({});
    assert.deepEqual(seen, [["wrap", "ENV"], ["unwrap", "ENV"], ["authenticate", "ENV"]]);
  } finally {
    bindMachineEnvelope(() => null);
    delete globalThis.Capacitor;
  }
});

test("an older shell: no machine key sent, and the machine calls say unavailable", async () => {
  const seen = [];
  globalThis.Capacitor = { Plugins: { ShellKeystore: { wrap: async (o) => { seen.push(o); return {}; } } } };
  bindMachineEnvelope(() => "ENV");
  try {
    assert.equal(nativeKeystore.machineCheckInShell(), false);
    await nativeKeystore.wrap({ alias: "k", dataB64: "AA==" });
    assert.equal("machineEnvelope" in seen[0], false);
    await assert.rejects(nativeKeystore.machineStatus(), (e) => e.code === "unavailable");
    await assert.rejects(nativeKeystore.machineVerify("ENV"), (e) => e.code === "unavailable");
    await assert.rejects(nativeKeystore.machinePin({ spki: "x", machineEnvelope: "E" }), (e) => e.code === "unavailable");
  } finally {
    bindMachineEnvelope(() => null);
    delete globalThis.Capacitor;
  }
});

test("pin and verify pass only their own argument; pin is sealed on a plain route", async () => {
  const seen = [];
  globalThis.Capacitor = { Plugins: { ShellKeystore: {
    ...NEW_SHELL,
    wrap: async () => ({}),
    machinePin: async (o) => { seen.push(["pin", o]); return { pinned: true, fingerprint: "ab", unchanged: false }; },
    machineVerify: async (o) => { seen.push(["verify", o]); return { word: "noneGiven" }; },
  } } };
  try {
    await nativeKeystore.machinePin({ spki: "S", machineEnvelope: "E", title: "a page title the shell never reads" });
    await nativeKeystore.machineVerify("");
    await nativeKeystore.machineVerify("ENV");
    assert.deepEqual(seen, [["pin", { spki: "S", machineEnvelope: "E" }], ["verify", { machineEnvelope: null }], ["verify", { machineEnvelope: "ENV" }]]);
    globalThis.location = { origin: "http://192.168.1.20:8770" };
    await assert.rejects(nativeKeystore.machinePin({ spki: "S", machineEnvelope: "E" }), (e) => e.code === "plainRoute");
  } finally {
    delete globalThis.Capacitor;
    delete globalThis.location;
  }
});

test("unpin passes only the machine's id, and an older shell says unavailable", async () => {
  const seen = [];
  globalThis.Capacitor = { Plugins: { ShellKeystore: { ...NEW_SHELL, wrap: async () => ({}),
    machineUnpin: async (o) => { seen.push(o); return { removed: true, pinned: false }; } } } };
  try {
    assert.deepEqual(await nativeKeystore.machineUnpin("aaaaaaaa-1111"), { removed: true, pinned: false });
    assert.deepEqual(seen, [{ hostId: "aaaaaaaa-1111" }]);
    globalThis.Capacitor = { Plugins: { ShellKeystore: { ...NEW_SHELL, wrap: async () => ({}) } } };
    await assert.rejects(nativeKeystore.machineUnpin("aaaaaaaa-1111"), (e) => e.code === "unavailable");
  } finally {
    delete globalThis.Capacitor;
  }
});
