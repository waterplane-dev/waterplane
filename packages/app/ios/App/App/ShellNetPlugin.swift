import Foundation
import Capacitor
import Network
import CoreLocation
import NetworkExtension
import UIKit

/**
 * `ShellNet` on iOS: which network the phone is on. Contract: `web/src/shellNet.ts` and the Android
 * `ShellNetPlugin.java` — `{transport, ssid|null, permission, vpn?, tailnet?}`.
 *
 *  - transport and "is there a path": `NWPathMonitor`.
 *  - tailnet: a `utun*` interface holding 100.64.0.0/10 or fd7a:115c:a1e0::/48. It is always a boolean,
 *    so a phone with Tailscale off says `false` and the page never guesses from the address's name.
 *  - vpn: a `utun*` interface with an IPv4 address (iOS keeps unaddressed utuns for itself) or a tailnet.
 *  - Wi-Fi name: `NEHotspotNetwork.fetchCurrent`, which needs the wifi-info entitlement AND location
 *    when-in-use. Without either the name is `null` and `permission` says why, never a guess.
 *
 * Pushed to the page as `window.shellNetChanged(<object>)`: debounced 500 ms, only on a change, retried
 * up to 20 s while the page has not defined it yet (cold start).
 */
@objc(ShellNetPlugin)
public class ShellNetPlugin: CAPPlugin, CAPBridgedPlugin, CLLocationManagerDelegate {
    public let identifier = "ShellNetPlugin"
    public let jsName = "ShellNet"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "current", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "requestLocation", returnType: CAPPluginReturnPromise),
    ]

    private let monitor = NWPathMonitor()
    private let monitorQueue = DispatchQueue(label: "dev.waterplane.shellnet")
    private var locationManager: CLLocationManager?
    private var askCalls: [CAPPluginCall] = []
    private var debounce: DispatchWorkItem?
    private var lastPushed: [String: Any]?
    private var pushGeneration = 0

    override public func load() {
        monitor.pathUpdateHandler = { [weak self] _ in self?.changed() }
        monitor.start(queue: monitorQueue)
        DispatchQueue.main.async {
            let lm = CLLocationManager()
            lm.delegate = self
            self.locationManager = lm
        }
        let nc = NotificationCenter.default
        // The Wi-Fi name can change under an unchanged path (a roam between two access points).
        nc.addObserver(forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main) { [weak self] _ in self?.changed() }
    }

    // MARK: - Methods

    @objc func current(_ call: CAPPluginCall) {
        read { call.resolve($0) }
    }

    @objc func requestLocation(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let lm = self.locationManager else { self.read { call.resolve($0) }; return }
            if lm.authorizationStatus == .notDetermined {
                self.askCalls.append(call)
                lm.requestWhenInUseAuthorization()
            } else {
                self.read { call.resolve($0) }
            }
        }
    }

    public func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        guard manager.authorizationStatus != .notDetermined else { return }
        let calls = askCalls
        askCalls = []
        for call in calls { read { call.resolve($0) } }
        changed()
    }

    // MARK: - Reading

    private func permission() -> String {
        guard CLLocationManager.locationServicesEnabled() else { return "denied" }
        switch CLLocationManager().authorizationStatus {
        case .notDetermined: return "prompt"
        case .authorizedAlways, .authorizedWhenInUse: return "granted"
        default: return "denied"
        }
    }

    /// The NetState as a JS-ready dictionary. Completes on the main queue.
    private func read(_ done: @escaping ([String: Any]) -> Void) {
        let path = monitor.currentPath
        let transport: String
        if path.status != .satisfied { transport = "none" }
        else if path.usesInterfaceType(.wifi) { transport = "wifi" }
        else if path.usesInterfaceType(.cellular) { transport = "cellular" }
        else { transport = "other" }
        let perm = permission()
        let (vpn, tailnet) = ShellNetPlugin.scanTunnels()
        var state: [String: Any] = ["transport": transport, "permission": perm, "vpn": vpn, "tailnet": tailnet]
        func finish(_ ssid: String?) {
            state["ssid"] = ssid ?? NSNull()
            DispatchQueue.main.async { done(state) }
        }
        guard transport == "wifi", perm == "granted" else { finish(nil); return }
        NEHotspotNetwork.fetchCurrent { net in
            let s = net?.ssid
            finish((s == nil || s!.isEmpty || s == "<unknown ssid>") ? nil : s)
        }
    }

    /// (a VPN-like tunnel is up, a tailnet address is held) from the interface list.
    static func scanTunnels() -> (Bool, Bool) {
        var head: UnsafeMutablePointer<ifaddrs>?
        guard getifaddrs(&head) == 0, let first = head else { return (false, false) }
        defer { freeifaddrs(head) }
        var vpn = false, tailnet = false
        var p: UnsafeMutablePointer<ifaddrs>? = first
        while let cur = p {
            defer { p = cur.pointee.ifa_next }
            let name = String(cString: cur.pointee.ifa_name)
            guard name.hasPrefix("utun"), (cur.pointee.ifa_flags & UInt32(IFF_UP)) != 0,
                  let sa = cur.pointee.ifa_addr else { continue }
            if sa.pointee.sa_family == UInt8(AF_INET) {
                vpn = true
                let a = sa.withMemoryRebound(to: sockaddr_in.self, capacity: 1) { UInt32(bigEndian: $0.pointee.sin_addr.s_addr) }
                if a & 0xFFC0_0000 == 0x6440_0000 { tailnet = true }   // 100.64.0.0/10
            } else if sa.pointee.sa_family == UInt8(AF_INET6) {
                let b = sa.withMemoryRebound(to: sockaddr_in6.self, capacity: 1) { withUnsafeBytes(of: $0.pointee.sin6_addr) { Array($0) } }
                if b.count == 16, b[0] == 0xfd, b[1] == 0x7a, b[2] == 0x11, b[3] == 0x5c, b[4] == 0xa1, b[5] == 0xe0 {  // fd7a:115c:a1e0::/48
                    tailnet = true; vpn = true
                }
            }
        }
        return (vpn, tailnet)
    }

    // MARK: - Pushing

    /// Something may have changed: re-read after 500 ms of quiet, push only if the state differs.
    private func changed() {
        DispatchQueue.main.async {
            self.debounce?.cancel()
            let item = DispatchWorkItem { [weak self] in
                self?.read { state in
                    guard let self = self else { return }
                    if let last = self.lastPushed, NSDictionary(dictionary: last).isEqual(to: state) { return }
                    self.lastPushed = state
                    self.pushGeneration += 1
                    self.push(state, generation: self.pushGeneration, attempt: 0)
                }
            }
            self.debounce = item
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.5, execute: item)
        }
    }

    /// `window.shellNetChanged(<object>)`; a falsy answer means the page is not ready, so retry (20 s).
    private func push(_ state: [String: Any], generation: Int, attempt: Int) {
        guard generation == pushGeneration, attempt < 20, let web = bridge?.webView,
              let data = try? JSONSerialization.data(withJSONObject: state),
              let json = String(data: data, encoding: .utf8) else { return }
        web.evaluateJavaScript("!!(window.shellNetChanged && window.shellNetChanged(\(json)))") { [weak self] result, _ in
            guard (result as? Bool) != true else { return }
            DispatchQueue.main.asyncAfter(deadline: .now() + 1) {
                self?.push(state, generation: generation, attempt: attempt + 1)
            }
        }
    }
}
