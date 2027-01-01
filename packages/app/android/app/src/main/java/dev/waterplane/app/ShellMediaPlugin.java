package dev.waterplane.app;

import android.webkit.WebView;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.WebViewListener;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * The page says what it plays; {@link ShellMediaService} shows it and brings the keys back.
 *
 * {@code show({title, artist, album, playing, ms, durationMs, rate, previous, next, back})} and
 * {@code clear()}. The page's side is {@code sdk/nowPlaying.ts}. A page that is replaced or gone
 * plays nothing, and cannot say so itself.
 */
@CapacitorPlugin(name = "ShellMedia")
public class ShellMediaPlugin extends Plugin {

    @Override
    public void load() {
        super.load();
        getBridge().addWebViewListener(new WebViewListener() {
            @Override
            public void onPageStarted(WebView view) {
                ShellMediaService.clear();
            }
        });
    }

    @PluginMethod
    public void show(PluginCall call) {
        JSObject o = call.getData();
        ShellMediaService.Now now = ShellMediaService.of(
                o.optString("title"), o.optString("artist"), o.optString("album"), o.optBoolean("playing", false),
                o.optLong("ms", 0), o.optLong("durationMs", 0), o.optDouble("rate", 1),
                o.optBoolean("previous", false), o.optBoolean("next", false), o.optBoolean("back", false));
        if (now == null) {
            call.reject("nothing to show: no title");
            return;
        }
        getActivity().runOnUiThread(() -> ShellMediaService.show(getContext(), now));
        call.resolve();
    }

    @PluginMethod
    public void clear(PluginCall call) {
        getActivity().runOnUiThread(ShellMediaService::clear);
        call.resolve();
    }

    @Override
    protected void handleOnDestroy() {
        ShellMediaService.clear();
        super.handleOnDestroy();
    }
}
