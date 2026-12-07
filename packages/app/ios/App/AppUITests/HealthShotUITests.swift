import XCTest

/// Screenshots of how our watch apps' workouts look in Apple Health and Fitness on the iPhone.
/// Every step attaches a screenshot to the xcresult (export with xcresulttool).
final class HealthShotUITests: XCTestCase {
    private func shot(_ name: String) {
        let a = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        a.name = name; a.lifetime = .keepAlways; add(a)
    }

    private func tapFirst(_ app: XCUIApplication, _ labels: [String]) -> Bool {
        for l in labels {
            for q in [app.buttons, app.staticTexts, app.cells] {
                let e = q[l].firstMatch
                if e.exists && e.isHittable { e.tap(); sleep(2); return true }
            }
        }
        return false
    }

    func testHealthWorkouts() throws {
        continueAfterFailure = true
        let health = XCUIApplication(bundleIdentifier: "com.apple.Health")
        health.terminate(); health.launch(); sleep(4)
        _ = tapFirst(health, ["Continue", "Not Now", "Done"])
        shot("health-1-summary")
        _ = tapFirst(health, ["Search", "Browse"])
        let field = health.searchFields.firstMatch
        if field.waitForExistence(timeout: 5) {
            field.tap(); field.typeText("Workouts"); sleep(2)
            shot("health-2-search")
            _ = tapFirst(health, ["Workouts"])
        }
        sleep(2); shot("health-3-workouts")
        print("HEALTH-TREE\n\(health.debugDescription)")
        _ = tapFirst(health, ["Show All Data", "Show More Workouts", "All Workouts"])
        sleep(2); shot("health-4-all")
        let cell = health.cells.element(boundBy: 0)
        if cell.exists { cell.tap(); sleep(3); shot("health-5-detail") }

        let fitness = XCUIApplication(bundleIdentifier: "com.apple.Fitness")
        fitness.terminate(); fitness.launch(); sleep(4)
        _ = tapFirst(fitness, ["Continue", "Not Now", "Done"])
        shot("fitness-1-summary")
        print("FITNESS-TREE\n\(fitness.debugDescription)")
        _ = tapFirst(fitness, ["Show More", "Sessions", "Workouts"])
        sleep(2); shot("fitness-2-workouts")
        let fc = fitness.cells.element(boundBy: 0)
        if fc.exists { fc.tap(); sleep(3); shot("fitness-3-detail") }
    }
}
