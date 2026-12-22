package dev.waterplane.app;

import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.PublicKey;
import java.security.Signature;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * A signed report about the desktop, checked in native code. A program of the
 * person's own on the desktop writes and signs it, and a plugin relays it; the
 * shell reads only the envelope's format and the key pinned for that machine.
 *
 * <p>Why native: the phone's JavaScript is served over the air by the desktop
 * this report is about. A compromised desktop can ship JS that says "machine
 * clean"; it cannot change this class, and the verdict it computes is drawn
 * inside the system's fingerprint sheet, which JS cannot draw.
 *
 * <p>Pure: no Android here, so the JVM unit tests run every rule. The key it
 * verifies against is the one the plugin pinned behind a fingerprint, never one
 * named in the report. The signature covers exactly the decoded payload bytes;
 * nothing is re-serialised. Base64 and JSON are {@link ShellBundleVerify}'s
 * strict readers (minSdk 24: no {@code java.util.Base64}, and
 * {@code org.json} is a stub on the JVM).
 *
 * <p>A verdict is a line, never a block ("nothing applies itself"): nothing
 * here refuses an approval.
 */
final class ShellMachineCheck {
    private ShellMachineCheck() {}

    /** A report older than this is "no fresh report": the watcher runs every 5 min. */
    static final long FRESH_SECONDS = 15 * 60;
    /** A report dated further ahead of the phone's clock than this is not fresh either. */
    static final long FUTURE_SLACK_SECONDS = 5 * 60;
    /** Larger than any real envelope (a few hundred kB); bounds the work done before the signature. */
    static final int ENVELOPE_MAX = 4 * 1024 * 1024;

    // The verdict words: the contract with web/src/nativeKeystore.ts.
    static final String UNPINNED = "unpinned";
    static final String NONE_GIVEN = "noneGiven";
    static final String MALFORMED = "malformed";
    static final String BAD_SIGNATURE = "badSignature";
    static final String REPLAY = "replay";
    static final String STALE = "stale";
    static final String CHANGED = "changed";
    static final String UNCHANGED = "unchanged";
    /** Nothing changed in the checks that ran, but some checks could not run: never the all-clear word. */
    static final String PARTIAL = "partial";
    /** A signed report from a machine whose key was never pinned (another desktop's watcher). */
    static final String OTHER_MACHINE = "otherMachine";
    /** How long after replacing a pinned key every line says so. */
    static final long REPLACED_NOTE_SECONDS = 7 * 24 * 3600;
    private static final Pattern WATCHER_ID = Pattern.compile("^[A-Za-z0-9-]{8,64}$");

    static final String ENVELOPE_FORMAT = "wp-integrity-envelope/1";
    static final String REPORT_FORMAT = "wp-integrity-report/1";
    static final String ALG = "ECDSA-P256-SHA256";

    /**
     * A JS-written prompt line that could pass for one of the native lines (see {@link #check} and the
     * notes): their exact opening forms, not any line that starts with "machine". A vault subtitle is a
     * list of secret names and a description is the asker's command line, so "machine-token" or "no
     * machine learning keys" are honest words and must stay on the sheet.
     */
    private static final Pattern LOOKS_LIKE_MACHINE_LINE = Pattern.compile(
            "^\\s*(?:machine\\s+check\\s+not\\s+set\\s+up"
                    + "|no\\s+(?:fresh\\s+)?machine\\s+report"
                    + "|machine\\s+report\\b"
                    + "|machine(?:\\s[^\\n:]{0,80})?\\s+checked\\s[^\\n:]*:"
                    + "|machine(?:\\s[^\\n:]{0,80})?:[^\\n]*since\\s+you\\s+approved"
                    + "|watcher\\s+key\\s+(?:replaced|added|for)\\b)",
            Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);

    /** What one envelope says, as words and as numbers. */
    static final class Verdict {
        final String word;
        /** The sentence for the fingerprint sheet. */
        final String line;
        /** The report's counter, or -1 when it was not read. */
        final long counter;
        /** Seconds between the report and the phone's clock, or -1 when not read. */
        final long ageSeconds;
        final int changes;
        final int checksFailed;
        /** True when {@link #counter} is above the highest stored and should be stored. */
        final boolean advances;

        Verdict(String word, String line, long counter, long ageSeconds, int changes, int checksFailed, boolean advances) {
            this.word = word;
            this.line = line;
            this.counter = counter;
            this.ageSeconds = ageSeconds;
            this.changes = changes;
            this.checksFailed = checksFailed;
            this.advances = advances;
        }

        Verdict withLine(String newLine) {
            return new Verdict(word, newLine, counter, ageSeconds, changes, checksFailed, advances);
        }

        static Verdict of(String word, String line) {
            return new Verdict(word, line, -1, -1, 0, 0, false);
        }
    }

    /**
     * Check one envelope.
     *
     * @param envelope    the envelope line as the host relayed it, or null when JS gave none
     * @param pinnedSpki  base64 SPKI DER of the pinned key, or null when none is pinned
     * @param highest     the highest counter this phone has accepted for that key (0 for none)
     * @param nowUnix     the phone's clock, seconds
     */
    static Verdict check(String envelope, String pinnedSpki, long highest, long nowUnix) {
        return check(envelope, pinnedSpki, highest, nowUnix, null);
    }

    /**
     * Like {@link #check(String, String, long, long)}, for the key pinned for ONE machine:
     * {@code expectedHostId} is the watcher id the key was pinned with. A report signed by that key
     * but naming another machine is {@link #OTHER_MACHINE}, and the lines name the machine
     * (the report's own signed {@code hostName}). Null skips both (the key-only check).
     */
    static Verdict check(String envelope, String pinnedSpki, long highest, long nowUnix, String expectedHostId) {
        if (pinnedSpki == null || pinnedSpki.isEmpty()) return Verdict.of(UNPINNED, "Machine check not set up");
        if (envelope == null || envelope.trim().isEmpty()) return Verdict.of(NONE_GIVEN, "No machine report given");
        if (envelope.length() > ENVELOPE_MAX) return malformed();

        Map<?, ?> env;
        try {
            Object top = ShellBundleVerify.readJson(envelope.trim());
            if (!(top instanceof Map)) return malformed();
            env = (Map<?, ?>) top;
        } catch (ShellBundleVerify.Refused e) {
            return malformed();
        }
        if (!ENVELOPE_FORMAT.equals(env.get("format")) || !ALG.equals(env.get("alg"))) return malformed();
        Object p = env.get("payload");
        Object s = env.get("sig");
        if (!(p instanceof String) || !(s instanceof String)) return malformed();
        byte[] payload = ShellBundleVerify.unbase64((String) p);
        byte[] sig = ShellBundleVerify.unbase64((String) s);
        if (payload == null || sig == null) return malformed();

        if (!signatureOk(payload, sig, pinnedSpki)) {
            return Verdict.of(BAD_SIGNATURE, "Machine report not signed by the pinned key");
        }

        // Only now are the bytes the watcher's: read them.
        Map<?, ?> report = readReport(payload);
        if (report == null || !REPORT_FORMAT.equals(report.get("format"))) return malformed();
        long counter = whole(report.get("counter"));
        long time = whole(report.get("timeUnix"));
        if (counter < 0 || time < 0) return malformed();
        String who = "";
        if (expectedHostId != null) {
            if (!expectedHostId.equals(report.get("hostId"))) {
                return Verdict.of(OTHER_MACHINE, "Machine report is from another machine than the one this key was pinned for");
            }
            String name = cleanName(report.get("hostName"));
            if (name != null) who = " " + name;
        }
        int changes = changesIn(report.get("diff"));
        Object failed = report.get("checksFailed");
        int checksFailed = failed instanceof List ? ((List<?>) failed).size() : 0;
        if (changes < 0) return malformed();
        long age = nowUnix - time;

        if (counter < highest) {
            return new Verdict(REPLAY, "No fresh machine report" + (who.isEmpty() ? "" : " from" + who) + " (an older one was handed in)",
                    counter, age, changes, checksFailed, false);
        }
        boolean advances = counter > highest;
        if (age < -FUTURE_SLACK_SECONDS) {
            return new Verdict(STALE, "No fresh machine report" + (who.isEmpty() ? "" : " from" + who) + " (dated ahead of this phone's clock)",
                    counter, age, changes, checksFailed, advances);
        }
        if (age > FRESH_SECONDS) {
            return new Verdict(STALE, "No fresh machine report" + (who.isEmpty() ? "" : " from" + who) + " (" + span(age) + ")",
                    counter, age, changes, checksFailed, advances);
        }
        String when = ago(age);
        String notRun = checksFailed == 0 ? "" : ", " + checksFailed + (checksFailed == 1 ? " check" : " checks") + " could not run";
        if (changes > 0) {
            String n = changes + (changes == 1 ? " change" : " changes");
            return new Verdict(CHANGED, "Machine" + (who.isEmpty() ? "" : who) + ": " + n + " since you approved (checked " + when + notRun + ")",
                    counter, age, changes, checksFailed, advances);
        }
        if (checksFailed > 0) {
            return new Verdict(PARTIAL, "Machine" + who + " checked " + when + ": nothing changed in the checks that ran" + notRun,
                    counter, age, changes, checksFailed, advances);
        }
        return new Verdict(UNCHANGED, "Machine" + who + " checked " + when + ": unchanged" + notRun,
                counter, age, changes, checksFailed, advances);
    }

    /** A host name fit for a sheet: printable, one line, short; null when nothing is left. */
    static String cleanName(Object v) {
        if (!(v instanceof String)) return null;
        String t = ((String) v).replaceAll("[\\p{Cntrl}\\p{Cf}]", " ").trim().replaceAll("\\s+", " ");
        if (t.length() > 32) t = t.substring(0, 32);
        return t.isEmpty() ? null : t;
    }

    /** The watcher id a report CLAIMS, read without checking the signature (to pick which pinned key to check it with). Null when absent or not well formed. */
    static String claimedHostId(String envelope) {
        Map<?, ?> r = unverifiedReport(envelope);
        Object id = r == null ? null : r.get("hostId");
        return id instanceof String && WATCHER_ID.matcher((String) id).matches() ? (String) id : null;
    }

    /** The payload's report with NO signature check: only for choosing a key, never for a verdict. */
    private static Map<?, ?> unverifiedReport(String envelope) {
        if (envelope == null || envelope.length() > ENVELOPE_MAX) return null;
        try {
            Object top = ShellBundleVerify.readJson(envelope.trim());
            if (!(top instanceof Map)) return null;
            Object p = ((Map<?, ?>) top).get("payload");
            if (!(p instanceof String)) return null;
            byte[] payload = ShellBundleVerify.unbase64((String) p);
            return payload == null ? null : readReport(payload);
        } catch (ShellBundleVerify.Refused | RuntimeException e) {
            return null;
        }
    }

    /** The pin sheet's facts, from an envelope SIGNED by {@code spki}: {hostId, hostName}, or null when the signature or shape fails. */
    static String[] signedMachine(String envelope, String spki) {
        if (envelope == null || spki == null || envelope.length() > ENVELOPE_MAX) return null;
        try {
            Object top = ShellBundleVerify.readJson(envelope.trim());
            if (!(top instanceof Map)) return null;
            Map<?, ?> env = (Map<?, ?>) top;
            if (!ENVELOPE_FORMAT.equals(env.get("format")) || !ALG.equals(env.get("alg"))) return null;
            if (!(env.get("payload") instanceof String) || !(env.get("sig") instanceof String)) return null;
            byte[] payload = ShellBundleVerify.unbase64((String) env.get("payload"));
            byte[] sig = ShellBundleVerify.unbase64((String) env.get("sig"));
            if (payload == null || sig == null || !signatureOk(payload, sig, spki)) return null;
            Map<?, ?> report = readReport(payload);
            if (report == null || !REPORT_FORMAT.equals(report.get("format"))) return null;
            Object id = report.get("hostId");
            if (!(id instanceof String) || !WATCHER_ID.matcher((String) id).matches()) return null;
            String name = cleanName(report.get("hostName"));
            return new String[] {(String) id, name == null ? "" : name};
        } catch (ShellBundleVerify.Refused | RuntimeException e) {
            return null;
        }
    }

    /** The line that follows every sheet for some days after a pinned key was replaced; null when none applies. */
    static String replacedNote(long replacedAtUnix, long nowUnix) {
        if (replacedAtUnix <= 0) return null;
        long age = nowUnix - replacedAtUnix;
        if (age < 0 || age > REPLACED_NOTE_SECONDS) return null;
        return "Watcher key replaced " + ago(age);
    }

    /**
     * The notes that follow EVERY sheet for a week after a pin changed, whatever envelope the page hands
     * in (none, an unreadable one, or one naming another machine): the page chooses the envelope, so a
     * note tied to it would be the page's to hide. {@code pins}: the pin store's entries
     * ({@code spki.<id>}, {@code name.<id>}, {@code replaced.<id>}, {@code added}). One line per
     * replaced key, naming its machine when more than one is pinned; then the added note. Null for none.
     */
    static String pinNotes(Map<String, ?> pins, long nowUnix) {
        java.util.TreeSet<String> ids = new java.util.TreeSet<>();
        int pinned = 0;
        for (String k : pins.keySet()) {
            if (k.startsWith("spki.")) pinned++;
            if (k.startsWith("replaced.")) ids.add(k.substring("replaced.".length()));
        }
        StringBuilder out = new StringBuilder();
        for (String id : ids) {
            Object at = pins.get("replaced." + id);
            String note = at instanceof Long ? replacedNote((Long) at, nowUnix) : null;
            if (note == null) continue;
            Object name = pins.get("name." + id);
            if (pinned > 1 && name instanceof String && !((String) name).isEmpty()) {
                note = "Watcher key for " + name + " replaced" + note.substring("Watcher key replaced".length());
            }
            out.append(out.length() > 0 ? "\n" : "").append(note);
        }
        Object added = pins.get("added");
        String a = added instanceof Long ? addedNote((Long) added, nowUnix) : null;
        if (a != null) out.append(out.length() > 0 ? "\n" : "").append(a);
        return out.length() == 0 ? null : out.toString();
    }

    /** The line that follows every sheet for some days after a key was pinned for ANOTHER machine; null when none applies. */
    static String addedNote(long addedAtUnix, long nowUnix) {
        if (addedAtUnix <= 0) return null;
        long age = nowUnix - addedAtUnix;
        if (age < 0 || age > REPLACED_NOTE_SECONDS) return null;
        return "Watcher key added for another machine " + ago(age);
    }

    private static Verdict malformed() {
        return Verdict.of(MALFORMED, "Machine report unreadable");
    }

    /** SHA256withECDSA over exactly {@code payload}; the signature is DER, as the format says. */
    static boolean signatureOk(byte[] payload, byte[] derSig, String spkiBase64) {
        PublicKey key = ShellBundleVerify.publicKey(spkiBase64);
        if (key == null) return false;
        try {
            Signature v = Signature.getInstance("SHA256withECDSA");
            v.initVerify(key);
            v.update(payload);
            return v.verify(derSig);
        } catch (GeneralSecurityException | RuntimeException e) {
            return false;
        }
    }

    /** The decoded payload as a JSON object, or null. Strict UTF-8: a bad byte is not a report. */
    static Map<?, ?> readReport(byte[] payload) {
        try {
            String text = StandardCharsets.UTF_8.newDecoder()
                    .onMalformedInput(CodingErrorAction.REPORT)
                    .onUnmappableCharacter(CodingErrorAction.REPORT)
                    .decode(ByteBuffer.wrap(payload)).toString();
            Object top = ShellBundleVerify.readJson(text);
            return top instanceof Map ? (Map<?, ?>) top : null;
        } catch (CharacterCodingException | ShellBundleVerify.Refused e) {
            return null;
        }
    }

    /** {@code diff.changes}'s length; 0 when there is no diff (a first run); -1 when it is the wrong shape. */
    private static int changesIn(Object diff) {
        if (diff == null) return 0;
        if (!(diff instanceof Map)) return -1;
        Object c = ((Map<?, ?>) diff).get("changes");
        if (c == null) return 0;
        return c instanceof List ? ((List<?>) c).size() : -1;
    }

    private static long whole(Object v) {
        return v instanceof Long && (Long) v >= 0 ? (Long) v : -1;
    }

    /** "just now", "3 min ago", "2 h ago". */
    static String ago(long seconds) {
        if (seconds < 60) return "just now";
        return span(seconds) + " ago";
    }

    /** "40 min", "3 h", "2 days". */
    static String span(long seconds) {
        long min = Math.max(0, seconds) / 60;
        if (min < 120) return min + " min";
        long h = min / 60;
        if (h < 48) return h + " h";
        return (h / 24) + " days";
    }

    /** True for a JS-written line that a person could take for the native machine line. */
    static boolean looksLikeMachineLine(String line) {
        return line != null && LOOKS_LIKE_MACHINE_LINE.matcher(line).find();
    }

    /** {@code text} without the lines that could pass for the machine line; null stays null. */
    static String withoutMachineLines(String text) {
        if (text == null) return null;
        StringBuilder out = new StringBuilder();
        for (String l : text.split("\n", -1)) {
            if (looksLikeMachineLine(l)) continue;
            if (out.length() > 0) out.append('\n');
            out.append(l);
        }
        return out.toString().trim();
    }

    /** The description the sheet shows: the native line first, then what the page wrote. */
    static String description(String machineLine, String pageDescription) {
        if (machineLine == null) return pageDescription;
        String page = withoutMachineLines(pageDescription);
        return page == null || page.isEmpty() ? machineLine : machineLine + "\n\n" + page;
    }

    /** The pin sheet's text: built here, never from the page. */
    static String pinDescription(String fingerprintHex, String replacingHex) {
        return pinDescription(fingerprintHex, replacingHex, null);
    }

    /** {@code machineName}: the signed host name the key belongs to (null: not known). */
    static String pinDescription(String fingerprintHex, String replacingHex, String machineName) {
        return pinDescription(fingerprintHex, replacingHex, machineName, null);
    }

    /**
     * {@code pinnedNames}: the names of the machines that already have a pinned key (null or empty: this is
     * the first pin). The name comes from a report signed by the key being pinned, so it proves nothing:
     * the sheet says what is already pinned, and says so loudest when the new key claims one of those names.
     */
    static String pinDescription(String fingerprintHex, String replacingHex, String machineName, java.util.List<String> pinnedNames) {
        StringBuilder d = new StringBuilder();
        if (machineName != null && !machineName.isEmpty()) d.append("Machine: ").append(machineName).append("\n\n");
        d.append("Fingerprint:\n").append(ShellBundleVerify.grouped(fingerprintHex)).append("\n\n");
        d.append("Compare every group with the copy you kept off the machine (the installer printed it). ");
        d.append("Use your fingerprint only if they all match.");
        if (replacingHex != null) {
            d.append("\n\nThis replaces the key pinned for this machine, which starts ")
                    .append(ShellBundleVerify.grouped(replacingHex.substring(0, Math.min(16, replacingHex.length()))))
                    .append(".");
        } else if (pinnedNames != null && !pinnedNames.isEmpty()) {
            d.append("\n\nKeys are already pinned for: ").append(String.join(", ", pinnedNames)).append(". This one is for another machine.");
            if (machineName != null && pinnedNames.contains(machineName)) {
                d.append(" A key is already pinned for a machine of this name: pin this only if you set up a second machine with the same name.");
            }
        }
        return d.toString();
    }

    static String pinTitle(boolean replacing) {
        return pinTitle(replacing, false);
    }

    /** {@code another}: a key is already pinned for some other machine, so this one is an addition. */
    static String pinTitle(boolean replacing, boolean another) {
        if (replacing) return "Replace the machine watcher's key?";
        return another ? "Pin a key for another machine?" : "Pin the machine watcher's key?";
    }
}
