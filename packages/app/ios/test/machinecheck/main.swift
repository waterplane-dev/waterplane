import Foundation

// One case per line: op, then base64 fields. One answer per line. See parity.mjs.
func text(_ f: Substring) -> String? {
    f == "-" ? nil : String(decoding: Data(base64Encoded: String(f))!, as: UTF8.self)
}
func out(_ fields: [String?]) {
    print(fields.map { $0.map { "=" + Data($0.utf8).base64EncodedString() } ?? "-" }.joined(separator: " "))
}

var pins: ShellMachineCheck.Pins = [:]
while let raw = readLine() {
    let f = raw.split(separator: " ")
    let a = f.dropFirst().map(text)
    switch f[0] {
    case "check":
        let v = ShellMachineCheck.check(a[0], pinnedSpki: a[1], highest: Int64(a[2]!)!, now: Int64(a[3]!)!, expectedHostId: a[4])
        out([v.word, v.line, "\(v.counter)", "\(v.ageSeconds)", "\(v.changes)", "\(v.checksFailed)", "\(v.advances)"])
    case "claimed": out([ShellMachineCheck.claimedHostId(a[0])])
    case "signed":
        let who = ShellMachineCheck.signedMachine(a[0], a[1]!)
        out([who?.hostId, who?.hostName, "\(ShellMachineCheck.signedCounter(a[0], a[1]!))"])
    case "notes":
        var p: ShellMachineCheck.Pins = [:]
        for kv in a.dropFirst() { let s = kv!.split(separator: "=", maxSplits: 1); p[String(s[0])] = String(s[1]) }
        out([ShellMachineCheck.pinNotes(p, now: Int64(a[0]!)!)])
    // The pin store, Swift only (on Android this is the plugin, which needs a device).
    case "reset": pins = [:]; out([])
    case "verify":
        let r = ShellMachineCheck.verify(a[0], pins: &pins, now: Int64(a[1]!)!)
        out([r.verdict.word, r.verdict.line, "\(r.changed)"])
    case "pin":
        guard let plan = ShellMachineCheck.pinPlan(spki: a[0]!, envelope: a[1], pins: pins, now: Int64(a[2]!)!) else { out([nil]); continue }
        if plan.unchanged { _ = ShellMachineCheck.raiseCounter(plan, pins: &pins) }
        else { ShellMachineCheck.applyPin(plan, pins: &pins, now: Int64(a[2]!)!) }
        out([plan.hostId, "\(plan.unchanged)", "\(plan.passcodeOnly)", ShellMachineCheck.pinDescription(plan)])
    case "unpin": ShellMachineCheck.applyUnpin(a[0]!, pins: &pins, now: Int64(a[1]!)!); out([])
    default: fatalError("unknown op")
    }
}
