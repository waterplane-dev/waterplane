import Foundation
import Capacitor
import WebKit

/**
 * `ShellPull` on iOS — background downloads. The page's half is `web/src/nativePull.ts`
 * and `pull/`; the Android half is `ShellPullPlugin.java` + `ShellPullService.java`. Same
 * seven calls (enqueue, cancel, discard, publish, setAuto, setDropAfterSave, list) and the
 * same `pullChanged {items}` event; rows carry the same fields. The LIST is the truth, the
 * event a courtesy (a suspended page misses events).
 *
 * How it differs from Android, and why:
 *
 *  - Engine: ONE background `URLSession` (`dev.waterplane.app.pull`), so iOS keeps the
 *    transfers going while the app is suspended and relaunches it to deliver the result
 *    (`AppDelegate` -> `handleBackgroundEvents`, whose completion handler is held until
 *    `urlSessionDidFinishEvents`). There is no foreground service and no notification.
 *  - Resume: Android appends to a `.part` file with `Range: bytes=<have>-` + `If-Range: <etag>`.
 *    A background session cannot stream-append to a file of ours, so the mapping is this: a
 *    transfer that stops (cancel, error, relaunch) leaves URLSession's RESUME DATA, kept as
 *    `<id>.resume`, and the retry is `downloadTask(withResumeData:)`. URLSession itself sends
 *    the `Range` and `If-Range` (with the ETag it saw) and starts over on a 200, which is
 *    the same guarantee as the Android pair. A 416 drops the resume data and starts clean.
 *    Attempt cap 50 and the 2..120 s backoff are Android's; an attempt that moved bytes
 *    resets the count.
 *  - Auth, Android's rules exactly: `Authorization: Bearer` is sent only for a desktop whose
 *    TLS pin the shell holds. iOS holds no pins (no ShellTls), so it is NEVER sent here; the
 *    conservative branch. The LAN-gate cookie is borrowed from the WebView
 *    (`WKHTTPCookieStore`) and sent as `Cookie`, dropped again on a redirect to another host.
 *    `mayDial` is Android's `ShellRoute.mayDial`: refuses only a desktop that holds a pin on an
 *    unprotected address; with no pin it dials as it always did. Since iOS never holds a pin
 *    it always says yes. Page-less ADOPTION of `pull.new` frames (Android's link service) is
 *    not ported — it needs the background link — so every row here was asked for by the page.
 *  - Saving: Android publishes into MediaStore Downloads. Here the file is copied into the
 *    app's Documents folder (what the Files app shows as On My iPhone / waterplane), with
 *    `ShellSavePlugin`'s naming: a collision becomes `name (2).ext`, and `where` is
 *    `On My iPhone/waterplane/<name>`. The two files duplicate three small helpers on
 *    purpose (ShellSavePlugin's are private and not this package's to edit).
 *  - `path` (finished file inside Application Support) is what the page turns into an
 *    `<img src>`; bytes never cross the bridge.
 *  - No APK/install fields: nothing here installs anything.
 */
@objc(ShellPullPlugin)
public class ShellPullPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "ShellPullPlugin"
    public let jsName = "ShellPull"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "enqueue", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "cancel", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "discard", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "publish", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setAuto", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setDropAfterSave", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "list", returnType: CAPPluginReturnPromise),
    ]

    public override func load() {
        PullEngine.shared.watcher = { [weak self] items in
            DispatchQueue.main.async { self?.notifyListeners("pullChanged", data: ["items": items]) }
        }
        // Reattach to transfers iOS kept running while we were gone.
        PullEngine.shared.start()
    }

    /// Called by AppDelegate when iOS relaunches the app for a background URLSession.
    static func handleBackgroundEvents(identifier: String, completion: @escaping () -> Void) {
        guard identifier == PullEngine.sessionId else { completion(); return }
        PullEngine.shared.holdBackgroundCompletion(completion)
    }

    @objc func enqueue(_ call: CAPPluginCall) {
        let id = call.getString("id") ?? ""
        let url = call.getString("url") ?? ""
        guard !id.isEmpty, !url.isEmpty, let name = PullFiles.cleanName(call.getString("name")) else {
            call.reject("bad arguments"); return
        }
        guard let u = URL(string: url), let s = u.scheme?.lowercased(), (s == "http" || s == "https"), u.host != nil else {
            // Screen-scraped text is not a link, and nothing else is a download.
            call.reject("only http(s) downloads"); return
        }
        let hostId = call.getString("hostId")
        if let h = hostId, !PullFiles.isHostId(h) { call.reject("bad arguments"); return }
        let size = Int64(call.getDouble("size") ?? 0)
        PullEngine.shared.enqueue(
            id: id, url: url, name: name, mime: call.getString("mime") ?? "",
            size: size, etag: call.getString("etag") ?? "",
            autoSave: call.getBool("autoSave") ?? false, hostId: hostId)
        PullEngine.shared.state { call.resolve($0) }
    }

    @objc func cancel(_ call: CAPPluginCall) {
        guard let id = call.getString("id") else { call.reject("bad arguments"); return }
        PullEngine.shared.cancel(id)
        call.resolve()
    }

    @objc func discard(_ call: CAPPluginCall) {
        guard let id = call.getString("id") else { call.reject("bad arguments"); return }
        PullEngine.shared.discard(id)
        call.resolve()
    }

    @objc func publish(_ call: CAPPluginCall) {
        guard let id = call.getString("id") else { call.reject("bad arguments"); return }
        PullEngine.shared.publish(id: id, andDrop: true) { err in
            if let err = err { call.reject(err) } else { call.resolve() }
        }
    }

    @objc func setAuto(_ call: CAPPluginCall) {
        // No link service on iOS adopts `pull.new` behind the page's back, so the switch
        // has nothing to gate; it is kept so the page's mirror call has an answer.
        UserDefaults.standard.set(call.getBool("on") ?? true, forKey: "wp.pull.auto")
        call.resolve()
    }

    @objc func setDropAfterSave(_ call: CAPPluginCall) {
        let on = call.getBool("on") ?? true
        UserDefaults.standard.set(on, forKey: "wp.pull.dropAfterSave")
        if on { PullEngine.shared.dropAll() }
        call.resolve()
    }

    @objc func list(_ call: CAPPluginCall) {
        PullEngine.shared.state { call.resolve($0) }
    }
}

// MARK: - Shared naming (ShellSavePlugin's rules)

enum PullFiles {
    /// What the Files app calls the Documents folder of this app (ShellSavePlugin.shownAs).
    static let shownAs = "On My iPhone/waterplane"
    static var fm: FileManager { FileManager.default }

    static var documents: URL { fm.urls(for: .documentDirectory, in: .userDomainMask)[0] }

    /// Rows and bytes live here. Not Documents: the person sees that folder.
    static var dir: URL {
        let base = fm.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        return base.appendingPathComponent("pull", isDirectory: true)
    }

    /// `shared/hosts.ts isHostId`: `^[a-z0-9]{4,16}$`.
    static func isHostId(_ s: String) -> Bool {
        (4...16).contains(s.count) && s.allSatisfy { ($0 >= "a" && $0 <= "z") || ($0 >= "0" && $0 <= "9") }
    }

    /// A file name the person can see, never a path (ShellSavePlugin.cleanName).
    static func cleanName(_ raw: String?) -> String? {
        guard let raw = raw else { return nil }
        let base = raw.split(whereSeparator: { $0 == "/" || $0 == "\\" }).last.map(String.init) ?? ""
        let name = base.trimmingCharacters(in: .whitespacesAndNewlines)
        if name.isEmpty || name.hasPrefix(".") { return nil }
        return name
    }

    static func split(_ name: String) -> (stem: String, ext: String) {
        let ns = name as NSString
        let ext = ns.pathExtension
        return (ext.isEmpty ? name : ns.deletingPathExtension, ext.isEmpty ? "" : "." + ext)
    }

    /// `name`, or `stem (n).ext` — the first free one (ShellSavePlugin.freeName).
    static func freeName(_ name: String) -> URL {
        var url = documents.appendingPathComponent(name)
        let (stem, ext) = split(name)
        var n = 2
        while fm.fileExists(atPath: url.path) {
            url = documents.appendingPathComponent("\(stem) (\(n))\(ext)")
            n += 1
        }
        return url
    }

    /// A filename for an id: ids are the page's, so never used as a path.
    static func stem(_ id: String) -> String {
        Data(id.utf8).base64EncodedString()
            .replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
    }
}

// MARK: - Route rule (ShellRoute.mayDial)

enum PullRoute {
    /// Android: a desktop that holds a pin is never dialled on an unprotected address.
    /// With no pin, it dials as it always did. iOS holds no pin, so this is the no-pin branch.
    static func mayDial(url: String, holdsPin: Bool) -> Bool {
        if !holdsPin { return true }
        return isProtected(url: url, pinned: true)
    }

    static func isProtected(url: String, pinned: Bool) -> Bool {
        guard let u = URL(string: url), let host = u.host?.lowercased() else { return false }
        if host == "localhost" || host == "::1" || host.hasPrefix("127.") { return true }
        let name = host.hasSuffix(".ts.net")
        if u.scheme?.lowercased() == "https" { return name || pinned }
        return name || isTailnetAddress(host)
    }

    private static func isTailnetAddress(_ h: String) -> Bool {
        if h.hasPrefix("fd7a:115c:a1e0:") { return true }
        let p = h.split(separator: ".", omittingEmptySubsequences: false)
        guard p.count == 4, let a = Int(p[0]), let b = Int(p[1]), p.allSatisfy({ Int($0) != nil }) else { return false }
        return a == 100 && (b & 0xc0) == 64
    }
}

// MARK: - Engine

private struct PullRow: Codable {
    var id: String
    var url: String
    var name: String
    var mime: String = ""
    var size: Int64 = 0
    var received: Int64 = 0
    var etag: String = ""
    var autoSave: Bool = false
    var state: String = "queued"   // queued | downloading | paused | done | failed
    var error: String = ""
    var `where`: String = ""
    var attempts: Int = 0
    var nextAt: Int64 = 0
    var updatedAt: Int64 = 0
    var droppedAt: Int64?
    var hostId: String?
}

final class PullEngine: NSObject, URLSessionDownloadDelegate, URLSessionTaskDelegate {
    static let shared = PullEngine()
    static let sessionId = "dev.waterplane.app.pull"

    private static let maxAttempts = 50
    private static let backoff: [Int64] = [2_000, 5_000, 10_000, 20_000, 30_000, 60_000, 120_000]
    private static let maxRunning = 3

    var watcher: (([[String: Any]]) -> Void)?

    private let q = DispatchQueue(label: "dev.waterplane.app.pull.engine")
    private let delegateQueue = OperationQueue()
    private var rows: [String: PullRow] = [:]
    private var loaded = false
    private var session: URLSession!
    private var bgCompletion: (() -> Void)?
    private var startReceived: [String: Int64] = [:]
    private var lastEmit: Date = .distantPast
    private var lastPersist: Date = .distantPast
    private var starting: Set<String> = []

    private var fm: FileManager { PullFiles.fm }
    private var dir: URL { PullFiles.dir }
    private var rowsFile: URL { dir.appendingPathComponent("rows.json") }
    private func bin(_ id: String) -> URL { dir.appendingPathComponent(PullFiles.stem(id) + ".bin") }
    private func resumeFile(_ id: String) -> URL { dir.appendingPathComponent(PullFiles.stem(id) + ".resume") }

    private override init() {
        super.init()
        delegateQueue.underlyingQueue = q
        delegateQueue.maxConcurrentOperationCount = 1
    }

    private func now() -> Int64 { Int64(Date().timeIntervalSince1970 * 1000) }

    // MARK: lifecycle

    /// Create the session (which reattaches iOS's own transfers) and load rows. Idempotent.
    func start() {
        q.async { self.ensure() }
    }

    private func ensure() {
        if loaded { return }
        loaded = true
        try? fm.createDirectory(at: dir, withIntermediateDirectories: true)
        // Pulled bytes are a cache of what the desktop holds, not the person's data: never into
        // an iCloud or computer backup (set on every start, so a folder made before this holds it too).
        var excluded = URLResourceValues()
        excluded.isExcludedFromBackup = true
        var d0 = dir
        try? d0.setResourceValues(excluded)
        if let d = try? Data(contentsOf: rowsFile),
           let list = try? JSONDecoder().decode([PullRow].self, from: d) {
            for r in list { rows[r.id] = r }
        }
        let cfg = URLSessionConfiguration.background(withIdentifier: Self.sessionId)
        cfg.sessionSendsLaunchEvents = true
        cfg.isDiscretionary = false
        cfg.waitsForConnectivity = true
        session = URLSession(configuration: cfg, delegate: self, delegateQueue: delegateQueue)
        session.getAllTasks { tasks in
            self.q.async {
                let live = Set(tasks.compactMap { $0.taskDescription })
                for (id, r) in self.rows where r.state == "downloading" && !live.contains(id) {
                    self.patch(id) { $0.state = "queued" }
                }
                // Tasks for rows that are gone are orphans.
                for t in tasks where t.taskDescription.map({ self.rows[$0] == nil }) ?? true { t.cancel() }
                self.pump()
            }
        }
    }

    func holdBackgroundCompletion(_ c: @escaping () -> Void) {
        q.async {
            self.bgCompletion = c
            self.ensure()
        }
    }

    func urlSessionDidFinishEvents(forBackgroundURLSession session: URLSession) {
        q.async {
            guard let c = self.bgCompletion else { return }
            self.bgCompletion = nil
            DispatchQueue.main.async { c() }
        }
    }

    // MARK: rows

    private func persist() {
        let list = Array(rows.values)
        if let d = try? JSONEncoder().encode(list) { try? d.write(to: rowsFile, options: .atomic) }
        lastPersist = Date()
    }

    private func patch(_ id: String, _ change: (inout PullRow) -> Void) {
        guard var r = rows[id] else { return }
        change(&r)
        r.updatedAt = now()
        rows[id] = r
        persist()
        emit()
    }

    private func snapshot() -> [[String: Any]] {
        rows.values.sorted { $0.updatedAt > $1.updatedAt }.map { r in
            var o: [String: Any] = [
                "id": r.id, "url": r.url, "name": r.name, "mime": r.mime,
                "size": r.size, "received": r.received, "etag": r.etag, "autoSave": r.autoSave,
                "state": r.state, "error": r.error, "where": r.where,
                "attempts": r.attempts, "nextAt": r.nextAt, "updatedAt": r.updatedAt,
            ]
            if let d = r.droppedAt { o["droppedAt"] = d }
            if fm.fileExists(atPath: bin(r.id).path) { o["path"] = bin(r.id).path }
            return o
        }
    }

    private func emit(force: Bool = true) {
        if !force, Date().timeIntervalSince(lastEmit) < 0.4 { return }
        lastEmit = Date()
        let s = snapshot()
        watcher?(s)
    }

    private var running: Bool { rows.values.contains { $0.state == "downloading" || $0.state == "queued" } }

    func state(_ done: @escaping ([String: Any]) -> Void) {
        q.async {
            self.ensure()
            done([
                "items": self.snapshot(),
                "running": self.running,
                "dropAfterSave": Self.dropEnabled,
            ])
        }
    }

    static var dropEnabled: Bool {
        UserDefaults.standard.object(forKey: "wp.pull.dropAfterSave") as? Bool ?? true
    }

    // MARK: calls

    func enqueue(id: String, url: String, name: String, mime: String, size: Int64, etag: String, autoSave: Bool, hostId: String?) {
        q.async {
            self.ensure()
            if self.rows[id] == nil {
                var r = PullRow(id: id, url: url, name: name)
                r.mime = mime; r.size = size; r.etag = etag; r.autoSave = autoSave; r.hostId = hostId
                r.updatedAt = self.now()
                self.rows[id] = r
                self.persist()
                self.emit()
            } else {
                // Idempotent by id: asking twice resumes the first request. The ask's own url, name,
                // size and etag win (Android's enqueue does the same): a retry after the phone moved
                // from the LAN address to the tailnet one must not keep dialling the dead one, and
                // resume data is bound to the url it came from.
                if let old = self.rows[id], old.url != url { try? self.fm.removeItem(at: self.resumeFile(id)) }
                self.patch(id) { r in
                    r.url = url; r.name = name; r.size = size; r.etag = etag
                    r.autoSave = r.autoSave || autoSave
                    if let h = hostId { r.hostId = h }
                    if r.state == "failed" || r.state == "paused" {
                        r.state = "queued"; r.attempts = 0; r.error = ""; r.nextAt = 0
                    }
                }
                if let r = self.rows[id], r.state == "done", r.autoSave, r.where.isEmpty {
                    self.publish(id: id, andDrop: true) { _ in }
                }
            }
            self.pump()
        }
    }

    func cancel(_ id: String) {
        q.async {
            self.ensure()
            guard let r = self.rows[id], r.state == "queued" || r.state == "downloading" else { return }
            self.patch(id) { $0.state = "paused"; $0.nextAt = 0 }
            self.session.getAllTasks { tasks in
                for t in tasks where t.taskDescription == id {
                    (t as? URLSessionDownloadTask)?.cancel(byProducingResumeData: { data in
                        self.q.async { if let d = data { try? d.write(to: self.resumeFile(id), options: .atomic) } }
                    })
                }
            }
        }
    }

    func discard(_ id: String) {
        q.async {
            self.ensure()
            guard self.rows.removeValue(forKey: id) != nil else { return }
            self.persist()
            try? self.fm.removeItem(at: self.bin(id))
            try? self.fm.removeItem(at: self.resumeFile(id))
            self.session.getAllTasks { tasks in
                for t in tasks where t.taskDescription == id { t.cancel() }
            }
            self.emit()
            self.pump()
        }
    }

    // MARK: pump

    private func pump() {
        let t = now()
        var free = Self.maxRunning - rows.values.filter { $0.state == "downloading" }.count
        var wake: Int64?
        for r in rows.values.sorted(by: { $0.updatedAt < $1.updatedAt }) where r.state == "queued" {
            if r.attempts >= Self.maxAttempts { continue }
            if r.nextAt > t { wake = min(wake ?? r.nextAt, r.nextAt); continue }
            if free <= 0 { break }
            if starting.contains(r.id) { continue }
            free -= 1
            begin(r)
        }
        if let w = wake {
            q.asyncAfter(deadline: .now() + .milliseconds(Int(max(100, w - t)))) { self.pump() }
        }
    }

    private func begin(_ r: PullRow) {
        // Permanent: the address will not change under a queued row. Android's check, with iOS's
        // answer: no pin is ever held here, so this dials as Android does without one.
        if !PullRoute.mayDial(url: r.url, holdsPin: false) {
            fail(r.id, "locked: open the app", permanent: true)
            return
        }
        guard let url = URL(string: r.url) else { fail(r.id, "bad link", permanent: true); return }
        starting.insert(r.id)
        let id = r.id
        let resume = try? Data(contentsOf: resumeFile(id))
        // The LAN gate's cookie lives in the WebView; borrow it (a no-op on a plain tailnet
        // setup). Never an Authorization header: Android sends one only for a pinned desktop.
        DispatchQueue.main.async {
            WKWebsiteDataStore.default().httpCookieStore.getAllCookies { cookies in
                let mine = cookies.filter { c in
                    guard let h = url.host?.lowercased() else { return false }
                    let d = c.domain.lowercased().trimmingCharacters(in: CharacterSet(charactersIn: "."))
                    return h == d || h.hasSuffix("." + d)
                }
                let cookie = HTTPCookie.requestHeaderFields(with: mine)["Cookie"]
                self.q.async { self.launch(id: id, url: url, resume: resume, cookie: cookie) }
            }
        }
    }

    private func launch(id: String, url: URL, resume: Data?, cookie: String?) {
        starting.remove(id)
        guard let r = rows[id], r.state == "queued" else { return }
        let task: URLSessionDownloadTask
        if let d = resume, !d.isEmpty {
            // URLSession re-sends Range + If-Range (ETag) from the resume data; a 200 means
            // "start over", a 416 is handled in didFinishDownloadingTo.
            task = session.downloadTask(withResumeData: d)
        } else {
            var req = URLRequest(url: url)
            req.httpShouldHandleCookies = false
            if let c = cookie, !c.isEmpty { req.setValue(c, forHTTPHeaderField: "Cookie") }
            task = session.downloadTask(with: req)
        }
        task.taskDescription = id
        startReceived[id] = r.received
        patch(id) { $0.state = "downloading"; $0.error = ""; $0.nextAt = 0 }
        task.resume()
    }

    // MARK: delegate (runs on q)

    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        var req = request
        if req.url?.host?.lowercased() != task.originalRequest?.url?.host?.lowercased() {
            req.setValue(nil, forHTTPHeaderField: "Cookie")
        }
        completionHandler(req)
    }

    func urlSession(_ session: URLSession, downloadTask: URLSessionDownloadTask, didWriteData bytesWritten: Int64,
                    totalBytesWritten: Int64, totalBytesExpectedToWrite: Int64) {
        guard let id = downloadTask.taskDescription, var r = rows[id], r.state == "downloading" else { return }
        r.received = totalBytesWritten
        if totalBytesExpectedToWrite > 0 { r.size = totalBytesExpectedToWrite }
        if let h = downloadTask.response as? HTTPURLResponse, let e = h.value(forHTTPHeaderField: "ETag"), !e.isEmpty { r.etag = e }
        r.updatedAt = now()
        rows[id] = r
        if Date().timeIntervalSince(lastPersist) > 2 { persist() }
        emit(force: false)
    }

    func urlSession(_ session: URLSession, downloadTask: URLSessionDownloadTask, didFinishDownloadingTo location: URL) {
        guard let id = downloadTask.taskDescription, rows[id] != nil else { return }
        let code = (downloadTask.response as? HTTPURLResponse)?.statusCode ?? 0
        if code != 200 && code != 206 {
            if code == 416 {
                // The stored prefix is past what the host now serves: start clean.
                try? fm.removeItem(at: resumeFile(id))
                fail(id, "the partly downloaded file no longer matches — starting over", permanent: false)
                return
            }
            let permanent = [401, 403, 404, 410].contains(code)
            let msg = code == 403 ? "http 403 — the host refused this request (origin not allowed)"
                : code == 401 ? "http 401 — this host wants a sign-in; open the app"
                : "http \(code)"
            try? fm.removeItem(at: resumeFile(id))
            fail(id, msg, permanent: permanent)
            return
        }
        // The system deletes `location` when this returns: move it now.
        let dest = bin(id)
        try? fm.removeItem(at: dest)
        do { try fm.moveItem(at: location, to: dest) } catch {
            fail(id, "could not finish the file on this phone", permanent: false)
            return
        }
        let bytes = ((try? fm.attributesOfItem(atPath: dest.path))?[.size] as? NSNumber)?.int64Value ?? 0
        if let r = rows[id], r.size > 0, bytes < r.size, code == 200 {
            // Ended short with no error: not done. Start clean next time.
            try? fm.removeItem(at: dest)
            fail(id, "incomplete (\(bytes)/\(r.size))", permanent: false)
            return
        }
        try? fm.removeItem(at: resumeFile(id))
        let etag = (downloadTask.response as? HTTPURLResponse)?.value(forHTTPHeaderField: "ETag") ?? ""
        patch(id) { r in
            r.state = "done"; r.received = bytes
            if r.size <= 0 { r.size = bytes }
            if !etag.isEmpty { r.etag = etag }
            r.error = ""; r.attempts = 0; r.nextAt = 0
        }
        if rows[id]?.autoSave == true {
            publish(id: id, andDrop: true) { _ in }
        }
        pump()
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        guard let err = error as NSError?, let id = task.taskDescription, let r = rows[id] else { return }
        let resumeData = err.userInfo[NSURLSessionDownloadTaskResumeData] as? Data
        if let d = resumeData { try? d.write(to: resumeFile(id), options: .atomic) }
        // A cancel is not a failure: the row is already paused and keeps its resume data.
        if r.state == "paused" { return }
        if err.domain == NSURLErrorDomain, err.code == NSURLErrorCancelled {
            // Our own cancel() and discard() are settled above (paused, or no row). Any other
            // cancel came from the system, for example a force-quit: the row would stay
            // "downloading" with no task and count toward maxRunning for good. Queue it again,
            // unless another live task already carries this row.
            let me = task.taskIdentifier
            session.getAllTasks { tasks in
                self.q.async {
                    let other = tasks.contains { $0.taskDescription == id && $0.taskIdentifier != me && $0.state != .completed && $0.state != .canceling }
                    guard !other, let now = self.rows[id], now.state == "downloading" else { return }
                    self.patch(id) { $0.state = "queued"; $0.nextAt = 0 }
                    self.pump()
                }
            }
            return
        }
        let progressed = r.received > (startReceived[id] ?? 0)
        fail(id, err.localizedDescription, permanent: false, progressed: progressed)
    }

    private func fail(_ id: String, _ message: String, permanent: Bool, progressed: Bool = false) {
        patch(id) { r in
            r.attempts = progressed ? 0 : r.attempts + 1
            r.error = message
            r.state = permanent || r.attempts >= Self.maxAttempts ? "failed" : "queued"
        }
        guard let after = rows[id], after.state == "queued" else { return }
        // The wait is STORED, not only scheduled, so a relaunch does not spend fifty
        // attempts in a second against a link that is simply down.
        let wait = Self.backoff[min(max(1, after.attempts) - 1, Self.backoff.count - 1)]
        patch(id) { $0.nextAt = self.now() + wait }
        q.asyncAfter(deadline: .now() + .milliseconds(Int(wait))) { self.pump() }
    }

    // MARK: save to Files

    /// Copy a finished file into Documents (the Files app's "On My iPhone / waterplane").
    func publish(id: String, andDrop: Bool, _ done: @escaping (String?) -> Void) {
        q.async {
            self.ensure()
            guard let r = self.rows[id], r.state == "done" else { done("not finished"); return }
            if !r.where.isEmpty { if andDrop { self.dropAfterSave(id) }; done(nil); return }
            let src = self.bin(id)
            guard self.fm.fileExists(atPath: src.path) else { done("the file is gone from this phone"); return }
            do {
                try self.fm.createDirectory(at: PullFiles.documents, withIntermediateDirectories: true)
                let dest = PullFiles.freeName(r.name)
                try self.fm.copyItem(at: src, to: dest)
                self.patch(id) { $0.where = "\(PullFiles.shownAs)/\(dest.lastPathComponent)" }
                if andDrop { self.dropAfterSave(id) }
                done(nil)
            } catch {
                done("could not save to Files: \(error.localizedDescription)")
            }
        }
    }

    /// With the switch on, delete the app's own copy — only on proof: Documents holds a file
    /// of the saved name at exactly the app copy's size.
    private func dropAfterSave(_ id: String) {
        guard Self.dropEnabled, let r = rows[id], r.state == "done", !r.where.isEmpty else { return }
        let b = bin(id)
        guard let have = (try? fm.attributesOfItem(atPath: b.path))?[.size] as? NSNumber else { return }
        let saved = (r.where as NSString).lastPathComponent
        let there = PullFiles.documents.appendingPathComponent(saved)
        guard let theirs = (try? fm.attributesOfItem(atPath: there.path))?[.size] as? NSNumber,
              theirs.int64Value == have.int64Value else { return }
        guard (try? fm.removeItem(at: b)) != nil else { return }
        patch(id) { $0.droppedAt = self.now() }
    }

    func dropAll() {
        q.async {
            self.ensure()
            for id in Array(self.rows.keys) { self.dropAfterSave(id) }
        }
    }
}
