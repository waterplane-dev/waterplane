# connection

### R-connection-001 · shipped
A connection strip, switchable in settings, stays on every screen showing connection state, ping times as a graph, upload and download speed, total bytes moved, and when the phone was last connected and last fully synced; tapping a reading opens its detail. The next session-limit reset time sits on the usage chip.
- shipped: f479df98, 3702412

### R-connection-002 · shipped
Offline star works and syncs when reconnected.
- shipped: 3702412

### R-connection-003 · shipped
The phone remembers every desktop it has paired with as a named, addressed host. Settings →
Connection lists them, and a single tap switches the active one (park the old host's state, restore
the new one, reload).
- asked: 2026-09-27 (user request)
- shipped: bb32175

### R-connection-004 · shipped
Switching or removing a host never deletes what was typed there: its drafts, pad notes, queued
prompts and caches are archived under that host's id and come back automatically if the same address
is re-added. Only the active host's state lives in the app's bare storage keys.
- asked: 2026-09-27 (user request)
- shipped: bb32175

### R-connection-005 · shipped
A saved host may carry a LAN address the phone can also reach on the home network. "Switch to LAN
automatically" defaults off; even when on, the phone only takes the LAN route once the Wi-Fi
network's name matches a saved one, a health probe answers, and the desktop proves its identity by
HMAC — any failure falls back to the tailnet immediately, and the connection strip says which route
it is on. A LAN address only works when the host is started with `WATERPLANE_ALLOW_PUBLIC=1` and a password
is set, and the identity check itself is only ever read over the tailnet or loopback, never over the
LAN address it protects. The Wi-Fi address is typed plain (`192.168.0.64` or `http://192.168.0.64:8770`); the Edit desktop screen says which address is in use and why, and tags each address card (in use, fallback, standby, off, waiting for a Wi-Fi name).
- asked: 2026-09-27 (user request)
- shipped: 8ab0bd2

### R-connection-006 · shipped
A trusted phone can bring a new one onto the same desktop by showing a QR code: a one-time,
10-minute, single-use pairing code whose landing page offers "use the web version" or "download the
APK", with no reusable secret ever printed in the QR itself. Opening the code through the Android
app's `waterplane://pair` deep link still asks the person to confirm before adopting the host.
- asked: 2026-09-27 (user request)
- shipped: 10c5979

### R-connection-007 · shipped
Every device that connects gets its own revocable token, not a shared password. Settings →
Connection lists every paired device — name, first/last seen, how it last connected, "this phone" —
with a revoke action that ends that device's access immediately.
- asked: 2026-09-27 (user request)
- shipped: e8ac50d

### R-connection-008 · shipped
The web page offers a connect link that opens the Android app and pairs it without the user typing anything.
- asked: 2026-10-05
- shipped: 914f2c2f

### R-connection-009 · shipped
The pairing screen in the Android app looks polished and finished.
- asked: 2026-10-05
- shipped: 0a7c1e3b

### R-connection-010 · shipped
The host accepts the iOS shell's connection by allowing only its exact origin, capacitor://localhost, and no other origin is widened.
- asked: 2026-10-06
- shipped: be49c5ea


### R-connection-011 · shipped
Pairing a new device offers "Passive device". A passive device's token gets only the automatic app download/install path (health, the web-bundle update, the Apps/install manifest and the artifact downloads auto-install and autopull use) and the unlock route; every other request — the WebSocket included — is refused by the host. A route nobody put on that list is refused. Tokens paired before this exist keep full scope.
- asked: owner, 2026-10-14
- shipped: 1f2f2dbc

### R-connection-012 · shipped
A passive device has no tokenless path on any network: pairing one switches "gate Tailscale" on (the pairing sheet says so in one sentence), so the phone gets nothing more with Tailscale on than on home wifi. No Tailscale tags, whois or ACLs are configured for it.
- asked: owner, 2026-10-14
- shipped: 1f2f2dbc

### R-connection-013 · shipped
A passive device unlocks with a PIN the host checks (rate-limited, stored hashed, set only from a trusted device, never from a passive one). A correct PIN lifts that device to full scope for 30 minutes, held on the host, so a killed app or reboot comes back locked — minus anything that would outlive the unlock or reach a credential: through the app's own routes it can never mint a pairing code or another token, revoke a device, pair or change a peer desktop, read the LAN identity, change the password, the gate or the PIN, change the code root, or reach the vault. This is a limit of the app's interface, not a sandbox: an unlocked device can still start a session, and a command typed into it runs as the desktop user from loopback, so a PIN unlock is code execution on the desktop, and what it started keeps running after the relock. The phone shows "Unlocked until HH:MM · Lock now", and drops back to passive when the time runs out.
- asked: owner, 2026-10-14
- shipped: 1f2f2dbc, acacd3b6

### R-connection-014 · shipped
With a passive token the app shows one screen: its apps with their update/install status, the last check, and a small "Unlock" link. No burger menu, no settings, no sessions.
- asked: owner, 2026-10-14
- shipped: acacd3b6

### R-connection-015 · shipped
Tailscale is the recommended way for the phone to reach the desktop from outside, not a requirement; the app works on home Wi-Fi, in the same room, or over another VPN without it.
- asked: 2026-10-14, 2026-10-15
- shipped: 72097f48

### R-connection-016 · shipped
The Android background notification link receives only the notification, authRequired and pull.new frames and no state snapshots on connect, never counts as an attached or watched session, and is recognised from its OkHttp User-Agent so the filter works before a new app version is installed.
- asked: 2026-10-15
- shipped: a5e813a

### R-connection-017 · requested
The webcam app's port can be changed to any other port.
- asked: 2026-10-16

### R-connection-018 · shipped
When the host restarts, the UI says the desktop is restarting, with the reason, the elapsed time and the usual duration, until it is back.
- asked: 2026-10-20
- shipped: 445307de

### R-connection-019 · shipped
Tailscale keeps running when the disk is nearly full: a checklist row installs a watchdog that reopens it if macOS ended it, and names the standalone tailscaled as the lasting fix.
- asked: 2026-10-21, 2026-10-21, 2026-10-21
- shipped: ab5ce674
- note: The move to standalone tailscaled on the owner's Mac was a one-off task, not a repo behaviour.

### R-connection-020 · requested
The app reaches the desktop host over the tailnet, and when it cannot, the cause (such as a lost HTTPS serve mapping) is named.
- asked: 2026-10-22
- note: WP here is waterplane, not a WordPress site.

### R-connection-021 · shipped
The app shows which other local IP addresses would work as an alternative to Tailscale, skipping VM bridges and tunnels.
- asked: 2026-10-24
- shipped: faee1c21

### R-connection-022 · requested
If the Mac loses internet or DNS, the owner can keep working from the phone through a fallback path (such as a static hosts entry) instead of sessions dying on API Error ENOTFOUND.
- asked: 2026-10-24

### R-connection-023 · requested
After the local CA certificate is installed on Windows, the measurement page loads over HTTPS on the LAN host name, and the tailnet link also loads.
- asked: 2026-10-26


### R-connection-024 · shipped
When a session's turn ends because claude gave up on a temporary API or network error (can't reach the API server, connection lost, no response, 529 overloaded), the desktop types "continue" for it on a widening schedule (20s, 1m, 2m, 5m, 10m, 15m…, at most 8 tries), the phone shows "Network error — retrying in 40s (2/8)" with a cancel, and anything the person types, a usage or spend limit, or the halt stops it. Past the last try it stops and says so. A backlog item (or any waiting work) fired into that session is not marked done by the failed turn: it finishes when the retried turn really answers, and finishes normally on the person's own turn if they type over the retry. When the retries run out it is neither failed nor run again: it stays running, its backlog and Activity rows say "Stalled — API unreachable, 8 retries used", and the row offers "retry now" (the desktop types "continue" again, the same way its retry does) beside the auto-retry switch; the work finishes on the next real reply. A stalled row is never failed for its silence, including after a desktop restart. The session's own retry line offers "retry now" while it waits for the next try (it fires that try at once) and once it gave up; the line and the error sit above its buttons. Dismissing that line only hides it: the work stays stalled, keeps its note and is still never failed for its silence. While work is stalled and the switch is on, the desktop tries once more every 30 minutes (`WATERPLANE_NET_RETRY_STALL_MS`), with no cap, and the stalled note says when ("next try in 23m"); a real reply finishes the work and lets the repo's next queued item start, and the switch off, the halt, a limit or the person typing stops it. A queued item in the same repo held only because the stalled one holds the repo's one-at-a-time slot says "waiting behind a stalled item: API unreachable" on its own row, with "show the stalled item" to cut the backlog to it. When the desktop starts and finds a session still sitting on such an error that it never saw end (it was down, or the error came before it could tell), and nobody typed after the error, it treats that session as stalled ("stopped retrying: found stuck when the host started"), tries once about 30 s later and then every 30 minutes like any stall. The retry line goes away as soon as the retried turn's first real reply is in the log, not when that turn ends; if that same turn then fails again, the retry carries on from the tries already used.
- asked: 2026-10-27
- shipped: 6358bcc1
- amended: 2026-10-28 — waiting work follows the retry (asked by the owner, session 01NLkDCK)
- amended: 2026-10-29 — out of retries ⇒ stalled, not failed; retry now and the switch on the row (asked by the owner, session 01NLkDCK)
- amended: 2026-10-29 — dismiss only hides the line; the stall probe every 30 min; the queued row says it waits behind a stall (asked by the owner, session 01NLkDCK)
- amended: 2026-10-31 — a give-up found standing at start-up is adopted as a stall (asked by the owner, after five sessions sat on ENOTFOUND from 10-28 to 10-31)
- amended: 2026-11-05 — the line clears on the first real reply (owner read "retried (2/8), waiting for the reply" over a session already working as a failed retry)
- amended: 2026-11-11 — retry now while waiting too, line above the buttons (owner: "bad layout and add a retry now button")

### R-connection-025 · shipped
The network-error retry (R-connection-024) has a person-facing switch, "retry on network errors" in Settings › Sessions, on by default and kept by the desktop across restarts; the retry line under a session also offers "turn off". Turning it off cancels every pending retry and clears their lines and stops the stall probe; a session that already stopped retrying keeps its line (and any stalled row its note), and the switch is also on a stalled backlog/Activity row. When the desktop's environment forces it off (`WATERPLANE_NET_RETRY=0`), the row says so in a sentence instead of looking like a working switch.
- asked: 2026-10-28
- shipped: 0618ee0d
### R-connection-026 · shipped
When the user leaves a screen, its in-flight host request is cancelled so it does not hold a connection open until timeout.
- asked: 2026-10-30
- shipped: 64ddddee, 6bed50e4


### R-connection-027 · shipped
A network outage retries as ONE wave per desktop: the first session whose retry is due types its continue alone, and the others wait without spending a try; once its reply comes back the rest follow a second apart, and if it fails they stay held until its next try. A held session says it is waiting for another session's retry (and who holds it), and work waiting on it reads as stalled while the holder's probe is stalled.
- asked: 2026-11-02 (owner)
- shipped: 59fead43
### R-connection-028 · shipped
Switching to a peer desktop that is on and reachable completes; after a switch the app works only against the new desktop and never claims to act on one that is off or unreachable. A failed switch says so in plain words and offers a way back.
- asked: 2026-11-01, 2026-11-01
- shipped: b57a7eef, 0d9cedcc

### R-connection-029 · shipped
A desktop switch either completes or says in words that it did not and stays consistently on the old desktop; the stalled-request banner names the desktop actually in use, not the one just tapped.
- asked: 2026-11-01
- shipped: b57a7eef


### R-connection-030 · shipped
A paired desktop the phone is not switched to that waits on the person (a session showing a question, a card such as a vault approval) is announced on the launcher by name and count while the app is on screen, with a one-tap switch that lands on the waiting item. Nothing switches or answers by itself; a desktop that does not answer shows no number, and a phone signed out there says so with the way back.
- asked: 2026-11-03 (owner)
- shipped: 3c7e8a80

### R-connection-031 · shipped
With the app swiped away, the Android app's background link watches every saved desktop, not only the one in use: an alert from any of them reaches the phone's notifications titled with that desktop's name (when there are several), and on each reconnect the phone asks that desktop once what waits there and posts one summary, because the link does not replay what it missed. When queued prompts wait on the phone, the summary says what was sent from the background and what waits for the person (R-queue-022); an older app says "open to send". A tap on another desktop's alert switches there and lands on the item (a whole alert, or the notification list for a summary of several) — only on that tap, nothing switches by itself. An older app or an older page keeps watching the one desktop as before. A password-gated desktop is watched too, with this phone's own token for that desktop, sent to that desktop's saved address only (never a LAN address, never another desktop) and kept sealed on the phone until the desktop is removed or the link is switched off — unless the phone locks its desktop sign-ins (R-apk-027), when a newer app keeps it in memory only and no copy at rest (R-apk-028), and an older app is handed none. A desktop that refuses the token pauses its own link, says "signed out there — pair again" and is not asked again until the phone holds a new token; one this phone holds no token for pauses and says it needs signing in. A passive (kids') phone's token is never carried.
- asked: 2026-11-03 (owner)
- shipped: 3618b18f
- note: not yet tried on a real phone.

### R-connection-032 · shipped
On a newer Android app, a desktop paired over an encrypted link is reached over it on the Wi-Fi and never over plain HTTP: the app learns the desktop's key on a protected connection, then dials the desktop's encrypted port by itself from the plain Wi-Fi address the person typed (a typed `https://` bare IP is dialled as written and never matched to the pin; the screen offers "use <ip>"), and a key that does not match is refused with words ("the desktop's key changed, or someone is between: pair again by code") instead of "cannot reach". When the encrypted port is unreachable the app falls to the tailnet or says why; it never quietly drops to plain HTTP. The background link and the pull service follow the same rule with the page closed ("locked: open the app"). An older app, and a desktop that offers no encrypted port, keep plain HTTP with the warning of R-security-022.
- asked: 2026-11-03 (owner brief)
- shipped: 1da2c03a, b89402ae, aa2e3e3f
- note: the app's shell plugin (`ShellTls`) is the capability; the page detects it, never a version. Not tried on a phone.

### R-connection-033 · shipped
A phone with no Tailscale pairs with a desktop on the same Wi-Fi by typing the 8-character code or opening the QR's link with the system camera, and the code never crosses the network in the clear: the phone proves it knows the code and gets the token back sealed, so someone relaying on the Wi-Fi gets one guess per attempt and someone posing as the desktop at most five. With more than five codes open only the five newest pair this way; a phone holding an older one is told the desktop does not know it and to show a new QR. A page opened over plain Wi-Fi with a live code burns that code and shows no link; a code that already went out plain is dead on that phone. After 10 wrong tries a code stops working for this kind of pairing (it still works over the tailnet). An older desktop, one that does not speak encrypted pairing, still pairs the old way, after a question that says why it might be unsafe. A desktop that does speak it never takes a code over plain Wi-Fi: it cancels that code and the phone says so (change of 2026-12-03, commit 0763239fa; an app from before encrypted pairing, and a phone whose web view cannot run it, cannot pair over plain Wi-Fi with such a desktop and are told to use Tailscale, an updated app or the password in a browser). With no password set the redeem is refused as before and the code is not cancelled. The desktop needs a password; with none it refuses and says so. The phone also learns the desktop's address as the one it was asked with, not the desktop's tailnet or loopback address. Paired at a saved desktop's LAN address with Tailscale off, where that desktop is not set to use the LAN from this Wi-Fi, the phone changes no setting: it says there is no way there yet and offers the LAN settings.
- asked: 2026-11-03 (owner brief)
- shipped: db775c2b, 8ef8316f
- note: SECURITY.md lists the accepted residuals. Whether every camera app opens the waterplane link is not known. Not tried on a phone.

### R-connection-034 · shipped
The way out of a pinned desktop whose encrypted port is off: the desktop's row has "use plain HTTP for this desktop" (works with no connection, asks first, says what it costs and the way back), which drops the pin and sends that desktop over plain HTTP again; pairing it again by code puts the pin back. Nothing does this by itself, and a changed key leads with why and offers pairing by code first.
- asked: 2026-11-03 (owner brief)
- shipped: aa2e3e3f
- note: not yet tried on a real phone.

### R-connection-035 · shipped
A phone with no Tailscale still sees a desktop's images and downloads: the app asks for a short read ticket (one hour, renewed quietly) that is accepted only for those loads, only over the encrypted port, and only while the phone's sign-in exists, held to its scope (a passive phone gets what its token gets). Tickets are not written to logs and are stripped from shared links.
- asked: 2026-11-03 (owner brief)
- shipped: 3fdb8db0
- note: not yet tried on a real phone.

### R-connection-036 · shipped
Everything the connection strip shows small has meaningfully more behind its tap, and a chart comes
first: ping, route, connection, unsaved items, sends and data over 1h / 24h / 7d / 30d, with drops,
route moves and what is still waiting listed, and data split by where it went. Time the app was not
on screen is drawn as not measured, never as zero or offline.
- asked: 2026-11-06 (user request, screenshot of the strip)
- shipped: 47ed2f3d
### R-connection-037 · superseded
The summary report shows which hours of the day had no connection.
- asked: 2026-11-06
- superseded-by: R-monitoring-008
- note: not yet tried on a real phone.

### R-connection-038 · requested
Local LAN connections can use HTTPS, and setting it up takes a single screen without a cumbersome manual certificate step.
- asked: 2026-11-10

### R-connection-039 · shipped
Two linked screens let the user run a speed test and a connection test, showing how good the connection is and its throughput.
- asked: 2026-11-11
- shipped: 1d211dfec

### R-connection-040 · shipped
The connection screen shows either a loading state or a connecting state, never both at once.
- asked: 2026-11-12
- shipped: 09f1b2817


### R-connection-041 · shipped
The connection strip can be set to show only when something is wrong: the link is down or connecting, pings go unanswered, round trips are slow, the desktop is reached unprotected, a send is stuck, or the desktop is restarting; it stays a short while after, so a flapping link does not move the screen.
- asked: 2026-11-20
### R-connection-042 · shipped
The speed test draws a live throughput graph of download and upload over time, kept after the run.
- asked: 2026-11-21
- shipped: 60c481416, f74aee6d4


### R-connection-043 · requested
"Pair another phone" first asks what is on the other phone (the app and Tailscale, the app without Tailscale, Tailscale without the app, neither), each answer saying what the camera will open, and then draws only the QR that fits. The default is the app with Tailscale, whose QR opens the app straight away on Android and iPhone alike instead of a page in the browser.
- asked: 2026-12-11
