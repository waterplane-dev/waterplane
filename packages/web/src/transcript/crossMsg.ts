/**
 * A prompt that is (partly) a message from ANOTHER claude session.
 *
 * The CLI hands a session a peer's message as a user turn wrapped in
 * `<cross-session-message from="uds:/tmp/cc-socks/<pid>.sock" from-name="…"
 * from-mode="…">…</cross-session-message>`. Drawn as a prompt it read as if
 * the person had typed raw XML; the reader draws it as a message card naming
 * the sending session instead (`TvTurn.tsx`, `.tr-xmsg`).
 *
 * Degrades to plain text: an unclosed tag, or a tag with no sender at all, is
 * left exactly as it was written — never a card with a guessed sender.
 */

export type PromptPart =
  | { kind: "text"; text: string }
  | { kind: "msg"; fromName: string; from?: string; mode?: string; pid?: string; body: string };

const TAG = /<cross-session-message\b([^>]*)>([\s\S]*?)<\/cross-session-message>/g;
const ATTR = /\s([\w-]+)="([^"]*)"/g; // each attribute follows a space (the tag body starts with one)

function attrs(src: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of src.matchAll(ATTR)) out[m[1]!] = m[2]!;
  return out;
}

/** The prompt cut into the person's own text and peer messages, in order. Blank text between them is dropped. */
export function splitCrossMsgs(prompt: string): PromptPart[] {
  const parts: PromptPart[] = [];
  let at = 0;
  const pushText = (s: string) => { if (s.trim()) parts.push({ kind: "text", text: s.trim() }); };
  for (const m of prompt.matchAll(TAG)) {
    const a = attrs(m[1] ?? "");
    const from = a["from"];
    const fromName = (a["from-name"] ?? "").trim();
    if (!fromName && !from) continue; // no sender to name: stays inside the surrounding text
    pushText(prompt.slice(at, m.index));
    const pid = /\/(\d+)\.sock$/.exec(from ?? "")?.[1];
    parts.push({
      kind: "msg",
      fromName: fromName || (pid ? `session ${pid}` : from!),
      ...(from ? { from } : {}),
      ...(a["from-mode"] ? { mode: a["from-mode"] } : {}),
      ...(pid ? { pid } : {}),
      body: (m[2] ?? "").trim(),
    });
    at = m.index! + m[0].length;
  }
  if (at === 0) return [{ kind: "text", text: prompt }];
  pushText(prompt.slice(at));
  return parts;
}
