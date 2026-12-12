# ios-app

### R-ios-app-001 · shipped
waterplane runs as a native iOS app built from the same web bundle as the Android app, launches in the iOS Simulator or on an iPhone through TestFlight (`packages/app/scripts/ios-testflight.sh`), and connects to the host on the owner's Mac. Not on the App Store; OS alerts are R-ios-app-010.
- asked: 2026-10-06
- shipped: be49c5ea, 61990965


### R-ios-app-010 · requested
The iOS app gets OS alerts through APNs: the notifications switch asks the permission, registers the phone's token with the desktop in use (re-registering with each desktop it opens), and a tapped alert lands where a tapped feed row does, switching desktop only on that tap; a desktop without an APNs key says so instead of staying silent.
- asked: 2026-12-04 (iOS native ports, package p6-push)

### R-ios-app-011 · shipped
The app lock and sealed sign-ins work on an iPhone: Face ID or Touch ID (or the passcode for a key that allows it) opens the app and the saved desktop sign-ins, the keys never leave the phone or sync, and every sentence names the phone's own sensor and passcode instead of Android's words.
- asked: 2026-12-04 (owner 2026-12-04: build what's missing on iOS)
- shipped: 7b2ba65a0, d88e9853d, 73389d69a

### R-ios-app-012 · shipped
The iPhone reports its network the way the Android app does (Wi-Fi, cellular, the tailnet, the Wi-Fi name when location is allowed), so the LAN route and its warnings work there; without the permission the name is absent and the screen says why.
- asked: 2026-12-04 (owner 2026-12-04: build what's missing on iOS)
- shipped: 376ede17a

### R-ios-app-013 · shipped
A download started on the iPhone keeps going while the app is in the background, resumes where it stopped, lands in Files (On My iPhone › waterplane) when saved, and the app's own copies stay out of the phone's backups.
- asked: 2026-12-04 (owner 2026-12-04: build what's missing on iOS)
- shipped: 9c631d6e3

### R-ios-app-014 · shipped
Only in the owner's own iPhone builds (Xcode, `ios-adhoc.sh`), the app takes the web interface's updates over the air from the desktop with the same checks as Android (signature by the desktop's pinned key, build id, exact file set, a boot watchdog that falls back), and takes none at all until it holds a desktop's key from pairing with a code; the app version row in Settings says which case applies.
- asked: 2026-12-04 (owner 2026-12-04: build what's missing on iOS)
- shipped: e56d6b759, d88e9853d

### R-ios-app-017 · shipped
The App Store / TestFlight build of the iPhone app carries no over-the-air update code at all: it always runs the interface built into the installed version, and its app version row says it updates through the App Store.
- asked: 2026-12-11 (owner 2026-12-11, after Apple's 5.6 rejection of the watch apps: "Remove it due iOS store submissions but keep it for own builds")
- shipped: 655f248d2

### R-ios-app-015 · shipped
Sharing files or text to waterplane from another iPhone app (the share sheet) brings them into the app the way Android's share does.
- asked: 2026-12-04 (owner 2026-12-04: build what's missing on iOS)
- shipped: 46784ab22

### R-ios-app-016 · shipped
Automatic downloads on an iPhone skip app installer files (APKs), which nothing there can install; a tap on one still fetches it.
- asked: 2026-12-04 (owner 2026-12-04: build what's missing on iOS)
- shipped: adb3b2de6
