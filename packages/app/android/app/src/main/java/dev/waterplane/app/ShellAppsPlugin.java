package dev.waterplane.app;

import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.util.Log;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * Opens one named app at an address of that app's own scheme.
 *
 * {@code open({package, url})} → {@code {opened, other}}. A page that navigates to {@code scheme://…}
 * leaves it to Android which app gets it, and any app may claim any scheme: the one that was meant
 * is not there, another one is, and it is handed the address in its place. Here the app is named,
 * so either that one opens or nobody does, and the page knows which at once.
 *
 * The name alone is not enough: before the app that is meant was ever installed, another one can take
 * its name. The certificate it had the first time it was opened is remembered ({@link ShellAppCerts});
 * an app of that name with another one is not opened, and {@code other} says so.
 *
 * Only what the other app opens to web pages too ({@code BROWSABLE}) can be reached, as by the
 * navigation this stands in for. The web and this phone's own files are not for this method: a link
 * out of the app is asked about first ({@code MainActivity.guardNavigation}).
 */
@CapacitorPlugin(name = "ShellApps")
public class ShellAppsPlugin extends Plugin {

    private static final int URL_MAX = 2000;
    private static final Pattern PACKAGE = Pattern.compile("[A-Za-z][A-Za-z0-9_]*(\\.[A-Za-z][A-Za-z0-9_]*)+");
    /** An app's own scheme and something behind it; no blank and no control character. */
    private static final Pattern ADDRESS = Pattern.compile("([a-zA-Z][a-zA-Z0-9+.-]*)://[\\x21-\\x7e]*");
    private static final Set<String> NOT_AN_APPS = Set.of("http", "https", "file", "content", "javascript", "data", "blob", "about", "intent", "android-app");

    /** May the page ask for this app at this address? */
    static boolean mayOpen(String pkg, String url) {
        if (pkg == null || url == null || url.length() > URL_MAX || !PACKAGE.matcher(pkg).matches()) return false;
        java.util.regex.Matcher m = ADDRESS.matcher(url);
        return m.matches() && !NOT_AN_APPS.contains(m.group(1).toLowerCase(Locale.ROOT));
    }

    @PluginMethod
    public void open(PluginCall call) {
        String pkg = call.getString("package"), url = call.getString("url");
        if (!mayOpen(pkg, url)) {
            call.reject("not an app and an address of its own");
            return;
        }
        getActivity().runOnUiThread(() -> {
            List<String> certs = ShellAppCerts.of(getContext().getPackageManager(), pkg);
            SharedPreferences seen = getContext().getSharedPreferences("opened-apps", Context.MODE_PRIVATE);
            if (certs.isEmpty() || ShellAppCerts.other(seen.getString(pkg, null), certs)) {
                call.resolve(new JSObject().put("opened", false).put("other", !certs.isEmpty()));
                return;
            }
            boolean opened = false;
            try {
                getActivity().startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url))
                        .setPackage(pkg)
                        .addCategory(Intent.CATEGORY_BROWSABLE)
                        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                opened = true;
                if (!seen.contains(pkg)) seen.edit().putString(pkg, ShellAppCerts.present(certs)).commit();
            } catch (ActivityNotFoundException | SecurityException e) {
                Log.d("shell", "that app did not open: " + e.getMessage());
            }
            call.resolve(new JSObject().put("opened", opened));
        });
    }
}
