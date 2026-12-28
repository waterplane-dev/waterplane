import UIKit
import UniformTypeIdentifiers

/**
 * "Share to waterplane": copies what was shared into the app group's
 * `Shared/inbox/<id>/` and asks the app to open (`waterplane://share?id=<id>`).
 * The app does the rest (it moves the files into its own sandbox and hands
 * them to the page, which asks where they go) — and also looks at the inbox
 * whenever it comes to the front, so a share is not lost when this extension
 * is not allowed to open the app.
 *
 * Files are copied, never read into memory (an extension has ~120 MB). No
 * typing here: one line of status and, only if the app could not be opened,
 * a Done button.
 */
final class ShareViewController: UIViewController {
    static let group = "group.dev.waterplane.app"

    private let label = UILabel()
    private let button = UIButton(type: .system)

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(red: 0x0b / 255.0, green: 0x0d / 255.0, blue: 0x10 / 255.0, alpha: 1)
        label.text = "Sending to waterplane…"
        label.textColor = .white
        label.textAlignment = .center
        label.numberOfLines = 0
        label.font = .preferredFont(forTextStyle: .body)
        button.setTitle("Done", for: .normal)
        button.isHidden = true
        button.addTarget(self, action: #selector(finish), for: .touchUpInside)
        let stack = UIStackView(arrangedSubviews: [label, button])
        stack.axis = .vertical
        stack.spacing = 16
        stack.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(stack)
        NSLayoutConstraint.activate([
            stack.centerYAnchor.constraint(equalTo: view.centerYAnchor),
            stack.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 24),
            stack.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -24),
        ])
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        DispatchQueue.global(qos: .userInitiated).async { self.run() }
    }

    @objc private func finish() {
        extensionContext?.completeRequest(returningItems: nil)
    }

    private func say(_ text: String, done: Bool = false) {
        DispatchQueue.main.async {
            self.label.text = text
            self.button.isHidden = !done
        }
    }

    // MARK: - Collect

    private struct Entry { let name: String; let type: String; let size: Int64 }

    private func run() {
        guard let root = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: Self.group) else {
            say("waterplane could not be reached from here. Open waterplane and try again.", done: true)
            return
        }
        let id = UUID().uuidString.lowercased()
        let dir = root.appendingPathComponent("Shared/inbox/\(id)", isDirectory: true)
        do { try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true) } catch {
            say("Nothing could be saved.", done: true)
            return
        }

        var entries: [Entry] = []
        var texts: [String] = []
        let lock = NSLock()
        let items = (extensionContext?.inputItems as? [NSExtensionItem]) ?? []
        let group = DispatchGroup()
        var providers: [NSItemProvider] = []
        for item in items {
            if let t = item.attributedContentText?.string.trimmingCharacters(in: .whitespacesAndNewlines), !t.isEmpty,
               !(item.attachments ?? []).contains(where: { $0.hasItemConformingToTypeIdentifier(UTType.image.identifier) || $0.hasItemConformingToTypeIdentifier(UTType.movie.identifier) }) {
                texts.append(t)
            }
            providers.append(contentsOf: item.attachments ?? [])
        }
        for p in providers.prefix(50) {
            group.enter()
            take(p, into: dir) { entry, text in
                lock.lock()
                if let entry = entry { entries.append(entry) }
                if let text = text, !texts.contains(text) { texts.append(text) }
                lock.unlock()
                group.leave()
            }
        }
        group.wait()

        guard !entries.isEmpty || !texts.isEmpty else {
            try? FileManager.default.removeItem(at: dir)
            say("Nothing in that share could be read.", done: true)
            return
        }
        let meta: [String: Any] = [
            "files": entries.map { ["name": $0.name, "type": $0.type, "size": $0.size] },
            "text": texts.joined(separator: "\n"),
        ]
        if let data = try? JSONSerialization.data(withJSONObject: meta) {
            try? data.write(to: dir.appendingPathComponent("meta.json"), options: .atomic)
        }
        openApp(id: id)
    }

    /// One attachment: a file is copied in, a web link or text becomes text.
    private func take(_ p: NSItemProvider, into dir: URL, _ done: @escaping (Entry?, String?) -> Void) {
        let fileTypes: [UTType] = [.image, .movie, .audio, .pdf, .data]
        if p.hasItemConformingToTypeIdentifier(UTType.fileURL.identifier) {
            p.loadItem(forTypeIdentifier: UTType.fileURL.identifier, options: nil) { item, _ in
                guard let url = (item as? URL) ?? (item as? Data).flatMap({ URL(dataRepresentation: $0, relativeTo: nil) }),
                      url.isFileURL else { done(nil, nil); return }
                let scoped = url.startAccessingSecurityScopedResource()
                defer { if scoped { url.stopAccessingSecurityScopedResource() } }
                done(self.copy(url, suggested: p.suggestedName, into: dir), nil)
            }
        } else if p.hasItemConformingToTypeIdentifier(UTType.url.identifier),
                  !fileTypes.contains(where: { $0 != .data && p.hasItemConformingToTypeIdentifier($0.identifier) }) {
            p.loadItem(forTypeIdentifier: UTType.url.identifier, options: nil) { item, _ in
                let url = (item as? URL) ?? (item as? String).flatMap(URL.init(string:))
                done(nil, url?.absoluteString)
            }
        } else if let type = fileTypes.first(where: { $0 != .data && p.hasItemConformingToTypeIdentifier($0.identifier) })
                    ?? (p.hasItemConformingToTypeIdentifier(UTType.plainText.identifier) ? nil : p.registeredTypeIdentifiers.compactMap(UTType.init).first(where: { $0.conforms(to: .data) })) {
            p.loadFileRepresentation(forTypeIdentifier: type.identifier) { url, _ in
                guard let url = url else { done(nil, nil); return }
                done(self.copy(url, suggested: p.suggestedName, into: dir), nil)
            }
        } else if p.hasItemConformingToTypeIdentifier(UTType.plainText.identifier) {
            p.loadItem(forTypeIdentifier: UTType.plainText.identifier, options: nil) { item, _ in
                let s = (item as? String) ?? (item as? URL)?.absoluteString
                done(nil, s?.trimmingCharacters(in: .whitespacesAndNewlines))
            }
        } else {
            done(nil, nil)
        }
    }

    private func copy(_ src: URL, suggested: String?, into dir: URL) -> Entry? {
        var name = Self.safeName(src.lastPathComponent)
        if name == "shared", let s = suggested, !s.isEmpty { name = Self.safeName(s) }
        let ext = src.pathExtension
        if !ext.isEmpty && (name as NSString).pathExtension.isEmpty { name += "." + ext }
        let fm = FileManager.default
        var dest = dir.appendingPathComponent(name)
        var n = 2
        // meta.json is the extension's own manifest, written last: a shared file of that name would be overwritten.
        while fm.fileExists(atPath: dest.path) || dest.lastPathComponent.lowercased() == "meta.json" {
            let stem = (name as NSString).deletingPathExtension
            let e = (name as NSString).pathExtension
            dest = dir.appendingPathComponent(stem + "-\(n)" + (e.isEmpty ? "" : "." + e))
            n += 1
        }
        do { try fm.copyItem(at: src, to: dest) } catch { return nil }
        let size = ((try? fm.attributesOfItem(atPath: dest.path)[.size]) as? NSNumber)?.int64Value ?? 0
        let mime = UTType(filenameExtension: dest.pathExtension)?.preferredMIMEType ?? ""
        return Entry(name: dest.lastPathComponent, type: mime, size: size)
    }

    /// As Android's `ShellShare.safeName`: no directories, no control or
    /// reserved characters, no leading dots, at most 120 characters.
    static func safeName(_ raw: String) -> String {
        var n = raw.components(separatedBy: CharacterSet(charactersIn: "/\\")).last ?? ""
        let bad = CharacterSet.controlCharacters.union(CharacterSet(charactersIn: ":*?\"<>|"))
        n = String(n.unicodeScalars.map { bad.contains($0) ? "_" : Character($0) })
        while n.hasPrefix(".") { n.removeFirst() }
        n = n.trimmingCharacters(in: .whitespaces)
        if n.isEmpty { n = "shared" }
        if n.count > 120 { n = String(n.suffix(120)) }
        return n
    }

    // MARK: - Hand to the app

    /// An extension may not call `UIApplication.shared`; the responder chain
    /// still ends in the application, which is what every share extension that
    /// opens its app relies on. If the system refuses, the app finds the
    /// inbox the next time it comes to the front, and the person is told so.
    private func openApp(id: String) {
        guard let url = URL(string: "waterplane://share?id=\(id)") else { return }
        DispatchQueue.main.async {
            var r: UIResponder? = self
            while let cur = r {
                if let app = cur as? UIApplication {
                    app.open(url, options: [:]) { ok in
                        if ok { self.finish() } else { self.say("Saved. Open waterplane to finish.", done: true) }
                    }
                    return
                }
                r = cur.next
            }
            self.say("Saved. Open waterplane to finish.", done: true)
        }
    }
}
