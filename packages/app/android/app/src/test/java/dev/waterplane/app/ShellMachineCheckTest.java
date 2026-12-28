package dev.waterplane.app;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertTrue;

import dev.waterplane.app.ShellMachineCheck.Verdict;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.Signature;
import java.security.spec.ECGenParameterSpec;
import java.util.Base64;
import java.util.List;
import java.util.Map;

import org.junit.Assume;
import org.junit.BeforeClass;
import org.junit.Test;

/**
 * The machine report, checked on the JVM: recorded test vectors where this checkout
 * has them (skipped otherwise), then every way an envelope can fail. The sheet around the line needs a device.
 */
public class ShellMachineCheckTest {

    private static final long NOW = 1_797_838_200L;
    private static Map<?, ?> vectors;
    private static KeyPair key;
    private static KeyPair otherKey;
    private static String spki;

    @BeforeClass
    public static void setUp() throws Exception {
        File recorded = vectorsFile();
        vectors = recorded == null ? null
                : (Map<?, ?>) ShellBundleVerify.readJson(new String(Files.readAllBytes(recorded.toPath()), StandardCharsets.UTF_8));
        KeyPairGenerator g = KeyPairGenerator.getInstance("EC");
        g.initialize(new ECGenParameterSpec("secp256r1"));
        key = g.generateKeyPair();
        otherKey = g.generateKeyPair();
        spki = b64(key.getPublic().getEncoded());
    }

    /** The recorded vectors of an extension in this checkout, found from wherever gradle runs the test; null without one. */
    private static File vectorsFile() {
        for (File d = new File("").getAbsoluteFile(); d != null; d = d.getParentFile()) {
            File[] extensions = new File(d, "packages/extensions").listFiles(File::isDirectory);
            if (extensions == null) continue;
            for (File x : extensions) {
                File f = new File(x, "collector/fixtures/vectors.json");
                if (f.isFile()) return f;
            }
            return null;
        }
        return null;
    }

    /** The recorded vectors; a test that needs them is skipped in a checkout without them. */
    private static Map<?, ?> vectors() {
        Assume.assumeTrue("no recorded vectors in this checkout", vectors != null);
        return vectors;
    }

    private static String b64(byte[] b) {
        return Base64.getEncoder().encodeToString(b);
    }

    private static String envelope(byte[] payload, KeyPair signer) throws Exception {
        Signature s = Signature.getInstance("SHA256withECDSA");
        s.initSign(signer.getPrivate());
        s.update(payload);
        return "{\"alg\":\"ECDSA-P256-SHA256\",\"format\":\"wp-integrity-envelope/1\",\"keyFingerprint\":\"x\",\"payload\":\""
                + b64(payload) + "\",\"sig\":\"" + b64(s.sign()) + "\"}\n";
    }

    private static byte[] report(long counter, long timeUnix, int changes, int failed) {
        StringBuilder c = new StringBuilder();
        for (int i = 0; i < changes; i++) c.append(i == 0 ? "" : ",").append("{\"id\":\"x").append(i).append("\",\"change\":\"added\"}");
        StringBuilder f = new StringBuilder();
        for (int i = 0; i < failed; i++) f.append(i == 0 ? "" : ",").append("{\"check\":\"c").append(i).append("\",\"reason\":\"r\"}");
        String json = "{\"checksFailed\":[" + f + "],\"counter\":" + counter + ",\"diff\":{\"changes\":[" + c
                + "],\"summary\":\"s\"},\"format\":\"wp-integrity-report/1\",\"timeUnix\":" + timeUnix + "}";
        return json.getBytes(StandardCharsets.UTF_8);
    }

    // ── the recorded vectors ──────────────────────────────────────────

    @Test
    public void everyVectorVerifiesUnderTheFixtureKeyAndItsBytesAreTheReport() throws Exception {
        String vspki = (String) vectors().get("spki");
        assertEquals(vectors().get("fingerprint"), ShellBundleVerify.fingerprint(vspki));
        List<?> list = (List<?>) vectors().get("vectors");
        assertEquals(3, list.size());
        for (Object o : list) {
            Map<?, ?> v = (Map<?, ?>) o;
            Map<?, ?> env = (Map<?, ?>) ShellBundleVerify.readJson((String) v.get("envelope"));
            byte[] payload = ShellBundleVerify.unbase64((String) env.get("payload"));
            byte[] sig = ShellBundleVerify.unbase64((String) env.get("sig"));
            assertTrue(ShellMachineCheck.signatureOk(payload, sig, vspki));
            assertEquals(v.get("payloadUtf8"), new String(payload, StandardCharsets.UTF_8));
            Map<?, ?> report = ShellMachineCheck.readReport(payload);
            assertNotNull(report);
            assertEquals("wp-integrity-report/1", report.get("format"));
        }
    }

    @Test
    public void aVectorWithoutATimeIsUnreadableNotClean() {
        // The fixtures carry no timeUnix: a report the phone cannot date never reads fresh.
        Map<?, ?> v = (Map<?, ?>) ((List<?>) vectors().get("vectors")).get(0);
        Verdict r = ShellMachineCheck.check((String) v.get("envelope"), (String) vectors().get("spki"), 0, NOW);
        assertEquals(ShellMachineCheck.MALFORMED, r.word);
    }

    @Test
    public void aFlippedPayloadOrSignatureByteIsNotTheWatchers() throws Exception {
        Map<?, ?> v = (Map<?, ?>) ((List<?>) vectors().get("vectors")).get(1);
        String vspki = (String) vectors().get("spki");
        Map<?, ?> env = (Map<?, ?>) ShellBundleVerify.readJson((String) v.get("envelope"));
        byte[] payload = ShellBundleVerify.unbase64((String) env.get("payload"));
        byte[] sig = ShellBundleVerify.unbase64((String) env.get("sig"));
        for (int i = 0; i < payload.length; i += 7) {
            byte[] p = payload.clone();
            p[i] ^= 1;
            assertFalse("payload byte " + i, ShellMachineCheck.signatureOk(p, sig, vspki));
        }
        for (int i = 0; i < sig.length; i++) {
            byte[] s = sig.clone();
            s[i] ^= 1;
            assertFalse("sig byte " + i, ShellMachineCheck.signatureOk(payload, s, vspki));
        }
        // And through check(): a flipped byte is a bad signature, not a verdict on the machine.
        byte[] p = report(5, NOW, 0, 0);
        String good = envelope(p, key);
        byte[] q = p.clone();
        q[q.length - 3] ^= 1;   // inside the timeUnix digits
        String bad = good.replace(b64(p), b64(q));
        assertEquals(ShellMachineCheck.BAD_SIGNATURE, ShellMachineCheck.check(bad, spki, 0, NOW).word);
    }

    // ── verdicts ─────────────────────────────────────────────────────────

    @Test
    public void freshAndUnchanged() throws Exception {
        Verdict v = ShellMachineCheck.check(envelope(report(7, NOW - 180, 0, 0), key), spki, 6, NOW);
        assertEquals(ShellMachineCheck.UNCHANGED, v.word);
        assertEquals("Machine checked 3 min ago: unchanged", v.line);
        assertEquals(7, v.counter);
        assertTrue(v.advances);
    }

    @Test
    public void changesAndChecksThatCouldNotRunAreCounted() throws Exception {
        Verdict v = ShellMachineCheck.check(envelope(report(7, NOW - 20, 2, 1), key), spki, 0, NOW);
        assertEquals(ShellMachineCheck.CHANGED, v.word);
        assertEquals(2, v.changes);
        assertEquals(1, v.checksFailed);
        assertEquals("Machine: 2 changes since you approved (checked just now, 1 check could not run)", v.line);
    }

    @Test
    public void aCheckThatCouldNotRunIsNeverTheAllClearWord() throws Exception {
        Verdict v = ShellMachineCheck.check(envelope(report(7, NOW - 20, 0, 2), key), spki, 0, NOW);
        assertEquals(ShellMachineCheck.PARTIAL, v.word);
        assertEquals("Machine checked just now: nothing changed in the checks that ran, 2 checks could not run", v.line);
    }

    @Test
    public void theSameCounterAgainIsNotAReplayButDoesNotAdvance() throws Exception {
        Verdict v = ShellMachineCheck.check(envelope(report(7, NOW, 0, 0), key), spki, 7, NOW);
        assertEquals(ShellMachineCheck.UNCHANGED, v.word);
        assertFalse(v.advances);
    }

    @Test
    public void aLowerCounterIsAReplay() throws Exception {
        Verdict v = ShellMachineCheck.check(envelope(report(6, NOW, 0, 0), key), spki, 7, NOW);
        assertEquals(ShellMachineCheck.REPLAY, v.word);
        assertFalse(v.advances);
        assertTrue(v.line.startsWith("No fresh machine report"));
    }

    @Test
    public void olderThanFifteenMinutesIsStale() throws Exception {
        assertEquals(ShellMachineCheck.UNCHANGED,
                ShellMachineCheck.check(envelope(report(1, NOW - 15 * 60, 0, 0), key), spki, 0, NOW).word);
        Verdict v = ShellMachineCheck.check(envelope(report(1, NOW - 40 * 60, 0, 0), key), spki, 0, NOW);
        assertEquals(ShellMachineCheck.STALE, v.word);
        assertEquals("No fresh machine report (40 min)", v.line);
        assertTrue("a stale but newer report still raises the counter", v.advances);
        Verdict ahead = ShellMachineCheck.check(envelope(report(1, NOW + 3600, 0, 0), key), spki, 0, NOW);
        assertEquals(ShellMachineCheck.STALE, ahead.word);
    }

    @Test
    public void aWrongKeyIsABadSignature() throws Exception {
        Verdict v = ShellMachineCheck.check(envelope(report(1, NOW, 0, 0), otherKey), spki, 0, NOW);
        assertEquals(ShellMachineCheck.BAD_SIGNATURE, v.word);
        assertEquals("Machine report not signed by the pinned key", v.line);
        // The vectors under a key that is not theirs.
        Map<?, ?> vec = (Map<?, ?>) ((List<?>) vectors().get("vectors")).get(0);
        assertEquals(ShellMachineCheck.BAD_SIGNATURE, ShellMachineCheck.check((String) vec.get("envelope"), spki, 0, NOW).word);
    }

    @Test
    public void unpinnedAndNoneGivenHaveTheirOwnWords() throws Exception {
        String env = envelope(report(1, NOW, 0, 0), key);
        Verdict u = ShellMachineCheck.check(env, null, 0, NOW);
        assertEquals(ShellMachineCheck.UNPINNED, u.word);
        assertEquals("Machine check not set up", u.line);
        Verdict n = ShellMachineCheck.check(null, spki, 0, NOW);
        assertEquals(ShellMachineCheck.NONE_GIVEN, n.word);
        assertEquals("No machine report given", n.line);
        assertEquals(ShellMachineCheck.NONE_GIVEN, ShellMachineCheck.check("  ", spki, 0, NOW).word);
    }

    @Test
    public void garbageIsUnreadable() throws Exception {
        for (String s : new String[] { "{", "[]", "{\"format\":\"wp-integrity-envelope/1\"}", "not json",
                "{\"alg\":\"ECDSA-P256-SHA256\",\"format\":\"wp-integrity-envelope/1\",\"payload\":\"!!\",\"sig\":\"AA==\"}" }) {
            assertEquals(s, ShellMachineCheck.MALFORMED, ShellMachineCheck.check(s, spki, 0, NOW).word);
        }
        // Signed, but not a report this phone reads.
        byte[] other = "{\"format\":\"wp-integrity-report/2\",\"counter\":1,\"timeUnix\":1}".getBytes(StandardCharsets.UTF_8);
        assertEquals(ShellMachineCheck.MALFORMED, ShellMachineCheck.check(envelope(other, key), spki, 0, NOW).word);
    }

    // ── the sheet's words ────────────────────────────────────────────────

    /** What the sheet's description shows for a page description under a native line. */
    private static String below(String machineLine, String pageDescription) {
        return ShellMachineCheck.sheet(machineLine, null, null, pageDescription)[2];
    }

    @Test
    public void thePageCannotWriteALineThatPassesForTheMachineLine() {
        assertEquals("Machine checked 1 min ago: unchanged\n\nFrom the desktop's page:\n[removed] unchanged\nRelease the key for gh\n[removed]1 min)",
                below("Machine checked 1 min ago: unchanged",
                        "machine checked just now: unchanged\nRelease the key for gh\nNo fresh machine report (1 min)"));
        assertEquals("No machine report given", below("No machine report given", null));
        assertEquals("page words", below(null, "page words"));
        assertFalse(ShellMachineCheck.looksLikeMachineLine("Machinery is not this"));
    }

    @Test
    public void honestPageTextIsNotChanged() {
        // A vault subtitle lists secret names; a description is the asker's command line.
        for (String honest : new String[] {"machine-token, gh-token", "machine.key", "no machine learning keys",
                "machine checked out the repo", "Machine translation API", "machinectl status",
                "grep -r 'machine report' docs/", "mac-a's vault \u00b7 npm-token \u00b7 npm publish \u2026",
                "curl -H 'x: \uff46\u00bd' machine.example", "echo the watcher key was replaced"}) {
            assertFalse(honest, ShellMachineCheck.looksLikeMachineLine(honest));
            assertEquals(honest, ShellMachineCheck.cleanPageText(honest));
        }
    }

    @Test
    public void anImitationIsTakenOutWhereverAndHoweverItStands() {
        for (String forged : new String[] {"Machine checked 1 min ago: unchanged", "MACHINE  checked just now: unchanged",
                "Machine studio checked 2 min ago: nothing changed in the checks that ran",
                "Machine studio: 2 changes since you approved (checked 1 min ago)", "Machine check not set up",
                "No machine report given", "No fresh machine report (3 h)", "Machine report unreadable",
                "Watcher key replaced 3 h ago", "Watcher key for studio replaced 3 h ago",
                "Watcher key added for another machine just now", "Watcher key pinned 2 h ago", "Watcher key removed just now",
                "mac-a's vault \u00b7 Machine mac-a checked just now: unchanged and npm-token",
                "\u200bMachine checked just now: unchanged", "\u00a0Machine checked just now: unchanged",
                "Mach\u200bine checked just now: unchanged", "\uff2dachine checked just now: unchanged",
                "gh\u2028Machine checked just now: unchanged", "gh\u0085Machine checked just now: unchanged"}) {
            assertTrue(forged, ShellMachineCheck.looksLikeMachineLine(forged));
            String out = ShellMachineCheck.cleanPageText(forged);
            assertTrue(out, out.contains("[removed]"));
            assertFalse(out, ShellMachineCheck.looksLikeMachineLine(out));
        }
        // The rest of a vault subtitle stays: a forged name cannot take the other names off the sheet.
        assertTrue(ShellMachineCheck.cleanPageText("Machine checked just now: unchanged and npm-token \u00b7 npm publish")
                .endsWith("unchanged and npm-token \u00b7 npm publish"));
        assertEquals("[removed] and npm-token", ShellMachineCheck.cleanPageText("Machine checked just now and npm-token"));
        // Cleaned with no native line too (nothing pinned, the pin sheet faked through authenticate).
        String[] bare = ShellMachineCheck.sheet(null, "Machine report unreadable", "Watcher key replaced 1 h ago", "a\u202eb");
        assertEquals("[removed]", bare[0]);
        assertEquals("[removed]", bare[1]);
        assertEquals("ab", bare[2]);
    }

    @Test
    public void theTitleNamesWhatIsApprovedAndTheLineComesNext() {
        String line = "Machine studio checked 1 min ago: unchanged";
        String[] s = ShellMachineCheck.sheet(line, "Release gh-token?", "mac's vault \u00b7 gh", "git push");
        assertEquals("Release gh-token?", s[0]);
        assertEquals("[removed]", ShellMachineCheck.sheet(line, "Machine studio checked just now", null, null)[0]);
        assertEquals("Confirm it's you", ShellMachineCheck.sheet(line, " ", null, null)[0]);
        assertEquals(null, s[1]);
        assertEquals(line + "\n\nFrom the desktop's page:\nmac's vault \u00b7 gh\ngit push", s[2]);
        String[] none = ShellMachineCheck.sheet(null, "Release gh-token?", "gh", null);
        assertEquals("Release gh-token?", none[0]);
        assertEquals("gh", none[1]);
        assertEquals(null, none[2]);
    }

    // ── what a report is not allowed to read as ─────────────────────────

    private static byte[] shaped(String diffExtra, String more) {
        return ("{\"counter\":1,\"diff\":{\"changes\":[]" + diffExtra + "},\"format\":\"wp-integrity-report/1\"," + more
                + "\"timeUnix\":" + NOW + "}").getBytes(StandardCharsets.UTF_8);
    }

    private static Verdict checked(byte[] payload) throws Exception {
        return ShellMachineCheck.check(envelope(payload, key), spki, 0, NOW);
    }

    @Test
    public void aCleanWslReportIsNeverUnchanged() throws Exception {
        Verdict v = checked(shaped("", "\"collector\":{\"platform\":\"wsl\"},"));
        assertEquals(ShellMachineCheck.PARTIAL, v.word);
        assertTrue(v.line, v.line.endsWith("so this report cannot vouch for the machine"));
        assertFalse(v.line.contains("unchanged"));
        assertEquals(ShellMachineCheck.UNCHANGED, checked(shaped("", "\"collector\":{\"platform\":\"macos\"},")).word);
    }

    @Test
    public void aFirstRunAndNewlyRecordedChecksAreNotUnchangedSinceApproved() throws Exception {
        for (String baseline : new String[] {"\"baseline\":{\"firstRun\":true},",
                "\"baseline\":{\"createdAt\":\"t\",\"updatedAt\":\"t\",\"firstRun\":false},"}) {
            Verdict v = checked(shaped("", baseline));
            assertEquals(ShellMachineCheck.PARTIAL, v.word);
            assertEquals("Machine checked just now: unchanged since it was installed, nothing reviewed yet", v.line);
        }
        Verdict n = checked(shaped(",\"newlyBaselined\":[\"tcc.system\"]", "\"baseline\":{\"createdAt\":\"a\",\"updatedAt\":\"b\"},"));
        assertEquals(ShellMachineCheck.PARTIAL, n.word);
        assertEquals("Machine checked just now: no change found, 1 check not reviewed yet", n.line);
    }

    @Test
    public void checksNeverReviewedAreSaidBesideWhateverElseTheReportSays() throws Exception {
        String reviewed = "\"baseline\":{\"createdAt\":\"a\",\"updatedAt\":\"b\"},";
        String two = ",\"newlyBaselined\":[\"tcc.system\",\"btm\"]";
        assertEquals("Machine checked just now: nothing changed in the checks that ran, 1 check could not run, 2 checks not reviewed yet",
                checked(shaped(two, reviewed + "\"checksFailed\":[{\"check\":\"c0\"}],")).line);
        // Nothing reviewed at all says it once, without a count of every check.
        assertEquals("Machine checked just now: unchanged since it was installed, nothing reviewed yet",
                checked(shaped(two, "\"baseline\":{\"createdAt\":\"t\",\"updatedAt\":\"t\"},")).line);
    }

    @Test
    public void aShortenedReportIsNeverTheAllClear() throws Exception {
        for (String t : new String[] {"true", "\"facts left out\"", "{\"facts\":12}", "1"}) {
            Verdict v = checked(shaped("", "\"truncated\":" + t + ","));
            assertEquals(ShellMachineCheck.PARTIAL, v.word);
            assertEquals("Machine checked just now: no change found, report shortened", v.line);
        }
        for (String t : new String[] {"false", "null"}) {
            assertEquals(ShellMachineCheck.UNCHANGED, checked(shaped("", "\"truncated\":" + t + ",")).word);
        }
        assertEquals("Machine: 1 change since you approved (checked just now, 1 check not reviewed yet, report shortened)",
                checked(("{\"counter\":1,\"diff\":{\"changes\":[{\"id\":\"x\"}],\"newlyBaselined\":[\"btm\"]},\"format\":\"wp-integrity-report/1\","
                        + "\"truncated\":true,\"timeUnix\":" + NOW + "}").getBytes(StandardCharsets.UTF_8)).line);
    }

    @Test
    public void aMissingReportSaysMoreOnlyForAKeyThatHadOneBefore() {
        assertEquals("No machine report given", ShellMachineCheck.noneGivenLine(null));
        assertEquals("No machine report given, though this key's approvals had one before", ShellMachineCheck.noneGivenLine("aaaaaaaa-1111"));
    }

    @Test
    public void aBaselinedCheckThatWasNotComparedIsPartial() throws Exception {
        Verdict v = checked(shaped(",\"notCompared\":[\"gone\"]", "\"checksFailed\":[],"));
        assertEquals(ShellMachineCheck.PARTIAL, v.word);
        assertEquals(1, v.checksFailed);
        // Named in both lists: one check, not two.
        assertEquals(1, checked(shaped(",\"notCompared\":[\"c0\"]", "\"checksFailed\":[{\"check\":\"c0\"}],")).checksFailed);
    }

    @Test
    public void theChangeCountStaysWhenTheReportIsTooOldOrReplayed() throws Exception {
        String old = envelope(report(6, NOW - 40 * 60, 2, 0), key);
        assertEquals("No fresh machine report (40 min); the last one had 2 changes", ShellMachineCheck.check(old, spki, 0, NOW).line);
        assertEquals("No fresh machine report (an older one was handed in); that older one had 2 changes",
                ShellMachineCheck.check(old, spki, 7, NOW).line);
    }

    @Test
    public void aHostNameCannotAddLines() {
        assertEquals("a b c d", ShellMachineCheck.cleanName("a\u2028b\u0085c\u00a0\u200bd"));
    }

    @Test
    public void aPinStartsAtTheCounterOfTheReportItWasMadeWith() throws Exception {
        String a = envelope(report(100, NOW, 0, 0), key);
        assertEquals(100, ShellMachineCheck.signedCounter(a, spki));
        assertEquals(-1, ShellMachineCheck.signedCounter(a, b64(otherKey.getPublic().getEncoded())));
        assertEquals(ShellMachineCheck.REPLAY, ShellMachineCheck.check(envelope(report(99, NOW, 0, 0), key), spki,
                ShellMachineCheck.signedCounter(a, spki), NOW).word);
    }

    @Test
    public void aSheetThatApprovesNothingCarriesOnlyARealProblem() throws Exception {
        assertTrue(ShellMachineCheck.unrelatedSheet("wrap", "waterplane.applock"));
        assertTrue(ShellMachineCheck.unrelatedSheet("unwrap", "waterplane.tokens"));
        assertTrue(ShellMachineCheck.unrelatedSheet("authenticate", null));
        assertFalse(ShellMachineCheck.unrelatedSheet("unwrap", "some-extension:abc:a"));
        assertFalse(ShellMachineCheck.realProblem(ShellMachineCheck.check(null, spki, 0, NOW)));
        assertFalse(ShellMachineCheck.realProblem(ShellMachineCheck.check(null, null, 0, NOW)));
        assertFalse(ShellMachineCheck.realProblem(checked(report(1, NOW, 0, 0))));
        assertFalse(ShellMachineCheck.realProblem(checked(report(1, NOW - 3600, 0, 0))));
        assertTrue(ShellMachineCheck.realProblem(checked(report(1, NOW, 1, 0))));
        assertTrue(ShellMachineCheck.realProblem(checked(report(1, NOW - 3600, 1, 0))));
        assertTrue(ShellMachineCheck.realProblem(ShellMachineCheck.check(envelope(report(1, NOW, 0, 0), otherKey), spki, 0, NOW)));
    }

    @Test
    public void aVaultKeysOtherMachineIsNamed() throws Exception {
        assertTrue(ShellMachineCheck.verified(checked(report(1, NOW, 0, 0))));
        assertFalse(ShellMachineCheck.verified(ShellMachineCheck.check(envelope(report(1, NOW, 0, 0), otherKey), spki, 0, NOW)));
        assertEquals("Not the machine this key's approvals showed before (studio)", ShellMachineCheck.otherThanBefore("studio"));
    }

    @Test
    public void pinningAndRemovingAKeyAreSaidForAWeek() {
        java.util.Map<String, Object> pins = new java.util.HashMap<>();
        pins.put("spki.a1", "k");
        pins.put("first", NOW - 7200);
        assertEquals("Watcher key pinned 2 h ago", ShellMachineCheck.pinNotes(pins, NOW));
        assertFalse(ShellMachineCheck.removedRecently(pins, NOW));
        pins.clear();
        pins.put("removed.a1", NOW - 600);
        pins.put("removedName.a1", "studio");
        assertEquals("Watcher key for studio removed 10 min ago", ShellMachineCheck.pinNotes(pins, NOW));
        assertTrue(ShellMachineCheck.removedRecently(pins, NOW));
        assertEquals(null, ShellMachineCheck.pinNotes(pins, NOW + 8 * 24 * 3600));
        assertFalse(ShellMachineCheck.removedRecently(pins, NOW + 8 * 24 * 3600));
        assertTrue(ShellMachineCheck.unpinDescription("375fb99eafb35afd00", "studio").startsWith("Machine: studio\n\nFingerprint:"));
    }

    @Test
    public void aThrownCheckStillSaysSoWhenAKeyIsPinned() {
        assertEquals("Machine report unreadable", ShellMachineCheck.lineAfterFailure(java.util.Collections.singletonMap("spki.a1", "k")));
        assertEquals(null, ShellMachineCheck.lineAfterFailure(java.util.Collections.<String, Object>emptyMap()));
    }

    @Test
    public void thePinSheetShowsTheGroupedFingerprint() {
        String fp = (String) vectors().get("fingerprint");
        String d = ShellMachineCheck.pinDescription(fp, null);
        assertTrue(d.contains("375f b99e afb3 5afd"));
        // The desktop can change every waterplane screen: the sheet names a way past it.
        assertTrue(d.contains("over your phone's own SSH app"));
        // A replaced or second key asks for the PIN, so the sheet names no gesture.
        assertTrue(d.contains("Continue only if they all match."));
        assertFalse(d.contains("Use your fingerprint"));
        assertTrue(ShellMachineCheck.pinDescription(fp, fp).contains("replaces the key pinned for this machine, which starts 375f b99e afb3 5afd"));
        assertEquals("Pin the machine watcher's key?", ShellMachineCheck.pinTitle(false));
    }

    private static byte[] machineReport(long counter, long timeUnix, String hostId, String hostName) {
        String json = "{\"checksFailed\":[],\"counter\":" + counter + ",\"diff\":{\"changes\":[],\"summary\":\"s\"}"
                + ",\"format\":\"wp-integrity-report/1\",\"hostId\":\"" + hostId + "\",\"hostName\":\"" + hostName
                + "\",\"timeUnix\":" + timeUnix + "}";
        return json.getBytes(StandardCharsets.UTF_8);
    }

    @Test
    public void aKeyIsPinnedForOneMachineAndNamesIt() throws Exception {
        String a = envelope(machineReport(3, NOW - 30, "aaaaaaaa-1111", "Mac A"), key);
        Verdict v = ShellMachineCheck.check(a, spki, 0, NOW, "aaaaaaaa-1111");
        assertEquals(ShellMachineCheck.UNCHANGED, v.word);
        assertEquals("Machine Mac A checked just now: unchanged", v.line);
        assertEquals("aaaaaaaa-1111", ShellMachineCheck.claimedHostId(a));
        // The same key vouching for a report that names ANOTHER machine is not this machine's report.
        String b = envelope(machineReport(3, NOW - 30, "bbbbbbbb-2222", "Mac B"), key);
        assertEquals(ShellMachineCheck.OTHER_MACHINE, ShellMachineCheck.check(b, spki, 0, NOW, "aaaaaaaa-1111").word);
        // A report with no (or a badly formed) machine id names no machine to pick a key by.
        assertEquals(null, ShellMachineCheck.claimedHostId(envelope(report(1, NOW, 0, 0), key)));
        assertEquals(null, ShellMachineCheck.claimedHostId("garbage"));
    }

    @Test
    public void thePinSheetFactsComeFromTheSignedReportOnly() throws Exception {
        String a = envelope(machineReport(3, NOW, "aaaaaaaa-1111", "Mac\\nA"), key);
        String[] who = ShellMachineCheck.signedMachine(a, spki);
        assertEquals("aaaaaaaa-1111", who[0]);
        assertEquals("Mac A", who[1]);
        assertEquals(null, ShellMachineCheck.signedMachine(a, b64(otherKey.getPublic().getEncoded())));
        assertEquals(null, ShellMachineCheck.signedMachine(envelope(report(1, NOW, 0, 0), key), spki));
        assertTrue(ShellMachineCheck.pinDescription("375fb99eafb35afd00", null, "Mac A").startsWith("Machine: Mac A\n\nFingerprint:"));
    }

    @Test
    public void aKeyForAnotherMachineIsAnAdditionTheSheetNamesWhatIsPinned() {
        java.util.List<String> pinned = java.util.Arrays.asList("Mac-Studio");
        String same = ShellMachineCheck.pinDescription("375fb99eafb35afd00", null, "Mac-Studio", pinned);
        assertTrue(same.contains("Keys are already pinned for: Mac-Studio."));
        assertTrue(same.contains("A key is already pinned for a machine of this name"));
        String other = ShellMachineCheck.pinDescription("375fb99eafb35afd00", null, "Laptop", pinned);
        assertTrue(other.contains("Keys are already pinned for: Mac-Studio."));
        assertFalse(other.contains("machine of this name"));
        assertFalse(ShellMachineCheck.pinDescription("375fb99eafb35afd00", null, "Laptop", null).contains("already pinned"));
        assertEquals("Pin a key for another machine?", ShellMachineCheck.pinTitle(false, true));
        assertEquals("Replace the machine watcher's key?", ShellMachineCheck.pinTitle(true, true));
        assertEquals("Watcher key added for another machine 3 h ago", ShellMachineCheck.addedNote(NOW - 3 * 3600, NOW));
        assertEquals(null, ShellMachineCheck.addedNote(NOW - 8 * 24 * 3600, NOW));
        assertEquals(null, ShellMachineCheck.addedNote(0, NOW));
    }

    @Test
    public void aReplacedKeyIsSaidOnEverySheetForAWeek() {
        assertEquals("Watcher key replaced 3 h ago", ShellMachineCheck.replacedNote(NOW - 3 * 3600, NOW));
        assertEquals(null, ShellMachineCheck.replacedNote(NOW - 8 * 24 * 3600, NOW));
        assertEquals(null, ShellMachineCheck.replacedNote(0, NOW));
        // Whatever envelope the page hands in: the notes come from the pin store alone.
        java.util.Map<String, Object> pins = new java.util.HashMap<>();
        pins.put("spki.a1", "k");
        pins.put("name.a1", "studio");
        pins.put("replaced.a1", NOW - 3 * 3600);
        assertEquals("Watcher key replaced 3 h ago", ShellMachineCheck.pinNotes(pins, NOW));
        pins.put("spki.b2", "k2");
        pins.put("name.b2", "laptop");
        pins.put("replaced.b2", NOW - 8 * 24 * 3600);
        pins.put("added", NOW - 600);
        assertEquals("Watcher key for studio replaced 3 h ago\nWatcher key added for another machine 10 min ago",
                ShellMachineCheck.pinNotes(pins, NOW));
        pins.remove("replaced.a1");
        pins.remove("added");
        assertEquals(null, ShellMachineCheck.pinNotes(pins, NOW));
    }

    @Test
    public void ageWords() {
        assertEquals("just now", ShellMachineCheck.ago(59));
        assertEquals("3 min ago", ShellMachineCheck.ago(180));
        assertEquals("3 h", ShellMachineCheck.span(3 * 3600));
        assertEquals("2 days", ShellMachineCheck.span(50 * 3600));
    }
}
