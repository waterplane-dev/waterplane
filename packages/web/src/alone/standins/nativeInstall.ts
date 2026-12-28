/** `nativeInstall.ts` in a page that installs nothing: the answers a browser gets, with no way to the shell's installer plugin left in the bundle. */
import { NO_INSTALL } from "../../installPolicy.ts";
type Real = typeof import("../../nativeInstall.ts");

const CANNOT = "this app cannot install apps";
export const nativeInstallSupported: Real["nativeInstallSupported"] = () => false;
export const installStatus: Real["installStatus"] = async () => ({ caps: NO_INSTALL, allow: [], cleanup: null });
export const installSources: Real["installSources"] = async () => null;
export const openInstallSettings: Real["openInstallSettings"] = async () => { throw new Error(CANNOT); };
export const pushInstallAllow: Real["pushInstallAllow"] = async () => {};
export const setCleanAfterInstall: Real["setCleanAfterInstall"] = async () => { throw new Error(CANNOT); };
export const nativeInstall: Real["nativeInstall"] = async () => { throw new Error(CANNOT); };
export const readInstallAllow: Real["readInstallAllow"] = () => [];
export const writeInstallAllow: Real["writeInstallAllow"] = () => {};
export const onInstallAllowChange: Real["onInstallAllowChange"] = () => () => {};
export const syncInstallAllow: Real["syncInstallAllow"] = () => {};
