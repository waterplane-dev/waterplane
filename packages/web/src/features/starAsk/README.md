# starAsk: one question, once

After a week and 20 prompts of the person's own, the launcher asks whether waterplane has been
useful and offers its GitHub page. Either answer ends the question for good. The star is given on
GitHub, by the person; nothing here does it for them, and nothing is sent anywhere.

**Owns**

- `StarAskRow.tsx`: the launcher card, mounted by `core/launcher/LauncherScreen.tsx`. It is not drawn in
  the demo, nor while the first-run card or What's new stands (`busy`): one card at a time.
- `StarSettings.tsx`: Settings › Phone and offline › *star on GitHub*, the lasting way to the page.
- `logic.ts`: when it is due (`starDue`), what counts as use (`isOwnPrompt`: typed in the compose bar
  and sent, not automation), the count. Pinned by `logic.test.mjs`.
- `store.ts`, `actions.ts` (the only writer): `LS.starAsked` is synced, so an answer on the phone
  counts on the laptop too; `LS.starUse` (first prompt's time, count up to 20) stays on the device.
- Wire: hears `sent.new`. Track ids: `action:star.open`, `action:star.no`.

**Rules**: it never comes back after an answer. A page that could not be opened is not an answer.
