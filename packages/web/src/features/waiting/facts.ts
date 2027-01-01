/**
 * What an item's page says beside its words, and where each verb stands. Pure: the pages draw it (`ItemPage.tsx`, and
 * the Send sheet through `slot.ts`), so the same item reads the same on both.
 *
 * A fact is here only when it applies and stands nowhere else on that page: `surface` says which page asks. The
 * desktop's own sentences are shown where they are the news (an error, a check); why something waits is worded here.
 */
import {
  closeWhenDoneOf, fromPadWords, isAgentPosted, isWeekBurnOrigin, padOriginAt, padOriginFolder, peerOfOrigin, proposerOf, scheduleIdFromOrigin,
  type Intent,
} from "@waterplane/shared";
import { BY_AGENT, GROUP_NAME, ago, localWhy, pageVerbs, since, when, type WaitingItem, type WaitingVerb, type WaitingVerbId } from "../../waiting/index.ts";

/** The Send sheet has the words, To, When and Details itself; the item's own page has them as plain lines. */
export type Surface = "sheet" | "page";

/** Where a tap on a fact goes. */
export type Go = { to: "verb"; id: WaitingVerbId } | { to: "item"; id: string } | { to: "rule"; id: string; name: string } | { to: "pace" } | { to: "places" };
export interface Door { label: string; go: Go }

export type FactId = "last" | "net" | "why" | "from" | "files" | "tries" | "error" | "earlier" | "check" | "result" | "next";
export interface Fact {
  id: FactId;
  label: string;
  text: string;
  /** More of it than one line, as it was written. */
  long?: string;
  door?: Door;
  /** Claude's own next steps, each a button. */
  steps?: readonly string[];
  /** The closed fold's word for it. */
  short: string;
}

export interface FactWorld {
  now: number;
  surface: Surface;
  /** A rule's name by its id, or null when the desktop has no such rule any more. */
  ruleName: (id: string) => string | null;
  /** Another item's title, or null when it is not in the list. */
  itemTitle: (id: string) => string | null;
  /** "$41 of $40 this week", when the budget was read. */
  budget?: string | null;
  /** How many automatic sessions may work at once, and how many do. */
  places?: { max: number; busy: number } | null;
  /** What the desktop says about a session's lost connection: tries used, and when the next one is. */
  netNote?: (sessionId: string) => string | null;
}

const intentOf = (it: WaitingItem): Intent | null => (it.row?.subject.source === "intent" ? it.row.subject.intent : null);
export const sentence = (s: string): string => (s ? `${s[0]!.toUpperCase()}${s.slice(1)}${/[.!?…]$/.test(s) ? "" : "."}` : "");
const quoted = (s: string): string => `‘${s.length > 40 ? `${s.slice(0, 39)}…` : s}’`;

/** Does a failure say more than the line on top, which has it in one line or in plainer words? */
export const saysMore = (detail: string): boolean => detail.includes("\n") || detail.length > 70;

// ── The line on top ─────────────────────────────────────────────────────────

/** What stands in the way, per reason, where a time has not been set. Everything else the When row says. */
const IN_THE_WAY: ReadonlySet<string> = new Set(["budget", "sessionBudget", "sessionGone", "awaitingAnswer", "auth", "limit", "net", "filesMissing", "localModel", "noSlot", "serial", "sessionBusy", "hostBusy"]);

/** What holds a rule that is due until a person does something about its session. */
const RULE_HELD: ReadonlySet<string> = new Set(["sessionBudget", "sessionGone"]);

/** Why it does not go, as one sentence, or null when nothing holds it but the time or the tap it was given. */
export function topLine(item: WaitingItem, surface: Surface): string | null {
  // "by an agent" is the list's mark; the page says it under "From".
  const said = item.full ?? item.line;
  const it = { ...item, line: said.endsWith(BY_AGENT) ? said.slice(0, -BY_AGENT.length) : said };
  const i = intentOf(it);
  if (surface === "page" && !["tap", "self", "repeats"].includes(it.group)) return sentence(it.line);
  if (it.kind === "words") return sentence(it.line);
  if (it.facts.asked && !it.facts.online) return sentence(it.line);
  if (it.facts.refused) return sentence(it.full ?? it.facts.refused);
  if (!i) return sentence(it.line);
  // R-queue-028: why the app saved these words, on top of the page.
  if (i.rescued && i.manual) return sentence(i.rescued.why);
  // Held for the tap on purpose: the sheet's When says that, and the page's own verb does.
  if (i.manual) return surface === "page" ? sentence(it.line) : null;
  if (it.group === "repeats") return /^paused|switched off/.test(it.line) ? sentence(`it is ${it.line}`.replace("it is starting", "starting"))
    : surface === "page" || it.facts.question || it.facts.signedOut || (it.nextAt == null && !!i.blockReason && RULE_HELD.has(i.blockReason)) ? sentence(it.line) : null;
  // The list says it once, in the band above; here it is this item's reason.
  if (it.facts.switchedOff) return "Starting by itself is switched off.";
  if (it.group === "tap") return sentence(it.line);
  if (it.nextAt != null) return surface === "page" ? sentence(startsLine(it.line)) : null;
  if (surface === "sheet" && !(i.blockReason && IN_THE_WAY.has(i.blockReason)) && !it.facts.holder) return null;
  return sentence(startsLine(it.line));
}

/** The list's line for what starts by itself, as a sentence: "when a place is free" → "it starts when a place is free". */
const startsLine = (line: string): string => (/^(‘|behind |another |the local |Ollama )/.test(line) ? line : line.startsWith("over the usage budget") ? `the account is ${line}` : line.startsWith("waits") ? `it ${line}` : `it starts ${line}`);

/** The way out that belongs to that line, when there is one. */
export function topDoor(it: WaitingItem): Door | null {
  const { facts } = it, i = intentOf(it);
  if (it.group === "finished") return null;
  if (facts.question && (it.kind === "words" || facts.sessionOpen)) return { label: "answer it", go: { to: "verb", id: "answer" } };
  if (facts.signedOut && facts.sessionOpen) return { label: "open it to sign in", go: { to: "verb", id: "signin" } };
  if (facts.netStalled) return { label: "try the connection again now", go: { to: "verb", id: "retryNet" } };
  if (i && !i.manual && i.blockReason === "sessionBudget" && facts.sessionOpen && (it.group === "tap" || (it.group === "repeats" && it.nextAt == null))) return { label: "open the session", go: { to: "verb", id: "open" } };
  if (facts.holder) return { label: facts.holder.label, go: { to: "verb", id: "holder" } };
  if (i && !i.manual && it.group === "self" && i.blockReason === "noSlot") return { label: "close one to make room", go: { to: "places" } };
  if (i && !i.manual && it.group === "self" && i.trigger.kind === "after") return { label: "open that one", go: { to: "item", id: i.trigger.id } };
  return null;
}

// ── The facts ───────────────────────────────────────────────────────────────

/** What would move it, in full: the line on top names the reason in a few words. Null: the line said it all. */
function whyFull(it: WaitingItem, i: Intent, w: FactWorld): string | null {
  if (it.group !== "tap" && it.group !== "self") return null;
  if (i.manual) return null;
  if (it.facts.switchedOff) return "Nothing starts by itself while that is switched off. You can start this one by hand.";
  if (it.nextAt != null) return null;
  switch (i.blockReason) {
    case "budget": return `${w.budget ? `${w.budget}. ` : ""}It starts by itself when that window is over.`;
    case "sessionBudget": return "Its session was given a budget and has used it. It goes on once that budget is raised or taken off in the session.";
    case "sessionGone": return "It was meant for one session, so it does not go to another one by itself.";
    case "awaitingAnswer": return "Its session has asked something. It goes on once somebody has answered.";
    case "auth": return "Its session has no sign-in. It goes on once somebody has signed in there.";
    case "limit": return "Its session waits for the reset. It goes on by itself after that.";
    case "net": return "Its session lost the connection to Claude. The desktop tries again by itself.";
    case "filesMissing": return "The pictures or files it names are still on their way from a phone.";
    case "serial": return "One session at a time works in a repo, and another one is at work there.";
    case "sessionBusy": return "Its session is still at work. It goes on when that turn is over.";
    case "hostBusy": return "The desktop is starting something else or is under load. It goes on by itself.";
    case "noSlot": return w.places
      ? `This desktop lets ${w.places.max} automatic session${w.places.max === 1 ? "" : "s"} work at a time, and ${w.places.busy} ${w.places.busy === 1 ? "is" : "are"} at work.`
      : "This desktop lets only so many automatic sessions work at a time, and all of them are at work.";
    case "localModel": return localWhy(i.blockDetail) ? sentence(i.blockDetail!) : "Another session uses the local model, or the model is still loading.";
    case "notYet": case "offline": case undefined: break;
    // A reason a newer desktop knows and this app does not: its own words, never a guess.
    default: return i.blockDetail ? sentence(i.blockDetail) : null;
  }
  if (i.trigger.kind === "after") {
    const t = i.trigger.title ?? w.itemTitle(i.trigger.id), name = t ? quoted(t) : "the other item";
    return i.trigger.onlyIfOk ? `It starts only if ${name} went well.` : `It starts once ${name} is over, however that ended.`;
  }
  return null;
}

/** Who or what made it, when that was not the person in front of this screen. */
function origin(i: Intent, it: WaitingItem, w: FactWorld): { text: string; short: string; door?: Door } | null {
  const day = (ts: number) => when(ts, w.now);
  if (i.rescued) {
    const why = i.manual ? "" : `: ${i.rescued.why.replace(/\.$/, "").replace(/^./, (c) => c.toLowerCase())}`;
    return { text: `Words that were saved for you${why}`, short: "saved words" };
  }
  const rule = it.row?.fromSchedule?.id ?? scheduleIdFromOrigin(i.origin);
  if (rule && rule !== i.id) {
    const name = w.ruleName(rule);
    if (name) return { text: `The rule ${quoted(name)}`, short: `from ${quoted(name)}`, door: { label: "open the rule", go: { to: "rule", id: rule, name } } };
    const title = w.itemTitle(rule);
    return title ? { text: `${quoted(title)}, at its time`, short: `from ${quoted(title)}`, door: { label: "open it", go: { to: "item", id: rule } } }
      : { text: "A rule that is not there any more", short: "from a rule" };
  }
  if (isWeekBurnOrigin(i.origin)) return { text: "“Use up the week” picked it", short: "from “Use up the week”", door: { label: "open it", go: { to: "pace" } } };
  const script = proposerOf(i.origin);
  if (script) return { text: `The script ${quoted(script)} suggested it`, short: "suggested by a script" };
  if (isAgentPosted(i)) return { text: "An agent posted it", short: "by an agent" };
  const peer = peerOfOrigin(i.origin);
  if (peer) return { text: `Sent here from ${peer}`, short: `from ${peer}` };
  const pad = padOriginAt(i.origin);
  return pad !== null ? { text: sentence(fromPadWords(pad, day, padOriginFolder(i.origin)).replace(/^from /, "")).slice(0, -1), short: "from the Pad" } : null;
}

const CHECK: Record<string, string> = {
  checking: "Claude is looking now", done: "Yes, it is done already", partial: "Partly done", questions: "It has open questions",
  not_done: "No, not done yet", error: "The check failed", limited: "Not checked: Claude has no usage left", signedOut: "Not checked: Claude is signed out",
};
const RESULT: Record<string, string> = {
  validating: "Claude is looking now", achieved: "Yes, it did what it should", likely: "Probably", unlikely: "Probably not", unclear: "It could not tell",
  error: "The check failed", limited: "Not checked: Claude has no usage left", signedOut: "Not checked: Claude is signed out",
};
/** One verdict of Claude's; a word this app does not know is shown as it came. */
function verdict(table: Record<string, string>, status: string, note: string | undefined, at: number | undefined, now: number): string {
  const head = table[status] ?? status.replace(/_/g, " ");
  return `${head}${note ? `: ${note.trim().replace(/\.$/, "")}` : ""}${at ? `, ${ago(at, now)}` : ""}`;
}

/** Every fact the page does not show elsewhere, in the order it is read. */
export function moreFacts(it: WaitingItem, w: FactWorld): Fact[] {
  const i = intentOf(it), out: Fact[] = [];
  if (it.kind === "peer" && it.peer) {
    const j = it.peer;
    if (j.asker) out.push({ id: "from", label: "From", text: `The session ${quoted(j.asker)}`, short: `from ${quoted(j.asker)}` });
    return out;
  }
  if (!i) return out;

  // A rule's last run: when, how it went, and the way to what it made. First, so the closed fold says it.
  const last = it.kind === "rule" ? i.result : undefined;
  if (last) {
    const made = last.childId && w.itemTitle(last.childId) !== null ? last.childId : null;
    const door: Door | null = made ? { label: "open what it made", go: { to: "item", id: made } }
      : it.facts.sessionOpen && it.facts.sessionId === i.sessionId ? { label: "open the session", go: { to: "verb", id: "open" } } : null;
    const how = `${last.ok ? "It worked" : "It did not work"} ${ago(last.at, w.now)}`;
    const notes = [last.occurrence ? `due ${when(last.occurrence, w.now)}` : "", last.late ? "ran late" : ""].filter(Boolean).join(", ");
    out.push({
      id: "last", label: "Last run", short: `${last.ok ? "worked" : "failed"} ${ago(last.at, w.now)}`,
      text: `${how}${notes ? ` (${notes})` : ""}${last.detail.trim() ? `: ${sentence(last.detail.trim())}` : "."}`,
      ...(door ? { door } : {}),
    });
  }

  const net = it.facts.netStalled && it.facts.sessionId ? w.netNote?.(it.facts.sessionId) : null;
  if (net) out.push({ id: "net", label: "Connection", text: net, short: "connection lost" });

  const why = whyFull(it, i, w);
  if (why) out.push({ id: "why", label: "Why it waits", text: why, short: "why it waits" });

  // The line on top is the short form of some of this.
  const said = topLine(it, w.surface)?.toLowerCase() ?? "";
  const from = origin(i, it, w), added = since(i.createdAt, w.now);
  if (from) out.push({ id: "from", label: "From", text: `${from.text}, added ${added}`, short: from.short, ...(from.door ? { door: from.door } : {}) });
  else if (!said.startsWith("added")) out.push({ id: "from", label: "Added", text: added, short: `added ${ago(i.createdAt, w.now)}` });

  if (i.missing?.length && !i.settledAt) {
    const names = i.missing.map((f) => f.split("/").pop() || f).join(", "), until = i.trigger.kind === "files" && i.trigger.deadlineAt > w.now ? i.trigger.deadlineAt : null;
    out.push({ id: "files", label: "Files it needs", text: until ? `${names}. It waits for ${i.missing.length === 1 ? "it" : "them"} until ${when(until, w.now)}.` : names, short: "files missing" });
  }

  const runs = i.requeues ?? [], again = i.requeueCount ?? runs.length;
  const detail = i.result && !i.result.ok ? i.result.detail.trim() : "";
  // A build's stands under its words; a rule's line says when it runs next, so its last failure is always news.
  if (detail && it.group === "repeats" && !last) out.push({ id: "error", label: "Last time", text: sentence(detail), short: "what went wrong" });
  else if (detail && it.kind !== "build" && (it.group === "notrun" || it.outcome === "notrun") && saysMore(detail)) out.push({ id: "error", label: "What the desktop said", text: sentence(detail), short: "what went wrong" });
  if (i.attempts && i.attempts > 1) out.push({ id: "tries", label: "Tried", text: `${i.attempts} times, and nothing was typed`, short: `tried ${i.attempts} times` });
  if (again > 0) {
    const lines = runs.map((r) => `${since(r.at, w.now)}: ${r.result?.detail?.trim() || "no reason was kept"}`);
    out.push({
      id: "earlier", label: "Earlier", text: again === 1 ? "It was started once before" : `It was started ${again} times before`, short: again === 1 ? "one earlier try" : `${again} earlier tries`,
      ...(lines.length ? { long: lines.join("\n") } : {}),
    });
  }

  const b = it.backlog;
  if (b?.checkStatus) {
    out.push({ id: "check", label: "Done already?", text: verdict(CHECK, b.checkStatus, b.checkNote, b.checkedAt, w.now), short: "checked", ...(b.checkDetail ? { long: b.checkDetail } : {}) });
  }
  if (b?.validateStatus) {
    out.push({ id: "result", label: "Did it work?", text: verdict(RESULT, b.validateStatus, b.validateNote, b.validatedAt, w.now), short: "result checked", ...(b.validateDetail ? { long: b.validateDetail } : {}) });
  }
  if (b?.validateSteps?.length) {
    out.push({ id: "next", label: "What could come next", text: "", short: "next steps", steps: b.validateSteps.map((s) => s.label) });
  }
  return out;
}

// ── What happens once it is done ────────────────────────────────────────────

export interface AtEnd { closes: boolean; flags: boolean }
/** For one that runs in a session of its own; null = nothing was chosen for its end. `byDefault`: the setting for all of them. */
export function atEndOf(it: WaitingItem, byDefault: boolean): AtEnd | null {
  const i = intentOf(it);
  return i && it.kind === "work" && it.group === "running" && i.target.kind === "repo" ? { closes: closeWhenDoneOf(i, byDefault), flags: i.flagWhenDone === true } : null;
}
export const atEndWords = (e: AtEnd): string => `its session ${e.closes ? "closes" : "stays open"}${e.flags ? ", with the follow-up flag" : ""}`;

// ── Where each verb stands ──────────────────────────────────────────────────

/** In the Send sheet these are its own rows: the words, To and When. A second way to do them would be a second editor. */
const SHEET_HAS: ReadonlySet<WaitingVerbId> = new Set(["edit", "fix", "retarget", "inTurn", "dropTime"]);
/** What the footer takes beside the main verb, the first of these that the item has. */
function footOrder(it: WaitingItem, surface: Surface): readonly WaitingVerbId[] {
  if (surface === "sheet") return ["remove", "discard", "pause", "resume", "hold"];
  switch (it.group) {
    case "running": return ["stop", "done", "open", "followUp"];
    case "notrun": return ["putAway", "edit", "start", "again", "open", "followUp"];
    case "finished": return ["bringBack", "edit", "open", "openBuild", "followUp", "discard"];
    // This page is the only way to change a build's rule; the Send sheet needs no such button.
    default: return ["edit", "pause", "resume", "callOff", "putAway", "open", "discard"];
  }
}
const FOOT_MAX = 3;

/** The footer: at most three, the main one last (drawn at the right). One that cannot run now is never here. */
export function footOf(it: WaitingItem, surface: Surface): WaitingVerb[] {
  const all = pageVerbs(it).filter((v) => !v.blocked && !(surface === "sheet" && SHEET_HAS.has(v.id)));
  const main = all.find((v) => v.tone === "primary");
  const rest = footOrder(it, surface).flatMap((id) => all.filter((v) => v.id === id && v !== main)).slice(0, FOOT_MAX - (main ? 1 : 0));
  return main ? [...rest, main] : rest;
}

/** What the footer would have taken and cannot do now: said there too, so a button that went away has its reason in its own place. */
export function footCant(it: WaitingItem, surface: Surface): WaitingVerb | null {
  const all = pageVerbs(it), first = footOrder(it, surface).map((id) => all.find((v) => v.id === id)).find((v) => !!v);
  return first?.blocked ? first : null;
}

/** Everything else: on the line above, or inside More. */
export function restOf(it: WaitingItem, surface: Surface): WaitingVerb[] {
  const cant = surface === "sheet" ? footCant(it, surface) : null, foot = new Set([...footOf(it, surface), ...(cant ? [cant] : [])].map((v) => v.id)), door = topDoor(it);
  return pageVerbs(it).filter((v) => !foot.has(v.id) && !(door?.go.to === "verb" && door.go.id === v.id)
    && !(surface === "sheet" && SHEET_HAS.has(v.id))
    // The fact "From" opens the rule, and a check that is at work is not asked for twice.
    && v.id !== "openRule" && !(v.id === "check" && it.backlog?.checkStatus === "checking") && !(v.id === "validate" && it.backlog?.validateStatus === "validating"));
}

/** The closed fold: its first two facts, or what can be done there. Null: nothing stands in it. */
export function moreWords(it: WaitingItem, w: FactWorld): string | null {
  const facts = moreFacts(it, w), verbs = restOf(it, w.surface).filter((v) => !v.blocked);
  const told = facts.slice(0, 2).map((f) => f.short);
  if (told.length) return told.join(", ");
  return verbs.length ? verbs.slice(0, 2).map((v) => v.label).join(", ") : restOf(it, w.surface).length ? "what the desktop can do" : null;
}

// ── The page's own lines ────────────────────────────────────────────────────

export const placeTitle = (it: WaitingItem): string => (it.group === "unsent" ? "Not sent yet" : GROUP_NAME[it.group]);

/** "12 min", "1 h 5 min"; null under a minute and for what makes no sense. */
function took(ms: number): string | null {
  const m = Math.round(ms / 60_000);
  if (m < 1) return null;
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}`;
}

/** When it ran, as a clock: the line on top says how long ago. */
export function ranWords(it: WaitingItem, now: number): string | null {
  const i = intentOf(it);
  // A sweep's own item is over the moment its repos are opened: only its run says when they were done.
  const [from, to] = it.run ? [it.run.startedAt, it.run.finishedAt] : it.peer ? [it.peer.since, it.peer.endedAt] : [i?.startedAt, i?.settledAt];
  if (!to) return null;
  const long = from ? took(to - from) : null;
  return `${since(from ?? to, now)}${long ? `, for ${long}` : ""}`;
}

/** Its name, what it may cost and what it is worth, when somebody said. The title stands only where the words do not show it. */
export function detailWords(it: WaitingItem): string | null {
  const i = intentOf(it);
  if (!i) return null;
  const words = i.payload.kind === "prompt" ? (i.payload.steps[0] ?? "") : "";
  const name = i.headline || i.label;
  const value = it.backlog?.value ?? i.value;
  return [name && !words.trimStart().toLowerCase().startsWith(name.toLowerCase().slice(0, 24)) ? name : "", it.backlog?.estimate ?? i.estimate ?? "", value ? `${value} value` : ""]
    .filter(Boolean).join(", ") || null;
}

const TARGET: Record<string, string> = { pending: "not started", starting: "starting", running: "at work", done: "done", failed: "failed" };
/** A sweep's repo in one word; one this app does not know is shown as it came. */
export const targetWord = (status: string): string => TARGET[status] ?? status;

/** Its words in full, one entry per step. Empty for what has none of its own: a build, a check. */
export function wordsOf(it: WaitingItem): readonly string[] {
  const i = intentOf(it), sub = it.row?.subject;
  const steps = i?.payload.kind === "prompt" ? i.payload.steps : sub?.source === "queue" && sub.entry.steps?.length ? sub.entry.steps : [];
  if (steps.some((t) => t.trim())) return steps.filter((t) => t.trim());
  if (i?.payload.kind === "build" || i?.payload.kind === "assess") return [];
  const text = it.run?.text ?? it.row?.fullText ?? it.row?.title ?? it.title;
  return text.trim() ? [text] : [];
}

/** The item a page was opened on: by its key, or, once the desktop took words that were on this phone, by their id. */
export const itemOn = (items: readonly WaitingItem[], key: string, lastId: string | undefined): WaitingItem | null =>
  items.find((i) => i.key === key || i.id === key) ?? (lastId === undefined ? null : items.find((i) => i.id === lastId) ?? null);
