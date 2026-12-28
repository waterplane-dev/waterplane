/** `demo/transport.ts` in a page that carries no demo: `ws.ts` gets null and dials the real socket. The rest is never called, and says so if it is. */
import { DEMO_WS_URL } from "./demoMode.ts";
type Real = typeof import("../../demo/transport.ts");
export { DEMO_WS_URL };

const none = (): never => { throw new Error("there is no demo in this app"); };
export const OFF_DEVICE: Real["OFF_DEVICE"] = "there is no demo in this app" as Real["OFF_DEVICE"];
export const routeOf: Real["routeOf"] = none;
export const toDemoRequest: Real["toDemoRequest"] = none;
export const DemoSocket = none as unknown as Real["DemoSocket"];
export const shiftDate: Real["shiftDate"] = none;
export const createDemoTransport: Real["createDemoTransport"] = none;
export const demoTransport: Real["demoTransport"] = () => null;
export const installDemoTransport: Real["installDemoTransport"] = () => false;
