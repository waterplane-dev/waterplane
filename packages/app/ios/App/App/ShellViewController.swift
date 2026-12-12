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
