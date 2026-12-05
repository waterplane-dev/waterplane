/**
 * The host tools' words: the load toast, the serve command, the endpoint list
 * and the sign-in code check.
 */
import test from "node:test";
import assert from "node:assert/strict";

import { endpoints, hostStatText, loginCodeProblem, serveCmd, updatePinLine } from "./logic.ts";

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

test("app version on a shell that needs a desktop's key: the sentence for the real state", () => {
  const paired = { id: "r1", name: "studio", base: "http://100.1.1.1:8770", hostId: "h0st01", updateKey: { key: "k", gen: 0 } };
  const added = { id: "r2", name: "laptop", base: "http://100.1.1.2:8770" };
  const pins = [{ hostId: "h0st01" }];
  assert.equal(updatePinLine(false, [], [added], added), null, "a shell that needs no key says nothing");
  assert.equal(updatePinLine(true, null, [added], added), null, "a shell that cannot say says nothing");
  assert.equal(updatePinLine(true, pins, [paired], paired), null, "the desktop in use is paired the secure way");
  assert.match(updatePinLine(true, [], [], null), /^This app takes updates only from a desktop paired with a pairing code/);
  const noCode = updatePinLine(true, pins, [paired, added], added);
  assert.match(noCode, /^laptop was added without a pairing code/);
  assert.match(noCode, /Updates come only from studio now\./);
  assert.match(updatePinLine(true, [], [paired], paired), /^studio offered the key that signs its updates, but this phone has not taken it yet/);
  assert.ok(!/Android|iPhone|iOS/.test(updatePinLine(true, [], [added], added)), "never a platform name");
});
