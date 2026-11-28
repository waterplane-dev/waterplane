/**
 * The date pattern the pure modules here (`when.ts`, `usageCut.ts`,
 * `agentSeriesPlot.ts`) answer with: the one the phone's store set in
 * `@waterplane/shared`. They run under `node --test` and cannot import the SDK;
 * a test pins the pattern with `setDatePattern`.
 */
export { datePattern as datePat } from "@waterplane/shared";
