/**
 * The shell's half of a sealed pairing: the TLS pin (`ShellTls`) and the update key (`ShellUpdate`).
 * The row is `storeSealed`'s; this runs right after it. Node-tested in `pairPake.test.mjs`.
 *
 * Neither can fail a pairing. A shipped APK has neither plugin and just goes without. A pin the
 * shell would not take leaves that desktop on the tailnet or on plain HTTP, as it was. Whether this
 * desktop may update the app is the native dialog's question (`askShell`): the row gets the key only
 * after a yes, a no is kept on it, and a row that holds one is not asked again by pairing again. Where
 * no shell keeps keys the pairing itself is the word for this one. `setPin` also clears the shell's
 * last refusal; a desktop that stopped offering TLS has only its pin removed. The pin follows the ROW,
 * not the reply: `storeSealed` keeps a pin off a vouched proxy's row.
 *
 * **Two different ids.** A TLS pin is keyed by the ROW (`SavedHost.id`): the native link and pull
 * hold only that, and `syncShellPins` removes any other at boot. So a set on the row replaces what
 * it held, whichever desktop that was, and a replaced pin forgets the WebView's TLS decisions. The
 * update key keeps the desktop's own `hostId`, which is checked against `signed.hostId`.
 */
import type { PakeSealedReply, SavedHost } from "@waterplane/shared";
import { hasShellTls, shellTls } from "./sdk/shellTls.ts";
import { pinOriginsOf } from "./lanRoute.ts";
import { nativePlugin } from "./shellBridge.ts";
import type { KV } from "./hosts.ts";
import { askShell, genOf, keepKey, type PinShell } from "./updatePins.ts";
import type { NativePin } from "./updateTrust.ts";

/** Resolves when the person has answered the native dialog, because a reload would take the
 *  question away. */
export async function pinSealed(kv: KV | null, host: SavedHost, reply: PakeSealedReply): Promise<void> {
  if (hasShellTls()) {
    try {
      if (host.tls) await shellTls.setPin({ hostId: host.id, spki: host.tls.spki, origins: pinOriginsOf(host, host.tls) });
      else await shellTls.removePin(host.id);
    } catch { /* see above */ }
  }
  if (!reply.updateKey) return;
  const update = nativePlugin<PinShell & { info(): Promise<{ updateKeys?: NativePin[] }> }>("Update");
  let pins: NativePin[] | undefined;
  try { pins = (await update?.info())?.updateKeys; } catch { return; }
  if (!update || !Array.isArray(pins)) keepKey(kv, host, reply.hostId, reply.updateKey, genOf(host, reply.updateKey));
  else if (!host.updateNo) await askShell(update, pins, kv, host, reply.hostId, reply.updateKey);
}
