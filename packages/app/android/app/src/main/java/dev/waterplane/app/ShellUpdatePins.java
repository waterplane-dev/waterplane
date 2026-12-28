package dev.waterplane.app;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;

import dev.waterplane.app.ShellBundleVerify.Manifest;
import dev.waterplane.app.ShellBundleVerify.Refused;

/**
 * Which desktops may update this app, and when a bundle is let through: the
 * decisions of {@link ShellUpdatePlugin}, kept free of Android so they run on
 * the JVM ({@code ShellUpdatePinsTest}). The plugin is the thin shell around
 * them: prefs, a dialog, a rename.
 *
 * **The rule.** A bundle runs as this app and can read the sign-ins of every
 * desktop saved in it, so it is taken only with a valid signature by the key of
 * a desktop a person allowed. While none is allowed nothing is taken, signed or
 * not, and nothing stored earlier is served: a desktop too old to sign leaves
 * the app on the build inside it. {@code ShellUpdatePlugin.swift} holds the same
 * rules with the same codes.
 *
 * **Only the first "Allow" is a tap.** Each later one hands one more desktop the
 * sign-ins of all the others, so it counts only with the phone's owner proven
 * ({@link Ask#owner}). "First" means ever: the stored list is {@code []} once
 * the last key was forgotten and absent only before the first, or forgetting a
 * key would be the way around the fingerprint.
 *
 * **`gen` is a high-water mark per desktop.** Only a person's answer in a native
 * dialog lowers it (a changed key, or forget and pin again). No fallback, revert
 * or new APK does, because none of them call anything here.
 */
final class ShellUpdatePins {
    private ShellUpdatePins() {}

    /** One row of the pin store: this desktop's key and the highest `gen` taken from it. */
    static final class Pin {
        final String hostId;
        final String key;
        final long gen;

        Pin(String hostId, String key, long gen) {
            this.hostId = hostId;
            this.key = key;
            this.gen = gen;
        }
    }

    /** What a {@code pinUpdateKey} call needs from the person. */
    enum Ask {
        /** This desktop's very key is kept already: nothing to ask. */
        ALREADY_PINNED(false),
        /** No desktop was ever allowed here. */
        FIRST_DESKTOP(false),
        ANOTHER_DESKTOP(true),
        KEY_CHANGED(true);

        /** The yes counts only with the phone's owner proven, by fingerprint or screen lock. */
        final boolean owner;

        Ask(boolean owner) {
            this.owner = owner;
        }
    }

    /** {@code signed} and {@code sig} kept beside a verified bundle. */
    static final class Stored {
        final String signed;
        final String sig;

        Stored(String signed, String sig) {
            this.signed = signed;
            this.sig = sig;
        }
    }

    /** Stands in for a store that cannot be read: a pin that matches nothing, so nothing unsigned gets in. */
    private static final String UNREADABLE = "";
    /** One line of a dialog, quotes included. */
    private static final int NAME_MAX = 40;
    /** No script needs more on one letter, and a tower of them is drawn over the lines beside it. */
    private static final int MARKS_MAX = 3;
    /** The dialog puts the name in quotes, so the name has none of its own. */
    private static final String DOUBLE_QUOTES =
            "\"\u00ab\u00bb\u201c\u201d\u201e\u201f\u2033\u2036\u275d\u275e\u301d\u301e\u301f\uff02";
    /** A full host name (253) and a port. */
    private static final int ADDRESS_MAX = 260;

    // ── the store ────────────────────────────────────────────────────────
    static List<Pin> parse(String json) {
        if (json == null || json.isEmpty()) return Collections.emptyList();
        try {
            Object top = ShellBundleVerify.readJson(json);
            if (!(top instanceof List)) return unreadable();
            List<Pin> out = new ArrayList<>();
            for (Object row : (List<?>) top) {
                if (!(row instanceof Map)) return unreadable();
                Map<?, ?> m = (Map<?, ?>) row;
                Object hostId = m.get("hostId");
                Object key = m.get("key");
                Object gen = m.get("gen");
                if (!(hostId instanceof String) || !ShellBundleVerify.goodHostId((String) hostId)
                        || !(key instanceof String) || !(gen instanceof Long) || (Long) gen < 0) {
                    return unreadable();
                }
                out.add(new Pin((String) hostId, (String) key, (Long) gen));
            }
            return out;
        } catch (Refused e) {
            return unreadable();
        }
    }

    private static List<Pin> unreadable() {
        return Collections.singletonList(new Pin(UNREADABLE, UNREADABLE, 0));
    }

    /** Host ids and base64 keys hold nothing JSON would need escaped: the plugin checks both before {@link #accept}. */
    static String serialize(List<Pin> pins) {
        StringBuilder out = new StringBuilder("[");
        for (Pin p : real(pins)) {
            if (out.length() > 1) out.append(',');
            out.append("{\"hostId\":\"").append(p.hostId)
                    .append("\",\"key\":\"").append(p.key)
                    .append("\",\"gen\":").append(p.gen).append('}');
        }
        return out.append(']').toString();
    }

    /** The rows that name a desktop: what {@code info()} reports. */
    static List<Pin> real(List<Pin> pins) {
        List<Pin> out = new ArrayList<>();
        for (Pin p : pins) if (!UNREADABLE.equals(p.hostId)) out.add(p);
        return out;
    }

    /** Over the stored text, not the rows: an emptied list has no rows either, and is not a first time. */
    static Ask ask(String store, String hostId, String key) {
        boolean host = false;
        for (Pin p : parse(store)) {
            if (!p.hostId.equals(hostId)) continue;
            if (p.key.equals(key)) return Ask.ALREADY_PINNED;
            host = true;
        }
        if (host) return Ask.KEY_CHANGED;
        return store == null || store.isEmpty() ? Ask.FIRST_DESKTOP : Ask.ANOTHER_DESKTOP;
    }

    /**
     * The store after a yes: one row for this desktop, its `gen` starting over
     * unless the key is the same. Judged here, at the moment of writing, because
     * page code picks when it asks: a question put before another desktop was
     * allowed must not be the answer to the one that would be put now.
     *
     * @param answered the question the person said yes to
     * @param owner    the phone's owner was proven for it
     * @return the text to store, or null where that yes is not enough
     */
    static String accept(String store, String hostId, String key, Ask answered, boolean owner) {
        Ask now = ask(store, hostId, key);
        if (now == Ask.ALREADY_PINNED) return store;
        if (now != answered || (now.owner && !owner)) return null;
        List<Pin> out = forget(real(parse(store)), hostId);
        out.add(new Pin(hostId, key, 0));
        return serialize(out);
    }

    static List<Pin> forget(List<Pin> pins, String hostId) {
        List<Pin> out = new ArrayList<>();
        for (Pin p : pins) if (!p.hostId.equals(hostId)) out.add(p);
        return out;
    }

    /**
     * Never lowers: a verified `gen` below the mark leaves it where it is.
     *
     * @param judged the rows the bundle was verified against. A key allowed for that desktop
     *               since then is not the one that signed it, and starts at its own 0.
     */
    static List<Pin> raise(List<Pin> pins, List<Pin> judged, String hostId, long gen) {
        List<Pin> out = new ArrayList<>();
        for (Pin p : pins) {
            boolean lift = p.hostId.equals(hostId) && p.gen < gen && holds(judged, hostId, p.key);
            out.add(lift ? new Pin(p.hostId, p.key, gen) : p);
        }
        return out;
    }

    private static boolean holds(List<Pin> pins, String hostId, String key) {
        for (Pin p : pins) if (p.hostId.equals(hostId) && p.key.equals(key)) return true;
        return false;
    }

    static long highWater(List<Pin> pins, String hostId) {
        long gen = 0;
        for (Pin p : pins) if (p.hostId.equals(hostId) && p.gen > gen) gen = p.gen;
        return gen;
    }

    // ── the gate ─────────────────────────────────────────────────────────
    /**
     * {@code finishBundle}'s decision, over a complete `.part` directory.
     *
     * @return the verified manifest, never null
     */
    static Manifest admit(List<Pin> pins, String id, String signed, String sig, File dir) throws Refused {
        if (pins.isEmpty()) throw nobodyAllowed();
        if (signed == null) {
            throw new Refused(ShellBundleVerify.UNSIGNED,
                    "this bundle is not signed and this phone only takes signed updates");
        }
        return verified(pins, id, signed, sig, dir, true);
    }

    private static Refused nobodyAllowed() {
        return new Refused(ShellBundleVerify.PIN_FIRST,
                "this phone takes no update until a desktop was allowed to send one");
    }

    /**
     * {@code stage} and {@code applyNow}: the same check again, over a final
     * directory and the {@link Stored} kept for it. {@code stored} is null for a
     * directory no verified manifest was kept for: a bundle an older app took
     * unsigned.
     */
    static void recheck(List<Pin> pins, String id, Stored stored, File dir) throws Refused {
        if (pins.isEmpty()) throw nobodyAllowed();
        if (stored == null) {
            throw new Refused(ShellBundleVerify.NOT_VERIFIED,
                    "this phone has no verified signature for that bundle: it has to be downloaded again");
        }
        verified(pins, id, stored.signed, stored.sig, dir, true);
    }

    /**
     * May the stored path keep serving at this launch? Runs before the bridge
     * exists, so it never throws, and a no here costs only a start on the APK's
     * own bundle.
     *
     * This is not a formality: `stage` is not the only way to that preference.
     * Capacitor's core `WebView` plugin gives page code `setServerBasePath` and
     * `persistServerBasePath`, so this launch check is what stops a page
     * persisting a directory nobody verified. Hashes are therefore checked too;
     * a bundle is a few MB, so that is milliseconds.
     *
     * The one thing left out of {@link #recheck} is `gen`: a bundle already
     * serving when a newer one finished is not a rollback, and dropping it for
     * that would swap a verified build for a possibly older one inside the APK.
     */
    static boolean servable(List<Pin> pins, String id, Stored stored, File dir) {
        if (pins.isEmpty() || stored == null) return false;
        try {
            verified(pins, id, stored.signed, stored.sig, dir, false);
            return true;
        } catch (Refused | RuntimeException e) {
            return false;
        }
    }

    private static Manifest verified(List<Pin> pins, String id, String signed, String sig, File dir,
                                     boolean checkGen) throws Refused {
        byte[] bytes = ShellBundleVerify.unbase64(signed);
        if (bytes == null) {
            throw new Refused(ShellBundleVerify.BAD_MANIFEST, "the signed list of files is not base64");
        }
        Manifest m = ShellBundleVerify.parse(bytes);
        byte[] sigBytes = ShellBundleVerify.unbase64(sig);
        boolean hostPinned = false;
        boolean good = false;
        for (Pin p : pins) {
            if (!p.hostId.equals(m.hostId)) continue;
            hostPinned = true;
            good = good || ShellBundleVerify.signatureOk(bytes, sigBytes, p.key);
        }
        if (!hostPinned) {
            throw new Refused(ShellBundleVerify.NOT_PINNED, "this bundle comes from a desktop this phone has not pinned");
        }
        if (!good) {
            throw new Refused(ShellBundleVerify.BAD_SIGNATURE,
                    "the signature on this bundle does not match the key pinned for that desktop");
        }
        if (!m.buildId.equals(id)) {
            throw new Refused(ShellBundleVerify.WRONG_BUILD, "the signature is for a different build than this bundle");
        }
        if (checkGen && m.gen < highWater(pins, m.hostId)) {
            throw new Refused(ShellBundleVerify.ROLLBACK,
                    "this bundle is older than one this phone already took from that desktop");
        }
        ShellBundleVerify.checkFiles(dir, m);
        return m;
    }

    // ── what the dialogs say ─────────────────────────────────────────────
    /**
     * The desktop's name as a dialog may print it. It is the desktop's own word,
     * and page code hands it over, so nothing in it may fake a line of the dialog,
     * reorder it or paint over one: controls, line breaks and bidi marks go, every
     * run of blanks is one space, quotes and piled-up marks go, and it fits a line.
     * The fingerprint is the part that cannot be spoofed.
     */
    static String safeName(String name, String hostId) {
        StringBuilder out = new StringBuilder();
        int kept = 0;
        int marks = 0;
        for (int i = 0; name != null && i < name.length() && kept < NAME_MAX; ) {
            int c = name.codePointAt(i);
            i += Character.charCount(c);
            int type = Character.getType(c);
            switch (type) {
                case Character.CONTROL: case Character.FORMAT: case Character.SURROGATE:
                case Character.PRIVATE_USE: case Character.UNASSIGNED:
                case Character.LINE_SEPARATOR: case Character.PARAGRAPH_SEPARATOR:
                    continue;
                case Character.SPACE_SEPARATOR:
                    c = ' ';
                    break;
                default:
            }
            if (DOUBLE_QUOTES.indexOf(c) >= 0) continue;
            if (c == ' ' && (kept == 0 || out.charAt(out.length() - 1) == ' ')) continue;
            boolean mark = type == Character.NON_SPACING_MARK || type == Character.ENCLOSING_MARK;
            marks = mark ? marks + 1 : 0;
            if (marks > MARKS_MAX) continue;
            out.appendCodePoint(c);
            kept++;
        }
        String t = out.toString().trim();
        return t.isEmpty() ? hostId : t;
    }

    /**
     * The address the phone dials, or "" for text that is not one. Page code
     * sends it like the name, so it is only what an honest page adds: a desktop
     * picks its own name and not where the phone reaches it.
     */
    static String safeAddress(String address) {
        return address != null && address.length() <= ADDRESS_MAX && address.matches("[A-Za-z0-9._:\\[\\]-]+")
                ? address : "";
    }

    /** Title, message, yes, no. {@code address} is {@link #safeAddress}'s. */
    static String[] pinWords(Ask ask, String name, String address, String key) {
        String who = "\"" + name + "\"\nAddress: " + (address.isEmpty() ? "not given" : address) + "\n\n";
        String print = ShellBundleVerify.grouped(ShellBundleVerify.fingerprint(key));
        if (ask == Ask.KEY_CHANGED) {
            return new String[] {
                    "This desktop's update key changed",
                    who + "It now signs its updates with a different key. A desktop that was set up again does this, "
                            + "and so does one pretending to be it.\n\n"
                            + "If you allow the new key, the old one stops working, and what this desktop sends "
                            + "can read the sign-ins of every desktop saved in this app.\n\n"
                            + "If you keep the old key, the app will not ask again. You can still allow the new one "
                            + "in Settings, under \"app version\".\n\n"
                            + "New key fingerprint:\n" + print,
                    "Allow new key", "Keep old key" };
        }
        return new String[] {
                "Let this desktop update the app?",
                who + "A desktop that may update the app runs its own code in here, and that code can read the "
                        + "sign-ins of every desktop saved in this app.\n\n"
                        + (ask == Ask.ANOTHER_DESKTOP
                                ? "If another desktop already updates the app, this one does not need to.\n\n" : "")
                        + "If you say no, the app will not ask again. You can still allow it in Settings, "
                        + "under \"app version\".\n\n"
                        + "Key fingerprint:\n" + print,
                "Allow", "Don't allow" };
    }

    /** Title, subtitle, description of the sheet that proves the owner, after the dialog's yes. */
    static String[] ownerWords(Ask ask, String name, String address) {
        return new String[] {
                ask == Ask.KEY_CHANGED ? "Allow this desktop's new update key" : "Let this desktop update the app",
                name, address };
    }

    /** Title, message, yes, no. {@code last}: no desktop stays that may update the app. */
    static String[] forgetWords(String name, boolean last) {
        return new String[] {
                "Forget this desktop's update key?",
                "\"" + name + "\" will no longer be able to update this app. If the build running now came from it, "
                        + "the app restarts on the build inside it."
                        + (last ? "\n\nNo other desktop is allowed to, so the app takes no updates until you allow "
                                + "one again." : ""),
                "Forget", "Keep" };
    }

    // ── what is kept beside a bundle ─────────────────────────────────────
    /** Replaces {@code f} whole: a half-written file must read as nothing, never as a manifest. */
    static void writeStored(File f, String signed, String sig) throws IOException {
        File dir = f.getParentFile();
        if (dir != null && !dir.isDirectory() && !dir.mkdirs()) throw new IOException("cannot create " + dir);
        File tmp = new File(f.getPath() + ".tmp");
        try (FileOutputStream out = new FileOutputStream(tmp)) {
            out.write((signed + "\n" + sig + "\n").getBytes(StandardCharsets.UTF_8));
            out.getFD().sync();
        }
        if (!tmp.renameTo(f)) {
            //noinspection ResultOfMethodCallIgnored
            tmp.delete();
            throw new IOException("cannot finalise " + f);
        }
    }

    /** @return what {@link #writeStored} wrote, or null if there is no such file or it cannot be read */
    static Stored readStored(File f) {
        if (!f.isFile() || f.length() > 4L * ShellBundleVerify.SIGNED_MAX) return null;
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        byte[] buf = new byte[16 * 1024];
        try (InputStream in = new FileInputStream(f)) {
            int n;
            while ((n = in.read(buf)) > 0) bytes.write(buf, 0, n);
        } catch (IOException e) {
            return null;
        }
        String[] lines = new String(bytes.toByteArray(), StandardCharsets.UTF_8).split("\n", -1);
        return lines.length == 3 && lines[2].isEmpty() ? new Stored(lines[0], lines[1]) : null;
    }
}
