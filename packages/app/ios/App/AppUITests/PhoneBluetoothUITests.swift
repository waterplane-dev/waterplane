import XCTest

/// Switches the iPhone's Bluetooth to the state given by TEST_RUNNER_WANT_BT ("1" on, "0" off) via
/// the Settings app. Used when the phone is away from its owner: Apple Watch Mirroring needs
/// Bluetooth on, while Xcode reaches the watch over Wi-Fi only when the phone's Bluetooth is off.
///   xcodebuild test … -only-testing:AppUITests/PhoneBluetoothUITests TEST_RUNNER_WANT_BT=0
final class PhoneBluetoothUITests: XCTestCase {
    func testSetBluetooth() throws {
        let want = ProcessInfo.processInfo.environment["WANT_BT"] ?? "1"
        let settings = XCUIApplication(bundleIdentifier: "com.apple.Preferences")
        settings.terminate()
        settings.launch()
        let row = settings.staticTexts["Bluetooth"].firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 10), "no Bluetooth row in Settings")
        row.tap()
        let sw = settings.switches["Bluetooth"].firstMatch
        let toggle = sw.waitForExistence(timeout: 10) ? sw : settings.switches.firstMatch
        XCTAssertTrue(toggle.exists, "no Bluetooth switch")
        let isOn = (toggle.value as? String) == "1"
        if isOn != (want == "1") { toggle.coordinate(withNormalizedOffset: CGVector(dx: 0.9, dy: 0.5)).tap() }
        sleep(2)
        XCTAssertEqual((toggle.value as? String) == "1", want == "1", "Bluetooth did not reach \(want)")
        settings.terminate()
    }
}
