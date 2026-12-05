/**
 * The `claude` the update script runs: `WATERPLANE_CLAUDE_BIN` (the host's resolved binary, or the person's
 * choice) wins; on native Windows PATH is searched for `claude.exe`, then the npm `claude.cmd` shim. `spawn`
 * cannot start a `.cmd`/`.bat` (ENOENT bare, EINVAL by path) and the prompts carry quotes, so a shim is
 * followed to what it runs: the package's own `claude.exe`, or its `cli.js` under this node. Anywhere else,
 * plain `claude` from PATH.
 */
import { existsSync } from "node:fs";
import { posix, win32 } from "node:path";

// The knob's name comes from BRAND (shared/dist is built before the host runs this script).
const BIN_VAR = (await import(new URL("../../packages/shared/dist/brand.js", import.meta.url).href)).envName("CLAUDE_BIN");
const SHIM = /\.(cmd|bat)$/i;
const PKG = ["node_modules", "@anthropic-ai", "claude-code"];

/** `{ cmd, pre }`: the program to spawn and the arguments that go before the script's own. */
export function claudeCommand(env = process.env, platform = process.platform, exists = existsSync, node = process.execPath) {
  const p = platform === "win32" ? win32 : posix;
  let bin = env[BIN_VAR];
  if (!bin && platform !== "win32") return { cmd: "claude", pre: [] };
  if (!bin) {
    for (const d of (env.PATH || env.Path || "").split(";").filter(Boolean)) {
      bin = ["claude.exe", "claude.cmd"].map((n) => p.join(d, n)).find((c) => exists(c));
      if (bin) break;
    }
  }
  if (!bin) return { cmd: "claude", pre: [] };
  if (!SHIM.test(bin)) return { cmd: bin, pre: [] };
  const pkg = p.join(p.dirname(bin), ...PKG);
  const exe = p.join(pkg, "bin", "claude.exe");
  if (exists(exe)) return { cmd: exe, pre: [] };
  const js = p.join(pkg, "cli.js");
  if (exists(js)) return { cmd: node, pre: [js] };
  throw new Error(`${bin} is a .cmd shim, which cannot be spawned directly and whose package was not found beside it. Set ${BIN_VAR} to the claude.exe path.`);
}
