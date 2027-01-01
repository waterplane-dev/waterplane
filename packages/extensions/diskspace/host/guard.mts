/**
 * The delete guard: the one place that decides whether a candidate's path may be removed. Split out
 * of `candidates.mts` so it can be reviewed on its own. Used by the scan and again by `remove`.
 */
import { lstat, realpath } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, relative, sep } from "node:path";
import { BUILD_NAMES, UDID_RE, WIN_CACHES, cachesFor, relMatches, winHomeOf, type Candidate, type Roots } from "./candidates.mjs";

// ── the containment check every delete passes, at scan time and again at delete time ──

/** Which anchor a deletable category is held inside, and the shape its relative path must have. */
function anchorOf(c: Candidate, r: Roots, path: string): { base: string; shapeOk: (rel: string[]) => boolean; fileOk?: boolean } | null {
  const win = winHomeOf(r);
  switch (c.category) {
    case "cache": return { base: r.home, shapeOk: (rel) => cachesFor(r).some((f) => relMatches(f.rel, rel)) };
    case "wcache": return win ? { base: win, shapeOk: (rel) => WIN_CACHES.some((f) => relMatches(f.rel, rel)) } : null;
    // A %TEMP% entry may be a file: the one category where a non-folder is deleted.
    // Anchored at the Windows home like wcache, so a link at AppData, Local or Temp refuses too.
    case "wtemp": return win ? { base: win, shapeOk: (rel) => rel.length === 4 && rel.slice(0, 3).join("/") === "AppData/Local/Temp", fileOk: true } : null;
    case "hf": return { base: r.home, shapeOk: (rel) => rel.length === 4 && rel.slice(0, 3).join("/") === ".cache/huggingface/hub" && rel[3]!.startsWith("models--") };
    // Emptied by `simctl erase`, not by path; checked all the same, so a simulator folder that is a link is never offered.
    case "sim": return { base: r.home, shapeOk: (rel) => rel.length === 5 && rel.slice(0, 4).join("/") === "Library/Developer/CoreSimulator/Devices" && UDID_RE.test(rel[4]!) };
    case "build": return { base: r.root, shapeOk: (rel) => rel.length >= 2 && BUILD_NAMES.has(rel.at(-1)!) };
    // Anchored at the folder holding tmpRoot, so tmpRoot itself must be a real folder (in a shared /tmp another user can plant a link there).
    case "tmp": return { base: dirname(r.tmpRoot), shapeOk: (rel) => rel.length === 3 && rel[0] === basename(r.tmpRoot) };
    default: void path; return null;
  }
}

/**
 * Null when `path` may be removed as a `c.category` candidate, else the sentence why not. The path
 * must be absolute and lexically inside its anchor with the category's shape, must not be a symlink,
 * and its REALPATH must be exactly the anchor's realpath joined with the same relative path — so a
 * symlink anywhere between the anchor and the leaf (or a swapped-in one since the scan) refuses.
 */
export async function safeToRemove(c: Candidate, r: Roots, path: string): Promise<string | null> {
  const a = anchorOf(c, r, path);
  if (!a) return `${c.label}: this kind of entry has no delete path`;
  if (!isAbsolute(path)) return `${c.label}: not an absolute path`;
  const relText = relative(a.base, path);
  if (!relText || relText.startsWith("..") || isAbsolute(relText)) return `${c.label}: outside ${a.base}`;
  const rel = relText.split(sep);
  if (rel.some((s) => s === ".." || s === "." || s === "")) return `${c.label}: not a plain path under ${a.base}`;
  if (!a.shapeOk(rel)) return `${c.label}: not a ${c.category} path this extension deletes`;
  let st;
  try { st = await lstat(path); } catch { return `${c.label}: no longer there`; }
  if (st.isSymbolicLink()) return `${c.label}: is a symlink — refusing to follow it`;
  if (!st.isDirectory() && !(a.fileOk && st.isFile())) return `${c.label}: not a folder`;
  let real: string, base: string;
  try { real = await realpath(path); base = await realpath(a.base); } catch { return `${c.label}: its real location could not be read`; }
  if (real !== join(base, ...rel)) return `${c.label}: resolves to ${real}, outside where it should be — refusing`;
  if (c.category === "tmp") {
    // A real folder planted by another user is as bad as a link: they could swap a session folder for a link while we delete.
    // So the scratchpad root must be ours and closed to anyone else (a group that is only our own, as on a private-group distro, is fine).
    let rs;
    try { rs = await lstat(r.tmpRoot); } catch { return `${c.label}: no longer there`; }
    const uid = process.getuid?.(), gid = process.getgid?.();
    if (uid !== undefined && rs.uid !== uid) return `${c.label}: ${r.tmpRoot} belongs to another user — refusing`;
    if (rs.mode & 0o002 || (rs.mode & 0o020 && gid !== undefined && rs.gid !== gid)) return `${c.label}: ${r.tmpRoot} is writable by other users — refusing`;
  }
  return null;
}
