/** `demo/mode.ts` in a page that carries no demo: never asked for, never running, and nothing can start it. */
type Real = typeof import("../../demo/mode.ts");
export type { Reloader } from "../../demo/mode.ts";

export const DEMO_PARAM: Real["DEMO_PARAM"] = "demo";
export const DEMO_WS_URL: Real["DEMO_WS_URL"] = "ws://demo.invalid/ws";
export const demoScenarioId: Real["demoScenarioId"] = () => null;
export const isDemo: Real["isDemo"] = () => false;
export const demoActiveId: Real["demoActiveId"] = () => null;
export const demoProblem: Real["demoProblem"] = () => null;
export const setDemoActive: Real["setDemoActive"] = () => {};
export const enterDemo: Real["enterDemo"] = () => {};
export const exitDemo: Real["exitDemo"] = () => {};
export const reloadAt: Real["reloadAt"] = () => {};
export const urlWithDemo: Real["urlWithDemo"] = (href) => href;
