package dev.waterplane.app;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.HashMap;
import java.util.Map;

/** The Java's answers to the same lines main.swift reads (the pure ops only). See parity.mjs. */
public class Harness {
    static String text(String f) {
        return f.equals("-") ? null : new String(Base64.getDecoder().decode(f), StandardCharsets.UTF_8);
    }

    static void out(String... fields) {
        StringBuilder b = new StringBuilder();
        for (String f : fields) {
            if (b.length() > 0) b.append(' ');
            b.append(f == null ? "-" : "=" + Base64.getEncoder().encodeToString(f.getBytes(StandardCharsets.UTF_8)));
        }
        System.out.println(b);
    }

    public static void main(String[] args) throws Exception {
        BufferedReader in = new BufferedReader(new InputStreamReader(System.in, StandardCharsets.US_ASCII));
        for (String raw; (raw = in.readLine()) != null; ) {
            String[] f = raw.split(" ");
            String[] a = new String[f.length - 1];
            for (int i = 1; i < f.length; i++) a[i - 1] = text(f[i]);
            switch (f[0]) {
                case "check": {
                    ShellMachineCheck.Verdict v = ShellMachineCheck.check(a[0], a[1], Long.parseLong(a[2]), Long.parseLong(a[3]), a[4]);
                    out(v.word, v.line, "" + v.counter, "" + v.ageSeconds, "" + v.changes, "" + v.checksFailed, "" + v.advances);
                    break;
                }
                case "claimed": out(ShellMachineCheck.claimedHostId(a[0])); break;
                case "signed": {
                    String[] who = ShellMachineCheck.signedMachine(a[0], a[1]);
                    out(who == null ? null : who[0], who == null ? null : who[1], "" + ShellMachineCheck.signedCounter(a[0], a[1]));
                    break;
                }
                case "notes": {
                    Map<String, Object> pins = new HashMap<>();
                    for (int i = 1; i < a.length; i++) {
                        String[] kv = a[i].split("=", 2);
                        boolean number = kv[0].matches("(replaced|removed|counter)\\..*|added|first");
                        pins.put(kv[0], number ? (Object) Long.valueOf(kv[1]) : kv[1]);
                    }
                    out(ShellMachineCheck.pinNotes(pins, Long.parseLong(a[0])));
                    break;
                }
                default: throw new IllegalArgumentException(f[0]);
            }
        }
    }
}
