/**
 * Which backend a workspace session starts on when none was named (R-workspaces-007): claude when
 * signed in, claude-local when signed OUT and Ollama has a model that FITS the memory budget (a loaded
 * one first, else the smallest), else claude; an explicit choice always wins, a failed or slow
 * reading never picks local, and the gate that says whose start this is stays narrow.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  chooseWorkspaceLaunch, choosesWorkspaceBackend, LOCAL_MODEL_BUDGET_BYTES, LOCAL_MODEL_HEADROOM, pickLocalModel, workspaceLaunch,
} from "../dist/workspacebackend.js";

const GB = 1e9;
const m = (id, gb, loaded = false) => ({ id, sizeBytes: gb === null ? null : gb * GB, loaded });
const models = [m("qwen3:8b", 5), m("llama3:8b", 4.7)];

test("R-workspaces-007, R-workspaces-011: signed in -> claude; signed out + a fitting model -> claude-local; signed out, no ollama -> claude", () => {
  assert.deepEqual(chooseWorkspaceLaunch({}, { signedIn: "in", localModels: models }), {});
  assert.deepEqual(chooseWorkspaceLaunch({ effort: "low" }, { signedIn: "out", localModels: models }), { effort: "low", backend: "claude-local", model: "llama3:8b" });
  assert.deepEqual(chooseWorkspaceLaunch({}, { signedIn: "out", localModels: [] }), {});
  assert.deepEqual(chooseWorkspaceLaunch({}, { signedIn: null, localModels: models }), {}, "unreadable is never a reason to leave claude");
});

test("R-workspaces-007, R-workspaces-011: the local model respects the memory budget: loaded first, else smallest, never by list order, never unknown", () => {
  const limit = LOCAL_MODEL_BUDGET_BYTES / LOCAL_MODEL_HEADROOM / GB; // the largest weight that fits
  assert.equal(pickLocalModel([m("big:70b", 40), m("small:3b", 2), m("mid:8b", 5)]), "small:3b", "smallest that fits, not the first listed");
  assert.equal(pickLocalModel([m("small:3b", 2), m("mid:8b", 5, true)]), "mid:8b", "an already-loaded model that fits wins");
  assert.equal(pickLocalModel([m("big:70b", 40, true), m("small:3b", 2)]), "small:3b", "loaded but too big is not chosen");
  assert.equal(pickLocalModel([m("big:70b", 40), m("huge:120b", 70)]), null, "nothing fits: stay on claude, never pull");
  assert.equal(pickLocalModel([m("nosize", null)]), null, "an unknown size is never assumed to fit");
  assert.equal(pickLocalModel([m("edge", limit)]), "edge");
  assert.equal(pickLocalModel([m("over", limit + 0.5)]), null);
  assert.deepEqual(chooseWorkspaceLaunch({}, { signedIn: "out", localModels: [m("big:70b", 40)] }), {});
});

test("R-workspaces-007, R-workspaces-011: an explicit backend wins, and is not even probed", async () => {
  let probed = false;
  const deps = { signIn: async () => { probed = true; return "out"; }, models: async () => models };
  assert.deepEqual(await workspaceLaunch({ backend: "claude" }, "claude", deps), { backend: "claude" });
  assert.equal(probed, false);
  assert.deepEqual(await workspaceLaunch({}, "claude", deps), { backend: "claude-local", model: "llama3:8b" });
});

test("R-workspaces-007: a throwing probe or model list degrades to claude", async () => {
  assert.deepEqual(await workspaceLaunch({}, "claude", { signIn: async () => { throw new Error("x"); } }), {});
  assert.deepEqual(await workspaceLaunch({}, "claude", { signIn: async () => "out", models: async () => { throw new Error("down"); } }), {});
  assert.deepEqual(await workspaceLaunch({}, "claude", { signIn: async () => "in", models: async () => models }), {});
});

test("R-workspaces-007: a probe that never answers does not hold the session create: claude after the deadline", async () => {
  const t0 = Date.now();
  const r = await workspaceLaunch({ effort: "low" }, "claude", { signIn: () => new Promise(() => {}), models: async () => models, deadlineMs: 40 });
  assert.deepEqual(r, { effort: "low" });
  assert.ok(Date.now() - t0 < 1000);
});

test("R-workspaces-007, R-workspaces-011: only a person's fresh start in a workspace gets the default backend", () => {
  const fresh = {};
  assert.equal(choosesWorkspaceBackend(true, undefined, fresh), true);
  assert.equal(choosesWorkspaceBackend(true, { effort: "low" }, fresh), true);
  assert.equal(choosesWorkspaceBackend(false, undefined, fresh), false, "a repo session keeps claude");
  assert.equal(choosesWorkspaceBackend(true, { backend: "claude" }, fresh), false, "a named backend wins");
  for (const k of ["resumeMode", "resume", "resumeSessionId"]) {
    assert.equal(choosesWorkspaceBackend(true, undefined, { [k]: k === "resume" ? true : "x" }), false, `${k} belongs to the conversation's own backend`);
  }
});
