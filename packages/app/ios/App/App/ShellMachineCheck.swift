import CryptoKit
import Foundation

/**
 * A signed report about the desktop, checked in native code — the iOS half of
 * `ShellMachineCheck.java`, with the same verdict words and lines
 * (`web/src/nativeKeystore.ts` is the contract). The page is served by the desktop
 * the report is about, so the check is here and not in JS.
 *
 * Pure: Foundation and CryptoKit only, so `app/ios/test/machinecheck` builds it
 * with `swiftc` and compares it with the Java on the same envelopes. A change to
 * a rule or a sentence here is a change there too.
 *
 * Unlike Android there is no approval sheet to write a line into (the iPhone has
 * no vault approver), so the page-text cleaning has no counterpart here.
 */
enum ShellMachineCheck {
    static let freshSeconds: Int64 = 15 * 60
    static let futureSlackSeconds: Int64 = 5 * 60
    static let envelopeMax = 4 * 1024 * 1024
    static let replacedNoteSeconds: Int64 = 7 * 24 * 3600

    static let unpinned = "unpinned"
    static let noneGiven = "noneGiven"
    static let malformedWord = "malformed"
    static let badSignature = "badSignature"
    static let replay = "replay"
    static let stale = "stale"
    static let changed = "changed"
    static let unchanged = "unchanged"
    static let partial = "partial"
    static let otherMachine = "otherMachine"

    static let envelopeFormat = "wp-integrity-envelope/1"
    static let reportFormat = "wp-integrity-report/1"
    static let alg = "ECDSA-P256-SHA256"

    struct Verdict {
        var word: String
        var line: String
        var counter: Int64 = -1
        var ageSeconds: Int64 = -1
        var changes = 0
        var checksFailed = 0
        var advances = false
    }

    private static func malformed() -> Verdict {
        Verdict(word: malformedWord, line: "Machine report unreadable")
    }

    // MARK: The verdict

    static func check(_ envelope: String?, pinnedSpki: String?, highest: Int64, now: Int64,
                      expectedHostId: String? = nil) -> Verdict {
        guard let spki = pinnedSpki, !spki.isEmpty else { return Verdict(word: unpinned, line: "Machine check not set up") }
        guard let envelope = envelope, !isBlank(envelope) else { return Verdict(word: noneGiven, line: "No machine report given") }
        guard let (payload, sig) = open(envelope) else { return malformed() }
        if !signatureOk(payload, sig, spki) {
            return Verdict(word: badSignature, line: "Machine report not signed by the pinned key")
        }

        // Only now are the bytes the watcher's: read them.
        guard let report = readReport(payload), report["format"]?.isText(reportFormat) == true else { return malformed() }
        let counter = whole(report["counter"])
        let time = whole(report["timeUnix"])
        if counter < 0 || time < 0 { return malformed() }
        var who = ""
        if let expected = expectedHostId {
            if report["hostId"]?.isText(expected) != true {
                return Verdict(word: otherMachine, line: "Machine report is from another machine than the one this key was pinned for")
            }
            if let name = cleanName(report["hostName"]) { who = " " + name }
        }
        let changes = changesIn(report["diff"])
        let failed = notRunCount(report)
        if changes < 0 { return malformed() }
        let age = now - time
        // A count stays in the warning when the report itself is too old to speak for now.
        let n = "\(changes)" + (changes == 1 ? " change" : " changes")
        let had = changes == 0 ? "" : "; the last one had " + n
        let from = who.isEmpty ? "" : " from" + who

        func verdict(_ word: String, _ line: String, _ advances: Bool) -> Verdict {
            Verdict(word: word, line: line, counter: counter, ageSeconds: age, changes: changes,
                    checksFailed: failed, advances: advances)
        }

        if counter < highest {
            return verdict(replay, "No fresh machine report" + from + " (an older one was handed in)"
                + (changes == 0 ? "" : "; that older one had " + n), false)
        }
        let advances = counter > highest
        if age < -futureSlackSeconds {
            return verdict(stale, "No fresh machine report" + from + " (dated ahead of this phone's clock)" + had, advances)
        }
        if age > freshSeconds {
            return verdict(stale, "No fresh machine report" + from + " (" + span(age) + ")" + had, advances)
        }
        let when = ago(age)
        let notRun = failed == 0 ? "" : ", \(failed)" + (failed == 1 ? " check" : " checks") + " could not run"
        // Until something is accepted or recorded later, the baseline is what was there at install.
        let isUnreviewed = unreviewed(report["baseline"])
        let newly = report["diff"]?.object?["newlyBaselined"]?.array?.count ?? 0
        // Named in every report until the person accepts them on the machine.
        let recorded = newly == 0 ? "" : ", \(newly)" + (newly == 1 ? " check" : " checks") + " not reviewed yet"
        let cut = shortened(report["truncated"]) ? ", report shortened" : ""
        if changes > 0 {
            return verdict(changed, "Machine" + who + ": " + n + (isUnreviewed ? " since it was installed" : " since you approved")
                + " (checked " + when + notRun + recorded + cut + ")", advances)
        }
        let head = "Machine" + who + " checked " + when
        if report["collector"]?.object?["platform"]?.isText("wsl") == true {
            return verdict(partial, head + ", but on WSL any Windows process can become root, so this report cannot vouch for the machine" + notRun + cut, advances)
        }
        if isUnreviewed { return verdict(partial, head + ": unchanged since it was installed, nothing reviewed yet" + notRun + cut, advances) }
        if failed > 0 { return verdict(partial, head + ": nothing changed in the checks that ran" + notRun + recorded + cut, advances) }
        if newly > 0 || !cut.isEmpty { return verdict(partial, head + ": no change found" + recorded + cut, advances) }
        return verdict(unchanged, head + ": unchanged", advances)
    }

    private static func unreviewed(_ baseline: Json?) -> Bool {
        guard let b = baseline?.object else { return false }
        if case .bool(true)? = b["firstRun"] { return true }
        guard case .string(let created)? = b["createdAt"], !created.isEmpty, case .string(let updated)? = b["updatedAt"] else { return false }
        return created == updated
    }

    /** The report's top-level `truncated`: the watcher left something out. Its words are not drawn here. */
    private static func shortened(_ truncated: Json?) -> Bool {
        truncated.map { $0 != .null && $0 != .bool(false) } ?? false
    }

    private static func notRunCount(_ report: JsonObject) -> Int {
        let failed = report["checksFailed"]?.array ?? []
        var named = Set<Json>()
        for case .object(let o) in failed { named.insert(o["check"] ?? .null) }
        var n = failed.count
        for o in report["diff"]?.object?["notCompared"]?.array ?? [] where named.insert(o).inserted { n += 1 }
        return n
    }

    private static func changesIn(_ diff: Json?) -> Int {
        guard let d = diff, d != .null else { return 0 }
        guard let o = d.object else { return -1 }
        guard let c = o["changes"], c != .null else { return 0 }
        return c.array?.count ?? -1
    }

    private static func whole(_ v: Json?) -> Int64 {
        if case .int(let n)? = v, n >= 0 { return n }
        return -1
    }

    static func ago(_ seconds: Int64) -> String {
        seconds < 60 ? "just now" : span(seconds) + " ago"
    }

    static func span(_ seconds: Int64) -> String {
        let min = max(0, seconds) / 60
        if min < 120 { return "\(min) min" }
        let h = min / 60
        if h < 48 { return "\(h) h" }
        return "\(h / 24) days"
    }

    // MARK: The envelope

    /** Java's `trim()`: everything up to U+0020 at either end. */
    private static func trimmed(_ s: String) -> [UInt16] {
        var u = Array(s.utf16)[...]
        while let c = u.first, c <= 0x20 { u.removeFirst() }
        while let c = u.last, c <= 0x20 { u.removeLast() }
        return Array(u)
    }

    static func isBlank(_ s: String) -> Bool { s.utf16.allSatisfy { $0 <= 0x20 } }

    /** The payload and signature bytes of a well-formed envelope; nil otherwise. No signature check. */
    private static func open(_ envelope: String) -> (Data, Data)? {
        if envelope.utf16.count > envelopeMax { return nil }
        guard let env = Json.parse(trimmed(envelope))?.object,
              env["format"]?.isText(envelopeFormat) == true, env["alg"]?.isText(alg) == true,
              case .string(let p)? = env["payload"], case .string(let s)? = env["sig"],
              let payload = unbase64(p), let sig = unbase64(s) else { return nil }
        return (payload, sig)
    }

    /** Standard base64, padded, no whitespace, no stray bits; nil otherwise. */
    static func unbase64(_ s: [UInt16]) -> Data? {
        let n = s.count
        if n % 4 != 0 { return nil }
        let eq: UInt16 = 61
        let pad = n == 0 || s[n - 1] != eq ? 0 : s[n - 2] == eq ? 2 : 1
        var out = Data(capacity: n / 4 * 3)
        var acc = 0, bits = 0
        for i in 0..<(n - pad) {
            let c = Int(s[i])
            let v: Int
            switch c {
            case 65...90: v = c - 65
            case 97...122: v = c - 97 + 26
            case 48...57: v = c - 48 + 52
            case 43: v = 62
            case 47: v = 63
            default: return nil
            }
            acc = (acc << 6) | v
            bits += 6
            if bits >= 8 {
                bits -= 8
                out.append(UInt8(truncatingIfNeeded: acc >> bits))
                acc &= (1 << bits) - 1
            }
        }
        return acc == 0 ? out : nil
    }

    static func unbase64(_ s: String) -> Data? { unbase64(Array(s.utf16)) }

    // MARK: Keys and signatures

    private static let spkiHeader: [UInt8] = [0x30, 0x59, 0x30, 0x13, 0x06, 0x07, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x02, 0x01,
                                              0x06, 0x08, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x03, 0x01, 0x07, 0x03, 0x42, 0x00]

    /** A P-256 public key from base64 SPKI DER, or nil: another curve, a compressed point, not DER. */
    static func publicKey(_ spki: String) -> P256.Signing.PublicKey? {
        guard let der = unbase64(spki), der.count == 91, der.starts(with: spkiHeader) else { return nil }
        return try? P256.Signing.PublicKey(derRepresentation: der)
    }

    /** ECDSA/SHA-256 over exactly `payload`; the signature is DER. */
    static func signatureOk(_ payload: Data, _ sig: Data, _ spki: String) -> Bool {
        guard let key = publicKey(spki),
              let signature = try? P256.Signing.ECDSASignature(derRepresentation: sig) else { return false }
        // The Java refuses bytes after the DER; say so here whatever the parser does.
        guard sig.count >= 2, sig.count == Int(sig[sig.startIndex + 1]) + 2 else { return false }
        return key.isValidSignature(signature, for: payload)
    }

    static func fingerprint(_ spki: String) -> String? {
        unbase64(spki).map { SHA256.hash(data: $0).map { String(format: "%02x", $0) }.joined() }
    }

    static func grouped(_ hex: String) -> String {
        let c = Array(hex)
        return stride(from: 0, to: c.count, by: 4).map { String(c[$0..<min($0 + 4, c.count)]) }.joined(separator: " ")
    }

    /** The decoded payload as a JSON object, or nil. Strict UTF-8: a bad byte is not a report. */
    static func readReport(_ payload: Data) -> JsonObject? {
        let text = String(decoding: payload, as: UTF8.self)
        // Decoding repairs a bad byte; a repair shows as different bytes.
        if Data(text.utf8) != payload { return nil }
        return Json.parse(Array(text.utf16))?.object
    }

    // MARK: What the report says about itself

    static func isWatcherId(_ s: String) -> Bool {
        let u = s.utf8
        return u.count >= 8 && u.count <= 64 && u.allSatisfy {
            (48...57).contains($0) || (65...90).contains($0) || (97...122).contains($0) || $0 == 45
        }
    }

    private static func watcherId(_ v: Json?) -> String? {
        guard case .string(let u)? = v else { return nil }
        let s = String(decoding: u, as: UTF16.self)
        return isWatcherId(s) ? s : nil
    }

    /** A host name fit for a screen: printable, one line, short; nil when nothing is left. */
    static func cleanName(_ v: Json?) -> String? {
        guard case .string(let units)? = v else { return nil }
        var out = ""
        var space = false
        // A lone surrogate decodes to U+FFFD; the Java counts it as a control character, so it is a space.
        var it = units.makeIterator()
        var decoder = UTF16()
        decoding: while true {
            var scalar: Unicode.Scalar = " "
            switch decoder.decode(&it) {
            case .scalarValue(let s): scalar = s
            case .error: break
            case .emptyInput: break decoding
            }
            switch scalar.properties.generalCategory {
            case .control, .format, .surrogate, .privateUse, .unassigned, .spaceSeparator, .lineSeparator, .paragraphSeparator:
                space = !out.isEmpty
            default:
                if space { out += " " }
                space = false
                out.unicodeScalars.append(scalar)
            }
        }
        while out.utf16.count > 32 { out.unicodeScalars.removeLast() }
        return out.isEmpty ? nil : out
    }

    /** The watcher id a report CLAIMS, unverified: only for choosing a pinned key. */
    static func claimedHostId(_ envelope: String?) -> String? {
        guard let e = envelope, e.utf16.count <= envelopeMax,
              case .string(let p)? = Json.parse(trimmed(e))?.object?["payload"],
              let payload = unbase64(p) else { return nil }
        return watcherId(readReport(payload)?["hostId"])
    }

    /** The pin prompt's facts, from an envelope SIGNED by `spki`; nil when the signature or shape fails. */
    static func signedMachine(_ envelope: String?, _ spki: String) -> (hostId: String, hostName: String)? {
        guard let e = envelope, let (payload, sig) = open(e), signatureOk(payload, sig, spki),
              let report = readReport(payload), report["format"]?.isText(reportFormat) == true,
              let id = watcherId(report["hostId"]) else { return nil }
        return (id, cleanName(report["hostName"]) ?? "")
    }

    /** The counter of a report SIGNED by `spki`; -1 when the signature or shape fails. */
    static func signedCounter(_ envelope: String?, _ spki: String) -> Int64 {
        check(envelope, pinnedSpki: spki, highest: 0, now: 0).counter
    }

    // MARK: The pin store

    /**
     * The pinned watcher keys, one per machine: `spki.<id>`, `fp.<id>`, `counter.<id>`, `name.<id>`,
     * `replaced.<id>`, `removed.<id>`, `removedName.<id>`, `added`, `first`. The names and values are
     * Android's preferences; numbers are kept as decimal text.
     */
    typealias Pins = [String: String]

    static func anyPin(_ pins: Pins) -> Bool { pins.keys.contains { $0.hasPrefix("spki.") } }

    private static func number(_ pins: Pins, _ key: String) -> Int64? { pins[key].flatMap { Int64($0) } }

    private static func recent(_ at: Int64, _ now: Int64) -> Bool {
        let age = now - at
        return at > 0 && age >= 0 && age <= replacedNoteSeconds
    }

    static func replacedNote(_ at: Int64, _ now: Int64) -> String? {
        recent(at, now) ? "Watcher key replaced " + ago(now - at) : nil
    }

    static func addedNote(_ at: Int64, _ now: Int64) -> String? {
        recent(at, now) ? "Watcher key added for another machine " + ago(now - at) : nil
    }

    /** The notes under EVERY verdict for a week after a pin changed, whatever envelope the page hands in. */
    static func pinNotes(_ pins: Pins, now: Int64) -> String? {
        var out: [String] = []
        let pinned = pins.keys.filter { $0.hasPrefix("spki.") }.count
        for k in pins.keys.sorted() where k.hasPrefix("replaced.") {
            let id = k.dropFirst("replaced.".count)
            guard let at = number(pins, k), var note = replacedNote(at, now) else { continue }
            if pinned > 1, let name = pins["name.\(id)"], !name.isEmpty {
                note = "Watcher key for " + name + " replaced" + note.dropFirst("Watcher key replaced".count)
            }
            out.append(note)
        }
        if let a = number(pins, "added").flatMap({ addedNote($0, now) }) { out.append(a) }
        if let first = number(pins, "first"), recent(first, now) { out.append("Watcher key pinned " + ago(now - first)) }
        for k in pins.keys.sorted() where k.hasPrefix("removed.") {
            guard let at = number(pins, k), recent(at, now) else { continue }
            let name = pins["removedName." + k.dropFirst("removed.".count)] ?? ""
            out.append("Watcher key" + (name.isEmpty ? "" : " for " + name) + " removed " + ago(now - at))
        }
        return out.isEmpty ? nil : out.joined(separator: "\n")
    }

    static func removedRecently(_ pins: Pins, now: Int64) -> Bool {
        pins.keys.contains { $0.hasPrefix("removed.") && recent(number(pins, $0) ?? 0, now) }
    }

    /**
     * `machineVerify`: the key pinned for the machine the envelope names, the pin notes, and a higher
     * counter stored into `pins` (`changed` says to save). A machine with no pin never borrows a key.
     */
    static func verify(_ envelope: String?, pins: inout Pins, now: Int64) -> (verdict: Verdict, changed: Bool) {
        let hid = claimedHostId(envelope)
        let given = envelope.map { !isBlank($0) } ?? false
        let other = Verdict(word: otherMachine, line: "Machine report from a machine whose key is not pinned")
        var v: Verdict
        var save = false
        if let hid = hid, let spki = pins["spki." + hid] {
            v = check(envelope, pinnedSpki: spki, highest: number(pins, "counter." + hid) ?? 0, now: now, expectedHostId: hid)
            if v.advances {
                pins["counter." + hid] = String(v.counter)
                save = true
            }
        } else if !given || !anyPin(pins) {
            v = check(envelope, pinnedSpki: nil, highest: 0, now: now)
            if anyPin(pins) { v = Verdict(word: noneGiven, line: "No machine report given") }
        } else if hid == nil {
            v = malformed()
        } else {
            v = other
        }
        if let notes = pinNotes(pins, now: now) { v.line += "\n" + notes }
        return (v, save)
    }

    /** What a pin of `spki` would do, decided before the person is asked. */
    struct PinPlan {
        let spki: String
        let hostId: String
        let name: String
        let fingerprint: String
        /** The fingerprint now pinned for this machine, or nil. */
        let current: String?
        let counter: Int64
        /** A key is pinned for some other machine and none for this one. */
        let another: Bool
        /** This machine had a key before: replacing, or pinning again after a removal. */
        let again: Bool
        /** Ask for the passcode itself, a different gesture than an everyday approval. */
        let passcodeOnly: Bool
        let pinnedNames: [String]

        var unchanged: Bool { current == fingerprint }
    }

    /** Nil when the envelope is not a report signed by `spki`. */
    static func pinPlan(spki: String, envelope: String?, pins: Pins, now: Int64) -> PinPlan? {
        guard let who = signedMachine(envelope, spki), let fp = fingerprint(spki) else { return nil }
        let current = pins["fp." + who.hostId]
        let another = current == nil && anyPin(pins)
        let removed = current == nil && removedRecently(pins, now: now)
        let names = pins.keys.sorted().filter { $0.hasPrefix("spki.") }.map { k -> String in
            let n = pins["name." + k.dropFirst("spki.".count)] ?? ""
            return n.isEmpty ? "(unnamed)" : n
        }
        return PinPlan(spki: spki, hostId: who.hostId, name: who.hostName, fingerprint: fp, current: current,
                       counter: max(0, signedCounter(envelope, spki)), another: another,
                       again: current != nil || pins["removed." + who.hostId] != nil,
                       passcodeOnly: current != nil || another || removed, pinnedNames: names)
    }

    /** A later report signed by the pinned key only ever raises the counter. True when it did. */
    static func raiseCounter(_ plan: PinPlan, pins: inout Pins) -> Bool {
        if plan.counter <= number(pins, "counter." + plan.hostId) ?? 0 { return false }
        pins["counter." + plan.hostId] = String(plan.counter)
        return true
    }

    /** Store the key, after the person said yes. */
    static func applyPin(_ plan: PinPlan, pins: inout Pins, now: Int64) {
        let id = plan.hostId
        pins["spki." + id] = plan.spki
        pins["fp." + id] = plan.fingerprint
        pins["name." + id] = plan.name
        pins["counter." + id] = String(plan.counter)
        pins["removed." + id] = nil
        pins["removedName." + id] = nil
        pins["replaced." + id] = plan.again ? String(now) : nil
        if plan.another { pins["added"] = String(now) } else if !plan.again { pins["first"] = String(now) }
    }

    static func applyUnpin(_ hostId: String, pins: inout Pins, now: Int64) {
        let name = pins["name." + hostId] ?? ""
        for k in ["spki.", "fp.", "name.", "counter.", "replaced."] { pins[k + hostId] = nil }
        pins["removed." + hostId] = String(now)
        pins["removedName." + hostId] = name
    }

    // MARK: The words of the pin and unpin prompts (built here, never from the page)

    static func pinTitle(replacing: Bool, another: Bool) -> String {
        if replacing { return "Replace the machine watcher's key?" }
        return another ? "Pin a key for another machine?" : "Pin the machine watcher's key?"
    }

    static func pinDescription(_ plan: PinPlan) -> String {
        var d = plan.name.isEmpty ? "" : "Machine: \(plan.name)\n\n"
        d += "Fingerprint:\n" + grouped(plan.fingerprint) + "\n\n"
        d += "Compare every group with what the machine shows over your phone's own SSH app, signed in as its admin account, not with a waterplane screen. "
        d += "Continue only if they all match."
        if let old = plan.current {
            d += "\n\nThis replaces the key pinned for this machine, which starts " + grouped(String(old.prefix(16))) + "."
        } else if !plan.pinnedNames.isEmpty {
            d += "\n\nKeys are already pinned for: " + plan.pinnedNames.joined(separator: ", ") + ". This one is for another machine."
            if plan.pinnedNames.contains(plan.name) {
                d += " A key is already pinned for a machine of this name: pin this only if you set up a second machine with the same name, or reinstalled the watcher (then remove the old key)."
            }
        }
        return d
    }

    static let unpinTitle = "Remove the machine watcher's key?"

    static func unpinDescription(_ fingerprint: String, _ name: String) -> String {
        (name.isEmpty ? "" : "Machine: \(name)\n\n") + "Fingerprint:\n" + grouped(fingerprint)
            + "\n\nThis phone will no longer check this machine's reports. Use your passcode only if you asked for this."
    }

    // MARK: Strict JSON

    /**
     * An object by the UTF-16 units of its keys, as the Java compares them: Swift's `String` equality
     * calls two spellings of one letter the same, which would refuse keys the Java keeps apart.
     */
    struct JsonObject: Hashable {
        var entries: [[UInt16]: Json] = [:]
        subscript(_ key: String) -> Json? { entries[Array(key.utf16)] }
    }

    indirect enum Json: Hashable {
        case null
        case bool(Bool)
        case int(Int64)
        /** A fraction, or too big: never a valid count. */
        case double(Double)
        case string([UInt16])
        case array([Json])
        case object(JsonObject)

        var object: JsonObject? { if case .object(let o) = self { return o }; return nil }
        var array: [Json]? { if case .array(let a) = self { return a }; return nil }
        func isText(_ s: String) -> Bool { self == .string(Array(s.utf16)) }

        /** The whole text as one value; nil for anything else, a repeated key, or too deep. */
        static func parse(_ text: [UInt16]) -> Json? {
            var r = Reader(s: text)
            guard let v = r.value(0) else { return nil }
            r.space()
            return r.i == text.count ? v : nil
        }
    }

    private static let jsonDepthMax = 16

    private struct Reader {
        let s: [UInt16]
        var i = 0

        init(s: [UInt16]) { self.s = s }

        mutating func space() {
            while i < s.count, s[i] == 0x20 || s[i] == 0x09 || s[i] == 0x0d || s[i] == 0x0a { i += 1 }
        }

        mutating func eat(_ c: Character) -> Bool {
            space()
            if i < s.count, s[i] == UInt16(c.asciiValue!) {
                i += 1
                return true
            }
            return false
        }

        mutating func word(_ w: String) -> Bool {
            let u = Array(w.utf16)
            guard s[i...].starts(with: u) else { return false }
            i += u.count
            return true
        }

        mutating func value(_ depth: Int) -> Json? {
            if depth > ShellMachineCheck.jsonDepthMax { return nil }
            space()
            if i >= s.count { return nil }
            if s[i] == 0x7b { return object(depth) }
            if s[i] == 0x5b { return array(depth) }
            if s[i] == 0x22 { return string().map { .string($0) } }
            if word("true") { return .bool(true) }
            if word("false") { return .bool(false) }
            if word("null") { return .null }
            return number()
        }

        mutating func object(_ depth: Int) -> Json? {
            i += 1
            var out = JsonObject()
            if eat("}") { return .object(out) }
            repeat {
                space()
                if i >= s.count || s[i] != 0x22 { return nil }
                guard let key = string(), out.entries[key] == nil, eat(":"), let v = value(depth + 1) else { return nil }
                out.entries[key] = v
            } while eat(",")
            return eat("}") ? .object(out) : nil
        }

        mutating func array(_ depth: Int) -> Json? {
            i += 1
            var out: [Json] = []
            if eat("]") { return .array(out) }
            repeat {
                guard let v = value(depth + 1) else { return nil }
                out.append(v)
            } while eat(",")
            return eat("]") ? .array(out) : nil
        }

        mutating func string() -> [UInt16]? {
            i += 1
            var out: [UInt16] = []
            while i < s.count {
                let c = s[i]
                i += 1
                if c == 0x22 { return out }
                if c < 0x20 { return nil }
                if c != 0x5c {
                    out.append(c)
                    continue
                }
                if i >= s.count { break }
                let e = s[i]
                i += 1
                switch e {
                case 0x22, 0x5c, 0x2f: out.append(e)
                case 0x62: out.append(0x08)
                case 0x66: out.append(0x0c)
                case 0x6e: out.append(0x0a)
                case 0x72: out.append(0x0d)
                case 0x74: out.append(0x09)
                case 0x75:
                    guard let u = unicodeEscape() else { return nil }
                    out.append(u)
                default: return nil
                }
            }
            return nil
        }

        mutating func unicodeEscape() -> UInt16? {
            if i + 4 > s.count { return nil }
            var v: UInt16 = 0
            for _ in 0..<4 {
                guard let ascii = UInt8(exactly: s[i]), let d = Character(UnicodeScalar(ascii)).hexDigitValue else { return nil }
                i += 1
                v = v * 16 + UInt16(d)
            }
            return v
        }

        /** `^-?(0|[1-9][0-9]*)(\.[0-9]+)?([eE][+-]?[0-9]+)?$` over the run of number characters. */
        mutating func number() -> Json? {
            let start = i
            let allowed = Set("+-.eE0123456789".utf16)
            while i < s.count, allowed.contains(s[i]) { i += 1 }
            let t = String(decoding: s[start..<i], as: UTF16.self)
            guard t.range(of: #"\A-?(0|[1-9][0-9]*)(\.[0-9]+)?([eE][+-]?[0-9]+)?\z"#, options: .regularExpression) != nil else { return nil }
            if let n = Int64(t) { return .int(n) }
            return Double(t).map { .double($0) }
        }
    }
}
