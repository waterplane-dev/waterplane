package dev.waterplane.app;

import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.content.pm.SigningInfo;
import android.os.Build;

import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/**
 * Which key another app of this phone is signed with. An app's name belongs to whoever is installed under it first; its key cannot be taken. So the key an app
 * had the first time is remembered, and an app of the same name with another key is not the same app.
 */
final class ShellAppCerts {

    private ShellAppCerts() {}

    /**
     * SHA-256 of the app's certificates, in small hex: those it had before, which Android checked itself, and the present one last. Empty when the app is not on
     * this phone, or this app may not see it. Several keys at once are one entry: all of them or none.
     */
    static List<String> of(PackageManager pm, String pkg) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                SigningInfo s = pm.getPackageInfo(pkg, PackageManager.GET_SIGNING_CERTIFICATES).signingInfo;
                if (s == null) return List.of();
                return s.hasMultipleSigners() ? together(hex(s.getApkContentsSigners())) : hex(s.getSigningCertificateHistory());
            }
            return together(hex(pm.getPackageInfo(pkg, PackageManager.GET_SIGNATURES).signatures));
        } catch (PackageManager.NameNotFoundException e) {
            return List.of();
        }
    }

    /** What to remember of an app that is here. */
    static String present(List<String> certs) { return certs.get(certs.size() - 1); }

    /** Is an app with these certificates another one than the one whose certificate was kept? Nothing kept: it is the first. */
    static boolean other(String kept, List<String> certs) { return kept != null && !certs.contains(kept); }

    static List<String> together(List<String> one) {
        List<String> all = new ArrayList<>(one);
        Collections.sort(all);
        return all.isEmpty() ? all : List.of(String.join("+", all));
    }

    private static List<String> hex(Signature[] of) {
        List<String> out = new ArrayList<>();
        if (of != null) for (Signature s : of) out.add(sha256(s.toByteArray()));
        return out;
    }

    static String sha256(byte[] b) {
        try {
            StringBuilder out = new StringBuilder();
            for (byte x : MessageDigest.getInstance("SHA-256").digest(b)) out.append(String.format("%02x", x));
            return out.toString();
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);   // every Android has it
        }
    }
}
