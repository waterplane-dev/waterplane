/**
 * The halt's words on the phone. The sentences about WHAT a halt does live in
 * `shared/halt.ts` so the host's refusal and this screen agree; this is only
 * the banner's line and the confirm's lines.
 */
import { dateText } from "../../dateFmt.ts";
import { BRAND, haltReceiptWords, type HaltPreview, type HaltPreviewSession, type HaltState } from "@waterplane/shared";

export const HALT_LATCH_LINE = "Nothing automatic starts again until you lift the halt: schedules, the backlog and limit resumes wait.";

/** The confirm's body: what stops, what waits, and what it cannot reach. */
export const HALT_CONFIRM_LINES: readonly string[] = [
  `Every agent session ${BRAND.displayName} started on this desktop ends now, with the tools it is running — open or in the background.`,
  "Background model runs (review, naming, assessments) stop too.",
  HALT_LATCH_LINE,
  `Shell sessions keep running. AI started outside ${BRAND.displayName}, and cloud sessions, are not reached.`,
];

const hhmm = (t: number): string => {
  const d = new Date(t);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

/** The banner's line: since when, and — once the kill has finished — what it did. */
export function haltBannerWords(h: HaltState, now = Date.now()): string {
  const since = h.since == null ? "" : now - h.since < 20 * 3600_000 ? ` since ${hhmm(h.since)}` : ` since ${dateText(h.since)}`;
  const head = `All AI halted${since}.`;
  const fresh = h.receipt && h.since != null && h.receipt.at >= h.since;
  return fresh ? `${head} ${haltReceiptWords(h.receipt!)}` : `${head} Stopping…`;
}

/** How long the sheet waits for the list before it says the list is missing. */
export const PREVIEW_WAIT_MS = 2000;

export const PREVIEW_MISSING_WORDS = "The list of what would stop is missing: the desktop did not send it in time, or runs an older version. Halt all AI still works.";

const many = (k: number, one: string, plural = `${one}s`): string => `${k} ${k === 1 ? one : plural}`;

const spanWords = (ms: number): string => {
  const m = Math.floor(Math.max(0, ms) / 60_000);
  if (m < 1) return "under a minute";
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  return h < 48 ? `${h} h` : `${Math.floor(h / 24)} d`;
};

/** Working or idle, and for how long — only as far as the desktop knows. */
export function stateWords(s: HaltPreviewSession, now = Date.now()): string {
  const span = s.since == null ? "" : ` for ${spanWords(now - s.since)}`;
  switch (s.state) {
    case "working": return `working${span}`;
    case "idle": return `idle${span}`;
    case "waiting": return "work still running under it";
    case "ended": return "ended, would be reopened by itself";
    case "detached": return "running in the background, state not known";
    default: return "state not known";
  }
}

/** Absent is "not known", never "none". */
export function uncommittedWords(s: HaltPreviewSession): string {
  if (s.uncommitted === undefined) return "uncommitted files: not known";
  return s.uncommitted ? many(s.uncommitted, "uncommitted file") : "nothing uncommitted";
}

/** What runs under one session, one line each. */
export function underWords(s: HaltPreviewSession): string[] {
  const out: string[] = [];
  if (s.subagents) out.push(many(s.subagents, "subagent"));
  for (const c of s.commands ?? []) out.push(`command: ${c}`);
  if (s.programs?.length) out.push(`programs: ${s.programs.join(", ")}`);
  else if (s.processes === undefined) out.push("programs: not known");
  return out;
}

/** The list's first line: what one tap ends. */
export function previewHeadWords(p: HaltPreview): string {
  const parts = [many(p.sessions.length, "agent session")];
  if (p.sidecars) parts.push(many(p.sidecars, "background model run"));
  const held = p.held ? ` ${many(p.held, "waiting item")} would be held.` : "";
  return `Would stop ${parts.join(" and ")}.${held}`;
}

/** What keeps running, said beside what stops. */
export function staysWords(p: HaltPreview): string[] {
  return [
    p.shells.length ? `${many(p.shells.length, "shell session")}: ${p.shells.join(", ")}` : "Shell sessions (none open)",
    `${BRAND.displayName} itself and tmux`,
    `Programs started outside ${BRAND.displayName}, and cloud sessions`,
  ];
}
