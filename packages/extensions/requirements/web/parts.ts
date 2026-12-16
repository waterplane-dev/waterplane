/**
 * A long list arrives in parts (one `plugin.call` answer has a size cap). This asks for the first,
 * then for the rest together, and joins them only when every part was cut from the SAME items: the
 * files can change between two calls, and a list joined from two states would miss or repeat items.
 * Pure (the call is handed in); node-tested (`parts.test.mjs`).
 */
import type { PluginCallResult } from "@waterplane/sdk";

/** `join` gets every part in order, the first one first. */
export async function readParts<T extends { parts?: number; version?: string }>(
  ask: (part: number) => Promise<PluginCallResult<T>>, join: (parts: T[]) => T,
): Promise<PluginCallResult<T>> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const first = await ask(0);
    // An older host does not know `part`: it answers the whole list, with no `parts`.
    if (!first.ok || !first.result.parts || first.result.parts === 1) return first;
    const rest = await Promise.all(Array.from({ length: first.result.parts - 1 }, (_, i) => ask(i + 1)));
    const failed = rest.find((r) => !r.ok);
    if (failed) return failed;
    const lists = [first, ...rest].flatMap((r) => (r.ok ? [r.result] : []));
    if (lists.some((l) => l.version !== first.result.version)) continue;
    return { ok: true, result: join(lists) };
  }
  return { ok: false, error: "the list kept changing while it was read — try again in a moment" };
}
