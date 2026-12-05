import Foundation
import Capacitor
import UIKit
import UserNotifications

/// `ShellPush` on iOS: APNs registration, the notification permission, and a tapped alert routed to
/// the page. iOS-only (Android's alerts come from `ShellLink`).
///
/// The page owns the flow (`web/src/push.ts`): it asks `requestPermission`, then `register` for the
/// device token, POSTs that token to the desktop (`/api/push/apns`), and only after the desktop took
/// it calls `enable`. `enabled` is this phone's "notifications on" — remembered here so every
/// desktop the page opens re-registers the same token. The desktop sends; this side only shows.
///
/// A tap hands `wp.target` (session id, `plugin:<id>`, `notif:<json>`, `host:<id>|…`, the same
/// strings Android's link hands over) to `window.shellOpen`, retried for 20 s on a cold start. The
/// page treats it as untrusted (`shellOpenTarget`): a tap only ever opens or switches, never acts.
/// In the foreground nothing extra is shown: the page already has the item in its feed.
@objc(ShellPushPlugin)
public class ShellPushPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "ShellPushPlugin"
    public let jsName = "ShellPush"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "requestPermission", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "register", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "enable", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "disable", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openSettings", returnType: CAPPluginReturnPromise),
    ]

    private static let enabledKey = "shellPush.enabled"
    /// A tap target longer than this is not ours (the host caps a payload at 4096 bytes).
    private static let maxTarget = 4096

    // Main-thread state: every access below hops to the main queue first.
    private static var token: String?
    private static var waiting: [CAPPluginCall] = []
    private static weak var live: ShellPushPlugin?
    private static var pendingTarget: String?
    private static let centerDelegate = CenterDelegate()

    /// Idempotent. Called from `load()`; AppDelegate may call it from `didFinishLaunching` too, which
    /// is what Apple asks for so a tap that LAUNCHED the app is delivered.
    static func installDelegate() {
        let center = UNUserNotificationCenter.current()
        if center.delegate !== centerDelegate { center.delegate = centerDelegate }
    }

    /// Runs on the main thread, after Capacitor's bridge init replaced the center's delegate with its
    /// own router (which drops a tap it has no handler for). Taking it back must not wait for a later
    /// main-queue turn: a launch tap may be delivered in this same pass.
    override public func load() {
        let take = {
            ShellPushPlugin.live = self
            ShellPushPlugin.installDelegate()
            if let t = ShellPushPlugin.pendingTarget {
                ShellPushPlugin.pendingTarget = nil
                self.openTarget(t)
            }
        }
        if Thread.isMainThread { take() } else { DispatchQueue.main.async(execute: take) }
    }

    private static var environment: String {
        #if DEBUG
        return "sandbox"
        #else
        return "production"
        #endif
    }

    private static var enabled: Bool {
        get { UserDefaults.standard.bool(forKey: enabledKey) }
        set { UserDefaults.standard.set(newValue, forKey: enabledKey) }
    }

    // MARK: - Page calls

    /// `{permission, enabled, token?, bundleId, env}`; permission is granted|denied|notDetermined|provisional|ephemeral.
    @objc func status(_ call: CAPPluginCall) {
        UNUserNotificationCenter.current().getNotificationSettings { s in
            let permission: String
            switch s.authorizationStatus {
            case .authorized: permission = "granted"
            case .denied: permission = "denied"
            case .provisional: permission = "provisional"
            case .ephemeral: permission = "ephemeral"
            default: permission = "notDetermined"
            }
            DispatchQueue.main.async {
                var out: [String: Any] = [
                    "permission": permission,
                    "enabled": ShellPushPlugin.enabled,
                    "bundleId": Bundle.main.bundleIdentifier ?? "",
                    "env": ShellPushPlugin.environment,
                ]
                if let t = ShellPushPlugin.token { out["token"] = t }
                call.resolve(out)
            }
        }
    }

    /// `{granted}`. Asks once; a refused permission answers false without asking again.
    @objc func requestPermission(_ call: CAPPluginCall) {
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge]) { granted, _ in
            call.resolve(["granted": granted])
        }
    }

    /// `{token, bundleId, env}` once APNs answers; rejects on a failed registration or after 30 s.
    @objc func register(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            ShellPushPlugin.waiting.append(call)
            UIApplication.shared.registerForRemoteNotifications()
            DispatchQueue.main.asyncAfter(deadline: .now() + 30) {
                guard let i = ShellPushPlugin.waiting.firstIndex(where: { $0 === call }) else { return }
                ShellPushPlugin.waiting.remove(at: i)
                call.reject("APNs did not answer in 30 s", "timeout")
            }
        }
    }

    /// The desktop took the token: notifications are on for this phone.
    @objc func enable(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            ShellPushPlugin.enabled = true
            call.resolve(["enabled": true])
        }
    }

    /// Off: forget the switch and give the token back to APNs, so every desktop still holding it
    /// is told `Unregistered` on its next send and drops it.
    @objc func disable(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            ShellPushPlugin.enabled = false
            ShellPushPlugin.token = nil
            UIApplication.shared.unregisterForRemoteNotifications()
            call.resolve(["enabled": false])
        }
    }

    /// The system's notification settings for this app (where a refused permission is changed).
    @objc func openSettings(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let name: String
            if #available(iOS 16.0, *) { name = UIApplication.openNotificationSettingsURLString } else { name = UIApplication.openSettingsURLString }
            guard let url = URL(string: name) else { call.resolve(["opened": false]); return }
            UIApplication.shared.open(url) { ok in call.resolve(["opened": ok]) }
        }
    }

    // MARK: - AppDelegate hooks

    /// Called by AppDelegate with the APNs device token.
    static func didRegister(deviceToken: Data) {
        let hex = deviceToken.map { String(format: "%02x", $0) }.joined()
        DispatchQueue.main.async {
            token = hex
            let calls = waiting
            waiting.removeAll()
            let out: [String: Any] = ["token": hex, "bundleId": Bundle.main.bundleIdentifier ?? "", "env": environment]
            for c in calls { c.resolve(out) }
        }
    }

    /// Called by AppDelegate when APNs registration fails.
    static func didFailToRegister(error: Error) {
        DispatchQueue.main.async {
            let calls = waiting
            waiting.removeAll()
            for c in calls { c.reject(error.localizedDescription, "registerFailed") }
        }
    }

    // MARK: - Taps

    fileprivate static func tapped(_ target: String) {
        guard !target.isEmpty, target.utf8.count <= maxTarget else { return }
        DispatchQueue.main.async {
            if let p = live, p.bridge?.webView != nil { p.openTarget(target) } else { pendingTarget = target }
        }
    }

    /// `window.shellOpen(target)`, retried every 0.5 s for 20 s while the page has not taken it
    /// (a cold start asks before the bundle has booted) — the shape of ShellViewController's calls.
    private func openTarget(_ target: String, attempt: Int = 0) {
        guard let web = bridge?.webView,
              let data = try? JSONSerialization.data(withJSONObject: [target]),
              let list = String(data: data, encoding: .utf8) else { return }
        let literal = String(list.dropFirst().dropLast())
        web.evaluateJavaScript("!!(window.shellOpen && window.shellOpen(\(literal)))") { result, _ in
            if (result as? Bool) == true || attempt >= 40 { return }
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { self.openTarget(target, attempt: attempt + 1) }
        }
    }
}

/// The notification center's delegate: quiet in the foreground, a tap routed to the page.
private final class CenterDelegate: NSObject, UNUserNotificationCenterDelegate {
    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification,
                                withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
        completionHandler([])
    }

    func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse,
                                withCompletionHandler completionHandler: @escaping () -> Void) {
        defer { completionHandler() }
        guard response.actionIdentifier == UNNotificationDefaultActionIdentifier else { return }
        let info = response.notification.request.content.userInfo
        guard let wp = info["wp"] as? [String: Any], let target = wp["target"] as? String else { return }
        ShellPushPlugin.tapped(target)
    }
}
