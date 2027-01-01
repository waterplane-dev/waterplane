/** The local models over time, on the Local models screen and on This desktop (R-local-models-008): the desktop's record, which `useDeskHistory` has read. */
import { api } from "../../api";
import type { DeskHistoryData } from "./DeskHistory";
import { LocalModelsCharts } from "./LocalModelsCharts";

/** `led`: the desktop's own charts stand above, with the bar of spans for all of them. */
export function LocalModelsHistory({ data, led }: { data: DeskHistoryData; led: boolean }) {
  return <LocalModelsCharts read={api.hostMachine} shared={{ view: data.view, history: data.machine, led }} />;
}
