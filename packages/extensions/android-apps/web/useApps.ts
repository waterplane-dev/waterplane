/**
 * Everything the Android apps screens read, once: the list, an app's page, the launcher's count, the line on a
 * finished build and the one in Downloads all call this, so no two of them can say different things about an app.
 */
import { useEffect, useMemo } from "react";
import { deviceId, phoneDownloads, useBuildRuns, useConnStatus, useInstallAllow, useInstallCaps, usePullRecords, useStore, type InstallCaps } from "@waterplane/sdk";
import { useNow } from "@waterplane/kit";
import { NO_INSTALL, type BuildRun } from "@waterplane/shared";
import { appList, attemptsHere, nameFamilies, phoneStop, type AppRecord, type AppRow, type Attempt, type PhoneStop } from "./appList.ts";
import { busyOf, type Busy } from "./appFlow.ts";
import { builds, wants } from "./appRun.ts";
import { refreshSources, sources } from "./installedNow.ts";
import { facts, installLog } from "./state.ts";
import type { InstallLogEntry } from "../shared/wire.mts";

export interface Apps {
  rows: AppRow[];
  /** Has the desktop ever said what its repos build? */
  told: boolean;
  /** null = the phone has not answered yet. */
  caps: InstallCaps | null;
  stop: PhoneStop;
  allow: readonly string[];
  log: readonly InstallLogEntry[];
  me: string;
  tries: Attempt[];
  runs: BuildRun[];
  fams: ReadonlyMap<string, string>;
  busy(row: AppRow): Busy | null;
}

export function useApps(): Apps {
  const records = usePullRecords();
  const { caps } = useInstallCaps();
  const allow = useInstallAllow();
  const log = useStore(installLog).doc.entries;
  const told = useStore(facts).apps;
  const here = useStore(sources);
  const phoneOn = phoneDownloads.use();
  const runs = useBuildRuns();
  const wanted = useStore(wants);
  const building = useStore(builds);
  const online = useConnStatus() === "open";
  useEffect(() => { refreshSources(records); }, []); // eslint-disable-line react-hooks/exhaustive-deps -- on arrival; every later change is the boot's (`appRun.ts`)
  const me = deviceId();
  const known = caps ?? NO_INSTALL;
  // A build's bar moves with the clock; a download's with its record, and one that stands still is noticed by the clock too.
  const now = useNow(building.size || wanted.size ? 1000 : 30_000);
  const minute = Math.floor(now / 30_000);
  const rows = useMemo(() => appList({ facts: told, records, log, me, allow, caps: known, sources: here, phoneOn, now: Date.now() }), [told, records, log, me, allow, known, here, phoneOn, minute]); // eslint-disable-line react-hooks/exhaustive-deps -- `minute` is the clock at the pace the list needs
  const fams = useMemo(() => nameFamilies(log, records), [log, records]);
  const tries = useMemo(() => attemptsHere(log, records, me), [log, records, me]);
  const busy = (row: AppRow): Busy | null => {
    const want = wanted.get(row.key);
    const rec: AppRecord | undefined = want && records.find((r) => r.item.id === want.recId);
    return want?.error ? null : busyOf({ row, want, build: building.get(row.key), rec, runs, online, now });
  };
  return { rows, told: told !== null, caps, stop: phoneStop(rows, { caps: known, phoneOn }), allow, log, me, tries, runs, fams, busy };
}
