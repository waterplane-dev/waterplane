// Where "the host" is when the app is NOT served by it — the Android shell
// (`shared/src/hosturl.ts`). The scheme allowlist here is security-relevant:
// this string becomes the base of every request the app makes.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DEFAULT_HOST_PORT, PLAIN_ROUTE_NO_APK, PLAIN_ROUTE_NO_FINGERPRINT, PLAIN_ROUTE_NO_UPDATE, PLAIN_ROUTE_TOAST, PLAIN_ROUTE_WARNING, isHostPath, isPlainRoute, isProxyBase, needsTunnel, normalizeHostBase, resolveHostUrl, tlsBaseOf, wsUrlFor } from "../dist/index.js";

test("a bare address gets the daemon's own scheme and port", () => {
  assert.equal(normalizeHostBase("100.64.0.1"), `http://100.64.0.1:${DEFAULT_HOST_PORT}`);
  assert.equal(normalizeHostBase("  desk.tail1234.ts.net  "), `http://desk.tail1234.ts.net:${DEFAULT_HOST_PORT}`);
  assert.equal(normalizeHostBase("//100.64.0.1"), `http://100.64.0.1:${DEFAULT_HOST_PORT}`);
});

test("an explicit port is kept, and https implies 443 implicitly", () => {
  assert.equal(normalizeHostBase("http://100.64.0.1:9000"), "http://100.64.0.1:9000");
  assert.equal(normalizeHostBase("https://desk.tail1234.ts.net"), "https://desk.tail1234.ts.net");
  assert.equal(normalizeHostBase("https://desk.tail1234.ts.net:8443"), "https://desk.tail1234.ts.net:8443");
});

test("an IPv6 literal keeps its brackets, or the port re-parses as garbage", () => {
  assert.equal(normalizeHostBase("http://[fd7a::1]:8770"), "http://[fd7a::1]:8770");
  assert.equal(normalizeHostBase("[fd7a::1]"), `http://[fd7a::1]:${DEFAULT_HOST_PORT}`);
});

test("only http and https survive — this string is fed to fetch", () => {
  assert.equal(normalizeHostBase("javascript:alert(1)"), null);
  assert.equal(normalizeHostBase("data:text/html,x"), null);
  assert.equal(normalizeHostBase("file:///etc/passwd"), null);
  assert.equal(normalizeHostBase("ws://100.64.0.1:8770"), null);
  assert.equal(normalizeHostBase(""), null);
  assert.equal(normalizeHostBase("   "), null);
  assert.equal(normalizeHostBase("http://"), null);
});

test("a base is an origin — a path would silently prefix every API call", () => {
  assert.equal(normalizeHostBase("http://100.64.0.1:8770/some/path?x=1#f"), "http://100.64.0.1:8770");
  assert.equal(normalizeHostBase("HTTP://DESK.TAIL1234.TS.NET:8770"), "http://desk.tail1234.ts.net:8770");
});

test("isHostPath is path-absolute only — a protocol-relative URL is not a path", () => {
  assert.equal(isHostPath("/api/repos"), true);
  assert.equal(isHostPath("/api"), true);
  assert.equal(isHostPath("/api?x=1"), true);
  assert.equal(isHostPath("/ws"), true);
  assert.equal(isHostPath("//evil.example/api/repos"), false); // would splice in their authority
  assert.equal(isHostPath("/apixyz"), false);
  assert.equal(isHostPath("/index.html"), false);
  assert.equal(isHostPath("https://desk/api/repos"), false);
});

test("resolveHostUrl rewrites only host paths, and only with a base", () => {
  const base = "http://100.64.0.1:8770";
  assert.equal(resolveHostUrl(base, "/api/repos"), "http://100.64.0.1:8770/api/repos");
  assert.equal(resolveHostUrl(base + "/", "/api/repos"), "http://100.64.0.1:8770/api/repos");
  assert.equal(resolveHostUrl(base, "/index.html"), "/index.html");   // shell paths stay local
  assert.equal(resolveHostUrl(null, "/api/repos"), "/api/repos");     // the browser case
  assert.equal(resolveHostUrl("", "/api/repos"), "/api/repos");
});

test("wsUrlFor upgrades the scheme, and refuses a base it cannot", () => {
  assert.equal(wsUrlFor("http://100.64.0.1:8770"), "ws://100.64.0.1:8770/ws");
  assert.equal(wsUrlFor("https://desk.tail1234.ts.net"), "wss://desk.tail1234.ts.net/ws");
  assert.equal(wsUrlFor("https://desk.tail1234.ts.net/", "/ws2"), "wss://desk.tail1234.ts.net/ws2");
  assert.equal(wsUrlFor(null), null);
  assert.equal(wsUrlFor("ftp://x"), null);
});

test("a route is plain unless this device or the tailnet carries it: https alone proves nothing (R-security-021)", () => {
  for (const b of ["http://192.168.1.20:8770", "http://10.0.0.2:8770", "http://desktop.local:8770", "http://100.63.0.1:8770",
    "http://100.128.0.1:8770", "http://example.com", "http://[fe80::1]:8770", "not a url",
    "https://192.168.1.20", "https://203.0.113.5", "https://r.example", "https://100.64.0.1", "http://127.evil.example", "http://127.0.0.1.evil.example",
    "file:///etc/hosts", "ftp://100.64.0.1"]) assert.equal(isPlainRoute(b), true, b);
  for (const b of ["https://desk.tail1.ts.net", "http://100.64.0.1:8770", "http://100.127.255.1:8770",
    "http://desk.tail1.ts.net:8770", "http://[fd7a:115c:a1e0::1]:8770", "http://127.0.0.1:8770", "http://localhost:8770", "http://[::1]:8770",
    null, undefined, ""]) assert.equal(isPlainRoute(b), false, String(b));
});

// `ShellRouteTest.java`'s TABLE, read off the file so the page and the shell cannot drift: each row
// is {url, protected with no pin, protected with a pin}, and a pin is what `trusted` says here.
test("the route rule agrees with ShellRoute.java, row by row (R-security-021)", () => {
  const java = readFileSync(new URL("../../app/android/app/src/test/java/dev/waterplane/app/ShellRouteTest.java", import.meta.url), "utf8");
  const rows = [...java.matchAll(/\{"([^"]*)", (true|false), (true|false)\}/g)];
  assert.ok(rows.length > 30, "the table was found");
  for (const [, url, bare, pinned] of rows) {
    if (url === "") continue; // Java's "not protected" for no address; here `plain` is false for no route at all
    assert.equal(isPlainRoute(url), bare !== "true", `no pin: ${url}`);
    assert.equal(isPlainRoute(url, { trusted: true }), pinned !== "true", `pinned: ${url}`);
  }
});

test("trusted speaks only for https: nothing makes plain HTTP protected", () => {
  for (const b of ["https://192.168.1.5:8771", "https://r.example", "https://203.0.113.5"]) {
    assert.equal(isPlainRoute(b, { trusted: true }), false, b);
    assert.equal(isPlainRoute(b, { trusted: false }), true, b);
  }
  for (const b of ["http://192.168.1.5:8770", "http://r.example", "not a url"]) assert.equal(isPlainRoute(b, { trusted: true }), true, b);
});

test("tailnet: false takes the name's word away, and nothing else", () => {
  const off = { tailnet: false };
  for (const b of ["http://100.64.0.1:8770", "http://x.tail1.ts.net:8770", "https://x.tail1.ts.net", "http://[fd7a:115c:a1e0::1]:8770"]) {
    assert.equal(isPlainRoute(b), false, b);
    assert.equal(isPlainRoute(b, { tailnet: true }), false, b);
    assert.equal(isPlainRoute(b, off), true, b);
  }
  for (const b of ["http://127.0.0.1:8770", "http://localhost:8770", "http://[::1]:8770"]) assert.equal(isPlainRoute(b, off), false, b);
  assert.equal(isPlainRoute("https://192.168.1.5:8771", { ...off, trusted: true }), false, "a pin holds with Tailscale off");
  assert.equal(isPlainRoute("https://x.tail1.ts.net", { ...off, trusted: true }), false, "so does an address the person typed");
  assert.equal(isPlainRoute(null, off), false, "no route is still no route");
});

test("tlsBaseOf rewrites only a plain http address: a tailnet one has no listener", () => {
  const tls = { port: 8771, spki: "a".repeat(64) };
  assert.equal(tlsBaseOf("http://192.168.1.5:8770", tls), "https://192.168.1.5:8771");
  assert.equal(tlsBaseOf("http://studio.local:8770", tls), "https://studio.local:8771");
  assert.equal(tlsBaseOf("http://[fe80::1]:8770", tls), "https://[fe80::1]:8771");
  assert.equal(tlsBaseOf("http://192.168.1.5:8770", { port: 443 }), "https://192.168.1.5", "the form normalizeHostBase gives");
  for (const b of ["http://100.64.0.1:8770", "http://x.tail1.ts.net:8770", "https://x.tail1.ts.net", "http://127.0.0.1:8770", "http://localhost:8770",
    "https://r.example", "https://192.168.1.5:8771"]) assert.equal(tlsBaseOf(b, tls), b, b);
  for (const none of [null, undefined, { port: 0 }, { port: 70000 }, { port: 1.5 }]) assert.equal(tlsBaseOf("http://192.168.1.5:8770", none), "http://192.168.1.5:8770");
  assert.equal(tlsBaseOf("not a url", tls), "not a url");
});

test("the plain-route sentences are true of an https address too, and say what to do", () => {
  for (const s of [PLAIN_ROUTE_WARNING, PLAIN_ROUTE_TOAST, PLAIN_ROUTE_NO_FINGERPRINT, PLAIN_ROUTE_NO_UPDATE, PLAIN_ROUTE_NO_APK]) {
    assert.doesNotMatch(s, /plain HTTP|HTTPS|encrypted/, s);
    assert.match(s, /tailnet/, s);
  }
});

test("a proxy is https to a name of its own; a tailnet name or plain http is not one", () => {
  assert.equal(isProxyBase("https://desk.example.com"), true);
  assert.equal(isProxyBase("https://mac.tail1.ts.net"), false);
  assert.equal(isProxyBase("http://192.168.1.20:8770"), false);
  assert.equal(isProxyBase("http://100.64.0.5:8770"), false);
});

test("only what the tailnet alone protects needs the tunnel", () => {
  assert.equal(needsTunnel("http://100.64.0.5:8770"), true);
  assert.equal(needsTunnel("https://mac.tail1.ts.net"), true);
  assert.equal(needsTunnel("http://192.168.1.20:8770"), false);
  assert.equal(needsTunnel("https://desk.example.com"), false);
  assert.equal(needsTunnel("http://127.0.0.1:8770"), false);
});

// ── Moved from scripts/e2e-hosturl.mjs (no network, pure functions) ──────────
// These rules are the difference between an APK that works offline and one that does not: the
// shell (index.html, /assets/*, /sw.js) MUST stay local, because serving it from the host is
// exactly the failure the APK exists to remove, and only `/api` + `/ws` may be re-pointed. The
// address is typed on a phone keyboard and becomes the target of every request the app makes.

test("normalizeHostBase: what someone actually types, beyond the cases above", () => {
  assert.equal(DEFAULT_HOST_PORT, 8770, "default port matches the daemon's PORT default");
  assert.equal(normalizeHostBase("100.64.0.5:9000"), "http://100.64.0.5:9000", "explicit port kept");
  // https means the `tailscale serve` front door, on 443: appending the daemon's own port would aim at nothing.
  assert.equal(normalizeHostBase("http://mac.local"), "http://mac.local:8770", "explicit http with no port still means the daemon");
  // A base is an ORIGIN. A surviving path would silently prefix every API call.
  assert.equal(normalizeHostBase("http://100.64.0.5:8770/"), "http://100.64.0.5:8770", "trailing slash dropped");
  // IPv6 has to come back out bracketed: `http://fd7a::1:8770` is a parse error waiting to happen.
  assert.equal(normalizeHostBase("http://[fd7a:1::2]:9000"), "http://[fd7a:1::2]:9000", "IPv6 with a port");
  assert.equal(normalizeHostBase("[fd7a:1::2]"), "http://[fd7a:1::2]:8770", "bare bracketed IPv6");
});

test("normalizeHostBase: scheme allowlist and empties (this string is fed to fetch)", () => {
  for (const bad of ["javascript:alert(1)", "data:text/html,<b>x", "file:///etc/passwd", "ftp://h/x", "ws://h:8770"]) {
    assert.equal(normalizeHostBase(bad), null, `refuses ${bad.split(":")[0]}: scheme`);
  }
  for (const empty of ["", "   ", "http://", "///"]) assert.equal(normalizeHostBase(empty), null, `refuses ${JSON.stringify(empty)}`);
});

test("isHostPath: only the daemon's two roots; the shell keeps coming out of the APK", () => {
  for (const p of ["/api", "/api/health", "/api/repos/x/artifact?path=y", "/api?x=1", "/ws", "/ws?x=1"]) {
    assert.ok(isHostPath(p), `host path: ${p}`);
  }
  // The shell. Every one of these must stay local.
  for (const p of ["/", "/index.html", "/assets/index-abc.js", "/sw.js", "/manifest.webmanifest", "/assets/icon-512.png"]) {
    assert.ok(!isHostPath(p), `stays local: ${p}`);
  }
  // Prefix must end on a segment/query boundary, or `/apidocs` would be proxied.
  for (const p of ["/apix/y", "/apidocs", "/wsx", "/websocket"]) assert.ok(!isHostPath(p), `not a host path: ${p}`);
  // Absolute URLs are not paths.
  for (const p of ["//evil.example/api/x", "https://evil.example/api/x", "http://evil.example/ws", "api/x", ""]) {
    assert.ok(!isHostPath(p), `not path-absolute: ${JSON.stringify(p)}`);
  }
});

test("resolveHostUrl: re-aims api/ws, leaves the shell and every absolute URL alone", () => {
  const B = "http://100.64.0.5:8770";
  assert.equal(resolveHostUrl(B, "/api/health"), `${B}/api/health`, "api path re-aimed at the host");
  assert.equal(resolveHostUrl(B, "/ws"), `${B}/ws`, "ws path re-aimed at the host");
  assert.equal(resolveHostUrl(B, "/assets/index-abc.js"), "/assets/index-abc.js", "shell asset untouched");
  assert.equal(resolveHostUrl(B, "/sw.js"), "/sw.js", "service worker untouched");
  // The one that matters: a protocol-relative URL is ABSOLUTE. Splicing it behind our base
  // would send the request to whoever owns that authority.
  assert.equal(resolveHostUrl(B, "//evil.example/api/x"), "//evil.example/api/x", "protocol-relative URL left alone");
  assert.equal(resolveHostUrl(B, "https://evil.example/api/x"), "https://evil.example/api/x", "absolute URL left alone");
  assert.equal(resolveHostUrl(B, "api/x"), "api/x", "relative URL left alone");
  // Browser: no base, so the client behaves exactly as before.
  assert.equal(resolveHostUrl(undefined, "/api/health"), "/api/health", "undefined base = same-origin (browser)");
});

test("wsUrlFor: trailing slash, empty base, and a typed address always round-trips to a socket URL", () => {
  const B = "http://100.64.0.5:8770";
  assert.equal(wsUrlFor(`${B}/`), "ws://100.64.0.5:8770/ws", "trailing slash on the base does not double up");
  assert.equal(wsUrlFor(""), null, "empty base => no socket URL (the shell shows the pairing screen instead)");
  for (const typed of ["100.64.0.5", "mac.tailnet.ts.net:8770", "https://mac.tailnet.ts.net", "[fd7a:1::2]"]) {
    const url = wsUrlFor(normalizeHostBase(typed));
    assert.ok(!!url && /^wss?:\/\/.+\/ws$/.test(url), `"${typed}" => socket URL ${url}`);
  }
});
