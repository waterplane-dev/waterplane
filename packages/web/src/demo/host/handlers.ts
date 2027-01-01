/**
 * What the demo does with each client message — EXHAUSTIVE BY TYPE.
 *
 * `HANDLERS satisfies HandlerTable`, a mapped type over `ClientMessage["t"]`:
 * a new client message fails `tsc` here until someone decides what the demo
 * says to it, and a misspelt or removed one fails as an excess key. That is
 * the drift guard on this side; `packages/host/test/demoparity.test.mjs` is
 * the one on the host's (every key here is a key of the host's `HANDLED`).
 *
 * Two tiers, both DECLARED, so the dispatcher (index.ts) applies the
 * verdict-shape rule and the ack ledger and no entry can forget either:
 *   - `A`  answers from the model (`run`). Its return is the verdict the
 *          receipt carries; returning nothing means `{ ok: true }`.
 *   - `B`  refused with `refuse()` — the receipt with `ok:false` and a
 *          sentence saying what would make it work.
 * (`pending`, WP2a's placeholder for "tier A not written yet", is gone; the
 * type keeps it so a future half-built entry still refuses instead of hanging.)
 *
 * Reads that a sheet sends on OPEN (`build.list`,
 * `fanout.list`, `launch.list`, `assess.state`) are tier A with empty
 * answers: a refusal there would be a toast on every sheet open, and an empty
 * list is the truth about the demo's desktop.
 */
import { cleanIntentRow, DEFAULT_ARTIFACT_POLICY, DEFAULT_AUTOPULL, nextFireAt } from "@waterplane/shared";
import type { ClientMessage, HostMessage, Intent } from "@waterplane/shared";
import {
  createSession, findSession, input, killSession, recordHistory, removeSession, repaint,
  replay, sessions, submit, switchMode,
} from "./desk.ts";
import { setBudget } from "./budget.ts";
import { fireBuild, NO_DESKTOP } from "./builds.ts";
import { demoHaltPreview } from "./halt.ts";
import { setFollowUp } from "./followup.ts";
import { backlogFrame, intentsFrame, patchItem, sayBacklog, type Flagged } from "./twins.ts";
import { addWaiting } from "./waiting.ts";
import { machineSamples } from "./machine.ts";
import { inRepos, mint, NOT_A_DEMO_REPO } from "./model.ts";
import type { DemoModel, Desk, Frame } from "./model.ts";
import type { DemoState } from "./snapshot.ts";
import { notInDemo, type DemoVerdict, type Msg } from "./verdict.ts";

export interface HandlerCtx<K extends ClientMessage["t"]> {
  msg: Msg<K>;
  now: number;
  /** Mutable. Mutating it and returning is enough: the dispatcher fires
   *  `onChange` after every tier-A handler. */
  state: DemoState;
  /** The typed model plus the ways out (broadcast, to a session's sockets). */
  desk: Desk;
  /** To the asking socket only. */
  reply(m: HostMessage): void;
  /** To every open socket. */
  broadcast(m: HostMessage): void;
  /** This socket now streams session `id`'s PTY (and stops, on detach). */
  attach(id: string): void;
  detach(id: string): void;
}

export type Handler<K extends ClientMessage["t"]> =
  | { tier: "A"; run(c: HandlerCtx<K>): DemoVerdict | void }
  | { tier: "B"; reason?: string }
  | { tier: "pending" };

export type HandlerTable = { [K in ClientMessage["t"]]: Handler<K> };

const B = { tier: "B" } as const;
/** Every tier-B refusal reads "Not in the demo: on your desktop this would <what>." (spec D12). */
const because = (what: string) => ({ tier: "B", reason: notInDemo(what) }) as const;

// ── the sentences tier B answers with — each says what would make it work ──
const BUILDS = { tier: "B", reason: NO_DESKTOP } as const;
const ASSESS = because("run an assessment, which spends model calls");
const FANOUT = because("open a session in each repo you ticked");
const AUTH = because("change the password gate that guards it");
const PLUGINS = because("run a plugin installed there");
const LOCALRT = because("run a local model loaded there");
const UPDATE = because("update claude on it");
const UPDATES = because("look for new versions of itself and its plugins");
const LIMITS = because("resume a real claude session stopped at a usage limit");
const NETRETRY = because("retry in a real claude session that lost the network");
const CONVO = because("read the real conversation log");
const RUNS = because("start this work");
const DESKTOP = because("stream your own screen");
const STORE = because("change the records it keeps on disk");

/** The demo desktop's plugin list. A scenario naming none gets the rows the demo fixtures ask to be
 *  listed, filled in at build time (`index.ts` `defaults.plugins`); nothing plugin-specific lives here. */
const pluginsOf = (md: DemoModel) => md.plugins ?? [];

const m = (c: { desk: Desk }): DemoModel => c.desk.m;
const bl = (md: DemoModel) => (md.backlog ??= {}).items ??= [];
const intents = (md: DemoModel): Intent[] => (md.intents ??= []);

/** Start a backlog item: in its target session when that is open, else in a
 *  fresh session of its repo. The turn's end marks it done (desk.ts). */
function fireItem(c: { desk: Desk; attach(id: string): void }, id: string): void {
  const d = c.desk;
  const it = bl(d.m).find((x) => x.id === id);
  if (!it || it.status !== "queued") return;
  const target = it.targetSessionId ? findSession(d.m, it.targetSessionId) : undefined;
  const sid = target?.running ? target.id : createSession(d, { cwd: it.repoDir, title: `backlog · ${it.label ?? it.text.slice(0, 40)}` }).id;
  Object.assign(it, { status: "running", sessionId: sid, startedAt: d.now() });
  // From here the item says how it goes: its record is made from it again (`twins.ts`).
  if (!d.m.runs?.includes(id)) d.m.intents = intents(d.m).filter((x) => x.id !== id);
  sayBacklog(d);
  submit(d, sid, it.text);
}

/** What the demo host says it can launch: ONE backend (so no picker), with a
 *  small FIXTURE catalogue. The app carries no model table of its own, so
 *  without this frame demo mode's model picker would be a typed field. */
export const DEMO_BACKENDS: Frame<"backends">["list"] = [{
  id: "claude", label: "Claude Code",
  caps: {
    contextMeter: true, usageLimits: true, transcript: true, slash: true, promptBoxes: true,
    hooks: true, effort: true, remoteControl: true,
    permissionModes: ["default", "plan", "acceptEdits", "auto", "dontAsk", "bypassPermissions"],
  },
  models: { aliases: ["opus", "sonnet", "haiku"], ids: ["claude-opus-5-5", "claude-sonnet-5", "claude-haiku-4-5"] },
}];

/**
 * The usage reading a demo desktop holds when its scenario carries none of its own: the 5-hour
 * window at 42% resetting in a little over two hours, the week at 61% — the figures the first-look
 * scenario ships, so every film's header meter and every Token usage sheet say one consistent thing.
 * Seeded once, at `at` (index.ts `build`), so `usage.status`, `usage.get` and `usage.refresh` all answer
 * the same reading: an app that finds none shows "? / ? wk" in its header and asks again on every
 * screen change, which the demo used to answer with a toast about itself.
 */
export const demoUsage = (at: number): Frame<"usage.status">["usage"] => ({
  ok: true, sessionPct: 42, weeklyPct: 61, checkedAt: at - 2 * 60_000,
  sessionResetAt: at + 130 * 60_000, weeklyResetAt: at + (3 * 24 + 5) * 3_600_000,
});

/** The frames the real host sends unasked on `hello` (routes/system.ts),
 *  minus the ones whose number the scenario does not carry. */
export function helloFrames(md: DemoModel, now: number): HostMessage[] {
  const n = md.numbers ?? {};
  const out: (HostMessage | null)[] = [
    // The skills switch is a host fact; the demo claims it only where the scenario carries the screen's data (`numbers.skills`).
    { t: "backends", list: n.skills ? DEMO_BACKENDS.map((b) => ({ ...b, caps: { ...b.caps, skillSwitch: true } })) : DEMO_BACKENDS },
    { t: "session.list", sessions: sessions(md) },
    { t: "recent.list", recent: md.recent ?? [] },
    { t: "closed.list", closed: md.closed ?? [] },
    backlogFrame(md),
    n.update ? { t: "update.status", info: n.update } : null,
    { t: "plugin.list", plugins: pluginsOf(md) },
    { t: "decisions.log", entries: (md.decisions ?? []).slice(0, 100) },
    n.usage ? { t: "usage.status", usage: n.usage } : null,
    n.meter ? { t: "meter.status", summary: n.meter } : null,
    { t: "notification.list", items: md.notifications ?? [] },
    n.notifyPrefs ? { t: "notify.prefs", prefs: n.notifyPrefs } : null,
    n.budget ? { t: "budget.state", budget: n.budget.budget, verdict: n.budget.verdict } : null,
    {
      t: "limit.config", enabled: md.limitConfig?.enabled ?? false, resumingId: null, holdUntil: null,
      ...(md.limitConfig?.mode ? { mode: md.limitConfig.mode } : {}),
    },
    { t: "netretry.config", ...(md.netRetry ?? { enabled: true }) },
    { t: "fanout.list", runs: [] },
    { t: "pull.list", items: md.pulls ?? [] },
    { t: "schedule.list", entries: md.schedules ?? [] },
    { t: "launch.list", launches: md.launches ?? [] },
    intentsFrame(md, now),
    { t: "delivery.list", items: md.deliveries ?? [] },
    { t: "settings.all", doc: md.settings ?? {} },
    n.clihealth ? { t: "clihealth", health: n.clihealth.health, rollup: n.clihealth.rollup } : null,
  ];
  return out.filter((f): f is HostMessage => !!f);
}

export const HANDLERS = {
  "ping": { tier: "A", run: (c) => { c.reply({ t: "pong" }); } },
  // `hello` → `welcome` + `helloFrames` is the dispatcher's (index.ts): it
  // needs the protocol fault and the connection, which no handler sees.
  "hello": { tier: "A", run: () => {} },
  // The APK's background link reporting its own ups and downs; the demo keeps no log.
  "link.log": { tier: "A", run: () => {} },

  // ── sessions ──────────────────────────────────────────────────────────
  "session.list": { tier: "A", run: (c) => { c.reply({ t: "session.list", sessions: sessions(m(c)) }); } },
  "session.create": {
    tier: "A",
    run: (c) => {
      const { msg, desk } = c;
      if (!inRepos(desk.m, msg.cwd)) return { ok: false, reason: NOT_A_DEMO_REPO };
      if (msg.forkAtTurn) return { ok: false, reason: notInDemo("cut the real conversation log to fork from that turn") };
      if (msg.replaceSessionId) killSession(desk, msg.replaceSessionId);
      // `needs` would park the create until files land; the demo's files
      // never land, so it opens now — a parked create the phone could never
      // see open is the worse demo.
      const info = createSession(desk, { cwd: msg.cwd, title: msg.title, cols: msg.cols, rows: msg.rows });
      c.attach(info.id);
      // Born with a cap, as the host's create does (garbage is dropped there too).
      if (msg.budget) setBudget(desk, info.id, msg.budget);
      const first = msg.prompt?.trim();
      if (first) submit(desk, info.id, first);
      return { ok: true, sessionId: info.id };
    },
  },
  "session.attach": {
    tier: "A",
    run: (c) => {
      c.attach(c.msg.id);
      const rep = replay(c.desk, c.msg.id, c.msg.resumeSeq, c.msg.resumeBoot);
      if (rep) c.reply({ t: "pty", id: c.msg.id, ...rep });
      c.reply({ t: "session.history", id: c.msg.id, entries: m(c).history?.[c.msg.id] ?? [] });
    },
  },
  "session.detach": { tier: "A", run: (c) => { c.detach(c.msg.id); } },
  "session.resize": {
    tier: "A",
    run: (c) => {
      const sc = m(c).screens?.[c.msg.id];
      if (!sc) return;
      const wider = sc.cols !== c.msg.cols;
      sc.cols = c.msg.cols; sc.rows = c.msg.rows;
      // The CLI lays its transcript out to the PTY's width: a new width is a new picture.
      if (wider && sc.log != null) repaint(c.desk, c.msg.id);
    },
  },
  "session.kill": { tier: "A", run: (c) => { killSession(c.desk, c.msg.id); } },
  "session.remove": { tier: "A", run: (c) => { removeSession(c.desk, c.msg.id); } },
  "session.input": { tier: "A", run: (c) => input(c.desk, c.msg) },
  "session.history": { tier: "A", run: (c) => { c.reply({ t: "session.history", id: c.msg.id, entries: m(c).history?.[c.msg.id] ?? [] }); } },
  "session.record": {
    tier: "A",
    run: (c) => { if (findSession(m(c), c.msg.id)) recordHistory(c.desk, c.msg.id, c.msg.text, c.msg.kind); },
  },
  "recent.list": { tier: "A", run: (c) => { c.reply({ t: "recent.list", recent: m(c).recent ?? [] }); } },
  "delivery.list": { tier: "A", run: (c) => { c.reply({ t: "delivery.list", items: m(c).deliveries ?? [] }); } },

  // ── backlog ───────────────────────────────────────────────────────────
  "backlog.list": { tier: "A", run: (c) => { c.reply(backlogFrame(m(c))); } },
  "backlog.add": {
    tier: "A",
    run: (c) => {
      const { msg, desk } = c;
      if (!inRepos(desk.m, msg.repoDir)) return { ok: false, reason: NOT_A_DEMO_REPO };
      if (!msg.text?.trim()) return { ok: false, reason: "There is nothing to queue — the text is empty." };
      const items = bl(desk.m);
      const id = mint(desk.m, "b");
      items.push({
        id, text: msg.text, status: "queued", repoDir: msg.repoDir, createdAt: desk.now(),
        order: items.reduce((mx, x) => Math.max(mx, x.order), 0) + 1,
        ...(msg.label ? { label: msg.label } : {}),
        ...(msg.targetSessionId ? { targetSessionId: msg.targetSessionId } : {}),
        ...(msg.autoFire != null ? { autoFire: msg.autoFire } : {}),
        ...(msg.resume != null ? { resume: msg.resume } : {}),
        ...(msg.closeWhenDone != null ? { closeWhenDone: msg.closeWhenDone } : {}),
        // As the desktop does: held words, and words the app rescued, wait for a tap.
        ...(msg.hold || msg.rescued ? { manual: true } : {}), ...(msg.rescued ? { rescued: msg.rescued } : {}),
      });
      sayBacklog(desk);
      if (msg.fire) fireItem(c, id);
      // *When it's free* to one session: judged and run the way the host's
      // ladder runs it (waiting.ts) — held by a spent budget, a turn, a limit.
      else if (msg.targetSessionId && msg.autoFire) { const it = items.find((x) => x.id === id); if (it) addWaiting(desk, it); }
      return { ok: true, itemId: id };
    },
  },
  "backlog.remove": {
    tier: "A",
    run: (c) => {
      const md = m(c);
      md.backlog = { ...md.backlog, items: bl(md).filter((x) => x.id !== c.msg.id) };
      sayBacklog(c.desk);
    },
  },
  "backlog.fire": { tier: "A", run: (c) => { fireItem(c, c.msg.id); } },
  "backlog.update": {
    tier: "A",
    run: (c) => {
      const { msg } = c;
      const it = bl(m(c)).find((x) => x.id === msg.id);
      if (!it) { c.reply({ t: "toast", text: "backlog: that item is gone" }); return; }
      if (msg.repoDir !== undefined && !inRepos(m(c), msg.repoDir)) { c.reply({ t: "toast", text: NOT_A_DEMO_REPO }); return; }
      const patch = {
        text: msg.text, label: msg.label, repoDir: msg.repoDir, targetSessionId: msg.targetSessionId,
        autoFire: msg.autoFire, resume: msg.resume, headline: msg.headline, category: msg.category,
        estimate: msg.estimate, value: msg.value, headlineBy: msg.headline ? "hand" : undefined,
      };
      // "" takes a field off, as on the desktop.
      for (const [k, v] of Object.entries(patch)) if (v !== undefined) (it as unknown as Record<string, unknown>)[k] = v === "" ? undefined : v;
      if (msg.closeWhenDone === null) delete it.closeWhenDone;
      else if (typeof msg.closeWhenDone === "boolean") it.closeWhenDone = msg.closeWhenDone;
      if (msg.flagWhenDone !== undefined) (it as Flagged).flagWhenDone = msg.flagWhenDone ?? undefined;
      const own = intents(m(c)).find((x) => x.id === msg.id);
      if (own) Object.assign(own, {
        label: it.label, headline: it.headline, category: it.category, estimate: it.estimate, value: it.value,
        ...(msg.closeWhenDone !== undefined ? { closeWhenDone: it.closeWhenDone } : {}), ...(msg.flagWhenDone !== undefined ? { flagWhenDone: (it as Flagged).flagWhenDone } : {}),
      });
      sayBacklog(c.desk);
    },
  },

  // ── schedules (armed, never fired: the demo's clock only moves on a script) ─
  "schedule.list": { tier: "A", run: (c) => { c.reply({ t: "schedule.list", entries: m(c).schedules ?? [] }); } },
  "schedule.save": {
    tier: "A",
    run: (c) => {
      const e = c.msg.entry;
      if (!e || typeof e.id !== "string" || !e.id) return { ok: false, reason: "nothing to run (pick repos and write a prompt)" };
      let nextAt: number | null = null;
      try { nextAt = e.enabled ? nextFireAt(e.rule, c.now) : null; } catch { nextAt = null; }
      const md = m(c);
      const list = (md.schedules ??= []);
      const row = { ...e, nextAt };
      const at = list.findIndex((x) => x.id === e.id);
      if (at >= 0) list[at] = row; else list.push(row);
      c.broadcast({ t: "schedule.list", entries: list });
      c.broadcast(intentsFrame(md, c.now));
      return { ok: true, intentId: e.id };
    },
  },
  "schedule.remove": {
    tier: "A",
    run: (c) => {
      const md = m(c);
      md.schedules = (md.schedules ?? []).filter((x) => x.id !== c.msg.id);
      c.broadcast({ t: "schedule.list", entries: md.schedules });
      c.broadcast(intentsFrame(md, c.now));
    },
  },

  // ── intents ───────────────────────────────────────────────────────────
  "intent.list": { tier: "A", run: (c) => { c.reply(intentsFrame(m(c), c.now)); } },
  "intent.post": {
    tier: "A",
    run: (c) => {
      const d = c.msg.intent;
      if (!inRepos(m(c), d?.cwd)) return { ok: false, reason: NOT_A_DEMO_REPO };
      const list = intents(m(c));
      const existing = list.find((x) => x.id === d.id);
      const row = existing ?? cleanIntentRow({ ...d, state: "queued", createdAt: c.now }, c.now);
      if (!row) return { ok: false, reason: "That request could not be read, so nothing was written down." };
      if (!existing) list.push(row);
      c.broadcast({ t: "intent.changed", intent: row });
      return { ok: true, intentId: row.id, launchId: row.trigger.kind === "files" ? row.id : undefined };
    },
  },
  // Called off while it waits, refused once it runs, as the host does it. The demo keeps the backlog and the clocks in lists of
  // their own, so what it says about one of those is a row made for the answer.
  "intent.cancel": {
    tier: "A",
    run: (c) => {
      const md = m(c), id = c.msg.id;
      const it = bl(md).find((x) => x.id === id), clock = md.schedules?.find((x) => x.id === id), a = clock?.action;
      const at = it ?? (a?.kind === "backlog" ? a : a?.kind === "fanout" ? { repoDir: a.dirs[0] ?? "", text: a.text } : null);
      const row = intents(md).find((x) => x.id === id) ?? (at ? cleanIntentRow({
        id, cwd: at.repoDir, payload: { kind: "prompt", steps: [at.text] }, target: { kind: "repo" }, trigger: { kind: "idle" },
        state: it && it.status !== "queued" ? "running" : "queued", createdAt: c.now,
      }, c.now) : null);
      if (!row || !["queued", "blocked"].includes(row.state)) { c.reply({ t: "toast", text: "that one has already been settled" }); return; }
      Object.assign(row, { state: "canceled", settledAt: c.now, result: { at: c.now, ok: false, detail: "called off from the phone" } });
      if (clock) clock.nextAt = null;
      c.broadcast({ t: "intent.changed", intent: row });
    },
  },
  // An item's words, place or time.
  "intent.update": {
    tier: "A",
    run: (c) => {
      const { id, patch, details } = c.msg;
      if (!patchItem(c.desk, id, patch, details)) return { ok: false, reason: "that one has already started or ended" };
      if (patch.trigger?.kind === "now") fireItem(c, id);
      return { ok: true, intentId: id };
    },
  },
  "intent.dismiss": {
    tier: "A",
    run: (c) => {
      const row = intents(m(c)).find((x) => x.id === c.msg.id);
      if (!row || row.dismissedAt != null || !["done", "failed", "canceled"].includes(row.state)) return;
      row.dismissedAt = c.now;
      c.broadcast({ t: "intent.changed", intent: row });
    },
  },

  // ── settings and numbers ──────────────────────────────────────────────
  "settings.get": { tier: "A", run: (c) => { c.reply({ t: "settings.all", doc: m(c).settings ?? {} }); } },
  "settings.set": {
    tier: "A",
    run: (c) => {
      const { key, value, ts, device } = c.msg;
      const doc = (m(c).settings ??= {});
      const cur = doc[key];
      if (cur && cur.ts > ts) { c.reply({ t: "settings.update", key, value: cur.value, ts: cur.ts, ...(cur.device ? { device: cur.device } : {}) }); return; }
      doc[key] = { value, ts, ...(device ? { device } : {}) };
      c.broadcast({ t: "settings.update", key, value, ts, ...(device ? { device } : {}) });
    },
  },
  "usage.get": { tier: "A", run: (c) => { const u = m(c).numbers?.usage; if (u) c.reply({ t: "usage.status", usage: u }); } },
  "update.status": { tier: "A", run: (c) => { const u = m(c).numbers?.update; if (u) c.reply({ t: "update.status", info: u }); } },
  "notification.get": { tier: "A", run: (c) => { c.reply({ t: "notification.list", items: m(c).notifications ?? [] }); } },
  "budget.get": {
    tier: "A",
    run: (c) => { const b = m(c).numbers?.budget; if (b) c.reply({ t: "budget.state", budget: b.budget, verdict: b.verdict }); },
  },
  // Demo hosts have no billing profile: nothing to answer, the phone reads that as `unknown`.
  "billing.get": { tier: "A", run: () => {} },
  "clihealth.get": {
    tier: "A",
    run: (c) => { const h = m(c).numbers?.clihealth; if (h) c.reply({ t: "clihealth", health: h.health, rollup: h.rollup }); },
  },
  // The demo board is a fixture: a clear is acknowledged with the board as it
  // is, so the tap ends in its receipt and the rows read as staged.
  "clihealth.clear": {
    tier: "A",
    run: (c) => { const h = m(c).numbers?.clihealth; if (h) c.reply({ t: "clihealth", health: h.health, rollup: h.rollup }); },
  },
  "meter.get": { tier: "A", run: (c) => { const s = m(c).numbers?.meter; if (s) c.reply({ t: "meter.status", summary: s }); } },
  "artifacts.get": {
    tier: "A",
    run: (c) => {
      if (!inRepos(m(c), c.msg.repoDir)) return;
      c.reply({ t: "artifacts.config", repoDir: c.msg.repoDir, policy: m(c).artifactPolicies?.[c.msg.repoDir] ?? DEFAULT_ARTIFACT_POLICY });
    },
  },
  "pull.list": { tier: "A", run: (c) => { c.reply({ t: "pull.list", items: m(c).pulls ?? [] }); } },
  "plugin.list": { tier: "A", run: (c) => { c.reply({ t: "plugin.list", plugins: pluginsOf(m(c)) }); } },
  "auth.get": { tier: "A", run: (c) => { c.reply({ t: "auth.state", auth: { enabled: false, gateTailscale: false, canManage: false } }); } },
  "decisions.get": {
    tier: "A",
    run: (c) => {
      const sid = c.msg.sessionId;
      const entries = (m(c).decisions ?? []).filter((e) => !sid || e.sessionId === sid).slice(0, 200);
      c.reply({ t: "decisions.log", entries, sessionId: sid });
    },
  },
  "sent.get": {
    tier: "A",
    run: (c) => {
      const sid = c.msg.sessionId;
      c.reply({ t: "sent.log", entries: (m(c).sent ?? []).filter((e) => !sid || e.sessionId === sid), sessionId: sid });
    },
  },

  // ── reads a sheet sends on open: answered empty, never a toast ────────
  // Empty unless a fault journey seeded a fixture (`builds.ts`), as `build.run` below.
  "build.list": {
    tier: "A",
    run: (c) => {
      const f = m(c).builds?.repoDir === c.msg.repoDir ? m(c).builds : undefined;
      c.reply({ t: "build.list", repoDir: c.msg.repoDir, builds: f?.list ?? [], runs: f?.runs ?? [] });
    },
  },
  "fanout.list": { tier: "A", run: (c) => { c.reply({ t: "fanout.list", runs: [] }); } },
  "launch.list": { tier: "A", run: (c) => { c.reply({ t: "launch.list", launches: m(c).launches ?? [] }); } },
  "assess.state": { tier: "A", run: (c) => { c.reply({ t: "assess.state", repoDir: c.msg.repoDir ?? "", run: null }); } },

  // ── tier B: needs a real desktop ─────────────────────────────────────
  "session.name": CONVO,
  "session.fork": CONVO,
  "session.reopen": because("resume that conversation from its log"),
  // The cap is judged against the scenario's fictional spend, the way the host
  // judges the real one; garbage and a closed session are refused in the host's
  // own words (a toast: the message has no receipt there either).
  // Live only on the real host too (never queued): flips `liveMode` on the
  // session list and answers `session.moded` through its receipt.
  "session.stop": { tier: "A", run: (c) => input(c.desk, { id: c.msg.id, data: "\x1b" }) },
  "session.mode": { tier: "A", run: (c) => switchMode(c.desk, c.msg.id, c.msg.mode) },
  "session.budget.set": {
    tier: "A",
    run: (c) => { const no = setBudget(c.desk, c.msg.id, c.msg.budget); if (no) c.reply({ t: "toast", text: no }); },
  },
  "session.rename": STORE,
  "session.star": STORE,
  // Toggled for real, so the docs can show a flag set, coloured and cleared.
  "session.followup": { tier: "A", run: (c) => setFollowUp(c.desk, c.msg.id, c.msg.on) },
  "session.background": B,
  "session.closecheck": because("check git for changes that are not committed"),
  "session.search": CONVO,
  "session.remoteControl": B,
  "session.ackAsking": B,
  "session.netRetryCancel": B,
  "session.netRetryNow": B,
  "signin.continue": B,
  "input.settle": B,
  "shell.kill": because("stop that background shell"),
  "backlog.archive": STORE,
  "backlog.check": ASSESS,
  "backlog.continue": RUNS,
  "backlog.done": STORE,
  "backlog.name": ASSESS,
  "backlog.nextStep": RUNS,
  "backlog.openRepoSession": RUNS,
  "backlog.reorder": STORE,
  "backlog.setAuto": RUNS,
  "backlog.swap": STORE,
  "backlog.validate": ASSESS,
  "build.cancel": BUILDS,
  "build.options": BUILDS,
  "build.run": { tier: "A", run: (c) => fireBuild(c.desk, c.msg) },
  "build.save": BUILDS,
  // The editor waits on this frame to stop saying "reading the repo..." (a toast
  // alone left that spinner up for good); the real host answers a scan it cannot
  // do with an EMPTY list, and so does the demo: the repo describes nothing.
  "build.scan": { tier: "A", run: (c) => { c.reply({ t: "build.candidates", repoDir: c.msg.repoDir, candidates: [], total: 0 }); } },
  "assess.apply": ASSESS,
  "assess.discard": ASSESS,
  "assess.run": ASSESS,
  "fanout.followup": FANOUT,
  "fanout.run": FANOUT,
  "artifacts.save": STORE,
  "auth.clear": AUTH,
  "auth.gateTailscale": AUTH,
  "auth.set": AUTH,
  "budget.set": STORE,
  "billing.set": STORE,
  "closed.clear": STORE,
  "decisions.archive": STORE,
  "decisions.archiveAll": STORE,
  "decisions.delete": STORE,
  // The HTTP stall record: nothing to keep in a demo.
  "net.stalls": { tier: "A", run: () => {} },
  "intent.requeue": RUNS,
  "intent.retarget": RUNS,
  // An item of the backlog starts as its own start does; a build, a rule or a session that waits for files has no desktop here to run on.
  "intent.run": {
    tier: "A",
    run: (c) => {
      const { id } = c.msg;
      if (!bl(m(c)).some((x) => x.id === id && x.status === "queued")) return { ok: false, reason: RUNS.reason };
      fireItem(c, id);
      return { ok: true, intentId: id };
    },
  },
  "intent.waive": RUNS,
  "launch.cancel": RUNS,
  "launch.run": RUNS,
  "limit.first": LIMITS,
  "limit.resume": LIMITS,
  "limit.session": LIMITS,
  "host.halt": because("halt every agent session and hold automatic work until lifted"),
  "host.haltPreview": { tier: "A", run: (c) => { c.reply({ t: "halt.preview", preview: demoHaltPreview(sessions(m(c)), c.desk.now()) }); } },
  "limit.setAuto": LIMITS,
  "netretry.set": NETRETRY,
  "limit.setMode": LIMITS,
  "backends.recheck": B,
  "localrt.evict": LOCALRT,
  // The strip renews this watch every 25 s; a refusal would toast each time over every demo screen.
  // Answered at once, as the real host always does (host/localrt.ts `localRtWatch`): silence is what
  // the phone words as "this desktop didn't answer" — an amber strip over every film. The demo
  // desktop is a machine with no local runner: CPU, GPU and memory readings on the real host's
  // 5 s grid (`machine.ts`), back-filled on the first watch so the strip's line has a shape.
  "localrt.watch": {
    tier: "A",
    run: (c) => { for (const sample of machineSamples(c.desk, c.now)) c.reply({ t: "localrt.sample", sample }); },
  },
  "notification.clear": STORE,
  "notification.handle": STORE,
  "notify.prefs.set": STORE,
  "plugin.action": PLUGINS,
  "plugin.call": PLUGINS,
  "plugin.enable": PLUGINS,
  "plugin.sessionAnswer": PLUGINS,
  "plugin.sessionToggle": PLUGINS,
  "plugin.set": PLUGINS,
  "pull.add": STORE,
  "pull.dismiss": STORE,
  // Every demo repo sends its files until a tap says otherwise; the rule lives as long as the demo does.
  "pull.get": {
    tier: "A",
    run: (c) => {
      if (!inRepos(m(c), c.msg.repoDir)) return;
      c.reply({ t: "pull.config", repoDir: c.msg.repoDir, config: m(c).pullRules?.[c.msg.repoDir] ?? { ...DEFAULT_AUTOPULL, enabled: true, builds: true, apps: true } });
    },
  },
  "pull.save": {
    tier: "A",
    run: (c) => {
      const { repoDir, config } = c.msg;
      if (!inRepos(m(c), repoDir)) return;
      (m(c).pullRules ??= {})[repoDir] = config;
      c.broadcast({ t: "pull.config", repoDir, config });
    },
  },
  "recent.clear": STORE,
  "schedule.run": RUNS,
  "schedule.setEnabled": STORE,
  "schedule.skipNext": STORE,
  "sent.clear": STORE,
  "stream.ack": DESKTOP,
  "stream.close": DESKTOP,
  "stream.input": DESKTOP,
  "stream.keyframe": DESKTOP,
  "stream.open": DESKTOP,
  "stream.params": DESKTOP,
  "update.apply": UPDATE,
  "updates.apply": because("install the new version"),
  "updates.check": UPDATES,
  "updates.get": UPDATES,
  "updates.wait": because("change how long it waits before new versions"),
  "update.check": UPDATE,
  // A re-read answers the reading the demo holds (a scenario's turns move it). The app asks on
  // every screen change, so this is answered quietly like `usage.get`: a toast about the demo's own
  // numbers sat over six to sixteen seconds of every film. A reading is always held (`demoUsage`).
  "usage.refresh": {
    tier: "A",
    run: (c) => { const u = m(c).numbers?.usage; if (u) c.reply({ t: "usage.status", usage: u }); },
  },
} satisfies HandlerTable;

