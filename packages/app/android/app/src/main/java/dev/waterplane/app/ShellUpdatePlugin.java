package dev.waterplane.app;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.util.Base64;
import android.widget.Button;
import android.widget.Toast;

import androidx.appcompat.app.AppCompatActivity;
import androidx.lifecycle.Lifecycle;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.util.List;

/**
 * Over-the-air updates for the web bundle — the native half.
 *
 * The APK carries the UI so a dead tunnel cannot take the app away. Without this
 * plugin the cost of that would be a frozen UI: every web change would need a new
 * APK sideloaded onto the phone. Instead the app downloads the daemon's current
 * bundle into its own storage and points the WebView at it.
 *
 * **The fetching is deliberately NOT here; the final say is.** Checking the
 * version and fetching the files live in `web/webUpdate.ts`, where they are
 * TypeScript, reuse the app's own host-address handling, and can be read and
 * changed without an Android toolchain. That page also checks hashes and the
 * signature, which stops a relay. It cannot stop page code that is already
 * compromised from persisting itself, so nothing the page says is taken on
 * trust here: a desktop's right to update this app is a key a person pinned in
 * a native dialog, and a bundle counts only once {@link ShellBundleVerify} has
 * checked its signature, build id, `gen` and exact file set against that pin
 * ({@link ShellUpdatePins} holds the rules). This class adds the things
 * JavaScript in a WebView cannot do: put bytes on the filesystem, tell Capacitor
 * which directory to serve from, survive a restart, and refuse to brick the app.
 *
 * **Verified at every door.** `finishBundle` before the rename, `stage` and
 * `applyNow` again from the `signed` and `sig` kept beside the bundle, and
 * {@link #maybeRecover} at every launch, because Capacitor's own `WebView` plugin
 * lets a page write the stored path without coming through here. A launch that
 * fails the check starts on the APK's bundle, never on a blank page. While no
 * desktop was allowed nothing can verify, so nothing is taken and nothing stored
 * is served.
 *
 * The mechanism is Capacitor's own: `Bridge.setServerBasePath` plus the
 * `serverBasePath` preference the bridge restores at boot. Two of its properties
 * are load-bearing and come for free:
 *
 *  - Installing a NEW APK resets the preference (`Bridge.isNewBinary`), so a
 *    sideloaded build is never shadowed by an older downloaded bundle.
 *  - The origin does not change (`http://localhost` either way), so localStorage
 *    and IndexedDB carry across an update — the send queue, drafts, the paired
 *    host and cached transcripts all survive.
 *
 * **The safety net.** A downloaded bundle is code that replaces a working app, so
 * the failure to design for is "the new bundle does not start". Every launch
 * increments a counter; the web app zeroes it via `markHealthy` once it has
 * actually mounted. Three launches that never reach that point and
 * {@link #maybeRecover} drops the preference, so the next start comes up on the
 * APK's built-in bundle — which is always present and always works offline.
 * Recovery therefore needs no network, no server and no user action.
 *
 * **Three launches was too slow, and the revert did not stick.** Measured
 * twice on the owner's phone: a downloaded build came up as a white screen and
 * stayed one. "Three cold launches" means swiping the app away three times —
 * reopening it from the recents or the launcher resumes the same blank
 * activity and counts nothing. And when the counter did fire, the APK's own
 * bundle asked the desktop what it was serving, got the same build back,
 * downloaded it, staged it and restarted into it as soon as the phone was put
 * down: the white screen again. So, on top of the counter:
 *
 *  - **A deadline per page load** ({@link #armBootWatch}): a downloaded bundle
 *    that has not called `markHealthy` after {@link #BOOT_DEADLINE_MS} of time
 *    ON SCREEN is abandoned there and then, in the same process — no relaunch.
 *    Only foreground time counts, so a bundle that started while the phone was
 *    in a pocket (the auto-restart does exactly that) is not judged by a
 *    WebView the system was not running.
 *  - **The failed build is remembered** ({@link #KEY_BAD_BUILD}). `stage` and
 *    `applyNow` refuse that id unless the person asks for it by hand, so the
 *    fallback is not undone by the next update check. The next DIFFERENT build
 *    the desktop serves is taken as usual.
 *  - **A stored path with no `index.html`** is dropped before the bridge sees
 *    it, and a newly installed APK always starts on its own bundle (see
 *    {@link #KEY_APK_INSTALLED_AT}).
 */
@CapacitorPlugin(name = "ShellUpdate")
public class ShellUpdatePlugin extends Plugin {

    /** Our own preferences; Capacitor's live in a separate file we only touch via its constants. */
    private static final String PREFS = "shell.update";
    private static final String KEY_BOOT_FAILS = "bootFails";
    private static final String KEY_LAST_RECOVERY = "lastRecoveryAt";

    /**
     * Consecutive launches allowed without the web app reporting healthy before
     * we fall back to the built-in bundle. Three rather than one: a launch can be
     * cut short for innocent reasons (the user swipes the app away while it is
     * still booting, the system kills it under memory pressure), and reverting on
     * the first of those would undo a perfectly good update.
     */
    private static final int MAX_BOOT_FAILS = 3;

    /**
     * The build that fell back, why, and — via {@link #KEY_LAST_RECOVERY} —
     * when. `stage`/`applyNow` refuse this id unless `force` is passed, which
     * only the person's own tap does.
     */
    private static final String KEY_BAD_BUILD = "badBuild";
    private static final String KEY_BAD_REASON = "badReason";

    /**
     * `PackageInfo.lastUpdateTime` of the APK the stored bundle path was chosen
     * under. Capacitor's own "new binary ⇒ forget the downloaded bundle" keys on
     * versionCode/versionName, which `build.gradle` never changes (2 / "1.0"),
     * so a freshly installed APK went on serving the OLD download — including a
     * broken one, which made reinstalling no way out of a white screen.
     */
    private static final String KEY_APK_INSTALLED_AT = "apkInstalledAt";

    /**
     * The pin store: JSON rows of {hostId, key, gen}, see {@link ShellUpdatePins}.
     * Written only by a person's answer in a native dialog and by the high-water
     * mark of a bundle that verified. No plugin method writes it from page input.
     * Survives a revert, a fallback and a new APK: none of them touch this key.
     */
    private static final String KEY_UPDATE_KEYS = "updateKeys";
    /** Read-modify-write of the store: plugin thread and dialog answers on the UI thread. */
    private static final Object PIN_LOCK = new Object();

    /**
     * A tap this soon after the dialog appears is ignored. Page code picks the
     * moment the dialog opens, so it could otherwise put a button under the
     * person's finger and let the tap land on Allow, or on the refusal the page
     * then keeps for good.
     */
    private static final long DIALOG_TAP_GUARD_MS = 700;

    /** From forgetting a desktop to leaving its code: time for the page to write the answer down. */
    private static final long LEAVE_FORGOTTEN_MS = 1_500;

    /** {@link #pinUpdateKey}'s refusal where the owner has to be proven and the phone has no screen lock. */
    private static final String NO_SCREEN_LOCK = "NO_SCREEN_LOCK";

    /**
     * On-screen time a downloaded bundle gets to call `markHealthy` before the
     * shell gives up on it. `main.tsx` calls it from the first committed render
     * — before pairing, before the socket, before any network — so this is a
     * budget for parsing and mounting a local bundle, which takes well under two
     * seconds on a phone. Fifteen is generous on purpose: a false trip costs a
     * good build until the desktop serves the next one, a late trip costs only
     * seconds of a screen that was blank anyway.
     */
    static final long BOOT_DEADLINE_MS = 15_000;
    private static final long BOOT_TICK_MS = 500;

    /** Bumped per page load (UI thread); `markHealthy` copies it into {@link #healthyLoad}. */
    private static volatile long pageLoad = 0;
    private static volatile long healthyLoad = -1;
    private static final Handler ui = new Handler(Looper.getMainLooper());

    /** The dialog on screen, if any: one at a time, so a page cannot stack them. UI thread only. */
    private AlertDialog asking;
    /** The owner is being asked for after a dialog's yes: no other dialog meanwhile. UI thread only. */
    private boolean proving;

    /** Downloaded bundles live here, one directory per build id. */
    private static File bundlesDir(Context ctx) {
        return new File(ctx.getFilesDir(), "bundles");
    }

    /**
     * Where a bundle's `signed` and `sig` are kept. A sibling of {@link #bundlesDir},
     * not inside it: inside a bundle they would be served and break its exact file
     * set, and {@link #prune} empties everything else in `bundles`.
     */
    private static File manifestFile(Context ctx, String id) {
        return new File(new File(ctx.getFilesDir(), "bundle-manifests"), id + ".manifest");
    }

    /** The pin store as text: {@link ShellUpdatePins#ask} tells an emptied one from none. Under {@link #PIN_LOCK}. */
    private static String pinStore(Context ctx) {
        return ours(ctx).getString(KEY_UPDATE_KEYS, "");
    }

    private static List<ShellUpdatePins.Pin> pins(Context ctx) {
        synchronized (PIN_LOCK) {
            return ShellUpdatePins.parse(pinStore(ctx));
        }
    }

    /** `commit`, not `apply`: a crash must not undo a pin or lower the high-water mark. @return it is on disk */
    private static boolean savePinStore(Context ctx, String store) {
        if (ours(ctx).edit().putString(KEY_UPDATE_KEYS, store).commit()) return true;
        com.getcapacitor.Logger.warn("shell-update", "could not save the update keys");
        return false;
    }

    private static void savePins(Context ctx, List<ShellUpdatePins.Pin> rows) {
        savePinStore(ctx, ShellUpdatePins.serialize(rows));
    }

    private static SharedPreferences ours(Context ctx) {
        return ctx.getSharedPreferences(PREFS, Activity.MODE_PRIVATE);
    }

    private static SharedPreferences capacitor(Context ctx) {
        return ctx.getSharedPreferences(com.getcapacitor.plugin.WebView.WEBVIEW_PREFS_NAME, Activity.MODE_PRIVATE);
    }

    // ── boot watchdog ────────────────────────────────────────────────────
    /**
     * Called from {@link MainActivity#onCreate} BEFORE the bridge is built, which
     * is the only moment clearing the preference still changes which bundle
     * loads: the bridge reads it while coming up.
     *
     * @return true if a recovery happened (the app is now on the built-in bundle)
     */
    static boolean maybeRecover(Context ctx) {
        SharedPreferences prefs = ours(ctx);
        String stored = capacitor(ctx).getString(com.getcapacitor.plugin.WebView.CAP_SERVER_PATH, "");
        boolean recovered = false;

        // The shell never registers a service worker, so any on disk was put there by page code, and
        // would answer the navigation from its cache after a bundle is dropped below (updates-3).
        // Before the WebView exists, the only time the files are not open.
        if (ShellNoServiceWorkers.wipe(ctx)) {
            com.getcapacitor.Logger.warn("shell-update", "deleted a stored service worker");
        }

        // A new APK starts on its own bundle (KEY_APK_INSTALLED_AT says why
        // Capacitor's check does not do this here). Not a failure, so nothing
        // is marked bad: the OTA check simply runs again from the APK's build.
        long installedAt = apkInstalledAt(ctx);
        if (installedAt != 0 && installedAt != prefs.getLong(KEY_APK_INSTALLED_AT, 0)) {
            prefs.edit().putLong(KEY_APK_INSTALLED_AT, installedAt).putInt(KEY_BOOT_FAILS, 0).apply();
            if (!stored.isEmpty()) {
                capacitor(ctx).edit().remove(com.getcapacitor.plugin.WebView.CAP_SERVER_PATH).apply();
                stored = "";
            }
        }

        // A stored bundle that is not there (pruned, half-renamed, wiped) is a
        // blank page Capacitor would serve without complaint. Drop it now.
        if (!stored.isEmpty() && !new File(stored, "index.html").isFile()) {
            dropStoredBundle(ctx, stored, "its files were missing");
            stored = "";
            recovered = true;
        }

        // A stored path that does not verify goes the same way. Not marked bad:
        // it did not fail to start, and the same build arriving signed is welcome.
        if (!stored.isEmpty() && !servable(ctx, stored)) {
            capacitor(ctx).edit().remove(com.getcapacitor.plugin.WebView.CAP_SERVER_PATH).apply();
            prefs.edit()
                    .putLong(KEY_LAST_RECOVERY, System.currentTimeMillis())
                    .putString(KEY_BAD_REASON, "it is not signed by a desktop this phone trusts")
                    .apply();
            com.getcapacitor.Logger.warn("shell-update", "dropped unverified bundle " + stored);
            stored = "";
            recovered = true;
        }

        int fails = prefs.getInt(KEY_BOOT_FAILS, 0);
        if (fails >= MAX_BOOT_FAILS) {
            dropStoredBundle(ctx, stored, MAX_BOOT_FAILS + " launches in a row never finished starting");
            recovered = true;
            fails = 0;
        }
        // Count this launch. `markHealthy` clears it once the UI is actually up,
        // so the counter only ever grows across launches that did not get there.
        prefs.edit().putInt(KEY_BOOT_FAILS, fails + 1).apply();
        return recovered;
    }

    /**
     * The launch check. The path must be a final bundle directory, because a
     * `.part` or a directory nested in one is exactly what a page would persist,
     * and then it must verify. Anything unexpected is a no: the worst outcome
     * here is the APK's own bundle, and throwing would be a crash at boot.
     */
    private static boolean servable(Context ctx, String path) {
        try {
            List<ShellUpdatePins.Pin> rows = pins(ctx);
            File dir = new File(path);
            String id = dir.getName();
            if (badId(id) || !dir.getCanonicalFile().equals(new File(bundlesDir(ctx).getCanonicalFile(), id))) {
                return false;
            }
            return ShellUpdatePins.servable(rows, id, ShellUpdatePins.readStored(manifestFile(ctx, id)), dir);
        } catch (IOException | RuntimeException e) {
            com.getcapacitor.Logger.warn("shell-update", "cannot check the stored bundle: " + e);
            return false;
        }
    }

    /** Forget the stored bundle path and remember which build it was and why. */
    private static void dropStoredBundle(Context ctx, String path, String reason) {
        capacitor(ctx).edit().remove(com.getcapacitor.plugin.WebView.CAP_SERVER_PATH).apply();
        SharedPreferences.Editor e = ours(ctx).edit()
                .putInt(KEY_BOOT_FAILS, 0)
                .putLong(KEY_LAST_RECOVERY, System.currentTimeMillis())
                .putString(KEY_BAD_REASON, reason);
        String id = path == null || path.isEmpty() ? "" : new File(path).getName();
        if (!badId(id)) e.putString(KEY_BAD_BUILD, id);
        e.apply();
        com.getcapacitor.Logger.warn("shell-update", "dropped bundle " + id + ": " + reason);
    }

    private static long apkInstalledAt(Context ctx) {
        try {
            return ctx.getPackageManager().getPackageInfo(ctx.getPackageName(), 0).lastUpdateTime;
        } catch (android.content.pm.PackageManager.NameNotFoundException e) {
            return 0;
        }
    }

    /**
     * Start the clock on the page that is loading now. Called by
     * {@link MainActivity} after the bridge is built and on every page start
     * (a bundle swap, a reload), on the UI thread. A page served from the APK's
     * own bundle is not watched: there is nothing further to fall back to.
     */
    static void armBootWatch(MainActivity activity) {
        final long load = ++pageLoad;
        com.getcapacitor.Bridge bridge = activity.getBridge();
        if (bridge == null) return;
        if (downloadedBase(bridge) == null) return;
        ui.postDelayed(new Runnable() {
            long onScreen = 0;
            @Override public void run() {
                if (pageLoad != load || healthyLoad >= load) return;   // superseded, or up
                if (activity.isDestroyed()) return;   // the next onCreate counts instead
                if (activity.getLifecycle().getCurrentState().isAtLeast(androidx.lifecycle.Lifecycle.State.RESUMED)) {
                    onScreen += BOOT_TICK_MS;
                }
                if (onScreen < BOOT_DEADLINE_MS) { ui.postDelayed(this, BOOT_TICK_MS); return; }
                fallBack(activity, "it did not finish starting within " + (BOOT_DEADLINE_MS / 1000) + " s on screen");
            }
        }, BOOT_TICK_MS);
    }

    /** Abandon the running downloaded bundle for the APK's own, right now. */
    private static void fallBack(MainActivity activity, String reason) {
        com.getcapacitor.Bridge bridge = activity.getBridge();
        if (bridge == null) return;
        String base = downloadedBase(bridge);
        if (base == null) return;
        dropStoredBundle(activity, base, reason);
        String id = new File(base).getName();
        Toast.makeText(activity, "build " + shortId(id) + " did not start — back on the build inside the app",
                Toast.LENGTH_LONG).show();
        // "public" is Capacitor's default asset directory — the copy `cap sync`
        // put in the APK. Reloads the WebView, which re-arms the watch (a no-op
        // on the built-in bundle).
        bridge.setServerAssetPath("public");
    }

    /**
     * The directory a downloaded bundle is served from, or null on the APK's own.
     * Not "is the base path empty": after `setServerAssetPath("public")` (a
     * fallback, a revert) Capacitor reports the ASSET dir, `public`, as the base
     * path — so an emptiness test called the built-in bundle a download, and the
     * deadline would have re-armed on the very bundle it had just fallen back to.
     * A download is always an absolute path under `files/bundles`.
     */
    static String downloadedBase(com.getcapacitor.Bridge bridge) {
        String base = bridge.getServerBasePath();
        return base != null && base.startsWith("/") ? base : null;
    }

    private static String shortId(String id) {
        return id.length() > 8 ? id.substring(0, 8) : id;
    }

    // ── JS API ───────────────────────────────────────────────────────────
    /** The web app has rendered. Clears the boot-failure counter and stops the deadline. */
    @PluginMethod
    public void markHealthy(PluginCall call) {
        healthyLoad = pageLoad;
        SharedPreferences.Editor e = ours(getContext()).edit().putInt(KEY_BOOT_FAILS, 0);
        // A build that was refused and then started fine (the person retried
        // it by hand) is no longer bad.
        String base = downloadedBase(bridge);
        String bad = ours(getContext()).getString(KEY_BAD_BUILD, "");
        if (base != null && new File(base).getName().equals(bad)) {
            e.remove(KEY_BAD_BUILD).remove(KEY_BAD_REASON);
        }
        e.apply();
        call.resolve();
    }

    /** The refusal `stage`/`applyNow` give a build that already failed here, or null. */
    private String refuseBad(PluginCall call, String id) {
        SharedPreferences prefs = ours(getContext());
        if (!id.equals(prefs.getString(KEY_BAD_BUILD, ""))) return null;
        if (Boolean.TRUE.equals(call.getBoolean("force", false))) {
            prefs.edit().remove(KEY_BAD_BUILD).remove(KEY_BAD_REASON).apply();
            return null;
        }
        return "build " + shortId(id) + " did not start on this phone ("
                + prefs.getString(KEY_BAD_REASON, "no reason recorded") + ")";
    }

    /** Re-verify a final directory from what was kept beside it. True if the call was rejected. */
    private boolean refuseUnverified(PluginCall call, String id, File dest) {
        Context ctx = getContext();
        try {
            ShellUpdatePins.recheck(pins(ctx), id, ShellUpdatePins.readStored(manifestFile(ctx, id)), dest);
            return false;
        } catch (ShellBundleVerify.Refused e) {
            call.reject(e.getMessage(), e.code);
            return true;
        }
    }

    /** Where we are running from, and whether a recovery has ever fired. */
    @PluginMethod
    public void info(PluginCall call) {
        String base = downloadedBase(bridge);
        JSObject ret = new JSObject();
        ret.put("builtIn", base == null);
        ret.put("basePath", base == null ? "" : base);
        ret.put("staged", capacitor(getContext()).getString(com.getcapacitor.plugin.WebView.CAP_SERVER_PATH, ""));
        ret.put("lastRecoveryAt", ours(getContext()).getLong(KEY_LAST_RECOVERY, 0));
        ret.put("badBuild", ours(getContext()).getString(KEY_BAD_BUILD, ""));
        ret.put("badReason", ours(getContext()).getString(KEY_BAD_REASON, ""));
        JSArray keys = new JSArray();
        for (ShellUpdatePins.Pin p : ShellUpdatePins.real(pins(getContext()))) {
            JSObject row = new JSObject();
            row.put("hostId", p.hostId);
            row.put("key", p.key);
            row.put("gen", p.gen);
            keys.put(row);
        }
        ret.put("updateKeys", keys);
        // No update before a desktop is allowed. A page reads its absence as an older shell, which
        // takes an unsigned bundle while it holds no key.
        ret.put("requiresPin", true);
        // The APK's OWN version, which is a different question from the bundle's
        // build id and had no answer at all. The web layer updates itself over
        // the air; the shell around it does not, so "is the binary current?"
        // needs the installed version to compare anything against. Read from the
        // package manager rather than from a constant compiled into the web
        // bundle, for the reason `shellLink.ts` gives about `PROTOCOL_VERSION`:
        // the bundle updates while the binary does not, so a constant shipped in
        // it would drift away from the APK it claims to describe.
        try {
            android.content.pm.PackageInfo pi = getContext().getPackageManager()
                    .getPackageInfo(getContext().getPackageName(), 0);
            ret.put("versionName", pi.versionName == null ? "" : pi.versionName);
            ret.put("versionCode", android.os.Build.VERSION.SDK_INT >= 28
                    ? pi.getLongVersionCode() : (long) pi.versionCode);
        } catch (android.content.pm.PackageManager.NameNotFoundException e) {
            // Cannot happen for our own package; if it somehow does, say nothing
            // rather than a zero that would read as "version 0, please update".
            com.getcapacitor.Logger.warn("shell-update", "own package not found: " + e);
        }
        // Which build of the shell this is (`@waterplane/shared` buildstamp.ts): the commit and the
        // time `build.gradle` baked in. The version name alone says nothing for a dev build, which
        // is "1.0" every time.
        ret.put("gitSha", BuildConfig.GIT_SHA);
        ret.put("gitDirty", BuildConfig.GIT_DIRTY);
        ret.put("builtAt", BuildConfig.BUILT_AT);
        call.resolve(ret);
    }

    /**
     * Start a fresh download. The bundle is assembled in a `.part` directory and
     * only renamed into place by {@link #finishBundle}, so an interrupted
     * download can never be mistaken for a complete one.
     */
    @PluginMethod
    public void beginBundle(PluginCall call) {
        String id = call.getString("id");
        if (badId(id)) { call.reject("bad bundle id"); return; }
        File part = new File(bundlesDir(getContext()), id + ".part");
        deleteRecursive(part);
        if (!part.mkdirs()) { call.reject("cannot create " + part); return; }
        call.resolve();
    }

    /** Write one file into the in-progress bundle. */
    @PluginMethod
    public void writeFile(PluginCall call) {
        String id = call.getString("id");
        String path = call.getString("path");
        String data = call.getString("dataBase64");
        if (badId(id) || path == null || data == null) { call.reject("bad arguments"); return; }
        File root = new File(bundlesDir(getContext()), id + ".part");
        File target = new File(root, path);
        // Contained the same way every file path in this project is: the path
        // comes off the network, and `assets/../../x` resolves to a real file
        // outside the bundle unless it is checked after resolution.
        try {
            if (!target.getCanonicalPath().startsWith(root.getCanonicalPath() + File.separator)) {
                call.reject("path escapes the bundle");
                return;
            }
        } catch (IOException e) {
            call.reject("cannot resolve path", e);
            return;
        }
        File parent = target.getParentFile();
        if (parent != null && !parent.exists() && !parent.mkdirs()) { call.reject("cannot create " + parent); return; }
        byte[] bytes;
        try {
            bytes = Base64.decode(data, Base64.DEFAULT);
        } catch (IllegalArgumentException e) {
            call.reject("bad base64", e);
            return;
        }
        try (FileOutputStream out = new FileOutputStream(target)) {
            out.write(bytes);
        } catch (IOException e) {
            call.reject("write failed", e);
            return;
        }
        call.resolve();
    }

    /**
     * Verify the completed `.part` and rename it into its final directory: the
     * only way a final directory comes to exist. Plugin calls run one at a time
     * on one thread, so no `writeFile` can land between the check and the rename.
     * A refused bundle leaves any earlier directory of that id as it was.
     */
    @PluginMethod
    public void finishBundle(PluginCall call) {
        String id = call.getString("id");
        if (badId(id)) { call.reject("bad bundle id"); return; }
        Context ctx = getContext();
        String signed = call.getString("signed");
        String sig = call.getString("sig");
        File part = new File(bundlesDir(ctx), id + ".part");
        File dest = new File(bundlesDir(ctx), id);
        File kept = manifestFile(ctx, id);
        if (!new File(part, "index.html").isFile()) {
            deleteRecursive(part);
            call.reject("bundle has no index.html");
            return;
        }
        List<ShellUpdatePins.Pin> judged = pins(ctx);
        ShellBundleVerify.Manifest verified;
        try {
            verified = ShellUpdatePins.admit(judged, id, signed, sig, part);
            ShellUpdatePins.writeStored(kept, signed, sig);
        } catch (ShellBundleVerify.Refused e) {
            deleteRecursive(part);
            call.reject(e.getMessage(), e.code);
            return;
        } catch (IOException e) {
            deleteRecursive(part);
            call.reject("cannot keep the bundle's signature", ShellBundleVerify.NOT_VERIFIED, e);
            return;
        }
        deleteRecursive(dest);
        if (!part.renameTo(dest)) {
            deleteRecursive(kept);
            call.reject("cannot finalise bundle");
            return;
        }
        synchronized (PIN_LOCK) {
            savePins(ctx, ShellUpdatePins.raise(pins(ctx), judged, verified.hostId, verified.gen));
        }
        JSObject ret = new JSObject();
        ret.put("path", dest.getAbsolutePath());
        call.resolve(ret);
    }

    /**
     * Make a finished bundle the one served from the NEXT launch, without
     * reloading now.
     *
     * Deliberately not immediate: this is a remote control for live coding
     * sessions, and yanking the page out from under someone mid-turn to install
     * an update they did not ask for is worse than waiting. `applyNow` is the
     * explicit version.
     */
    @PluginMethod
    public void stage(PluginCall call) {
        String id = call.getString("id");
        if (badId(id)) { call.reject("bad bundle id"); return; }
        File dest = new File(bundlesDir(getContext()), id);
        if (!new File(dest, "index.html").isFile()) { call.reject("no such bundle"); return; }
        // Before `refuseBad`: `force` answers a build that failed to start and
        // nothing else, and it clears that mark, so it must not run on a refusal.
        if (refuseUnverified(call, id, dest)) return;
        String refused = refuseBad(call, id);
        if (refused != null) { call.reject(refused, "BAD_BUILD"); return; }
        capacitor(getContext()).edit()
            .putString(com.getcapacitor.plugin.WebView.CAP_SERVER_PATH, dest.getAbsolutePath())
            .apply();
        prune(id);
        call.resolve();
    }

    /** Switch to a finished bundle immediately (reloads the WebView). */
    @PluginMethod
    public void applyNow(PluginCall call) {
        String id = call.getString("id");
        if (badId(id)) { call.reject("bad bundle id"); return; }
        File dest = new File(bundlesDir(getContext()), id);
        if (!new File(dest, "index.html").isFile()) { call.reject("no such bundle"); return; }
        // Before `refuseBad`: `force` answers a build that failed to start and
        // nothing else, and it clears that mark, so it must not run on a refusal.
        if (refuseUnverified(call, id, dest)) return;
        String refused = refuseBad(call, id);
        if (refused != null) { call.reject(refused, "BAD_BUILD"); return; }
        capacitor(getContext()).edit()
            .putString(com.getcapacitor.plugin.WebView.CAP_SERVER_PATH, dest.getAbsolutePath())
            .apply();
        prune(id);
        call.resolve();
        bridge.setServerBasePath(dest.getAbsolutePath());
    }

    /**
     * Drop back to the bundle inside the APK. The user-facing escape hatch, and
     * the same thing the boot watchdog does automatically.
     */
    @PluginMethod
    public void revertToBuiltIn(PluginCall call) {
        call.resolve();
        toBuiltIn();
    }

    private void toBuiltIn() {
        capacitor(getContext()).edit().remove(com.getcapacitor.plugin.WebView.CAP_SERVER_PATH).apply();
        ours(getContext()).edit().putInt(KEY_BOOT_FAILS, 0).apply();
        // "public" is Capacitor's default asset directory — the copy `cap sync`
        // put in the APK.
        bridge.setServerAssetPath("public");
    }

    // ── pins: only a person's tap writes these ───────────────────────────
    /**
     * Allow a desktop to update this app: keep its key. Every new key needs a yes
     * in a native dialog, which page code cannot tap. The first one ever takes
     * that tap; each later one, a changed key included, also takes the phone's
     * owner, by fingerprint or screen lock ({@link ShellUpdatePins.Ask#owner}).
     * The key already kept for this desktop asks nothing.
     *
     * Resolves `{pinned:true}`, or `{pinned:false, said}` with nothing stored.
     * `said` is "no" only for a tap on the refusing button: an answer, which the
     * page keeps for good. Everything else is "later": Back, a tap beside the
     * dialog, no resumed activity, another dialog up, a fingerprint cancelled.
     *
     * Where the owner has to be proven and the phone has no screen lock there is
     * nobody to prove, so nothing is asked: rejected with {@link #NO_SCREEN_LOCK}.
     */
    @PluginMethod
    public void pinUpdateKey(PluginCall call) {
        String hostId = call.getString("hostId");
        String key = call.getString("key");
        if (!ShellBundleVerify.goodHostId(hostId) || !ShellBundleVerify.validKey(key)) {
            call.reject("that is not a desktop's update key", "BAD_KEY");
            return;
        }
        Context ctx = getContext();
        ShellUpdatePins.Ask ask;
        synchronized (PIN_LOCK) {
            ask = ShellUpdatePins.ask(pinStore(ctx), hostId, key);
        }
        if (ask == ShellUpdatePins.Ask.ALREADY_PINNED) { answer(call, "pinned", true); return; }
        ShellKeystorePlugin lock = ask.owner ? screenLock() : null;
        if (ask.owner && (lock == null || !lock.canProveOwner())) {
            call.reject("this phone has no screen lock, and allowing one more desktop needs it", NO_SCREEN_LOCK);
            return;
        }
        String name = ShellUpdatePins.safeName(call.getString("name"), hostId);
        String address = ShellUpdatePins.safeAddress(call.getString("address"));
        askPerson(ShellUpdatePins.pinWords(ask, name, address, key), said -> {
            if (said != Said.YES) { notPinned(call, said); return; }
            if (lock == null) { settlePin(call, hostId, key, ask, false); return; }
            proving = true;
            String[] w = ShellUpdatePins.ownerWords(ask, name, address);
            lock.proveOwner(w[0], w[1], w[2], owner -> {
                proving = false;
                if (owner) settlePin(call, hostId, key, ask, true);
                else notPinned(call, Said.LATER);
            });
        });
    }

    /** The fingerprint sheet, and its one busy latch, are the keystore plugin's. */
    private ShellKeystorePlugin screenLock() {
        com.getcapacitor.PluginHandle h = bridge.getPlugin("ShellKeystore");
        Object p = h == null ? null : h.getInstance();
        return p instanceof ShellKeystorePlugin ? (ShellKeystorePlugin) p : null;
    }

    /** Write a yes down, where {@link ShellUpdatePins#accept} finds it is enough for the store as it is now. */
    private void settlePin(PluginCall call, String hostId, String key, ShellUpdatePins.Ask answered, boolean owner) {
        Context ctx = getContext();
        boolean kept;
        synchronized (PIN_LOCK) {
            String next = ShellUpdatePins.accept(pinStore(ctx), hostId, key, answered, owner);
            kept = next != null && savePinStore(ctx, next);
        }
        if (kept) answer(call, "pinned", true);
        else notPinned(call, Said.LATER);
    }

    private static void notPinned(PluginCall call, Said said) {
        JSObject ret = new JSObject();
        ret.put("pinned", false);
        ret.put("said", said == Said.NO ? "no" : "later");
        call.resolve(ret);
    }

    /**
     * Forget a desktop's update key, through the same kind of dialog: its `gen`
     * goes with the row, so an older build could come back under the same key, and
     * page code cannot do that alone. Resolves `{forgotten}`, true when no pin for
     * this desktop remains, which includes one that never had any. Its code does not
     * stay on screen either ({@link #leaveForgotten}).
     */
    @PluginMethod
    public void forgetUpdateKey(PluginCall call) {
        String hostId = call.getString("hostId");
        if (!ShellBundleVerify.goodHostId(hostId)) { call.reject("bad host id", "BAD_KEY"); return; }
        Context ctx = getContext();
        List<ShellUpdatePins.Pin> rows = pins(ctx);
        if (ShellUpdatePins.forget(rows, hostId).size() == rows.size()) { answer(call, "forgotten", true); return; }
        String name = ShellUpdatePins.safeName(call.getString("name"), hostId);
        askPerson(ShellUpdatePins.forgetWords(name, rows.size() == 1), said -> {
            boolean yes = said == Said.YES;
            if (yes) {
                synchronized (PIN_LOCK) {
                    savePins(ctx, ShellUpdatePins.forget(pins(ctx), hostId));
                }
                leaveForgotten();
            }
            answer(call, "forgotten", yes);
        });
    }

    /**
     * Back to the build inside the APK where the launch check would now refuse the running one.
     * A question still open may allow the same desktop again (the page's way to take a restored
     * one), so this waits for its answer.
     */
    private void leaveForgotten() {
        ui.postDelayed(() -> {
            AppCompatActivity activity = getActivity();
            if (activity == null || activity.isDestroyed()) return;   // the next launch checks
            if (asking != null || proving) { leaveForgotten(); return; }
            String base = downloadedBase(bridge);
            if (base != null && !servable(getContext(), base)) toBuiltIn();
        }, LEAVE_FORGOTTEN_MS);
    }

    private static void answer(PluginCall call, String field, boolean value) {
        JSObject ret = new JSObject();
        ret.put(field, value);
        call.resolve(ret);
    }

    private enum Said { YES, NO, LATER }

    private interface Answer {
        void got(Said said);
    }

    /**
     * Put the question on screen. Answers exactly once, on the UI thread once a
     * dialog was up: yes and no only from their buttons; "later" from Back, an
     * outside tap, the activity going away, or there being nothing to ask on.
     *
     * @param words title, message, yes, no
     */
    private void askPerson(String[] words, Answer then) {
        AppCompatActivity activity = getActivity();
        if (activity == null) { then.got(Said.LATER); return; }
        activity.runOnUiThread(() -> {
            boolean resumed = !activity.isFinishing()
                    && activity.getLifecycle().getCurrentState().isAtLeast(Lifecycle.State.RESUMED);
            if (!resumed || asking != null || proving) { then.got(Said.LATER); return; }
            boolean[] said = { false };
            AlertDialog dialog = new AlertDialog.Builder(activity)
                    .setTitle(words[0])
                    .setMessage(words[1])
                    .setPositiveButton(words[2], null)
                    .setNegativeButton(words[3], null)
                    .setOnDismissListener(d -> {
                        asking = null;
                        if (!said[0]) then.got(Said.LATER);
                    })
                    .create();
            asking = dialog;
            // Counted from the first frame: `show()` returns before anything is drawn.
            long[] shownAt = { SystemClock.uptimeMillis() };
            dialog.setOnShowListener(d -> shownAt[0] = SystemClock.uptimeMillis());
            dialog.show();
            answersOn(dialog, AlertDialog.BUTTON_POSITIVE, shownAt, said, then, Said.YES);
            answersOn(dialog, AlertDialog.BUTTON_NEGATIVE, shownAt, said, then, Said.NO);
        });
    }

    private static void answersOn(AlertDialog dialog, int which, long[] shownAt, boolean[] said, Answer then, Said answer) {
        Button b = dialog.getButton(which);
        // Another app drawing over the dialog must not be able to pass a tap through it.
        b.setFilterTouchesWhenObscured(true);
        b.setOnClickListener(v -> tapped(dialog, shownAt, said, then, answer));
    }

    private static void tapped(AlertDialog dialog, long[] shownAt, boolean[] said, Answer then, Said answer) {
        if (said[0] || SystemClock.uptimeMillis() - shownAt[0] < DIALOG_TAP_GUARD_MS) return;
        said[0] = true;
        dialog.dismiss();
        then.got(answer);
    }

    /** An open dialog dies with the window, so answer its call now. */
    @Override
    protected void handleOnDestroy() {
        if (asking != null) asking.dismiss();
    }

    // ── helpers ──────────────────────────────────────────────────────────
    /** Build ids are hex from the host; anything else has no business as a path. */
    private static boolean badId(String id) {
        return id == null || !id.matches("[a-f0-9]{8,64}");
    }

    /**
     * Keep only the bundle we just staged — and the one being served right now.
     * Deleting the running bundle's directory under the live page turned every
     * lazy chunk it had not loaded yet into a 404 until the next restart.
     */
    private void prune(String keepId) {
        File dir = bundlesDir(getContext());
        File[] kids = dir.listFiles();
        if (kids == null) return;
        String base = downloadedBase(bridge);
        String running = base == null ? "" : new File(base).getName();
        for (File k : kids) {
            if (!k.getName().equals(keepId) && !k.getName().equals(running)) deleteRecursive(k);
        }
        // What was kept for them goes too. Everything else in there has no bundle.
        File keep = manifestFile(getContext(), keepId);
        File keepRunning = manifestFile(getContext(), running);
        File[] manifests = keep.getParentFile().listFiles();
        if (manifests == null) return;
        for (File m : manifests) {
            if (!m.equals(keep) && !m.equals(keepRunning)) deleteRecursive(m);
        }
    }

    private static void deleteRecursive(File f) {
        if (f == null || !f.exists()) return;
        File[] kids = f.listFiles();
        if (kids != null) for (File k : kids) deleteRecursive(k);
        // Best effort: a file we cannot remove costs disk, never correctness —
        // every bundle directory is addressed by its own build id.
        //noinspection ResultOfMethodCallIgnored
        f.delete();
    }
}
