/**
 * The doctor and boot-preflight halves of `main()`. A factory file: nothing
 * runs at import. `npm run doctor` reports, never binds, and EXITS.
 */
import { env } from "../env.js";
import { logTag } from "@waterplane/shared";
import { printBootSummary, printReport, reportJson, runChecks } from "../doctor.js";

export type DoctorInput = Parameters<typeof runChecks>[0];
const DOCTOR_DEADLINE_MS = 90_000;

/** A hard ceiling on the whole report: every check has its own timeout, and this is the one that holds when one of them does not. */
export function armDoctorDeadline(): void {
  setTimeout(() => {
    console.error(`${logTag} doctor did not finish within ${DOCTOR_DEADLINE_MS / 1000}s — exiting.`);
    process.exit(2);
  }, DOCTOR_DEADLINE_MS).unref();
}

/** `npm run doctor`: report, never bind, and EXIT (1 on a failed check) — this module's timers and sockets would keep every PTY they own alive for ever. */
export async function reportAndExit(input: DoctorInput): Promise<never> {
  const checks = await runChecks(input);
  if (process.argv.includes("--json")) process.stdout.write(reportJson(checks) + "\n");
  else printReport(checks);
  process.exit(checks.some((c) => c.status === "fail") ? 1 : 0);
}

/**
 * Preflight, after we're listening and never blocking it: most first-run
 * breakage (logged-out claude, no tailnet, no node-pty) is otherwise silent.
 * WATERPLANE_PREFLIGHT=0 turns it off — the e2e scripts set that, since they drive a
 * stub binary and assert on host output.
 */
export function bootPreflight(input: DoctorInput): void {
  if (env("PREFLIGHT") !== "0") {
    // Port skipped (we just bound it), and so is the self-update request.
    void runChecks(input, true, true).then(printBootSummary).catch(() => { /* preflight must never break boot */ });
  }
}
