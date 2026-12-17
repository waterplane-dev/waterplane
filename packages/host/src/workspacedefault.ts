/**
 * The first-run default workspace (R-workspaces-001): somewhere to start without cloning anything.
 *
 * Created ONCE, ever, and remembered in `DEFAULT_WORKSPACE_FILE`: a person who renamed, moved or
 * deleted it (or made workspaces of their own) never gets an empty `Workspace` back on a restart.
 * Never a reason for the daemon to fail to boot; `WORKSPACE_DEFAULT=0` switches it off (the e2e suite
 * does).
 */
import { existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { BRAND } from "@waterplane/shared";
import { env, envBool, STATE_DIR } from "./env.js";
import { writeJsonAtomic } from "./jsonstore.js";
import { inRoots, rootsOf } from "./paths.js";
import { discoverTargets } from "./repos.js";
import { DEFAULT_WORKSPACE_FILE, DEFAULT_WORKSPACE_NAME, isWorkspace } from "./workspace.js";
import { createWorkspace } from "./workspacemake.js";

/** A folder that exists and holds anything (hidden entries count). */
const nonEmpty = (dir: string): boolean => {
  try { return readdirSync(dir).length > 0; } catch { return false; }
};

/** The folder the default workspace goes in, or why not. The knob must resolve inside a root. */
export function defaultWorkspaceDir(root: string): { dir: string } | { error: string } {
  const first = rootsOf(root)[0];
  if (!first) return { error: "No root to put a workspace in." };
  const want = env("WORKSPACE_DIR")?.trim();
  if (want) {
    const p = want.startsWith("~/") ? join(process.env.HOME ?? "", want.slice(2)) : want;
    const dir = inRoots(root, p);
    if (!dir) return { error: `WORKSPACE_DIR is outside the folders ${BRAND.slug} works in, so it is ignored.` };
    return { dir };
  }
  return { dir: join(first, DEFAULT_WORKSPACE_NAME) };
}

/**
 * The default workspace: a marked folder named by the knob (or `<first root>/Workspace`) is left alone;
 * an unmarked non-empty one is never overwritten — the next free name (`Workspace-2`, `-3`) is used
 * instead. A knob that names a non-empty unmarked folder is NOT redirected (the person asked for that
 * one): it is refused in words. Idempotent: a second call finds the marked folder and returns it.
 * "Once, ever" is `startDefaultWorkspace`'s memory, not this function's.
 */
export async function ensureDefaultWorkspace(root: string): Promise<{ path: string; created: boolean } | { error: string }> {
  const d = defaultWorkspaceDir(root);
  if ("error" in d) return d;
  if (isWorkspace(d.dir)) return { path: d.dir, created: false };
  const knob = !!env("WORKSPACE_DIR")?.trim();
  let dir = d.dir;
  if (nonEmpty(dir) || (existsSync(dir) && !statSync(dir).isDirectory())) {
    if (knob) return { error: `WORKSPACE_DIR names a folder that already holds files and is not a workspace; ${BRAND.slug} will not overwrite it.` };
    for (let n = 2; ; n++) {
      dir = `${d.dir}-${n}`;
      if (isWorkspace(dir)) return { path: dir, created: false };
      if (!existsSync(dir) || !nonEmpty(dir)) break;
      if (n > 99) return { error: "No free Workspace folder name." };
    }
  }
  const r = await createWorkspace(root, dir, { git: "local", name: DEFAULT_WORKSPACE_NAME });
  return "error" in r ? r : { path: r.path, created: true };
}

/** First-run hook (`server/firstapp.ts`): see the file header. `doneFile` is replaceable for a test. */
export async function startDefaultWorkspace(root: string, doneFile = join(STATE_DIR, DEFAULT_WORKSPACE_FILE)): Promise<void> {
  if (!envBool("WORKSPACE_DEFAULT", true)) return;
  if (existsSync(doneFile)) return;
  try {
    const own = (await discoverTargets(root)).some((t) => t.kind === "workspace");
    const r = own ? null : await ensureDefaultWorkspace(root);
    if (r && "error" in r) { console.warn(`workspace: ${r.error}`); return; }
    if (r?.created) console.log(`workspace: created ${r.path}`);
    writeJsonAtomic(doneFile, { v: 1, at: new Date().toISOString(), path: r?.path ?? null }, { newline: true });
  } catch (err) {
    console.warn(`workspace: ${String(err)}`);
  }
}
