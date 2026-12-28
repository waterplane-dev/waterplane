package dev.waterplane.app;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertSame;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

import dev.waterplane.app.ShellBundleVerify.Refused;
import dev.waterplane.app.ShellUpdatePins.Ask;
import dev.waterplane.app.ShellUpdatePins.Pin;
import dev.waterplane.app.ShellUpdatePins.Stored;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.MessageDigest;
import java.security.Signature;
import java.security.spec.ECGenParameterSpec;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Base64;
import java.util.Collections;
import java.util.List;

import org.junit.BeforeClass;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

/** The pin and gate rules of {@link ShellUpdatePins}, on the JVM. The dialog around them needs a device. */
public class ShellUpdatePinsTest {

    private static final String HOST = "aaaa1111";
    private static final String OTHER_HOST = "bbbb2222";
    private static final String ID = "0123456789abcdef";
    private static final byte[] PAGE = "<!doctype html>\n".getBytes(StandardCharsets.UTF_8);

    @Rule public TemporaryFolder tmp = new TemporaryFolder();

    private static KeyPair mine;
    private static KeyPair theirs;
    private static String myKey;
    private static String theirKey;

    @BeforeClass
    public static void keys() throws Exception {
        mine = newKey();
        theirs = newKey();
        myKey = spki(mine);
        theirKey = spki(theirs);
    }

    private static KeyPair newKey() throws Exception {
        KeyPairGenerator g = KeyPairGenerator.getInstance("EC");
        g.initialize(new ECGenParameterSpec("secp256r1"));
        return g.generateKeyPair();
    }

    private static String spki(KeyPair k) {
        return Base64.getEncoder().encodeToString(k.getPublic().getEncoded());
    }

    private static String b64(byte[] b) {
        return Base64.getEncoder().encodeToString(b);
    }

    private static String hex(byte[] bytes) {
        StringBuilder out = new StringBuilder();
        for (byte b : bytes) out.append(String.format("%02x", b));
        return out.toString();
    }

    /** {@code signed}, base64, for a one-file bundle holding {@link #PAGE}. */
    private static String signed(String hostId, String buildId, long gen) throws Exception {
        String json = "{\"v\":1,\"hostId\":\"" + hostId + "\",\"buildId\":\"" + buildId + "\",\"gen\":" + gen
                + ",\"total\":" + PAGE.length + ",\"files\":[{\"path\":\"index.html\",\"size\":" + PAGE.length
                + ",\"sha256\":\"" + hex(MessageDigest.getInstance("SHA-256").digest(PAGE)) + "\"}]}";
        return b64(json.getBytes(StandardCharsets.UTF_8));
    }

    /** P1363 over the decoded bytes: the JDK signs DER, so this is the reverse of the code under test. */
    private static String sig(KeyPair k, String signedB64) throws Exception {
        Signature s = Signature.getInstance("SHA256withECDSA");
        s.initSign(k.getPrivate());
        s.update(Base64.getDecoder().decode(signedB64));
        byte[] der = s.sign();
        byte[] out = new byte[64];
        int rLen = der[3];
        int sAt = 4 + rLen + 2;
        int sLen = der[sAt - 1];
        copyScalar(der, 4, rLen, out, 0);
        copyScalar(der, sAt, sLen, out, 32);
        return b64(out);
    }

    private static void copyScalar(byte[] der, int at, int len, byte[] out, int to) {
        int skip = len > 32 ? len - 32 : 0;
        System.arraycopy(der, at + skip, out, to + 32 - (len - skip), len - skip);
    }

    private File bundle() throws Exception {
        File dir = tmp.newFolder();
        Files.write(new File(dir, "index.html").toPath(), PAGE);
        return dir;
    }

    private static List<Pin> pinned(long gen) {
        return Collections.singletonList(new Pin(HOST, myKey, gen));
    }

    /** The stored list after a yes from somebody the phone knows as its owner. */
    private static String allow(String store, String hostId, String key) {
        String next = ShellUpdatePins.accept(store, hostId, key, ShellUpdatePins.ask(store, hostId, key), true);
        assertNotNull(next);
        return next;
    }

    private static List<Pin> andTheirs(List<Pin> pins) {
        return ShellUpdatePins.parse(allow(ShellUpdatePins.serialize(pins), OTHER_HOST, theirKey));
    }

    private void assertAdmitRefused(String code, List<Pin> pins, String id, String signed, String sig, File dir) {
        try {
            ShellUpdatePins.admit(pins, id, signed, sig, dir);
            fail("expected " + code);
        } catch (Refused e) {
            assertEquals(code, e.code);
        }
    }

    // ── the store ────────────────────────────────────────────────────────
    @Test
    public void theFirstDesktopAsksAndTheSameKeyDoesNot() {
        for (String never : new String[] { null, "" }) {
            assertEquals(Ask.FIRST_DESKTOP, ShellUpdatePins.ask(never, HOST, myKey));
            String store = ShellUpdatePins.accept(never, HOST, myKey, Ask.FIRST_DESKTOP, false);
            assertEquals("the first one takes a tap", Ask.ALREADY_PINNED, ShellUpdatePins.ask(store, HOST, myKey));
        }
        assertFalse(Ask.FIRST_DESKTOP.owner);
    }

    // R-apk-031
    @Test
    public void everyFurtherYesTakesTheOwnerNotOnlyATap() {
        String store = allow("", HOST, myKey);
        assertEquals(Ask.ANOTHER_DESKTOP, ShellUpdatePins.ask(store, OTHER_HOST, theirKey));
        assertEquals(Ask.KEY_CHANGED, ShellUpdatePins.ask(store, HOST, theirKey));
        assertTrue(Ask.ANOTHER_DESKTOP.owner);
        assertTrue(Ask.KEY_CHANGED.owner);
        assertNull("another desktop", ShellUpdatePins.accept(store, OTHER_HOST, theirKey, Ask.ANOTHER_DESKTOP, false));
        assertNull("a changed key", ShellUpdatePins.accept(store, HOST, theirKey, Ask.KEY_CHANGED, false));
        assertEquals(2, ShellUpdatePins.parse(allow(store, OTHER_HOST, theirKey)).size());
    }

    /** Page code picks the moment: a question put while nobody was allowed is answered after somebody was. */
    @Test
    public void aYesCountsOnlyForTheQuestionItWasSaidTo() {
        String store = allow("", HOST, myKey);
        assertNull(ShellUpdatePins.accept(store, OTHER_HOST, theirKey, Ask.FIRST_DESKTOP, false));
        assertNull(ShellUpdatePins.accept(store, OTHER_HOST, theirKey, Ask.FIRST_DESKTOP, true));
        assertNull("the key it would replace was never mentioned",
                ShellUpdatePins.accept(store, HOST, theirKey, Ask.ANOTHER_DESKTOP, true));
    }

    /** Otherwise page code forgets the one key there is, and the next Allow needs a tap only. */
    @Test
    public void forgettingTheLastDesktopDoesNotMakeTheNextOneTheFirst() {
        String emptied = ShellUpdatePins.serialize(ShellUpdatePins.forget(pinned(3), HOST));
        assertTrue(ShellUpdatePins.parse(emptied).isEmpty());
        assertEquals(Ask.ANOTHER_DESKTOP, ShellUpdatePins.ask(emptied, HOST, myKey));
        assertNull(ShellUpdatePins.accept(emptied, HOST, myKey, Ask.ANOTHER_DESKTOP, false));
        assertNotNull(ShellUpdatePins.accept(emptied, HOST, myKey, Ask.ANOTHER_DESKTOP, true));
    }

    @Test
    public void acceptingAChangedKeyReplacesTheRowAndResetsGen() {
        List<Pin> after = ShellUpdatePins.parse(allow(ShellUpdatePins.serialize(pinned(9)), HOST, theirKey));
        assertEquals(1, after.size());
        assertEquals(theirKey, after.get(0).key);
        assertEquals(0, after.get(0).gen);
    }

    @Test
    public void acceptingTheSameKeyKeepsGenAndNeedsNobody() {
        String store = ShellUpdatePins.serialize(pinned(9));
        assertSame(store, ShellUpdatePins.accept(store, HOST, myKey, Ask.ALREADY_PINNED, false));
    }

    @Test
    public void forgettingTouchesOnlyThatHost() {
        List<Pin> left = ShellUpdatePins.forget(andTheirs(pinned(4)), HOST);
        assertEquals(1, left.size());
        assertEquals(OTHER_HOST, left.get(0).hostId);
    }

    @Test
    public void forgetThenPinIsTheWayBackForARestoredDesktop() {
        String forgotten = ShellUpdatePins.serialize(ShellUpdatePins.forget(pinned(50), HOST));
        assertEquals(0, ShellUpdatePins.highWater(ShellUpdatePins.parse(allow(forgotten, HOST, myKey)), HOST));
    }

    @Test
    public void theStoreRoundTrips() {
        List<Pin> rows = andTheirs(pinned(12));
        List<Pin> back = ShellUpdatePins.parse(ShellUpdatePins.serialize(rows));
        assertEquals(2, back.size());
        assertEquals(HOST, back.get(0).hostId);
        assertEquals(myKey, back.get(0).key);
        assertEquals(12, back.get(0).gen);
        assertEquals(theirKey, back.get(1).key);
    }

    @Test
    public void anEmptyStoreIsNoPins() {
        assertTrue(ShellUpdatePins.parse(null).isEmpty());
        assertTrue(ShellUpdatePins.parse("").isEmpty());
        assertTrue(ShellUpdatePins.parse("[]").isEmpty());
    }

    @Test
    public void anUnreadableStoreRefusesRatherThanReadingAsNoPins() throws Exception {
        for (String bad : new String[] { "{", "{}", "[1]", "[{\"hostId\":\"x\",\"key\":\"k\",\"gen\":0}]" }) {
            List<Pin> rows = ShellUpdatePins.parse(bad);
            assertFalse(bad, rows.isEmpty());
            assertTrue(ShellUpdatePins.real(rows).isEmpty());
            assertAdmitRefused(ShellBundleVerify.UNSIGNED, rows, ID, null, null, bundle());
            String s = signed(HOST, ID, 1);
            assertAdmitRefused(ShellBundleVerify.NOT_PINNED, rows, ID, s, sig(mine, s), bundle());
            assertFalse(ShellUpdatePins.servable(rows, ID, new Stored(s, sig(mine, s)), bundle()));
            // The owner's yes repairs it, and nothing says it was the first desktop here.
            assertEquals(bad, Ask.ANOTHER_DESKTOP, ShellUpdatePins.ask(bad, HOST, myKey));
            assertEquals(1, ShellUpdatePins.parse(allow(bad, HOST, myKey)).size());
        }
    }

    // ── finishBundle ─────────────────────────────────────────────────────
    // R-apk-031
    @Test
    public void nothingAllowedYetSoAnUnsignedBundleIsRefused() throws Exception {
        assertAdmitRefused(ShellBundleVerify.PIN_FIRST, Collections.emptyList(), ID, null, null, bundle());
        List<Pin> forgotten = ShellUpdatePins.parse(ShellUpdatePins.serialize(ShellUpdatePins.forget(pinned(3), HOST)));
        assertAdmitRefused(ShellBundleVerify.PIN_FIRST, forgotten, ID, null, null, bundle());
    }

    @Test
    public void noPinAndSignedIsRefusedThePageMustPinFirst() throws Exception {
        String s = signed(HOST, ID, 1);
        assertAdmitRefused(ShellBundleVerify.PIN_FIRST, Collections.emptyList(), ID, s, sig(mine, s), bundle());
        assertAdmitRefused(ShellBundleVerify.PIN_FIRST, Collections.emptyList(), ID, "", "", bundle());
    }

    @Test
    public void aPinAndNoSignedIsRefused() throws Exception {
        assertAdmitRefused(ShellBundleVerify.UNSIGNED, pinned(0), ID, null, null, bundle());
    }

    @Test
    public void aGoodBundlePasses() throws Exception {
        String s = signed(HOST, ID, 5);
        ShellBundleVerify.Manifest m = ShellUpdatePins.admit(pinned(5), ID, s, sig(mine, s), bundle());
        assertNotNull(m);
        assertEquals(HOST, m.hostId);
        assertEquals(5, m.gen);
    }

    @Test
    public void aMissingOrBadSigIsRefused() throws Exception {
        String s = signed(HOST, ID, 1);
        assertAdmitRefused(ShellBundleVerify.BAD_SIGNATURE, pinned(0), ID, s, null, bundle());
        assertAdmitRefused(ShellBundleVerify.BAD_SIGNATURE, pinned(0), ID, s, "@@@@", bundle());
        assertAdmitRefused(ShellBundleVerify.BAD_SIGNATURE, pinned(0), ID, s, b64(new byte[64]), bundle());
        assertAdmitRefused(ShellBundleVerify.BAD_SIGNATURE, pinned(0), ID, s, sig(theirs, s), bundle());
    }

    @Test
    public void onePinnedDesktopCannotSignForAnother() throws Exception {
        List<Pin> rows = andTheirs(pinned(0));
        String s = signed(HOST, ID, 1);   // claims HOST, signed with OTHER_HOST's key
        assertAdmitRefused(ShellBundleVerify.BAD_SIGNATURE, rows, ID, s, sig(theirs, s), bundle());
    }

    // R-apk-031
    @Test
    public void aDesktopNobodyAllowedNeverRunsCodeAlsoAfterARestart() throws Exception {
        String s = signed(OTHER_HOST, ID, 1);
        Stored kept = new Stored(s, sig(theirs, s));
        for (List<Pin> rows : Arrays.asList(pinned(0), ShellUpdatePins.parse(ShellUpdatePins.serialize(pinned(0))))) {
            assertAdmitRefused(ShellBundleVerify.NOT_PINNED, rows, ID, s, sig(theirs, s), bundle());
            assertRecheckRefused(ShellBundleVerify.NOT_PINNED, rows, kept);
            assertFalse(ShellUpdatePins.servable(rows, ID, kept, bundle()));
        }
    }

    @Test
    public void anyPinnedDesktopsBundlePassesNotOnlyTheFirst() throws Exception {
        List<Pin> rows = andTheirs(pinned(0));
        String s = signed(OTHER_HOST, ID, 1);
        assertEquals(OTHER_HOST, ShellUpdatePins.admit(rows, ID, s, sig(theirs, s), bundle()).hostId);
    }

    @Test
    public void aSignatureForAnotherBuildIsRefused() throws Exception {
        String s = signed(HOST, "ffffffffffffffff", 1);
        assertAdmitRefused(ShellBundleVerify.WRONG_BUILD, pinned(0), ID, s, sig(mine, s), bundle());
    }

    @Test
    public void filesThatDoNotMatchAreRefused() throws Exception {
        File dir = bundle();
        Files.write(new File(dir, "extra.js").toPath(), new byte[] { 1 });
        String s = signed(HOST, ID, 1);
        assertAdmitRefused(ShellBundleVerify.BAD_FILES, pinned(0), ID, s, sig(mine, s), dir);
    }

    @Test
    public void malformedSignedIsRefused() throws Exception {
        assertAdmitRefused(ShellBundleVerify.BAD_MANIFEST, pinned(0), ID, "@@@@", "", bundle());
        assertAdmitRefused(ShellBundleVerify.BAD_MANIFEST, pinned(0), ID, "", "", bundle());
    }

    // ── gen ──────────────────────────────────────────────────────────────
    @Test
    public void genBelowTheHighWaterIsRefused() throws Exception {
        String s = signed(HOST, ID, 4);
        assertAdmitRefused(ShellBundleVerify.ROLLBACK, pinned(5), ID, s, sig(mine, s), bundle());
    }

    @Test
    public void genEqualToTheHighWaterPasses() throws Exception {
        String s = signed(HOST, ID, 5);
        assertNotNull(ShellUpdatePins.admit(pinned(5), ID, s, sig(mine, s), bundle()));
    }

    @Test
    public void theHighWaterOnlyRises() {
        assertEquals(8, ShellUpdatePins.highWater(raised(pinned(5), HOST, 8), HOST));
        assertEquals(5, ShellUpdatePins.highWater(raised(pinned(5), HOST, 3), HOST));
    }

    private static List<Pin> raised(List<Pin> pins, String hostId, long gen) {
        return ShellUpdatePins.raise(pins, pins, hostId, gen);
    }

    /** The person answers "allow the new key" while a bundle under the old one is being finished. */
    @Test
    public void anOldKeysMarkNeverLandsOnTheNewKey() {
        List<Pin> now = Collections.singletonList(new Pin(HOST, theirKey, 0));
        assertEquals(0, ShellUpdatePins.highWater(ShellUpdatePins.raise(now, pinned(5), HOST, 8), HOST));
    }

    @Test
    public void theHighWaterIsPerDesktop() {
        List<Pin> rows = raised(andTheirs(pinned(5)), OTHER_HOST, 9);
        assertEquals(5, ShellUpdatePins.highWater(rows, HOST));
        assertEquals(9, ShellUpdatePins.highWater(rows, OTHER_HOST));
    }

    @Test
    public void aRaisedMarkSurvivesTheStore() {
        List<Pin> rows = raised(pinned(1), HOST, 40);
        assertEquals(40, ShellUpdatePins.highWater(ShellUpdatePins.parse(ShellUpdatePins.serialize(rows)), HOST));
    }

    // ── stage and applyNow ───────────────────────────────────────────────
    private void assertRecheckRefused(String code, List<Pin> pins, Stored stored) throws Exception {
        try {
            ShellUpdatePins.recheck(pins, ID, stored, bundle());
            fail("expected " + code);
        } catch (Refused e) {
            assertEquals(code, e.code);
        }
    }

    @Test
    public void recheckPassesWhatFinishKept() throws Exception {
        String s = signed(HOST, ID, 2);
        ShellUpdatePins.recheck(pinned(2), ID, new Stored(s, sig(mine, s)), bundle());
    }

    @Test
    public void aDirectoryWithNoVerifiedManifestIsRefused() throws Exception {
        assertRecheckRefused(ShellBundleVerify.NOT_VERIFIED, pinned(0), null);
    }

    // R-apk-031: a bundle taken unsigned by an older app, or under a desktop since forgotten.
    @Test
    public void withNothingAllowedNothingStoredIsStaged() throws Exception {
        String s = signed(HOST, ID, 2);
        assertRecheckRefused(ShellBundleVerify.PIN_FIRST, Collections.emptyList(), null);
        assertRecheckRefused(ShellBundleVerify.PIN_FIRST, Collections.emptyList(), new Stored(s, sig(mine, s)));
    }

    @Test
    public void recheckRefusesABuildOlderThanTheMark() throws Exception {
        String s = signed(HOST, ID, 2);
        assertRecheckRefused(ShellBundleVerify.ROLLBACK, pinned(3), new Stored(s, sig(mine, s)));
    }

    @Test
    public void recheckFindsFilesChangedSinceFinish() throws Exception {
        File dir = bundle();
        String s = signed(HOST, ID, 2);
        Files.write(new File(dir, "index.html").toPath(), new byte[PAGE.length]);
        try {
            ShellUpdatePins.recheck(pinned(2), ID, new Stored(s, sig(mine, s)), dir);
            fail("refused");
        } catch (Refused e) {
            assertEquals(ShellBundleVerify.BAD_FILES, e.code);
        }
    }

    // ── the launch check ─────────────────────────────────────────────────
    @Test
    public void aLaunchKeepsAVerifiedBundleEvenBelowTheMark() throws Exception {
        String s = signed(HOST, ID, 2);
        assertTrue(ShellUpdatePins.servable(pinned(9), ID, new Stored(s, sig(mine, s)), bundle()));
    }

    // R-apk-031
    @Test
    public void aLaunchWithNothingAllowedServesNoStoredBundle() throws Exception {
        String s = signed(HOST, ID, 2);
        assertFalse(ShellUpdatePins.servable(Collections.emptyList(), ID, null, bundle()));
        assertFalse(ShellUpdatePins.servable(Collections.emptyList(), ID, new Stored(s, sig(mine, s)), bundle()));
    }

    @Test
    public void aLaunchDropsWhatNoLongerVerifiesWithoutThrowing() throws Exception {
        String s = signed(HOST, ID, 2);
        String good = sig(mine, s);
        assertFalse("no manifest", ShellUpdatePins.servable(pinned(0), ID, null, bundle()));
        assertFalse("key changed", ShellUpdatePins.servable(
                ShellUpdatePins.parse(allow(ShellUpdatePins.serialize(pinned(0)), HOST, theirKey)), ID, new Stored(s, good), bundle()));
        assertFalse("garbage", ShellUpdatePins.servable(pinned(0), ID, new Stored("@", "@"), bundle()));
        assertFalse("gone", ShellUpdatePins.servable(pinned(0), ID, new Stored(s, good), new File(tmp.getRoot(), "nope")));
        File same = bundle();
        Files.write(new File(same, "index.html").toPath(), new byte[PAGE.length]);
        assertFalse("same size, other bytes", ShellUpdatePins.servable(pinned(0), ID, new Stored(s, good), same));
    }

    // ── what is kept beside a bundle ─────────────────────────────────────
    @Test
    public void whatIsKeptReadsBack() throws Exception {
        File f = new File(tmp.getRoot(), "nested/dir/x.manifest");
        ShellUpdatePins.writeStored(f, "c2lnbmVk", "c2ln");
        Stored back = ShellUpdatePins.readStored(f);
        assertEquals("c2lnbmVk", back.signed);
        assertEquals("c2ln", back.sig);
        ShellUpdatePins.writeStored(f, "b3RoZXI=", "c2ln");
        assertEquals("b3RoZXI=", ShellUpdatePins.readStored(f).signed);
        assertEquals(1, f.getParentFile().list().length);   // no temp left behind
    }

    @Test
    public void aMissingOrTornFileReadsAsNothing() throws Exception {
        assertNull(ShellUpdatePins.readStored(new File(tmp.getRoot(), "absent")));
        File f = tmp.newFile();
        Files.write(f.toPath(), "only one line".getBytes(StandardCharsets.UTF_8));
        assertNull(ShellUpdatePins.readStored(f));
    }

    // ── what the dialogs say ─────────────────────────────────────────────
    @Test
    public void aNameCannotFakeALineOfTheDialog() throws Exception {
        for (Object row : (List<?>) sharedWords().get("names")) {
            String sent = (String) ((List<?>) row).get(0), printed = (String) ((List<?>) row).get(1);
            assertEquals(printed.isEmpty() ? HOST : printed, ShellUpdatePins.safeName(sent, HOST));
        }
        assertEquals(HOST, ShellUpdatePins.safeName(null, HOST));
    }

    @Test
    public void anAddressIsPrintedOnlyAsAnAddress() {
        for (String good : new String[] { "100.64.0.9:8770", "mac.tail1.ts.net", "[fd7a:115c:a1e0::1]:8770", "my_pc:8770" }) {
            assertEquals(good, ShellUpdatePins.safeAddress(good));
        }
        char[] long_ = new char[261];
        Arrays.fill(long_, 'x');
        for (String bad : new String[] { null, "", "a b", "100.64.0.9\n\nKey fingerprint:", "\u202e9.0.46.001", "http://x/", new String(long_) }) {
            assertEquals("", ShellUpdatePins.safeAddress(bad));
        }
    }

    // R-apk-031
    @Test
    public void everyQuestionSaysWhoWhereAndWhatItGivesAway() {
        String print = ShellBundleVerify.grouped(ShellBundleVerify.fingerprint(myKey));
        for (Ask ask : new Ask[] { Ask.FIRST_DESKTOP, Ask.ANOTHER_DESKTOP, Ask.KEY_CHANGED }) {
            String[] w = ShellUpdatePins.pinWords(ask, "Studio", "100.64.0.9:8770", myKey);
            assertTrue(ask.name(), w[1].startsWith("\"Studio\"\nAddress: 100.64.0.9:8770\n"));
            assertTrue(ask.name(), w[1].endsWith("fingerprint:\n" + print));
            assertTrue(ask.name(), w[1].contains("can read the sign-ins of every desktop saved in this app"));
            assertTrue(ask.name(), w[1].contains("the app will not ask again"));
            String unknown = ShellUpdatePins.pinWords(ask, "Studio", "", myKey)[1];
            assertTrue(ask.name(), unknown.startsWith("\"Studio\"\nAddress: not given\n"));
        }
    }

    /** One file for both shells: {@code tools/iosupdateverify.test.mjs} compares the Swift with it. */
    private java.util.Map<?, ?> sharedWords() throws Exception {
        try (java.io.InputStream in = getClass().getClassLoader().getResourceAsStream("update-ask-words.json")) {
            java.io.ByteArrayOutputStream bytes = new java.io.ByteArrayOutputStream();
            byte[] buf = new byte[4096];
            for (int n; (n = in.read(buf)) > 0; ) bytes.write(buf, 0, n);
            return (java.util.Map<?, ?>) ShellBundleVerify.readJson(new String(bytes.toByteArray(), StandardCharsets.UTF_8));
        }
    }

    @Test
    public void theWordsAreTheOnesTheIphoneSays() throws Exception {
        java.util.Map<?, ?> f = sharedWords();
        String name = (String) f.get("name"), address = (String) f.get("address"), key = (String) f.get("key");
        assertEquals(f.get("first"), Arrays.asList(ShellUpdatePins.pinWords(Ask.FIRST_DESKTOP, name, address, key)));
        assertEquals(f.get("another"), Arrays.asList(ShellUpdatePins.pinWords(Ask.ANOTHER_DESKTOP, name, address, key)));
        assertEquals(f.get("changed"), Arrays.asList(ShellUpdatePins.pinWords(Ask.KEY_CHANGED, name, address, key)));
        assertEquals(f.get("forget"), Arrays.asList(ShellUpdatePins.forgetWords(name, false)));
        assertEquals(f.get("forgetLast"), Arrays.asList(ShellUpdatePins.forgetWords(name, true)));
    }

    @Test
    public void theOwnersSheetNamesTheSameDesktop() {
        for (Ask ask : new Ask[] { Ask.ANOTHER_DESKTOP, Ask.KEY_CHANGED }) {
            String[] w = ShellUpdatePins.ownerWords(ask, "Studio", "100.64.0.9:8770");
            assertEquals("Studio", w[1]);
            assertEquals("100.64.0.9:8770", w[2]);
        }
    }

    @Test
    public void forgettingTheLastKeySaysThatUpdatesStop() {
        assertFalse(ShellUpdatePins.forgetWords("Studio", false)[1].contains("takes no updates"));
        assertTrue(ShellUpdatePins.forgetWords("Studio", true)[1].contains("takes no updates until you allow one again"));
        assertFalse(ShellUpdatePins.forgetWords("Studio", true)[1].contains("unsigned"));
    }

    @Test
    public void rowsAreNotSharedWithTheCaller() {
        List<Pin> mineRows = new ArrayList<>(pinned(1));
        List<Pin> out = raised(mineRows, HOST, 2);
        assertEquals(1, mineRows.get(0).gen);
        assertEquals(2, out.get(0).gen);
    }
}
