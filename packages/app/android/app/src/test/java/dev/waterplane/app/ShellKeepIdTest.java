package dev.waterplane.app;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotEquals;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

/** "Keep my things first": the mark that finds a phone's own entry again after its app was cleared. */
public class ShellKeepIdTest {
    @Test
    public void onePerPhoneTheSameEveryTimeAndNeverAndroidsOwn() {
        String a = ShellSavePlugin.keepIdOf("9774d56d682e549c");
        assertTrue(a, a.matches("[0-9a-f]{32}"));
        assertEquals(a, ShellSavePlugin.keepIdOf("9774d56d682e549c"));
        assertNotEquals(a, ShellSavePlugin.keepIdOf("9774d56d682e549d"));
        assertTrue(!a.contains("9774d56d682e549c"));
    }

    @Test
    public void noIdWithoutAndroidsId() {
        assertEquals("", ShellSavePlugin.keepIdOf(null));
        assertEquals("", ShellSavePlugin.keepIdOf(""));
    }
}
