package dev.waterplane.app;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class ShellNavMessageTest {

    @Test
    public void readsWhatTheShimSends() {
        assertEquals(3, ShellNavPlugin.parse("setBackDepth\n3").depth);
        ShellNavPlugin.Call theme = ShellNavPlugin.parse("setTheme\nlight\n#ffffff");
        assertEquals("light", theme.theme);
        assertEquals("#ffffff", theme.background);
        assertTrue(ShellNavPlugin.parse("setImmersive\ntrue").on);
        assertFalse(ShellNavPlugin.parse("setAudioFocus\nfalse").on);
    }

    @Test
    public void refusesEverythingElse() {
        for (String bad : new String[] {
                null, "", "load", "setBackDepth", "setBackDepth\nx", "setBackDepth\n1\n2",
                "setTheme\nlight", "setImmersive\n1", "setAudioFocus" }) {
            assertNull(bad, ShellNavPlugin.parse(bad));
        }
    }
}
