package dev.waterplane.app;

import android.content.Context;
import android.webkit.ServiceWorkerClient;
import android.webkit.ServiceWorkerController;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;

import java.io.ByteArrayInputStream;
import java.io.File;

/**
 * The shell has no use for service workers, so it refuses them. {@code http://localhost} is a
 * secure context, so page code that ran once could register a worker with scope {@code /} that
 * outlives the native bundle check ({@link ShellUpdatePlugin#maybeRecover}) and answers the
 * navigation from Cache Storage after the unverified bundle was dropped (updates-3).
 *
 * Two halves: {@link #refuse} answers every worker request 404 and blocks the worker's network, so
 * a registration cannot load a script; {@link #wipe} deletes what an earlier launch (or an older
 * APK) already registered, before the WebView exists.
 */
final class ShellNoServiceWorkers {

    /** Where Chromium keeps registrations and script caches for the default profile. */
    private static final String STORE = "Default/Service Worker";

    private ShellNoServiceWorkers() {}

    /** Needs the config's {@code resolveServiceWorkerRequests: false}: Capacitor's own client would
     *  otherwise be set first, and answers from the bundle. Safe to call again. */
    static void refuse() {
        ServiceWorkerController c = ServiceWorkerController.getInstance();
        c.setServiceWorkerClient(new ServiceWorkerClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebResourceRequest request) {
                return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", null,
                        new ByteArrayInputStream(new byte[0]));
            }
        });
        c.getServiceWorkerWebSettings().setBlockNetworkLoads(true);
    }

    /** Delete the stored registrations under {@code webviewDir} ({@code app_webview}). True when
     *  something was there. Pure file work, run on the JVM by {@code ShellNoServiceWorkersTest}. */
    static boolean wipe(File webviewDir) {
        File store = new File(webviewDir, STORE);
        if (!store.exists()) return false;
        deleteTree(store);
        return true;
    }

    static boolean wipe(Context ctx) {
        return wipe(ctx.getDir("webview", Context.MODE_PRIVATE));
    }

    private static void deleteTree(File f) {
        File[] kids = f.isDirectory() ? f.listFiles() : null;
        if (kids != null) for (File k : kids) deleteTree(k);
        //noinspection ResultOfMethodCallIgnored
        f.delete();
    }
}
