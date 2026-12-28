import { useCallback, useEffect, useRef, useState } from "react";
import { Mic } from "lucide-react";
import type { DictateModels, DictateSetupState, DictateStatus } from "@waterplane/shared";
import { SetCustom, SetNote, SetWarn } from "../../SettingsKit";
import { askConfirm } from "../../Confirm";
import { Button } from "../../kit/Button";
import { RadioRows } from "../../kit/RadioRows";
import { api } from "../../api";
import { showToast } from "../../toast";
import { track } from "../../usage";
import { dictateStatusChanged } from "../../useVoice";
import {
  AUTOMATIC, chosenWords, downloadConfirmLines, downloadedWords, failedWords, modelRows, modelSize, setupConfirmLines, setupProgressWords,
} from "./dictateModelWords.ts";

const POLL_MS = 1500;

/**
 * Settings › Writing & reading › Local dictation: the desktop's whisper, and a
 * tap to set it up. The setup starts only from the confirmed tap; the desktop
 * does the work and this row only reports it (polled while it runs).
 *
 * Once the desktop can dictate, the row is the choice of its model. A model that is not there is
 * downloaded first, and choosing it afterwards is a tap of its own. A host without the list (older,
 * or out of reach) leaves `models` null and the row says only what is in use.
 */
export function DictateLocalRow({ id }: { id: string }) {
  const [status, setStatus] = useState<DictateStatus | null>(null);
  const [models, setModels] = useState<DictateModels | null>(null);
  const [saving, setSaving] = useState<string | null>(null);
  const [setup, setSetup] = useState<DictateSetupState | null>(null);
  const [pick, setPick] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const live = useRef(true);
  const running = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const read = useCallback(async () => {
    const [s, m] = await Promise.all([api.dictateStatus(), api.dictateModels()]);
    if (live.current) { setStatus(s); setModels(m); }
    return { s, m };
  }, []);

  const poll = useCallback(async () => {
    const st = await api.dictateSetupState();
    if (!live.current) return;
    setSetup(st);
    const watched = running.current;
    if (st?.state === "running") running.current = true;
    // A failed read while a setup runs is a blip, not the end: keep asking until done/failed or unmount.
    if (st?.state === "running" || (st === null && running.current)) { timer.current = setTimeout(() => void poll(), POLL_MS); return; }
    running.current = false;
    if (st?.state === "done") {
      const { s, m } = await read();
      if (s.available) dictateStatusChanged();
      if (live.current && watched && m) showToast(downloadedWords(m, st.model));
    }
  }, [read]);

  useEffect(() => {
    live.current = true; running.current = false;
    // A setup another phone started, or one from before this screen opened, shows its progress here too.
    void read().then(({ s, m }) => { if (live.current && (m ? m.options.some((o) => !o.installed) : !s.available && s.canSetup)) void poll(); });
    return () => { live.current = false; if (timer.current) clearTimeout(timer.current); };
  }, [read, poll]);

  const setups = status?.models ?? [];
  const first = setups.find((m) => m.id === pick) ?? setups.find((m) => m.recommended) ?? setups[0];

  const start = async (model: string, ask: { title: string; lines: string[]; confirmLabel: string }, begun: string) => {
    if (starting) return;
    setStarting(true);
    const ok = await askConfirm({ ...ask, tone: "info" });
    if (!ok) { setStarting(false); return; }
    track("action:voice.localSetup");
    const r = await api.dictateSetupStart(model);
    if (live.current) setStarting(false);
    // One poll loop, started below: a pending tick of an earlier one would run beside it.
    if (timer.current) clearTimeout(timer.current);
    // A refusal (a job another phone started is "already running") still shows whatever job is there.
    if (!r.ok) { showToast(`Setup did not start: ${r.error}`); if (live.current) void poll(); return; }
    showToast(begun);
    // The job runs as of this answer, so its end is this row's to report even when the first read finds it done.
    running.current = true;
    if (live.current) void poll();
  };

  const choose = async (key: string) => {
    if (!models) return;
    const o = models.options.find((x) => x.id === key);
    if (o && !o.installed) {
      if (setup?.state === "running") { showToast("The desktop is downloading a model. Another one can start when it is done."); return; }
      void start(o.id, { title: `Download ${o.label} to this desktop?`, lines: downloadConfirmLines(models, o), confirmLabel: "Download" }, `Downloading ${o.label} to the desktop.`);
      return;
    }
    if (saving !== null) { showToast("The last choice is still being saved."); return; }
    track("action:voice.localModel");
    setSaving(key);
    const r = await api.dictateModelChoose(key === AUTOMATIC ? null : key);
    showToast(r.ok ? chosenWords(models, r.models) : r.error);
    // After a refusal the list on screen may be out of date, so it is read again.
    const now = r.ok ? r.models : await api.dictateModels();
    if (!live.current) return;
    if (now) setModels(now);
    setSaving(null);
  };

  const label = "local dictation";
  if (!status) return <SetCustom id={id} label={label} icon={Mic} note="Asking the desktop…" />;

  if (models) {
    const failed = failedWords(models, setup);
    return (
      <SetCustom id={id} label={label} icon={Mic}>
        <SetNote>The desktop writes down what you say with Whisper. Nothing leaves your desktop.</SetNote>
        {models.pinned
          ? <SetWarn tone="plain">{models.pinned}</SetWarn>
          : (
            <>
              {failed && <SetWarn>{failed}</SetWarn>}
              <RadioRows label="dictation model" value={models.chosen ?? AUTOMATIC} options={modelRows(models, setup, saving)} onChange={(k) => void choose(k)} />
            </>
          )}
      </SetCustom>
    );
  }

  if (status.available) {
    return (
      <SetCustom id={id} label={label} icon={Mic}
        note={`The microphone uses ${status.engine ?? "the desktop's whisper"}${status.model ? ` with ${status.model}` : ""}.`} />
    );
  }

  if (!status.canSetup) {
    return (
      <SetCustom id={id} label={label} icon={Mic}>
        <SetWarn tone="plain">{status.reason ?? "The desktop cannot transcribe yet."}</SetWarn>
      </SetCustom>
    );
  }

  if (setup?.state === "running") {
    return (
      <SetCustom id={id} label={label} icon={Mic} note={setupProgressWords(setup)}>
        {setup.step === "download" && setup.bytesTotal > 0 && <progress max={setup.bytesTotal} value={setup.bytesDone} style={{ width: "100%" }} />}
      </SetCustom>
    );
  }

  return (
    <SetCustom id={id} label={label} icon={Mic}
      note="The microphone is using the phone's own recogniser, which is weaker on code words and mixed languages. The desktop can run whisper instead.">
      {setup?.state === "failed" && <SetWarn>{setup.reason}</SetWarn>}
      {setup?.state === "done" && <SetWarn>{status.reason ?? "The setup finished, but the desktop still cannot transcribe."}</SetWarn>}
      <div className="set-chips">
        {setups.map((m) => (
          <Button key={m.id} className={first?.id === m.id ? "active" : ""} onClick={() => setPick(m.id)}>
            {m.id} · {modelSize(m.bytes)}{m.recommended ? " · recommended" : ""}
          </Button>
        ))}
      </div>
      {first && <SetNote>{first.note}{first.installed ? " Already downloaded." : ""}</SetNote>}
      <Button variant="primary" onClick={() => {
        if (first) void start(first.id, { title: "Set up local dictation on this desktop?", lines: setupConfirmLines(first), confirmLabel: "Set up" }, "Setting up local dictation on the desktop.");
      }}>
        {starting ? "Starting…" : setup?.state === "failed" ? "Try again" : "Set up on this desktop"}
      </Button>
    </SetCustom>
  );
}
