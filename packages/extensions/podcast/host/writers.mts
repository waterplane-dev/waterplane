/** Who writes, in words: the name, where the words go, and what it costs. */
import type { PluginWorkApi } from "@waterplane/shared";
import type { WriterChoice, WriterWords } from "../shared/wire.mjs";

/** `claude-opus-5-6` and `opus` as a person says them; another model by its own id. */
export function modelName(model: string): string {
  const m = /\b(opus|sonnet|haiku|fable)\b(?:-(\d+)(?:-(\d{1,2}))?(?!\d))?/i.exec(model);
  if (!m) return model;
  return `Claude ${m[1]![0]!.toUpperCase()}${m[1]!.slice(1).toLowerCase()}${m[2] ? ` ${m[2]}${m[3] ? `.${m[3]}` : ""}` : ""}`;
}

/** Measured 2026-12-26 on two real days cut to 126,000 characters: $0.49 and $0.24. Another model was not measured. */
function priceOf(model: string): string | null {
  const day = /opus/i.test(model) ? "$0.50" : /sonnet/i.test(model) ? "$0.25" : null;
  return day && `about ${day} at list price for a full day of work, more for a whole week`;
}

export function writerWords(api: Pick<PluginWorkApi, "writerInfo">): WriterWords[] {
  return (["best", "cheaper"] satisfies WriterChoice[]).map((choice) => {
    const who = api.writerInfo(choice);
    return "why" in who ? { choice, name: "Nobody right now", goes: who.why, price: null } : { choice, name: modelName(who.model), goes: who.goes, price: priceOf(who.model) };
  });
}
