/**
 * The one frame beside `plugin.*` that a page of one extension may write: a line for a terminal that waits for a password, typed
 * once. It is the frame the main app's masked field sends (`core/compose/useCompose.ts` `sendSecret`: raw keys and a Return, no
 * queue), and the rule is the frame, not its type: `grant` holds that very object, `mayWrite` takes it out, and nothing else on
 * the page has a way to put one in.
 *
 * What it keeps of `sendSecret`: written now or not at all, never stored, never sent again. What it adds is the desktop's receipt
 * (`input.ack`), because this page does not see the terminal. The ackId is for that receipt only; no retry carries it.
 */
import type { ClientMessage, HostMessage } from "@waterplane/shared";
import { newAckId } from "../outbox.ts";
import type { HostConnection } from "../ws.ts";
import { mayWrite } from "./coreAlone.ts";

/** "typed": the desktop wrote it into the terminal. "not": nothing was written. "unsure": it left, and no answer came. */
export type Typed = "typed" | "not" | "unsure";
export type TypeOnce = (sessionId: string, value: string) => Promise<Typed>;
export const TYPED_WAIT_MS = 8000;

export function typerOn(conn: Pick<HostConnection, "status" | "trySend" | "on">, waitMs = TYPED_WAIT_MS): TypeOnce {
  const grant = new WeakSet<ClientMessage>();
  return (sessionId, value) => new Promise((done) => {
    if (conn.status !== "open" || !sessionId || !value) { done("not"); return; }
    const ackId = newAckId();
    const frame: ClientMessage = { t: "session.input", id: sessionId, data: `${value}\r`, ackId };
    let timer: ReturnType<typeof setTimeout> | undefined = undefined;
    const off = conn.on((m: HostMessage) => { if (m.t === "input.ack" && m.ackId === ackId) end(m.ok ? "typed" : "not"); });
    const end = (r: Typed): void => { clearTimeout(timer); off(); done(r); };
    grant.add(frame);
    if (!mayWrite(frame, grant) || !conn.trySend(frame)) { end("not"); return; }
    timer = setTimeout(() => end("unsure"), waitMs);
  });
}
