/**
 * Reading what ANOTHER desktop answered without trusting it: its redirects never, its body up to a cap.
 *
 * A paired desktop may be the one that was broken into. Left alone, `fetch` follows its redirect, and a
 * 307 to `http://127.0.0.1:<port>/api/agent/…` replays this host's own POST at its own loopback routes,
 * which take the caller for an agent on this machine. So a call to another desktop passes
 * `redirect: "manual"`, and a 3xx is a refusal: no waterplane host sends one.
 *
 * The cap counts DECODED bytes, so a small gzip body that unpacks to gigabytes stops at it too.
 */

/** The largest JSON answer read. A report is 16 000 characters (`PEER_REPORT_MAX_CHARS`); this leaves room for a raised one. */
export const PEER_JSON_MAX_BYTES = 1 << 20;

export const isRedirect = (status: number): boolean => status >= 300 && status < 400;

/** The whole body, or null when it is larger than `max`: the rest is not read. Throws when the stream breaks. */
export async function readCapped(body: ReadableStream<Uint8Array>, max: number): Promise<Buffer | null> {
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return Buffer.concat(chunks);
    size += value.byteLength;
    if (size > max) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    chunks.push(value);
  }
}
