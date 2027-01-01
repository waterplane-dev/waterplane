package dev.waterplane.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ServiceInfo;
import android.media.AudioManager;
import android.media.MediaMetadata;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;
import android.util.Log;

import androidx.annotation.Nullable;
import androidx.core.app.ServiceCompat;
import androidx.core.content.ContextCompat;

/**
 * **The page's sound, as Android knows sound: it goes on with the app in the background, and the
 * keys of a headset, a car and the lock screen work it.**
 *
 * The sound itself stays the page's `<audio>` element. What a WebView does not do is tell Android
 * about it: with no media session a Bluetooth key goes to whichever app had one last, and with no
 * foreground service the process is frozen soon after the app leaves the screen. This holds both,
 * for as long as something is on. Every key goes to the page ({@code window.shellMediaKey}), and
 * what the page then says it does ({@link #show}) is what is shown: this side decides nothing.
 *
 * `mediaPlayback`, the type that says what this is. It has no time limit, but it may only be started
 * while the app is in front, which a tap on play is. So the service stays in the foreground while
 * paused too (for {@link #PAUSED_MAX_MS}): a headset's play key comes with the app in the background.
 */
public class ShellMediaService extends Service {

    private static final String TAG = "shell";
    private static final String CHANNEL = "media";
    private static final int NOTIFICATION = 7301;
    /** Paused this long, it is over: no notification stays behind for good. */
    private static final long PAUSED_MAX_MS = 60 * 60_000;
    /** The locks end by themselves this long after the page last said something. A chapter is minutes. */
    private static final long LOCK_MS = 60 * 60_000;

    /** The keys as the page knows them, `sdk/nowPlaying.ts`. */
    static final String PLAY = "play", PAUSE = "pause", PREVIOUS = "previous", NEXT = "next", BACK = "back", STOP = "stop";

    /** What is on, as the page says it. */
    static final class Now {
        final String title, artist, album;
        final boolean playing, canPrevious, canNext, canBack;
        final long ms, durationMs;
        final float rate;

        Now(String title, String artist, String album, boolean playing, long ms, long durationMs, float rate,
            boolean canPrevious, boolean canNext, boolean canBack) {
            this.title = title;
            this.artist = artist;
            this.album = album;
            this.playing = playing;
            this.ms = ms;
            this.durationMs = durationMs;
            this.rate = rate;
            this.canPrevious = canPrevious;
            this.canNext = canNext;
            this.canBack = canBack;
        }

        /** What a headset may ask for now. Play and pause always: one key does both. */
        long actions() {
            return PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE | PlaybackState.ACTION_PLAY_PAUSE | PlaybackState.ACTION_STOP
                    | (canPrevious ? PlaybackState.ACTION_SKIP_TO_PREVIOUS : 0)
                    | (canNext ? PlaybackState.ACTION_SKIP_TO_NEXT : 0)
                    | (canBack ? PlaybackState.ACTION_REWIND : 0);
        }
    }

    /** Main thread only, all three. */
    @Nullable private static Now now;
    @Nullable private static ShellMediaService live;
    /** When it last stopped playing, 0 while it plays. See {@link #soundedAt}. */
    private static volatile long quietSince = 0;
    private static volatile boolean playing = false;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable over = this::stopSelf;
    private MediaSession session;
    private PowerManager.WakeLock cpu;
    private WifiManager.WifiLock wifi;

    /** Headphones pulled out, a Bluetooth speaker gone: nobody wants the rest from the phone's own speaker. */
    private final BroadcastReceiver noisy = new BroadcastReceiver() {
        @Override
        public void onReceive(Context c, Intent i) {
            if (AudioManager.ACTION_AUDIO_BECOMING_NOISY.equals(i.getAction())) key(PAUSE);
        }
    };

    /** The page plays this, or holds it paused. Only something that plays starts the service. */
    static void show(Context c, Now next) {
        now = next;
        heard(next.playing);
        if (live != null) {
            live.apply();
            return;
        }
        if (next.playing) start(c);
    }

    /** The app is in front again: what began to play in the background had no service, and may have one now. */
    static void appInFront(Context c) {
        if (live == null && now != null && now.playing) start(c);
    }

    private static void start(Context c) {
        try {
            ContextCompat.startForegroundService(c, new Intent(c, ShellMediaService.class));
        } catch (RuntimeException e) {
            // Not from the background (Android 12+). It still plays, without keys until the app is in front.
            Log.w(TAG, "media: not started: " + e);
        }
    }

    /** Nothing is on any more. */
    static void clear() {
        now = null;
        heard(false);
        if (live != null) live.stopSelf();
    }

    private static void heard(boolean on) {
        if (playing && !on) quietSince = SystemClock.elapsedRealtime();
        playing = on;
    }

    /** The last moment the page was surely running because it played, by the elapsed clock; 0 = never.
     *  A page that plays is not frozen, however long it has been hidden ({@link ShellRelay#mayOwn}). */
    static long soundedAt() {
        return playing ? SystemClock.elapsedRealtime() : quietSince;
    }

    private static void key(String name) {
        MainActivity.mediaKey(name);
    }

    @Override
    public void onCreate() {
        super.onCreate();
        live = this;
        channel();
        session = new MediaSession(this, "waterplane");
        session.setSessionActivity(open());
        session.setCallback(new MediaSession.Callback() {
            @Override public void onPlay() { key(PLAY); }
            @Override public void onPause() { key(PAUSE); }
            @Override public void onSkipToPrevious() { key(PREVIOUS); }
            @Override public void onSkipToNext() { key(NEXT); }
            @Override public void onRewind() { key(BACK); }
            @Override public void onStop() { key(PAUSE); }
        }, handler);
        PowerManager pm = getSystemService(PowerManager.class);
        if (pm != null) {
            cpu = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "waterplane:media");
            cpu.setReferenceCounted(false);
        }
        WifiManager wm = (WifiManager) getApplicationContext().getSystemService(Context.WIFI_SERVICE);
        if (wm != null) {
            wifi = wm.createWifiLock(WifiManager.WIFI_MODE_FULL_HIGH_PERF, "waterplane:media");
            wifi.setReferenceCounted(false);
        }
        ContextCompat.registerReceiver(this, noisy, new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY),
                ContextCompat.RECEIVER_NOT_EXPORTED);
    }

    @Override
    public int onStartCommand(@Nullable Intent intent, int flags, int startId) {
        String action = intent == null ? null : intent.getAction();
        if (action != null) {
            key(action);
            // The page may be gone or busy; what the person put away goes away.
            if (STOP.equals(action)) stopSelf();
            return START_NOT_STICKY;
        }
        apply();
        return START_NOT_STICKY;
    }

    /** Everything Android shows and does, from what the page said last. */
    private void apply() {
        Now n = now;
        // Started, and over before it came up: it still has to go to the foreground once, or Android ends the app.
        if (n == null) n = new Now("waterplane", "", "", false, 0, 0, 1, false, false, false);
        session.setMetadata(new MediaMetadata.Builder()
                .putString(MediaMetadata.METADATA_KEY_TITLE, n.title)
                .putString(MediaMetadata.METADATA_KEY_ARTIST, n.artist)
                .putString(MediaMetadata.METADATA_KEY_ALBUM, n.album)
                .putLong(MediaMetadata.METADATA_KEY_DURATION, n.durationMs > 0 ? n.durationMs : -1)
                .build());
        session.setPlaybackState(new PlaybackState.Builder()
                .setActions(n.actions())
                .setState(n.playing ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED,
                        n.durationMs > 0 ? n.ms : PlaybackState.PLAYBACK_POSITION_UNKNOWN, n.playing ? n.rate : 0f)
                .build());
        session.setActive(true);
        try {
            ServiceCompat.startForeground(this, NOTIFICATION, notification(n),
                    Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q ? ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK : 0);
        } catch (RuntimeException e) {
            Log.w(TAG, "media: no foreground: " + e);
        }
        awake(n.playing);
        handler.removeCallbacks(over);
        if (now == null) stopSelf();
        else if (!n.playing) handler.postDelayed(over, PAUSED_MAX_MS);
    }

    private void awake(boolean on) {
        if (cpu != null) {
            if (on) cpu.acquire(LOCK_MS);
            else if (cpu.isHeld()) cpu.release();
        }
        if (wifi != null) {
            if (on) wifi.acquire();
            else if (wifi.isHeld()) wifi.release();
        }
    }

    private Notification notification(Now n) {
        Notification.Builder b = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(this, CHANNEL) : new Notification.Builder(this);
        b.setSmallIcon(R.drawable.ic_stat_app)
                .setContentTitle(n.title)
                .setContentText(n.artist)
                .setSubText(n.album.isEmpty() ? null : n.album)
                .setContentIntent(open())
                .setDeleteIntent(press(STOP))
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .setCategory(Notification.CATEGORY_TRANSPORT)
                .setShowWhen(false)
                .setOnlyAlertOnce(true)
                .setOngoing(n.playing);
        int count = 0;
        if (n.canPrevious) { b.addAction(button(android.R.drawable.ic_media_previous, "Previous", PREVIOUS)); count++; }
        else if (n.canBack) { b.addAction(button(android.R.drawable.ic_media_rew, "Back", BACK)); count++; }
        b.addAction(n.playing ? button(android.R.drawable.ic_media_pause, "Pause", PAUSE) : button(android.R.drawable.ic_media_play, "Play", PLAY));
        count++;
        if (n.canNext) { b.addAction(button(android.R.drawable.ic_media_next, "Next", NEXT)); count++; }
        int[] small = new int[count];
        for (int i = 0; i < count; i++) small[i] = i;
        b.setStyle(new Notification.MediaStyle().setMediaSession(session.getSessionToken())
                .setShowActionsInCompactView(small));
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) b.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE);
        return b.build();
    }

    private Notification.Action button(int icon, String name, String key) {
        return new Notification.Action.Builder(android.graphics.drawable.Icon.createWithResource(this, icon), name, press(key)).build();
    }

    private PendingIntent press(String key) {
        return PendingIntent.getService(this, 0, new Intent(this, ShellMediaService.class).setAction(key),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private PendingIntent open() {
        return PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class).setAction(Intent.ACTION_MAIN)
                        .addCategory(Intent.CATEGORY_LAUNCHER).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private void channel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = getSystemService(NotificationManager.class);
        if (nm == null) return;
        NotificationChannel ch = new NotificationChannel(CHANNEL, "Playing", NotificationManager.IMPORTANCE_LOW);
        ch.setDescription("What is being read aloud or played, with its keys.");
        ch.setShowBadge(false);
        nm.createNotificationChannel(ch);
    }

    @Override
    public void onDestroy() {
        handler.removeCallbacks(over);
        unregisterReceiver(noisy);
        awake(false);
        session.setActive(false);
        session.release();
        if (live == this) live = null;
        super.onDestroy();
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    /** What the page sent, with its numbers made sane; null for something without a name. */
    @Nullable
    static Now of(String title, String artist, String album, boolean playing, long ms, long durationMs, double rate,
                  boolean previous, boolean next, boolean back) {
        if (title.trim().isEmpty()) return null;
        return new Now(title.trim(), artist, album, playing, Math.max(0, ms), Math.max(0, durationMs),
                rate > 0 && rate <= 8 ? (float) rate : 1f, previous, next, back);
    }
}
