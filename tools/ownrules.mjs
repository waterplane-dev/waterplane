/**
 * Does an extension keep its OWN rule in place of a repo-wide guard? Said in its `publictree.json`:
 * `"ownRules": { "<guard>": "<why, and what holds it instead>" }`. The reason stands in the extension's
 * folder, so a public guard never has to name an extension that is private.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const EXTENSIONS = fileURLToPath(new URL("../packages/extensions/", import.meta.url));

export function hasOwnRule(id, guard, dir = EXTENSIONS) {
  const f = join(dir, id, "publictree.json");
  if (!existsSync(f)) return false;
  const why = JSON.parse(readFileSync(f, "utf8")).ownRules?.[guard];
  return typeof why === "string" && why.length > 0;
}

/** The same for a repo path: `packages/extensions/<id>/…` of an extension that has its own rule. */
export const underOwnRule = (path, guard, dir = EXTENSIONS) => {
  const id = /^packages\/extensions\/([^/]+)\//.exec(path)?.[1];
  return id !== undefined && hasOwnRule(id, guard, dir);
};
