package dev.waterplane.app;

import android.content.Context;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.os.Build;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import com.getcapacitor.Plugin;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.Set;

/**
 * One fact, pushed the other way: **how many screens the web app has below the
 * one on display.**
 *
 * Everything else the shell needs from the page it can ask for. This it cannot,
 * because of when the question is asked. Android 13+ decides at the moment a
 * back SWIPE begins — before anything is committed, while the finger is still
 * moving — whether the app is going to handle this Back, so that it can play
 * either the in-app animation or the one that slides the app away. An answer
 * that requires a round trip into JavaScript does not exist yet at that moment,
 * so the shell has to have decided in advance; the only way to decide in advance
 * is to already know.
 *
 * Hence a push rather than a pull. The web app calls this whenever its route
 * changes:
 *
 * <pre>
 *   window.ShellAndroidInterface?.setBackDepth(depth)
 * </pre>
 *
 * and {@link MainActivity#setWebBackDepth} turns it into the enabled state of
 * the back callback — enabled above 0, off at 0 so the platform's own Back runs
 * and the app exits the way every other app exits.
 *
 * **Optional, on purpose.** A bundle that never calls it leaves the depth
 * unknown and the shell falls back to asking `window.shellBack()` over
 * `evaluateJavascript`, which is what it has always done. The UI updates over
 * the air and the shell does not, so the receiving end has to be able to sit
 * here unused until a bundle that knows about it arrives.
 *
 * Registered as a plugin rather than from the activity for one reason: a
 * plugin's {@code load()} runs while the bridge is being built, i.e. before the
 * page is loaded, which is the only point at which what is added here is
 * guaranteed to be visible to the document's own scripts.
 *
 * **Main frame only.** `addJavascriptInterface` reaches every frame, the
 * gallery's sandboxed artifact iframe included. So the page's object is a
 * document-start script that the top window alone defines, posting to a message
 * listener that drops every other frame (iOS: `ShellViewController`).
 */
@CapacitorPlugin(name = "ShellNav")
public class ShellNavPlugin extends Plugin {

    static final String INTERFACE = "ShellAndroidInterface";

    /** The message listener's name, what {@link #SHIM} posts to. */
    static final String PORT = "shellNavPort";

    /** `window.ShellAndroidInterface`, in the top window only. The arguments are coerced as the
     *  Java bridge did; {@link #parse} reads one line for the method and one per argument. */
    static final String SHIM = "(function(){"
            + "if(window!==window.top)return;"
            + "function send(){window." + PORT + ".postMessage([].join.call(arguments,'\\n'));}"
            + "window." + INTERFACE + "={"
            + "setBackDepth:function(depth){send('setBackDepth',depth|0);},"
            + "setTheme:function(theme,background){send('setTheme',theme,background);},"
            + "setImmersive:function(on){send('setImmersive',!!on);},"
            + "setAudioFocus:function(on){send('setAudioFocus',!!on);}"
            + "};})();";

    @Override
    public void load() {
        super.load();
        WebView web = getBridge().getWebView();
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)
                && WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
            Set<String> origins = getBridge().getAllowedOriginRules();
            WebViewCompat.addWebMessageListener(web, PORT, origins, (view, message, origin, isMainFrame, reply) -> {
                if (isMainFrame) dispatch(parse(message.getData()));
            });
            WebViewCompat.addDocumentStartJavaScript(web, SHIM, origins);
        } else {
            // An old WebView cannot tell frames apart; keep the bars and Back working.
            web.addJavascriptInterface(this, INTERFACE);
        }
    }

    /** One accepted message from {@link #SHIM}. */
    static final class Call {
        final String method;
        int depth;
        boolean on;
        String theme;
        String background;

        Call(String method) {
            this.method = method;
        }
    }

    /** The call a message asks for, or null for anything the shim would not send. */
    static Call parse(String message) {
        if (message == null) return null;
        String[] part = message.split("\n", -1);
        Call call = new Call(part[0]);
        switch (part[0]) {
            case "setBackDepth":
                if (part.length != 2) return null;
                try {
                    call.depth = Integer.parseInt(part[1]);
                } catch (NumberFormatException e) {
                    return null;
                }
                return call;
            case "setTheme":
                if (part.length != 3) return null;
                call.theme = part[1];
                call.background = part[2];
                return call;
            case "setImmersive":
            case "setAudioFocus":
                if (part.length != 2 || !(part[1].equals("true") || part[1].equals("false"))) return null;
                call.on = part[1].equals("true");
                return call;
            default:
                return null;
        }
    }

    private void dispatch(Call call) {
        if (call == null) return;
        switch (call.method) {
            case "setBackDepth": setBackDepth(call.depth); break;
            case "setTheme": setTheme(call.theme, call.background); break;
            case "setImmersive": setImmersive(call.on); break;
            case "setAudioFocus": setAudioFocus(call.on); break;
        }
    }

    /**
     * Called on the main thread by the message listener, or on the WebView's
     * JavaScript thread on an old WebView — the activity hops back for the part
     * that touches the callback.
     *
     * @param depth entries the web app has pushed below the current screen; 0
     *              means the launcher screen, i.e. "the next Back is not mine".
     */
    @JavascriptInterface
    public void setBackDepth(int depth) {
        if (getActivity() instanceof MainActivity) {
            ((MainActivity) getActivity()).setWebBackDepth(depth);
        }
    }

    /**
     * The second fact the page has to push rather than be asked for: **which
     * theme it resolved to, and the colour it painted itself.**
     *
     * The status and navigation bars are window attributes. No stylesheet
     * reaches them, so a page that went light while the bars stayed dark leaves
     * a black band above a white app with white icons on it — the exact
     * "somebody forgot to paint this" look the dark-only theme in `styles.xml`
     * was written to avoid, only now on the other side.
     *
     * Pushed for the same reason as {@link #setBackDepth}: the activity
     * re-asserts bar appearance on resume, from the recents snapshot, before the
     * WebView has run a line of script — so the answer has to be already known.
     *
     * Optional in exactly the same way. A bundle that never calls it leaves the
     * app dark end to end, which is what it was.
     *
     * @param theme      "light" or "dark", already resolved from the user's
     *                   choice and the OS (`web/theme.ts`) — this side does not
     *                   re-derive it from night mode, which would disagree with
     *                   the page whenever the user has overridden the OS.
     * @param background the page's own `--bg`, as `#rrggbb`.
     */
    @JavascriptInterface
    public void setTheme(String theme, String background) {
        if (getActivity() instanceof MainActivity) {
            ((MainActivity) getActivity()).setWebTheme(theme, background);
        }
    }

    /**
     * The third push: **hide the status and navigation bars, or bring them
     * back.** The live desktop's fullscreen wants the whole glass, and a
     * WebView's own `requestFullscreen` never gets it here — Capacitor's chrome
     * client dismisses the custom view the moment it is shown.
     *
     * Optional like the others: a bundle that never calls it keeps the bars.
     *
     * @param on true hides both bars (a swipe from the edge shows them for a
     *           moment); false shows them again.
     */
    @JavascriptInterface
    public void setImmersive(boolean on) {
        if (getActivity() instanceof MainActivity) {
            ((MainActivity) getActivity()).setWebImmersive(on);
        }
    }

    /**
     * The fourth push: **other apps' audio paused while the page records.** A
     * dictation over a playing podcast only ducked it: the WebView's capture
     * asks Android for no audio focus, so the player never heard that someone
     * was speaking. `AUDIOFOCUS_GAIN_TRANSIENT_EXCLUSIVE` is the focus Android
     * names for speech recognition — a well-behaved player pauses on it and
     * resumes when it is abandoned.
     *
     * Idempotent both ways (the web side counts its mics, a roll-over into the
     * next clip asks again). Optional like the others: a bundle that never
     * calls it leaves other apps' audio alone, as before.
     *
     * @param on true while a microphone is open; false once it is closed.
     */
    @JavascriptInterface
    public void setAudioFocus(boolean on) {
        synchronized (this) {
            AudioManager am = (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
            if (am == null) return;
            if (on) {
                if (focusHeld) return;
                int r;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    focusRequest = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_EXCLUSIVE)
                            .setAudioAttributes(new AudioAttributes.Builder()
                                    .setUsage(AudioAttributes.USAGE_ASSISTANT)
                                    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                                    .build())
                            .setOnAudioFocusChangeListener(focusListener)
                            .build();
                    r = am.requestAudioFocus(focusRequest);
                } else {
                    r = am.requestAudioFocus(focusListener, AudioManager.STREAM_VOICE_CALL,
                            AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_EXCLUSIVE);
                }
                focusHeld = r == AudioManager.AUDIOFOCUS_REQUEST_GRANTED;
            } else {
                if (!focusHeld) return;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && focusRequest != null) {
                    am.abandonAudioFocusRequest(focusRequest);
                } else {
                    am.abandonAudioFocus(focusListener);
                }
                focusHeld = false;
                focusRequest = null;
            }
        }
    }

    private boolean focusHeld = false;
    private AudioFocusRequest focusRequest = null;
    /** Losing the focus (a call, another recorder) needs nothing from us: the
     *  microphone keeps recording and the next release is still owed. */
    private final AudioManager.OnAudioFocusChangeListener focusListener = change -> { };
}
