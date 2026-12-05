import Foundation
import Capacitor
import CryptoKit
import LocalAuthentication
import Security

/**
 * `ShellKeystore` on iOS — the same contract as the Android plugin
 * (`ShellKeystorePlugin.java`; `web/src/nativeKeystore.ts` is the page's half
 * and is not forked for this). A key only the person at this phone can use,
 * generic, with no idea what the bytes it wraps are for, and apart from the
 * keys a plain "is this the phone's owner?" check that guards no bytes at all.
 *
 * <pre>
 *   Capacitor.Plugins.ShellKeystore
 *     .status()                                      → {hardware, enrolled, strongBox, biometry, credential}
 *     .has({alias})                                  → {exists}
 *     .generate({alias, strongBox?, replace?, auth?}) → {strongBox, auth?}
 *     .wrap({alias, dataB64, aadB64?, title?, subtitle?, description?})          → {ctB64, nonceB64}
 *     .unwrap({alias, ctB64, nonceB64, aadB64?, title?, subtitle?, description?}) → {dataB64}
 *     .remove({alias})                               → {}
 *     .lockStatus()                                  → {hardware, enrolled, screenLock, biometry, credential}
 *     .authenticate({title?, subtitle?, description?, allowCredential?}) → {method}
 * </pre>
 *
 * **The key, and why it is not a Keychain AES key.** The Secure Enclave holds
 * only P-256 keys, so the root of each alias is a Secure Enclave P-256
 * key-agreement key made with an access control: `.biometryCurrentSet` for the
 * default (`auth: "biometric"`) kind, `.userPresence` (Face ID / Touch ID OR the
 * passcode) for `auth: "any"`, both with `.privateKeyUsage` and protection
 * `kSecAttrAccessibleWhenPasscodeSetThisDeviceOnly`. Its private half never
 * exists outside the Enclave: what CryptoKit hands back (`dataRepresentation`)
 * is a blob only this phone's Enclave can use. At `generate` a throwaway P-256
 * key pair is made, its public half kept and its private half dropped at once;
 * every wrap/unwrap asks the Enclave for ECDH(enclave key, that public half),
 * and HKDF-SHA256 (salt = the public half, info = a version + the alias) turns
 * that into the AES-256 key. Nobody holds the throwaway private half, so the
 * AES key can be made again only inside the Enclave, under its access control —
 * which is the property the Android Keystore key has (never exportable, every
 * use authenticated). The alternative, 32 random bytes as a Keychain item behind
 * the same access control, would put the key itself in the Keychain's database,
 * readable to anything that defeats the Keychain on an unlocked phone; the
 * Enclave never gives the root up. Either way the derived AES key sits in this
 * process for one operation (CryptoKit's `SymmetricKey` wipes itself when
 * released), as the Android Cipher's key schedule sits in its TEE session.
 *
 * The crypto contract is the page's: AES-256-GCM (CryptoKit), a fresh random
 * 12-byte nonce per wrap returned apart, `ctB64` = ciphertext ‖ 128-bit tag, the
 * page's AAD authenticated, standard base64 with no line breaks.
 *
 * **Storage.** One generic-password Keychain item per alias (service
 * `<bundle id>.keystore`, account = alias), accessible
 * `WhenPasscodeSetThisDeviceOnly` and never synchronizable: no iCloud Keychain,
 * no backup restore onto another phone, and iOS deletes it when the passcode is
 * removed (Android: removing the screen lock destroys the key). Its data is
 * `0x01 ‖ throwaway public key (65 B, X9.63) ‖ enclave blob` — nothing secret off
 * this phone's Enclave. Its label is the kind (`biometric`/`any`), so a key reads
 * as what it is; for a biometric key `kSecAttrGeneric` keeps the
 * `evaluatedPolicyDomainState` read when it was made.
 *
 * **Invalidation.** `.biometryCurrentSet` makes the Enclave refuse the key once
 * the enrolled faces/fingers change. `evaluatedPolicyDomainState` usually moves
 * then, but Apple warns it can also move between major OS versions with no
 * change, so it never decides alone: the sheet is shown and the Enclave asked,
 * and `keyInvalidated` is said for a biometric key only when the Enclave
 * refuses AND the domain state differs from the one kept at `generate`. When
 * the Enclave accepts, the kept reading is refreshed. Every other failure
 * stays `failed`: a caller may drop what the key wrapped on that word. The `any`
 * key survives a new face (as Android's does); iOS does not invalidate it on a
 * passcode CHANGE, only on removal (then the item is gone: `noKey`).
 *
 * **Every crypto operation is one system sheet.** A fresh `LAContext` is
 * evaluated against the key's own access control
 * (`evaluateAccessControl(.useKeyKeyExchange)`), then handed to the Enclave for
 * that one ECDH; the context is dropped after it. `strongBox` is accepted and
 * always answered true: every key is in the Enclave, and with no Enclave
 * (the Simulator) `generate` refuses `noHardware` rather than make a weaker one.
 *
 * **No reuse window, on purpose.** Android's `any` key opens for 10 s after its
 * prompt only because Android refuses timeout 0 with a device credential; its
 * class never reuses that window — every wrap/unwrap shows a sheet. On iOS
 * `touchIDAuthenticationAllowableReuseDuration` would do something else: skip
 * the sheet entirely when the phone was unlocked by face in the last N seconds.
 * That would break "every use of the key shows the system's sheet", so it stays
 * 0 (the default) here.
 *
 * **`authenticate` is not about the key.** `evaluatePolicy` with
 * `.deviceOwnerAuthentication` (Face ID / Touch ID, falling back to the
 * passcode) or, with `allowCredential: false`, biometrics only. iOS does not say
 * which one passed, so `method` is `unknown` unless only biometrics were
 * offered. `lockStatus` is the fresh no-sheet reading beside it.
 *
 * `biometry` (`faceID`/`touchID`/`opticID`/`none`) and `credential`
 * (`passcode`) are extra fields Android does not send: what this phone calls its
 * sensor and its lock secret, so the page can word its sentences for it.
 *
 * **Refusals are words**, in the rejection's `code`: noHardware, noneEnrolled,
 * keyInvalidated, noKey, exists, cancelled, lockout, busy, badInput, failed.
 * One sheet at a time (`busy`). Plaintext `Data` is overwritten once used, as far
 * as Swift lets it; the base64 strings that cross the bridge cannot be — the
 * bridge's limit, stated rather than hidden.
 */
@objc(ShellKeystorePlugin)
public class ShellKeystorePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "ShellKeystorePlugin"
    public let jsName = "ShellKeystore"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "has", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "remove", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "lockStatus", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "generate", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "wrap", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "unwrap", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "authenticate", returnType: CAPPluginReturnPromise),
    ]

    // The code words — the contract with web/src/nativeKeystore.ts.
    static let noHardware = "noHardware"
    static let noneEnrolled = "noneEnrolled"
    static let keyInvalidated = "keyInvalidated"
    static let noKey = "noKey"
    static let exists = "exists"
    static let cancelled = "cancelled"
    static let lockout = "lockout"
    static let busy = "busy"
    static let badInput = "badInput"
    static let failed = "failed"

    static let authBiometric = "biometric"
    static let authAny = "any"

    private static let formatVersion: UInt8 = 1
    private static let pubLength = 65
    private static let nonceLength = 12
    private static let tagLength = 16

    private var service: String { (Bundle.main.bundleIdentifier ?? "dev.waterplane.app") + ".keystore" }

    /**
     * Keychain items survive delete-and-reinstall; the page's records and
     * UserDefaults do not. Android's Keystore goes with the app's data, and the
     * web relies on that as its reset. So the first launch of an install (no
     * marker in UserDefaults) drops every key of this service: a key nobody
     * knows about must not answer `has` or `exists`.
     */
    override public func load() {
        let marker = "waterplane.keystore.installed"
        if !UserDefaults.standard.bool(forKey: marker) {
            SecItemDelete([kSecClass as String: kSecClassGenericPassword,
                           kSecAttrService as String: service,
                           kSecAttrSynchronizable as String: kCFBooleanFalse as Any] as CFDictionary)
            UserDefaults.standard.set(true, forKey: marker)
        }
    }

    /** One sheet at a time: a second would stack over the first. */
    private let promptLock = NSLock()
    private var prompting = false

    private struct Refusal: Error {
        let code: String
        let message: String
        init(_ code: String, _ message: String) { self.code = code; self.message = message }
    }

    private func fail(_ call: CAPPluginCall, _ r: Refusal) {
        call.reject(r.message, r.code)
    }

    // MARK: Questions that need no sheet

    @objc func status(_ call: CAPPluginCall) {
        let ctx = LAContext()
        var err: NSError?
        let ok = ctx.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: &err)
        let gone = (err.map { LAError.Code(rawValue: $0.code) } ?? nil) == .biometryNotAvailable
        var ret = words(ctx)
        ret["hardware"] = ctx.biometryType != .none && !gone
        ret["enrolled"] = ok
        ret["strongBox"] = SecureEnclave.isAvailable
        call.resolve(ret)
    }

    /**
     * What `authenticate` has to work with, fresh, changing nothing. Each field
     * leans away from "gone": `hardware` is false only with no sensor at all
     * (`biometryType` stays set when the person refused this app Face ID),
     * `enrolled` is true only on a clean reading, `screenLock` false only on
     * iOS's own "no passcode set".
     */
    @objc func lockStatus(_ call: CAPPluginCall) {
        let bio = LAContext()
        var bioErr: NSError?
        let enrolled = bio.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: &bioErr)
        let owner = LAContext()
        var ownerErr: NSError?
        let ownerOk = owner.canEvaluatePolicy(.deviceOwnerAuthentication, error: &ownerErr)
        let noPasscode = (ownerErr.map { LAError.Code(rawValue: $0.code) } ?? nil) == .passcodeNotSet
        var ret = words(bio)
        ret["hardware"] = bio.biometryType != .none
        ret["enrolled"] = enrolled
        ret["screenLock"] = ownerOk || !noPasscode
        call.resolve(ret)
    }

    /** What the phone calls its sensor and its lock secret. Read after a canEvaluatePolicy. */
    private func words(_ ctx: LAContext) -> [String: Any] {
        let b: String
        switch ctx.biometryType {
        case .faceID: b = "faceID"
        case .touchID: b = "touchID"
        case .none: b = "none"
        default:
            if #available(iOS 17.0, *), ctx.biometryType == .opticID { b = "opticID" } else { b = "none" }
        }
        return ["biometry": b, "credential": "passcode"]
    }

    @objc func has(_ call: CAPPluginCall) {
        guard let alias = alias(call) else { return }
        switch readItem(alias, data: false) {
        case .success: call.resolve(["exists": true])
        case .failure(let r) where r.code == Self.noKey: call.resolve(["exists": false])
        case .failure(let r): fail(call, r)
        }
    }

    @objc func remove(_ call: CAPPluginCall) {
        guard let alias = alias(call) else { return }
        let st = SecItemDelete(baseQuery(alias) as CFDictionary)
        if st == errSecSuccess || st == errSecItemNotFound {
            call.resolve()
        } else {
            fail(call, Refusal(Self.failed, "could not remove the key (\(st))"))
        }
    }

    // MARK: Making the key

    @objc func generate(_ call: CAPPluginCall) {
        guard let alias = alias(call) else { return }
        let asked = call.getString("auth")
        guard let auth = authFor(asked) else {
            fail(call, Refusal(Self.badInput, "auth is \"biometric\" or \"any\", not \(asked ?? "")"))
            return
        }
        let any = auth == Self.authAny
        if let r = any ? lockReady() : biometricReady() { fail(call, r); return }
        guard SecureEnclave.isAvailable else {
            fail(call, Refusal(Self.noHardware, "this phone has no Secure Enclave"))
            return
        }
        let replace = call.getBool("replace") ?? false
        switch readItem(alias, data: false) {
        case .success:
            if !replace {
                fail(call, Refusal(Self.exists, "a key named \(alias) already exists; pass replace:true to overwrite it"))
                return
            }
            let st = SecItemDelete(baseQuery(alias) as CFDictionary)
            if st != errSecSuccess && st != errSecItemNotFound {
                fail(call, Refusal(Self.failed, "could not replace the key (\(st))"))
                return
            }
        case .failure(let r) where r.code == Self.noKey: break
        case .failure(let r): fail(call, r); return
        }
        do {
            let acl = try accessControl(any: any)
            let enclave = try SecureEnclave.P256.KeyAgreement.PrivateKey(compactRepresentable: false, accessControl: acl)
            // The throwaway half: only its public key is kept.
            let peer = P256.KeyAgreement.PrivateKey().publicKey.x963Representation
            var blob = Data([Self.formatVersion])
            blob.append(peer)
            blob.append(enclave.dataRepresentation)
            var add = baseQuery(alias)
            add[kSecAttrAccessible as String] = kSecAttrAccessibleWhenPasscodeSetThisDeviceOnly
            add[kSecAttrSynchronizable as String] = kCFBooleanFalse
            add[kSecAttrLabel as String] = auth
            add[kSecValueData as String] = blob
            if !any, let state = domainState() { add[kSecAttrGeneric as String] = state }
            let st = SecItemAdd(add as CFDictionary, nil)
            guard st == errSecSuccess else {
                fail(call, Refusal(Self.failed, "could not store the key (\(st))"))
                return
            }
            var ret: [String: Any] = ["strongBox": true]
            if asked != nil { ret["auth"] = auth }
            call.resolve(ret)
        } catch {
            fail(call, Refusal(Self.failed, "could not generate the key: \(error.localizedDescription)"))
        }
    }

    private func accessControl(any: Bool) throws -> SecAccessControl {
        var err: Unmanaged<CFError>?
        let flags: SecAccessControlCreateFlags = any ? [.privateKeyUsage, .userPresence] : [.privateKeyUsage, .biometryCurrentSet]
        guard let acl = SecAccessControlCreateWithFlags(nil, kSecAttrAccessibleWhenPasscodeSetThisDeviceOnly, flags, &err) else {
            throw err?.takeRetainedValue() ?? Refusal(Self.failed, "no access control")
        }
        return acl
    }

    // MARK: Using the key

    @objc func wrap(_ call: CAPPluginCall) {
        guard let alias = alias(call) else { return }
        guard var data = b64(call, "dataB64", required: true) else { return }
        guard let aad = b64(call, "aadB64", required: false) else { Self.wipe(&data); return }
        withKey(call, alias) { key in
            defer { Self.wipe(&data) }
            let box = try AES.GCM.seal(data, using: key, nonce: AES.GCM.Nonce(), authenticating: aad)
            var ct = Data(box.ciphertext)
            ct.append(box.tag)
            call.resolve([
                "ctB64": ct.base64EncodedString(),
                "nonceB64": Data(box.nonce).base64EncodedString(),
            ])
        } cleanup: { Self.wipe(&data) }
    }

    @objc func unwrap(_ call: CAPPluginCall) {
        guard let alias = alias(call) else { return }
        guard let ct = b64(call, "ctB64", required: true),
              let nonceBytes = b64(call, "nonceB64", required: true),
              let aad = b64(call, "aadB64", required: false) else { return }
        guard nonceBytes.count == Self.nonceLength, let nonce = try? AES.GCM.Nonce(data: nonceBytes) else {
            fail(call, Refusal(Self.badInput, "the nonce is not one this key accepts"))
            return
        }
        guard ct.count >= Self.tagLength else {
            fail(call, Refusal(Self.badInput, "the ciphertext is shorter than its tag"))
            return
        }
        let box: AES.GCM.SealedBox
        do {
            box = try AES.GCM.SealedBox(nonce: nonce, ciphertext: ct.prefix(ct.count - Self.tagLength), tag: ct.suffix(Self.tagLength))
        } catch {
            fail(call, Refusal(Self.badInput, "the ciphertext is not one this key made"))
            return
        }
        withKey(call, alias) { key in
            var plain: Data
            do {
                plain = try AES.GCM.open(box, using: key, authenticating: aad)
            } catch {
                throw Refusal(Self.badInput, "the ciphertext, nonce or aad does not authenticate under this key")
            }
            defer { Self.wipe(&plain) }
            call.resolve(["dataB64": plain.base64EncodedString()])
        } cleanup: {}
    }

    /**
     * Read the alias, refuse a dead or missing key before any sheet, show ONE
     * sheet against the key's own access control, derive the AES key inside the
     * Enclave with that context, and run `then` with it. Settles `call` exactly
     * once; `cleanup` runs on every path that does not reach `then`.
     */
    private func withKey(_ call: CAPPluginCall, _ alias: String,
                         then: @escaping (SymmetricKey) throws -> Void, cleanup: @escaping () -> Void) {
        let item: Item
        switch readItem(alias, data: true) {
        case .success(let i): item = i
        case .failure(let r): cleanup(); fail(call, r); return
        }
        let any = item.kind == Self.authAny
        if let r = any ? lockReady() : biometricReady() { cleanup(); fail(call, r); return }
        guard let parts = split(item.blob) else {
            cleanup()
            fail(call, Refusal(Self.failed, "the stored key is not in a form this app reads"))
            return
        }
        let (peerBytes, enclaveBlob) = parts
        let acl: SecAccessControl
        do { acl = try accessControl(any: any) } catch {
            cleanup(); fail(call, Refusal(Self.failed, "no access control: \(error.localizedDescription)")); return
        }
        guard claimPrompt() else {
            cleanup()
            fail(call, Refusal(Self.busy, "another sheet is already showing"))
            return
        }
        let ctx = LAContext()
        if !any { ctx.localizedFallbackTitle = "" } // a passcode does not open a biometric key
        ctx.evaluateAccessControl(acl, operation: .useKeyKeyExchange, localizedReason: reason(call)) { ok, error in
            defer { self.releasePrompt(); ctx.invalidate() }
            if !ok {
                cleanup()
                self.fail(call, Self.refusalFor(error))
                return
            }
            let key: SymmetricKey
            do {
                let enclave = try SecureEnclave.P256.KeyAgreement.PrivateKey(dataRepresentation: enclaveBlob, authenticationContext: ctx)
                let peer = try P256.KeyAgreement.PublicKey(x963Representation: peerBytes)
                let shared = try enclave.sharedSecretFromKeyAgreement(with: peer)
                key = shared.hkdfDerivedSymmetricKey(using: SHA256.self, salt: peerBytes,
                                                      sharedInfo: Data("waterplane.keystore.v1:\(alias)".utf8),
                                                      outputByteCount: 32)
                // The Enclave accepted although the kept reading differs: Apple lets the
                // value move between OS versions with no enrolment change. Keep today's.
                if !any, self.biometryChanged(since: item.state), let now = self.domainState() {
                    self.keepState(alias, now)
                }
            } catch {
                cleanup()
                if !any && self.biometryChanged(since: item.state) {
                    self.fail(call, Refusal(Self.keyInvalidated, "the key was invalidated by a biometric enrolment change"))
                } else {
                    self.fail(call, Refusal(Self.failed, "the Secure Enclave refused the key: \(error.localizedDescription)"))
                }
                return
            }
            do {
                try then(key)
            } catch let r as Refusal {
                self.fail(call, r)
            } catch {
                self.fail(call, Refusal(Self.failed, "could not run the cipher: \(error.localizedDescription)"))
            }
        }
    }

    /** Is the owner here? No key, no bytes: see the class comment. */
    @objc func authenticate(_ call: CAPPluginCall) {
        let allowCredential = call.getBool("allowCredential") ?? true
        let policy: LAPolicy = allowCredential ? .deviceOwnerAuthentication : .deviceOwnerAuthenticationWithBiometrics
        let ctx = LAContext()
        if !allowCredential { ctx.localizedFallbackTitle = "" }
        var err: NSError?
        guard ctx.canEvaluatePolicy(policy, error: &err) else {
            fail(call, Self.refusalFor(err))
            return
        }
        guard claimPrompt() else {
            fail(call, Refusal(Self.busy, "another sheet is already showing"))
            return
        }
        ctx.evaluatePolicy(policy, localizedReason: reason(call)) { ok, error in
            defer { self.releasePrompt(); ctx.invalidate() }
            if ok {
                call.resolve(["method": allowCredential ? "unknown" : "biometric"])
            } else {
                self.fail(call, Self.refusalFor(error))
            }
        }
    }

    // MARK: Readiness and refusals

    /** The biometric key's precondition: a sensor, an enrolment, no lockout. */
    private func biometricReady() -> Refusal? {
        let ctx = LAContext()
        var err: NSError?
        if ctx.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: &err) { return nil }
        return Self.refusalFor(err)
    }

    /** The `any` key's: a passcode is all it needs. */
    private func lockReady() -> Refusal? {
        let ctx = LAContext()
        var err: NSError?
        if ctx.canEvaluatePolicy(.deviceOwnerAuthentication, error: &err) { return nil }
        let r = Self.refusalFor(err)
        return r.code == Self.noneEnrolled ? Refusal(Self.noneEnrolled, "this phone has no passcode") : r
    }

    private static func refusalFor(_ error: Error?) -> Refusal {
        guard let ns = error as NSError?, ns.domain == LAErrorDomain, let code = LAError.Code(rawValue: ns.code) else {
            return Refusal(failed, error?.localizedDescription ?? "the sheet failed")
        }
        switch code {
        case .userCancel, .systemCancel, .appCancel, .userFallback:
            return Refusal(cancelled, "the sheet was dismissed")
        case .biometryLockout:
            return Refusal(lockout, "too many failed attempts")
        case .biometryNotAvailable:
            return Refusal(noHardware, "Face ID or Touch ID is not available to this app")
        case .biometryNotEnrolled:
            return Refusal(noneEnrolled, "no face or fingerprint is enrolled")
        case .passcodeNotSet:
            return Refusal(noneEnrolled, "this phone has no passcode")
        case .authenticationFailed:
            return Refusal(failed, "not recognised")
        default:
            return Refusal(failed, ns.localizedDescription)
        }
    }

    private func claimPrompt() -> Bool {
        promptLock.lock(); defer { promptLock.unlock() }
        if prompting { return false }
        prompting = true
        return true
    }

    private func releasePrompt() {
        promptLock.lock(); prompting = false; promptLock.unlock()
    }

    // MARK: The enrolment record

    private func domainState() -> Data? {
        let ctx = LAContext()
        var err: NSError?
        guard ctx.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: &err) else { return nil }
        return ctx.evaluatedPolicyDomainState
    }

    /** True only on a clean reading that differs from the kept one; unknown on either side is not a change. */
    private func biometryChanged(since kept: Data?) -> Bool {
        guard let kept = kept, let now = domainState() else { return false }
        return kept != now
    }

    private func keepState(_ alias: String, _ state: Data) {
        SecItemUpdate(baseQuery(alias) as CFDictionary, [kSecAttrGeneric as String: state] as CFDictionary)
    }

    // MARK: The Keychain item

    private struct Item {
        let kind: String
        let state: Data?
        let blob: Data
    }

    private func baseQuery(_ alias: String) -> [String: Any] {
        [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: alias,
            kSecAttrSynchronizable as String: kCFBooleanFalse as Any,
        ]
    }

    private func readItem(_ alias: String, data: Bool) -> Result<Item, Refusal> {
        var q = baseQuery(alias)
        q[kSecReturnAttributes as String] = true
        if data { q[kSecReturnData as String] = true }
        q[kSecMatchLimit as String] = kSecMatchLimitOne
        var out: CFTypeRef?
        let st = SecItemCopyMatching(q as CFDictionary, &out)
        if st == errSecItemNotFound { return .failure(Refusal(Self.noKey, "no key named \(alias)")) }
        guard st == errSecSuccess, let attrs = out as? [String: Any] else {
            return .failure(Refusal(Self.failed, "could not read the keychain (\(st))"))
        }
        let label = attrs[kSecAttrLabel as String] as? String
        return .success(Item(
            kind: label == Self.authAny ? Self.authAny : Self.authBiometric,
            state: attrs[kSecAttrGeneric as String] as? Data,
            blob: attrs[kSecValueData as String] as? Data ?? Data()))
    }

    private func split(_ blob: Data) -> (Data, Data)? {
        let b = Data(blob)
        guard b.count > 1 + Self.pubLength, b[b.startIndex] == Self.formatVersion else { return nil }
        let peer = b.subdata(in: 1..<(1 + Self.pubLength))
        let enclave = b.subdata(in: (1 + Self.pubLength)..<b.count)
        return (peer, enclave)
    }

    // MARK: Arguments

    private func authFor(_ asked: String?) -> String? {
        guard let a = asked else { return Self.authBiometric }
        return a == Self.authBiometric || a == Self.authAny ? a : nil
    }

    private func alias(_ call: CAPPluginCall) -> String? {
        guard let a = call.getString("alias"), !a.trimmingCharacters(in: .whitespaces).isEmpty else {
            fail(call, Refusal(Self.badInput, "alias is required"))
            return nil
        }
        return a
    }

    /** Missing + optional ⇒ empty; missing + required, or not base64 ⇒ nil after rejecting badInput. */
    private func b64(_ call: CAPPluginCall, _ field: String, required: Bool) -> Data? {
        guard let s = call.getString(field), !s.isEmpty else {
            if !required { return Data() }
            fail(call, Refusal(Self.badInput, "\(field) is required"))
            return nil
        }
        guard let d = Data(base64Encoded: s) else {
            fail(call, Refusal(Self.badInput, "\(field) is not base64"))
            return nil
        }
        return d
    }

    /** The sheet's reason line. Face ID shows it only beside the passcode fallback; Touch ID always. */
    private func reason(_ call: CAPPluginCall) -> String {
        let parts = [call.getString("title") ?? "Confirm it's you", call.getString("subtitle"), call.getString("description")]
            .compactMap { $0?.trimmingCharacters(in: .whitespacesAndNewlines) }
            .filter { !$0.isEmpty }
        return parts.isEmpty ? "Confirm it's you" : parts.joined(separator: "\n")
    }

    private static func wipe(_ d: inout Data) {
        d.resetBytes(in: 0..<d.count)
    }
}
