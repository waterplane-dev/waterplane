import { intentKind, typedName, type Intent } from "@waterplane/shared";

/** The words a person wrote, whole. Null when there never were any (a build is a command, a check a verb). */
export function intentProse(i: Intent): string | null {
  return i.payload.kind === "prompt" ? i.payload.steps.join("\n\n") || null : null;
}

/**
 * What a row of the desktop is CALLED, by its kind.
 *
 * - Work, an opening and a sweep by **what the person wrote**, with a machine's `headline` in front of it. `label`
 *   comes after the prose: on an intent it is also what the send queue mints for an upload (`file · 1000074690-….jpg`),
 *   which nobody typed. So this is deliberately not `itemHeadline`'s order.
 * - A rule by its **name**, when somebody typed one. The desktop fills `title` with the start of the prompt otherwise,
 *   and `typedName` is the one test for that.
 * - A build and a check by the name of the configured thing.
 *
 * Not clipped: the chain picker stores this as the name of what it waits for (`after.title`), and a stored ellipsis
 * can never be undone.
 */
export function intentTitle(i: Intent): string {
  const kind = intentKind(i);
  const prose = intentProse(i);
  const build = i.payload.kind === "build" ? i.payload : null;
  const named = kind === "schedule" || kind === "build" || kind === "assess";
  return (kind === "schedule"
    ? (i.label || typedName(i.title, prose ?? "") || prose || i.id)
    : named
      ? (i.label || i.title || build?.name || build?.cmd || prose || i.id)
      : (i.headline || prose || i.label || i.title || i.id)).trim();
}
