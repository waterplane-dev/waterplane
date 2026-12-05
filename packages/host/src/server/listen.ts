/**
 * The listen step of `main()`: one HTTP server per bind address, each with the
 * same WebSocket wiring, plus the LAN TLS door and the late-tailnet-IP watch.
 * A factory file: nothing runs at import. `main()` still calls
 * `assertCtxComplete(ctx)` BEFORE `listenAll` — the seal comes before the first listen.
 */
import { createServer, type RequestListener } from "node:http";
import { WebSocketServer } from "ws";
import { env } from "../env.js";
import { selectWsProtocol } from "../auth.js";
import { watchTailnetIp, adoptLateTailnet, tailscaleIp, learnFrontDoors, setBoundTailnetIp } from "../net.js";
import { addedBinds } from "../bindguard.js";
import { startLanTls, type LanTlsServer } from "../lantls.js";
import { setPeerSelfAddr } from "../peers/routes.js";
import { WS_MAX_PAYLOAD } from "./wsops.js";
import type { BindResolution, OriginArming, WelcomeNet } from "./bind.js";

export function listenAll(a: {
  port: number; doctor: boolean; ip: string | null; bind: BindResolution; arming: OriginArming;
  handler: RequestListener;
  listenWithRetry: (s: ReturnType<typeof createServer>, host: string, port: number) => void;
  wireWsConnections: (wss: WebSocketServer, welcome: WelcomeNet) => void;
}): void {
  const { port, bind, arming, handler, listenWithRetry } = a;
  const { hostEnv, allowPublic, boundLan, lanTls } = bind;
  let binds = bind.binds;
  const attachWs = (server: ReturnType<typeof createServer> | LanTlsServer) => {
    // permessage-deflate: the socket carries base64'd PTY output, and a claude
    // TUI repaint is tens of KB of highly repetitive ANSI — the single largest
    // continuous byte stream in the app, previously sent raw AND inflated ~33%
    // by the base64 framing. Context takeover (the default) is the point: the
    // deflate window carries across frames, so the Nth repaint of the same
    // screen costs almost nothing. Costs a few hundred KB of memory per socket,
    // which is nothing for the handful of tabs this daemon serves.
    // WATERPLANE_WS_COMPRESS=0 turns it off.
    const wss = new WebSocketServer({
      server, maxPayload: WS_MAX_PAYLOAD, // 16 MiB, not ws's 100 MiB default — why in wsops.ts
      path: "/ws", verifyClient: ({ req }, ok) => void (learnFrontDoors(req.socket.remoteAddress, req.headers, port) ?? Promise.resolve()).then(() => ok(true)), // waits only for a front door newer than the last reading; the verdict is wsops'
      handleProtocols: selectWsProtocol, // token rides as `waterplane-tok.<tok>`; only the base protocol is echoed
      perMessageDeflate: env("WS_COMPRESS") === "0" ? false : {
        threshold: 256,
        zlibDeflateOptions: { level: 6, memLevel: 8 },
        concurrencyLimit: 10,
      },
    });
    a.wireWsConnections(wss, arming.welcomeNet);
    return wss;
  };
  for (const host of binds) {
    const httpServer = createServer(handler);
    attachWs(httpServer);
    listenWithRetry(httpServer, host, port);
  }
  if (lanTls) startLanTls(lanTls, handler, attachWs); // the same handler and socket wiring, encrypted; never fatal
  // No Tailscale IP at boot is not final (CLI slow, WSL interop off, tailscaled starting): ask again and bind it when it answers (net.ts).
  if (!a.ip && !a.doctor) watchTailnetIp(tailscaleIp, (found) => adoptLateTailnet(found, {
    setBoundTailnetIp,
    remember: (f) => { arming.welcomeNet.ip = f; arming.setIp(f); },
    configureOrigins: async () => { if (!(await arming.learnNames())) arming.watchMagicDns(); },
    plan: (f) => { const added = addedBinds(binds, { hostEnv, ip: f, allowPublic, lanIps: boundLan }); binds = [...binds, ...added]; return { added, bound: binds.includes(f) }; },
    setPeerSelfAddr, port,
  }), (host) => { const s = createServer(handler); attachWs(s); listenWithRetry(s, host, port); });
}
