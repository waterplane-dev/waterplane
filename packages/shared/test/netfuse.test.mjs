/**
 * `timedFetch`'s caller signal: a cancel the caller makes reaches the request
 * for its WHOLE life, not only until the headers land. A screen that drops a
 * read mid-body (a megabyte gif side, a scrollback document) must free the
 * socket, and the APK has six to the host.
 * Run: node --test packages/shared/test/netfuse.test.mjs (after build:shared)
 */
import test, { after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { TimeoutError, timedFetch, isOffline, FETCH_TIMEOUT_MS, TRANSCRIPT_TIMEOUT_MS, SLOW_OP_TIMEOUT_MS } from "../dist/netfuse.js";

/** A fetch whose headers arrive at once and whose body never ends; it records the signal it was handed. */
function streamingFetch() {
  const got = {};
  const doFetch = async (_url, init) => {
    got.signal = init?.signal;
    const body = new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode('{"a":')); } });
    return new Response(body, { status: 200 });
  };
  return { doFetch, got };
}

test("a caller abort AFTER the headers still aborts the request (the body is on the wire)", async () => {
  const { doFetch, got } = streamingFetch();
  const ac = new AbortController();
  const r = await timedFetch("/x", { signal: ac.signal }, 5_000, doFetch);
  assert.equal(r.status, 200);
  assert.equal(got.signal.aborted, false);
  ac.abort();
  assert.equal(got.signal.aborted, true, "the body kept its socket after the caller let go");
});

test("a caller abort before the headers is still the caller's own error, never a TimeoutError", async () => {
  const ac = new AbortController();
  const hang = (_u, init) => new Promise((_, rej) => init.signal.addEventListener("abort", () => rej(new DOMException("aborted", "AbortError")), { once: true }));
  const p = timedFetch("/x", { signal: ac.signal }, 5_000, hang);
  ac.abort();
  const err = await p.catch((e) => e);
  assert.ok(!(err instanceof TimeoutError), String(err));
  assert.equal(err.name, "AbortError");
});

test("the fuse ends at the headers: a body still arriving past `ms` is not aborted by it", async () => {
  const { doFetch, got } = streamingFetch();
  await timedFetch("/x", undefined, 20, doFetch);
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(got.signal.aborted, false);
});

// ── Real server, real sockets, real clock (moved from scripts/e2e-netfuse.mjs) ──
// The HTTP fuse: a host that never answers must not hang the client forever.
// A dead Tailscale path does not refuse a connection, it swallows it, so `fetch` waits
// indefinitely and every offline fallback (the reader's cached transcript, the slash cache,
// the gallery's stale rows) becomes unreachable, because all of them hang off the fetch REJECTING.
// What happens when bytes never come back is what a stubbed fetch cannot prove.

// A host that accepts the connection and then says nothing: the dead-tunnel shape.
// Never `res.end()` on /hang, so only the fuse can end these requests.
const hung = [];
const srv = http.createServer((req, res) => {
  if (req.url.startsWith("/hang")) { hung.push(res); return; }
  if (req.url.startsWith("/slow")) { setTimeout(() => res.end("late"), 600); return; }
  if (req.url.startsWith("/404")) { res.writeHead(404); res.end("nope"); return; }
  res.writeHead(200, { "content-type": "application/json" });
  res.end(JSON.stringify({ ok: true }));
});
await new Promise((r) => srv.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${srv.address().port}`;
// Closed on EVERY path (a leaked handle hangs the whole run).
after(() => {
  for (const res of hung) res.destroy();
  srv.closeAllConnections?.();
  srv.close();
});

test("the fuse fires, and says what happened", async () => {
  const t0 = Date.now();
  let err = null;
  try { await timedFetch(`${base}/hang`, undefined, 400); } catch (e) { err = e; }
  const ms = Date.now() - t0;
  assert.ok(err instanceof TimeoutError, "a host that never answers rejects with TimeoutError");
  assert.ok(ms >= 350 && ms < 3000, `...at roughly the budget, not the OS default (${ms}ms)`);
  assert.ok(isOffline(err), "a timeout classifies as offline (so the UI says 'can't reach the host')");
  assert.equal(err?.ms, 400, "the error carries the budget it blew");
});

test("a live host is untouched", async () => {
  const r = await timedFetch(`${base}/ok`, undefined, 5000);
  assert.equal(r.status, 200, "a normal response passes straight through");
  assert.equal((await r.json()).ok, true, "...body intact");
  const slow = await timedFetch(`${base}/slow`, undefined, 5000);
  assert.equal(await slow.text(), "late", "a slow-but-answering host is NOT cut off inside its budget");
});

// A status is an ANSWER, not an outage. The distinction decides what the user is told:
// "can't reach the host" vs the host's own no. Getting it wrong sends someone to check
// their tunnel over a 404.
test("a status is an answer, not an outage", async () => {
  const r = await timedFetch(`${base}/404`, undefined, 5000);
  assert.equal(r.status, 404, "a 404 resolves (the caller decides what a status means)");
  assert.ok(!isOffline(new Error("404 transcript")), "a status-derived error is not 'offline'");
  assert.ok(isOffline(new TypeError("Failed to fetch")), "fetch's transport failure IS offline");
  assert.ok(isOffline(new Error("fetch failed")), "node's transport failure IS offline");
});

// A caller's own abort stays the caller's. Cancel buttons and upload aborts must not be
// reported as a dead link: telling the user the tunnel died is a wrong diagnosis they
// would then go and act on.
test("a caller's own abort stays the caller's (real socket)", async () => {
  const ac = new AbortController();
  setTimeout(() => ac.abort(), 100);
  let err = null;
  try { await timedFetch(`${base}/hang`, { signal: ac.signal }, 60000); } catch (e) { err = e; }
  assert.ok(err && !(err instanceof TimeoutError), "an abort the CALLER raised is not reported as a timeout");
  assert.equal(String(err?.name), "AbortError", `...it stays an AbortError (got ${err?.name})`);
});

test("a pre-aborted signal short-circuits without a timeout", async () => {
  // Already-aborted signal: the request must not go out at all.
  const ac = new AbortController();
  ac.abort();
  let err = null;
  try { await timedFetch(`${base}/ok`, { signal: ac.signal }, 5000); } catch (e) { err = e; }
  assert.ok(err && !(err instanceof TimeoutError), "a pre-aborted signal short-circuits without a timeout");
});

// The budgets themselves. Ordering is the load-bearing part: the reader polls, so its fuse
// must be shorter than the generic one (a poll still pending when the next is due has
// failed), while a push/checkout runs a real command and must NOT be cut at the generic
// budget: reporting failure for work the host then completes is worse than the hang the
// fuse replaced.
test("the budgets are ordered", () => {
  assert.ok(TRANSCRIPT_TIMEOUT_MS < FETCH_TIMEOUT_MS, "the polling fuse is shorter than the generic one");
  assert.ok(SLOW_OP_TIMEOUT_MS > FETCH_TIMEOUT_MS * 4, "git push/checkout get a much larger budget");
});
