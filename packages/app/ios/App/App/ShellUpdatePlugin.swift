import Foundation
import CryptoKit
#if canImport(Capacitor)
import UIKit
import WebKit
import MachO
import Capacitor
#endif

// Over-the-air updates exist only in builds the owner installs (Xcode: DEBUG; ad hoc:
// `ios-adhoc.sh` adds WP_OTA). An App Store / TestFlight archive compiles none of this file,
// so the build Apple reviews is the build people run (guideline 2.5.2; 5.6 rejection, 2026-12-11).
#if DEBUG || WP_OTA

/**
 * `ShellUpdate` on iOS — over-the-air updates for the web bundle, the native half.
 * Same contract and the same security properties as Android's `ShellUpdatePlugin.java`,
 * `ShellUpdatePins.java` and `ShellBundleVerify.java` (read those for the long reasons;
 * `web/src/webUpdate.ts` and `updateTrust.ts` are the page's half and are not forked).
 *
 * <pre>
 *   Capacitor.Plugins.ShellUpdate
 *     .info()                               → {builtIn, basePath, staged, lastRecoveryAt, badBuild, badReason,
 *                                              updateKeys:[{hostId,key,gen}], versionName, versionCode}
 *     .markHealthy()
 *     .beginBundle({id})
 *     .writeFile({id, path, dataBase64})
 *     .finishBundle({id, signed?, sig?})    → {path}
 *     .stage({id, force?})   .applyNow({id, force?})   .revertToBuiltIn()
 *     .pinUpdateKey({hostId, name, key, address?})
 *                                           → {pinned:true} | {pinned:false, said:"no"|"later"}   (native confirm only)
 *     .forgetUpdateKey({hostId, name})      → {forgotten}   (native confirm only)
 * </pre>
 *
 * **Nothing the page says is taken on trust.** A desktop's right to update this app is
 * a key a person allowed in a native alert (700 ms tap guard); every one after the first
 * ever, a changed key included, also takes the phone's owner. A bundle counts only
 * once its ECDSA P-256 signature, build id, `gen` and exact file set check out against
 * that pin. Verified at every door: `finishBundle` before the rename, `stage` and
 * `applyNow` again from the `signed`/`sig` kept beside the bundle, and at every launch
 * from `ShellViewController.instanceDescriptor()` BEFORE the bridge picks a directory —
 * Capacitor's own `WebView` plugin lets page code persist a path without coming here.
 *
 * **Where bundles live is Capacitor's choice, not ours.** `CAPBridgeViewController`
 * resolves the persisted `serverBasePath` to
 * `Library/NoCloud/ionic_built_snapshots/<lastPathComponent>`, so that is where final
 * bundle directories are, and the launch check verifies exactly that directory. Its
 * own "new binary" test keys only on the two version strings, so a rebuilt binary with
 * the same numbers would keep serving an old download; `binaryMarker()` adds the
 * executable's Mach-O UUID and the built-in bundle's build id.
 *
 * **The safety net.** Three launches without `markHealthy`, or 15 s on screen without
 * it, and the app goes back to the bundle inside it and remembers the bad build, which
 * `stage`/`applyNow` then refuse unless the person forces it.
 *
 * The pure half (verify, pins, file writes) compiles without Capacitor so
 * `tools/iosupdateverify.test.mjs` can run it with `swiftc` against Node's signatures.
 */

// MARK: - Verify (pure; port of ShellBundleVerify.java)

enum ShellBundleVerify {
    static let UNSIGNED = "UNSIGNED"
    static let PIN_FIRST = "PIN_FIRST"
    static let NOT_PINNED = "NOT_PINNED"
    static let NOT_VERIFIED = "NOT_VERIFIED"
    static let BAD_SIGNATURE = "BAD_SIGNATURE"
    static let BAD_MANIFEST = "BAD_MANIFEST"
    static let WRONG_BUILD = "WRONG_BUILD"
    static let ROLLBACK = "ROLLBACK"
    static let BAD_FILES = "BAD_FILES"

    struct Refused: Error {
        let code: String
        let words: String
        init(_ code: String, _ words: String) { self.code = code; self.words = words }
    }

    struct Entry { let path: String; let size: Int64; let sha256: String }

    struct Manifest {
        let hostId: String
        let buildId: String
        let gen: Int64
        let total: Int64
        let files: [Entry]
    }

    static let SIGNED_MAX = 1 << 20
    private static let JSON_DEPTH_MAX = 16
    private static let DIR_DEPTH_MAX = 32
    private static let PATH_MAX = 1024
    private static let SAFE_INT_MAX: Int64 = (1 << 53) - 1

    /// The P-256 group order, big-endian: r and s must lie in [1, n-1].
    private static let P256_N: [UInt8] = hexBytes("ffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551")
    /// SubjectPublicKeyInfo prefix for an uncompressed P-256 key: nothing else is a key.
    private static let P256_SPKI_HEADER: [UInt8] = hexBytes("3059301306072a8648ce3d020106082a8648ce3d030107034200")
    private static let P256_SPKI_LENGTH = 91

    // ── ids ──────────────────────────────────────────────────────────────
    private static func all(_ s: String, _ ok: (UInt16) -> Bool) -> Bool {
        s.utf16.allSatisfy(ok)
    }
    private static func lowerOrDigit(_ c: UInt16) -> Bool { (c >= 0x61 && c <= 0x7a) || (c >= 0x30 && c <= 0x39) }
    private static func hexDigit(_ c: UInt16) -> Bool { (c >= 0x61 && c <= 0x66) || (c >= 0x30 && c <= 0x39) }

    /// `^[a-z0-9]{4,16}$`
    static func goodHostId(_ s: String?) -> Bool {
        guard let s, (4...16).contains(s.utf16.count) else { return false }
        return all(s, lowerOrDigit)
    }
    /// `^[a-f0-9]{8,64}$` — a build id, and the only thing allowed to name a bundle directory.
    static func goodBuildId(_ s: String?) -> Bool {
        guard let s, (8...64).contains(s.utf16.count) else { return false }
        return all(s, hexDigit)
    }
    private static func goodSha(_ s: String) -> Bool { s.utf16.count == 64 && all(s, hexDigit) }

    // ── base64: exactly one spelling, as on Android ──────────────────────
    static func unbase64(_ s: String?) -> [UInt8]? {
        guard let s else { return nil }
        let u = Array(s.utf16)
        let n = u.count
        guard n % 4 == 0 else { return nil }
        let pad = (n == 0 || u[n - 1] != 0x3d) ? 0 : (u[n - 2] == 0x3d ? 2 : 1)
        var out = [UInt8]()
        out.reserveCapacity(n / 4 * 3)
        var acc = 0, bits = 0
        for i in 0..<(n - pad) {
            let v = b64Value(u[i])
            if v < 0 { return nil }
            acc = (acc << 6) | v
            bits += 6
            if bits >= 8 {
                bits -= 8
                out.append(UInt8((acc >> bits) & 0xff))
                acc &= (1 << bits) - 1
            }
        }
        guard out.count == n / 4 * 3 - pad else { return nil }
        return acc == 0 ? out : nil
    }

    private static func b64Value(_ c: UInt16) -> Int {
        switch c {
        case 0x41...0x5a: return Int(c) - 0x41
        case 0x61...0x7a: return Int(c) - 0x61 + 26
        case 0x30...0x39: return Int(c) - 0x30 + 52
        case 0x2b: return 62
        case 0x2f: return 63
        default: return -1
        }
    }

    // ── keys and signatures ──────────────────────────────────────────────
    static func publicKey(_ spkiBase64: String?) -> P256.Signing.PublicKey? {
        guard let der = unbase64(spkiBase64), der.count == P256_SPKI_LENGTH,
              Array(der.prefix(P256_SPKI_HEADER.count)) == P256_SPKI_HEADER else { return nil }
        return try? P256.Signing.PublicKey(derRepresentation: Data(der))
    }

    static func validKey(_ spkiBase64: String?) -> Bool { publicKey(spkiBase64) != nil }

    /// SHA-256 of the key's DER, hex: what a person compares.
    static func fingerprint(_ spkiBase64: String) -> String? {
        guard let der = unbase64(spkiBase64) else { return nil }
        return hex(Array(SHA256.hash(data: Data(der))))
    }

    static func grouped(_ hexText: String) -> String {
        var out = ""
        for (i, c) in hexText.enumerated() {
            if i > 0 && i % 4 == 0 { out.append(" ") }
            out.append(c)
        }
        return out
    }

    private static func scalarInRange(_ v: ArraySlice<UInt8>) -> Bool {
        let b = Array(v)
        guard b.contains(where: { $0 != 0 }) else { return false }
        for i in 0..<32 where b[i] != P256_N[i] { return b[i] < P256_N[i] }
        return false   // equal to n
    }

    /// ECDSA P-256 / SHA-256 over `signed`, signature IEEE P1363 r||s (64 bytes).
    static func signatureOk(_ signed: [UInt8]?, _ sigP1363: [UInt8]?, _ spkiBase64: String) -> Bool {
        guard let signed, let sig = sigP1363, sig.count == 64,
              scalarInRange(sig[0..<32]), scalarInRange(sig[32..<64]),
              let key = publicKey(spkiBase64),
              let s = try? P256.Signing.ECDSASignature(rawRepresentation: Data(sig)) else { return false }
        return key.isValidSignature(s, for: Data(signed))
    }

    // ── the manifest ─────────────────────────────────────────────────────
    static func parse(_ signed: [UInt8]?) throws -> Manifest {
        guard let signed, signed.count <= SIGNED_MAX else { throw malformed("its size") }
        guard let text = strictUtf8(signed) else { throw malformed("its text") }
        guard case .obj(let m) = try readJson(text) else { throw malformed("its shape") }
        guard case .int(1)? = m["v"] else { throw malformed("its version") }
        guard case .str(let hostId)? = m["hostId"], goodHostId(hostId) else { throw malformed("hostId") }
        guard case .str(let buildId)? = m["buildId"], goodBuildId(buildId) else { throw malformed("buildId") }
        let gen = try count(m["gen"], "gen")
        let total = try count(m["total"], "total")
        guard case .arr(let files)? = m["files"], !files.isEmpty else { throw malformed("files") }
        var entries: [Entry] = []
        var seen = Set<String>()
        var sum: Int64 = 0
        for row in files {
            guard case .obj(let f) = row else { throw malformed("files") }
            guard case .str(let path)? = f["path"], goodPath(path) else { throw malformed("a path") }
            guard seen.insert(path).inserted else { throw malformed("a repeated path") }
            let size = try count(f["size"], "a size")
            guard case .str(let sha)? = f["sha256"], goodSha(sha) else { throw malformed("a hash") }
            if size > SAFE_INT_MAX - sum { throw malformed("total") }
            sum += size
            entries.append(Entry(path: path, size: size, sha256: sha))
        }
        if sum != total { throw malformed("total") }
        if !seen.contains("index.html") { throw malformed("files") }
        return Manifest(hostId: hostId, buildId: buildId, gen: gen, total: total, files: entries)
    }

    private static func malformed(_ what: String) -> Refused {
        Refused(BAD_MANIFEST, "the signed list of files is malformed (\(what))")
    }

    private static func count(_ v: Json?, _ what: String) throws -> Int64 {
        guard case .int(let n)? = v, n >= 0, n <= SAFE_INT_MAX else { throw malformed(what) }
        return n
    }

    /// A path inside a bundle: no empty, `.` or `..` segment, no leading `/`, no backslash, no
    /// control character — Android's `ShellBundleVerify.goodPath`, rule for rule.
    ///
    /// Segments are cut on the `/` BYTE, never on Swift Characters: a `/` followed by a
    /// combining mark is one grapheme, so a Character split would read `../\u{301}x` as one
    /// harmless segment while the filesystem sees `..`.
    static func goodPath(_ p: String) -> Bool {
        let u = Array(p.utf16)
        if u.isEmpty || u.count > PATH_MAX { return false }
        for c in u where c < 0x20 || c == 0x7f || c == 0x5c { return false }
        return segments(p) != nil
    }

    /// The path's segments, cut on the `/` byte; nil when any is empty, `.` or `..`.
    static func segments(_ p: String) -> [String]? {
        var out: [String] = []
        for seg in Array(p.utf8).split(separator: 0x2f, omittingEmptySubsequences: false) {
            if seg.isEmpty || Array(seg) == [0x2e] || Array(seg) == [0x2e, 0x2e] { return nil }
            guard let s = String(bytes: seg, encoding: .utf8) else { return nil }
            out.append(s)
        }
        return out
    }

    private static func strictUtf8(_ bytes: [UInt8]) -> String? {
        var it = bytes.makeIterator()
        var dec = UTF8()
        var scalars = String.UnicodeScalarView()
        while true {
            switch dec.decode(&it) {
            case .scalarValue(let s): scalars.append(s)
            case .emptyInput: return String(scalars)
            case .error: return nil
            }
        }
    }

    // ── the directory ────────────────────────────────────────────────────
    private enum Kind { case dir, file(Int64), link, other, missing }

    private static func kind(_ path: String) -> Kind {
        var st = stat()
        guard lstat(path, &st) == 0 else { return .missing }
        switch st.st_mode & S_IFMT {
        case S_IFDIR: return .dir
        case S_IFREG: return .file(Int64(st.st_size))
        case S_IFLNK: return .link
        default: return .other
        }
    }

    /// The directory holds exactly the signed files, at their sizes and hashes; no links,
    /// no extra file or empty directory, at most 32 deep.
    static func checkFiles(_ root: URL, _ m: Manifest) throws {
        switch kind(root.path) {
        case .dir: break
        case .link: throw badFiles("the bundle directory is a link")
        default: throw badFiles("the bundle directory cannot be read")
        }
        var want: [String: Entry] = [:]
        for e in m.files { want[e.path] = e }
        var found = Set<String>()
        try walk(root.path, "", 0, want, &found)
        for e in m.files where !found.contains(e.path) { throw badFiles("\(e.path) is missing") }
    }

    private static func walk(_ dir: String, _ prefix: String, _ depth: Int, _ want: [String: Entry],
                             _ found: inout Set<String>) throws {
        if depth > DIR_DEPTH_MAX { throw badFiles("the directories go too deep") }
        guard let kids = try? FileManager.default.contentsOfDirectory(atPath: dir) else {
            throw badFiles("\(prefix) cannot be read")
        }
        if kids.isEmpty { throw badFiles("extra empty directory \(prefix)") }
        for name in kids {
            let rel = prefix + name
            let full = dir + "/" + name
            switch kind(full) {
            case .link: throw badFiles("\(rel) is a link")
            case .dir: try walk(full, rel + "/", depth + 1, want, &found)
            case .file(let size):
                guard let e = want[rel] else { throw badFiles("extra file \(rel)") }
                if size != e.size { throw badFiles("\(rel) has the wrong size") }
                if try sha256Of(full, rel) != e.sha256 { throw badFiles("\(rel) has the wrong hash") }
                found.insert(rel)
            default: throw badFiles("\(rel) is not a plain file")
            }
        }
    }

    private static func badFiles(_ what: String) -> Refused {
        Refused(BAD_FILES, "the bundle does not match what the desktop signed: \(what)")
    }

    private static func sha256Of(_ path: String, _ rel: String) throws -> String {
        guard let fh = FileHandle(forReadingAtPath: path) else { throw badFiles("\(rel) cannot be read") }
        defer { try? fh.close() }
        var h = SHA256()
        while true {
            // nil is the end of the file; a read error throws.
            let chunk: Data?
            do { chunk = try fh.read(upToCount: 64 * 1024) } catch { throw badFiles("\(rel) cannot be read") }
            guard let chunk, !chunk.isEmpty else { break }
            h.update(data: chunk)
        }
        return hex(Array(h.finalize()))
    }

    static func hex(_ bytes: [UInt8]) -> String {
        let digits = Array("0123456789abcdef")
        var out = ""
        out.reserveCapacity(bytes.count * 2)
        for b in bytes { out.append(digits[Int(b >> 4)]); out.append(digits[Int(b & 0xf)]) }
        return out
    }

    private static func hexBytes(_ s: String) -> [UInt8] {
        let c = Array(s.utf8)
        return stride(from: 0, to: c.count, by: 2).map { UInt8(String(bytes: c[$0..<$0 + 2], encoding: .ascii)!, radix: 16)! }
    }

    // ── JSON: strict, one meaning per text (a repeated key is refused) ───
    indirect enum Json { case obj([String: Json]), arr([Json]), str(String), int(Int64), dbl, bool(Bool), null }

    static func readJson(_ text: String) throws -> Json {
        var r = JsonReader(Array(text.utf16))
        let v = try r.value(0)
        r.space()
        if r.i != r.s.count { throw malformed("its text") }
        return v
    }

    private struct JsonReader {
        let s: [UInt16]
        var i = 0
        init(_ s: [UInt16]) { self.s = s }

        mutating func space() {
            while i < s.count, s[i] == 0x20 || s[i] == 0x09 || s[i] == 0x0d || s[i] == 0x0a { i += 1 }
        }

        mutating func eat(_ c: UInt16) -> Bool {
            space()
            if i < s.count && s[i] == c { i += 1; return true }
            return false
        }

        func startsWith(_ word: String) -> Bool {
            let w = Array(word.utf16)
            return i + w.count <= s.count && Array(s[i..<i + w.count]) == w
        }

        mutating func value(_ depth: Int) throws -> Json {
            if depth > ShellBundleVerify.JSON_DEPTH_MAX { throw malformed("its depth") }
            space()
            if i >= s.count { throw malformed("its text") }
            switch s[i] {
            case 0x7b: return try object(depth)
            case 0x5b: return try array(depth)
            case 0x22: return .str(try string())
            default: break
            }
            if startsWith("true") { i += 4; return .bool(true) }
            if startsWith("false") { i += 5; return .bool(false) }
            if startsWith("null") { i += 4; return .null }
            return try number()
        }

        mutating func object(_ depth: Int) throws -> Json {
            i += 1
            var out: [String: Json] = [:]
            if eat(0x7d) { return .obj(out) }
            repeat {
                space()
                if i >= s.count || s[i] != 0x22 { throw malformed("its text") }
                let key = try string()
                if out[key] != nil { throw malformed("a repeated key") }
                if !eat(0x3a) { throw malformed("its text") }
                out[key] = try value(depth + 1)
            } while eat(0x2c)
            if !eat(0x7d) { throw malformed("its text") }
            return .obj(out)
        }

        mutating func array(_ depth: Int) throws -> Json {
            i += 1
            var out: [Json] = []
            if eat(0x5d) { return .arr(out) }
            repeat { out.append(try value(depth + 1)) } while eat(0x2c)
            if !eat(0x5d) { throw malformed("its text") }
            return .arr(out)
        }

        mutating func string() throws -> String {
            i += 1
            var out: [UInt16] = []
            while i < s.count {
                let c = s[i]; i += 1
                if c == 0x22 { return try units(out) }
                if c < 0x20 { throw malformed("its text") }
                if c != 0x5c { out.append(c); continue }
                if i >= s.count { break }
                let e = s[i]; i += 1
                switch e {
                case 0x22, 0x5c, 0x2f: out.append(e)
                case 0x62: out.append(0x08)
                case 0x66: out.append(0x0c)
                case 0x6e: out.append(0x0a)
                case 0x72: out.append(0x0d)
                case 0x74: out.append(0x09)
                case 0x75: out.append(try unicodeEscape())
                default: throw malformed("its text")
                }
            }
            throw malformed("its text")
        }

        /// UTF-16 to a String, refusing a lone surrogate (Java would keep one; no host sends it).
        func units(_ u: [UInt16]) throws -> String {
            var k = 0
            while k < u.count {
                let c = u[k]
                if c >= 0xd800 && c <= 0xdbff {
                    guard k + 1 < u.count, u[k + 1] >= 0xdc00 && u[k + 1] <= 0xdfff else { throw malformed("its text") }
                    k += 2
                } else if c >= 0xdc00 && c <= 0xdfff {
                    throw malformed("its text")
                } else {
                    k += 1
                }
            }
            return String(decoding: u, as: UTF16.self)
        }

        mutating func unicodeEscape() throws -> UInt16 {
            if i + 4 > s.count { throw malformed("its text") }
            var v: UInt16 = 0
            for _ in 0..<4 {
                let c = s[i]; i += 1
                let d: UInt16
                switch c {
                case 0x30...0x39: d = c - 0x30
                case 0x61...0x66: d = c - 0x61 + 10
                case 0x41...0x46: d = c - 0x41 + 10
                default: throw malformed("its text")
                }
                v = v * 16 + d
            }
            return v
        }

        /// `-?(0|[1-9][0-9]*)(\.[0-9]+)?([eE][+-]?[0-9]+)?` — an integer literal in range is a
        /// count; a fraction, an exponent or anything too big is never one.
        mutating func number() throws -> Json {
            let start = i
            let allowed = Array("+-.eE0123456789".utf16)
            while i < s.count && allowed.contains(s[i]) { i += 1 }
            let t = Array(s[start..<i])
            var k = 0
            func digit(_ x: Int) -> Bool { x < t.count && t[x] >= 0x30 && t[x] <= 0x39 }
            if k < t.count && t[k] == 0x2d { k += 1 }
            guard digit(k) else { throw malformed("its text") }
            if t[k] == 0x30 { k += 1 } else { while digit(k) { k += 1 } }
            var integral = true
            if k < t.count && t[k] == 0x2e {
                integral = false; k += 1
                guard digit(k) else { throw malformed("its text") }
                while digit(k) { k += 1 }
            }
            if k < t.count && (t[k] == 0x65 || t[k] == 0x45) {
                integral = false; k += 1
                if k < t.count && (t[k] == 0x2b || t[k] == 0x2d) { k += 1 }
                guard digit(k) else { throw malformed("its text") }
                while digit(k) { k += 1 }
            }
            guard k == t.count else { throw malformed("its text") }
            if integral, let n = Int64(String(decoding: t, as: UTF16.self)) { return .int(n) }
            return .dbl
        }
    }
}

// MARK: - Pins (pure; port of ShellUpdatePins.java)

enum ShellUpdatePins {
    typealias Manifest = ShellBundleVerify.Manifest
    typealias Refused = ShellBundleVerify.Refused

    struct Pin: Equatable { let hostId: String; let key: String; let gen: Int64 }
    enum Ask {
        case alreadyPinned, firstDesktop, anotherDesktop, keyChanged
        /// The yes counts only with the phone's owner proven, by face, finger or passcode.
        var owner: Bool { self == .anotherDesktop || self == .keyChanged }
    }
    struct Stored { let signed: String; let sig: String }

    /// A store that exists but cannot be read stands for one row matching no desktop: no pin
    /// is empty, so nothing unsigned passes, and nothing verifies against it either.
    private static let UNREADABLE = ""
    static let unreadable = [Pin(hostId: UNREADABLE, key: UNREADABLE, gen: 0)]
    /// One line of an alert, quotes included.
    private static let NAME_MAX = 40
    /// No script needs more on one letter, and a tower of them is drawn over the lines beside it.
    private static let MARKS_MAX = 3
    /// The alert puts the name in quotes, so the name has none of its own.
    private static let DOUBLE_QUOTES = Set("\"\u{ab}\u{bb}\u{201c}\u{201d}\u{201e}\u{201f}\u{2033}\u{2036}\u{275d}\u{275e}\u{301d}\u{301e}\u{301f}\u{ff02}".unicodeScalars)
    /// A full host name (253) and a port.
    private static let ADDRESS_MAX = 260

    static func parse(_ json: String?) -> [Pin] {
        guard let json, !json.isEmpty else { return [] }
        guard case .arr(let rows)? = try? ShellBundleVerify.readJson(json) else { return unreadable }
        var out: [Pin] = []
        for row in rows {
            guard case .obj(let m) = row,
                  case .str(let hostId)? = m["hostId"], ShellBundleVerify.goodHostId(hostId),
                  case .str(let key)? = m["key"],
                  case .int(let gen)? = m["gen"], gen >= 0 else { return unreadable }
            out.append(Pin(hostId: hostId, key: key, gen: gen))
        }
        return out
    }

    static func serialize(_ pins: [Pin]) -> String {
        "[" + real(pins).map { "{\"hostId\":\"\($0.hostId)\",\"key\":\"\($0.key)\",\"gen\":\($0.gen)}" }.joined(separator: ",") + "]"
    }

    static func real(_ pins: [Pin]) -> [Pin] { pins.filter { $0.hostId != UNREADABLE } }

    /// Over the stored text, not the rows: an emptied list has no rows either, and is not a
    /// first time. Nil: no desktop was ever allowed here.
    static func ask(_ store: String?, _ hostId: String, _ key: String) -> Ask {
        var host = false
        for p in parse(store) where p.hostId == hostId {
            if p.key == key { return .alreadyPinned }
            host = true
        }
        if host { return .keyChanged }
        return (store ?? "").isEmpty ? .firstDesktop : .anotherDesktop
    }

    /// The text to store after a yes, or nil where that yes is not enough. Judged at the moment
    /// of writing: page code picks when it asks, so a question put before another desktop was
    /// allowed must not be the answer to the one that would be put now.
    static func accept(_ store: String?, _ hostId: String, _ key: String, answered: Ask, owner: Bool) -> String? {
        let now = ask(store, hostId, key)
        if now == .alreadyPinned { return store }
        guard now == answered, owner || !now.owner else { return nil }
        return serialize(forget(real(parse(store)), hostId) + [Pin(hostId: hostId, key: key, gen: 0)])
    }

    static func forget(_ pins: [Pin], _ hostId: String) -> [Pin] { pins.filter { $0.hostId != hostId } }

    /// Never lowers. `judged`: the rows the bundle was verified against. A key allowed for that
    /// desktop since then is not the one that signed it, and starts at its own 0.
    static func raise(_ pins: [Pin], judged: [Pin], _ hostId: String, _ gen: Int64) -> [Pin] {
        pins.map { p in
            let lift = p.hostId == hostId && p.gen < gen && judged.contains { $0.hostId == hostId && $0.key == p.key }
            return lift ? Pin(hostId: p.hostId, key: p.key, gen: gen) : p
        }
    }

    static func highWater(_ pins: [Pin], _ hostId: String) -> Int64 {
        pins.filter { $0.hostId == hostId }.map(\.gen).max() ?? 0
    }

    // ── the gate ─────────────────────────────────────────────────────────
    /// `finishBundle`. With no pin at all nothing is taken, signed or not, until a person
    /// allowed a desktop to send updates.
    static func admit(_ pins: [Pin], _ id: String, _ signed: String?, _ sig: String?, _ dir: URL) throws -> Manifest {
        if pins.isEmpty { throw nobodyAllowed }
        guard let signed else {
            throw Refused(ShellBundleVerify.UNSIGNED,
                          "this bundle is not signed and this phone only takes signed updates")
        }
        return try verified(pins, id, signed, sig, dir, checkGen: true)
    }

    private static var nobodyAllowed: Refused {
        Refused(ShellBundleVerify.PIN_FIRST, "this phone takes no update until a desktop was allowed to send one")
    }

    /// `stage` / `applyNow`: from what was kept beside the bundle.
    static func recheck(_ pins: [Pin], _ id: String, _ stored: Stored?, _ dir: URL) throws {
        if pins.isEmpty { throw nobodyAllowed }
        guard let stored else {
            throw Refused(ShellBundleVerify.NOT_VERIFIED,
                          "this phone has no verified signature for that bundle: it has to be downloaded again")
        }
        _ = try verified(pins, id, stored.signed, stored.sig, dir, checkGen: true)
    }

    /// The launch check. `gen` is not compared: the high-water mark was raised by this very
    /// bundle when it was admitted, and a later admitted one replaced the stored path anyway.
    static func servable(_ pins: [Pin], _ id: String, _ stored: Stored?, _ dir: URL) -> Bool {
        if pins.isEmpty { return false }
        guard let stored else { return false }
        return (try? verified(pins, id, stored.signed, stored.sig, dir, checkGen: false)) != nil
    }

    static func verified(_ pins: [Pin], _ id: String, _ signed: String, _ sig: String?, _ dir: URL,
                         checkGen: Bool) throws -> Manifest {
        guard let bytes = ShellBundleVerify.unbase64(signed) else {
            throw Refused(ShellBundleVerify.BAD_MANIFEST, "the signed list of files is not base64")
        }
        let m = try ShellBundleVerify.parse(bytes)
        let sigBytes = ShellBundleVerify.unbase64(sig)
        var hostPinned = false
        var good = false
        for p in pins where p.hostId == m.hostId {
            hostPinned = true
            good = good || ShellBundleVerify.signatureOk(bytes, sigBytes, p.key)
        }
        if !hostPinned {
            throw Refused(ShellBundleVerify.NOT_PINNED, "this bundle comes from a desktop this phone has not pinned")
        }
        if !good {
            throw Refused(ShellBundleVerify.BAD_SIGNATURE,
                          "the signature on this bundle does not match the key pinned for that desktop")
        }
        if m.buildId != id {
            throw Refused(ShellBundleVerify.WRONG_BUILD, "the signature is for a different build than this bundle")
        }
        if checkGen && m.gen < highWater(pins, m.hostId) {
            throw Refused(ShellBundleVerify.ROLLBACK, "this bundle is older than one this phone already took from that desktop")
        }
        try ShellBundleVerify.checkFiles(dir, m)
        return m
    }

    // ── what the alerts say ──────────────────────────────────────────────
    /// The desktop's name as an alert may print it: `ShellUpdatePins.java` says why, and
    /// `update-ask-words.json` holds both to the same answers.
    static func safeName(_ name: String?, _ hostId: String) -> String {
        var out = String.UnicodeScalarView()
        var kept = 0
        var marks = 0
        for scalar in (name ?? "").unicodeScalars where kept < NAME_MAX {
            var c = scalar
            var mark = false
            switch c.properties.generalCategory {
            case .control, .format, .surrogate, .privateUse, .unassigned, .lineSeparator, .paragraphSeparator:
                continue
            case .spaceSeparator: c = " "
            case .nonspacingMark, .enclosingMark: mark = true
            default: break
            }
            if DOUBLE_QUOTES.contains(c) { continue }
            if c == " " && (out.last ?? " ") == " " { continue }
            marks = mark ? marks + 1 : 0
            if marks > MARKS_MAX { continue }
            out.append(c)
            kept += 1
        }
        let t = String(out).trimmingCharacters(in: .whitespacesAndNewlines)
        return t.isEmpty ? hostId : t
    }

    /// The address the phone dials, or "" for text that is not one. Page code sends it like the
    /// name, so it is only what an honest page adds: a desktop picks its own name and not where
    /// the phone reaches it.
    static func safeAddress(_ address: String?) -> String {
        let s = Array((address ?? "").utf8)
        let ok = s.count <= ADDRESS_MAX && s.allSatisfy { c in
            (c >= 0x30 && c <= 0x39) || (c >= 0x41 && c <= 0x5a) || (c >= 0x61 && c <= 0x7a)
                || c == 0x2d || c == 0x2e || c == 0x3a || c == 0x5b || c == 0x5d || c == 0x5f   // - . : [ ] _
        }
        return ok ? address ?? "" : ""
    }

    /// Title, message, yes, no: word for word `ShellUpdatePins.java`'s (`update-ask-words.json`
    /// holds both to it). `address` is `safeAddress`'s.
    static func pinWords(_ ask: Ask, _ name: String, _ address: String, _ key: String) -> [String] {
        let who = "\"\(name)\"\nAddress: \(address.isEmpty ? "not given" : address)\n\n"
        let print = ShellBundleVerify.grouped(ShellBundleVerify.fingerprint(key) ?? "")
        if ask == .keyChanged {
            return ["This desktop's update key changed",
                    who + "It now signs its updates with a different key. A desktop that was set up again does this, "
                    + "and so does one pretending to be it.\n\n"
                    + "If you allow the new key, the old one stops working, and what this desktop sends "
                    + "can read the sign-ins of every desktop saved in this app.\n\n"
                    + "If you keep the old key, the app will not ask again. You can still allow the new one "
                    + "in Settings, under \"app version\".\n\n"
                    + "New key fingerprint:\n\(print)",
                    "Allow new key", "Keep old key"]
        }
        return ["Let this desktop update the app?",
                who + "A desktop that may update the app runs its own code in here, and that code can read the "
                + "sign-ins of every desktop saved in this app.\n\n"
                + (ask == .anotherDesktop
                    ? "If another desktop already updates the app, this one does not need to.\n\n" : "")
                + "If you say no, the app will not ask again. You can still allow it in Settings, "
                + "under \"app version\".\n\n"
                + "Key fingerprint:\n\(print)",
                "Allow", "Don't allow"]
    }

    /// The system sheet's one line, after the alert's yes. Face ID shows none: the alert said it all.
    static func ownerReason(_ ask: Ask, _ name: String, _ address: String) -> String {
        let desktop = address.isEmpty ? name : "\(name) (\(address))"
        return ask == .keyChanged ? "allow the new update key of \(desktop)" : "let \(desktop) update this app"
    }

    /// `last`: no desktop stays that may update the app.
    static func forgetWords(_ name: String, last: Bool) -> [String] {
        ["Forget this desktop's update key?",
         "\"\(name)\" will no longer be able to update this app. If the build running now came from it, "
         + "the app restarts on the build inside it."
         + (last ? "\n\nNo other desktop is allowed to, so the app takes no updates until you allow one again." : ""),
         "Forget", "Keep"]
    }

    // ── what is kept beside a bundle ─────────────────────────────────────
    static func writeStored(_ url: URL, _ signed: String, _ sig: String) throws {
        try ShellUpdateFiles.durableWrite(Data((signed + "\n" + sig + "\n").utf8), to: url)
    }

    static func readStored(_ url: URL) -> Stored? {
        guard let attrs = try? FileManager.default.attributesOfItem(atPath: url.path),
              attrs[.type] as? FileAttributeType == .typeRegular,
              let size = attrs[.size] as? NSNumber, size.intValue <= 4 * ShellBundleVerify.SIGNED_MAX,
              let data = try? Data(contentsOf: url) else { return nil }
        let lines = data.split(separator: 0x0a, omittingEmptySubsequences: false)
        guard lines.count == 3, lines[2].isEmpty,
              let signed = String(data: lines[0], encoding: .utf8),
              let sig = String(data: lines[1], encoding: .utf8) else { return nil }
        return Stored(signed: signed, sig: sig)
    }
}

// MARK: - Files (pure)

enum ShellUpdateFiles {
    struct Refused: Error { let words: String }

    /// Write one downloaded file under `root` (a `.part` directory). The path comes off the
    /// network: it must be a clean relative path (`goodPath`: no `..`, no empty segment, no
    /// backslash), every directory on the way must be a real directory, never a link, the
    /// file is opened with O_NOFOLLOW, and the resolved result must still be inside `root`.
    static func write(root: URL, path: String, data: Data) throws {
        guard ShellBundleVerify.goodPath(path) else { throw Refused(words: "path escapes the bundle") }
        var st = stat()
        guard lstat(root.path, &st) == 0, st.st_mode & S_IFMT == S_IFDIR else {
            throw Refused(words: "no bundle is being written")
        }
        guard let segs = ShellBundleVerify.segments(path), !segs.isEmpty else {
            throw Refused(words: "path escapes the bundle")
        }
        var dir = root.path
        for seg in segs.dropLast() {
            dir += "/" + seg
            if lstat(dir, &st) != 0 {
                guard mkdir(dir, 0o755) == 0 else { throw Refused(words: "cannot create \(seg)") }
            } else if st.st_mode & S_IFMT != S_IFDIR {
                throw Refused(words: "path escapes the bundle")
            }
        }
        let target = dir + "/" + segs.last!
        guard let realRoot = realpathOf(root.path), let realDir = realpathOf(dir),
              realDir == realRoot || realDir.hasPrefix(realRoot + "/") else {
            throw Refused(words: "path escapes the bundle")
        }
        let fd = open(target, O_WRONLY | O_CREAT | O_TRUNC | O_NOFOLLOW, 0o644)
        guard fd >= 0 else { throw Refused(words: errno == ELOOP ? "path escapes the bundle" : "write failed") }
        defer { close(fd) }
        guard writeAll(fd, data) else { throw Refused(words: "write failed") }
    }

    /// Temp file, fsync, rename: a crash leaves the old content or the new, never half.
    static func durableWrite(_ data: Data, to url: URL) throws {
        let dir = url.deletingLastPathComponent()
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let tmp = url.path + ".tmp"
        let fd = open(tmp, O_WRONLY | O_CREAT | O_TRUNC | O_NOFOLLOW, 0o600)
        guard fd >= 0 else { throw Refused(words: "cannot write \(url.lastPathComponent)") }
        let ok = writeAll(fd, data) && fsync(fd) == 0
        close(fd)
        guard ok, rename(tmp, url.path) == 0 else {
            unlink(tmp)
            throw Refused(words: "cannot finalise \(url.lastPathComponent)")
        }
    }

    private static func writeAll(_ fd: Int32, _ data: Data) -> Bool {
        data.withUnsafeBytes { (buf: UnsafeRawBufferPointer) -> Bool in
            guard var p = buf.baseAddress else { return true }
            var left = buf.count
            while left > 0 {
                let n = Darwin.write(fd, p, left)
                if n < 0 { if errno == EINTR { continue }; return false }
                left -= n
                p = p.advanced(by: n)
            }
            return true
        }
    }

    static func realpathOf(_ path: String) -> String? {
        guard let r = realpath(path, nil) else { return nil }
        defer { free(r) }
        return String(cString: r)
    }
}

#if canImport(Capacitor)

// MARK: - Storage and the launch check

enum ShellUpdateBoot {
    static let MAX_BOOT_FAILS = 3
    static let BOOT_DEADLINE: TimeInterval = 15
    /// `updateTrust.ts` NATIVE_UNVERIFIED_REASON reads this exact sentence.
    static let UNVERIFIED_REASON = "it is not signed by a desktop this phone trusts"

    private static let KEY_PATH = "serverBasePath"   // Capacitor's KeyValueStore key
    private static let K_BOOT_FAILS = "shell.update.bootFails"
    private static let K_LAST_RECOVERY = "shell.update.lastRecoveryAt"
    private static let K_BAD_BUILD = "shell.update.badBuild"
    private static let K_BAD_REASON = "shell.update.badReason"
    private static let K_BINARY = "shell.update.binary"

    static var defaults: UserDefaults { .standard }

    private static let library = FileManager.default.urls(for: .libraryDirectory, in: .userDomainMask)[0]
    /// Where Capacitor looks for a persisted bundle — the only place a final bundle can be.
    static let snapshots = library.appendingPathComponent("NoCloud/ionic_built_snapshots", isDirectory: true)
    /// `signed` + `sig` per bundle: a sibling, so they are not part of the served file set.
    static let manifests = library.appendingPathComponent("NoCloud/shell-bundle-manifests", isDirectory: true)
    /// The pin store. Not Documents: the Files app can write there.
    static let pinsFile = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        .appendingPathComponent("ShellUpdate/update-keys.json")

    static func bundleDir(_ id: String) -> URL { snapshots.appendingPathComponent(id, isDirectory: true) }
    static func partDir(_ id: String) -> URL { snapshots.appendingPathComponent(id + ".part", isDirectory: true) }
    static func manifestFile(_ id: String) -> URL { manifests.appendingPathComponent(id + ".manifest") }

    static var builtInPath: String { Bundle.main.url(forResource: "public", withExtension: nil)?.path ?? "" }

    // ── pins ─────────────────────────────────────────────────────────────
    static let pinLock = NSLock()

    static func pins() -> [ShellUpdatePins.Pin] { ShellUpdatePins.parse(pinStore()) }

    /// The pin store as text: `ShellUpdatePins.ask` tells an emptied one from none.
    static func pinStore() -> String? {
        pinLock.lock(); defer { pinLock.unlock() }
        return readPinStore()
    }

    /// No file: nil, nobody was ever allowed. A file that exists but cannot be read (before
    /// first unlock, corrupt, empty): text `parse` calls unreadable, which refuses everything.
    private static func readPinStore() -> String? {
        let unreadable = "unreadable"
        var st = stat()
        if lstat(pinsFile.path, &st) != 0 { return errno == ENOENT ? nil : unreadable }
        guard let data = try? Data(contentsOf: pinsFile), !data.isEmpty else { return unreadable }
        return String(data: data, encoding: .utf8) ?? unreadable
    }

    /// Durable before it returns. True: it is on disk.
    private static func writePinStore(_ text: String) -> Bool {
        do {
            try ShellUpdateFiles.durableWrite(Data(text.utf8), to: pinsFile)
            return true
        } catch {
            CAPLog.print("shell-update: could not save the update keys")
            return false
        }
    }

    /// Read-modify-write under the lock.
    static func updatePins(_ change: ([ShellUpdatePins.Pin]) -> [ShellUpdatePins.Pin]) {
        pinLock.lock(); defer { pinLock.unlock() }
        _ = writePinStore(ShellUpdatePins.serialize(change(ShellUpdatePins.parse(readPinStore()))))
    }

    /// Write a yes down, where `ShellUpdatePins.accept` finds it is enough for the store as it
    /// is now. False: nothing was kept.
    static func allow(_ hostId: String, _ key: String, answered: ShellUpdatePins.Ask, owner: Bool) -> Bool {
        pinLock.lock(); defer { pinLock.unlock() }
        guard let next = ShellUpdatePins.accept(readPinStore(), hostId, key, answered: answered, owner: owner) else { return false }
        return writePinStore(next)
    }

    // ── the stored path ──────────────────────────────────────────────────
    static var storedPath: String { KeyValueStore.standard[KEY_PATH, as: String.self] ?? "" }
    static func setStoredPath(_ path: String?) { KeyValueStore.standard[KEY_PATH] = path }

    /// The build id Capacitor would serve for a stored path: it keeps only the last component.
    static func idOf(_ path: String) -> String {
        path.isEmpty ? "" : URL(fileURLWithPath: path, isDirectory: true).lastPathComponent
    }

    /// Forget the stored path and remember which build it was and why.
    static func dropStoredBundle(_ path: String, _ reason: String) {
        setStoredPath(nil)
        let d = defaults
        d.set(0, forKey: K_BOOT_FAILS)
        d.set(nowMs(), forKey: K_LAST_RECOVERY)
        d.set(reason, forKey: K_BAD_REASON)
        let id = idOf(path)
        if ShellBundleVerify.goodBuildId(id) { d.set(id, forKey: K_BAD_BUILD) }
        CAPLog.print("shell-update: dropped bundle \(id): \(reason)")
    }

    static func nowMs() -> Int { Int(Date().timeIntervalSince1970 * 1000) }

    /// Verify what Capacitor would serve for `path`. Anything unexpected is a no: the
    /// worst outcome is the bundle inside the app.
    static func servable(_ path: String) -> Bool {
        let id = idOf(path)
        guard ShellBundleVerify.goodBuildId(id) else { return false }
        return ShellUpdatePins.servable(pins(), id, ShellUpdatePins.readStored(manifestFile(id)), bundleDir(id))
    }

    /**
     * Runs from `ShellViewController.instanceDescriptor()`, before Capacitor reads the
     * stored path — the only moment clearing it still changes which bundle loads.
     * Returns the directory that verified, or nil for the built-in bundle.
     */
    static func launchCheck() -> URL? {
        let d = defaults
        var stored = storedPath

        // A new binary starts on its own bundle. Not a failure, so nothing is marked bad.
        let marker = binaryMarker()
        if d.string(forKey: K_BINARY) != marker {
            d.set(marker, forKey: K_BINARY)
            d.set(0, forKey: K_BOOT_FAILS)
            if !stored.isEmpty { setStoredPath(nil); stored = "" }
        }

        if !stored.isEmpty {
            let id = idOf(stored)
            var isDir: ObjCBool = false
            let index = bundleDir(id).appendingPathComponent("index.html").path
            if !ShellBundleVerify.goodBuildId(id) || !FileManager.default.fileExists(atPath: index, isDirectory: &isDir) || isDir.boolValue {
                dropStoredBundle(stored, "its files were missing")
                stored = ""
            } else if !servable(stored) {
                // Not marked bad: it did not fail to start, and the same build arriving signed is welcome.
                setStoredPath(nil)
                d.set(nowMs(), forKey: K_LAST_RECOVERY)
                d.set(UNVERIFIED_REASON, forKey: K_BAD_REASON)
                CAPLog.print("shell-update: dropped unverified bundle \(id)")
                stored = ""
            }
        }

        var fails = d.integer(forKey: K_BOOT_FAILS)
        if fails >= MAX_BOOT_FAILS {
            // Only a downloaded bundle can be fallen back from; the built-in one just starts counting again.
            if !stored.isEmpty {
                dropStoredBundle(stored, "\(MAX_BOOT_FAILS) launches in a row never finished starting")
                stored = ""
            }
            fails = 0
        }
        d.set(fails + 1, forKey: K_BOOT_FAILS)
        return stored.isEmpty ? nil : bundleDir(idOf(stored))
    }

    /// After `super.instanceDescriptor()`: if Capacitor chose a downloaded directory that is
    /// not the one that just verified, serve the built-in bundle instead.
    static func settle(_ d: InstanceDescriptor, verified: URL?) -> InstanceDescriptor {
        let chosen = d.appLocation.standardizedFileURL.resolvingSymlinksInPath().path
        let builtIn = InstanceDescriptor().appLocation
        if chosen == builtIn.standardizedFileURL.resolvingSymlinksInPath().path { return d }
        if let verified, chosen == verified.standardizedFileURL.resolvingSymlinksInPath().path { return d }
        CAPLog.print("shell-update: refused an unverified start directory")
        d.appLocation = builtIn
        return d
    }

    /// The two version strings Capacitor compares, plus what changes on every build:
    /// the main executable's Mach-O UUID and the built-in web bundle's build id.
    static func binaryMarker() -> String {
        let info = Bundle.main.infoDictionary ?? [:]
        var parts = [info["CFBundleVersion"] as? String ?? "", info["CFBundleShortVersionString"] as? String ?? ""]
        parts.append(executableUUID() ?? "")
        let idFile = URL(fileURLWithPath: builtInPath).appendingPathComponent("build-id.txt")
        parts.append((try? String(contentsOf: idFile, encoding: .utf8))?.trimmingCharacters(in: .whitespacesAndNewlines) ?? "")
        if let exe = Bundle.main.executableURL,
           let a = try? FileManager.default.attributesOfItem(atPath: exe.path) {
            parts.append("\((a[.size] as? NSNumber)?.int64Value ?? 0)")
            parts.append("\(Int(((a[.modificationDate] as? Date)?.timeIntervalSince1970 ?? 0)))")
        }
        return parts.joined(separator: "|")
    }

    private static func executableUUID() -> String? {
        guard let header = _dyld_get_image_header(0) else { return nil }
        let is64 = header.pointee.magic == MH_MAGIC_64
        var cmd = UnsafeRawPointer(header).advanced(by: is64 ? MemoryLayout<mach_header_64>.size : MemoryLayout<mach_header>.size)
        for _ in 0..<header.pointee.ncmds {
            let lc = cmd.load(as: load_command.self)
            if lc.cmd == UInt32(LC_UUID) {
                let u = cmd.load(as: uuid_command.self).uuid
                return UUID(uuid: u).uuidString
            }
            cmd = cmd.advanced(by: Int(lc.cmdsize))
        }
        return nil
    }

    // ── shared with the plugin ───────────────────────────────────────────
    static var bootFails: Int { defaults.integer(forKey: K_BOOT_FAILS) }
    static func resetBootFails() { defaults.set(0, forKey: K_BOOT_FAILS) }
    static var lastRecoveryAt: Int { defaults.integer(forKey: K_LAST_RECOVERY) }
    static var badBuild: String { defaults.string(forKey: K_BAD_BUILD) ?? "" }
    static var badReason: String { defaults.string(forKey: K_BAD_REASON) ?? "" }
    static func clearBad() {
        defaults.removeObject(forKey: K_BAD_BUILD)
        defaults.removeObject(forKey: K_BAD_REASON)
    }

    /// Create the snapshot and manifest folders, kept out of iCloud backups.
    static func ensureDirs() {
        for dir in [snapshots, manifests] {
            try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
            var u = dir
            var v = URLResourceValues()
            v.isExcludedFromBackup = true
            try? u.setResourceValues(v)
        }
    }
}

// MARK: - The plugin

@objc(ShellUpdatePlugin)
public class ShellUpdatePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "ShellUpdatePlugin"
    public let jsName = "ShellUpdate"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "info", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "markHealthy", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "beginBundle", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "writeFile", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "finishBundle", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stage", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "applyNow", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "revertToBuiltIn", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "pinUpdateKey", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "forgetUpdateKey", returnType: CAPPluginReturnPromise),
    ]

    /// A tap this soon after the alert is on screen lands on neither button: page code picks
    /// the moment the alert opens and could put a button under the person's finger, and it
    /// keeps a refusal for good.
    private static let DIALOG_TAP_GUARD: TimeInterval = 0.7
    /// From forgetting a desktop to leaving its code: time for the page to write the answer down.
    private static let LEAVE_FORGOTTEN: TimeInterval = 1.5
    /// `pinUpdateKey`'s refusal where the owner has to be proven and the phone has no passcode.
    private static let NO_SCREEN_LOCK = "NO_SCREEN_LOCK"
    private static let BOOT_TICK: TimeInterval = 0.5

    /// Bumped per page load (main thread); `markHealthy` copies it into `healthyLoad`.
    private let loadLock = NSLock()
    private var pageLoad = 0
    private var healthyLoad = -1
    /// The alert on screen, if any: one at a time, so a page cannot stack them. Main thread.
    private var asking: UIAlertController?
    /// The owner is being asked for after an alert's yes: no other alert meanwhile. Main thread.
    private var proving = false

    override public func load() {
        ShellUpdateBoot.ensureDirs()
        // One message per new document, at its start: the boot deadline is per page load.
        // Page code can post it too; all that buys it is falling back to the built-in bundle.
        guard let ucc = bridge?.webView?.configuration.userContentController else { return }
        ucc.add(BootListener(self), name: "shellBootStart")
        ucc.addUserScript(WKUserScript(source: "window.webkit.messageHandlers.shellBootStart.postMessage(1);",
                                       injectionTime: .atDocumentStart, forMainFrameOnly: true))
    }

    // ── boot watchdog ────────────────────────────────────────────────────
    /// The directory a downloaded bundle is served from, or nil on the built-in one.
    private func downloadedBase() -> String? {
        guard let loc = bridge?.config.appLocation else { return nil }
        let path = loc.standardizedFileURL.resolvingSymlinksInPath().path
        let root = ShellUpdateBoot.snapshots.standardizedFileURL.resolvingSymlinksInPath().path
        return path.hasPrefix(root + "/") ? path : nil
    }

    fileprivate func pageStarted() {
        dispatchPrecondition(condition: .onQueue(.main))
        loadLock.lock(); pageLoad += 1; let load = pageLoad; loadLock.unlock()
        guard downloadedBase() != nil else { return }
        var onScreen: TimeInterval = 0
        func tick() {
            DispatchQueue.main.asyncAfter(deadline: .now() + Self.BOOT_TICK) { [weak self] in
                guard let self else { return }
                self.loadLock.lock(); let live = self.pageLoad == load && self.healthyLoad < load; self.loadLock.unlock()
                if !live { return }
                // Only time on screen counts: a bundle started in the background is not judged by
                // a WebView the system was not running.
                if UIApplication.shared.applicationState == .active { onScreen += Self.BOOT_TICK }
                if onScreen < ShellUpdateBoot.BOOT_DEADLINE { tick(); return }
                self.fallBack("it did not finish starting within \(Int(ShellUpdateBoot.BOOT_DEADLINE)) s on screen")
            }
        }
        tick()
    }

    /// Abandon the running downloaded bundle for the built-in one, right now. The page's
    /// `sayFallback` tells the person on the built-in bundle's first render.
    private func fallBack(_ reason: String) {
        guard let base = downloadedBase() else { return }
        ShellUpdateBoot.dropStoredBundle(base, reason)
        serve(ShellUpdateBoot.builtInPath)
    }

    private func serve(_ path: String) {
        DispatchQueue.main.async { [weak self] in
            (self?.bridge?.viewController as? CAPBridgeViewController)?.setServerBasePath(path: path)
        }
    }

    // ── JS API ───────────────────────────────────────────────────────────
    @objc func markHealthy(_ call: CAPPluginCall) {
        loadLock.lock(); healthyLoad = pageLoad; loadLock.unlock()
        ShellUpdateBoot.resetBootFails()
        // A build that was refused and then started fine (retried by hand) is no longer bad.
        if let base = downloadedBase(), ShellUpdateBoot.idOf(base) == ShellUpdateBoot.badBuild {
            ShellUpdateBoot.clearBad()
        }
        call.resolve()
    }

    @objc func info(_ call: CAPPluginCall) {
        let base = downloadedBase()
        let info = Bundle.main.infoDictionary ?? [:]
        let keys: [[String: Any]] = ShellUpdatePins.real(ShellUpdateBoot.pins()).map {
            ["hostId": $0.hostId, "key": $0.key, "gen": Int($0.gen)]
        }
        call.resolve([
            "builtIn": base == nil,
            "basePath": base ?? "",
            "staged": ShellUpdateBoot.storedPath,
            "lastRecoveryAt": ShellUpdateBoot.lastRecoveryAt,
            "badBuild": ShellUpdateBoot.badBuild,
            "badReason": ShellUpdateBoot.badReason,
            "updateKeys": keys,
            // No update before a desktop is allowed. A page reads its absence as an older Android
            // shell, which takes an unsigned bundle while it holds no key.
            "requiresPin": true,
            // The shell's OWN version: the bundle updates over the air, the binary does not.
            "versionName": info["CFBundleShortVersionString"] as? String ?? "",
            "versionCode": Int(info["CFBundleVersion"] as? String ?? "") ?? 0,
        ])
    }

    /// A fresh download, assembled in `<id>.part` and only renamed into place by `finishBundle`.
    @objc func beginBundle(_ call: CAPPluginCall) {
        guard let id = call.getString("id"), ShellBundleVerify.goodBuildId(id) else { call.reject("bad bundle id"); return }
        ShellUpdateBoot.ensureDirs()
        let part = ShellUpdateBoot.partDir(id)
        try? FileManager.default.removeItem(at: part)
        do {
            try FileManager.default.createDirectory(at: part, withIntermediateDirectories: false)
        } catch {
            call.reject("cannot create \(part.lastPathComponent)")
            return
        }
        call.resolve()
    }

    @objc func writeFile(_ call: CAPPluginCall) {
        guard let id = call.getString("id"), ShellBundleVerify.goodBuildId(id),
              let path = call.getString("path"), let b64 = call.getString("dataBase64") else {
            call.reject("bad arguments"); return
        }
        guard let data = Data(base64Encoded: b64) else { call.reject("bad base64"); return }
        do {
            try ShellUpdateFiles.write(root: ShellUpdateBoot.partDir(id), path: path, data: data)
            call.resolve()
        } catch let e as ShellUpdateFiles.Refused {
            call.reject(e.words)
        } catch {
            call.reject("write failed")
        }
    }

    /// Verify the completed `.part` and rename it into its final directory: the only way a
    /// final directory comes to exist. Plugin calls run one at a time on the bridge queue,
    /// so no `writeFile` lands between the check and the rename.
    @objc func finishBundle(_ call: CAPPluginCall) {
        guard let id = call.getString("id"), ShellBundleVerify.goodBuildId(id) else { call.reject("bad bundle id"); return }
        let fm = FileManager.default
        let part = ShellUpdateBoot.partDir(id)
        let dest = ShellUpdateBoot.bundleDir(id)
        let kept = ShellUpdateBoot.manifestFile(id)
        var isDir: ObjCBool = false
        if !fm.fileExists(atPath: part.appendingPathComponent("index.html").path, isDirectory: &isDir) || isDir.boolValue {
            try? fm.removeItem(at: part)
            call.reject("bundle has no index.html")
            return
        }
        let signed = call.getString("signed")
        let sig = call.getString("sig")
        let judged = ShellUpdateBoot.pins()
        let verified: ShellBundleVerify.Manifest
        do {
            verified = try ShellUpdatePins.admit(judged, id, signed, sig, part)
            if let signed, let sig { try ShellUpdatePins.writeStored(kept, signed, sig) }
        } catch let e as ShellBundleVerify.Refused {
            try? fm.removeItem(at: part)
            call.reject(e.words, e.code)
            return
        } catch {
            try? fm.removeItem(at: part)
            call.reject("cannot keep the bundle's signature", ShellBundleVerify.NOT_VERIFIED)
            return
        }
        try? fm.removeItem(at: dest)
        do {
            try fm.moveItem(at: part, to: dest)
        } catch {
            try? fm.removeItem(at: kept)
            call.reject("cannot finalise bundle")
            return
        }
        ShellUpdateBoot.updatePins { ShellUpdatePins.raise($0, judged: judged, verified.hostId, verified.gen) }
        call.resolve(["path": dest.path])
    }

    /// The common half of `stage` and `applyNow`: exists, verifies again, is not a held
    /// build; then persisted for the next launch. Nil when the call was rejected.
    private func take(_ call: CAPPluginCall) -> URL? {
        guard let id = call.getString("id"), ShellBundleVerify.goodBuildId(id) else { call.reject("bad bundle id"); return nil }
        let dest = ShellUpdateBoot.bundleDir(id)
        var isDir: ObjCBool = false
        if !FileManager.default.fileExists(atPath: dest.appendingPathComponent("index.html").path, isDirectory: &isDir) || isDir.boolValue {
            call.reject("no such bundle"); return nil
        }
        do {
            try ShellUpdatePins.recheck(ShellUpdateBoot.pins(), id, ShellUpdatePins.readStored(ShellUpdateBoot.manifestFile(id)), dest)
        } catch let e as ShellBundleVerify.Refused {
            call.reject(e.words, e.code); return nil
        } catch {
            call.reject("cannot check the bundle", ShellBundleVerify.NOT_VERIFIED); return nil
        }
        // After the re-verify: `force` answers a build that failed to start and nothing else.
        if id == ShellUpdateBoot.badBuild {
            if call.getBool("force") ?? false {
                ShellUpdateBoot.clearBad()
            } else {
                let reason = ShellUpdateBoot.badReason
                call.reject("build \(id.prefix(8)) did not start on this phone (\(reason.isEmpty ? "no reason recorded" : reason))", "BAD_BUILD")
                return nil
            }
        }
        ShellUpdateBoot.setStoredPath(dest.path)
        prune(keep: id)
        return dest
    }

    /// The bundle served from the NEXT launch; nothing reloads now.
    @objc func stage(_ call: CAPPluginCall) {
        if take(call) != nil { call.resolve() }
    }

    /// Switch to a finished bundle immediately (reloads the WebView).
    @objc func applyNow(_ call: CAPPluginCall) {
        guard let dest = take(call) else { return }
        call.resolve()
        serve(dest.path)
    }

    /// Back to the bundle inside the app: the manual twin of the boot watchdog.
    @objc func revertToBuiltIn(_ call: CAPPluginCall) {
        call.resolve()
        toBuiltIn()
    }

    private func toBuiltIn() {
        ShellUpdateBoot.setStoredPath(nil)
        ShellUpdateBoot.resetBootFails()
        serve(ShellUpdateBoot.builtInPath)
    }

    // ── pins: only a person's tap writes these ───────────────────────────
    /**
     * Allow a desktop to update this app: keep its key. The first one ever takes a tap in the
     * alert; each later one, a changed key included, also takes the phone's owner. Resolves
     * `{pinned:true}`, or `{pinned:false, said}` with nothing stored: `said` is "no" only for a
     * tap on the refusing button, an answer the page keeps for good, and "later" for the rest.
     */
    @objc func pinUpdateKey(_ call: CAPPluginCall) {
        let hostId = call.getString("hostId")
        let key = call.getString("key")
        guard let hostId, let key, ShellBundleVerify.goodHostId(hostId), ShellBundleVerify.validKey(key) else {
            call.reject("that is not a desktop's update key", "BAD_KEY"); return
        }
        let ask = ShellUpdatePins.ask(ShellUpdateBoot.pinStore(), hostId, key)
        if ask == .alreadyPinned { call.resolve(["pinned": true]); return }
        // The sheet, and its one busy latch, are the keystore plugin's.
        let lock = ask.owner ? bridge?.plugin(withName: "ShellKeystore") as? ShellKeystorePlugin : nil
        if ask.owner && !(lock?.canProveOwner() ?? false) {
            call.reject("this phone has no passcode, and allowing one more desktop needs it", Self.NO_SCREEN_LOCK)
            return
        }
        let name = ShellUpdatePins.safeName(call.getString("name"), hostId)
        let address = ShellUpdatePins.safeAddress(call.getString("address"))
        let settle: (Bool) -> Void = { owner in
            if ShellUpdateBoot.allow(hostId, key, answered: ask, owner: owner) {
                call.resolve(["pinned": true])
            } else {
                Self.notPinned(call, .later)
            }
        }
        askPerson(ShellUpdatePins.pinWords(ask, name, address, key)) { [weak self] said in
            guard said == .yes else { Self.notPinned(call, said); return }
            guard let lock else { settle(false); return }
            self?.proving = true
            lock.proveOwner(ShellUpdatePins.ownerReason(ask, name, address)) { owner in
                self?.proving = false
                if owner { settle(true) } else { Self.notPinned(call, .later) }
            }
        }
    }

    private static func notPinned(_ call: CAPPluginCall, _ said: Said) {
        call.resolve(["pinned": false, "said": said == .no ? "no" : "later"])
    }

    @objc func forgetUpdateKey(_ call: CAPPluginCall) {
        guard let hostId = call.getString("hostId"), ShellBundleVerify.goodHostId(hostId) else {
            call.reject("bad host id", "BAD_KEY"); return
        }
        let rows = ShellUpdateBoot.pins()
        if ShellUpdatePins.forget(rows, hostId).count == rows.count { call.resolve(["forgotten": true]); return }
        let name = ShellUpdatePins.safeName(call.getString("name"), hostId)
        askPerson(ShellUpdatePins.forgetWords(name, last: rows.count == 1)) { [weak self] said in
            if said == .yes {
                ShellUpdateBoot.updatePins { ShellUpdatePins.forget($0, hostId) }
                self?.leaveForgotten()
            }
            call.resolve(["forgotten": said == .yes])
        }
    }

    /// Back to the build inside the app where the launch check would now refuse the running one.
    /// A question still open may allow the same desktop again, so this waits for its answer.
    private func leaveForgotten() {
        DispatchQueue.main.asyncAfter(deadline: .now() + Self.LEAVE_FORGOTTEN) { [weak self] in
            guard let self else { return }
            if self.asking != nil || self.proving { self.leaveForgotten(); return }
            if let base = self.downloadedBase(), !ShellUpdateBoot.servable(base) { self.toBuiltIn() }
        }
    }

    private enum Said { case yes, no, later }

    /**
     * Put the question on screen. Answers exactly once, on the main thread: yes and no only
     * from their buttons, both disabled until the alert has been up for 700 ms; "later" from
     * an alert that never made it on screen, from the app not being in front, or from another
     * of these questions still open.
     *
     * @param words title, message, yes, no
     */
    private func askPerson(_ words: [String], _ then: @escaping (Said) -> Void) {
        DispatchQueue.main.async { [weak self] in
            guard let self, UIApplication.shared.applicationState == .active, self.asking == nil, !self.proving,
                  var top = self.bridge?.viewController else { then(.later); return }
            while let p = top.presentedViewController { top = p }
            var answered = false
            let alert = UIAlertController(title: words[0], message: words[1], preferredStyle: .alert)
            let finish: (Said) -> Void = { [weak self] said in
                guard !answered else { return }
                answered = true
                self?.asking = nil
                then(said)
            }
            let allow = UIAlertAction(title: words[2], style: .default) { _ in finish(.yes) }
            // Not `.cancel`: UIKit runs that one for Esc and VoiceOver's dismiss gesture too, and a no is kept.
            let refuse = UIAlertAction(title: words[3], style: .default) { _ in finish(.no) }
            allow.isEnabled = false
            refuse.isEnabled = false
            alert.addAction(refuse)
            alert.addAction(allow)
            self.asking = alert
            top.present(alert, animated: true) {
                DispatchQueue.main.asyncAfter(deadline: .now() + Self.DIALOG_TAP_GUARD) {
                    allow.isEnabled = true
                    refuse.isEnabled = true
                }
            }
            // UIKit tells nobody when it refused the alert (another one mid-transition) or closed it with
            // the screen under it. Gone twice in a row, because a tap closes it just before its action runs.
            func watch(_ gone: Int) {
                DispatchQueue.main.asyncAfter(deadline: .now() + 1) {
                    if answered { return }
                    if alert.presentingViewController != nil { watch(0) } else if gone == 0 { watch(1) } else { finish(.later) }
                }
            }
            watch(0)
        }
    }

    // ── helpers ──────────────────────────────────────────────────────────
    /// Keep only the bundle just staged and the one being served right now: deleting the
    /// running one under the live page turns every lazy chunk it has not loaded into a 404.
    private func prune(keep: String) {
        let fm = FileManager.default
        let running = downloadedBase().map(ShellUpdateBoot.idOf) ?? ""
        for name in (try? fm.contentsOfDirectory(atPath: ShellUpdateBoot.snapshots.path)) ?? []
        where name != keep && name != running {
            try? fm.removeItem(at: ShellUpdateBoot.snapshots.appendingPathComponent(name))
        }
        let keepFiles = [keep + ".manifest", running + ".manifest"]
        for name in (try? fm.contentsOfDirectory(atPath: ShellUpdateBoot.manifests.path)) ?? []
        where !keepFiles.contains(name) {
            try? fm.removeItem(at: ShellUpdateBoot.manifests.appendingPathComponent(name))
        }
    }
}

/// `WKUserContentController` retains its handlers; this weak hop keeps it from retaining the plugin.
private final class BootListener: NSObject, WKScriptMessageHandler {
    weak var owner: ShellUpdatePlugin?
    init(_ owner: ShellUpdatePlugin) { self.owner = owner }

    func userContentController(_ ucc: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame else { return }
        owner?.pageStarted()
    }
}

#endif

#endif // DEBUG || WP_OTA
