package dev.waterplane.app;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import android.media.session.PlaybackState;

import org.junit.Test;

/** R-voice-033: what the page says it plays, as Android is told it. */
public class ShellMediaServiceTest {

    @Test
    public void readsWhatThePageSends() {
        ShellMediaService.Now n = ShellMediaService.of(" One ", "harbour", "", true, 4200, 60000, 1.25, true, false, true);
        assertEquals("One", n.title);
        assertEquals("harbour", n.artist);
        assertTrue(n.playing);
        assertEquals(4200, n.ms);
        assertEquals(60000, n.durationMs);
        assertEquals(1.25f, n.rate, 0f);
        assertTrue((n.actions() & PlaybackState.ACTION_SKIP_TO_PREVIOUS) != 0);
        assertTrue((n.actions() & PlaybackState.ACTION_REWIND) != 0);
        assertEquals("a key that leads nowhere is not offered", 0, n.actions() & PlaybackState.ACTION_SKIP_TO_NEXT);
        assertTrue("one key does both", (n.actions() & PlaybackState.ACTION_PLAY_PAUSE) != 0);
    }

    @Test
    public void nothingWithoutATitleAndNoWildNumbers() {
        assertNull(ShellMediaService.of("  ", "", "", true, 0, 0, 1, false, false, false));
        ShellMediaService.Now n = ShellMediaService.of("One", "", "", false, -5, -1, 0, false, false, false);
        assertFalse(n.playing);
        assertEquals(0, n.ms);
        assertEquals(0, n.durationMs);
        assertEquals(1f, n.rate, 0f);
    }
}
