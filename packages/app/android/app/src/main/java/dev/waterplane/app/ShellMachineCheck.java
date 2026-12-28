package dev.waterplane.app;

import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.PublicKey;
import java.security.Signature;
import java.text.Normalizer;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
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

    /** The age wording of the native lines ({@link #ago}), as a pattern. */
    private static final String WHEN = "(?:just\\s+now|\\d+\\s*(?:min|h|days?)\\b(?:\\s+ago)?)";

    /**
     * Words in page text that could pass for one of the native lines (see {@link #check} and the notes),
     * wherever they stand in a line. Each form needs the shape only a verdict has (an age, a count), so that
     * a secret called "machine-token" or a command line about "machine reports" stays as written. The
     * position and the label in {@link #sheet} are what separates page words from the native line; this
     * list only takes out the plain copies.
     */
    private static final Pattern LOOKS_LIKE_MACHINE_LINE = Pattern.compile(
            "\\bmachine\\s+check\\s+not\\s+set\\s+up\\b"
                    + "|\\bno\\s+(?:fresh\\s+)?machine\\s+report(?:\\s+given\\b|\\s+from\\b|\\s*\\()"
                    + "|\\bmachine\\s+report\\s+(?:unreadable|not\\s+signed|is\\s+from|from\\s+a\\s+machine)\\b"
                    + "|\\bmachine\\b[^\\n:]{0,80}?\\bchecked\\s+" + WHEN + "(?:[^\\n:\\u00b7]{0,30}:)?"
                    + "|\\bmachine\\b[^\\n]{0,80}?:\\s*(?:\\d+\\s+changes?|unchanged)\\s+since\\b"
                    + "|\\bwatcher\\s+key\\s+(?:for\\s[^\\n]{1,40}?\\s)?(?:replaced|added|pinned|removed)\\s+"
                    + "(?:for\\s+another\\s+machine\\s+)?" + WHEN,
            Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);

    /** What stands where page text imitated a native line. */
    static final String REMOVED = "[removed]";

    /** The sheet's title whenever a native line is drawn, and when the page gave none. */
    static final String PLAIN_TITLE = "Confirm it's you";

    /** Heads the page's words when a native line stands above them. */
    static final String PAGE_LABEL = "From the desktop's page:";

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
        int checksFailed = notRunCount(report);
        if (changes < 0) return malformed();
        long age = nowUnix - time;
        // A count stays in the warning when the report itself is too old to speak for now.
        String n = changes + (changes == 1 ? " change" : " changes");
        String had = changes == 0 ? "" : "; the last one had " + n;
        String from = who.isEmpty() ? "" : " from" + who;

        if (counter < highest) {
            return new Verdict(REPLAY, "No fresh machine report" + from + " (an older one was handed in)"
                    + (changes == 0 ? "" : "; that older one had " + n), counter, age, changes, checksFailed, false);
        }
        boolean advances = counter > highest;
        if (age < -FUTURE_SLACK_SECONDS) {
            return new Verdict(STALE, "No fresh machine report" + from + " (dated ahead of this phone's clock)" + had,
                    counter, age, changes, checksFailed, advances);
        }
        if (age > FRESH_SECONDS) {
            return new Verdict(STALE, "No fresh machine report" + from + " (" + span(age) + ")" + had,
                    counter, age, changes, checksFailed, advances);
        }
        String when = ago(age);
        String notRun = checksFailed == 0 ? "" : ", " + checksFailed + (checksFailed == 1 ? " check" : " checks") + " could not run";
        // Until something is accepted or recorded later, the baseline is what was there at install.
        boolean unreviewed = unreviewed(report.get("baseline"));
        int newly = sizeOf(report.get("diff"), "newlyBaselined");
        // Named in every report until the person accepts them on the machine.
        String recorded = newly == 0 ? "" : ", " + newly + (newly == 1 ? " check" : " checks") + " not reviewed yet";
        String cut = shortened(report.get("truncated")) ? ", report shortened" : "";
        if (changes > 0) {
            return new Verdict(CHANGED, "Machine" + who + ": " + n + (unreviewed ? " since it was installed" : " since you approved")
                    + " (checked " + when + notRun + recorded + cut + ")", counter, age, changes, checksFailed, advances);
        }
        String word = PARTIAL;
        String line;
        Object collector = report.get("collector");
        if (collector instanceof Map && "wsl".equals(((Map<?, ?>) collector).get("platform"))) {
            line = "Machine" + who + " checked " + when + ", but on WSL any Windows process can become root, so this report cannot vouch for the machine" + notRun + cut;
        } else if (unreviewed) {
            line = "Machine" + who + " checked " + when + ": unchanged since it was installed, nothing reviewed yet" + notRun + cut;
        } else if (checksFailed > 0) {
            line = "Machine" + who + " checked " + when + ": nothing changed in the checks that ran" + notRun + recorded + cut;
        } else if (newly > 0 || !cut.isEmpty()) {
            line = "Machine" + who + " checked " + when + ": no change found" + recorded + cut;
        } else {
            word = UNCHANGED;
            line = "Machine" + who + " checked " + when + ": unchanged";
        }
        return new Verdict(word, line, counter, age, changes, checksFailed, advances);
    }

    /** A first run, or a baseline nothing was ever added to or accepted into. */
    private static boolean unreviewed(Object baseline) {
        if (!(baseline instanceof Map)) return false;
        Map<?, ?> b = (Map<?, ?>) baseline;
        if (Boolean.TRUE.equals(b.get("firstRun"))) return true;
        Object created = b.get("createdAt");
        return created instanceof String && !((String) created).isEmpty() && created.equals(b.get("updatedAt"));
    }

    /** The report's top-level {@code truncated}: the watcher left something out. Its words are not drawn here. */
    private static boolean shortened(Object truncated) {
        return truncated != null && !Boolean.FALSE.equals(truncated);
    }

    private static int sizeOf(Object map, String key) {
        Object v = map instanceof Map ? ((Map<?, ?>) map).get(key) : null;
        return v instanceof List ? ((List<?>) v).size() : 0;
    }

    /** Checks that said nothing this time: {@code checksFailed}, plus baselined ones only {@code diff.notCompared} names. */
    private static int notRunCount(Map<?, ?> report) {
        Object f = report.get("checksFailed");
        List<?> failed = f instanceof List ? (List<?>) f : java.util.Collections.emptyList();
        java.util.HashSet<Object> named = new java.util.HashSet<>();
        for (Object o : failed) if (o instanceof Map) named.add(((Map<?, ?>) o).get("check"));
        int n = failed.size();
        Object diff = report.get("diff");
        Object nc = diff instanceof Map ? ((Map<?, ?>) diff).get("notCompared") : null;
        if (nc instanceof List) for (Object o : (List<?>) nc) if (named.add(o)) n++;
        return n;
    }

    /** The counter of a report SIGNED by {@code spki}; -1 when the signature or shape fails. What a pin starts from. */
    static long signedCounter(String envelope, String spki) {
        Verdict v = check(envelope, spki, 0, 0);
        return v.counter;
    }

    /**
     * A sheet that approves nothing on a desktop: the app lock, the sealed sign-ins, and the keyless
     * {@code authenticate}. It carries the machine line only for a {@link #realProblem}.
     */
    static boolean unrelatedSheet(String method, String alias) {
        return "authenticate".equals(method) || alias == null || alias.endsWith(".applock") || alias.endsWith(".tokens");
    }

    /** Something a handed-in report says is wrong: not "none given", not "not set up", not a partial reading. */
    static boolean realProblem(Verdict v) {
        return v.changes > 0 || CHANGED.equals(v.word) || BAD_SIGNATURE.equals(v.word)
                || REPLAY.equals(v.word) || MALFORMED.equals(v.word);
    }

    /** True for the words that only follow a good signature from the key pinned for the named machine. */
    static boolean verified(Verdict v) {
        return CHANGED.equals(v.word) || UNCHANGED.equals(v.word) || PARTIAL.equals(v.word)
                || STALE.equals(v.word) || REPLAY.equals(v.word);
    }

    /**
     * "No machine report given", and more when this key's sheets carried a verified report before: that
     * desktop has a watcher, so a missing report is held back or lost. A key that never had one gets no softer
     * words, for its desktop may be hiding the report.
     */
    static String noneGivenLine(String hadBefore) {
        String line = "No machine report given";
        return hadBefore == null ? line : line + ", though this key's approvals had one before";
    }

    /** Said when a key's sheet carries another machine's report than its first one did. */
    static String otherThanBefore(String nameBefore) {
        String n = nameBefore == null || nameBefore.isEmpty() ? "another machine" : nameBefore;
        return "Not the machine this key's approvals showed before (" + n + ")";
    }

    /** A host name fit for a sheet: printable, one line, short; null when nothing is left. */
    static String cleanName(Object v) {
        if (!(v instanceof String)) return null;
        String t = ((String) v).replaceAll("[\\p{C}\\p{Z}]", " ").trim().replaceAll(" +", " ");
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
        Object first = pins.get("first");
        if (first instanceof Long && recent((Long) first, nowUnix)) {
            out.append(out.length() > 0 ? "\n" : "").append("Watcher key pinned ").append(ago(nowUnix - (Long) first));
        }
        for (String k : new java.util.TreeSet<>(pins.keySet())) {
            if (!k.startsWith("removed.")) continue;
            Object at = pins.get(k);
            if (!(at instanceof Long) || !recent((Long) at, nowUnix)) continue;
            Object name = pins.get("removedName." + k.substring("removed.".length()));
            String of = name instanceof String && !((String) name).isEmpty() ? " for " + name : "";
            out.append(out.length() > 0 ? "\n" : "").append("Watcher key").append(of).append(" removed ").append(ago(nowUnix - (Long) at));
        }
        return out.length() == 0 ? null : out.toString();
    }

    /** Within the week a pin change is spoken of. */
    private static boolean recent(long atUnix, long nowUnix) {
        long age = nowUnix - atUnix;
        return atUnix > 0 && age >= 0 && age <= REPLACED_NOTE_SECONDS;
    }

    /** A pinned key was removed within the last week: the next pin is not an everyday first one. */
    static boolean removedRecently(Map<String, ?> pins, long nowUnix) {
        for (Map.Entry<String, ?> e : pins.entrySet()) {
            if (e.getKey().startsWith("removed.") && e.getValue() instanceof Long && recent((Long) e.getValue(), nowUnix)) return true;
        }
        return false;
    }

    /** The line that follows every sheet for some days after a key was pinned for ANOTHER machine; null when none applies. */
    static String addedNote(long addedAtUnix, long nowUnix) {
        if (addedAtUnix <= 0) return null;
        long age = nowUnix - addedAtUnix;
        if (age < 0 || age > REPLACED_NOTE_SECONDS) return null;
        return "Watcher key added for another machine " + ago(age);
    }

    static final String UNPIN_TITLE = "Remove the machine watcher's key?";

    static String unpinDescription(String fingerprintHex, String machineName) {
        return (machineName == null || machineName.isEmpty() ? "" : "Machine: " + machineName + "\n\n")
                + "Fingerprint:\n" + ShellBundleVerify.grouped(fingerprintHex)
                + "\n\nThis phone will no longer check this machine's reports. Use your PIN only if you asked for this.";
    }

    /** The line when reading the report threw: with a pin, a sheet never goes out without one. */
    static String lineAfterFailure(Map<String, ?> pins) {
        for (String k : pins.keySet()) if (k.startsWith("spki.")) return malformed().line;
        return null;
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

    /** Line breaks and invisible format characters out, so what is matched is what is seen. */
    private static String visible(String text) {
        return text.replaceAll("\\p{Cf}", "");
    }

    private static String compatible(String line) {
        return Normalizer.normalize(line, Normalizer.Form.NFKC);
    }

    /** True for page text that a person could take for a native line. */
    static boolean looksLikeMachineLine(String line) {
        return line != null && LOOKS_LIKE_MACHINE_LINE.matcher(compatible(visible(line))).find();
    }

    /**
     * Page text fit for a sheet: format characters dropped, and in each line that imitates a native one
     * the imitating words replaced by {@link #REMOVED}. The rest of such a line stays, so naming a secret
     * after a verdict cannot take the other names off the sheet. Other text is left as it was. Null stays null.
     */
    static String cleanPageText(String text) {
        if (text == null) return null;
        StringBuilder out = new StringBuilder();
        String[] lines = visible(text).split("\\R", -1);
        for (int i = 0; i < lines.length; i++) {
            String l = lines[i];
            Matcher m = LOOKS_LIKE_MACHINE_LINE.matcher(compatible(l));
            if (m.find()) l = m.replaceAll(Matcher.quoteReplacement(REMOVED));
            if (i > 0) out.append('\n');
            out.append(l);
        }
        return out.toString().trim();
    }

    /**
     * What the sheet shows, as {title, subtitle, description}. The title is the page's, cleaned: it names
     * what the person is approving, and a sheet without that would be approved unread. With a native line,
     * that line opens the description and every other page word follows under {@link #PAGE_LABEL}. The line
     * is not the subtitle, which Android cuts to one line. Without one, the page's three fields, cleaned.
     */
    static String[] sheet(String machineLine, String title, String subtitle, String description) {
        String t = cleanPageText(title);
        if (t != null) t = t.replaceAll("\\s*\\n\\s*", " ");
        if (t != null && t.isEmpty()) t = null;
        String s = cleanPageText(subtitle);
        String d = cleanPageText(description);
        if (t == null) t = PLAIN_TITLE;
        if (machineLine == null) return new String[] {t, s, d};
        StringBuilder page = new StringBuilder();
        for (String part : new String[] {s, d}) {
            if (part != null && !part.isEmpty()) page.append('\n').append(part);
        }
        String body = page.length() == 0 ? machineLine : machineLine + "\n\n" + PAGE_LABEL + page;
        return new String[] {t, null, body};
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
        d.append("Compare every group with what the machine shows over your phone's own SSH app, signed in as its admin account, not with a waterplane screen. ");
        d.append("Continue only if they all match.");
        if (replacingHex != null) {
            d.append("\n\nThis replaces the key pinned for this machine, which starts ")
                    .append(ShellBundleVerify.grouped(replacingHex.substring(0, Math.min(16, replacingHex.length()))))
                    .append(".");
        } else if (pinnedNames != null && !pinnedNames.isEmpty()) {
            d.append("\n\nKeys are already pinned for: ").append(String.join(", ", pinnedNames)).append(". This one is for another machine.");
            if (machineName != null && pinnedNames.contains(machineName)) {
                d.append(" A key is already pinned for a machine of this name: pin this only if you set up a second machine with the same name, or reinstalled the watcher (then remove the old key).");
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
