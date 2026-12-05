import Foundation
import Capacitor

/**
 * The app's half of "Share to waterplane" (the extension is `ShareExtension/`).
 *
 * The extension leaves `Shared/inbox/<id>/{files…, meta.json}` in the app
 * group. The page cannot read the group container (Capacitor serves only the
 * app's own sandbox under `/_capacitor_file_/`), so each share is MOVED into
 * `Library/Caches/share/<id>/` and handed over as the same JSON Android builds:
 * `{ files: [{ url, name, type, size }], text }`, each url on the page's own
 * origin. Nothing here decides where a share goes — the page asks.
 */
enum ShellShare {
    static let group = "group.dev.waterplane.app"
    private static let maxAge: TimeInterval = 24 * 3600

    private static var groupInbox: URL? {
        FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group)?
            .appendingPathComponent("Shared/inbox", isDirectory: true)
    }

    private static var cacheRoot: URL? {
        FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first?
            .appendingPathComponent("share", isDirectory: true)
    }

    /// Anything older than a day, in the group inbox and in the app's own copy.
    static func sweep() {
        let fm = FileManager.default
        let cutoff = Date().addingTimeInterval(-maxAge)
        for root in [groupInbox, cacheRoot].compactMap({ $0 }) {
            let kids = (try? fm.contentsOfDirectory(at: root, includingPropertiesForKeys: [.contentModificationDateKey])) ?? []
            for k in kids {
                let m = (try? k.resourceValues(forKeys: [.contentModificationDateKey]))?.contentModificationDate ?? .distantPast
                if m < cutoff { try? fm.removeItem(at: k) }
            }
        }
    }

    /// Ids waiting in the group inbox (a UUID each, nothing else is trusted as one).
    static func pendingIds() -> [String] {
        guard let root = groupInbox,
              let kids = try? FileManager.default.contentsOfDirectory(atPath: root.path) else { return [] }
        return kids.filter(isId).sorted()
    }

    static func isId(_ s: String) -> Bool { UUID(uuidString: s) != nil }

    /// Moves one share into the app's sandbox and returns the JSON for
    /// `window.shellShare`, or nil when there is nothing readable in it. The
    /// group copy is gone either way.
    static func take(id: String, bridge: CAPBridgeProtocol?) -> String? {
        guard isId(id), let src = groupInbox?.appendingPathComponent(id, isDirectory: true),
              let root = cacheRoot, let bridge = bridge else { return nil }
        let fm = FileManager.default
        // No meta.json yet: the extension is still copying; the sweep ends a dead one.
        guard fm.fileExists(atPath: src.appendingPathComponent("meta.json").path) else { return nil }
        defer { try? fm.removeItem(at: src) }
        guard let metaData = try? Data(contentsOf: src.appendingPathComponent("meta.json")),
              let meta = (try? JSONSerialization.jsonObject(with: metaData)) as? [String: Any] else { return nil }
        let dest = root.appendingPathComponent(id, isDirectory: true)
        try? fm.createDirectory(at: dest, withIntermediateDirectories: true)

        var files: [[String: Any]] = []
        for f in (meta["files"] as? [[String: Any]]) ?? [] {
            // meta.json came from another process: take only a bare file name.
            guard let name = f["name"] as? String, !name.isEmpty, name == (name as NSString).lastPathComponent,
                  name != "meta.json", !name.hasPrefix(".") else { continue }
            let from = src.appendingPathComponent(name)
            let to = dest.appendingPathComponent(name)
            guard fm.fileExists(atPath: from.path) else { continue }
            try? fm.removeItem(at: to)
            do { try fm.moveItem(at: from, to: to) } catch { continue }
            guard let url = bridge.portablePath(fromLocalURL: to) else { continue }
            let size = ((try? fm.attributesOfItem(atPath: to.path)[.size]) as? NSNumber)?.int64Value ?? 0
            files.append(["url": url.absoluteString, "name": name, "type": f["type"] as? String ?? "", "size": size])
        }
        let text = (meta["text"] as? String ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        if files.isEmpty && text.isEmpty { return nil }
        let out: [String: Any] = ["files": files, "text": text]
        guard let data = try? JSONSerialization.data(withJSONObject: out) else { return nil }
        return String(data: data, encoding: .utf8)
    }
}
