import { parseWaitingSummary, timedFetch, type DictateAnswer, type DictateModels, type DictateSetupState, type DictateStatus, type HostStat, type ReachOutageReport, type WaitingSummary } from "@waterplane/shared";
import { nfetch, jget, jpost } from "./webapiFetch";
import { rootApi } from "./webapiRoot";
import type { FileEntry, UploadError } from "./webapiTypes";

/** Desktop host: load, screen capture, dictation, clipboard. One slice of `api` (see api.ts). */
export const hostApi = {
  ...rootApi,
  // Desktop host: resource load + screen capture.
  hostStat: () => jget<HostStat>("/api/host/stat"),
  /** The reach guard's outage log (macOS; `supported: false` elsewhere). */
  hostOutages: (signal?: AbortSignal) => jget<ReachOutageReport>("/api/host/outages", undefined, signal),
  screenshot: async (repoId: string) => {
    // Tolerate the 500-on-failure path so the error message reaches the user.
    // POST because it has a side effect — see the note on the host handler.
    const r = await nfetch(`/api/host/screenshot?repo=${encodeURIComponent(repoId)}`, { method: "POST" });
    return r.json() as Promise<{ file?: FileEntry; error?: string }>;
  },
  /** The same capture, left in the DESKTOP's clipboard; nothing comes back but the verdict. */
  screenshotToClipboard: async (): Promise<{ ok: boolean; error?: string }> => {
    const r = await nfetch("/api/host/screenshot/clipboard", { method: "POST" });
    if (r.status === 404) return { ok: false, error: "this desktop is running an older host — update it to copy a screenshot there" };
    return r.json();
  },
  /** Whether the desktop can read a whole picture ON-DEVICE (`ocrlocal.ts`). A
   *  reason, never a bare false — the annotator says it in place of the text. */
  ocrStatus: async (): Promise<{ available: true; engine: string } | { available: false; reason: string }> => {
    try {
      const r = await nfetch("/api/host/ocr");
      if (!r.ok) return { available: false, reason: "this desktop is running an older host" };
      return await r.json();
    } catch {
      return { available: false, reason: "the host could not be reached" };
    }
  },
  /**
   * Every word in one picture, read on the desktop and nowhere else — the
   * annotator's "text only". The bytes are the body because the picture may
   * never be uploaded (nothing is written, no repo), and the fuse is long: a phone photo is a
   * megabyte or two up a tunnel, and the desktop's first read may build its
   * reader. A reason is a 200, shown in place of the text.
   */
  ocrImage: async (img: Blob): Promise<{ text: string; engine: string; ms: number } | { error: string }> => {
    try {
      const r = await nfetch("/api/host/ocr", { method: "POST", headers: { "content-type": img.type || "image/jpeg" }, body: img }, 120_000);
      if (r.status === 404) return { error: "this desktop is running an older host — update it to read pictures on-device" };
      return await r.json();
    } catch {
      return { error: "the host could not be reached" };
    }
  },
  /**
   * Whether the desktop can turn speech into words, asked BEFORE the mic opens.
   *
   * A microphone button offered for a transcriber that is not installed is a
   * dead control, and on a phone a dead control explains nothing — so the
   * answer carries the REASON and the caller either draws no button (falling
   * back to the browser's own recogniser) or says why.
   */
  dictateStatus: async (): Promise<DictateStatus> => {
    try {
      const r = await nfetch("/api/host/dictate");
      if (!r.ok) return { available: false, reason: "this desktop is running an older host" };
      return (await r.json()) as DictateStatus;
    } catch {
      return { available: false, reason: "the host could not be reached" };
    }
  },
  /** Where the desktop's one-tap dictation setup stands (`GET /api/host/dictate/setup`). An older host or an
   *  unreachable one reads as `null`: the caller says nothing rather than guess a state. */
  dictateSetupState: async (): Promise<DictateSetupState | null> => {
    try {
      const r = await nfetch("/api/host/dictate/setup");
      return r.ok ? ((await r.json()) as DictateSetupState) : null;
    } catch { return null; }
  },
  /** Start the setup of ONE model on the desktop. 202 starts it; a 409 carries the reason it will not (already running…). */
  dictateSetupStart: async (model: string): Promise<{ ok: true } | { ok: false; error: string }> => {
    try {
      const r = await nfetch("/api/host/dictate/setup", {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ model }),
      });
      if (r.ok) return { ok: true };
      let error = "the desktop refused to start the setup";
      try { const j = (await r.json()) as { error?: unknown }; if (typeof j.error === "string") error = j.error; } catch { /* no body */ }
      return { ok: false, error };
    } catch { return { ok: false, error: "the desktop could not be reached" }; }
  },
  /** The dictation model in use on the desktop and what else it can use. `null` for a desktop that cannot
   *  dictate (409), an older host (404) and one out of reach: the caller then offers no choice. */
  dictateModels: async (): Promise<DictateModels | null> => {
    try {
      const r = await nfetch("/api/host/dictate/models");
      return r.ok ? ((await r.json()) as DictateModels) : null;
    } catch { return null; }
  },
  /** Choose the dictation model, or `null` for the desktop's own pick. The new list, or the sentence why not. */
  dictateModelChoose: async (model: string | null): Promise<{ ok: true; models: DictateModels } | { ok: false; error: string }> => {
    try {
      const r = await nfetch("/api/host/dictate/models", {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ model }),
      });
      if (r.ok) return { ok: true, models: (await r.json()) as DictateModels };
      let error = "The desktop refused the choice.";
      try { const j = (await r.json()) as { error?: unknown }; if (typeof j.error === "string") error = j.error; } catch { /* no body */ }
      return { ok: false, error };
    } catch { return { ok: false, error: "The desktop did not answer, so the choice may not be saved." }; }
  },
  /**
   * One recording, transcribed on the desktop.
   *
   * The bytes go up as the BODY, as `ocrImage`'s do: the audio exists
   * nowhere but the phone, nothing is written anywhere, and there is no repo in
   * the route. A reason comes back as a 200 — "nothing was said" and "no model
   * on that desktop" are answers to show, not failures to retry.
   *
   * **On XHR, and deliberately not on `nfetch`.** A minute of speech is 1.9 MB
   * and five minutes is 9.6 MB; `fetch` resolves on the RESPONSE HEADERS, which
   * on this route do not exist until every byte has been uploaded AND whisper
   * has run. So the whole transfer sat under `FETCH_TIMEOUT_MS` — the 20-second
   * fuse meant for small JSON — and a slow-but-alive tunnel had a minute of
   * somebody's speech aborted and thrown away. XHR is what the inbox upload
   * already uses for the same reason, and it brings the two things that make
   * the transfer survivable: byte PROGRESS (so the caller can bound SILENCE
   * rather than the transfer, `UPLOAD_STALL_MS`) and an abort that is the
   * caller's own.
   *
   * It REJECTS rather than answering `{error}` for anything that is not the
   * host's verdict, and marks whether the host `responded` — `dictateQueue.ts`
   * needs that difference: a verdict is final and a dead link is a wait.
   */
  dictate: (wav: Blob, opts: { lang?: string; langs?: string[]; terms?: string; signal?: AbortSignal; onProgress?: (sent: number, total: number) => void } = {}) =>
    new Promise<DictateAnswer>((resolve, reject) => {
      const { lang, langs, terms, signal, onProgress } = opts;
      const xhr = new XMLHttpRequest();
      // The vocabulary rides in the query string beside the language: the body
      // is the WAV and nothing else, and the list is capped small by
      // `shared/dictateterms.ts` (60 terms) so the URL stays well under limits.
      const q = new URLSearchParams();
      if (lang) q.set("lang", lang); if (langs?.length) q.set("langs", langs.join(",")); // langs: auto's re-read list
      if (terms) q.set("terms", terms);
      const qs = q.toString();
      xhr.open("POST", `/api/host/dictate${qs ? `?${qs}` : ""}`);
      xhr.setRequestHeader("content-type", "audio/wav");
      xhr.withCredentials = true; // the LAN gate's token cookie
      if (onProgress) xhr.upload.onprogress = (e) => onProgress(e.loaded, e.lengthComputable ? e.total : wav.size);
      const onAbort = () => xhr.abort();
      signal?.addEventListener("abort", onAbort, { once: true });
      const done = () => signal?.removeEventListener("abort", onAbort);
      xhr.onload = () => {
        done();
        // A 200 carrying `{error}` IS the desktop's verdict on this audio (no
        // model installed, nothing said, not a WAV it can read) and will not
        // change on a retry. Every other status decided nothing about the
        // recording: 401/403 is the LAN gate, 5xx is a host mid-restart.
        if (xhr.status < 200 || xhr.status > 299) {
          const err = new Error(`the desktop could not read it (${xhr.status})`) as UploadError;
          err.permanent = xhr.status === 413 || xhr.status === 415;
          err.responded = true;
          reject(err);
          return;
        }
        try { resolve(JSON.parse(xhr.responseText) as DictateAnswer); }
        catch {
          const err = new Error("the desktop answered something this app could not read") as UploadError;
          err.responded = true;
          reject(err);
        }
      };
      xhr.onerror = () => { done(); reject(new Error("the desktop could not be reached")); };
      xhr.onabort = () => { done(); reject(new DOMException("aborted", "AbortError")); };
      xhr.send(wav);
    }),
  /**
   * What ANOTHER saved desktop waits on the person for (`GET /api/attention`, `shared/waiting.ts`)
   * — a cross-origin call (with `handleAt` below), so it is spelled with that desktop's own
   * `base` (the patched fetch sends this page's token only to the host in force, and keeps the
   * explicit `authorization` given here: `bearerForSaved`'s, that desktop's parked token). Raw
   * `timedFetch`, not `nfetch`: a background poll must not blink the activity bar.
   * `summary` null on a non-2xx or an answer that is not a summary — never a 0.
   */
  waitingAt: async (base: string, auth: string | null): Promise<{ status: number; summary: WaitingSummary | null }> => {
    const headers: Record<string, string> = auth ? { authorization: auth } : {};
    const r = await timedFetch(`${base}/api/attention`, { headers, cache: "no-store", credentials: "omit" }, 8000);
    if (!r.ok) return { status: r.status, summary: null };
    let body: unknown = null;
    try { body = await r.json(); } catch { /* not JSON: absent */ }
    return { status: r.status, summary: parseWaitingSummary(body) };
  },
  /** Mark another desktop's alerts done (`POST /api/attention/handle`): its own `base` and token, as `waitingAt`; its summary after, or the refusal in words (404 = a release before the route). */
  handleAt: async (base: string, auth: string | null, ids: string[]): Promise<{ summary: WaitingSummary | null; error?: string }> => {
    const r = await timedFetch(`${base}/api/attention/handle`, { method: "POST", headers: { "content-type": "application/json", ...(auth ? { authorization: auth } : {}) }, body: JSON.stringify({ ids }), cache: "no-store", credentials: "omit" }, 8000);
    const body = await r.json().catch(() => ({})) as { summary?: unknown; error?: unknown };
    if (r.ok) return { summary: parseWaitingSummary(body.summary) };
    return { summary: null, error: r.status === 404 ? "that desktop runs an older version — update it, or switch to it and mark them done in the bell" : typeof body.error === "string" ? body.error : `the desktop refused (${r.status})` };
  },
  /** Push text onto the desktop host's system clipboard (phone→desktop). */
  setClipboard: (text: string) =>
    jpost<{ ok: boolean; chars?: number; error?: string }>("/api/host/clipboard", { text }),
};
