/**
 * Scenario `read-aloud`: the usual three repos, and in trail-log a session whose last answer is long
 * enough to be heard as a summary and ends in a question. The extension's demo half
 * (`packages/extensions/read-aloud/web/voice/`) speaks it with clips of the real voice.
 */
import type { DemoScenario } from "../host/index.ts";
import type { DemoModel } from "../host/model.ts";
import { claudeBanner } from "../host/banner.ts";
import { firstLook } from "./first-look.ts";
import { MIN, TRAIL, bullet, screen, tool } from "./garden.ts";

const PROMPT = "the sync is slow on my tablet, find out why and fix it";

/** Changing a word here needs a new clip: `packages/extensions/read-aloud/scripts/demo-voice.mjs`. */
export const SYNC_ANSWER = `The sync is slow because the tablet sends every photo again each time it starts. The server answers in 80 ms; the tablet waits for its own uploads.

**What happens**

- At the start the app compares each photo's date with the server's. The tablet's clock is 3 minutes behind, so all 412 photos look new.
- It then sends 1.3 GB, one photo at a time. In my test that took 11 minutes.

**What I changed**

The app now compares a checksum instead of the date. In the emulator the second start sends nothing, and the list is there after 2 seconds. I have not tested it on a real tablet yet.

**One thing to know**

The first start after the update reads every photo once to make the checksums. That takes about 40 seconds for 412 photos, and the app shows how far it is.

Shall I build the APK so you can try it on the tablet?`;

export function readAloud(now: number): DemoScenario {
  const base = firstLook(now);
  const model = base.state.model as unknown as DemoModel;
  const id = "demo-t1", ago = (ms: number) => now - ms;
  const shown = `${claudeBanner("~/dev/trail-log")}> ${PROMPT}\r\n` +
    tool("Bash", "adb logcat -d -s Sync", "412 uploads in 11 min 4 s") +
    tool("Update", "app/src/main/java/sync/PhotoSync.kt", "Added 31 lines, removed 9 lines") +
    tool("Bash", "./gradlew test", "BUILD SUCCESSFUL") +
    bullet("Shall I build the APK so you can try it on the tablet?") + "\r\n";
  return {
    ...base,
    meta: { ...base.meta, id: "read-aloud", stamp: "read-aloud-1" },
    state: {
      ...base.state,
      model: {
        ...model,
        sessions: [
          {
            id, cwd: TRAIL, title: "trail-log · main", tabTitle: "Slow sync on the tablet", remoteControl: true, running: true,
            idle: true, idleSince: ago(3 * MIN), lastTurnAt: ago(3 * MIN), createdAt: ago(31 * MIN), claudeSessionId: "c-trail-sync", contextLeft: 74, starred: false,
            firstPrompt: PROMPT, lastPrompt: PROMPT,
          },
          ...(model.sessions ?? []),
        ],
        screens: { ...model.screens, [id]: screen(shown) },
        history: { ...model.history, [id]: [{ id: "h-t1", kind: "prompt", text: PROMPT, sentAt: ago(30 * MIN), outputAt: ago(3 * MIN), output: SYNC_ANSWER }] },
      } as unknown as DemoScenario["state"]["model"],
    },
  };
}
