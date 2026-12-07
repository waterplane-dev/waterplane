import XCTest

/// A paced walk through the built-in demo, filmed for App Review (Guideline 2.1 wants a screen
/// recording that starts at launch). Driven by packages/app/scripts/ios-demo-flow.sh while the
/// phone's own screen recording runs.
///
/// The UI is the web app inside a WKWebView, so every control is found by its accessible label —
/// the visible text of a button, or its aria-label. Labels come from packages/web/src:
///   "Try the demo"        HostSetup.tsx (first-desktop screen)
///   "New session"         core/launcher/RepoGroup.tsx (one per repo; todo-garden is first)
///   "More to try"         DemoLine.tsx / features/demoTour (the demo's feature tour)
///   "Tokens and cost", "Context window", "Notifications"  rows of the tour sheet
///   "back"                Sheet.tsx (aria-label of every sheet's back key)
/// The demo scenario is first-look (demo/scenarios/first-look.ts); journey-first-look.mjs and
/// journey-demo-tour.mjs walk the same screens in Playwright.
///
/// Only launch and the way into the demo are hard requirements; every later step is tolerant
/// (a missing label is logged and skipped) so one changed word does not cut the film short.
final class DemoFlowUITests: XCTestCase {
    private var app: XCUIApplication!
    private let wait: TimeInterval = 20

    override func setUpWithError() throws {
        continueAfterFailure = true
        app = XCUIApplication()
        // A system permission ask (notifications, local network) must not freeze the film.
        addUIInterruptionMonitor(withDescription: "system alert") { alert in
            for title in ["Allow", "Allow While Using App", "OK", "Don’t Allow", "Don't Allow", "Not Now"] {
                let b = alert.buttons[title]
                if b.exists { b.tap(); return true }
            }
            return false
        }
    }

    func testDemoFlow() throws {
        // 1. Launch: the recording starts here.
        app.launch()
        XCTAssertTrue(app.webViews.firstMatch.waitForExistence(timeout: 30), "the web view never appeared")
        pause(3)

        // 2. Into the demo. A cold start after an earlier run returns to the demo by itself
        //    (the shell keeps the choice), so "New session" already showing is fine too.
        let tryDemo = button(containing: "Try the demo")
        let newSession = button(containing: "New session")
        if tryDemo.waitForExistence(timeout: wait) {
            pause(3) // let a viewer read the first screen
            tryDemo.tap()
        } else {
            XCTAssertTrue(newSession.exists, "neither \"Try the demo\" nor the demo's repo list appeared")
        }

        // 3. The demo desktop's repo list.
        XCTAssertTrue(newSession.waitForExistence(timeout: wait), "the demo's repo list never appeared")
        pause(4)

        // 4. Start a session in todo-garden: Claude Code's own screen; the demo types the prompt,
        //    sends it, and the reply runs the build and both device screenshots.
        newSession.tap()
        pause(4)
        if !text(containing: "New screenshot in todo-garden").waitForExistence(timeout: 45) {
            print("[demo-flow] the screenshot notice did not show; going on")
        }
        pause(4)

        // 5. The demo's feature tour, a sheet; open two of its screens and come back each time.
        if tap(button(containing: "More to try"), "More to try") {
            pause(3)
            if tap(button(containing: "Tokens and cost"), "Tokens and cost") {
                pause(5)
                swipeUpOnce()
                pause(3)
                back()
            }
            if tap(button(containing: "Context window"), "Context window") {
                pause(5)
                back()
            }
            if tap(button(containing: "Notifications"), "Notifications") {
                pause(4)
                back()
            }
            back() // close the tour
        }

        // 6. End on the session screen.
        pause(4)
    }

    // MARK: helpers

    private func button(containing label: String) -> XCUIElement {
        app.buttons.matching(NSPredicate(format: "label CONTAINS %@", label)).firstMatch
    }

    private func text(containing label: String) -> XCUIElement {
        app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", label)).firstMatch
    }

    /// Tap if it shows within the tolerant wait; log and skip otherwise.
    @discardableResult
    private func tap(_ el: XCUIElement, _ name: String) -> Bool {
        guard el.waitForExistence(timeout: wait) else {
            print("[demo-flow] \"\(name)\" not found; skipped")
            return false
        }
        if !el.isHittable { app.webViews.firstMatch.swipeUp() }
        el.tap()
        return true
    }

    private func back() {
        let b = app.buttons.matching(NSPredicate(format: "label ==[c] %@", "back")).firstMatch
        if b.waitForExistence(timeout: 5) { b.tap() } else { print("[demo-flow] no back key; skipped") }
        pause(2)
    }

    private func swipeUpOnce() {
        app.webViews.firstMatch.swipeUp(velocity: .slow)
    }

    private func pause(_ seconds: UInt32) { sleep(seconds) }
}
