// The gallery's client half with no host, pinned against the source (moved from scripts/e2e-gallery.mjs).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";

// Static source checks: each is a rule that is silent on the desk when it regresses.
const check = (cond, label) => test(label, () => assert.ok(cond, label));
const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

// ── The client half ─────────────────────────────────────────────────
// Static, because the interesting states (link down, cache warm) are a browser
// away from a node script — and every one of these is silent when it regresses:
// the gallery keeps working perfectly on the desk.
// Gallery.tsx is a thin composer over gallery/ (docs/notes/webclient-architecture.md): read them all.
const gallery = ["Gallery.tsx", ...readdirSync(new URL("./", import.meta.url)).filter((f) => /\.tsx?$/.test(f)).map((f) => `gallery/${f}`)]
  .map((f) => src(f)).join("\n");
check(/void showCached\(false\)/.test(gallery),
  "the grid is SEEDED from the cache before the live listing lands — offline, that seed is the whole answer");
check(/if \(cancelled \|\| live\) return false;/.test(gallery),
  "a cache read that resolves after the live listing must not paint over it");
check(/if \(!query\.trim\(\)\) \{/.test(gallery),
  "only an UNFILTERED listing is cached — cached search hits would answer the next question by luck");
check(/cachedAt != null/.test(gallery) && /last saw/.test(gallery),
  "rows from the cache are LABELLED with their age — a stale list presented as live is the only real failure mode here");
check(/localUrl \?\? viewFor/.test(gallery) && /state === "done"/.test(gallery),
  "a finished auto-download is rendered from the bytes on the phone, not re-fetched (and only when it is complete)");
check(/putArtifactText/.test(gallery) && /getArtifactText/.test(gallery),
  "an opened document is kept, so the outbox report you read on wifi is still readable on the train");
check(/isOffline\(e\)/.test(gallery),
  "a failed WRITE (delete) says the host didn't answer instead of leaving a dead-looking button");

const cache = src("offlineCache.ts");
check(/pickCoveringListing/.test(cache),
  "the web cache picks a listing through the shared coverage rule, not a hand-rolled match");

const idb = src("idb.ts");
check(/createObjectStore\("gallery"\)/.test(idb) && /createObjectStore\("artifacttext"\)/.test(idb),
  "listings and opened documents survive a reload — a cold start with the tunnel down is exactly when they are wanted");

const sw = readFileSync(new URL("../../public/sw.js", import.meta.url), "utf8");
check(/const THUMBS = /.test(sw) && /n !== THUMBS/.test(sw),
  "the thumbnail cache is exempt from the per-build purge — an offline grid with no pictures is half a gallery");

// ── Thumbnails the PAGE keeps ───────────────────────────────────────
// The worker cache above does not exist in the Android shell (main.tsx
// registers no service worker there), which is the build where an offline
// gallery is the point. These are the rules that make the page's own copy
// sound, and each is silent when it breaks: the grid still works on the desk.
const thumbs = src("thumbCache.ts");
const main = src("main.tsx");
check(/serviceWorker" in navigator && !isNativeShell\(\)/.test(main),
  "the APK registers no service worker — so its thumbnails can only come from the page's own cache");
check(/createObjectStore\("thumbs"\)/.test(idb) && /createObjectStore\("thumbmeta"\)/.test(idb),
  "thumbnail bytes and the record eviction ranks them by are separate stores — ranking 400 entries must not read 400 blobs");
check(/blob\.size > MAX_ENTRY_BYTES/.test(thumbs),
  "a 'thumb' over the cap is the host serving the ORIGINAL (thumbs.ts returns null) — storing it is the very cost this cache avoids");
check(/blob\.size/.test(thumbs) && !/headers\.get\("content-length"\)/.test(thumbs),
  "the size is measured on the BLOB, never on a content-length header: a compressed or chunked reply arrives without one, and 'no header' must not mean 'store whatever came back'");
check(/MAX_THUMBS/.test(thumbs) && /MAX_TOTAL_BYTES/.test(thumbs),
  "both ceilings — an entry count says nothing about bytes");
const thumbSrc = src("thumbSrc.ts");
check(/getThumbBlob\(url\)/.test(thumbSrc) && !/getThumbBlob/.test(gallery),
  "cache-first resolution has ONE implementation — two would drift into two answers to 'may this picture come from the phone'");
check(/useThumbSrc\(/.test(gallery) && /loading="lazy"/.test(gallery),
  "the grid resolves the stored copy BEFORE pointing an <img> anywhere (offline paints with no doomed request), and still loads lazily");
check(/if \(live\) cacheThumb\(url\)/.test(gallery),
  "only a picture that came from the host is worth remembering — re-storing the cached one is a write per painted tile");

// ── The same picture, named by PATH ─────────────────────────────────
// A file mentioned in a transcript, or referenced by a backlog item, is a path
// and nothing more — and a thumb URL without `&v=<mtime>` is cacheable by
// nobody, which made exactly those pictures broken images offline while the
// gallery painted them fine. fileMtime.ts is the missing half.
const md = src("Markdown.tsx");
const mtimes = src("fileMtime.ts");
check(/useThumbSrc\(/.test(md) && /useFileMtime\(/.test(md),
  "the reader's inline thumbnails go through the same cache-first path as the grid, at a VERSIONED url");
check(/if \(live && mtime(?: && [^)]*)?\) cacheThumb\(url\)/.test(md),
  "an un-versioned thumbnail is never stored by the page — the key would not change when the file does");
check(/localStorage/.test(mtimes) && !/idbGet|idbSet/.test(mtimes),
  "mtimes are readable SYNCHRONOUSLY: an async lookup means loading the un-versioned url first and swapping it (two decodes and a flash)");
check(/asked\.has\(key\)/.test(mtimes),
  "a path is stat-ed at most once per page — a transcript mentioning one screenshot forty times must ask once");
check(/learnMtimes\(rows, repoId\)/.test(gallery),
  "every listing that lands teaches the map — the gallery is the cheapest source of an mtime there is");
check(/searchParams\.has\("v"\) \? thumbFirst\(event\.request\) : thumbNetworkFirst\(event\.request\)/.test(sw),
  "in the worker `v` decides HOW, not WHETHER: un-versioned thumbnails are network-first, so they are cached at all");
check(/return \(await cache\.match\(request\)\) \|\| Response\.error\(\)/.test(sw),
  "…and the stored copy answers only when the network could not answer at all — never over a live host");
check(/prefetchThumbs\(/.test(gallery) && /cachedAt != null \|\| loadErr/.test(gallery),
  "a LIVE listing warms a screenful, so a gallery you glanced at and closed still has pictures offline — and a failed one warms nothing");
check(/revokeObjectURL/.test(gallery),
  "object URLs are released on unmount — a long scroll must not leak every blob it painted");
