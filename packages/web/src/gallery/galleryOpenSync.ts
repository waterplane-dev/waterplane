import type { Row } from "./galleryTypes";

/**
 * The listing's copy of the open file when it is a NEWER version of it, else null.
 *
 * `open` is a snapshot; a report regenerated at the same path lands in the listing
 * with a later mtime, and only moving `open` onto that row re-runs the viewer's
 * mtime-keyed effects (fetch, read mark). Older or equal mtimes never move it: a stale
 * listing must not roll the viewer back, nor an unchanged file refetch.
 * Rows carry `repoId` only for all-repos hits: both sides resolve through the context
 * `repoId` (as `repoOfRow` does; not imported, to keep this pure for node tests).
 */
export function newerOpenRow(open: Row | null, files: Row[], repoId?: string): Row | null {
  if (!open) return null;
  const hit = files.find((f) => f.relPath === open.relPath && (f.repoId ?? repoId) === (open.repoId ?? repoId));
  return hit && hit.mtime > open.mtime ? hit : null;
}
