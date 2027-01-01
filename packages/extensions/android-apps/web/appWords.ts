/**
 * **Every sentence of the Android apps screens** — pure, so a list row, an app's page, the build's own line
 * and the tests read one wording. Short, in the person's words: install, update, "updates by itself".
 * A problem is worded only where something really failed (`appList.ts`), with what to do about it.
 */
import { BRAND, isSignatureConflict, whenText as when } from "@waterplane/shared";
import type { AppsDoorCut } from "@waterplane/sdk";
import { updatesByTap, type AppBuild, type AppRow, type Group, type PhoneStop, type VersionLine } from "./appList.ts";

const mb = (n: number): string => `${Math.max(1, Math.round(n / 1e6))} MB`;

/** What a build is called: its version where the file said one, else when it was made. */
export const buildName = (b: AppBuild, row?: Pick<AppRow, "version">): string =>
  b.version && b.version !== row?.version ? b.version : `the build from ${when(b.at)}`;
const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** Why an install failed: `text` for the app's page, `short` for its row in the list, and whether the same tap can work the second time. */
export function failWords(error: string | undefined): { text: string; short?: string; retry: boolean } {
  if (!error) return { text: "The phone did not say why.", retry: true };
  if (isSignatureConflict(error)) {
    return { text: "It is signed with another key than the copy you have. Uninstall that copy first: hold its icon, then Uninstall. Its data on this phone is deleted.",
      short: "Did not install: it is signed with another key. Open it to see what to do.", retry: false };
  }
  if (/VERIFICATION_FAILURE/.test(error)) return { text: "Google Play Protect stopped it. Try again, and choose to install anyway if it asks.", retry: true };
  const room = /allocate (\d+) because only (\d+) allocatable/i.exec(error);
  // Android keeps up to 500 MB back, so the figure is what Settings must show, not what is missing.
  if (room) return { text: `Not enough space. Free space until Settings shows about ${mb(Number(room[1]) + 500e6)} free, then try again.`, retry: true };
  if (/INSUFFICIENT_STORAGE|not enough (storage|space)/i.test(error)) return { text: "Not enough space on this phone. Free some, then try again.", retry: true };
  return { text: `The phone said: ${error.replace(/\s+/g, " ").trim().replace(/\.?$/, ".")}`, short: "Did not install. Open it to see what the phone said.", retry: true };
}

// ── the list ──────────────────────────────────────────────────────────

export const GROUP_WORDS: Record<Group, string> = {
  needs: "Needs you", // glossary-ignore: a group of apps in the design the owner approved, never a count of questions
  coming: "Coming by itself", ok: "Up to date", unsure: "Installed, maybe not the newest", absent: "Not on this phone",
};

/** The second line of a row that has one; null = the row is one line. */
export function rowLine(r: AppRow): string | null {
  switch (r.state) {
    case "failed": { const f = failWords(r.error); return f.short ?? f.text; }
    case "update": case "coming": {
      const have = r.version ? ` · you have ${r.version}` : "";
      if (!r.next) return null;
      return r.next.version && r.next.version !== r.version ? `${r.next.version} is ready${have}` : `New build from ${when(r.next.at)}${have}`;
    }
    case "new": return r.next ? `${r.next.version ? r.next.version : `Build from ${when(r.next.at)}`}${r.repo && r.repo !== r.label ? ` · from ${r.repo}` : ""}` : null;
    case "none": return "No build yet";
    default: return null;
  }
}

/** The right end of a one-line row. */
export function rowValue(r: AppRow): string {
  return [updatesByTap(r) ? "updates by tap" : "", r.version ?? ""].filter(Boolean).join(" · ");
}

export type Verb = "update" | "install" | "build";
export const VERB_WORDS: Record<Verb, string> = { update: "Update", install: "Install", build: "Build" };

/** What moves a stopped one on: `ask-again` = Android's own question was closed, `retry` = the download stopped. */
export const STUCK_WORDS = { "ask-again": "Ask again", retry: "Go on downloading" } as const;

/** The one button of a row: what it does and what it says. null = nothing to tap for. */
export function rowVerb(r: AppRow): { verb: Verb; label: string } | null {
  switch (r.state) {
    case "failed": return failWords(r.error).retry ? { verb: r.installed ? "update" : "install", label: "Try again" } : null;
    case "update": return { verb: "update", label: "Update" };
    case "new": return { verb: "install", label: "Install" };
    case "none": return { verb: "build", label: "Build" };
    default: return null;
  }
}

// ── the page ──────────────────────────────────────────────────────────

export interface PageHead { title: string; detail: string | null; verb: { verb: Verb; label: string } | null }

/** The top of an app's page: what is, one line about it, and the one next step. */
export function pageHead(r: AppRow): PageHead {
  const since = r.installedAt ? `, installed ${when(r.installedAt)}` : "";
  const have = r.installed ? (r.version ? `You have ${r.version}${since}.` : r.installedAt ? `You have the build installed ${when(r.installedAt)}.` : "") : "";
  const next = r.next ? cap(buildName(r.next, r)) : "";
  const same = r.next?.version && r.next.version === r.version ? " It carries the same version number." : "";
  switch (r.state) {
    case "failed": {
      const f = failWords(r.error);
      return { title: `${next} did not install`, detail: [f.text, have.replace(/^You have/, "You still have")].filter(Boolean).join(" "),
        // The page is where the person comes back to after uninstalling the old copy: the button stays here.
        verb: { verb: r.installed ? "update" : "install", label: f.retry ? "Try again" : r.installed ? "I uninstalled it, install" : "Install" } };
    }
    case "update": return { title: `${next} is ready`, detail: `${have}${same}` || null, verb: { verb: "update", label: "Update" } };
    case "coming": return { title: `${next} is coming`, detail: `It installs by itself. ${have}`.trim(), verb: null };
    case "unsure": return r.unread ? { title: r.version ? `${r.version} is installed` : "Installed",
      detail: `The desktop has a newer app file, from ${r.next ? when(r.next.at) : "an unknown time"}. Which app it is shows once it is on this phone.`,
      verb: { verb: "update", label: "Get it, and install it if it is this app" } } : { title: "Installed", detail: `This phone has no record of the version. The newest build is from ${r.next ? when(r.next.at) : "an unknown time"}.`,
      verb: { verb: "update", label: "Install the newest build" } };
    case "new": return { title: `${next} is ready`, detail: "Not on this phone yet. Android asks once.", verb: { verb: "install", label: "Install" } };
    case "none": return { title: "No build yet", detail: "The desktop builds it, then you install it here.", verb: null };
    case "ok": return { title: r.version ? `${r.version} is installed` : "Installed", detail: okDetail(r), verb: null };
  }
}

function okDetail(r: AppRow): string {
  const at = r.installedAt ? `Installed ${when(r.installedAt)}. ` : "";
  if (r.unread) return `${at}Its repo has a newer app file that was not on this phone yet, so it is not known whose it is.`;
  return r.facts?.newestApk ? `${at}This is the newest build.` : at.trim() || "The desktop has no build of it.";
}

/** The desktop did not take a switch that needs it. */
export const REFUSED = "The desktop did not answer, so nothing was changed. Try again.";

/** The switch's second line. `held`: this phone fetches nothing by itself right now, whatever the app's switch says. */
export const switchWords = (auto: boolean, held = false): string => (!auto ? "Off: a new version waits here for your tap"
  : held ? "Not now: nothing comes to this phone by itself" : "A new version installs without a tap. The switch counts for all your phones.");

/** An app whose updates always ask: why, and what ends it, where anything does. */
export function asksWords(r: AppRow): { title: string; text: string } | null {
  if (r.byPlayStore) return { title: "Updates come from the Play Store", text: "This app was installed from Google Play, which keeps it up to date." };
  switch (r.asks) {
    case "play": return { title: "Android asks on every update", text: `This ${BRAND.displayName} comes from Google Play, which does not let it install apps by itself.` };
    case "app": return { title: "Android asks on every update", text: "This app asks for that itself, to be safe." };
    case "handed": return { title: "Android asks on every update", text: "This app does not come from a build of your repos." };
    case "owner": return { title: "Android asks on every update", text: "This app was first installed from somewhere else. To end that, uninstall it once and install it from here. Its data on this phone is deleted." };
    default: return null;
  }
}

/** One line of the version list. */
export function versionWords(v: VersionLine): { name: string; how: string } {
  const how = v.ok ? (v.auto === undefined ? "installed" : v.auto ? "installed by itself" : "installed by your tap")
    : `did not install${v.times > 1 ? `, ${v.times} times` : ""}`;
  return { name: v.version ?? v.file ?? "a build", how };
}

/** Which key signs a repo's builds. */
export const KEY_WORDS: Record<string, string> = {
  desktop: "this desktop's key", debug: "this desktop's debug key", "debug-default": "the debug key of the desktop that builds it",
  other: "a key of its own", repo: "a key set in the repo", missing: "no key set up yet",
};

// ── the cards on top ──────────────────────────────────────────────────

/** The one-time question about the apps that were here before "updates by itself" came with the install. */
export const askCard = (names: readonly string[], n = names.length): { lead: string; names: string; yes: string; no: string } => ({
  names: names.join(", "),
  lead: n === 1 ? "1 of your apps waits for a tap on every update." : `${n} of your apps wait for a tap on every update.`,
  yes: n === 1 ? "Yes" : `Yes, all ${n}`, no: "No, keep asking",
});
/** What the "Yes" did. `starting`: the updates that already waited, which it starts. */
export const askedYes = (names: readonly string[], starting: number): string => [
  names.length === 1 ? `${names[0]} now updates by itself.` : `${names.length} apps now update by themselves. Each app's page can switch it off.`,
  starting ? (names.length === 1 ? "The update that waited starts now." : `${starting} update${starting === 1 ? "" : "s"} that waited start${starting === 1 ? "s" : ""} now.`) : "",
].filter(Boolean).join(" ");
export const ASK_QUESTION = (n: number): string => (n === 1 ? "Let it update by itself?" : "Let them update by themselves?");

/** What a cut list shows of the whole. */
export const cutWords = (cut: AppsDoorCut, n: number, of: number): string =>
  cut.kind === "repo" ? `${n} of ${of} apps, the ones from ${cut.repo}` : `${n} of ${of} apps need${n === 1 ? "s" : ""} you`; // glossary-ignore: the group's own name, the design the owner approved

export function stopWords(stop: PhoneStop): { text: string; button: string | null } | null {
  switch (stop) {
    case "access": return { text: `This phone does not let ${BRAND.displayName} install apps yet.`, button: "Allow it in Settings" };
    case "downloads": return { text: "New files and apps do not come to this phone by themselves. That is switched off.", button: "Switch it on" };
    case "route": return { text: "This connection to the desktop is not protected, so no app is installed over it. Connect over Tailscale.", button: null };
    default: return null;
  }
}
