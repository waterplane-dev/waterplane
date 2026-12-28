/** `sdk/demoPlugin.ts` in a page that carries no demo: an extension's fixture is taken and dropped, so nothing on the screen can come from one. */
import { isDemo } from "./demoMode.ts";
type Real = typeof import("../../sdk/demoPlugin.ts");
export type { DemoPlugin } from "../../sdk/demoPlugin.ts";
export { isDemo };

export const registerDemoPlugin: Real["registerDemoPlugin"] = () => {};
export const demoPluginPushes: Real["demoPluginPushes"] = () => [];
export const demoPluginsOn: Real["demoPluginsOn"] = () => false;
export const demoPluginReplay: Real["demoPluginReplay"] = () => [];
export const demoPluginCall: Real["demoPluginCall"] = () => undefined;
