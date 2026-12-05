import { copyFileSync, existsSync, readFileSync } from "node:fs";

/** Copy `src` to `dst` unless `dst` already holds the same bytes. Content, not size or mtime: a
 *  same-size changed source (a patched worker) must never leave a stale asset behind. */
export function copyIfChanged(src, dst) {
  if (existsSync(dst) && readFileSync(dst).equals(readFileSync(src))) return false;
  copyFileSync(src, dst);
  return true;
}
