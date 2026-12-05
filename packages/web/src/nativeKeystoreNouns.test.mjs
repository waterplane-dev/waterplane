/**
 * The lock's sentences name what THIS phone has: a shell reporting `biometry` /
 * `credential` (iOS) changes the words, a shell that does not (Android) keeps
 * fingerprint and PIN.
 *
 *     node --test packages/web/src/nativeKeystoreNouns.test.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import { lockBody, lockWords, lockRowCant } from "./appLock.ts";
import { askedFor } from "./tokenSealWords.ts";
import { sealRefusalWords } from "./features/appLock/logic.ts";
import { FINGERPRINT_NOUNS, learnLockNouns, lockNouns, nativeKeystore, nounsFor, shellMakesAnyKeys } from "./nativeKeystore.ts";

test("a reading without the fields keeps the fingerprint words", async () => {
  learnLockNouns({ hardware: true, enrolled: true, strongBox: true });
  assert.equal(await shellMakesAnyKeys(), false, "no shell, or one that names nothing, is not the iOS one");
  assert.equal(lockNouns(), FINGERPRINT_NOUNS);
  assert.equal(nounsFor(undefined), FINGERPRINT_NOUNS);
  assert.equal(nounsFor({ biometry: "somethingNew" }), FINGERPRINT_NOUNS);
  assert.match(lockBody("authenticate"), /your fingerprint or the phone's PIN/);
});

test("Face ID and a passcode reach the app lock's and the seal's sentences", async () => {
  learnLockNouns({ biometry: "faceID", credential: "passcode" });
  try {
    assert.equal(await shellMakesAnyKeys(), true);
    assert.match(lockBody("authenticate"), /^Unlock with Face ID or the phone's passcode to use /);
    assert.match(lockWords("lockout", "authenticate", "stay"), /paused Face ID for now\. Unlock the phone with its passcode/);
    assert.match(lockWords("noneEnrolled", "sentinel", "stay"), /Face ID is not set up on this phone right now\. Set up Face ID in Settings, then tap unlock\./);
    assert.equal(lockRowCant("sentinel", false, { source: "status", hardware: true, enrolled: false, strongBox: true }), "set up Face ID in Settings first");
    assert.equal(askedFor("any"), "Face ID or the phone's passcode");
    assert.match(sealRefusalWords("plainRoute", "", false, true), /^The Face ID key is refused .* Update the app, or clear/);
    for (const s of [lockBody("authenticate"), lockWords("busy", "authenticate", "stay"), askedFor("biometric"), sealRefusalWords("plainRoute", "", true, true)]) {
      assert.doesNotMatch(s, /fingerprint|PIN|Android/);
    }
  } finally {
    learnLockNouns({ biometry: "none", credential: "pin" }); // back to defaults for the next test
  }
});

test("the keystore wrapper learns the words from its own reading, no sheet", async () => {
  const asked = [];
  globalThis.Capacitor = { Plugins: { ShellKeystore: {
    status: async () => ({ hardware: true, enrolled: true, strongBox: true }),
    lockStatus: async () => { asked.push("lockStatus"); return { hardware: true, enrolled: true, screenLock: true, biometry: "touchID", credential: "passcode" }; },
    authenticate: async () => { asked.push("authenticate"); return { method: "unknown" }; },
    has: async () => ({ exists: false }),
    generate: async () => ({ strongBox: true }),
    wrap: async () => ({ ctB64: "", nonceB64: "" }),
    unwrap: async () => ({ dataB64: "" }),
    remove: async () => undefined,
  } } };
  try {
    await nativeKeystore.lockStatus();
    assert.equal(lockNouns().bio, "Touch ID");
    assert.equal(lockNouns().pin, "passcode");
    assert.ok(!asked.includes("authenticate"));
  } finally {
    delete globalThis.Capacitor;
  }
});
