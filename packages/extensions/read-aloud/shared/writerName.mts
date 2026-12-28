/** Who writes a summary, named as a person knows them: the settings and the help say it the same way. Pure. */
import type { PluginModelInfo } from "@waterplane/shared";

/** "haiku" → "Claude Haiku", "claude-haiku-4-5-20251001" → "Claude Haiku 4.5"; an id of another shape stays as it is. */
function claudeName(id: string): string {
  const parts = id.replace(/\[\w*\]$/, "").replace(/^claude-/, "").split("-").filter((p) => !/^\d{8}$/.test(p));
  const name = parts.filter((p) => /^[a-z]+$/i.test(p)), version = parts.filter((p) => /^\d+$/.test(p));
  if (name.length !== 1 || name.length + version.length !== parts.length) return id;
  return ["Claude", ...name.map((w) => w.charAt(0).toUpperCase() + w.slice(1)), ...(version.length ? [version.join(".")] : [])].join(" ");
}

/** Null when nobody writes. A server's model keeps its own id: that is the name the person chose it by. */
export function modelName(info: PluginModelInfo): string | null {
  if (info.by === "none") return null;
  return info.by === "claude" ? claudeName(info.model) : info.model;
}

/** Ollama lists models that run on its own servers beside those on this desktop, under this desktop's address. The
 *  name says so ("gpt-oss:120b-cloud", "glm-4.6:cloud") until somebody makes a model of their own from one. */
const runsInCloud = (model: string): boolean => /[:-]cloud$/i.test(model);

/** `runsAt`: the address a server on this desktop hands this model's questions on to, as that server says itself
 *  (`host/whereabouts.mts`). Absent: it runs there, or the server does not say.
 *  `unasked`: that server has not answered yet, so nobody knows; only a status carries it. */
export interface Placed { readonly runsAt?: string; readonly unasked?: true }
/** Who writes, with that added by the desktop's half. */
export type WriterInfo = PluginModelInfo & Placed;
/** Somebody who can write. */
export type Writer = Exclude<PluginModelInfo, { by: "none" }> & Placed;

export const OLLAMA_CLOUD = "Ollama's own servers";
/** Where a model listed on this desktop really runs, in words; null when it runs here. */
export function awayAt(m: Placed & { readonly model: string }): string | null {
  if (m.runsAt && !/^https?:\/\/([\w-]+\.)*ollama\.com$/i.test(m.runsAt)) return m.runsAt;
  return m.runsAt || runsInCloud(m.model) ? OLLAMA_CLOUD : null;
}

/** Does the text stay on this desktop? */
export function staysHere(w: Writer): boolean {
  return atHome(w) && !(w.by === "server" && w.passesOn) && passedTo(w) === null;
}

/** Where a server on this desktop hands the text on to, when it is known to and where. Another company's gateway may
 *  call a model "-cloud" too: only of a server that is here does the name say anything. */
export const passedTo = (w: Writer): string | null => (w.by === "server" && atHome(w) && !w.passesOn ? awayAt(w) : null);

/** Is the server it is asked at on this desktop? It may still pass the text on. */
export function atHome(w: Writer): boolean {
  if (w.by === "claude") return false;
  try { return /^(localhost|127\.0\.0\.1|\[::1\])$/.test(new URL(w.origin).hostname); } catch { return false; }
}

/** What a person agreed to when they were told: the place their words go and, at Claude, the model that is paid for.
 *  Another model at the same place needs no second telling. */
export function toldKey(w: Writer): string {
  if (w.by === "claude") return `claude ${w.model}${w.goes ? ` ${w.goes}` : ""}`;
  const away = passedTo(w);
  // A server elsewhere may pass things on as well, and the person is told so.
  return `${w.origin}${w.passesOn || !atHome(w) ? " passes on" : away === OLLAMA_CLOUD ? " cloud" : away ? ` at ${away}` : ""}`;
}
