# workspaces

The phone's half of general-purpose workspaces (R-workspaces-001..004): folders for questions,
research and documents that are not code repos. The host marks and lists them (`RepoTarget.kind ===
"workspace"`); this feature is the three screens a workspace needs that a repo does not.

**Owns**

- `TopicSheet.tsx` (overlay `topic`) — asked by the launcher's New session on a workspace. One text
  field (never a second prompt box: the first prompt is typed on the session screen as always) and
  the workspace's recent topics, newest first, from `GET /api/workspace/topics`. Typed words that
  match an existing topic reuse its folder; anything else makes a new one (the host slugs it, never a
  model). The chip "with new files" is a filter: its number and the rows its tap shows are one
  function, `topicsIn`. Each topic row (`data-slot="topic"`) carries two verbs: "Make it a repo" and Continue.
- `NewWorkspaceSheet.tsx` (overlay `newworkspace`) — a name and, in words, local history or none
  (`POST /api/workspace/add`). Opened from the launcher's Workspaces head, above the list.
- `PromoteSheet.tsx` (overlay `promote`, opened over the topic list from a topic row's "Make it a repo")
  — the steps in order, the repo's name, one primary key; the host's refusal (a session still open in
  the topic) is said in text. Back lands on the topic list.
- `store.ts` — `topicAsk` (the question in flight and the callback that starts the session),
  `promoteAsk` and `promotedCount`. `actions.ts` is their only writer.
- `logic.ts` — the verdict on typed words, the cuts, the sentences; `logic.test.mjs`.

**Rules**: starting the session stays `core/launch/useLaunch.ts`'s `openRepo` path — it hands in
`onPick`, so the queue, the pending screen and the hosted-model gate are the ones every start uses and
`LaunchOpts.topic` rides the ordinary `session.create`. EVERY fresh start at a workspace's own folder asks the
topic through ONE seam: `askLaunchFirst`'s `topicIn` (`topicFirst.ts`, `launchPlan.workspaceToAsk`), which `openRepo`,
`openCwd` and `startSessionWithPrompt` all pass (`createOp.test.mjs` fails by name on a start site that does not), and a dismissed question hands
typed words back (`TopicAsk.onCancel`). A cancel starts nothing. **The sweeps do not ask, so they do not offer a workspace**:
Fan out and "several repos" send a durable `fanout.run` / backlog item that carries a folder, never a topic, so their pickers leave
workspaces out (`sweepRepos`) and say so. The one gap left: a single workspace sent "when it's free" or at a time queues a
backlog item with no topic, so it starts in the workspace root (a durable op needs a `topic` field first). A workspace never
shows repo-only marks (no remote, build, push, health, setup readings: R-workspaces-002).
