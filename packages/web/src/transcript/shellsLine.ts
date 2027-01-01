import { shellBucket, shellsChipText, shellsSummary, type SessionShell } from "@waterplane/shared";
import { dur } from "../format";

/**
 * The background shells in the few words the strip has beside the corner buttons: "1 shell · 4m". A lone
 * shell that is simply running needs no word for it; anything a person would want to know is said (waiting in
 * a loop, quiet, one that can never end). Several say the most notable state, as everywhere (`shellsChipText`).
 * The full sentence of each is in the sheet the strip opens, and in the strip's title.
 */
export function shellsLine(list: SessionShell[], now: number): string {
  const back = list.filter((sh) => !sh.foreground);
  const one = back.length === 1 ? back[0] : undefined;
  if (!one) return shellsChipText(shellsSummary(list, now));
  const age = dur(one.startedAt);
  if (one.serverLike) return `1 shell · ${age}`;
  if (one.selfMatch) return "1 shell · never ends";
  const bucket = shellBucket(one, now);
  return bucket === "waiting" || bucket === "quiet" ? `1 shell · ${bucket} ${age}` : `1 shell · ${age}`;
}
