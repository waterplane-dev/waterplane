package dev.waterplane.app;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;

/** An app that says so in its manifest is confirmed in Android's dialog every time ({@link Installs#ASK_EVERY_TIME}). */
public class InstallsAskEveryTimeTest {
    private static Installs.Info file(boolean asks) { return new Installs.Info("some.app", "Some", "1", 2, asks); }

    @Test
    public void theFileOrTheInstalledAppIsEnough() {
        assertTrue(Installs.asksEveryTime(file(true), false));
        assertTrue("a file that left the marker out", Installs.asksEveryTime(file(false), true));
        assertTrue(Installs.asksEveryTime(file(true), true));
        assertTrue("a file nobody could read", Installs.asksEveryTime(null, false));
    }

    @Test
    public void everyOtherAppStaysQuiet() {
        assertFalse(Installs.asksEveryTime(file(false), false));
    }

    /**
     * There is no Android here to install with, so the places that ask are read: the one door before the
     * session is made, and the automatic path. What Android then does was tried on an emulator.
     */
    @Test
    public void theOneDoorAndTheAutomaticPathAsk() throws IOException {
        String src = source("Installs.java");
        String door = body(src, "static int install(Context ctx");
        int rule = door.indexOf("asksEveryTime(ctx, info)) silent = false;");
        assertTrue(rule > 0 && rule < door.indexOf("createSession("));
        assertTrue("nothing after it asks for silence again", door.indexOf("silent =", rule + 40) < 0);
        assertTrue(body(src, "static boolean mayAutoInstall(").contains("if (asksEveryTime(ctx, info)) return false;"));
        assertEquals("one place that opens a session", 1, count(src, "createSession("));
        try (java.util.stream.Stream<Path> all = Files.list(dir())) {
            for (Path p : (Iterable<Path>) all::iterator)
                if (!p.endsWith("Installs.java")) assertEquals(p.toString(), 0, count(source(p.getFileName().toString()), "createSession("));
        }
    }

    private static Path dir() { return Paths.get("src/main/java/dev/waterplane/app"); }
    private static String source(String name) throws IOException { return new String(Files.readAllBytes(dir().resolve(name)), StandardCharsets.UTF_8); }
    private static String body(String src, String head) { int at = src.indexOf(head); assertTrue(head, at > 0); return src.substring(at, src.indexOf("\n    }\n", at)); }
    private static int count(String src, String what) { return src.split(java.util.regex.Pattern.quote(what), -1).length - 1; }
}
