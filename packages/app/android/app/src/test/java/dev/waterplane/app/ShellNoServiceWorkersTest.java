package dev.waterplane.app;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.io.File;
import java.nio.file.Files;

import org.junit.Test;

/** What survives a launch of an old registration (updates-3), on the JVM. */
public class ShellNoServiceWorkersTest {

    @Test
    public void aStoredRegistrationIsDeletedWithItsScriptCache() throws Exception {
        File web = Files.createTempDirectory("app_webview").toFile();
        File sw = new File(web, "Default/Service Worker/ScriptCache");
        assertTrue(sw.mkdirs());
        Files.write(new File(sw, "0").toPath(), new byte[] { 1 });
        File other = new File(web, "Default/Local Storage");
        assertTrue(other.mkdirs());

        assertTrue(ShellNoServiceWorkers.wipe(web));
        assertFalse(new File(web, "Default/Service Worker").exists());
        assertTrue("only the workers go; the page's own storage stays", other.exists());
        assertFalse("nothing left to delete the second time", ShellNoServiceWorkers.wipe(web));
    }
}
