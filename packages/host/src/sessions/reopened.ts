/**
 * Which session a CLOSED one was reopened as — by a person's tap or by a fan-out's lead sending
 * it words (R-sessions-076).
 *
 * Beside `resume.ts`'s `revivedBy`, and apart from it on purpose: a revived pairing says "this one
 * died at a usage limit", and `diedAtLimit` and the intents' follow read it as that. This one only
 * says where the conversation went on, so a run that remembers the old id still finds it.
 *
 * Persisted (`reopened.json`), because session ids outlive the daemon under tmux. Bounded by count,
 * oldest first; losing one costs a link, never work.
 */
import { join } from "node:path";
import { hostStateDir } from "../branddirs.js";
import { readJsonGuarded, writeJsonAtomic } from "../jsonstore.js";

const REOPENED_MAX = 200;

export class ReopenedSlice {
  private to = new Map<string, string>();
  private readonly path: string;

  constructor(root: string) {
    this.path = join(hostStateDir(root), "reopened.json");
    try {
      for (const [from, to] of Object.entries(readJsonGuarded<Record<string, unknown>>(this.path, {}))) if (typeof to === "string" && to) this.to.set(from, to);
    } catch { /* missing or corrupt: a memory aid, never a source of truth */ }
  }

  note(from: string, to: string): void {
    if (from === to) return;
    this.to.delete(from); // re-inserted last: insertion order is age
    this.to.set(from, to);
    while (this.to.size > REOPENED_MAX) this.to.delete(this.to.keys().next().value!);
    try { writeJsonAtomic(this.path, Object.fromEntries(this.to)); } catch { /* still held in memory */ }
  }

  next(id: string): string | null { return this.to.get(id) ?? null; }
}
