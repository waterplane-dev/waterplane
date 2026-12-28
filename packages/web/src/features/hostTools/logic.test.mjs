/**
 * The host tools' words: the load toast, the serve command, the endpoint list
 * and the sign-in code check.
 */
import test from "node:test";
import assert from "node:assert/strict";

import { endpoints, hostStatText, loginCodeProblem, serveCmd, strayPins, updatePinLine } from "./logic.ts";

test("the host load reads as one line", () => {
  assert.equal(
    hostStatText({ cpuPct: 12, loadavg: [1, 0.5, 0.25], cores: 8, memTotal: 16e9, memFree: 4e9 }),
    "CPU 12% · load 1.00/0.50/0.25 · 8 cores · mem 12.0/16.0G",
  );
});

test("the serve command splices the resolved binary and the port", () => {
  assert.equal(serveCmd({ tailscaleBin: null, hostPort: 8770 }), "tailscale serve --bg --https=443 http://127.0.0.1:8770");
  assert.equal(serveCmd({ tailscaleBin: "/Applications/T.app/tailscale", hostPort: 9 }), "/Applications/T.app/tailscale serve --bg --https=443 http://127.0.0.1:9");
});

test("endpoints: https first, then the tailnet IP, then each LAN IP; absent ones skipped", () => {
  const all = endpoints({ httpsUrl: "https://h.ts.net", tailscaleIp: "100.1.2.3", lanIps: ["192.168.1.5"], hostPort: 8770 });
  assert.deepEqual(all.map((e) => e.url), ["https://h.ts.net", "http://100.1.2.3:8770", "http://192.168.1.5:8770"]);
  assert.deepEqual(endpoints({ httpsUrl: null, tailscaleIp: null, lanIps: [], hostPort: 1 }), []);
});

test("a sign-in code is refused empty or with whitespace, and said why", () => {
  assert.match(loginCodeProblem(""), /empty/);
  assert.match(loginCodeProblem("ab cd"), /does not look like a code/);
  assert.equal(loginCodeProblem("abc123"), null);
});

// R-apk-031
test("app version on a shell that needs a desktop's key: who may update the app, and the tap that changes it", () => {
  const studio = { id: "r1", name: "studio", base: "http://100.1.1.1:8770", hostId: "h0st01", updateKey: { key: "k", gen: 0 } };
  const laptop = { id: "r2", name: "laptop", base: "http://100.1.1.2:8770" };
  const pins = [{ hostId: "h0st01", key: "k" }];
  assert.equal(updatePinLine(false, [], [laptop], laptop), null, "a shell that needs no key says nothing");
  assert.equal(updatePinLine(true, null, [laptop], laptop), null, "a shell that cannot say says nothing");
  assert.equal(updatePinLine(true, [], [], null), null, "no desktop, no question");
  assert.deepEqual(updatePinLine(true, pins, [studio], studio), { line: "Updates come from studio, which you allowed.", tap: "stop" });
  const open = updatePinLine(true, pins, [studio, laptop], laptop);
  assert.equal(open.tap, "allow");
  assert.match(open.line, /^laptop may not update the app until you allow it\./);
  assert.match(open.line, /Updates come only from studio\./);
  const none = updatePinLine(true, [], [studio], studio);
  assert.equal(none.tap, "allow", "a key only the row holds is not allowed yet");
  assert.match(none.line, /keeps the build it has/);
  const no = updatePinLine(true, pins, [studio, laptop], { ...laptop, updateNo: true });
  assert.equal(no.tap, "allow", "a no can be taken back here");
  assert.match(no.line, /^You chose not to let laptop update the app\./);
  for (const x of [open, none, no]) assert.ok(!/Android|iPhone|iOS/.test(x.line), "never a platform name");
});

// R-apk-031. The id is only what a desktop says; the key on its row is what the person allowed it with.
test("a desktop that says it is an allowed one is never shown as allowed", () => {
  const studio = { id: "r1", name: "studio", base: "http://100.1.1.1:8770", hostId: "h0st01", updateKey: { key: "k", gen: 0 } };
  const pins = [{ hostId: "h0st01", key: "k" }];
  for (const updateKey of [undefined, { key: "other", gen: 0 }]) for (const updateNo of [undefined, true]) {
    const mailbox = { id: "r2", name: "mailbox", base: "http://100.1.1.2:8770", hostId: "h0st01", updateKey, updateNo };
    const twin = updatePinLine(true, pins, [studio, mailbox], mailbox);
    assert.deepEqual(twin, { line: "mailbox says it is studio, but you have not allowed mailbox. It can only pass on updates that studio signed. If you did not expect this, remove mailbox under Desktops.", tap: null, warn: true });
    assert.equal(updatePinLine(true, pins, [studio, mailbox], studio).tap, "stop");
    assert.deepEqual(strayPins(pins, [studio, mailbox]), []);
    // The allowed one is saved here no more, or its row was added anew.
    const left = updatePinLine(true, pins, [mailbox], mailbox);
    assert.deepEqual([left.tap, left.stop], ["stop", "stop allowing that one"], "the button names the old one, not the desktop in use");
    assert.match(left.line, /^mailbox says it is a desktop you allowed before\./);
    assert.deepEqual(strayPins(pins, [mailbox]), ["h0st01"], "and it does not hide the Allow that is left over");
  }
});

test("app version names a desktop that is allowed and saved here no more, so it can be ended", () => {
  const studio = { id: "r1", name: "studio", base: "http://100.1.1.1:8770", hostId: "h0st01", updateKey: { key: "k", gen: 0 } };
  const pin = { hostId: "h0st01", key: "k" };
  assert.deepEqual(strayPins([pin, { hostId: "g0ne0001", key: "g" }], [studio]), ["g0ne0001"]);
  assert.deepEqual(strayPins([pin], [studio, { id: "r2", name: "laptop", base: "http://100.1.1.2:8770" }]), []);
  assert.deepEqual(strayPins(null, [studio]), []);
});
