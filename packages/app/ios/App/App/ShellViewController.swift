import UIKit
import WebKit
import Capacitor

/**
 * The iOS shell's one screen — the counterpart of Android's `MainActivity`,
 * holding only what the basics need (docs/analysis/ios-shell-plan.md has the
 * class-by-class table of what was ported and what is Android-only).
 *
 * Three jobs, each one a thing the page cannot do for itself:
 *
 *  - **The keyboard resizes the page, it does not cover it.** WKWebView's
 *    default is to leave the layout viewport full height and pan the document
 *    so the focused field shows — which pushes the app's header off the top and
 *    leaves the composer's send row under the keyboard's suggestion bar.
 *    Android gets `resizes-content` from the window; here the WebView's frame
 *    is shortened by exactly the keyboard's overlap, so `innerHeight` shrinks
 *    and the web layer's own flex layout puts the composer on top of it. The
 *    frame now ends above the home indicator, so `env(safe-area-inset-bottom)`
 *    drops to 0 by itself — no double gap.
 *
 *  - **A resume wakes the socket.** `ws.ts` checks its socket on viewport
 *    events; iOS suspends the process a few seconds after it leaves the
 *    screen, and the socket it comes back with may be one the OS already tore
 *    down. `shellNudge("resume")` is the same call Android makes, guarded at
 *    the far end so a bundle that predates it is no worse off.
 *
 *  - **`waterplane://pair?…` reaches the page.** Same contract as Android:
 *    `window.shellPair(url)` answers truthy once it has looked at the link, and
 *    a falsy answer (bundle not booted yet, cold start) is retried for 20 s.
 *
 * External links need nothing here: Capacitor's navigation delegate already
 * hands any top-level navigation off the app's own origin to the system
 * (`UIApplication.open`), which is what `openExternal.ts` relies on.
 */
class ShellViewController: CAPBridgeViewController {
    /// Points of the WebView the docked keyboard currently covers.
    private var keyboardOverlap: CGFloat = 0

    /// `#0b0d10`, the app's background — what shows for the frames before the
    /// bundle paints and behind the keyboard while it animates.
    private static let background = UIColor(red: 0x0b / 255.0, green: 0x0d / 255.0, blue: 0x10 / 255.0, alpha: 1)

    /// The page's resolved theme, "dark" or "light", as last reported.
    private var pageTheme = "dark"
    /// True while the page shows its full-screen media viewer (`<html data-viewer>`):
    /// a near-black scrim in both themes, so the clock stays light over it.
    private var viewerOpen = false

    /// The launch check of an over-the-air bundle (`ShellUpdatePlugin.swift`), run before
    /// Capacitor reads the stored path: a download that does not verify against the pinned
    /// keys, a new binary, or three launches that never reached `markHealthy` all start on
    /// the bundle inside the app.
    ///
    /// An App Store build has no over-the-air updates (`ShellUpdatePlugin.swift` is compiled
    /// only with DEBUG or WP_OTA): it always starts on the bundle inside the app, whatever
    /// path Capacitor's own `WebView` plugin may have persisted.
    override func instanceDescriptor() -> InstanceDescriptor {
        #if DEBUG || WP_OTA
        let verified = ShellUpdateBoot.launchCheck()
        return ShellUpdateBoot.settle(super.instanceDescriptor(), verified: verified)
        #else
        let d = super.instanceDescriptor()
        d.appLocation = InstanceDescriptor().appLocation
        return d
        #endif
    }

    #if DEBUG
    /// Xcode builds only; no store build carries any of this.
    /// `-wpDemo` (or env WP_DEMO=1): open the built-in demo by URL (`?demo=first-look`,
    /// demo/mode.ts) even when a desktop is paired, so an App Review film never shows the owner's
    /// real desktop and the pairing is left alone.
    /// env WP_AUTOPLAY=1 (implies the demo; `ios-demo-film.sh` sets it through devicectl): the page
    /// walks the demo by itself (`DemoAutoplay.script`), so the film needs no UI test and the phone
    /// never asks for the XCTest passcode.
    override func viewDidLoad() {
        super.viewDidLoad()
        let env = ProcessInfo.processInfo.environment
        let autoplay = env["WP_AUTOPLAY"] == "1"
        guard autoplay || env["WP_DEMO"] == "1" || ProcessInfo.processInfo.arguments.contains("-wpDemo"),
              let base = bridge?.config.serverURL.absoluteString,
              let url = URL(string: base + "/?demo=first-look") else { return }
        if autoplay {
            webView?.configuration.userContentController.addUserScript(
                WKUserScript(source: DemoAutoplay.script, injectionTime: .atDocumentEnd, forMainFrameOnly: true))
        }
        webView?.load(URLRequest(url: url))
    }
    #endif

    override func capacitorDidLoad() {
        gateBridgeToMainFrame()
        bridge?.registerPluginInstance(ShellSavePlugin())
        bridge?.registerPluginInstance(ShellKeystorePlugin())
        bridge?.registerPluginInstance(ShellNetPlugin())
        bridge?.registerPluginInstance(ShellPullPlugin())
        #if DEBUG || WP_OTA
        bridge?.registerPluginInstance(ShellUpdatePlugin())
        #endif
        bridge?.registerPluginInstance(ShellPushPlugin())

        webView?.isOpaque = false
        paint(Self.background)
        followPageTheme()

        let nc = NotificationCenter.default
        nc.addObserver(self, selector: #selector(keyboardWillChangeFrame(_:)),
                       name: UIResponder.keyboardWillChangeFrameNotification, object: nil)
        nc.addObserver(self, selector: #selector(keyboardWillHide(_:)),
                       name: UIResponder.keyboardWillHideNotification, object: nil)
        nc.addObserver(self, selector: #selector(didBecomeActive),
                       name: UIApplication.didBecomeActiveNotification, object: nil)
    }

    // MARK: - Who may call a plugin

    /// WKWebView exposes `webkit.messageHandlers.bridge` to every frame, and Capacitor's
    /// handler never asks which one posted. A sandboxed artifact in the gallery
    /// (`<iframe sandbox="allow-scripts">`) could then drive every Shell* plugin, as
    /// ShellUpdate's `applyNow`. Android's origin rules keep that frame out; here the
    /// handler is wrapped so a message from any frame but the main one is dropped.
    private func gateBridgeToMainFrame() {
        guard let handler = (bridge as? CapacitorBridge)?.webViewDelegationHandler,
              let ucc = webView?.configuration.userContentController else { return }
        ucc.removeScriptMessageHandler(forName: "bridge")
        ucc.add(MainFrameGate(handler), name: "bridge")
    }

    // MARK: - Theme

    /// The status bar's icons follow the PAGE's theme, not the phone's: the
    /// app has its own light/dark/system choice, and a light page under
    /// light-content icons hides the clock. Android hears this through
    /// `ShellAndroidInterface.setTheme`; here the shell reads the same two
    /// facts `theme.ts` already writes — `<html data-theme>` and
    /// `<meta name="theme-color">` — so no web contract is added or faked.
    override var preferredStatusBarStyle: UIStatusBarStyle {
        pageTheme == "light" && !viewerOpen ? .darkContent : .lightContent
    }

    private static let themeScript = """
    (function () {
      var post = function () {
        var m = document.querySelector('meta[name="theme-color"]');
        window.webkit.messageHandlers.shellTheme.postMessage({
          theme: document.documentElement.getAttribute('data-theme') || '',
          viewer: document.documentElement.hasAttribute('data-viewer'),
          bg: m ? m.getAttribute('content') || '' : ''
        });
      };
      new MutationObserver(post).observe(document.documentElement,
        { attributes: true, attributeFilter: ['data-theme', 'data-viewer'], subtree: false });
      post();
    })();
    """

    private func followPageTheme() {
        guard let ucc = webView?.configuration.userContentController else { return }
        ucc.add(ThemeListener(self), name: "shellTheme")
        ucc.addUserScript(WKUserScript(source: Self.themeScript, injectionTime: .atDocumentEnd, forMainFrameOnly: true))
    }

    fileprivate func pageThemeChanged(theme: String, bg: String, viewer: Bool) {
        if viewer != viewerOpen {
            viewerOpen = viewer
            setNeedsStatusBarAppearanceUpdate()
        }
        if theme == "light" || theme == "dark", theme != pageTheme {
            pageTheme = theme
            setNeedsStatusBarAppearanceUpdate()
        }
        if let color = Self.color(hex: bg) { paint(color) }
    }

    /// What shows behind the page — before it paints, and under the keyboard.
    private func paint(_ color: UIColor) {
        view.backgroundColor = color
        webView?.backgroundColor = color
        webView?.scrollView.backgroundColor = color
    }

    private static func color(hex: String) -> UIColor? {
        var s = hex.trimmingCharacters(in: .whitespaces)
        guard s.hasPrefix("#") else { return nil }
        s.removeFirst()
        guard s.count == 6, let v = UInt32(s, radix: 16) else { return nil }
        return UIColor(red: CGFloat((v >> 16) & 0xff) / 255, green: CGFloat((v >> 8) & 0xff) / 255,
                       blue: CGFloat(v & 0xff) / 255, alpha: 1)
    }

    // MARK: - Keyboard

    @objc private func keyboardWillChangeFrame(_ note: Notification) {
        guard let end = (note.userInfo?[UIResponder.keyboardFrameEndUserInfoKey] as? NSValue)?.cgRectValue,
              let win = view.window else { return }
        let kb = win.convert(end, from: win.screen.coordinateSpace)
        // A keyboard sliding off the bottom, or an undocked/floating one that
        // does not reach the bottom edge, covers nothing the layout must avoid.
        let docked = kb.maxY >= win.bounds.maxY - 1
        setOverlap(docked ? max(0, win.bounds.maxY - kb.minY) : 0, note)
    }

    @objc private func keyboardWillHide(_ note: Notification) {
        setOverlap(0, note)
    }

    private func setOverlap(_ overlap: CGFloat, _ note: Notification) {
        guard overlap != keyboardOverlap else { return }
        keyboardOverlap = overlap
        let duration = (note.userInfo?[UIResponder.keyboardAnimationDurationUserInfoKey] as? Double) ?? 0.25
        UIView.animate(withDuration: duration) { self.applyFrame() }
    }

    private func applyFrame() {
        guard let win = view.window else { return }
        var f = win.bounds
        f.size.height -= keyboardOverlap
        view.frame = f
    }

    override func viewWillTransition(to size: CGSize, with coordinator: UIViewControllerTransitionCoordinator) {
        super.viewWillTransition(to: size, with: coordinator)
        coordinator.animate(alongsideTransition: nil) { _ in self.applyFrame() }
    }

    // MARK: - Calls into the page

    @objc private func didBecomeActive() {
        callWindow("shellNudge", arg: "resume")
        takeShares()
    }

    /// Everything the share extension left in the app group — from a
    /// `waterplane://share?id=…` link or just from coming to the front (the
    /// extension may not be allowed to open the app). Each share goes to the
    /// page as `window.shellShare(json)`, retried like the pair link.
    func takeShares() {
        ShellShare.sweep()
        for id in ShellShare.pendingIds() {
            guard let json = ShellShare.take(id: id, bridge: bridge) else { continue }
            openShare(json)
        }
    }

    private func openShare(_ json: String, attempt: Int = 0) {
        callWindow("shellShare", arg: json) { took in
            guard !took, attempt < 40 else { return }
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) {
                self.openShare(json, attempt: attempt + 1)
            }
        }
    }

    /// A `waterplane://pair?…` link, from a cold start or while running.
    func openPairLink(_ url: URL, attempt: Int = 0) {
        callWindow("shellPair", arg: url.absoluteString) { took in
            guard !took, attempt < 40 else { return }
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) {
                self.openPairLink(url, attempt: attempt + 1)
            }
        }
    }

    /// `window.<fn>(<arg>)` if the page defines it — the one shape every push
    /// from this shell into the page takes, as on Android (`callWindow`).
    /// `fn` is a bare global name, never input; `arg` is JSON-encoded.
    private func callWindow(_ fn: String, arg: String, done: ((Bool) -> Void)? = nil) {
        guard let web = webView,
              let data = try? JSONSerialization.data(withJSONObject: [arg]),
              let list = String(data: data, encoding: .utf8) else { done?(false); return }
        let literal = String(list.dropFirst().dropLast())
        let js = "!!(window.\(fn) && window.\(fn)(\(literal)))"
        web.evaluateJavaScript(js) { result, _ in done?((result as? Bool) ?? false) }
    }
}

/// Forwards a script message to Capacitor's handler only when the main frame sent it.
private final class MainFrameGate: NSObject, WKScriptMessageHandler {
    private let inner: WKScriptMessageHandler
    init(_ inner: WKScriptMessageHandler) { self.inner = inner }

    func userContentController(_ ucc: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame else { return }
        inner.userContentController(ucc, didReceive: message)
    }
}

/// `WKUserContentController` retains its handlers; this weak hop keeps it from
/// retaining the view controller too.
private final class ThemeListener: NSObject, WKScriptMessageHandler {
    weak var owner: ShellViewController?
    init(_ owner: ShellViewController) { self.owner = owner }

    func userContentController(_ ucc: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, let body = message.body as? [String: Any] else { return }
        owner?.pageThemeChanged(theme: body["theme"] as? String ?? "", bg: body["bg"] as? String ?? "", viewer: body["viewer"] as? Bool ?? false)
    }
}

#if DEBUG
/// The demo walk for the App Review film, run inside the page (see `viewDidLoad`). Same route as
/// AppUITests/DemoFlowUITests: repo list, a todo-garden session to its screenshot notice, then the
/// "More to try" tour (tokens and cost, context window, notifications). Every step but the first
/// is tolerant: a missing control is logged as `[autoplay]` in the console and skipped.
enum DemoAutoplay {
    static let script = #"""
(function () {
  if (!/[?&]demo=/.test(location.search) || window.__wpAutoplay) return;
  window.__wpAutoplay = true;
  const log = (m) => console.log("[autoplay] " + m);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const lab = (el) => ((el.getAttribute("aria-label") || "") + " " + (el.textContent || "")).trim();
  async function find(sel, pred, ms) {
    const end = Date.now() + (ms || 20000);
    while (Date.now() < end) {
      const el = [...document.querySelectorAll(sel)].find((e) => vis(e) && pred(e));
      if (el) return el;
      await sleep(300);
    }
    return null;
  }
  async function press(el, name) {
    el.scrollIntoView({ block: "center", behavior: "smooth" });
    await sleep(700);
    el.click();
    log("tap " + name);
  }
  async function tap(txt, ms) {
    const el = await find("button,[role=button],a", (e) => lab(e).includes(txt), ms);
    if (!el) { log("not found: " + txt); return false; }
    await press(el, txt);
    return true;
  }
  async function back() {
    const el = await find("button", (e) => (e.getAttribute("aria-label") || "").toLowerCase() === "back", 5000);
    if (el) await press(el, "back"); else log("no back key");
    await sleep(2000);
  }
  async function waitText(txt, ms) {
    const end = Date.now() + ms;
    while (Date.now() < end) { if ((document.body.innerText || "").includes(txt)) return true; await sleep(500); }
    log("text never showed: " + txt);
    return false;
  }
  function scrollDown() {
    const all = [...document.querySelectorAll("*")].filter((e) => vis(e) && e.scrollHeight > e.clientHeight + 40
      && /(auto|scroll)/.test(getComputedStyle(e).overflowY));
    const box = all.sort((a, b) => b.clientHeight - a.clientHeight)[0] || document.scrollingElement;
    box.scrollBy({ top: 450, behavior: "smooth" });
  }
  async function newSessionIn(repo) {
    const name = await find("*", (e) => e.children.length === 0 && (e.textContent || "").trim() === repo, 15000);
    const buttons = [...document.querySelectorAll("button")].filter((b) => vis(b) && lab(b).includes("New session"));
    if (!name) { log("repo not found: " + repo); return buttons[0] || null; }
    const top = name.getBoundingClientRect().top - 4;
    return buttons.filter((b) => b.getBoundingClientRect().top >= top)
      .sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)[0] || buttons[0] || null;
  }
  async function run() {
    log("start");
    await sleep(6000); // the repo list, read
    if (!(await waitText("todo-garden", 20000))) { log("not the demo; stopping"); return; }
    const ns = await newSessionIn("todo-garden");
    if (ns) await press(ns, "New session (todo-garden)");
    await sleep(5000);
    if (await tap("Start todo-garden", 8000)) await sleep(3000);
    await waitText("New screenshot in todo-garden", 6000);
    await sleep(6000);
    if (await tap("More to try")) {
      await sleep(5000);
      if (await tap("Tokens and cost")) { await sleep(6000); scrollDown(); await sleep(5000); await back(); }
      if (await tap("Context window")) { await sleep(6000); scrollDown(); await sleep(4000); await back(); }
      // The last tour stop opens the session as a chat; the film ends there.
      if (await tap("Read it like a chat", 5000)) { await sleep(6000); scrollDown(); }
    }
    await sleep(6000);
    log("done");
  }
  run().catch((e) => log("error " + (e && e.message)));
})();
"""#
}
#endif
