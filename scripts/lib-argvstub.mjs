/**
 * A stand-in `claude` that writes the arguments it was started with to a file, then waits.
 *
 * To a file and never to the screen. The screen is 80 by 24 and the command line is longer than that: the hooks
 * alone fill most of it. A flag was broken over two rows, or had scrolled away before anybody attached, whenever
 * something ahead of it grew (four scripts failed one push after another for one new header, 2026-12-31).
 */
import { chmodSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export function argvStub(root) {
  const bin = join(root, "echoargs.sh");
  const file = join(root, "argv.txt");
  // One line per start: a line break inside an argument would make two of one.
  writeFileSync(bin, `#!/bin/bash\na="$*"\nprintf '%s\\n' "\${a//$'\\n'/ }" >> "${file}"\nread x\n`);
  chmodSync(bin, 0o755);
  const starts = () => (existsSync(file) ? readFileSync(file, "utf8").split("\n").filter(Boolean) : []);
  /** The first start whose arguments hold `text`; "" when none did in time. Waited for, never slept for. */
  const started = async (text, ms = 20_000) => {
    for (let t = 0; ; t += 50) {
      const line = starts().find((l) => l.includes(text));
      if (line || t >= ms) return line ?? "";
      await new Promise((r) => setTimeout(r, 50));
    }
  };
  return { bin, starts, started };
}

/** A flag and its value as they were passed, for a check's own words: the whole line is 2,000 characters. */
export const flagOf = (line, flag) => new RegExp(`${flag}(?: (?!--)\\S+)?`).exec(line)?.[0] ?? `no ${flag}`;
