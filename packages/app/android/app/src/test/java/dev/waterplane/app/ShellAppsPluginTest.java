package dev.waterplane.app;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

import java.util.List;

public class ShellAppsPluginTest {

    @Test
    public void anAppAtItsOwnAddressMayBeOpened() {
        assertTrue(ShellAppsPlugin.mayOpen("com.example.notes", "notes://page/12?x=1&y=http://10.0.0.1:80"));
    }

    @Test
    public void theWebAndThePhonesFilesAreNotForIt() {
        for (String url : new String[] {null, "", "notes:page", "https://example.com/", "HTTPS://example.com/", "http://x/", "file:///etc/hosts", "content://media/1", "javascript://x%0aalert(1)",
                "intent://x#Intent;component=a/b;end", "android-app://com.example/", "notes://a b", "notes://a\nb", "notes://" + "a".repeat(2000)})
            assertFalse(String.valueOf(url), ShellAppsPlugin.mayOpen("com.example.notes", url));
    }

    @Test
    public void theAppIsNamedInFull() {
        for (String pkg : new String[] {null, "", "notes", "com.", "com.example/.Main", "com.example notes", "com..example"})
            assertFalse(String.valueOf(pkg), ShellAppsPlugin.mayOpen(pkg, "notes://page"));
    }

    @Test
    public void anAppOfTheSameNameWithAnotherSignatureIsAnotherApp() {
        List<String> now = List.of("aa", "bb");   // "bb" took over from "aa", and Android checked that
        assertEquals("bb", ShellAppCerts.present(now));
        assertFalse("the first time", ShellAppCerts.other(null, now));
        assertFalse(ShellAppCerts.other("aa", now));
        assertFalse(ShellAppCerts.other("bb", now));
        assertTrue(ShellAppCerts.other("cc", now));
        assertTrue(ShellAppCerts.other("aa", List.of("bb")));
    }

    @Test
    public void severalSignaturesAtOnceAreOne() {
        assertEquals(List.of("aa+bb"), ShellAppCerts.together(List.of("bb", "aa")));
        assertEquals(List.of("aa"), ShellAppCerts.together(List.of("aa")));
        assertEquals(List.of(), ShellAppCerts.together(List.of()));
        assertEquals("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad", ShellAppCerts.sha256("abc".getBytes(java.nio.charset.StandardCharsets.US_ASCII)));
    }

    @Test
    public void aWishBesideASharedTextIsPassedOnOnlyWhenItIsShort() {
        assertEquals("{\"cwd\":\"/r/shop\"}", ShellShare.wish("{\"cwd\":\"/r/shop\"}"));
        assertNull(ShellShare.wish(null));
        assertNull(ShellShare.wish(""));
        assertNull(ShellShare.wish("x".repeat(2001)));
    }
}
