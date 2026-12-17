/** Shared helpers of the workspace tests (a helper copied four times drifts: it lives here once). */
import { execFileSync } from "node:child_process";
import { mkdtempSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** A fresh real-pathed temp root. */
export const root = () => realpathSync(mkdtempSync(join(tmpdir(), "waterplane-ws-")));
/** `git <args>` in `cwd`, trimmed. */
export const git = (cwd, ...a) => execFileSync("git", a, { cwd, encoding: "utf8" }).trim();
/** A fixed clock for slugs and commit subjects. */
export const D = new Date(2026, 11, 17, 9, 5);
/** Run `fn` with `WATERPLANE_WORKSPACE_DIR` set (or unset when `v` is undefined), then put it back. */
export const withKnob = async (v, fn) => {
  const was = process.env.WATERPLANE_WORKSPACE_DIR;
  if (v === undefined) delete process.env.WATERPLANE_WORKSPACE_DIR; else process.env.WATERPLANE_WORKSPACE_DIR = v;
  try { return await fn(); } finally { if (was === undefined) delete process.env.WATERPLANE_WORKSPACE_DIR; else process.env.WATERPLANE_WORKSPACE_DIR = was; }
};
