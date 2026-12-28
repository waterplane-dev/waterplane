import { useEffect, useState, type ReactNode } from "react";
import { ArrowDownToLine, CheckCircle2, Loader2, RotateCcw, ShieldAlert, Smartphone, XCircle } from "lucide-react";
import { buildStampText, type BuildStamp } from "@waterplane/shared";
import { autoApply, autoUpdate, forgetUpdateKey, nativeInfo, runningBuildStamp, setAutoApply, setAutoUpdate, updates, type NativeUpdateInfo, type UpdateStatus } from "../../webUpdate";
import { ALLOWED_BEFORE, ASK_WORDS, DECLINED_WORDS, TRUST_BUTTON } from "../../updateTrust";
import { ago } from "../../format";
import { track } from "../../usage";
import { Button, useBusy } from "../../kit";
import { SetNote, SetLine } from "../../SettingsKit";
import { activeHost, listHosts } from "../../hosts";
import { strayPins, updatePinLine } from "./logic";
import { isIosShell } from "../../hostUrl";

/**
 * Settings → App version. Only where the shell has the update plugin (Android, iOS).
 *
 * A self-contained section rather than more state in `App.tsx`: nothing else in
 * the app cares about the bundle version, and the alternative was threading a
 * subscription through a 4000-line component for one panel.
 *
 * The wording is deliberate about *when* things happen. A staged update is not
 * "installed", it is waiting for a restart, and saying so is the difference
 * between someone trusting the number in front of them and wondering why their
 * change is not visible.
 */
export function AppUpdateSection({ onToast, bare }: {
  onToast?: (m: string) => void;
  /**
   * Draw the body only — no `<section>`, no heading of its own.
   *
   * Settings puts this inside a group now, and a `.set-group` nested in a
   * `.set-group` doubles the padding and draws a second divider through the
   * middle of one subject. The standalone form is kept because this component
   * is the whole answer to "what version am I on" and is worth being able to
   * drop somewhere on its own.
   */
  bare?: boolean;
}) {
  const [s, setS] = useState<UpdateStatus>(updates.get());
  const [auto, setAuto] = useState(autoUpdate());
  const [apply, setApply] = useState(autoApply());
  const [native, setNative] = useState<NativeUpdateInfo | null>(null);
  useEffect(() => updates.subscribe(setS), []);
  // Refetched on every step, because the shell is the one place that can confirm it: which bundle
  // is really being served, and which desktops are allowed after an answer.
  const reread = async () => setNative(await nativeInfo());
  useEffect(() => { void reread(); }, [s.phase, s.message]);
  // The running bundle's own stamp; re-read when the running id changes (a restart into a new build).
  const [web, setWeb] = useState<BuildStamp | null>(null);
  const running = s.current;
  useEffect(() => { void runningBuildStamp().then(setWeb); }, [running]);

  const fresh = !!s.current && !!s.available && s.current === s.available;
  // Whether the desktop in use may update the app. Not beside a refusal no answer can end: that says why.
  const asked = native ? updatePinLine(native.requiresPin, native.updateKeys, listHosts(), activeHost()) : null;
  const pin = asked?.tap !== "stop" && s.phase === "refused" && s.trust !== "pin" ? null : asked;
  const saidByPin = pin?.tap === "allow" && (s.message === ASK_WORDS.pin || s.message === DECLINED_WORDS.pin);
  // The desktop in use may say it is one of these: its own line has the button then.
  const stray = strayPins(native?.updateKeys ?? null, listHosts()).filter((id) => !(asked?.tap === "stop" && id === activeHost()?.hostId));
  const [stopping, runStop] = useBusy();
  const stoppingWords = <><Loader2 size={12} className="spin" /> stopping…</>;
  // One question per desktop, each in the phone's own dialog. A no ends the round.
  const forgetStray = async () => {
    for (const hostId of stray) if (!await forgetUpdateKey({ hostId, name: ALLOWED_BEFORE })) break;
    await reread();
  };

  const Frame = bare
    ? ({ children }: { children: ReactNode }) => <>{children}</>
    : ({ children }: { children: ReactNode }) => (
        <section className="set-group">
          <h3 className="set-title"><Smartphone size={14} style={{ verticalAlign: "-2px" }} /> App version</h3>
          {children}
        </section>
      );

  // The iPhone's App Store build carries no update mechanism at all (ShellUpdatePlugin.swift is
  // compiled only into Xcode and ad hoc builds): nothing to check, download or revert.
  if (s.phase === "unsupported" && isIosShell()) {
    return (
      <Frame>
        <SetNote>
          This app updates through the App Store. It always runs the interface
          built into the installed version.
        </SetNote>
        {web && <SetLine><SetNote as="span" style={{ flexBasis: "auto" }}>web bundle <code>{buildStampText(web)}</code></SetNote></SetLine>}
      </Frame>
    );
  }

  return (
    <Frame>
      <SetNote>
        The interface lives inside the app so it survives a dead tunnel. It still
        updates itself from {native?.requiresPin ? "a desktop you allow" : "the desktop"} — you only need to install a new app build
        when the native shell itself changes. Checking, downloading and restarting all happen by
        themselves; the buttons here are for when you don't want to wait.
      </SetNote>

      <SetLine>
        <SetNote as="span" style={{ flexBasis: "auto" }}>
          running <code>{s.current ?? "unknown"}</code>
          {s.available && !fresh && <> · host has <code>{s.available}</code></>}
          {fresh && <> · up to date</>}
          {s.lastCheckedAt && <> · checked {ago(s.lastCheckedAt)}</>}
        </SetNote>
      </SetLine>
      {native && (
        <SetLine>
          <SetNote as="span" style={{ flexBasis: "auto" }}>
            {native.builtIn ? "serving the build inside the app" : "serving a downloaded bundle"}
            {!native.shell && native.versionName && <> · shell version <code>{native.versionName}{native.versionCode ? ` (${native.versionCode})` : ""}</code></>}
          </SetNote>
        </SetLine>
      )}
      {/* Which build each half is, in the words its build record says (`buildstamp.ts`): the
          shell from the APK, the web bundle from its own buildstamp.json. */}
      {native?.shell && <SetLine><SetNote as="span" style={{ flexBasis: "auto" }}>shell <code>{buildStampText(native.shell)}</code></SetNote></SetLine>}
      {web && <SetLine><SetNote as="span" style={{ flexBasis: "auto" }}>web bundle <code>{buildStampText(web)}</code></SetNote></SetLine>}
      {/* Who may update the app, under what is running: a sentence with its button, or a warning. */}
      {pin && (
        <SetLine style={{ marginBottom: 14 }}>
          <SetNote as="span" style={pin.warn ? { color: "var(--warn)" } : undefined}>
            {pin.warn && <ShieldAlert size={13} style={{ verticalAlign: "-2px", marginRight: 4 }} />}
            {pin.line}
          </SetNote>
          {pin.tap === "allow" && (
            <Button onClick={() => { track("action:appUpdate.trust"); void updates.settleTrust(); }}>
              {s.phase === "checking" && <Loader2 size={12} className="spin" />} {TRUST_BUTTON.pin}
            </Button>
          )}
          {pin.tap === "stop" && (
            <Button onClick={() => { track("action:appUpdate.stopTrust"); void runStop(async () => { await updates.stopTrust(); await reread(); }, "this"); }}>
              {stopping === "this" ? stoppingWords : pin.stop ?? "stop allowing it"}
            </Button>
          )}
        </SetLine>
      )}
      {stray.length > 0 && (
        <SetLine style={{ marginBottom: 14 }}>
          <SetNote as="span">
            {stray.length === 1
              ? "A desktop you allowed before can still update the app. None in your list is known to be it."
              : `${stray.length} desktops you allowed before can still update the app. None in your list is known to be one of them.`}
          </SetNote>
          <Button onClick={() => { track("action:appUpdate.forgetStray"); void runStop(forgetStray, "stray"); }}>
            {stopping === "stray" ? stoppingWords : stray.length === 1 ? "stop allowing that one" : "stop allowing them"}
          </Button>
        </SetLine>
      )}

      {s.phase === "unsupported" && (
        <SetNote>
          no update mechanism on this build — either this is not the phone
          app, or the installed app predates the plugin these updates rely on.
          "check now" below does nothing until a newer app build is installed.
        </SetNote>
      )}

      {s.phase === "downloading" && s.progress && (
        <SetNote>
          <Loader2 size={13} className="spin" style={{ verticalAlign: "-2px" }} />{" "}
          downloading {s.progress.files}/{s.progress.totalFiles} files ·{" "}
          {Math.round(s.progress.bytes / 1024)} / {Math.round(s.progress.totalBytes / 1024)} KB
        </SetNote>
      )}
      {s.phase === "staged" && (
        <SetNote style={{ color: "var(--ok)" }}>
          <CheckCircle2 size={13} style={{ verticalAlign: "-2px" }} /> build <code>{s.stagedId}</code> downloaded
          and verified — {apply
            ? "it starts by itself once you put the app down."
            : "it starts the next time the app does."}
        </SetNote>
      )}
      {s.phase === "held" && (
        <SetNote style={{ color: "var(--warn)" }}>
          <ShieldAlert size={13} style={{ verticalAlign: "-2px" }} /> {s.message}. Not downloaded
          again by itself — the desktop's next build is taken as usual.
        </SetNote>
      )}
      {s.phase === "refused" && !saidByPin && (
        <SetNote style={{ color: "var(--warn)" }}>
          <ShieldAlert size={13} style={{ verticalAlign: "-2px" }} /> {s.message}
        </SetNote>
      )}
      {s.phase === "unavailable" && (
        <SetNote>the desktop cannot serve a bundle: {s.message}</SetNote>
      )}
      {s.phase === "error" && (
        <SetNote style={{ color: "var(--dead)" }}>
          <XCircle size={13} style={{ verticalAlign: "-2px" }} /> {s.message}
        </SetNote>
      )}

      <SetLine style={{ flexWrap: "wrap" }}>
        <Button
          disabled={s.phase === "checking" || s.phase === "downloading"}
          onClick={() => { track("action:appUpdate.check"); void updates.check(); }}
        >
          {s.phase === "checking" ? <Loader2 size={12} className="spin" /> : <ArrowDownToLine size={12} />} check now
        </Button>
        {s.phase === "staged" && (
          <Button
            variant="primary"
            onClick={() => { track("action:appUpdate.apply"); onToast?.("restarting into the new build"); void updates.applyNow(); }}
          >restart into it</Button>
        )}
        {s.trust && !(pin?.tap === "allow" && s.trust === "pin") && (
          <Button
            variant="primary"
            onClick={() => { track("action:appUpdate.trust"); void updates.settleTrust(); }}
          >{s.phase === "checking" && <Loader2 size={12} className="spin" />} {TRUST_BUTTON[s.trust]}</Button>
        )}
        {!!s.available && !fresh && s.phase !== "downloading" && s.phase !== "staged" && s.phase !== "refused" && (
          s.phase === "held" ? (
            <Button
              onClick={() => { track("action:appUpdate.retryHeld"); void updates.download(true); }}
            >try build {s.available.slice(0, 8)} again</Button>
          ) : (
            <Button
              onClick={() => { track("action:appUpdate.download"); void updates.download(); }}
            >download now</Button>
          )
        )}
        <Button
          className={auto ? "active" : ""}
          onClick={() => { const n = !auto; setAuto(n); setAutoUpdate(n); track("action:appUpdate.auto"); }}
        >{auto ? "auto-update on" : "auto-update off"}</Button>
        <Button
          className={apply ? "active" : ""}
          onClick={() => { const n = !apply; setApply(n); setAutoApply(n); track("action:appUpdate.autoApply"); }}
        >{apply ? "auto-restart on" : "auto-restart off"}</Button>
      </SetLine>
      <SetNote>
        A downloaded build never replaces the screen you are reading: the restart
        waits until the app has been in your pocket for a bit, or takes the moment
        you come back after a couple of minutes away — where it reads as the app
        starting rather than as the app reloading.
      </SetNote>

      <SetLine>
        <Button
          variant="danger"
          onClick={() => { track("action:appUpdate.revert"); onToast?.("back to the built-in build"); void updates.revertToBuiltIn(); }}
        ><RotateCcw size={12} /> use the build inside the app</Button>
        <SetNote as="span">
          The escape hatch if a downloaded build misbehaves. The app does this by
          itself too, when a downloaded build has not started after 15 seconds on
          screen, or after three launches that never finish starting — and then
          leaves that build alone until the desktop serves a different one.
        </SetNote>
      </SetLine>
    </Frame>
  );
}
