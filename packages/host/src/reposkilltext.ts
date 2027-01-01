import { BRAND, EFFICIENCY_RULES, efficiencyRule, envName, legacyParamEnvNames, paramEnvName } from "@waterplane/shared";

/**
 * The BODY of the repo-facing skill — what the agent in a driven repo learns
 * about this product. `reposkill.ts` adds the frontmatter and hands it to every spawned
 * `claude` via `--plugin-dir`; another backend gets the same text through its
 * `prepare()` (`LaunchRequest.instructions`, e.g. an AGENTS.md its CLI reads). Editing
 * this text IS the release — the next session started reads it. Written for any
 * coding-agent CLI, so it never assumes which one is reading.
 *
 * Grow it when the product gains something a repo's agent has to know about.
 * `tools/reposkill.test.mjs` fails when the host reads a per-repo state-dir
 * file this text never names.
 *
 * Written for a reader who has never heard of the product and is mid-task: rules
 * first, each with its reason in one clause, no history.
 */
/** The variable every session is spawned with naming the host that started it
 *  (`http://127.0.0.1:<port>`, set in `sessions.ts`). The text names the VARIABLE, never
 *  a port: the plugin file is one file per desktop, and every host that launches a
 *  session — an e2e host on a random port included — writes it, so a port in it was
 *  whichever host launched last (measured 2026-10-27: a live session read an e2e
 *  host's 60736 and its curl went nowhere). */
export const HOST_API_ENV = envName("API");
/** The variable every spawned pane carries its own session id in (`sessions/tmux.ts` `spawnBackend`). */
export const SESSION_ID_ENV = envName("SESSION_ID");

export function repoSkillBody(): string {
  const D = BRAND.stateDirName;
  const S = BRAND.sharedDirName;
  const N = BRAND.displayName;
  const [wpU, wpL] = BRAND.promptAliases;
  const param = paramEnvName("<ID>");
  const olderParam = legacyParamEnvNames("<ID>")[0];
  const base = `$${HOST_API_ENV}`;
  // The generic rules (`shared/efficiencyrules.ts`) are the one copy; this text frames them.
  const subagents = EFFICIENCY_RULES.find((r) => r.id === "subagents")!;
  return `
# Working in a repo driven by ${N}

${N} runs this coding-agent session in a pseudo-terminal
on the desktop and lets a person drive it from their PHONE over Tailscale. It is
the real CLI — every slash command works — but the person reading you is on a
small screen, often away, and sometimes not reading at all while you work.

## Names you may be called by

The person may say "${N}", dictated as "water plane", or the short form
"${wpU}" / "${wpL}", meaning this tool: "ask ${wpL} to build it" or "put it in the ${wpL}
outbox" is about ${N}. **Exception: in a WordPress repo, "${wpL}" means
WordPress** — a repo with \`wp-content/\`, \`wp-config.php\` or a WordPress
plugin or theme header. If it is unclear which was meant, read it as the
repo's own meaning and say so in one line rather than guess.

## The frame you work in

- **\`${base}\` is the ${N} host that started this session** (set in its
  environment; every \`curl\` below uses it). Empty means no ${N} host started
  this shell: the routes below are not reachable from here. Keep
  \`--noproxy '*'\` in every call to it, or a proxy set in this shell gets it.
- **The reader is on a phone.** Long terminal output is unreadable there.
  ${efficiencyRule("terse")} That file goes in the outbox (below).
- **The person may be away.** ${efficiencyRule("batch")}
- **A choice box may be answered for the person.** A plugin they installed may
  suggest, or with their switch on answer, a routine question while they are
  away — never a permission, a plan/trust dialog, or anything destructive. Word
  questions so the safe, reversible option is obvious.
- **Your session may stop and resume.** On a usage limit the CLI exits; ${N}
  resumes it with \`--continue\` at the reset. ${efficiencyRule("resumable")}
- **Prompts may arrive unattended.** A backlog item, a schedule or a chain can
  start a fresh session here with a prompt written earlier. Treat it as
  written by the person, at the time they wrote it.
- **No interactive programs.** Nobody can drive an editor, a pager or a TUI
  through you. Use non-interactive flags (\`--yes\`, \`CI=1\`, \`git --no-pager\`).
- **Secrets never go into files, chat or commits by you.** You never see a value
  and must never ask for one in chat; ask the person to set KEY from the phone.
  If the desktop has a secrets tool and its skill is installed, follow that skill
  for anything it covers (reading a key, using a login).
- **${subagents.lead}** ${subagents.body}
  ${efficiencyRule("max-turns")}

## Showing the person something: the outbox

- **\`.claude/outbox/\`** is what the phone's gallery shows, and a new file there
  notifies the phone. Put screenshots, reports, recordings and generated
  documents here. (\`.outbox/\` at the repo root is read too; prefer
  \`.claude/outbox/\`.)
- The gallery lists images (png, jpg, gif, webp, svg, …), video (mp4, webm,
  mov), documents (pdf, md, txt, csv, json, log, html, office files), audio,
  archives, source/config text and build deliverables. Markdown and HTML open in place on the phone.
- **Name a file by its FULL path every time you mention it** —
  \`.claude/outbox/flow.gif\`, never \`flow.gif\` or "the file above". The phone
  turns that exact path into the picture or a download button; a bare name
  only resolves by luck.
- Never commit the outbox or the inbox. Both are gitignored plumbing.

## Files the person sent: the inbox

Files uploaded from the phone land in **\`.claude/inbox/\`**, and the prompt
names them by path. Read them from there; don't move them into the source tree
unless asked (copy what you need).

## Builds the phone can run without you

\`${S}/builds.json\` is the list of build buttons the phone shows for this
repo. It is COMMITTED with the repo, so every clone and every desktop gets the
same buttons — this is where you add one. A tap runs the command in a plain
shell here — no agent session, no tokens — which is how the person still
gets an APK while rate-limited. You may add or fix entries when asked; keep
every other entry as it is. \`${D}/builds.json\` (gitignored) has the same shape
and is only for an entry that holds a path existing on THIS desktop alone (a
\`JAVA_HOME\`, a local SDK); an entry there with a shared entry's \`id\`
replaces it on this desktop only. Shape:

\`\`\`json
[{ "id": "apk", "name": "Release APK", "cmd": "./gradlew assembleRelease",
   "dir": "android",
   "params": [{ "id": "flavor", "kind": "choice", "options": ["prod", "dev"],
                "default": "prod", "hint": "which flavour" }] }]
\`\`\`

- \`cmd\` and \`dir\` may use \`{{param}}\`; each value is also exported as
  \`${param}\` (older: \`${olderParam}\`). \`dir\` is relative to the repo root.
- A \`choice\` gets \`options\`, or \`optionsCmd\` — a one-liner run in the repo root
  when the form OPENS (one option per stdout line, 6 s limit), so a monorepo's
  members are read, not copied into the file. One from a COMMITTED file runs only
  after the person taps approve once on the phone; an edit asks again.
- A parameter value is substituted verbatim and must be one line; a value with a
  shell metacharacter refuses the run.
- No \`default\` means an unattended run (a schedule) is refused rather than
  guessed.
- Builds run with \`CI=1\`; make the command non-interactive.

**What a build leaves behind is collected for you.** Outputs (apk, aab, ipa,
zip, jar, dmg, exe, deb, tar.gz, whl, …, found mostly under build/, dist/, out/,
target/, bin/, release/) are copied into \`.claude/outbox/\` under a name with
the repo, variant and the project's own version, and older builds of the same
artifact are removed. **So never copy a build artifact into the outbox by
hand** — a hand copy is a second copy nothing prunes. The rule is
\`${D}/artifacts.json\`: \`{ "collect": true, "prune": true, "keep": 3 }\`
(those are the defaults when the file is absent). In a repo that makes one app,
\`"together": true\` counts every variant and label as that app.

**Say which build you made.** Each build entry's row on the phone shows the
last build it produced — version, commit and build time — and the person
holds that line beside the app to check it is the one they are running. So
whenever a build produces something a person will install, publish or open
(a button run, or you running a release because you were asked), append ONE
JSON line to \`${D}/versions.jsonl\`:

\`\`\`json
{"name":"apk-dev","version":"1.4.0","sha":"a1b2c3d","dirty":false,"at":1793089186109,"channel":"beta","file":"app/build/app.apk"}
\`\`\`

- \`name\` is the artifact, stable across builds; the entry in \`${S}/builds.json\`
  names it with \`"artifact": "<name>"\` (absent, the entry's own \`id\`).
- \`at\` (epoch ms) is required; \`sha\` is \`git rev-parse --short HEAD\`, \`dirty\`
  true when uncommitted edits went into it; \`channel\` says where it went
  (\`dev\`, \`beta\`, \`store\`, \`installed on this desktop\`).
- **The same identity goes INTO the artifact**, somewhere the person can find it
  (an About line, a settings footer, a tooltip): bake version, sha and build time
  in at build time and record exactly those, so the two match. Put the line in
  the build script, not in your head — an agent's release and a button's run
  must both leave it. If this repo has no such line yet, add it when you next
  touch its build.
- **Every build carries a NEW version — uncommitted rebuilds included.** A
  version derived from the commit count (or a fixed \`versionName\`) stays put
  while the person iterates on uncommitted edits, so two different APKs both
  read "0.1.5" on the phone and nobody can tell which one is installed. For an
  Android app raise \`versionCode\` AND \`versionName\` on every build — e.g.
  \`versionCode = commits * 1000 + n\`, \`versionName = "0.1.<commits>.<n>"\`, with
  \`n\` counting the builds of the current commit (0 for its first), kept by the
  build script in \`${D}/\`. A lower \`versionCode\` than the installed one never installs.
  The phone flags a build that repeats an older build's version.

## Starting a server, or anything that keeps running

The person sees every program on this desktop in a list, sorted by who started
it, and has to decide about each one nobody can place. Start things so that it
is plain where they came from:

- **From this repo, by a script that is committed here** (\`npm run dev\`, a
  \`scripts/serve.sh\`, a build button), with the repo as its working folder.
  Never from \`/tmp\`, a scratch folder or \`Downloads\`, and not as a long
  \`python -c\` or \`node -e\`: those look like malware, and rightly so. A
  throwaway script is fine while you wait for it to end.
- **Listen on \`127.0.0.1\` only**, said explicitly (\`--host 127.0.0.1\`): many
  servers take every network by default, and then anyone on the same Wi-Fi
  reaches it. For the person's phone, put a front door before it:
  \`tailscale serve --bg --https=<free port> http://127.0.0.1:<port>\`. Never
  \`tailscale serve reset\`, and never take a front door that is in use
  (\`tailscale serve status\`).
- **Look before you take a port**: \`lsof -nP -iTCP:<port> -sTCP:LISTEN\`. If this
  repo's own server is there already, use it. If something else is, take another
  port and say which. Never end a program you did not start to free one.
- **One of each, and end what you started** when you are done, tests and browsers
  included; a test ends its servers even when it fails. If something is to stay,
  say so in your reply: what it is, its address, and how to stop it.
- **To survive a restart it needs a start item** (launchd, systemd). Add one only
  when the person asked for that, named after the repo, starting a committed
  script by its full path, and tell them its name.

## A reading of this repo's own, on its health charts

The phone's repo-health charts are ${N}'s readings, the same in every repo. A
repo may add numbers only it knows about itself in \`${S}/health.json\`
(COMMITTED; only the committed version runs, and a \`run\` waits for the
person's one approval on the phone before it ever runs):

\`\`\`json
{ "readings": [{ "key": "screenFixtures", "name": "Signals tested on today's screens",
  "means": "One sentence: what it counts and why it matters here.",
  "better": "higher", "unit": "signals", "run": ["node", "tools/x.mjs", "--reading"] }] }
\`\`\`

\`run\` is an argv list (no shell), run in the repo root once per refresh that
measures a new commit, 30 s limit, at most 12 readings. It must print ONE JSON
number or \`{"value": n}\` on stdout; when it cannot count, print nothing and
exit non-zero with the reason on stderr — never print 0 for "unknown". These
are drawn apart from ${N}'s and never enter the health index. A reading that
needs \`node_modules\` or a build fails when the person reads older days back in
a bare scratch checkout; add \`"scratch": { "linkNodeModules": true, "prepare":
["npm", "run", "build"] }\` (both optional, \`prepare\` an argv) to link this
checkout's \`node_modules\` into it and run \`prepare\` once per commit there,
approved with the readings and never run at HEAD.

The same file may change ONE of ${N}'s five index readings (\`size\`,
\`retouch\`, \`hatches\`, \`context\`, \`untested\`) instead of replacing the
whole engine — disable it, or measure it with the repo's own command:

\`\`\`json
{ "central": {
  "context": { "disable": true, "why": "CLAUDE.md here is generated from docs/" },
  "size": { "run": ["node", "tools/p95.mjs"], "why": "generated parsers are not ours",
            "means": "p95 lines per hand-written file" } } }
\`\`\`

\`why\` is required (without it the entry is ignored, and the phone says so).
A disabled reading is still drawn, marked disabled, and leaves the index
mean. An override runs like a reading above — at HEAD only, same limits — and
must print the number in the central reading's own unit, lower = healthier
(\`retouch\` and \`untested\` as a fraction 0–1, \`hatches\` per 1,000 lines,
\`context\` in chars, \`size\` in lines). It has no history before its first
refresh. Any change here — adding, removing, or editing a \`run\` — makes the
index CARRY that week instead of comparing it, so a tweak never reads as the
repo getting healthier or worse; expect one flat week, not a jump.

## An app on the person's phone: build → download → install

When the person asks whether their app "updates itself", or to "put it on my
phone", this is the whole chain. Answer from it, never from general Android
knowledge — the general answer ("Android always asks, you'd need Shizuku or a
device owner") is WRONG here.

1. **Build through a button.** Only a run of a \`${S}/builds.json\` entry is
   collected into \`.claude/outbox/\` (see above). An APK you build with
   \`./gradlew\` in your own shell stays in \`build/\` and never reaches the
   phone — and copying it into the outbox by hand is the copy nothing prunes.
   So run the button yourself:

   \`\`\`sh
   curl -s --noproxy '*' "${base}/api/agent/builds?dir=$PWD"          # the buttons, with params
   curl -s --noproxy '*' -X POST ${base}/api/agent/builds/run -H 'content-type: application/json' \\
     -d '{"dir":"'"$PWD"'","id":"<button id>","key":"<unique-key>","params":{}}'
   \`\`\`

   It runs exactly as a tap would and shows on the phone's Builds sheet. \`key\`
   makes it once-only (a retried curl is the same run). Buttons only: an id that
   is not in \`builds.json\` is refused — add the entry first when there is none.
2. **The phone downloads it by itself** when the repo's rule takes it.
   Installing an app from ${N} once sets that: \`"apps": true\` in
   \`${D}/autopull.json\` fetches the newest APK of each app whatever the rest
   of the rule says. The rest is about every other file: \`{ "enabled": true,
   "scope": "outbox", "match": ["*.pdf"], "maxBytes": 0, "builds": true,
   "supersede": true }\` (\`scope\`
   \`outbox\` or \`repo\`; \`match\` is name globs, or paths when a pattern has a
   slash; \`maxBytes\` 0 = no cap; \`builds\` also queues build outputs;
   \`supersede\` keeps only the newest of the same artifact). A 90 MB APK is
   then already on the phone when the person looks, and a dead spot resumes.
   Usually set from the phone; change it only when asked.
3. **The phone installs it by itself — quietly after the first time.** In the
   sideloaded ${N} app (not the Google Play one), an app that was installed
   from ${N} once updates itself at the end of every later download. **The
   first install always shows Android's dialog, once; every later update is
   silent.** Silent needs all of: "Updates by itself" on for the app (the switch
   on its page in the Android apps screen, on from the first install), "Install
   unknown apps" allowed for ${N}, the FIRST install
   done by ${N} (an app first installed from a file manager, adb or Android
   Studio asks on every update — uninstall it once and let ${N} install it),
   and the same signing key every build (this desktop's one key; see the setup
   checklist). A refused silent install falls back to the dialog, never fails.

**You cannot see the phone's half** — which apps install by themselves, what is
installed, which app installed it. Never guess it: say which of the conditions
above are met on THIS side (a button exists, the rule takes the APK, one
signing key), and send the person to the app's own page: phone menu › Android
apps › the app. It says which version the phone has, holds the one button that
is due (Update, Install, Try again) and the "Updates by itself" switch, and can
build a new version. An app that needs the person is listed there under "Needs you".

## Work for later: a timed, chained or new-session prompt, or a backlog item

When the person asks for work LATER — "run this 3 h before the weekly reset",
"after that finishes, review it", "start a new session with this" — post it to
${N} instead of handing them text to paste. It lands in the repo's backlog on
the phone, marked as posted by an agent, where the person can edit or delete it
like any row they typed. **Only when they asked for later or scheduled work**;
never to split your own current task, and never a recurring rule (that is the
person's to set on the phone).

\`\`\`sh
curl -s --noproxy '*' -X POST ${base}/api/agent/intents -H 'content-type: application/json' \\
  -d '{"key":"<unique-key>","repo":"<repoId>","prompt":"<the whole prompt>",
       "when":{"kind":"window","window":"weekly","leadMin":180}}'
\`\`\`

- \`key\` makes it once-only: a retry with the same key returns the same row, so
  retrying a failed curl is safe. Pick a key that names the job (one key, one
  row, across both routes below).
- Where: \`repo\` (id from \`${base}/api/repos\`) or \`dir\` opens a NEW session;
  \`"session":"<id>"\` sends it into that live session instead. \`steps\` (a list)
  in place of \`prompt\` is a chain, one turn at a time. A finished session
  closes itself after some quiet hours; \`"closeWhenDone":true\` (soon after) or \`false\`
  (keep it) decides it for this one — only when they said so.
- \`when\`: \`{"kind":"now"}\` · \`{"kind":"at","at":"2026-10-02T09:00:00+02:00"}\` ·
  \`{"kind":"window","window":"session"|"weekly"|"<budget period id>","leadMin":N}\` (N minutes before
  that usage window resets, once) · \`{"kind":"after","id":"<intent id>"}\` (add
  \`"onlyIfOk":true\` to skip it if that one failed).
- The answer has \`id\`, \`state\` and \`fires\` — one line saying when. Tell the
  person that line. It still waits for their auto-fire switch and budget.
- **Just add it to the list, to run when the person says:** \`POST
  ${base}/api/agent/backlog\` with the same \`key\`, \`repo\`/\`dir\`/\`session\`,
  \`prompt\`/\`steps\` and optional \`label\` — no \`when\`. It never starts by
  itself; the person fires it from the backlog. Prefer this when unsure.
  **A script with no session** (a cron job, a findings collector) proposes
  work the same way, adding \`"proposedBy":"<script name>"\` (letters, digits,
  \`.\`, \`_\`, \`-\`) — it never needs a session. The phone shows it apart
  as a proposal with one push; the person fires, schedules or deletes it.
- **Say what it costs and what it is worth** — on every row you post, both
  routes: \`"estimate"\` (≤ 24 chars: the agent cost at list price and the wall
  time, e.g. \`"~$3 · 20 min"\`; a rough guess beats none, name a range when
  unsure, \`"~$2-8"\`) and \`"value"\` (\`"high"\`, \`"medium"\` or \`"low"\`: high =
  blocks a release, fixes something broken a person relies on, or protects
  data; low = a nicety). The phone shows both in front of the row's title. Read
  enough of the code to estimate honestly; leave one out rather than invent it.
- **Words for ANOTHER live session** (a go-ahead the person gave you to pass on, a
  reply): this route, \`"session":"<id>"\` with \`{"kind":"now"}\`, and read the row's
  state back before you say it arrived. Never type into another session over
  ${N}'s socket: an ok there means keys were written, not that a prompt
  started (a choice box on screen swallows them). When you tell the person about
  another session, give what it is about and its id: the phone's search finds both.
- \`GET ${base}/api/agent/intents\` lists what agents posted (both kinds); \`DELETE
  ${base}/api/agent/intents/<id>\` calls one off before it starts. Local only:
  it answers \`curl\` on this desktop, never a browser.
- **Run order.** Rows due at the same moment (one reset, one instant) run in
  queue order. \`GET ${base}/api/agent/queue?repo=<repoId>\` lists every waiting
  row — the person's too — first to run first, with \`seat\`, \`id\`, \`title\`,
  \`fires\`. When the person says which goes first (now, or when they ask you to
  schedule several), \`POST ${base}/api/agent/queue/order\` with
  \`{"ids":["<first>","<second>",…]}\`: those rows run in that order among
  themselves, rows not listed keep their seats. Only when the person asked for
  an order — it is their decision, and the phone marks it as theirs. Posting
  several in one go: post them, then set the order.

## Flagging your own session for follow up

When you FINISH with something the person must read or decide — a test you could
not fix, a call only they can make, a risky change to review — flag this session
with one line, so it is marked on the phone and they get a push. Most of all on
unattended, backlog or scheduled runs, where nobody is watching. Not for routine
success, and at most once per finished task. You can set the flag, never clear it.
A flag counts on the phone's bell as needing the person, so raise it only when they
must act: new crashes in a report, a failing check or push you cannot fix, a broken
environment (the API unreachable, a tool missing), a decision only they can make.
Never for a run that went fine or found nothing new — the transcript and the outbox
already hold that.

\`\`\`sh
curl -s --noproxy '*' -X POST ${base}/api/agent/followup -H 'content-type: application/json' \\
  -d "{\\"dir\\":\\"$PWD\\",\\"reason\\":\\"migration needs your call: drop the old column?\\"}"
\`\`\`

Your own session id is in \`$${SESSION_ID_ENV}\`: when two sessions share the folder, add \`"session"\` set to it.

## Usage and the weekly budget

You CAN read the account's usage meter, the same reading the phone shows (read-only, starts no probe):

\`\`\`sh
curl -s --noproxy '*' ${base}/api/usagenow
\`\`\`

\`usage.weeklyPct\` / \`usage.sessionPct\` are percent used, \`weeklyResetAt\` / \`sessionResetAt\` epoch ms, and
\`checkedAt\` when the host last read them. \`null\` means not known, never 0. \`budget.weeklyMax\` is the owner's own
stop line, if set. When asked to stop at N% of the week, check this between work packages (never in a tight loop)
and stop starting new ones once \`weeklyPct\` reaches N; if it stays \`null\`, say so instead of guessing.

## Crash and exposure findings

List this repo's OPEN crash groups and exposure findings (each has a \`triageId\`; add \`all=1\` for accepted and
fixed ones and for marks whose group is not in today's reading):

\`\`\`sh
curl -s --noproxy '*' -G ${base}/api/agent/exposure --data-urlencode "dir=$PWD"
\`\`\`

When you start on one, mark it \`investigating\`; once the fix is built and the version that carries it exists (the
manifest or package version you bumped), mark it \`fixed\` with that version. \`fixed\` needs a crash group that has an
app version; for anything else say \`seen\` or \`investigating\`. A mark needs a live session in this folder (as the
follow-up above); name yours with \`"session"\` set to \`$${SESSION_ID_ENV}\` when two share it.

\`\`\`sh
curl -s --noproxy '*' -X POST ${base}/api/agent/exposure/triage -H 'content-type: application/json' \\
  -d "{\\"dir\\":\\"$PWD\\",\\"triageId\\":\\"<triageId>\\",\\"state\\":\\"fixed\\",\\"fixedIn\\":\\"1.2.3\\",\\"commit\\":\\"<sha, 7-40 hex>\\"}"
\`\`\`

You cannot clear a mark: that stays the person's.

## Delegating to a paired desktop (a peer), and what comes back

Only when the person asked for work on another machine ("test this on the PC"), and only if
\`GET ${base}/api/peers\` lists that peer. You never get a shell there. A job is a prompt that
opens ONE session on the peer, in a fresh detached checkout of a commit you pushed.

1. **Push first.** Commit, then push the branch to origin. The peer fetches from the shared
   remote; nothing is copied from this machine. A branch that is not on origin is refused here and
   nothing is sent.
2. \`POST ${base}/api/agent/peer/<peer>/intents\` with \`key\` (once-only, like the routes above),
   \`branch\`, \`commit\` (the pushed sha), \`prompt\` or \`steps\`, \`dir\` (your cwd; here, not the peer's), and optional
   \`peerDir\` (a path on the PEER, to pick one of two clones), \`label\`, \`closeWhenDone\`. \`GET\` and \`DELETE\` on the same path list or call one off. Tell the
   person the answer's \`fires\` line.
3. **What comes back:** ONE prompt in this session, marked as from the peer, holding the peer
   session's final answer (cut at a size cap, saying how much and which peer session holds the
   rest) and any \`.claude/outbox/\` files that answer names, fetched into this repo's outbox as
   \`.claude/outbox/peer-<peer>-<name>-<timestamp>.<ext>\`. It
   arrives when the peer's session finishes, which can be much later: the job waits for the peer
   owner's auto-fire switch and budget, and for a usage-limit reset. Do not poll; end your turn
   and say it is pending.
4. **Refused, as a sentence you get back:** no clone of this repo's remote on the peer (or two —
   add \`peerDir\` to pick), a version mismatch between the two hosts, an unreachable peer, a job aimed
   at the peer's own running ${N} checkout.
5. **Never restart the peer's ${N}.** A job's worktree (\`<clone>/.claude/worktrees/peer-<from>-<key>\`) is marked, and
   \`scripts/restart.sh\` and \`deploy/install-service.sh\` refuse there. Tests that start a host use their own port, never the live one.

## When the default branch takes changes only through a pull request

A push to the default branch can be refused as a protected branch or a repository rule
violation (GH013, GH006). That is the repo's rule, not an error to get around: never force,
never retry through another remote or token, never edit the rule. Commit on a branch named
\`wp/<short-slug>\`, push it with \`git push -u origin wp/<short-slug>\`, open the PR with
\`gh pr create --fill\`, and tell the person the PR URL. They merge it from the git screen on
their phone, where it already appears. Opening a PR is not a push to the default branch; merging
one, or switching auto-merge on, is the person's tap, so do neither unless they asked in words.

## A button of their own: a ${N} plugin

When the person asks for something on the PHONE that ${N} does not ship (a
button, a switch, a status line, a settings field, a suggested answer to a
choice box), the answer is a ${N} plugin. **It is not a Claude Code mod or
plugin**: the \`plugin-authoring\` skill and \`/plugin\` change Claude's own
interface, never the phone's.

- **Where it lives:** its own folder, never inside this repo's source unless
  the person says so: \`~/.config/${BRAND.configDirName}/plugins/<id>/\`, or any folder listed in
  \`~/.config/${BRAND.configDirName}/plugin-paths.json\` as \`{"paths":["<dir>"]}\` (so it can be its
  own git repo).
- **What it holds:** \`${BRAND.pluginManifest}\` (id, name, version, apiVersion, and
  the actions, toggles and settings the phone draws) and \`host.mjs\`, an ESM
  module exporting \`activate(api)\`. The phone draws what the manifest declares;
  a plugin ships no UI code.
- **The contract:** \`docs/plugins-api.md\` in the ${N} repo
  (github.com/${BRAND.githubOrg}/${BRAND.slug}). Read it before writing one;
  do not guess the API.
- **It loads when the host starts.** A new or changed plugin needs a host
  restart; ask the person for it rather than killing the daemon. A broken
  plugin is listed on the phone with its reason, never skipped silently.
- **Answering a box goes through the core's gate** (\`api.answer\`), never typed
  keys: permissions, plan/trust dialogs and anything destructive are refused there.

## Workspaces: where non-coding work lives

A ${N} workspace is a folder beside the repos for questions, research, documents and
ideas that are not code yet; each topic is a subfolder with its own outbox. When the
person is discussing an idea or task that fits no repo here, or asks to move it, suggest
a workspace topic on the phone instead of using this repo as a notepad.

## Everything else under ${D}/

\`${D}/\` is ${N}'s per-repo state. The files above are the ones you may edit
when asked. Leave the rest alone — including \`${D}/plan.md\` and
\`${D}/assess-*.json\`, which belong to the phone's assessment run.
`;
}

/**
 * The BODY of the skill a session in a WORKSPACE topic is handed (R-workspaces-006/007): what the
 * product can do for it, and nothing of a code repo's rules. `reposkill.ts` adds the frontmatter
 * and hands it over `--plugin-dir` (claude), or as `LaunchRequest.instructions` (any other CLI).
 *
 * SMALL on purpose: it is always-on text and a local model's window is 32-64k tokens. Capped at
 * 4.5k chars by `tools/reposkill.test.mjs`. A capability that does not fit here goes in the repo
 * text, and a workspace session may be told to move there.
 */
export function workspaceSkillBody(): string {
  const N = BRAND.displayName;
  const base = `$${HOST_API_ENV}`;
  return `
# Working in a ${N} workspace

This folder is a TOPIC of a ${N} workspace (or, for a session started at the top, the workspace itself): general work (questions, research, writing,
documents, files), not a code repository. ${N} runs this session on the desktop and a person
drives it from their PHONE, often away. **This is not a code repo: no build, push or PR
rules apply.** Never use git unless the person asks.

## The frame

- **Reader on a phone.** Answer short: the conclusion first, no recap. Anything long
  (a report, a table, a draft) goes in a file in the outbox, and your reply says what it is.
- **The person may be away.** Finish what you can without asking; when you must ask, ask
  once, in plain words, with the safe default named.
- **Work inside this topic folder.** Never write into a sibling topic or the folder above:
  each topic is its own subfolder and moves on its own. Say so if a task needs another topic.
- **No interactive programs, no secrets in files or chat.** Use non-interactive flags.
- **A server you start** listens on \`127.0.0.1\` only, and you end it when you are done.
- \`${base}\` names the ${N} host that started this session; empty means none did.
  Keep \`--noproxy '*'\` in every call to it, or a proxy set in this shell gets it.
- On a local model, web SEARCH is unavailable but WebFetch is: read a page the person
  named or whose address you know; say plainly when you could not look something up.

## Showing the person something: the outbox

- **\`.claude/outbox/\`** (in this folder) is what the phone's gallery shows; a new file
  there notifies the phone. Put reports, images, documents, recordings and exports here.
- **Name a file by its FULL path every time you mention it**: \`.claude/outbox/summary.md\`,
  never \`summary.md\` or "the file above". The phone turns that exact path into the
  picture or a download button.
- Files the person sent from the phone land in **\`.claude/inbox/\`**, and the prompt names
  them by path. Read them there; copy what you need, do not move them.

## Work for later

Only when the person asks for work later ("tomorrow morning", "after that finishes", "start a
new session with this"), post it instead of handing them text to paste. It appears in their
backlog on the phone, marked as posted by an agent.

\`\`\`sh
curl -s --noproxy '*' -X POST ${base}/api/agent/backlog -H 'content-type: application/json' \\
  -d "{\\"key\\":\\"<unique-key>\\",\\"dir\\":\\"$PWD\\",\\"prompt\\":\\"<the whole prompt>\\"}"
\`\`\`

\`key\` makes a retry safe. This only lists it; the person starts it. For a time, use
\`POST ${base}/api/agent/intents\` with \`"when":{"kind":"at","at":"2026-10-02T09:00:00+02:00"}\`
(or \`{"kind":"now"}\`); the answer's \`fires\` line says when, so tell the person that line.

## Flagging this session

When you finish something the person must read or decide, flag it with one line (a push
reaches them). Not for routine success.

\`\`\`sh
curl -s --noproxy '*' -X POST ${base}/api/agent/followup -H 'content-type: application/json' \\
  -d "{\\"dir\\":\\"$PWD\\",\\"session\\":\\"$${SESSION_ID_ENV}\\",\\"reason\\":\\"needs your call: A or B?\\"}"
\`\`\`

## Turning an idea into a project

If a topic becomes code, tell the person: the phone's "Make it a repo" moves this topic
folder out of the workspace into a git repository of its own. You do not move it yourself.
`;
}
