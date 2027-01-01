# Security Policy

waterplane lets a phone drive the real `claude` CLI, and shell commands, on your desktop. This
page says how to report a problem, where the security boundary is, what counts as a vulnerability,
and what each protection does and does not stop.

## Supported versions

This is a small open-source project with no release branches. Only the latest commit on `main` is
supported. Before reporting, check whether the problem is already fixed there.

## Reporting a vulnerability

Report privately, not in a public issue. Open a
[GitHub private security advisory](../../security/advisories/new) for this repository. That gives us
a private channel to discuss and fix the issue before any public disclosure.

Include the affected file(s) or commit, steps to reproduce, and what you expected instead. A
proof of concept helps but is not required.

### What to expect

One person maintains this, unpaid, alongside other work. There is **no bug bounty**.

- Acknowledgment: usually within a few days.
- Triage (in scope or not, and how serious): usually within a week.
- Fix: depends on severity and availability. Days for something serious and clearly in scope,
  longer for lower severity. You will be kept posted rather than left in silence.

If you hear nothing after a reasonable wait, a follow-up comment on the advisory is fine.

### How a report is handled

1. The report stays in the private advisory while it is confirmed and triaged.
2. The fix is made and tested, and goes out in a release.
3. The advisory is published, and the release's `CHANGELOG.md` entry names the fix under
   **Security:**, with the CVE or GHSA id when there is one.
4. Reporters are credited by name in the advisory and the changelog, unless they ask to stay
   anonymous.

The [assurance case](docs/notes/assurance-case.md) argues why these properties hold. To check a
download yourself, see [Verify a download by hand](docs/install.md#verify-a-download-by-hand).

## The boundary, in plain words

The daemon spawns the real `claude` CLI (and, for the build feature, shell commands you configured) in a
PTY, a pseudo-terminal. That process can read, write and run anything the account running it can. **The
security boundary is who can reach the daemon at all. It is not a sandbox around what a connected,
authorized caller can do once inside.**

- By default the host binds only **loopback** and the machine's **Tailscale IP**. Reaching it normally
  means being on the same tailnet, so Tailscale's device authentication is the real gate.
- On Windows the host runs inside WSL2 with mirrored networking. Its loopback is shared with Windows, so
  "loopback" there means any process on the Windows machine, the same local-machine boundary as on a
  Mac. The `Origin`/`Host` checks still apply to browsers on it.
- **Loopback is trusted for the whole machine, not for one account.** A loopback caller is asked for
  no token, and TCP loopback does not know which user is calling. On a machine several people log in to
  (a shared server, a VS Code Remote SSH box), any of them can connect and run commands as the account
  the host runs under. Run the host only on a machine whose every account you trust.
- Never bind a public interface. `WATERPLANE_ALLOW_PUBLIC=1` adds LAN interfaces behind a password gate
  (below) and is an explicit opt-in. A browser on the LAN speaks plain HTTP, which has no defence against
  a man in the middle: if that network is not trusted, do not enable it. The Android app instead
  reaches the desktop on the encrypted LAN port with a pinned key (see LAN TLS and the pin).

### In scope

Bugs that let someone who should **not** be able to reach or drive the daemon do so anyway:

- Auth bypass: reaching a gated (LAN or `gateTailscale`) daemon without a valid password or token, or
  forging, replaying or extending a token.
- Cross-origin or DNS-rebinding attacks that let a malicious web page drive the API or WebSocket from a
  browser already on the trusted network.
- Path traversal in the file and git endpoints (`packages/host/src/files.ts`,
  `packages/host/src/git.ts`) that reaches outside the intended repo root.
- Injection (shell, argument or otherwise) reachable from network input rather than from the operator's
  own configured commands.
- Anything that lets a LAN-classified caller manage auth (set or clear the password, toggle
  `gateTailscale`). That is meant to be impossible.
- Secrets (VAPID keys, the password hash, tokens, `<state dir>/*.json`) leaking to a caller who should
  not read them.

### Out of scope

- **Anything an authorized, already-connected caller can do.** A trusted device can drive `claude` and
  run configured build commands, and both execute arbitrary code by design. Such a caller can read and
  write files in scanned repos, run git including `push`, run saved build commands
  (`packages/host/src/builds.ts`) and, through `claude`, read the screen, use the clipboard or run
  anything the desktop user could. None of that is a vulnerability.
- **Exposing the daemon to an untrusted network** with `WATERPLANE_ALLOW_PUBLIC=1` or by binding
  `WATERPLANE_HOST` to a public interface. These are explicit opt-ins with a loud warning in the README;
  a stranger reaching the daemon after that is expected behavior.
- Denial of service from a caller who is already authorized (spamming sessions, filling disk with
  uploads). File it as a regular issue or PR if you have a fix.
- Vulnerabilities in the `claude` CLI, Tailscale or other third-party software this project invokes but
  does not ship. Report those upstream.
- Anything that needs physical access to an already-unlocked machine running the daemon.
- **A paired host is fully trusted by the Android shell.** The app's UI updates over the air from the
  host it is paired with (`packages/web/src/webUpdate.ts`). Bundles are signed with a per-desktop key the
  phone pins over a protected route. That stops a relay on the network, never the desktop itself: a host
  you pair with can ship JS that runs with the shell's native plugins. Pair only with desktops you
  control.

If you are unsure whether something is in scope, report it privately anyway. A false positive costs a
few minutes; a missed real bug costs far more.

## How access is controlled

### Network and password gate

- `WATERPLANE_ALLOW_PUBLIC=1` also binds LAN interfaces. Connections classified `lan` (`peerKind` in
  `packages/host/src/net.ts`) must then authenticate with a password (`packages/host/src/auth.ts`),
  scrypt-hashed in `<state dir>/auth.json`. With no password set, LAN callers are refused outright
  ("deny until set"). The optional `gateTailscale` toggle extends the requirement to Tailscale peers.
  Loopback is always trusted and can never be gated.
- **`WATERPLANE_ALLOW_PUBLIC=1` is strongly discouraged.** Tailscale is the boundary this daemon is
  built around; the LAN mode trades it for one shared password in front of a process that runs
  arbitrary code, on a network full of other people's devices, over plain HTTP unless the pinned LAN
  TLS is in use. Use it only on a home network you control, with a long random password, and prefer
  Tailscale. It is an escape hatch, not a primary route.
- LAN login is hardened, not made safe: `POST /api/auth/login` is rate-limited per source address and
  across all sources of one kind that must present the password, and `packages/host/src/loginguard.ts` counts
  wrong passwords per source: 3 free typos, then a doubling wait (2 s up to about a minute), and 10 wrong in a row lock that source
  for 15 min. The verdict is re-read after the request body arrives, so parked requests cannot all
  get a guess. It applies to LAN callers and to Tailscale callers whenever the gate demands a
  password from them (the Tailscale gate toggle, or a paired passive device). Loopback, and
  Tailscale while ungated, are never delayed or locked and never share the all-sources bucket. That
  bucket is kept per kind: a LAN flood cannot spend a gated Tailscale sign-in, nor the reverse, and
  neither can lock the owner out of the loopback path. Each wait and
  lockout logs a line, and `GET /api/auth/status` shows a trusted caller the counts (locked, waiting,
  failures in 12 h; no addresses). The state is in memory: a restart forgets it. A
  passer-by who can guess the password still gets in; the guard only slows guessing.
- An unreadable `auth.json` is moved aside and treated as "no password", still deny-until-set for LAN.
  If its bytes may have held `gateTailscale`, Tailscale stays gated until the password is set again
  from loopback. A corrupt file never opens the gate.
- Password management (`auth.set`, `auth.clear`, `gateTailscale`) is accepted only from an
  already-trusted connection (loopback or Tailscale). A LAN caller, even one who knows the password,
  can authenticate with it but never set or change it.
- **A tailnet address is trusted by the door, not by itself.** A peer is `tailscale` only when its
  source is 100.64/10 AND the socket arrived on the Tailscale IP the daemon bound (`doorKind` in
  `net.ts`). The same source on the Wi-Fi door is `lan`: a device can give itself any address, and on a
  host without Tailscale routing its replies would reach it anyway. The daemon's own Tailscale IP is
  the one `tailscale ip -4` reports and that sits on an interface; a 100.64/10 interface with no
  tailscaled behind it (carrier-grade NAT, NetBird, campus networks) is never trusted or bound: the
  host stays on loopback and the doctor's `reachable` row says why. A raw TCP `tailscale serve`
  forward to the daemon is not a front door (every caller looks local); the boot log warns about one.
- **Funnel is never trusted.** A loopback request carrying `Tailscale-Funnel-Request` (added by
  `tailscale funnel`, from the public internet) is classed `public` (`requestPeerKind` in `net.ts`,
  used by the token gate, the host-management routes and `/api/peer*`). It always needs a token and
  can never manage auth or mint pairing codes.
- Behind `tailscale serve` every socket is loopback and carries a proxy header. The gate classes such
  a request as a Tailscale peer, so it applies to the https address too, and the rate limiter
  (`ratelimit.ts`) keys on the client address serve writes into `X-Forwarded-For` (read only when the
  socket is loopback and a proxy header is present). `POST /api/auth/login` is rate-limited per
  address (429 with retry-after) before the password hash is checked.

### Device tokens

Every token belongs to one row of the paired-device ledger, `<state dir>/devices.json` (mode 0600).
A token is 32 random bytes, base64url, returned once and stored **only as its sha256**, compared in
constant time. Tokens survive a host restart. No token is valid while no password is set.

- Revoking a row (`POST /api/devices/revoke`, authenticated) kills its token at once and closes that
  device's sockets: close frame first, teardown after one second whatever the peer does, and a frame
  arriving meanwhile is dropped (`socketAuthorized`, asked for every frame). Setting, changing or
  clearing the password drops every row.
- A browser gets a token from `POST /api/auth/login` as an httpOnly, `SameSite=Lax` cookie with no
  `Domain`, so it goes to that exact name or address only (on every port of it). The Android shell, whose
  cross-site cookie is withheld, mints one with `POST /api/auth/token`, **only from a caller that is
  already trusted**: loopback, or a Tailscale peer holding a valid token when that path is gated;
  never LAN or Funnel, even with a token, and never while no password is set. It sends the token as
  `Authorization: Bearer <tok>` on HTTP and as the WebSocket subprotocol `waterplane-tok.<tok>` on the
  upgrade. The host echoes only the base protocol, never the token.
- The page keeps its tokens in the app's private localStorage. The APK's background link keeps a
  second copy of each gated desktop's token so it can reconnect with the app swiped away: AES-256-GCM
  sealed under a non-exportable Android Keystore key (`ShellLinkTokens`), bound to that desktop's id
  and address, sent only to its saved tailnet address, and deleted when the desktop is removed, the
  token is refused or the link is switched off. **Residual:** the key needs no user authentication,
  because nobody is holding the phone when the service reconnects. It protects against a copied file,
  not against code running as this app. With *lock the desktop sign-ins* on (see The Android app) the
  link keeps no copy at rest.
- **The background relay (`POST /api/relay`, `server/bgrelay.ts`)** lets a sender with no page (the
  APK's link while the WebView is frozen, the PWA's service worker) hand the host one frame the
  phone's send queue built. It is not a second send path: the frame runs through the same router,
  ack ledger and `containRepoDir` as a socket's, on a stand-in socket that can receive nothing back
  (`wsRole` `relay`). It is behind the same origin and token gate as every `/api/*` route, and
  `relayRefusal` (shared) is the one accept rule: only a prompt that submits, an answer naming its
  question, a `backlog.add` or an op in `RELAY_OPS`, always with an ackId; never raw keys. Accepted
  ackIds are kept 24 h (the marks too are written to disk, so a restart keeps them) so a page re-send is re-acked, never retyped; ledger eviction takes ordinary records before a relay-kept one, and one device is bounded to 8 frames waiting and 120 starts per 10 min (429, nothing ran, the phone retries on its next connect). A passive (kids') token and an
  older host answer 403/404 and the relay stops for that link. **Service-worker token copy:** the
  PWA's worker keeps a second copy of the device token in the app's own IndexedDB (`relay` store) so
  it can send with no page; with *lock the desktop sign-ins* on it keeps none, and prompts wait for
  the app. **Residual:** like the localStorage copy, it protects against nothing running as this
  origin. **Send N:** prompts held by the "ask on reconnect" question are never sent by the relay on
  its own; the notification's *Send N* action releases exactly the rows it named, only still-queued
  rows with the same frames, and on Android asks for the phone's own unlock first (API 31+, not
  offered below). The desktop's `link.back` push carries only the host's name and how long it was
  down, and tells a phone with nothing queued only that the desktop is reachable.

### Pairing codes

(`packages/host/src/pair.ts`.) `POST /api/pair/mint` sits behind the normal gate and answers only a peer `auth.canManage` allows
(loopback, tailnet), never a LAN token. The 8-character code
lives 10 minutes and is kept in memory only as its sha256, so a restart invalidates every outstanding
one. So does a new or removed password, and the Tailscale gate going on: a code made while the desktop
was open to the tailnet does not work once it is locked. At most 5 are live. The first successful `POST /api/pair/redeem` spends it. That is the one
pre-auth route that can mint a device token, and it is rate-limited per remote IP (5, then one per
10 s), but only after the socket check below: a redeem on a socket the code may not cross has already
burned the code by then and is refused. Redeem mints a token only while a password is set; with none,
a redeemer that is not on loopback or the tailnet is refused `no-password` and the code stays unspent
(a passive code is refused unspent too). The LAN identity secret goes only to a loopback or Tailscale
redeemer that is not passive.

`GET /pair/<code>` (landing) and `/pair/<code>/apk` sit outside `/api/` and the token gate so a new
phone can load them. They reveal nothing about the desktop until the code checks out, carry
`no-store`, `X-Frame-Options: DENY`, a `default-src 'none'` CSP and `no-referrer`, and are not in
`OPAQUE_READ_ROUTES`.

### Pairing with no tailnet

(`pairpake.ts`, `shared/pake.ts`.) A phone pairs by CPace over ristretto255, keyed by the 8-character
code, on the plain port. The phone proves it knows the code first; the host answers with a sealed
reply (token, `hostId`, TLS pin, update key, LAN identity), and the seal authenticates the host.

- A relay gets one online guess per attempt. An impostor host answering `start` gets at most five, one
  per share it sends, which is all a phone will answer.
- A real host offers the five newest open codes and checks each confirm against all of them in
  constant time. With more than five open, an older code never pairs this way: its phone is told the
  desktop does not know that code and to show a new QR, which then works. The attempt counts as a miss
  against the five offered.
- A session lives 60 s and is deleted on its first `finish`. Ten wrong confirms close a code *for this
  pairing only*; it still redeems over the tailnet. So a device on the Wi-Fi can stop an encrypted
  pairing (as dropping packets does) but cannot burn a code meant for the tailnet.
- The desktop refuses with no password set.
- **What a pairing hands over goes by proof, not by what a desktop says.** A desktop states its id and its Wi-Fi
  address itself, so it can state another one's. A sign-in given at a saved desktop's Wi-Fi address lands on that
  entry with no question only if the reply holds the LAN secret this phone has for it. Another secret under the same
  id is a different desktop, and with none to compare the person is asked. The sign-in a re-pair ends is named by its
  hash, because a box opens for whoever made the code, and that need not be the desktop the sign-in is for. It ends
  when the new one is first used, so a no on the phone or a reply lost on the way signs nobody out.
- **A code never crosses a socket nobody verified and lives.** On a socket that is not loopback, the
  tailnet, `tailscale serve`, TLS at the browser certificate's name or TLS on a person's own CA-issued
  leaf (`WATERPLANE_TLS_CERT`; the self-signed leaf, which only the app can check, does not count),
  `/pair/<code>` and `/pair/<code>/apk` burn the code, before the rate limit, and show a page with
  no link and no APK. `POST /api/pair/redeem` burns it too, after the body is read and before the
  rate limit and any token, and refuses 403 `used` (pair by PAKE from the app); with no password set
  it is instead refused `no-password` and the code is not burned. A LAN-only desktop's screen shows the deep-link QR, which goes camera to app. A
  code already sent in the clear is dead on that phone.
- The link also carries a 128-bit commitment to the key and pin, which the seal must match.
  `waterplane pair` prints the update key's fingerprint beside the code.

**Residuals:** a person who accepts the question shown for an older desktop spends that code and token
in the clear (the app cannot tell an old desktop from someone blocking encrypted pairing). A relay can
fill the miss count and stop pairing. An app from before 2026-12-26 sends the old sign-in itself, sealed to whoever
made the code; a desktop from before then does not know the hash, so the old sign-in stays in its Paired devices until a
person ends it there. Whether every camera app opens the waterplane link is
unverified; the typed code runs the same protocol. The first APK install over the network is
unprotected.

**A phone with Tailscale off** reaches the desktop only on the Wi-Fi. An APK built before code pairing
stays on plain LAN with trust by name, except that an update key it already holds still refuses a
forged bundle. A current APK pairs by code, holds the pin and goes over TLS. A phone that never learned
a pin cannot tell a relay from the desktop on the first plain contact; pairing by code is the fix.
After a password change tokens rotate, so a LAN-only phone must pair again, and its gate says so rather
than asking for a password that cannot work there. On a shell that enforces pins, a page that knows
Tailscale is off sends no device token to a tailnet address, pinned or not, since only the Wi-Fi can
answer it. Until the shell's first network reading it holds the token back on those addresses and
learns no pin, for at most 8 seconds; a shell silent past that falls back to trust by name. The
background link is not covered on an unpinned row: it sends its token to the address it holds.

### Passive devices (a kids' phone)

Pairing can mark a device "passive": its ledger row stores `scope: "passive"` (rows without it are full
scope). The host holds such a token to a **default-deny allowlist** (`passive.ts`): `GET /api/health`,
`/api/webbundle[/file]`, `/api/theme`, `/api/passive/state`, and `GET /api/repos/<id>/artifact` only
for an APK in the auto-pull queue at that moment. Every other `/api/` route is refused (403), the
WebSocket is closed (4403), and `/api/auth/token` never mints it a full token. A passive pairing needs
a password and switches "gate Tailscale" on; while any passive row exists the gate cannot be switched
off, so the phone has no tokenless path on Tailscale or the LAN.

**Unlock.** A PIN (4 to 12 digits, scrypt-hashed in `<state dir>/passive-pin.json`, 0600) is set only
from a trusted caller that is not passive (`POST /api/auth/pin`). `POST /api/auth/unlock` checks it,
rate-limited per device (5, then one per minute), and lifts that one token to full scope for 30
minutes, held in host memory only. Expiry, "Lock now" (`POST /api/auth/lock`), a PIN change or a host
restart end it, and its sockets are closed.

**Auth material is the one part of full scope an unlock never grants through waterplane's own
routes**, because each piece would outlive the 30 minutes. An unlocked passive device cannot (see the limit below) mint a pairing code (`POST /api/pair/mint`; a
redeemed code is a permanent full token) or a device token, revoke a device, pair or unpair a peer
(`/api/peers` writes), read the LAN identity secret, set the password, the Tailscale gate or the
PIN, or change the code root (`POST /api/host/root`, which persists and restarts the host). Three places enforce it: `passiveNeverAllows` in `passive.ts` (checked in `server/http.ts` right
after the allowlist), the `/api/auth/token` and `/api/auth/pin` handlers' own scope checks, and the
WebSocket `auth.set`, `auth.clear` and `auth.gateTailscale` ops (`routes/system.ts`, by the socket's
device row). `packages/host/test/passiveroutes.test.mjs` fails on any `/api/(auth|pair|devices|lan|peers|peer)`
route literal in the host that nobody has classified for a passive device. A plugin call from a passive
device carries `scope: "passive"` (`PluginCaller`, plugin API 2.9), so a plugin that holds credentials
can refuse every method to it, unlocked or not. A plugin's pushes skip a passive
device's sockets (`pushToFullDevices`, `server/plugins.ts`), and a file a plugin offers
(`/api/plugin-file/`) is in `passiveNeverAllows`. Pairing never hands a passive device the LAN identity either (`redeemPair` in `pair.ts`,
the sealed reply in `pairpake.ts`), and the phone keeps none from a passive pairing (`storeSealed`). A
passive caller who knows the PASSWORD can still log in like any browser; the PIN model does not cover
that.

**The never-list covers the phone's own routes and socket ops, not what a session can run.** An
unlocked passive device holds the WebSocket and may `session.create` (a shell, or a claude session in
bypass mode), and nothing refuses it that. A command typed there runs as the desktop user and reaches
the host from loopback, where no token is asked and no device row exists, so `passiveNeverAllows`
never fires: it can `POST /api/pair/mint`, `POST /api/host/root`, read `/api/lan/identity`, or use
anything else on the desktop that answers a local program without a tap. **Treat a PIN unlock as code execution on the desktop
that does not end with the 30 minutes:** the relock closes the phone's sockets, not the sessions it
started, and a pairing code minted from one of them is a permanent full token. The list above is what an unlocked kid's phone cannot do through waterplane's own
interface; it is not a sandbox. Gating session ops for a passive row would end the unlock's purpose
(the owner using full waterplane on that phone), so the PIN, and who knows it, is the boundary.

### Browser origins

Network identity does not cover browsers: a WebSocket ignores the same-origin policy
(`packages/host/src/origin.ts`).

- Every `/api/*` request and WebSocket upgrade is checked on `Origin` and `Host` (against DNS
  rebinding), with `Sec-Fetch-Site` as the backstop for `Origin`-less cross-origin GETs. A missing
  `Origin` is allowed (curl, e2e, the hook sink).
- Only `http`/`https` origins naming this machine on a port it serves pass, plus one non-web origin,
  `capacitor://localhost`, the iOS shell's page (WKWebView cannot serve an app from `http`). Any other
  scheme is refused. The CORS header only ever reflects an origin that passed, never `*`.
- `*.ts.net` is accepted by suffix only while on a tailnet whose MagicDNS name could not be read, only
  for requests arriving through `tailscale serve`, and only when the Origin names the same host the
  request was sent to. The name is re-read until known. `*.local` is never a wildcard (only the
  machine's own mDNS name).
- **A name the local network answers for gets in without the trust of its address** (`unverifiedName`).
  Whoever controls DNS or mDNS there can serve a page under such a name, then either point the name at
  the desktop (rebinding, which shows only in `Host`) or call `127.0.0.1` from it (which shows only in
  `Origin`). So a loopback or Tailscale request whose `Host`, or whose `Origin` if it has one, is this
  machine's `.local` or short name or an `ALLOWED_HOSTS`/`ALLOWED_ORIGINS` name is peer kind `unknown`:
  it needs the LAN password or a device token, can never manage auth, pair or call a local-process
  route, and has login rate limits of its own. With no password set it is refused. Proxy headers never
  lift this, since a rebound page can send any of them. What keeps its trust:
  - IP addresses and `localhost` in `Host`, and the apps' own origins. As an `Origin` on a request sent
    elsewhere, a LAN address has no trust, and a Tailscale address or name has it only over Tailscale.
  - The machine's exact `*.ts.net` name over Tailscale, where the tailnet's own resolver answers. On
    loopback it counts only through a front door (`tailscale serve`), which shows as a port in `Host`
    that is not the daemon's: none, 80 or 443, a port `tailscale serve` hands to the daemon on (its config is
    read at start and again when an unknown port asks, at most every 10 seconds), or one listed for the
    name in `WATERPLANE_ALLOWED_ORIGINS`. Where the config cannot be read, any port counts. A front door on the daemon's own port number (`serve --https=8770` for a
    daemon on 8770) reads as a plain dial, so it is not advertised and the doctor says to move it.
  - A name whose `https` origin is listed in `WATERPLANE_ALLOWED_ORIGINS`, reached through the proxy that
    holds its certificate and never on the daemon's own plain port; a proxy that sends `Host` without its
    port is matched on any listed https port of the name. The listing is your word that nothing serves
    the name over plain http; the https listing never vouches for a plain-http `Origin` of the name.
- **A sign-in under such a name is short and counts on that route only** (`DeviceRow.under`). It ends 12
  hours after the password, on the host as in the browser, and closes its open sockets within a minute of
  that. Its token counts for a loopback or Tailscale request under such a name and nowhere else: not over
  the Wi-Fi door, not over Funnel, and it stands behind no read ticket. It is not bound to the one name.
- The residuals of that rule. The cookie of such a sign-in goes to whoever answers for the name, in that
  browser, until it ends: cookies know no port, and plain http can carry neither `Secure` nor a
  `__Host-` name. Password sign-ins over the Wi-Fi door keep 30 days, under a name too, as that door has
  no other way in; whoever answers for that name or address on another network is sent the cookie. A
  tailnet device that does not use MagicDNS takes `*.ts.net` from the network it is on. A browser whose
  plain http goes through a hostile proxy can be shown a page at any plain-http address. A client that
  clicks through a certificate warning has vouched for the name itself. A hand-made forward to the daemon
  on 80, 443 or a port `tailscale serve` also uses for it reads as that front door for a `*.ts.net` name, as
  does any other port while the serve config was never read, so on a machine with Tailscale off a hostile
  network could read through it; forward the daemon's own port number.
- The app's page names who may frame it: only itself (`frame-ancestors 'self'`,
  `SHELL_FRAME_POLICY` in `server/http.ts`). A framed page's requests carry the host's own origin, so
  the checks above cannot see a foreign page around it. Asked for on this machine under a loopback
  name, unproxied, it also admits VS Code's webviews (`vscode-webview: vscode-file:`), for the
  extension's app tab. Those two schemes are every extension's webview, not only ours; no website has
  them, and an installed extension already runs as you.
- Side-effecting endpoints must not be GET (`/api/host/screenshot` is POST for this). Exactly two
  read-only routes are exempt (`OPAQUE_READ_ROUTES`: artifact and inbox file, GET/HEAD only), because
  the APK loads them as `<img src>` or `<a download>`.
- Path guards in `files.ts`, `git.ts` and `scaffold.ts` are asserted by e2e. `scaffold.inRoot()`
  compares realpath-resolved paths (`/var` resolves to `/private/var`).

### Local-process-only routes

`POST /api/hook` (the sink the spawned `claude` posts lifecycle events to), `POST /api/plugin/<id>/hook`
and `POST /api/shell/open` answer only a process on this machine, whatever the other settings. The
socket peer must be loopback AND the request must carry no reverse-proxy header (`X-Forwarded-*`,
`Forwarded`, `X-Real-IP`, `Via`, `Tailscale-User-*`; one list, `localProcessRefusal` in `net.ts`).
Loopback alone is not enough, because behind `tailscale serve` every tailnet request arrives from
127.0.0.1. A loopback request whose `Host` names anything but this machine's loopback is treated as
proxied. A reverse proxy that forwards neither a proxy header nor the client `Host` is treated as
local, so front the daemon only with one that sets `X-Forwarded-For`.

What is sent to these routes holds prompts, so it never goes through an outgoing proxy: every `curl` the
daemon writes for a session passes `--noproxy '*'` (curl hands a request for 127.0.0.1 to `http_proxy` too).
With a proxy in the daemon's environment, the daemon and its sessions also get `127.0.0.1` and `localhost`
added to `NO_PROXY`, which keeps a local model's prompts on this machine.

`/api/agent/intents`, `/api/agent/backlog`, `/api/agent/followup` and `/api/agent/exposure[/triage]`
are for an agent in a driven repo (posting work for later, `agentintents.ts`; reading or marking a
crash or exposure finding, `agentexposure.ts`, where a mark needs a live session and never clears).
They answer only a loopback caller that is neither a browser (any `Origin` or `Sec-Fetch-Site` header
is refused, same-origin included) nor proxied (same headers as above). They add no power: a posted row
goes through the same containment gate and store as the phone's `intent.post`, cannot bring a budget
waiver, and waits for the person's auto-fire switch and budget like any scheduled item. A backlog add
never starts until the person fires it; a script's `proposedBy` only changes the row's origin mark and adds one push.

## The Android app

### Sealed sign-ins (optional, off by default)

Settings > Connection > *lock the desktop sign-ins* puts this phone's device tokens in one blob under a
Keystore key, opened on each use with the fingerprint (or the phone's PIN, on a build that supports
it), and removes the plaintext. Nothing on the host changes. **It guards against a copy of the app's
storage (a backup, a pulled file), not against a hand holding the unlocked phone** (that is the app
lock); the process holds the tokens in plaintext memory while running. A desktop with no password has
no token, so there is nothing to lock for it.

The background link depends on the APK. A current app keeps each token in memory only: alerts continue
after a swipe-away until the phone restarts or Android stops the app, then it shows "locked, open the
app". An app built before this keeps no token for the link, so alerts from gated desktops wait until
the app is opened.

**Residuals:**

- A token the desktop revoked stays in the blob until the next rewrap.
- A stray bare token that belongs to no saved desktop can stay plaintext (the row says so).
- Passive (kids') tokens are not sealed.
- The LAN identity (`lanIdentity`: the secret the phone checks a Wi-Fi answer against) is sealed in
  the same blob as its desktop's token, so the Wi-Fi link still works with Tailscale off once the
  sign-ins are opened. It is accepted by no desktop endpoint, so it signs nobody in; but with a plain
  copy, someone who also imitates a saved Wi-Fi name can answer as the desktop on a row that has no TLS
  pin, and so receive the sign-in the next time the app is open there. A pinned desktop is not
  affected. Plain copies that remain: with the mode off, every one (beside the plain token); with it
  on, an identity sealed by an older app until the next pairing re-seals it, and one whose desktop has
  no token in the blob. An identity the app read over the tailnet after sealing is kept in memory only
  until the next pairing re-seals, so after a restart the Wi-Fi link needs the tailnet once. Every
  paired phone holds the same value, so sealing it on this phone says nothing of the others. A passive
  pairing is never given it.
- On a build without PIN support the start prompt is fingerprint only, and on a plain-HTTP route it
  refuses the key, so its card stays until the route is the tailnet or HTTPS. The row refuses to lock
  in that state, and the host setup form refuses to save a plain address while that app has both locks
  on.
- The recents thumbnail still shows the last screen.
- A lost key (screen lock removed, or a new fingerprint on a fingerprint-only key) loses the sign-ins,
  so a tailnet-gated desktop must be paired again. A missing sensor never counts as a lost key. A lost
  key's blob is set aside on the phone (`tokenSealDead`), not deleted; nothing restores it, and the
  next lock's new key makes it unreadable.
- A key that is dead but not worded as such by an OEM stays a refusal. The way out is *forget the
  locked sign-ins* (confirmed, behind the app lock), which discards the blob by hand and gives a
  stranger nothing.
- The "unproven" mark (`tokenSealTry`) is set when a boot turns the seal on over a blob that does not
  cover every plain token. While it stands, boot deletes no plain copy, so those copies stay readable
  from a copy of the app's storage. It clears when the blob is opened and found current, when a re-wrap
  stores it, or when the seal ends; until the first unlock after such a boot, the seal protects less
  than the row says.
- "Nothing connects before the unlock" is true of the socket only. Tokenless HTTP, such as the
  app-update check, runs first and carries no token.

### App lock (optional, off by default)

Settings > Connection > *lock this app* requires the phone's fingerprint (or PIN, on a build that
supports it) before the app shows its screen. **It is a hold-the-phone defence at UI level and nothing
more.** No host route, token, gate or wire message changes, and the device token's storage is
unchanged unless *lock the desktop sign-ins* is on. The page stays mounted behind an opaque card.

**Residuals:** anyone who has the phone's PIN passes it (the PIN fallback, or by enrolling a finger).
The recents thumbnail, and the frame the WebView shows on wake before the page's JS runs, still show
the last screen.

**A debug APK defeats the lock and the seal.** `npm run apk` and `npm run apk:play-debug` build a
*debuggable* APK: with USB debugging allowed, `chrome://inspect` removes the lock's card and reads the
tokens held in memory, and `run-as` runs code as the app, which can use the seal's key. Release builds
(`apk:dev-release`, `aab:play`) are not debuggable (`debuggable false`, pinned by
`tools/apkdebug.test.mjs`). The build says so on its own output; use a debug APK on a test phone only.

The lock fails closed: a cancelled, failed, locked-out or unrecognised refusal never opens the app, at
any repeat count. It opens and switches itself off (saying so) only when the phone's own credential had
to change the key, the app's saved check is unreadable, or a fresh status read confirms nothing is left
to check with (no fingerprint and no screen lock; a missing sensor alone never opens it). So on an old APK with a dead sensor that still reports hardware, or on a
plain-HTTP route (where that APK's key use is refused), the way out is a newer APK, another route (the
tailnet or HTTPS), or clearing the app's data.

## Over the LAN

### LAN identity and protected routes

`<state dir>/lan-identity.json` (0600) holds a `hostId` and a secret. `GET /api/lan/identity` hands them
out to loopback and Tailscale callers ONLY; every other peer kind is refused (403) before the token
gate, so a LAN token never unlocks it. `POST /api/lan/verify {nonce}` answers anyone (pre-auth,
rate-limited per remote IP) with `HMAC-SHA256(secret, hostId + "\n" + nonce)`, and the phone sends a
token over LAN only after that MAC checks out.

**Residual:** the MAC proves that whatever answers at a LAN address holds the secret. It cannot resist
an **active relay** on the person's own Wi-Fi that forwards the probe to the real desktop and then reads
the plain-HTTP traffic, token included. With the token that relay can drive the desktop, and it could
answer the app with a forged page.

So the Android app asks of every route whether it is *protected* (`isPlainRoute` in shared, mirrored
natively by `ShellRoute.java`). On a route that is not, it refuses every fingerprint use, every
over-the-air update and every app download or install, and warns in the address form, the health sheet,
the strip ("LAN, not protected") and a toast.

**The protected-route rule.** A route is protected only if it is exactly one of:

- loopback;
- a Tailscale address or MagicDNS name over `http`, or `https` to a `*.ts.net` name, unless a newer app
  reports that the phone has no tailnet (then a tailnet name proves nothing: with Tailscale off, `100.x`
  goes to the Wi-Fi gateway);
- the desktop's own TLS address, on an app that holds its pin;
- an `https` address the person typed themselves.

Everything else is plain, **whatever its scheme**: a relay with a public certificate for its own name
passes `https` validation. A reply from a desktop that has not proved itself (not sealed by the pairing
code, or not received over a protected route) never sets a saved desktop's address, key, pin or
identity, so a relay cannot walk a row onto itself. An app built before this rule trusts only tailnet
and HTTPS.

**Residuals:** a row saved by an older app may already hold an address someone planted (a non-`ts.net`
`https` one reads as plain and the app opens an empty field to retype it; a planted `ts.net` or `100.x`
one cannot be told apart). A person who taps "pair" on a pairing link someone else made pairs with
whoever made it (the confirm says so). A browser on plain HTTP has no such defence, because the page
itself arrives unprotected, and the token is still exposed to the relay.

### LAN TLS and the pin

(`packages/host/src/lantls.ts`.) Only where `WATERPLANE_ALLOW_PUBLIC=1` already binds LAN addresses, the
host also listens on `WATERPLANE_TLS_PORT` (default port + 1) on those same addresses, with the same
handler and gate, so a caller there is still peer kind `lan` and needs its token. It is on by default
with the opt-in and off with `WATERPLANE_TLS=0`; a busy port is logged and the host carries on plain.
Never on loopback or the tailnet; nothing without the opt-in.

The key is P-256 in `<state dir>/lan-tls.json` (0600), kept across restarts. The certificate is
self-signed and re-issued on the same key when the addresses change, so the phone's pin (SHA-256 of the
key) survives. The app stores the pin per desktop and enforces it in the WebView, the background link
and the pull service; a desktop with a pin is then never reached over plain HTTP on a LAN address. A
self-signed port does not serve the web app (it answers a notice page), because a browser click-through
would look protected and is not. With `WATERPLANE_TLS_CERT` + `WATERPLANE_TLS_KEY` (a person's own leaf
from a CA; a self-signed one is read as self-signed) it serves the app, and the pin follows that leaf.
A browser on a laptop is a separate route, below (the browser name).

**What the pin does not defend:**

- The WebView's handler runs only when validation fails, so a certificate valid under a CA the phone
  trusts would skip the pin inside the WebView. Pinned addresses are private IPs and `.local` names,
  which public CAs do not issue, and the app trusts no user-added CA.
- A first install of the APK over the network (Android accepts any signature then).
- Code already running in the page, a browser, and dropping packets.

The app learns the desktop's key over Tailscale (or a sealed pairing) and pins it per saved desktop. In
the Edit desktop screen the Wi-Fi address is typed plain (`192.168.0.64` or `http://192.168.0.64:8770`):
the app then dials `https://<ip>:8771` with the pin by itself. A typed `https://` bare IP is dialled as
written (the plain port never speaks TLS) and is never matched to the pin, so the screen offers "use
<ip>"; an `https` name, such as a front door with a real certificate, is left alone. The screen says per
row whether the link is encrypted, not yet encrypted (the key is learned by itself on the next
Tailscale connection) or cannot be (an old APK).

A pin speaks only for the addresses its row holds (the TLS listener at each plain LAN address): the
WebView proceeds on a pinned key only when the address belongs to the desktop whose key it is, so
another paired desktop's key at this address is refused (`ShellTlsPins.Book.hostIdAt`). A pin sent by an
older page without addresses speaks for none until the page's pin sync sends them again.

**The shell refuses service workers** (`ShellNoServiceWorkers`): every worker request is answered 404,
the worker's network is blocked and a stored registration is deleted at launch, so page code that ran
once cannot outlive the bundle check by a worker. It also builds no bridge on a WebView without `WEB_MESSAGE_LISTENER`
(`MainActivity.load` asks `WebViewFeature`; the window then says to update the WebView), so Capacitor's
bridge never falls back to an interface injected into the gallery's sandboxed frame. Capacitor's own
`minWebViewVersion` is not the gate: without `server.errorPath` it only logs and loads the app anyway.
Both need the new APK.

The pin is a property of current APK builds; an older APK ignores it and stays on plain LAN with the
warnings. The way out of a pinned desktop whose TLS port is off is a confirmed "use plain HTTP for this
desktop" on its row; nothing does it by itself. The measurements behind this, taken on two emulator
WebViews only, are in `docs/notes/protocol-and-security.md`. **None of this has been tried on a real
phone.**

**The browser name (`lanca.ts`, `lantls.ts`, `origin.ts`).** `waterplane lan-cert issue --name N` makes
a CA and a leaf for one name, on the key already in `lan-tls.json` (so the phones' pin does not move),
and keeps the leaf and the public CA in `<state dir>/lan-browser.json` (0600). **The CA's private key
exists only in the memory of that one command: it is never written, logged or printed**, so no second
certificate can be signed and a renewal is a new CA that each laptop trusts again. The CA is limited
to the one DNS name (name constraints, with every IP address excluded), to server use, and to 397 days.
A laptop that trusts it is bounded by that, and by the key staying private. Names the phone app dials,
IP addresses, wildcards, `localhost`, `*.ts.net` and names outside the private zones (without
`--any-name`) are refused.

The origin guard trusts the name **only on the TLS listener, only when the handshake itself asked for
exactly that name (SNI), and only when the request's `Host` is `<name>:<tls port>` and its `Origin`,
if any, is exactly `https://<name>:<tls port>`**. It is not an `ALLOWED_HOSTS` entry, which would also
admit the name on plain :8770 where whoever answers LAN DNS could rebind it to the desktop's
loopback or tailnet address. Every other handshake (by IP, another name, no SNI) gets the
self-signed leaf and the notice page, as before. The check runs per request, so a second request on
the same connection under another `Host` is judged as a stranger's. A proxied request never counts.

- A login at that name, or through the https `tailscale serve` door (a loopback socket with
  `X-Forwarded-Proto: https`), sets the cookie `Secure` (never `Strict-Transport-Security`, see Residuals);
  elsewhere on LAN it stays plain, because LAN HTTP cannot carry `Secure`.
- The two opaque read routes (`OPAQUE_READ_ROUTES`, which exist for the APK) get no exemption at the
  browser name: a request there needs its own origin or none, as a same-origin browser sends.
- Nothing else changes: `ALLOW_PUBLIC=1`, the addresses, the port, the handler, peer kind `lan`, the
  LAN password and device-token gate, the rule that a LAN caller can never set the password, the
  passive allowlist and the phones' pin.
- `WATERPLANE_TLS_CERT`/`_KEY` set: the browser certificate is ignored (doctor says so). A missing,
  corrupt, foreign-key or expired file is not served and never stops the host or the self-signed port.

**Residuals.**

- A laptop that never trusted the CA can click through the warning at the right name and gets the app;
  a relay on the network can then read the password typed there. The host cannot tell the difference.
  No HSTS is sent, at that name or at the https serve door, because it is keyed on the host and ignores the port: it would make the browser rewrite plain :8770 on that name to https, which that port never speaks.
- A client that is not a browser can ask for the name and skip validation; it still needs the password
  or a token.
- A browser that speaks only TLS 1.2 and resumes a session: the host cannot tell which name that
  resumed hello asked for, so it counts the connection as nameless and the browser gets the notice
  page until it connects afresh. Every current browser speaks 1.3, where this does not arise.
- A certificate that expires while the host runs is still served until the next restart; the browser
  shows its own date error. The doctor warns 30 days ahead.
- The browser keeps a device token and a cached app for that name. Whoever uses that browser has them.
- Plain :8770 is unchanged and still reachable, so a person who types `http://` is as unprotected as
  before. The encryption does not make LAN mode recommended: one password still guards code execution.
- The laptop trusts a root that is limited as above. Browser enforcement of name constraints on a
  user-added root has not been tried.
- **None of this has been tried in a real Windows browser.** It is tested against Node's TLS and
  `openssl verify`.

### Signed updates

(`packages/host/src/updatekey.ts`, `webbundle.ts`, `packages/web/src/updateTrust.ts`,
`ShellBundleVerify.java`.) Each desktop signs its web bundle's manifest with its own P-256 key
(`<state dir>/update-key.json`, 0600), not a project key: people build their own bundles, and a private
key shipped to every desktop is no key. The manifest carries `signed` (hostId, build id, `gen`, the file
list with hashes) and `sig`.

A phone learns the desktop's public key from `welcome` only when the delivering socket's address was
protected, so a relay cannot hand it one. A passive (kids') phone opens no socket: a current app there reads
the key beside the manifest, over a protected route too.

**A current app takes no update until the person allowed a desktop**, in a native dialog that page code
cannot tap. It names the saved desktop and its address, and says what a yes means: code from an allowed
desktop can read the sign-ins of every desktop saved in the app. The first one takes a tap. Every further
one, and a changed key, takes the phone's fingerprint or screen lock, and is refused on a phone with
neither. A no is kept with the saved desktop until that is removed, whatever key or id it offers; only the
button in Settings › app version asks again. An Allow is taken back there, and that desktop's running code
ends with it. The name and the address in the question are the ones the page has saved.

**A desktop is allowed by the key it was allowed with, never by the id it states.** An id and a public key can
be read off any desktop in reach. Greeting under another id than the saved one is refused. One that states an
allowed desktop's id, with or without that one's public key, is not asked about and not shown as allowed, and
can only pass on what that desktop signed.

An update is refused and nothing is written if it is unsigned, badly signed, for another desktop, or older
than the last one taken (`gen`, which rises when the served build id changes, so a real revert still
works). The check runs in the page and again natively, there also at every launch.

**What it does not do.** A signature proves the bundle came from a desktop you allowed, never that its
code is good. **An allowed desktop can ship anything**, and a paired host stays fully trusted (see
Out of scope). A desktop you removed or replaced while its key was kept stays allowed until you end that
in Settings › app version. An older app is weaker: while no desktop is allowed it takes unsigned updates,
on a passive phone for good, and one without the native check has the page's check only, so page code that
is already compromised can persist a bundle there. A desktop that cannot read or write its key file serves
the bundle unsigned (logged once); the phone refuses it and says so.

### Read ticket

(`auth.ts`, `POST /api/auth/read-ticket`.) An image tag or a download link cannot carry a bearer header,
so a phone with no tailnet could not load them. A signed device token buys a one-hour ticket (HMAC of
device id, scope and expiry; the key lives in memory, so a restart voids every ticket). It is accepted
as `?wt=` **only** on the two opaque read routes (`OPAQUE_READ_ROUTES`), **only** over the TLS socket,
GET/HEAD only, only while the device row exists, and held to the row's scope (a passive phone's ticket
gets what a passive token gets). Access logs, shares and copies strip `wt`. A ticket in a URL is a
credential for those two read routes for up to an hour: do not paste such a URL.

## What a connected host does on your machine

### Shell sessions

A shell session (a plain login shell in a repo, `backends/shell.ts`) is the same `session.create` op
behind the same gates as a `claude` session and widens nothing. Its `$BROWSER` shim posts to `POST
/api/shell/open` (local process only, above) and stores nothing for an unknown session. A URL with
userinfo in its authority (`https://github.com@evil.tld/`) is never published. Only a person's tap
opens one: a job (the intent tick, the backlog, a fan-out, an agent's post) or a peer desktop's job is
refused. The shell does not inherit the daemon's API keys and key files (`*_API_KEY`, `*_KEY_FILE`,
`*_KEYCHAIN` are unset in the pane), and its commands are never written to the session's prompt
history.

### Live desktop

(`packages/extensions/desktop`; macOS, Linux with GNOME, and Windows with the host in WSL; experimental.) Watching is a
stream on the same device-token socket and widens no gate. **Control is arbitrary input on the
desktop** (clicks and keys reach every app, password managers and a logged-in terminal included), so
it carries the same trust as the PTY and is a separate setting, **off by default**. It is gated on the
host, not only on the phone: with it off, `stream.input` is dropped before it reaches the helper; with
it on, a Mac still needs the macOS Accessibility grant. Windows and GNOME ask no app for a grant, so
there the host's switch is the only gate. A peer token never reaches a stream (`/api/peer/*` only), and no job,
schedule or peer desktop opens one.

The helper `wp-desktop` runs as the desktop user, and capture runs only while a view is open. On a Mac
it is signed with a stable identifier and holds only the Screen Recording and Accessibility grants a
person gave it there (it asks macOS only when a person taps Fix on a setup row), and macOS shows its
own recording indicator throughout. GNOME shows one too, and whoever is at the machine can end the
view with it; the phone then says so, drops the picture, and opens the view again only on a tap. Windows shows no such indicator.

**On Linux the phone can unlock the desktop's lock screen**, with control on and by a second tap; the
desktop's log keeps it. The machine's own screen is then open to whoever stands at it. This lifts no
boundary: any program that runs as the desktop user can call `loginctl
unlock-session`, and a session on the phone is such a program. A lock screen there keeps out a person
at the keyboard, not the software that already runs as you.

### Read aloud

(`packages/extensions/read-aloud`; beta, on until it is switched off.) Nothing is downloaded or sent before a tap. One tap downloads a speech program (Kyutai's
Pocket TTS, 8 MB), its model and a voice from GitHub and Hugging Face. Each file is pinned by size and sha256 in
`shared/voices.mts` and checked before it is kept; one that does not match is deleted and never run. The program runs
as the desktop user, once per sentence, with the text on its standard input, four variables of environment and no
argument that came from a phone. A speech server or a local model can be chosen instead: only on a loopback address,
a redirect is refused, and waterplane's own port is refused.

What is read is turned into sound on the desktop. **A summary or a rewording is a model call**, and the answer's
text goes to whoever writes it. By default that is the assistant the session runs on: a session on a local model or a
custom endpoint is summed up by its own model there, and one whose assistant cannot be asked a question outside the
session is not summed up at all until a person chooses. A Claude session, or any session when a person chose it so, goes
to the model the desktop asks by itself. That is Claude, through the desktop's Claude login, unless
`WATERPLANE_SIDECAR_SUMMARY` names another server, which may be a remote one. The phone shows who writes, where the text
goes and that it is an extra call before the first one, and the desktop sends nothing to anybody the person was not told
about. The yes is kept per desktop and per destination. Where Claude Code is set up for an API key, another cloud or
another address, the phone says that instead of the login; a gateway on a loopback address is said to pass the text on.
A call to another server carries none of the daemon's own `ANTHROPIC_*` settings or provider switches. A local model is
asked on a loopback address only, but Ollama also lists models it passes on to its own servers. The desktop therefore asks
the model server, before every summary, where that model runs (`remote_host` in Ollama's `/api/show`), whatever the model
is called. The phone names the place, and a yes to a model on the desktop does not cover it. A server on another machine
is not asked; the phone says that it may pass the text on. When a model server on the
desktop does not answer, nothing is sent. A server that is not Ollama cannot say where its models run: a model a person
chose on one is taken to run on the desktop. A local choice that fails, or a saved choice of the writer that cannot be
read, is an error, never a call to another model. The answer is handed to the model marked as data, with no tools. Neither the words nor the sound are written to a log or kept on the desktop.

### Where typed words should go

The phone can ask the desktop which repo typed words belong to (`POST /api/promptroute`), also without a tap, after a
pause in typing. That is a model call by the desktop, to the same place that names the tabs: Claude through the desktop's
login, unless `WATERPLANE_SIDECAR_SUMMARY` names another server. Along with the words, and a picture where the answer comes
from Claude, go the names of the repos on the desktop, the first sentence of each README, the names of the open sessions
and how earlier requests began (90 characters each). The answer only fills in a choice; nothing starts by it. The words are
never logged, and the CLI keeps no transcript of them. A kids' phone cannot ask.

### Podcast

(`packages/extensions/podcast`; experimental, off by default.) **An episode sends your work to Claude.** For the projects
and the span a person picked, the prompts, the agents' final answers, commit messages and decision records go through the
desktop's Claude login in one call, at most 350,000 characters (a second call only repairs an answer that does not parse). They go as they stand: a secret that was typed into a prompt or
printed in an answer is not taken out. A question and "go deeper" send the part they are about the same way. The
screen says who writes, where the words go and the price before the tap. Nothing is sent without that tap, except by the daily
episode, which is off until a person sets its time.

The call has no tools, and the material is marked as data; its answer is read as strict JSON or refused. The sound is made on
the desktop by Read aloud's voice, or by the speech server on the desktop that was chosen there. The newest 30 episodes, words and
sound, are kept in waterplane's state folder on the desktop; removing one on the phone deletes it. A phone gets a
chapter's sound by a path that works once. A passive (a child's) device is refused all of it.

### Consent is the phone's, checked on the host

(`confirmgate.ts`.) Checklist fixes that act on the person's behalf (`CONFIRM_GATED_FIXES`: accepting
Google's Android SDK licence and downloading the toolchain, making a signing key, writing a repo's
Claude settings) and the first-app job (`POST /api/onboard`, and `/api/onboard/resume` when it adds
consent) need BOTH a browser `Origin` that passes the origin gate (an Origin-less request, allowed
elsewhere, is refused here) AND a one-shot token valid 15 minutes. The GET that draws the confirm
mints it, bound to that worktree and fix id, that path and the consent ids the screen listed, or that
job. A gated fix never runs inside a "Fix all" list. **Honest scope:** a process running as you can
run `sdkmanager` itself, so this does not stop a determined local program. It stops the spawned
`claude` agent, a plugin or a script from accepting a licence with one undocumented POST. Every
refusal is logged.

### Ask rules

(`packages/host/src/askrules.ts`.) A desktop-wide list of permission rules (`Bash(git push * main)`,
`npm publish*`, and so on) is passed to every spawned `claude` as `permissions.ask` in the `--settings`
flag. That outranks anything the agent writes into the repo's settings and holds under
bypass-permissions; the resulting box is answerable only by a person's tap. Changing the list (`PUT
/api/askrules`) needs a browser `Origin` and a one-shot confirm minted by the GET for the list's current
revision, so a `curl` with a forged header cannot delete a rule and a stale phone cannot overwrite a
newer list. The list reaches `claude` sessions started on this desktop only: a peer desktop's jobs run
under that peer's own list, and the host's own headless calls (review, assess) take no rule. The state
file is read at boot, so a same-user edit takes effect at the next restart. **Honest scope:** it stops
the accident, not a wrapper script the rule cannot see or an agent talking you into Yes.

### Files the host writes

- **Toolchain downloads** land in a fresh `mkdtemp` directory (0700) under the per-user data dir, are
  created with `O_EXCL`, and are hashed and unpacked from there, never from a shared temp dir where
  another local account could plant a file or symlink.
- **Files the host rewrites inside a repo** (`.gitignore` via the secret writer, the checklist's
  gitignore fix and the signing-key link; `CLAUDE.md` and `.claude/settings.json` via checklist fixes)
  are written through an in-repo symlink but never through one that leaves the worktree. A committed
  `.gitignore -> ~/.gitconfig` is refused in words (`writeTextAtomicKeepMode`'s `within`), the same
  realpath rule the file routes apply to reads. The repo walks (tree search, artifact discovery,
  directory entry counts) neither descend into nor list the contents of a link whose target is outside
  the worktree; the link itself is shown as a link, nothing more.

### Outbound reads the host makes on its own

- **Anthropic's price page** (`pricefetch.ts`): one `GET` of the fixed HTTPS URL
  `platform.claude.com/docs/en/about-claude/pricing.md`, at boot when the last read is over a day old,
  once a day, and at most hourly when a ledger meets an unpriced Claude model. Generic user agent
  (`waterplane-pricecheck`), no cookies, no identifiers, no body. A redirect is followed only to
  HTTPS on `claude.com` or `anthropic.com` (or a subdomain); anywhere else is refused. The answer is
  parsed strictly and a page that does not parse changes no price. The phone gets the host's read in
  `welcome` and never fetches it itself. `WATERPLANE_PRICE_FETCH=0` turns it off.

### A repo's own repo-health engine

(`tools/repohealth.mjs`, run by the host after one approval, `repohealthapproval.ts`.) The engine is
pinned by a hash of the entry, its siblings and every module it imports with a plain relative path,
static or dynamic. An engine whose loads the hash cannot see is never approvable, and the phone is told
why: an `import()` or `require()` argument that is not one plain string; `eval`, `Function()`, `vm`, a
worker or loader hooks; a `#` import-map entry, or a module from a URL or an absolute path; an import
outside the repo, or a dependency committed under any `node_modules` or reached by the repo's own
package name; a tree too big to read whole. **Honest scope:** this is a comment- and string-aware text
scan, not a parser. It closes the plain shapes. An engine that spawns `node <file>` or reaches code
through an alias the scan does not know still runs what the approval never saw.

### Plugins

(`packages/host/src/plugins/`, `docs/notes/plugins.md`.) Plugins are code the machine's owner put in
their own config dir (`~/.config/waterplane/plugins/` or `plugin-paths.json`). They run in the daemon's
process with its rights: the same trust as the daemon, crossing no boundary it has not. The phone never
runs plugin code; it draws what a plugin declares. A plugin answers a choice box only through the
core's answer gate (`answergate.ts`: the manifest's `answers`, a per-session switch that is OFF by
default and that only the phone flips, the same box it was told about, never a trust, tool or plan box
or one naming something destructive or secret). The API's file reads go through the containment
guard, and for a plugin loaded from outside this repo `api.env` returns only the names its manifest
declares (the in-repo extensions under `packages/extensions/` are part of the host and read its own
knobs directly). **Those are guards against mistakes, not a sandbox:** a plugin's host module shares
the daemon's heap and `process.env`, and can import `fs` or `child_process` itself. So an installed
plugin can read every env value the daemon has, any file you can, and any key or secret another plugin
holds in memory while it is in use. Install only plugins you would run as
yourself. Nothing on the network can install, load or reload a plugin.

### Peer tokens (paired desktops)

Two waterplane hosts can be paired so one delegates a job to the other (`<state dir>/peers.json`, mode
0600; outbound rows keep the token, inbound rows only its sha256). A peer token is a scoped credential:
it unlocks `/api/peer/*` and nothing else, and a device token never unlocks those routes. Managing
pairings (`/api/peers`) is allowed on the trusted path only (loopback and Tailscale, never LAN), the
same rule as the password.

`/api/peer/*` is exempt from the device-token gate in `server/http.ts` because `peers/routes.ts`
applies a stricter check: trusted path kind, then the peer bearer token, then the peer API version
header. An unknown token gets "not paired" and the refusal is logged with the remote address. Changing
the password does NOT rotate peer tokens (a separate ledger; unpair to revoke). Peer addresses are
tailnet or loopback only (100.64/10, `*.ts.net`, 127.0.0.1), never `*.local`.

**Honest scope:** a tailnet client that sends no `Origin` can already drive a host over its WebSocket,
so pairing gives a peer no power a tailnet process lacks. It makes delegation named (the "from peer"
mark can be trusted) and refusable, not a new privilege class. A delegated job runs as an ordinary
backlog row on the peer, held by that owner's auto-fire switch and budget, in a detached worktree
(`<clone>/.claude/worktrees/peer-<from>-<key>`). It refuses to restart or install the peer's running
daemon (the marker is checked by `scripts/restart.sh` and `deploy/install-service.sh`). `GET
/api/peers` lists the peers from loopback or Tailscale only and reports this daemon's own tailnet
address, never a LAN one.

## Installing and updating

### The installer

`curl -fsSL https://github.com/waterplane-dev/waterplane/releases/latest/download/install.sh | sh`
(generated from `deploy/install.sh.tmpl`) is code you run as yourself, so read it first if you
prefer: download it, open it, then `sh install.sh`. It edits no shell rc file and runs at most one
`sudo` line, the Linux package manager installing `tmux`, and only after asking on the terminal.
Everything else is unprivileged.

- **Checksums.** It verifies the Node runtime against nodejs.org's `SHASUMS256.txt` and the release
  archive against the `.sha256` published beside it, and installs nothing on a mismatch. Those
  checksums arrive over the same HTTPS channel as the files, so on their own they catch only
  corruption.
- **Signature.** The `.sha256` carries an Ed25519 signature (`.sha256.sig`) made with the project's
  offline release key. The installer verifies it, using the Node it just checked against nodejs.org,
  against the public key written into the script itself (`deploy/release-pubkey.pem`). A missing or
  wrong signature installs nothing. That defeats a compromised release page, GitHub account or mirror
  that swaps the archive and its checksum together. It does not defeat a compromised signing key,
  nor an `install.sh` that was itself swapped (the key travels inside it, so read it or compare it
  with the one in the repository). Rotating the key means a new `install.sh`; copies already
  downloaded trust only the old key. `WATERPLANE_INSECURE_SKIP_SIG=1` skips the check, loudly, for a
  release you built yourself.
- **Freshness.** The signature proves who published a release, not that it is the newest. Whoever
  can write the release assets can keep offering an OLDER signed release as "latest" (a freeze),
  though never one below the version already installed, which `waterplane update` refuses. A signed
  expiry would close that and needs re-signing on a schedule; until then, a "current" that stays put
  for long is worth a glance at the releases page.
- **`waterplane update`** holds a release to the same rule with the same key, embedded in the host
  (`host/cli/releasesig.ts`, test-pinned to `deploy/release-pubkey.pem`). It verifies
  `release.json.sig` before it reads `release.json` (which decides the version it fetches) and
  `.sha256.sig` before it trusts the `.sha256`. A missing or wrong signature refuses the update:
  nothing is installed and the current version is untouched. The same
  `WATERPLANE_INSECURE_SKIP_SIG=1` skips it, with a warning on every run. The doctor's self-update
  row believes a newer release only after the same check.
- **The login service** (`waterplane service install`) bakes in only PATH, HOME, its own state dir
  (and the root and Claude config dir when the shell named them) and the variables passed with
  `--env`, never the installing shell's environment. It refuses `WATERPLANE_ALLOW_PUBLIC` outright:
  a public bind stays an explicit, visible opt-in in `.env`.

### `node-pty` is pinned to a pre-release on purpose

The stable 1.1.0 leaks two file descriptors into the daemon on every macOS spawn (a spare
`/dev/ptmx` and the child's slave), which exhausted the machine's pseudo-terminals. The 1.2.0 betas
fix it, so the dependency is pinned exactly to `1.2.0-beta.15`. The published package's
`npm-shrinkwrap.json` holds the pin, and `ptyleak.test.mjs` guards the fix. Scanners that flag the
pre-release, or node-pty's install script (a native build fallback; prebuilt binaries ship in the
package), are seeing this choice. The pin moves to `1.2.0` once that is released stable.
