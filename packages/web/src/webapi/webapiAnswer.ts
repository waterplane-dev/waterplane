import { FETCH_TIMEOUT_MS } from "@waterplane/shared";
import { readJsonFused } from "./webapiBody.ts";

/**
 * A GET's answer when the host's refusal IS the answer: a 2xx body as is, or a non-2xx body that
 * carries the host's `error` words (its 400 for "close the session first"), returned so the sheet can
 * say them. A non-2xx without those words (a proxy page, an empty 502) is null: a dead host is an
 * error, never a refusal.
 */
export async function readAnswerOrRefusal<T extends { error?: string }>(r: Response, stallMs: number): Promise<T | null> {
  if (r.ok) return readJsonFused<T>(r, stallMs);
  try {
    const j = await readJsonFused<T>(r, stallMs);
    return j && typeof j.error === "string" && j.error ? j : null;
  } catch { return null; }
}

/**
 * `readAnswerOrRefusal` for a call whose ROUTE may not exist: a 404 is then `missing` (a host that
 * predates the route, said in words, never the router's "not found"), and a body-less failure throws,
 * so a dead host reads as an error. Only for routes that never answer 404 themselves.
 */
export async function answerOrMissing<T extends { error?: string }>(r: Response, url: string, missing: string): Promise<T> {
  if (r.status === 404) return { error: missing } as T;
  const j = await readAnswerOrRefusal<T>(r, FETCH_TIMEOUT_MS);
  if (!j) throw new Error(`${r.status} ${url}`);
  return j;
}
