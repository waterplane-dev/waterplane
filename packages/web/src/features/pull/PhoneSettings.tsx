/**
 * "More for this phone": where a finished download goes (save to Downloads, keep only that copy, with
 * the shell-version gate in words). These are this phone's own, the same for every repo.
 */
import { useEffect, useState } from "react";
import { Download, HardDrive } from "lucide-react";
import { BRAND } from "@waterplane/shared";
import type { PullRecord } from "../../pull";
import { autoSaveOutPref, setAutoSaveOut } from "../../download";
import { nativeSaveSupported } from "../../nativeSave";
import { track } from "../../usage";
import { Button } from "../../kit";
import { isNativeShell } from "../../hostUrl";
import { nativeDropAfterSave, setNativeDropAfterSave } from "../../nativePull";
import { showToast } from "../../toast";
import type { InstallCaps } from "../../installPolicy";
import { SetLine, SetNote, SetSwitch } from "../../SettingsKit";
import { nativeInfo } from "../../webUpdate";
import { APK_0_1_8, apkNeedWords, apkOk, shellApkUrl, shellApkWhere, shellApkWords } from "../../apkGate";
import { openExternal } from "../../openExternal";

interface Props {
  caps: InstallCaps;
  /** The finished downloads, so the gate names Downloads only when a new enough shell APK is there. */
  finished: readonly PullRecord[];
  /** Back to Downloads' files (the gate's `files` door). */
  onShowFiles: () => void;
}

export function PhoneSettings({ caps, finished, onShowFiles }: Props) {
  const [autoSave, setAutoSaveState] = useState(autoSaveOutPref());
  // Held by the shell (the save it follows runs with the page frozen), so it is
  // ASKED on open. Undefined: no shell, or one older than the switch.
  const [dropCopy, setDropCopy] = useState<boolean | undefined>(undefined);
  const [phoneApk, setPhoneApk] = useState("");
  useEffect(() => { void nativeInfo().then((n) => setPhoneApk(n?.versionName ?? "")); }, []);
  useEffect(() => {
    let live = true;
    void nativeDropAfterSave().then((on) => { if (live) setDropCopy(on); });
    return () => { live = false; };
  }, []);
  // Where a newer shell comes from (`apkGate.ts`): the files tab only for a download that passes
  // this switch's gate, else Play's page or the release page.
  const apkWhere = shellApkWhere(caps.distribution, caps.self, finished.map((r) => ({ pkg: r.pkg, version: r.pkgVersion })), APK_0_1_8);
  const apkWords = shellApkWords(apkWhere);
  const getApk = () => {
    track(`action:pull.getApk.${apkWhere}`);
    const url = shellApkUrl(apkWhere, caps.self ?? BRAND.appId, BRAND.githubOrg, BRAND.slug);
    if (!url) onShowFiles();
    else if (!openExternal(url)) showToast("could not open that page on this device.");
  };

  return (
    <>
      {/* Where a finished download GOES. The save button on every row was a
          second step nobody wants to take 28 times, and taking it twice made a
          second copy rather than overwriting the first — so the hand-off is
          automatic and the rows say what the folder holds. */}
      <SetSwitch
        label="save to the phone's files automatically" icon={Download} on={autoSave}
        onChange={() => { const on = !autoSave; setAutoSaveOut(on); setAutoSaveState(on); track("action:pull.autosave"); }}
        note={nativeSaveSupported()
          ? "A file that is already there is not saved a second time."
          : "In a browser this covers only the files you tapped."}
      />

      {/* One copy, not two: once Downloads holds the file, this app's own
          copy is the same bytes again. APKs still install — the shell reads
          the Downloads copy. */}
      {isNativeShell() && (
        // The shell's own answer draws the switch; the version gate (`apkGate.ts`, shared with
        // What's new) words the refusal. A new enough shell still being asked draws nothing yet.
        dropCopy !== undefined ? (
          <SetSwitch
            label="keep only the saved copy" icon={HardDrive} on={dropCopy}
            onChange={() => {
              const on = !dropCopy;
              track("action:pull.dropcopy");
              void setNativeDropAfterSave(on).then(
                () => setDropCopy(on),
                (e: unknown) => showToast(`could not change it — ${e instanceof Error ? e.message : String(e)}`));
            }}
            note="Once a file is saved to the phone's file folder, this app deletes its own copy."
            more={<p>Apps still install from the saved copy; delete that one and the file has to be fetched again.</p>}
          />
        ) : !apkOk(APK_0_1_8, phoneApk) && (
          <SetLine>
            <SetNote as="span">
              This switch {apkNeedWords(APK_0_1_8, phoneApk)}.
            </SetNote>
            {/* `shellApkWhere`: never a door to an empty pane */}
            <SetNote as="span">{apkWords.note}</SetNote>
            <Button title={apkWords.title} onClick={getApk}>{apkWords.verb}</Button>
          </SetLine>
        )
      )}
    </>
  );
}
