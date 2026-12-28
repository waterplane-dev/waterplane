// Test driver for the pure half of App/ShellUpdatePlugin.swift (verify, pins, file writes),
// compiled with it by `swiftc` outside Xcode — no Capacitor, no simulator.
// Reads a JSON array of cases on stdin, writes a JSON array of results on stdout.
// Driven by tools/iosupdateverify.test.mjs, which signs with Node the way the host does.
import Foundation

func refused(_ e: Error) -> [String: Any] {
    if let r = e as? ShellBundleVerify.Refused { return ["code": r.code, "words": r.words] }
    if let r = e as? ShellUpdateFiles.Refused { return ["code": "FILES", "words": r.words] }
    return ["code": "OTHER", "words": "\(e)"]
}

func pinsOf(_ c: [String: Any]) -> [ShellUpdatePins.Pin] {
    if let raw = c["pinsJson"] as? String { return ShellUpdatePins.parse(raw) }
    return ((c["pins"] as? [[String: Any]]) ?? []).map {
        ShellUpdatePins.Pin(hostId: $0["hostId"] as! String, key: $0["key"] as! String, gen: ($0["gen"] as! NSNumber).int64Value)
    }
}

func askOf(_ name: String?) -> ShellUpdatePins.Ask {
    switch name {
    case "firstDesktop": return .firstDesktop
    case "anotherDesktop": return .anotherDesktop
    case "keyChanged": return .keyChanged
    default: return .alreadyPinned
    }
}

func run(_ c: [String: Any]) -> [String: Any] {
    let s = { (k: String) in c[k] as? String }
    switch s("op") ?? "" {
    case "verify":
        do {
            let m = try ShellUpdatePins.verified(pinsOf(c), s("id")!, s("signed")!, s("sig"), URL(fileURLWithPath: s("dir")!),
                                                 checkGen: c["checkGen"] as? Bool ?? true)
            return ["ok": true, "hostId": m.hostId, "gen": m.gen]
        } catch { return refused(error) }
    case "admit":
        do {
            _ = try ShellUpdatePins.admit(pinsOf(c), s("id")!, s("signed"), s("sig"), URL(fileURLWithPath: s("dir")!))
            return ["ok": true]
        } catch { return refused(error) }
    case "ask":
        let a = ShellUpdatePins.ask(s("store"), s("hostId")!, s("key")!)
        return ["ok": true, "ask": "\(a)", "owner": a.owner]
    case "accept":
        let next = ShellUpdatePins.accept(s("store"), s("hostId")!, s("key")!, answered: askOf(s("answered")), owner: c["owner"] as! Bool)
        return ["ok": true, "json": next ?? NSNull()]
    case "recheck":
        do {
            let st = s("stored").map { URL(fileURLWithPath: $0) }.flatMap(ShellUpdatePins.readStored)
            try ShellUpdatePins.recheck(pinsOf(c), s("id")!, st, URL(fileURLWithPath: s("dir")!))
            return ["ok": true]
        } catch { return refused(error) }
    case "servable":
        let st = s("stored").map { URL(fileURLWithPath: $0) }.flatMap(ShellUpdatePins.readStored)
        return ["ok": ShellUpdatePins.servable(pinsOf(c), s("id")!, st, URL(fileURLWithPath: s("dir")!))]
    case "writeStored":
        do { try ShellUpdatePins.writeStored(URL(fileURLWithPath: s("file")!), s("signed")!, s("sig")!); return ["ok": true] }
        catch { return refused(error) }
    case "write":
        do {
            try ShellUpdateFiles.write(root: URL(fileURLWithPath: s("root")!), path: s("path")!,
                                       data: Data(base64Encoded: s("dataB64")!)!)
            return ["ok": true]
        } catch { return refused(error) }
    case "parse":
        do {
            let m = try ShellBundleVerify.parse(s("b64").flatMap { Array(Data(base64Encoded: $0)!) })
            return ["ok": true, "buildId": m.buildId, "files": m.files.count]
        } catch { return refused(error) }
    case "sigOk":
        return ["ok": ShellBundleVerify.signatureOk(ShellBundleVerify.unbase64(s("signed")), ShellBundleVerify.unbase64(s("sig")), s("key")!)]
    case "validKey":
        return ["ok": ShellBundleVerify.validKey(s("key"))]
    case "fingerprint":
        return ["ok": true, "value": ShellBundleVerify.fingerprint(s("key")!) ?? NSNull()]
    case "unbase64":
        return ["ok": true, "value": ShellBundleVerify.unbase64(s("s")).map { Data($0).base64EncodedString() } ?? NSNull()]
    case "parsePins":
        let p = ShellUpdatePins.parse(s("json"))
        return ["ok": true, "rows": p.map { ["hostId": $0.hostId, "key": $0.key, "gen": $0.gen] }]
    case "pinOps":
        let store = s("pinsJson") ?? ShellUpdatePins.serialize(pinsOf(c))
        let now = ShellUpdatePins.ask(store, s("hostId")!, s("key")!)
        var p = ShellUpdatePins.parse(ShellUpdatePins.accept(store, s("hostId")!, s("key")!, answered: now, owner: true))
        let judged = s("judgedKey").map { [ShellUpdatePins.Pin(hostId: s("hostId")!, key: $0, gen: 0)] } ?? p
        p = ShellUpdatePins.raise(p, judged: judged, s("hostId")!, (c["gen"] as! NSNumber).int64Value)
        return ["ok": true, "json": ShellUpdatePins.serialize(p), "high": ShellUpdatePins.highWater(p, s("hostId")!)]
    case "safeName":
        return ["ok": true, "value": ShellUpdatePins.safeName(s("name"), s("hostId")!)]
    case "safeAddress":
        return ["ok": true, "value": ShellUpdatePins.safeAddress(s("address"))]
    case "pinWords":
        return ["ok": true, "value": ShellUpdatePins.pinWords(askOf(s("ask")), s("name")!, s("address")!, s("key")!)]
    case "ownerReason":
        return ["ok": true, "value": ShellUpdatePins.ownerReason(askOf(s("ask")), s("name")!, s("address")!)]
    case "forgetWords":
        return ["ok": true, "value": ShellUpdatePins.forgetWords(s("name")!, last: c["last"] as! Bool)]
    default:
        return ["code": "UNKNOWN_OP"]
    }
}

let input = FileHandle.standardInput.readDataToEndOfFile()
let cases = try! JSONSerialization.jsonObject(with: input) as! [[String: Any]]
let out = try! JSONSerialization.data(withJSONObject: cases.map(run))
FileHandle.standardOutput.write(out)
