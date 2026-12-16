/**
 * What the decisions sheet reads: every record in the repo's `docs/decisions/`, newest first. Reads
 * only; the records are written by whoever decided (skill `decisions`), never from here.
 */
import { createHash } from "node:crypto";
import type { PluginRepoScope } from "@waterplane/shared";
import { DECISIONS_DIR, parseDecision, type Decision } from "../shared/decisions.mjs";
import type { DecisionList } from "../shared/methods.mjs";
import { cutParts } from "./list.mjs";

/** A record's file name starts with its date; a README or a note beside the records is not one. */
const RECORD = /^\d{4}-\d{2}-\d{2}-.+\.md$/;

const names = (scope: PluginRepoScope): string[] =>
  (scope.listDir(DECISIONS_DIR) ?? []).filter((e) => !e.dir && RECORD.test(e.name)).map((e) => e.name).sort().reverse();

/** The menu line's number: file names only, no reads. */
export const countDecisions = (scope: PluginRepoScope): number => names(scope).length;

/** One part of the list; the sheet joins them, as it does the requirements (a call's answer has a size cap). */
export function decisionsOf(scope: PluginRepoScope, part: number): DecisionList {
  const all: Decision[] = names(scope).flatMap((n) => {
    const text = scope.readFile(`${DECISIONS_DIR}/${n}`, 200_000);
    return text === null ? [] : [parseDecision(n.slice(0, -3), text)]; // gone between the listing and the read
  });
  const parts = cutParts(all, (d) => Buffer.byteLength(JSON.stringify(d), "utf8"));
  const version = createHash("sha256").update(JSON.stringify(all)).digest("hex").slice(0, 16);
  return { items: parts[part] ?? [], parts: parts.length, version };
}
