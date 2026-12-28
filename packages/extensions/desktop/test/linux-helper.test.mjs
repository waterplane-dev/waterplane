/**
 * The Linux helper's own sources against a pretended GNOME (`pretend/`): lock, dark screen, stop button, monitors,
 * Caps Lock and typing, with a clock that jumps. No GNOME and no GStreamer, so it runs wherever python3 does. The
 * encoders and keyboard layouts of a real machine are `helper-linux/selftest.sh`'s, run there.
 */
import { execFileSync, spawnSync } from "node:child_process";
import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";

const SCENARIOS = fileURLToPath(new URL("./pretend/scenarios.py", import.meta.url));
const python = spawnSync("python3", ["-c", "import sys; sys.exit(sys.version_info < (3, 9))"]).status === 0;

test("the Linux helper at a desktop that somebody else uses too (R-desktop-031)", { skip: !python && "python3 (3.9 or newer) is not installed" }, async (t) => {
  const lines = execFileSync("python3", ["-B", SCENARIOS], { encoding: "utf8", timeout: 100_000 }).trim().split("\n").map((l) => JSON.parse(l));
  assert.ok(lines.length >= 15, `${lines.length} scenarios ran`);
  for (const { name, error } of lines) await t.test(name.replaceAll("_", " "), () => assert.equal(error, null, error ?? ""));
});
