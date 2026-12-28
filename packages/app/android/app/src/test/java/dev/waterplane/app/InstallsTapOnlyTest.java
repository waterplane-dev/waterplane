package dev.waterplane.app;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

/** A file an extension handed over never goes on by itself ({@link Installs#tapOnly}). */
public class InstallsTapOnlyTest {
    @Test
    public void onlyAnExtensionsFileWaitsForTheTap() {
        assertTrue(Installs.tapOnly("http://100.64.0.1:8770/api/plugin-file/some-extension/token"));
        assertFalse(Installs.tapOnly("http://100.64.0.1:8770/api/repos/r1/artifact?path=app.apk"));
        assertFalse(Installs.tapOnly(""));
        assertFalse(Installs.tapOnly(null));
    }
}
