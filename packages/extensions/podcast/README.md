# Podcast

An episode about what your agents built since yesterday, or since the last one: what, why, and what was hard. You pick the
projects, the topics and the length. One call to Claude writes it, read aloud's voices on this desktop speak it, and you listen on the
phone. While you listen you can ask, typed or by voice: the episode waits, the same voices answer after a few seconds, and it goes on
where it was. Any chapter can be explained in more depth, and names the sessions it was told from, one tap away. Before another project a pause and
a line say what comes next. Nothing is made without a tap or the daily time you set.

## Where to find it
- **Home screen ☰ menu, "Podcast"**: the newest episode with its chapters, a new one, one every morning, and the older ones. The line
  comes with the extension; switch it on under Settings › Plugins.
- **A session's reader**: press and hold a paragraph, then "Podcast from here": a short episode about the rest of that answer and the
  answers after it. "Pick lines" there has "podcast of these", for single parts. It asks once, with the price, and plays when it is ready.
- **A strip at the top of every other screen** while an episode plays: 15 seconds back, pause, close. A tap on its words opens the screen.

## What it costs, and where the words go
Writing an episode is one paid call, about $0.50 at list price with Opus and $0.25 with Sonnet; "go deeper" is one more, and so is a
question: $0.21 and $0.24 with Opus, $0.06 with Sonnet, for three asked about a real episode. "Podcast from here" was $0.08 to $0.12 with Opus and
$0.04 with Sonnet, for answers of 350 and 2,200 words. The screen says who writes, where the words of your sessions go and the price above the button. The voices are read aloud's:
with its own voice nothing of an episode's text leaves the desktop for speaking. Without a voice an episode is there to
read. You can also stop the voice half way and keep the words; "make the sound" speaks the rest, and that costs no call.

## For developers

- `shared/wire.mts`: the contract of the two halves.
- `shared/next.mts`: the quiet between two chapters and the line that announces another project. Both are part of the chapter's sound.
  A tap on a chapter begins with its words, not with the quiet.
- `host/`: collects the material, asks the writer, has the chapters spoken, keeps the newest 30 episodes.
- **A question while listening** (`shared/talk.mts`, `host/talk.mts`): not a job, so it never waits for one. The material is collected when
  somebody begins to ask (`ready`). The writer's text is read as it comes, each finished line is spoken into a sound of its own (`clip`), and
  `status.talk` says how far it is. When the last word is there the answer is saved as a chapter (`Chapter.deeper.talk`), then spoken
  once more as that chapter's one sound. `whole` leaves the single lines out, for a listener who takes it in one piece.
- **Podcast from here** (`shared/fromHere.mts`, `web/fromHere.ts`): the phone sends the words its reader shows, so any assistant's session
  works and the first answer begins at the finger. Such an episode is marked `here`: "since the last episode" and the daily one pass it over.
- `web/`: the phone half.
  - `playerLogic.ts` is the player, pure: `step(state, event)`. `engine.ts` turns two states into sound over one `<audio>` element
    (`sound.ts`), which a tap has to start. An answer is an `aside` of its state: its lines sound while the episode keeps its place. `shelf.ts` holds the chapters' sounds in memory; the next one is fetched while one plays.
  - Each chapter is fetched by the one-time path that `sound` answers with (`pluginFileBytes` of the SDK).
  - A place is kept per episode by its chapter, not by a number, because "go deeper" puts a chapter in between (`place.ts`).
  - `oneVoice.ts`: this and any other sound of the app never play at once. A microphone that opens pauses it, and it stays paused;
    the question box's own microphone only holds it (`AskBox.tsx`).
  - `state.ts` is the one writer of what the desktop said and what was ticked and typed. Typed words are kept on the phone until the
    desktop has them. `formLogic.ts` and `words.ts` hold the rules of the form and every sentence.
  - The demo lists it only under `?demo=first-look&demoPodcast` (also `=writing`, `=failed`, `=text`, `=stopped`, `=empty`), with tones for voices.
- Tests: `node --test packages/extensions/podcast/web/*.test.mjs`, and the Back rows in `scripts/ui/backlands/podcast.mjs`.
