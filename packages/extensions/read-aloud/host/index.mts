/**
 * Read aloud's host half: a voice on this desktop, asked for one clip at a time by the phone that plays it
 * (`shared/wire.mts`; the plan is docs/analysis/read-aloud/README.md).
 *
 * Nothing is spoken, downloaded or asked of a model without a tap, and nothing runs between two clips. At start it
 * only empties its own temp folder, and on an Intel Mac asks the system once what the processor can do.
 */
import { DEFAULT_HOST_PORT, handleAll, makeEnvReader, type HostPluginApi } from "@waterplane/shared";
import type { ReadAloudInProcess, ReadAloudMethods } from "../shared/wire.mjs";
import { createReadAloud, type ReadAloud } from "./readaloud.mjs";

export { createReadAloud } from "./readaloud.mjs";

let current: { readonly it: ReadAloud; readonly off: () => void } | null = null;

export async function activate(api: HostPluginApi): Promise<void> {
  deactivate();
  const port = Number(makeEnvReader(process.env, (m) => api.log(m)).env("PORT")) || DEFAULT_HOST_PORT;
  const it = createReadAloud(api, { ownPort: port });
  await it.begin();
  // A mapped copy: an interface has no index signature, which `handleAll`'s constraint asks for.
  type All = ReadAloudMethods & ReadAloudInProcess;
  const off = handleAll<{ [K in keyof All]: All[K] }>(api, it.methods);
  current = { it, off };
}

export function deactivate(): void {
  current?.off();
  current?.it.stop();
  current = null;
}

/** The daemon exits: what runs must not outlive it. */
export function shutdown(): void {
  current?.it.stop();
}
