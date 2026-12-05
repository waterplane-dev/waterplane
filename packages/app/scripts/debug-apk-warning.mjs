// Printed by `npm run apk` and `npm run apk:play-debug`, before the build starts.
// A debug APK is debuggable: see SECURITY.md, "App lock", and packages/app/README.md.
console.warn(`
!! This builds a DEBUGGABLE APK. With USB debugging allowed it defeats the app lock and the sealed
!! sign-ins (chrome://inspect and run-as read and use what the lock protects). Use it on a test phone
!! only. For a phone that is carried around, build npm run apk:dev-release (or aab:play).
`);
