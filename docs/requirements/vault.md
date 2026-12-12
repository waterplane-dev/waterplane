# vault

### R-vault-001 · shipped
Plaintext credentials such as the gcloud login, Gemini API keys and dashboard session cookies are stored encrypted and released on demand only after fingerprint confirmation on the phone.
- asked: 2026-10-05
- shipped: 36b98edb, de056f3a, acee58dd

### R-vault-002 · shipped
Access to a vault secret can be granted in advance for a defined purpose and time window so unattended jobs can use it; a bounded grant lasts at most 24 hours and has a use cap; a standing grant (R-vault-052) is the one kind with no end until revoked.
- asked: 2026-10-05
- shipped: b1b78ee4

### R-vault-003 · shipped
Writing or deleting a vault secret requires phone approval that shows who is asking and which version gets replaced.
- asked: 2026-10-05
- shipped: c1f15e0c

### R-vault-004 · shipped
The recovery key is shown only on the phone sheet, never on the desktop's stdout; the user must retype one group to confirm they saved it.
- asked: 2026-10-10, 2026-10-11
- shipped: c3328ebb

### R-vault-005 · shipped
The vault is driven by buttons in the phone UI, including create and recover, with no need for the CLI. The sheet opens by itself when setup is needed, and a button moves between it and one desktop shell and back.
- asked: 2026-10-10, 2026-10-11
- shipped: d90771dd, 6b2b2674, d7a72bc7

### R-vault-006 · shipped
Existing secrets are found and migrated into the vault from vault UI components: the user picks individual secrets, stores and tries the vault copy, then purges the original or moves it back; an original is removed only after the vault copy is verified.
- asked: 2026-10-10, 2026-10-11
- shipped: 8548f748, 677bd4f6, 07829d62, 759de8ed

### R-vault-007 · shipped
The vault exports to a password-protected file or copy-pasteable text in kdbx, Bitwarden, OpenSSL and plain formats; the generated export password is shown on the phone, and the dialog says the export is only a copy and the vault stays encrypted and usable.
- asked: 2026-10-10, 2026-10-11, 2026-10-11
- shipped: 80b5f0d3, 677bd4f6, 9e42608a
- note: the Bitwarden file is proved against Bitwarden's own importer code on a fixture (27d23e69, test/export-bitwarden-importer.test.mjs, skips unless the bundle is built). A live import into an account has not been done; the server's field limits were read, not run, and only notes are checked against them.

### R-vault-008 · shipped
The Open now screen has an End all button that ends everything open.
- asked: 2026-10-11
- shipped: 9e42608a

### R-vault-009 · shipped
The vault's key exchange and sealing are quantum safe, using hybrid ECDH-P256 with ML-KEM-768.
- asked: 2026-10-10, 2026-10-11
- shipped: 50bfda54, c3328ebb

### R-vault-010 · shipped
The vault can be reset with `wp-secret reset` to start empty again.
- asked: 2026-10-11
- shipped: c3328ebb

### R-vault-011 · shipped
Each migrated secret gets a plain-language note, drafted by AI at migration time from value-free repo context, saying which actions need it and how long it stays in use.
- asked: 2026-10-11
- shipped: 9e8ad0d8, 089cda52

### R-vault-012 · shipped
A practice project with a short-lived practice key lets the user try the full vault workflow end to end.
- asked: 2026-10-11
- shipped: 07829d62, 759de8ed

### R-vault-013 · requested
The phone warns when the daemon, its binary or relevant code looks tampered with, based on checksums.
- asked: 2026-10-11

### R-vault-014 · shipped
Vault documentation lives in the repo and can later ship as an experimental public feature once the vault is trusted.
- asked: 2026-10-11
- shipped: a360ff1e

### R-vault-015 · shipped
Secret values never reach the AI model, including in later describe-again passes after the value is no longer at hand.
- asked: 2026-10-12
- shipped: 77b12dd5, ec147f72

### R-vault-016 · shipped
Secrets moved in by the scan are released only to the repos they were found in, by default: a copy found in a global place (a shell rc, `~/.npmrc`, `~/dev-secrets`) stays usable anywhere. The person sees that list on each row before moving and can widen it or set it to "anywhere"; an explicit empty list means anywhere, an absent one keeps what a replaced secret already had, and `wp-secret migrate` / `migrate-env` take `--repo` and `--any-repo`.
- asked: 2026-10-12 (owner: "different projects might need different Gemini API keys")
- shipped: 5f1ff3cb

### R-vault-017 · shipped
When two different values would get the same secret id, the ids carry the project name instead of a counter (`ledger-app.gemini_api_key`, `billing.gemini_api_key`); a numeric suffix is the last resort.
- asked: 2026-10-12 (owner: "different projects might need different Gemini API keys")
- shipped: 5f1ff3cb

### R-vault-018 · shipped
A secret shared by several projects can be split from the phone: one project gets its own key (a new value typed on the phone), that repo's `.env` references are rewritten to the new id, and the old key stops releasing to that repo — after one confirm and one fingerprint, with every path named on the card. The old key is narrowed only when every line was rewritten, and never to an empty list (it is then left unchanged and the card says so); the old key's leases and grants end. The new key does not inherit the old key's purpose note. Phone only for now. A repo whose file still holds the old key's original in plain text is refused in words (remove the original first); the split never rewrites a plaintext line.
- asked: 2026-10-12 (owner: "different projects might need different Gemini API keys")
- shipped: 5f1ff3cb

### R-vault-019 · shipped
The Repos screen shows which projects reference which vault credentials (from the desktop's own scan of `.env` references), which ones each credential is allowed for and when it was last used from there; every listed secret always carries its uses (an empty list means never used). Mismatches are flagged: a file names a secret this repo cannot get, a reference names no secret, or a credential is allowed here but never referenced or used.
- asked: 2026-10-12 (owner: "Allow me to see which projects use which credentials")
- shipped: 5f1ff3cb

### R-vault-020 · shipped
After a secret is moved in with its originals kept, the person can see which programs read those originals (a script that sources the `.env`, a dotenv loader, a compose `env_file`, a package script, a launchd / systemd / cron starter) and which of them start by themselves and so cannot wait for a fingerprint. The list is found by names and paths only and never holds a value; when nothing is found it says to check by hand, never "none".
- asked: 2026-10-12 (owner: after "remove original", my-service's `run.sh` would export the literal reference)
- shipped: 022320ee

### R-vault-021 · shipped
A reader can be rewired from the phone: the tap opens the Send sheet on one prompt, aimed at a new session in that reader's repo, and the person sends it (or not) — never through the backlog, and the row says "with a session" only once it was sent. The prompt asks it to start the program under `wp-secret exec`, commit only that file and report back. Nothing changes until that session commits; the prompt carries no secret value; the report is checked against git and a report from another repo is refused.
- asked: 2026-10-12 (owner); 2026-10-16 (owner: "not sent to the backlog but to a new session where the prompt is pre-populated and the user can hit send" — the backlog rows had run and gone, so nothing showed there)
- shipped: 022320ee

### R-vault-022 · shipped
A reader that starts by itself gets an explicit choice: keep plaintext (the default; "remove original" skips that line and says so on its card) or a long lease (an 8 h lease, asked once per restart on the phone; with no answer in 90 s the service does not start). The daemon's own key is one such reader.
- asked: 2026-10-12 (owner)
- shipped: 022320ee

### R-vault-023 · shipped
A rewire can be undone per reader or for the whole secret, by the same route (a prompt to that repo's session, then its report). "Move back" is refused, in words with the undo offered, while any rewire stands, so no program is left reading a vault copy that no longer exists. The "remove original" card names rewired readers first, then readers not yet rewired (and what they will receive instead of the key), then places kept in plaintext, and never refuses. From four places the card leads with the places that need work, says "no reader found" once, and keeps every place one tap away in the same order; a place that needs work is never folded.
- asked: 2026-10-12 (owner)
- shipped: 022320ee

### R-vault-024 · shipped
A stored secret's repos ("where it may be released") can be changed from the phone, on the secret's card: one fingerprint card says before → after, is loud when the change lets a repo get it that could not before, and names the leases and grants made from repos no longer allowed, which end. An empty list means any repo. A history row records it.
- asked: 2026-10-12 (owner: could not find the per-project features on the secret card)
- shipped: 5b78defa

### R-vault-025 · shipped
A secret whose original still sits in a project's file counts as used by that project (the file's git root), on Repos and on the secret card ("used by …", "still holds the original" vs "references it"), with or without a scan. The secret card opens "projects & credentials" cut to it and offers "give <repo> its own key" per project when two or more use it, or says why not.
- asked: 2026-10-12 (owner: "see which projects use which credentials")
- shipped: 5b78defa

### R-vault-026 · shipped
A program can ask the vault for a secret at the point of use through a one-file client (Python, Node) that keeps the value in process memory only; the phone card names the requester and its stated purpose; a denial, silence or a missing daemon is a typed error the program turns into a feature-level message, never a failed boot.
- asked: 2026-10-12 (owner: ask at the point of use, per-reader advice)
- shipped: c2171799 f430779c 2723cb65 887e6d05 2b6b079d

### R-vault-027 · shipped
A reader can be rewired to "fetch on use" from the phone like the other rewires (the Send sheet on one prompt, trailer, receipt verified against git including the vendored client file, undo by revert); move back refuses while it stands.
- asked: 2026-10-12 (owner: ask at the point of use, per-reader advice)
- shipped: c2171799 f430779c 2723cb65 887e6d05 2b6b079d

### R-vault-028 · shipped
Per reader the phone recommends ONE treatment with a one-sentence, value-free reason derived from how the code uses the key; without a recommendation nothing is guessed; a recommendation from before the code changed says so; the owner taps, nothing applies itself.
- asked: 2026-10-12 (owner: ask at the point of use, per-reader advice)
- shipped: c2171799 f430779c 2723cb65 887e6d05 2b6b079d

### R-vault-029 · shipped
Every treatment (ask at start, ask on use, 8 h lease, keep plaintext, allow in advance) is one tap away on the reader and says in one line what it means for the owner, in plain words; "allow in advance" is the existing grant, made from the reader, with its scope, cap and end on the card.
- asked: 2026-10-12 (owner: ask at the point of use, per-reader advice)
- shipped: c2171799 f430779c 2723cb65 887e6d05 2b6b079d

### R-vault-030 · shipped
A fetch nobody answers tells the program after 90 s that its card stays (R-vault-080); a card nobody answers is counted as denied (an ask a person started, R-vault-058, waits longer); "not now" on the card holds that request for a chosen time without further cards or notifications; repeated silence backs off; holds and backoffs are visible, liftable and in the decision log; simultaneous requests for one secret from one program make one card.
- asked: 2026-10-12 (owner: ask at the point of use, per-reader advice)
- shipped: c2171799 f430779c 2723cb65 887e6d05 2b6b079d

### R-vault-031 · shipped
A reference that names no secret in the vault can be pointed, from its flag on Repos, at a secret that is (ranked suggestion with the reason, e.g. a label naming the same env key), or the person is taken to store a key under that id; the line changes only after one fingerprint card naming the exact file, line and both ids, and only if the line still reads what the card showed.
- asked: 2026-10-12 (owner: "assign keys to projects that don't have one yet, e.g. the first service's Gemini key also to the tutor app")
- shipped: 8eff44eb 8150e74f e7aa1fb1 23c0f64f e83c3881

### R-vault-032 · shipped
From a secret's card, "use in another project" adds `KEY=wp-secret://<id>` to a `.env` file of a repo the desktop knows (key defaulted from the label, file default `.env`), after one card; when the secret's repos list excludes that repo the same card widens it and is loud about it; a key already holding a value or another reference is refused in words (migrate, or repoint); only `.env`-family files inside the repo, never a link, never `.envrc` or an example file; a tracked or un-ignored target is written but said.
- asked: 2026-10-12 (owner: same)
- shipped: 8eff44eb 8150e74f e7aa1fb1 23c0f64f e83c3881

### R-vault-033 · shipped
After a reference exists, the phone says in words whether a program in that project resolves it (calls `wp-secret`, carries the client, parses the reference, or starts under `wp-secret exec`), or only loads the file as text (then the no-code route `wp-secret exec --env-file` is named), or that nothing was found — never a false "it works"; the words say what was found, never that it works.
- asked: 2026-10-12 (owner: same)
- shipped: 8eff44eb 8150e74f e7aa1fb1 e83c3881

### R-vault-034 · shipped
An added or repointed reference has a one-tap undo while the line still reads what the desktop wrote (and the widening is narrowed back when the list is still as written); every card, refusal and undo is a decision/history row; `wp-secret use`, `repoint`, `use-undo` do the same from the desktop (`use` names the repo by path; core resolves it by realpath against the repos it lists, and a path it does not list is refused in words); pinned by `e2e/e2e-vault.mjs` 13b.
- asked: 2026-10-12 (owner: same)
- shipped: 8eff44eb e7aa1fb1 23c0f64f e83c3881

### R-vault-035 · shipped
A person who tried the vault out can put the desktop back as it was from the phone's Backup & recovery screen ("start over"): first a value-free list of what goes back where (every secret to the places it came from, every line the vault added put back), then ONE fingerprint card naming all of it; after it every secret is moved back (all or nothing across secrets — one place failing leaves every file and the vault as they were). **No stored secret is lost on the way:** after every write, every place of every secret is read again and compared with the vault's own value (one miss undoes every write and the vault stays whole); vault.json is then moved aside still encrypted, never deleted, and the phone keeps its key so that copy still opens; the phone asks for a current backup first (or an explicit "go on without a backup" tick); a secret with no known origin is deleted only when ticked AND the last backup holds it as it is now, and is named on the card. A standing rewire or a line edited since is a block in words and nothing is asked. An empty vault keeps the plain reset.
- asked: 2026-10-13 (owner: "a reset to before button … reset the whole vault finding and migration to how it was before"; then "this must guarantee that none of the stored secrets is accidentally lost on the way")
- shipped: db60343e

### R-vault-036 · shipped
An agent can create and keep a catalog of accounts: one record per account (service, role, username, password, url, notes, tags), the password sealed and the catalog readable on the phone without a tap. `wp-secret account ls` answers which logins exist by id and kind, like `ls` (owner decision 2026-11-05 (a)); which is admin, which is dead and when each was last used is `account ls --full --why TEXT`, one fingerprint card naming who asked and why (R-vault-098). The phone's account rows say when each was last used — "never" only when the use ledger is complete for that account's life, nothing when it cannot vouch.
- asked: 2026-10-14 (owner decisions, accounts plan); 2026-10-15 (last use on ls); 2026-11-05 (`account ls` narrows to ids and kinds)
- shipped: f5e0ae11 e15feefd b9eb457d 928c4de3 988da262

### R-vault-037 · shipped
An agent creates an account with one fingerprint (password from stdin or a no-echo prompt, never a flag), edits its catalog (note, tags, role, retire, revive) with none but journaled with who and what, and a note an agent adds never replaces one a person wrote; owner and exposure change only through the fingerprinted policy ask. Adding an account never replaces one: the add is create-only, refused in words by the desktop if the id exists at the card or at the commit. A username the credential scrub refuses stays refused, and the refusal names the way to keep it sealed.
- asked: 2026-10-14 (owner decisions, accounts plan); 2026-10-15 (create-only put, strict scrub)
- shipped: f5e0ae11 e15feefd b9eb457d 928c4de3 71b33c3c c8dcd3d7

### R-vault-038 · shipped
An agent uses an account only through a program: `exec --as ID` hands the program the username, password and url, never the agent's context; `get` of a program-only login is refused in words; a login marked as the owner's own is never auto-included in a repo window.
- asked: 2026-10-14 (owner decisions, accounts plan)
- shipped: f5e0ae11 e15feefd b9eb457d 928c4de3

### R-vault-039 · shipped
The owner exports every login as a real login item to KeePass (KDBX, with the otp field) or Bitwarden (type 1), reads the account catalog on the phone, and shows any login there after one fingerprint (program-only included: exposure guards only the agent's context) with copy in the app, wiped after a minute.
- asked: 2026-10-14 (owner decisions, accounts plan); 2026-10-15 (show releases any login)
- shipped: f5e0ae11 e15feefd b9eb457d 928c4de3 53350038 31285a6f b0959256 6c9e8005
- note: show + copy is untested on a device (the APK's clipboard read-back and clear above all).

### R-vault-040 · shipped
The Move in screen lists every secret a migration concerns — each stored secret with an origin, and each row of the last scan not yet in the vault — under to do, waiting for a session, done and set aside, each with the step it is at in one line. Opening one shows its five steps (move it in, find who reads it, decide each program, try the vault copy, remove the plain-text original) with the button for the current one; the step is derived from what the desktop reports, so leaving at any step and coming back resumes there. Programs are decided before the original is removed, and an original already removed while a program still reads it is listed first and says so. "Set aside" moves a secret to its own list (kept on the desktop, ids only, a history row each time), from which "bring back" returns it; a set-aside secret is not the home's next step.
- asked: 2026-10-16 (owner: "a per secret stepped setup wizard … resume per secret and see it easily at a glance where every secret stands and if it is in scope for such a migration or by user set to the other list from which it can also be removed again")
- shipped: 343f8254
- note: R-vault-101 makes it six steps (the sixth, "finish the removal", comes after removing the original).

### R-vault-041 · shipped
Adding a secret is one tap from the vault home, in every state where a put is possible (the desktop connected, the vault made, no enrol running), on the phone and in a laptop's browser; when it is not possible the home says why in words.
- asked: 2026-10-17 (owner: "that MUST be super easy for the user!!!")
- shipped: adac8cc4

### R-vault-042 · shipped
For the known kinds (npm token, GitHub token, environment variable, file) the add-a-secret screen fills the id, kind and label, so the person types a name and a value. An npm token also offers the `~/.npmrc` `${NPM_TOKEN}` line on the SAME fingerprint card, which names every file change; a line already holding another literal token is refused in words.
- asked: 2026-10-17 (owner: "that MUST be super easy for the user!!!")
- shipped: adac8cc4 f26ac238

### R-vault-043 · shipped
A value typed in another client's browser (a laptop's, or the desktop's own) travels to the desktop over the one WebSocket, waits in memory only until the phone approves, and is dropped on deny, timeout or restart. The phone's card names the paired device it came from (or a browser that is not a paired device) and its route; the desktop's own browser behind `tailscale serve` reads as Tailscale, loopback only at plain http://127.0.0.1. A device that is not the phone can at most propose a put: it cannot read or release anything.
- asked: 2026-10-17 (owner: "that MUST be super easy for the user!!!")
- shipped: a5a6d749 f26ac238 adac8cc4

### R-vault-044 · shipped
A project has one repo view in the vault, reached from the project's own "⋯" menu, from a "vault" count chip on its row (the count = what needs a person there, and the tap opens exactly those) and from the vault home's projects list: its links, its secrets by phase, its logins, and what is missing. Reading it needs no fingerprint of its own, only the phone's list being unlocked (R-vault-097); every reveal or use is the one existing fingerprint card.
- asked: 2026-10-17 (owner: "some kind of consolidated repo view.. where I have the link to the deployed thing, secrets relevant for dev, in prod at runtime, for deployment... And the accounts")
- plan: docs/analysis/vault/REPO-VIEW-PLAN.md §3
- shipped: 42d3d866 a1e321ba

### R-vault-045 · shipped
The repo view lists where the project is served and deployed, each link with where it was read from (`tailscale serve` matched to a port the repo declares, a URL named in the repo's own config or docs with file:line, or a link a person or agent typed), and an "open" on each; a link that was never probed says "not checked", never a status it does not know.
- asked: 2026-10-17 (owner: "the link to the deployed thing")
- plan: REPO-VIEW-PLAN.md §3.3
- shipped: 817d3ed8 42d3d866

### R-vault-046 · shipped
Each of a project's secrets sits under dev, runtime or deploy — stored when a person or agent set it, guessed from where it is referenced and its name when not, and "not sorted yet" when the guess would be a coin toss (never a wrong phase); the chips are filters over one list. Keys the project names that the vault lacks are listed as missing with a one-tap add; public-by-design names are counted apart, not listed as missing.
- asked: 2026-10-17 (owner: "secrets relevant for dev, in prod at runtime, for deployment")
- plan: REPO-VIEW-PLAN.md §3.4
- shipped: de1c70bb 817d3ed8 42d3d866

### R-vault-047 · shipped
"Find logins" in a project proposes login candidates from seed scripts, fixtures, `.env*`, compose files, README and docs — role, username, email and the file:line of each, never a password, length or digest — and the ticked ones are stored with ONE fingerprint, create-only, bound to that project, the desktop reading each password from its file itself so no model, transcript, push or plan output ever carries it. The same from the CLI (`wp-secret find-logins --store`). Originals are not removed; the follow-up (let the seed read it from the vault) is offered as a sentence a person hands to the project's agent.
- asked: 2026-10-17 (owner: "a button that helps to find and store … user login credentials … for this locally hosted page")
- plan: REPO-VIEW-PLAN.md §4
- shipped: 3802cdd0 817d3ed8 5adaecd8 5649140a

### R-vault-048 · shipped
A login has an email beside its username, end to end: the record (unsealed by default, sealable like the username), `account add --email`, `exec --as` handing the program `ID_EMAIL` (and `ID_USERNAME` falling back to the email when no username exists), the phone's form, list and shown login, and both export formats.
- asked: 2026-10-17 (owner: "accounts with usernames and passwords and email")
- plan: REPO-VIEW-PLAN.md §3.7
- shipped: de1c70bb e97d3aa4 a1e321ba

### R-vault-049 · shipped
The Logins row is on the vault home in every state (not enrolled: it says "pair the phone first" and opens Backup & recovery); "+ login" is reachable from the Logins screen whenever a put is possible; the home and `wp-secret status` say whether agents have the vault rule (`~/.claude/skills/wp-secret`) and install it from the phone with one tap and no fingerprint, never over a file wp-secret did not write; a project's setup checklist carries the same row.
- asked: 2026-10-17 (owner: "I don't see such a button yet and have no idea how to use it")
- plan: REPO-VIEW-PLAN.md §5
- shipped: 817d3ed8 e97d3aa4 a1e321ba

### R-vault-050 · shipped
Using a login on demand without autofill: on the phone, show (one fingerprint) gives email, username, password and "open <the project's link>" so copy → open → paste is the whole path, and the repo view names `wp-secret exec --as <this id>` per login for a terminal; no second fingerprint is asked on the same tap, and a login is never leased or windowed by the show.
- asked: 2026-10-17 (owner: "on demand switch [and with a] fingerprint show user login credentials"; "probably with an additional fingerprint to see or use a secret")
- plan: REPO-VIEW-PLAN.md §3.5–3.6
- shipped: e97d3aa4 42d3d866

### R-vault-051 · shipped
The vault's screens share one row grammar and the app's theme tokens: a fact is said once per screen, no pill per row, chips are tinted filters, one solid verb per screen or card, cards say what/to whom/until when with the rest folded, the fingerprint button is labelled with its verb, a card that was answered becomes its receipt in place, empties are one sentence with one verb, mono only for ids, keys, paths and commands, icons mapped once. While a card waits, the home has no headline of its own: the request sits under "waiting for you", and the kept line stands apart from it. - plan: REPO-VIEW-PLAN.md §10
- asked: 2026-10-17 (owner: "if you have good ideas on How to make the vault UI more intuitive and sexy. Do it!")
- asked: 2026-11-03 (owner: "wrong /confusing wording. The release request is in the section below")
- shipped: 2fb07096, 08842d9d, 55291043, 6a2a7447, 6bde8c54

### R-vault-052 · shipped
A standing grant: "until I revoke" is the last entry of every release card's picker (never the default), also reachable from the CLI and the project window. It has no end until revoked from the phone or CLI; only its scope (never a value) is kept on disk, so after a desktop restart it is dormant and ONE re-arm card re-arms every dormant grant with one fingerprint. Every scope is visible and removable on that card before the fingerprint; a declined re-arm goes quiet (15 min) and the next request asks with an ordinary card; "lock now" ends standing grants for good. A secret that reaches the whole account or more is never held this way (R-vault-099).
- asked: 2026-10-18 (owner: the ledger-app service rang the phone 22 times in one morning)
- plan: STANDING-GRANT-PLAN.md
- shipped: 4d60c3f3 8b1eb9d9 a5d8ae71 6e69beb2 d3bd292a 6064f010

### R-vault-053 · shipped
One fingerprint for a whole project: a standing repo window over every secret the project uses (known readers, `wp-secret://` refs in its `.env` files, `allowRepos`), re-widened at each re-arm; a program not listed asks once and offers to join. A fetch release card with no known readers offers a one-program window. A secret that reaches the whole account or more is not put into a window by the rules (R-vault-099).
- asked: 2026-10-18 (owner decision 7)
- plan: STANDING-GRANT-PLAN.md §3.4
- shipped: a5d8ae71 d3bd292a 6064f010

### R-vault-054 · shipped
Boot unlock without the phone: per secret, opt-in, off by default, macOS only. A desktop-held copy of that secret alone, sealed under a key in the Keychain readable only by the vault's helper, lets a standing grant whose secrets are enabled re-arms (in part, per secret, R-vault-055) at boot with no card; the vault key is never on the desktop; the card states what is given up; a rebuilt helper never raises a dialog (boot unlock is off until switched on again). Boot unlock is refused, in words, for a secret that reaches the whole account or more (R-vault-099).
- asked: 2026-10-18 (owner decision 6)
- plan: STANDING-GRANT-PLAN.md §5
- shipped: 8b1eb9d9 3a741821 d3bd292a 6064f010

### R-vault-055 · shipped
A standing grant is armed per secret: at boot the boot-unlocked secrets of a dormant scope re-arm without the phone, the rest wait for the card, which lists only the waiting ones and says how many are already armed ("3 of 10 armed at boot"); one row, one fate — revoking any part ends the whole standing grant.
- asked: 2026-10-18 (owner: the ledger-app morning, follow-ups lesson 1)
- plan: FOLLOWUPS-PLAN.md §1
- shipped: 695184f7 cb01edb3 9ad5cc3f fbc2a492

### R-vault-056 · shipped
`npm run restart` does not drop armed standing grants: they cross it in memory through a short-lived, detached courier process (never a file, never the Keychain, never argv or the environment), taken by the new host once, ≤ 120 s, judged per secret against `standing.json`, and armed with no card and one decision row. A reboot, a crash, a missed window or `WP_VAULT_NO_HANDOFF=1` forgets them and the re-arm card asks; a refusal is said in words. Bounded grants and fetch leases are not handed over.
- asked: 2026-10-18 (owner: the ledger-app morning, follow-ups lesson 2)
- plan: FOLLOWUPS-PLAN.md §2
- shipped: 695184f7 cb01edb3

### R-vault-057 · shipped
A program started with `python -m X` is the program `X` (`uvicorn`, `backend`), not `__main__.py`: the vendored Python client (v2) reports the real module and the host names a `__main__.py` by its package directory. A stored `__main__.py` window entry is rewritten to its one reader's module name or dropped, said in words on the next card.
- asked: 2026-10-18 (owner: the ledger-app morning, follow-ups lesson 3)
- plan: FOLLOWUPS-PLAN.md §3
- shipped: 2ae10fea 695184f7 cb01edb3

### R-vault-058 · shipped
An ask a person started (`wp-secret grant`, boot unlock, re-arm, a login shown on the phone, and since 2026-10-25 every change typed at the desktop: store, remove, export, policy, assign, purge, restore, reset, practice) waits until answered or cancelled (24 h cap), not 90 s; its card says "waiting for you · since 10:12" with no countdown and how it ends; Ctrl-C in the CLI withdraws it as "cancelled from the desktop" and exits 130, and the CLI prints the host's "still waiting" lines. A program's ask keeps 90 s for the program (R-vault-080) and the backoff ladder.
- asked: 2026-10-18 (owner: the ledger-app morning, follow-ups lesson 4)
- plan: FOLLOWUPS-PLAN.md §4
- shipped: eab7d1d3 db8b2e05 cb01edb3 fbc2a492

### R-vault-059 · shipped
Once per host start, if a standing grant is still dormant after the hand-over and boot unlock, the host raises ONE re-arm card (a person wait, one notification) that says why it came (reboot, hand-over missed, partly armed); `wp-secret rearm` does it on request, joins a card already on the phone, and says "nothing is dormant" when there is none. Declined goes quiet as before.
- asked: 2026-10-18 (owner: the ledger-app morning, follow-ups lesson 5)
- plan: FOLLOWUPS-PLAN.md §5
- shipped: db8b2e05 cb01edb3 fbc2a492

### R-vault-060 · shipped
When the same secrets, project and program have asked three or more times in 24 h and the card offers "until I revoke", the card says so in one line with a verb that only picks that entry; nothing is ticked or approved by it. Known gap: the repo view's "asked N× today" line has no host field yet.
- asked: 2026-10-18 (owner: the ledger-app morning, follow-ups lesson 6)
- plan: FOLLOWUPS-PLAN.md §6
- shipped: cb01edb3 9ad5cc3f fbc2a492

### R-vault-061 · shipped
One Android notification per scope: a plugin's `notify({tag})` replaces an earlier notification with the same tag (namespaced per plugin); the vault tags release asks by secret set, project and program, so 22 asks from one program are one notification. A settled card does not clear its notification yet.
- asked: 2026-10-18 (owner: 22 notifications in one morning)
- plan: FOLLOWUPS-PLAN.md §7
- shipped: eab7d1d3 4c7dc432 cb01edb3

### R-vault-062 · shipped
Demo mode shows the vault: a fixture of value-free cards (release with advice, grant, re-arm incl. a partly armed scope, boot unlock) and standing rows, whose verbs say "demo: nothing is released here" instead of pretending to work.
- asked: 2026-10-18 (owner: follow-ups lesson 8)
- plan: FOLLOWUPS-PLAN.md §8
- shipped: eab7d1d3 c5f90c0f 9f5988f6
### R-vault-063 · shipped
All items nested beneath a repo in the vault plugin can be collapsed and expanded, as in the main view.
- asked: 2026-10-15
- shipped: 3ec53e81e

### R-vault-064 · requested
When an app needs a vault secret whose original was already removed, the phone prompts the user to release the key instead of the app failing silently.
- asked: 2026-10-16

### R-vault-065 · shipped
Each secret in the vault's list shows its migration step and its last use, and tapping the status line opens its steps.
- asked: 2026-10-16
- shipped: 084d2c55, 805a35f6

### R-vault-066 · requested
Vault approval can use Windows Hello, Touch ID, Face ID, WebAuthn security keys or a native Mac app as approvers, beside the Android Keystore, never syncing keys between devices, working over localhost and plain LAN without Tailscale, and for any user's setup.
- asked: 2026-10-17, 2026-10-24, 2026-10-24
- note: the laptop-browser half over plain LAN is R-security-033 (a certificate of its own, steps in docs/install.md). The browser's WebAuthn approver is R-vault-183 to 186 (built, not committed, no real Windows browser tried); the native Mac approver is not built.

### R-vault-067 · shipped
The vault can hold an old developer key protected by an additional password, usable to publish and release artifacts.
- asked: 2026-10-17
- shipped: 3fc7cb4d

### R-vault-068 · shipped
The secrets scanner detects names ending in SALT (e.g. IP_HASH_SALT) as secrets, but not SALT_ROUNDS.
- asked: 2026-10-17
- shipped: 0f5eb13b

### R-vault-069 · shipped
The secrets scanner ignores .example template files.
- asked: 2026-10-17
- shipped: 8548f74

### R-vault-070 · shipped
On the vault's Move in screen each secret row shows its id and one line per source, with the facts and what changes folded, so it reads at a glance.
- asked: 2026-10-17
- shipped: b5d577d3

### R-vault-071 · shipped
The fingerprint confirm popup never sits at '0 waiting' after a confirm; it shows only while at least one card waits.
- asked: 2026-10-17
- shipped: e4300056

### R-vault-072 · shipped
Grant and re-arm cards show why each secret is requested, per secret.
- asked: 2026-10-18
- shipped: c85d0bd3, 26211dff

### R-vault-073 · requested
On the vault's step-by-step board the person can move all remaining secrets forward in one action instead of handling each one.
- asked: 2026-10-19
- note: Today only a per-place 'rewire all n' exists.

### R-vault-074 · shipped
On a device that did not approve a vault export, the backup card says in words that the generated password is only on the approving device and where to copy it; the password is never shown on the desktop.
- asked: 2026-10-19
- shipped: 13eab6dd
- note: The desktop never holds the password by design.

### R-vault-075 · shipped
The exported KDBX file opens correctly in a KeePass-compatible password manager.
- asked: 2026-10-19
- shipped: 80b5f0d3, e8ed1139, 27d23e69
- note: keepassxc-cli 2.8.0 opens a fixture file at the default KDF and shows a login's fields, its otp field and a correct TOTP code (test/export-kdbx-keepassxc.test.mjs). A real export has not been opened, and nobody has opened one in the KeePassXC window.


### R-vault-076 · shipped
A password asked on a shell's screen can be filled from a stored login: the masked field offers "from vault" (and, once a login filled that prompt on this desktop, "fill with <that login>" in one tap), only logins are offered, the logins the prompt names come first, one fingerprint card says what is filled and for which login, and the password lands only in the masked field — typed when the person taps Send, dropped if the prompt has gone. The masked value is never stored as a draft, in history or in the outbox, and sending it offline is refused.
- asked: 2026-10-20, 2026-10-20
- shipped: 97e0ee27, 094ee9dd

### R-vault-077 · shipped
On the live desktop, the protected typing box can be filled from a stored vault login (one fingerprint), and the password is never kept as a draft.
- asked: 2026-10-20, 2026-10-20
- shipped: f006c44b

### R-vault-078 · shipped
The vault refuses to release a secret when the grant has expired, the repo or purpose does not match, the vault is locked, or the standing grant was revoked, and tests cover each refusal.
- asked: 2026-10-21
- shipped: 30ff6133

### R-vault-079 · requested
gcloud CLI credentials are stored in the vault, and no unvaulted copy remains on the machine.
- asked: 2026-10-22

### R-vault-080 · shipped
A program's release card (`exec`/`fetch`) outlives the program's 90 s wait: the program hears that the card stays and to run again after approving; the card stays on the phone 90 min, a rerun meanwhile joins it with no new card or notification, and an approval after the program stopped waiting is kept 15 min for its next run (then its own lease time, or none for a secret released once).
- asked: 2026-10-25 (owner: "many secret approvals only wait 90 seconds … I don't look at the phone sometimes")
- shipped: de7b2650

### R-vault-081 · shipped
`npm run restart` does not drop live bounded grants and leases (late approvals waiting for their run included): they cross in the same memory-only courier as standing grants, each with its end and spent uses, and are restored only when a value-free check file written by the old process (HMAC under a key that exists only in the courier) vouches for them; anything else is refused in words in one decision row; a reboot or crash still drops them
- asked: 2026-10-26 (owner: "go ahead with item 1, design the check first")
- plan: docs/analysis/vault/FOLLOWUPS-PLAN.md §2.4
- shipped: bd3619f6 fc5f651c
### R-vault-082 · requested
Exposure watch reads Play vitals through a narrow Play service account key kept in the vault, usable only by the collector and not unlocked at boot; when its standing grant is dormant the row shows as absent with re-arm instructions instead of waiting. Every secret the watch uses is accessed through the vault.
- asked: 2026-10-26


### R-vault-083 · shipped
An approval card says which coding session on this desktop asked (its tab, repo and the person's own last prompt, matched by the desktop rather than reported), the agent's reason, and how often this scope was approved before; a request from a matched session that gives no reason is refused before any card, in words that tell the agent how to give one.
- asked: 2026-10-28 (owner decision 2026-10-29, vault-card-transparency P1–P3)
- shipped: b1639096 20b5938c 44b76f47

### R-vault-084 · shipped
An approval made from a matched coding session holds for that command in that session across its folders and worktrees until the session ends or the chosen time; a linked worktree counts as its main repo for grants and offers only when git's own back-link confirms it, and a temporary folder or worktree is never offered "until I revoke", with the reason on the card.
- asked: 2026-10-29 (owner decision, vault-card-transparency P5)
- shipped: 6fb0e9df 33e50899 44b76f47

### R-vault-085 · shipped
A program that is not a coding session (a launchd job, a cron line, a server, a script) can be registered with what it does, when it runs, its command, its folder, the secrets it takes and why; registering and removing from the command line each take one fingerprint on the phone, a tap on the phone removes one, and a registration allows nothing by itself.
- asked: 2026-10-29 (owner decision "build all", vault-card-transparency P8)
- plan: docs/analysis/vault/CONSUMERS-PLAN.md
- shipped: 07b52bcc

### R-vault-086 · shipped
A release card no coding session asked for names the registered program it matches (by command and folder, worktrees included) with its stated reason, or says loudly that the program is unregistered; an unregistered program is never offered "until I revoke", and the card says how to register it.
- asked: 2026-10-29 (vault-card-transparency P8)
- plan: docs/analysis/vault/CONSUMERS-PLAN.md
- shipped: 07b52bcc

### R-vault-087 · shipped
A card no coding session asked for shows what the desktop itself knows about the request: what launched it (launchd with its reported label, cron, a terminal shell, a tmux pane, another program), that it came minutes after the computer or the waterplane host restarted, that it is outside the scope's usual hour, and how many days since it last asked; each fact is left out when it cannot be told.
- asked: 2026-10-29 (vault-card-transparency P8)
- plan: docs/analysis/vault/CONSUMERS-PLAN.md
- shipped: 07b52bcc

### R-vault-088 · shipped
A repeated ask for the same secrets and command from the same matched coding session, made from another folder or worktree while its card is still open, waits on that card instead of raising a second one.
- asked: 2026-10-28 (vault-card-transparency P5, review 1 L2)
- shipped: 07b52bcc

### R-vault-089 · shipped
The vault has one Use › Users screen listing every coding session holding values, every registered program, every standing and timed grant, and every unregistered program that asked in the last 14 days, grouped by kind; each row says who, the reason given, which secrets, the last recorded use and how many times it asked this week, and carries its own revoke or remove (confirmed once); an unregistered program says in words why it has nothing to revoke.
- asked: 2026-10-29 ("better and more ui … a review of all current users", vault-card-transparency P9)
- plan: docs/analysis/vault/CONSUMERS-PLAN.md
- shipped: 7a89c2a0

### R-vault-090 · shipped
That screen marks, as offers it never acts on, a user unused for 14 days (said only when the desktop's use record reaches back that far), a registered program whose reason is older than 30 days ("confirm or remove"), and a user with no reason; each mark is a filter chip above the list whose count is exactly the rows it shows, with "n of N" and a clear. A program's "confirm reason" is one tap that records the confirmation.
- asked: 2026-10-29 (vault-card-transparency P9)
- plan: docs/analysis/vault/CONSUMERS-PLAN.md
- shipped: 7a89c2a0

### R-vault-091 · shipped
The screen is reached from the vault home (the Use row, with its count) and from every release card's fold ("see everyone using this secret"), which opens it cut to that secret.
- asked: 2026-10-29 (vault-card-transparency P9)
- shipped: 7a89c2a0
### R-vault-092 · shipped
The vault approval key also appears inside the session that needs approval, not only in the main view.
- asked: 2026-10-30
- shipped: 0fd3168e

### R-vault-093 · requested
Secrets are stored only in the vault and do not appear in other places in the vault plugin.
- asked: 2026-11-02


### R-vault-094 · shipped
Each vault's key on a phone is its own: one phone can hold the keys of several desktops' vaults, and a second desktop's vault never replaces or deletes another vault's key. Keys of vaults made before this keep working with no re-enrol and are never deleted automatically.
- asked: 2026-11-03
- shipped: d974977a

### R-vault-095 · shipped
A vault approval does not need Tailscale: it works on the desktop itself (localhost) and from a phone on the same Wi-Fi. On the Wi-Fi the app allows the fingerprint only over a route that proves it reaches the paired desktop (the pinned encrypted link, R-connection-032); over plain Wi-Fi it refuses in words (R-security-021). The optional browser route (the desktop's own certificate for one name, `waterplane lan-cert`) is R-security-033.
- asked: 2026-10-24 (owner: the vault must work without Tailscale, on localhost and LAN)
- shipped: ce1e392c, 1da2c03a, db775c2b
- note: MULTI-DEVICE-PLAN.md WP4 says what is done and what stays optional. Not tried on a phone; the browser certificate is not tried in a real Windows browser.

### R-vault-096 · shipped
`wp-secret ls`, the one door an agent on the desktop can ask without a tap, answers ids and kinds only: no label, note, repo path, purpose, lease policy, assigns, original or reach. The phone's list is unchanged and still has all of them. A command that needs one more fact asks for it by name: `account ls` the logins by id and kind (the columns are `account ls --full`, R-vault-098), `readers`, `advise`, `rm` and `purge-original` the kept original of the one id named, and `use-undo ASSIGN_ID` lets the desktop find the secret. R-vault-036 follows: `account ls` is narrow too (owner decision 2026-11-05 (a)). `repo show` is narrow too: a repo's logins by id and the `exec --as` line, no catalog column (service, role, username, email, owner, state, tags are `repo show --full --why TEXT`, R-vault-098).
- asked: 2026-11-04 (owner decision 1 of the exposure challenge: narrow the socket `ls`; "ids and kinds only" 2026-11-05)
- shipped: 23c6d1d4
- note: `host/sockview.mts` is the one place the views are cut (`ls`, `accounts`, `origin`, and `repoView`, which takes any directory the caller names and so would hand every referenced secret's label back: no secret label, window labels or why, a login by id only, its columns being `fullRepoViewFor` behind a fingerprint); the `origin` read is per id, so a sweep over ids can still read the original of a secret that has one.

### R-vault-097 · shipped
The vault's list is hidden on a phone until it is unlocked with a fingerprint, and the desktop enforces it, not the app: while a phone's window is closed, `vault.list` answers only the cards waiting, the enrol, the recovery key and the export file offer; the history, users, consumers, day ledgers, a project's repo view, a scan's rows and a migration's report are refused with one sentence; and the lease push carries no rows (a content-free tick, sent only while some window is open). The unlock is a fresh single-use nonce from the desktop, one fingerprint on the phone, and an HMAC under the host-binding key as the only thing sent back (the vault key is zeroed on the phone and never leaves it). The window is per paired device, stays open while the app is in front (a beat every 15 s), and closes a minute after the app goes to the background or after "lock"; a restart closes every window. Waiting cards, the enrol and the recovery key are never behind it, so a closed window never blocks an approval. The lock says what is hidden and what is not, never "safe"; a phone that cannot do a fingerprint says why in a sentence. It does not stop a program of the same user on the desktop (it holds the binding key, and `wp-secret ls` is its own rule, R-vault-096) and it is not a second lock on approving: that stays one fingerprint per card.
- asked: 2026-11-04 (exposure challenge F2); owner built it in full 2026-11-05 despite the replan's suggestion to cut it
- shipped: aff45d98
- note: `shared/wire/view.mts` is the contract and holds the one list of which method is gated, cut or open (`test/vaultviewgate.test.mjs` fails for a new method until it is placed). Phone seam: `web/viewprove.ts` takes any "unwrap under a fingerprint" function; Android passes the shell's existing `unwrap`, so no new APK, and iOS passes its own. View-for card (2026-11-09, host half built, phone/web half not yet): a locked SCREEN (a paired browser, or the desktop's own browser as `-:loopback`) calls `vault.viewAsk`; every phone's `vault.list` then carries a `viewFor` card naming it (name, kind, how it arrived, host) and saying nothing is released; the phone answers `vault.viewGrant` with the same HMAC-only proof (the vault key never leaves it), which opens only the slot that card names, for as long as that screen keeps beating (`viewKeep`); a phone locks one screen with `vault.viewCloseFor`. A screen with no sign-in of its own (`-:tailscale`, `-:lan`, `-:unknown`) is refused in words (set the desktop password), since opening it would open every such screen. `wp-secret` on the desktop still gets no more than `ls --full` after its own card. `ViewGate.open` now checks every enrolled device's HB, not only the first. Tests: `test/vaultviewfor.test.mjs`. Gated too: the id-keyed edits and reads whose answer comes from the catalog (`vault.accountUpdate`, `setPurpose`, `rewireDraft`, `rewirePrompt`, `rewireMark`, `rewireSent`, `keepPlace`, `setAside`, `setPhase`, `repoLink`, `repoUnlink`, `consumerConfirm`). A caller with no device id is keyed by `kind`, so a loopback tab is not the tailnet phone's window; two same-kind callers with no id still share one. The phone locks itself `VIEW_WINDOW_MS` after the last answer that said open (`web/viewlogic.ts`), keeps a scan's and a migration's ids through a lock and re-reads them on unlock, and the head's list lock (`hide` glyph, "close the vault") is a different verb and glyph from the kept rows' "lock now".
- note: not yet tried on a real phone.

### R-vault-098 · shipped
An agent that needs more than ids and kinds can ask for it once: `wp-secret ls --full --why TEXT`, `wp-secret account ls --full --why TEXT` and `wp-secret repo show [ROOT] --full --why TEXT` (the logins one named folder uses) raise one fingerprint card that names the asking session, the folder and the agent's own words, and says what the one command would print (labels, notes, policy, reach, assigns, the login columns, the folder it names for `repo show`; never a value). Without `--why` nothing is sent (the CLI and the socket both refuse it in words). On approval that one command prints the full read once. Nothing is kept: no lease, no window, no state, so the next `ls` is ids and kinds again; a denial or silence prints nothing and is exit 77. The approval is a history row ("catalog", drawn as an approval in History, naming the session, folder and why), and the card is a person's to answer, never an automatic one (`PERSON_PURPOSES`). It does not stop a program of the same user on the desktop from reading `vault.json`: it makes the agent's route to labels a visible, one-time ask.
- asked: 2026-11-05 (owner decision (b) on plan package 6b); 2026-11-06 (`repo show` is the same door: its logins are ids, the columns are `--full --why`)
- shipped: aff45d98
- note: the socket op is `catalog { scope: "ls" | "accounts", reason }` (`host/catalog.mts`; the cut per scope is `fullLs` / `fullAccounts` in `host/sockview.mts`, an allow-list). The card is purpose `catalog` (`AskCard.catalogFull`); words in `shared/circumstance.mts` (`catalogQuestion`, `catalogWords`, `catalogVerb`).
- note: not yet tried on a real phone.

### R-vault-099 · shipped
A secret that reaches the whole account or everything, said by a person's or a measurement's rating or by its kind (never by a model's estimate, never because nobody rated it), is released per use or by a grant of at most 24 h: its release card offers no "until I revoke" and says why, a standing grant for it is refused in words, boot unlock for it is refused in words, and the rules never put it into a project window. A standing scope that already holds one loses it at the next start (or at a re-arm, for a secret no armed grant holds), and the re-arm card names the drop before the fingerprint when one is raised; nothing already armed, nor its row, is cut until the next start. The secrets list has a filter chip for those whose value is dated over 90 days (the date is `vault.json`'s and unsealed, so it says "dated"), its number exactly its rows. A live standing window that holds one is not offered a new program ("add to the window"); a timed window is. On by default; `WP_VAULT_TOP_REACH=off` in the host's environment turns the refusals off.
- asked: 2026-11-04 (owner: exposure plan package 5; decision 4, default on)
- shipped: f98a3d44
- note: Unrated secrets are not blocked.
- note: not yet tried on a real phone.

### R-vault-100 · shipped
The vault's catalog file (`vault.json`, format 4) is sealed: the secrets' labels, notes, kinds, policies and ratings are no longer readable in it. A key held outside the vault's data folder (a 0600 key file, the Keychain, the Secret Service or DPAPI) opens it, and the recovery key can put that key back. A plain vault is sealed by the first approval that opens the vault key, never at start; the key is stored and read back before the file is replaced, and older copies beside the file that still hold a readable catalog are counted and the setup sheet says so. This stops a copy of `vault.json` alone from showing what the vault holds, who it is for and how far each key reaches. The six files beside it that held labels, repos and commands (`CATALOG_SIDE_FILES`: history, consumers, standing, found, uses, repos) are sealed under the same key: each is read and moved at the same first-approval step that holds the vault key (once per process, atomically, opened again and compared before the readable copy is replaced, also for a vault an older release already sealed), written sealed from then on, and a locked catalog leaves them untouched (their rows stay in memory, the log says so); `scripts/unseal-catalog.mjs` writes them plain again for a rollback. A copy of the whole data folder still shows the day ledgers, `aside.json` and `boot.json` (`CATALOG_PLAIN_FILES`): secret ids, days, counts and times, no label, repo, command or value. It does not stop a program running as the owner on this desktop: it can read the key from the same store the daemon does. Without the key the desktop answers every read with one sentence ("sealed and this desktop has no key", with the way back) instead of "no vault yet" or "no secrets stored", and refuses every write.
- asked: 2026-11-05 (owner: exposure plan package 7, the sealed catalog)
- shipped: 29a1a3b4
- note: `host/catalogseal.mts`, `host/catalogkeys.mts`, `host/catalogmove.mts` (the first-approval migration, vault.json and `sealSiblingsWith`), `host/sidefiles.mts` (the six files' one mechanism), `shared/format/catalog.mts` (the phone's reader); tests `test/vaultcatalog.test.mjs`, `test/vaultsidefiles.test.mjs`, `test/webcatalogsealed.test.mjs`. The file's vault id, the phone's key wrap, the recovery wraps and its size stay readable.
- note: not yet tried on a real phone.

### R-vault-101 · shipped
Removing a kept original is a hold, not an instant deletion. The originals leave their places exactly as before, but each removed place is held for 1, 3 or 7 days (picked at removal, default 1; the CLI takes 1..30), with a sealed copy in the vault wherever the recorded recipe cannot restore the file exactly. During the hold, "put back" (one card) writes every held place of the picked secrets out again and the vault copy stays, with its leases, grants and uses; "move back" is the different verb that deletes it. When the hold ends the desktop looks at each held place without reading any value (as the vault left it, a file back, uses since) and sends one reminder with those value-free facts. "Finish" (one card) runs, after the fingerprint, a value scan of the places, shell history, git and snapshots; a place that still holds the value stays held and says so, the others lose their sealed copies and count as removed. Nothing finishes by itself. The phone says "hold n originals away — one card", shows an "n held" chip that filters the list, and the Move in screen has a sixth step. A hold is not secure erasure (APFS and Time Machine snapshots may keep the bytes), a scan cannot see a program that failed quietly, and a one-day hold will not catch a weekly job. `wp-secret migrate` without keep-original and `wp-secret migrate-env` hold too: two fingerprints, one to store, one to hold away, through the desktop (a denied second card removes nothing and everything stays stored with its original kept). The phone migration's remove-now holds too, with its sealed copies saved before any file changes, on its one fingerprint.
- asked: 2026-11-06 (owner: "move all secrets to a temporary location before wiping them … another scan and maybe a day or so until a reminder fires to finally remove them")
- shipped: 5e032830, 596289ae, a9b7b41a, 505fe62f
- note: plan `docs/analysis/vault/HOLD-PLAN.md`; `host/slices/holding.mts`, `host/holdwatch.mts`, `shared/format/hold.mts`; phone `web/holdlogic.ts`.

### R-vault-102 · shipped
Every login carries "copy password" and "show password" on its own row, on the accounts screen and a project's page, each one fingerprint every time. Copy puts the password on the clipboard without drawing it, its card says the clipboard, and the app clears it after a minute, or on coming back after that when the app was behind another; when the phone refuses that write, the shown login opens instead with its copy button. Every list in the vault draws each row as its own card; a list inside a card keeps hairlines. An account card opens on a tap, and a list of one is open.
- asked: 2026-11-06 (owner: "a copy password button with required fingerprint and auto wipe after 1 min accessible on that screen already"; "hard to see if many items are listed, where which item starts or ends")
- shipped: 55afb6a3
- note: not yet tried on a real phone.

### R-vault-103 · shipped
Each group on Use › Users carries a closed explanation of what that group may do without a card and what ends it. A registered program's says the registration is a name, not a permission or proof; an unregistered program's says its row is a record of asks, that its cards never offer "until I revoke", and how to register it. A row never claims nothing is kept for a program, because a lease or timed grant can be.
- asked: 2026-11-06 (owner: "ui need to explain the categories better"; "what's the effective difference for me as user and for the security?")
- note: not yet tried on a real phone.
### R-vault-104 · shipped
The vault home shows a big beta notice linking the README's status and limitations section.
- asked: 2026-11-03
- shipped: a3dfd3b5
- note: not yet tried on a real phone.

### R-vault-105 · shipped
Each host keeps its own vault key and secrets are not shared between hosts, so differing secret sets never conflict.
- asked: 2026-11-03
- shipped: d974977a

### R-vault-106 · shipped
The vault wording says which release request is waiting for fingerprint approval; the home has no headline of its own while a card waits.
- asked: 2026-11-03
- shipped: 9019509e

### R-vault-107 · shipped
The approval card shows how far a secret reaches, so a broad admin login is clearly marked as far higher risk than a narrow key; ratings are presented as fallible, never as safe, and the vault home shows an exposure screen with day-by-day series, opened behind the fingerprint view gate.
- asked: 2026-11-04, 2026-11-05
- shipped: 7638140e, 23c6d1d4, 700ae53e, aff45d98

### R-vault-108 · shipped
A private downscoping helper mints narrower credentials from a broad login, for one secret or a list, and stays private to the owner.
- asked: 2026-11-04, 2026-11-05
- shipped: 8b47cee3
- changed: 2026-11-08 (owner, journey spec Q4): "it can be shown to the user with a big disclaimer that this carries various risks and needs careful consider[ation] to hand such a thing to an agent". The helper is no longer owner-only: a wide secret's card offers `Make a narrower one`, behind a prominent warning that handing a broad login to an agent is risky and needs care; see docs/analysis/vault/JOURNEY-SPEC.md Q4.

### R-vault-109 · requested
The vault's secret handling works on Windows, Linux and Android, and later on iPhone, not only the macOS Keychain.
- asked: 2026-11-04, 2026-11-05

### R-vault-110 · shipped
The vault's Try it action produces an approval card and runs as seeded.
- asked: 2026-11-06
- shipped: e3503db1, 12601f21

### R-vault-111 · shipped
Secrets not yet rated can be rated by AI from the scan through a Describe button that works a batch at a time.
- asked: 2026-11-06
- shipped: c5c2fec6

### R-vault-112 · shipped
A credential that unattended apps and agents rely on can live in the vault under a standing grant, so they keep working as today while the vault can revoke it; a secret that reaches a whole account stays under R-vault-099's 24-hour limit instead.
- asked: 2026-11-06, 2026-11-06
- shipped: 8b1eb9d9, f98a3d44

### R-vault-113 · shipped
Vault dialogs use the full available width on a desktop screen instead of a narrow column.
- asked: 2026-11-06
- shipped: 2527495d

### R-vault-114 · shipped
Vault access grants cover apps' API keys on the developer machine and on-demand secrets for agents, not only coding agents.
- asked: 2026-11-06
- shipped: 07b52bcc, c84caaa2


### R-vault-115 · shipped
An agent can ask for several vault changes at once (store values, allow a program, switch on boot unlock, revoke) as one card and one fingerprint, with the steps drawn on the phone; a sequence that stops says which steps ran, and `wp-secret sequence` takes a plan file with no values in it and the values on stdin.
- asked: 2026-11-06
- plan: docs/analysis/vault/SEQUENCE-CARD-PLAN.md (built and reviewed 2026-11-06)

### R-vault-116 · shipped
A value `wp-secret exec` released is replaced by `[secret]` in piped output, raw and in common encodings, so a run does not put a key into an agent's transcript by accident; a terminal run is unchanged.
- asked: 2026-11-06
- plan: docs/analysis/vault/BROKER-PLAN.md
- shipped: bec04d4f
- not yet tried on a real phone: the card line for a run with raw output

### R-vault-117 · shipped
A key stored as proxied is never handed to a program: the program gets a local URL and a throwaway token, the daemon adds the real key and forwards only to that provider's fixed host, and every other way out of the daemon refuses it in words, except a backup.
- asked: 2026-11-06
- plan: docs/analysis/vault/BROKER-PLAN.md (built and reviewed 2026-11-06 by AI agents only; one provider, Gemini; not yet tried on a real phone or against the real provider)

### R-vault-121 · shipped
A service that asks the vault when a feature runs can use a proxied key: a brokered fetch gets a local URL and a throwaway token, lives the same life as an exec (under a lease, a grant, once, and across a restart, which ends the token and keeps the lease), and a plain fetch of a proxied key is refused in words naming `proxied()`. The broker keeps itself bounded (dead runs swept every 60 s, 3 tokens per run, 64 overall, a full broker refusing before anything is committed). The one-file client is version 3 (`proxied()`, `callProxied()`; a plain key answers with the value so a program can change before the key flips), a proxied key can be stored from a laptop browser as from the phone, "Who uses my secrets" counts the calls that went through the broker per secret, and a recover ends a re-arm card made for the old phone's key. A rewired program that carries an older client, and the older vault.json copies still readable, are named in words, never removed.
- asked: 2026-11-07
- plan: docs/analysis/vault/SERVICE-BROKER-PLAN.md (built and reviewed 2026-11-07 by AI agents only; not yet tried on a real phone or against the real provider)
- shipped: ddc51404, 7fbf9c76, 7335063a, 82cab601, 352e2546, d96fdf27, 357a7d60, c4c15986

### R-vault-118 · shipped
A rewire reaches the code that really reads the key, not just the line that loads the file: the advice is read from real reads in that program before a sibling program's or an error message's mention of the name, a fetch names those files and may change them (an uncommitted one records them for its undo), a key needed at boot is reported as such rather than forced, and a "not done" row goes once nothing there reads the file any more.
- asked: 2026-11-06 (owner: a screenshot of two red rows, "the root cause behind red need to be addressed")

### R-vault-119 · shipped
A card that would keep a secret open with no end or for a reboot says when that secret is not rated, that it is therefore outside the safeguard that stops the widest secrets being kept open, and where to rate it. Words only: nothing is refused for being unrated.
- asked: 2026-11-06 (owner: close the gaps from the vault comparison)
- shipped: 8bac6859, 88b1f43a
- note: refusing until rated is an open owner decision. Not tried on a phone; the card journey fails at HEAD for other reasons, so the rendered cards are unchecked.

### R-vault-120 · shipped
Many secrets can be rated from their estimates with one fingerprint, from the not-rated list on the phone only. Wide estimates that end nothing start ticked; narrow ones and any row that would lose a standing grant or a boot unlock start unticked and say what ends. The card lists every row, a secret that was removed, stored again or whose policy changed since the card refuses the whole card in words (nothing is rated), a row whose ends moved or whose proposal is gone is refused in words while the others are rated, and each rating records that it came from an estimate in a batch. No program or agent can start it.
- asked: 2026-11-07
- shipped: 5e15707c, 516ca2e7, 90fa3707

### R-vault-122 · shipped
The vault home has a search box that finds secrets, logins and projects as you type, by name, note, account details or allowed project, every typed word having to appear, never by value and never with a call to the desktop. A hit opens that one item, and Back lands on the same hits. A lock clears the box. Each secret's row in "reach over time" opens that secret too, except a secret no longer in the vault.
- asked: 2026-11-07

### R-vault-124 · shipped
Every secret's own card has "show value", "copy value" and "change value". Show and copy cost one fingerprint each and behave as a login's do: drawn for a minute or put on the clipboard and cleared after a minute. A value that is not text says so and points to a backup. A proxied key is never shown or copied, and its card says why; it can still be changed. "Change value" opens a form with the one value box, titled "change <name>", that keeps the secret's name, projects and how long it's kept. "Use it through the broker" appears only on a key whose name fits a host the broker knows, and opens the same form.
- asked: 2026-11-07 (owner: "I miss functionality to see, edit, copy the secret and I do find the marked button and the screen it opens extremely confusing")
- shipped: f4ed225a

### R-vault-123 · shipped
While a card is waiting, the locked vault's lock is one line ("vault closed", an "open" button and a `?` that opens the sentences), so the card is at the top of the screen. With nothing waiting it is the full box. A warning or a reason the phone cannot unlock is still said in text under the line.
- asked: 2026-11-07
- shipped: f4728145

### R-vault-125 · shipped
`wp-secret run c-ID` starts a registered program through the vault: the desktop runs the registered command in the repo's root with a scrubbed environment (only the basics, its secrets, and any `--env NAME` the person passes), the value is in the program and in no reply, its output is masked, it has no input or terminal, and the exit code is the program's own (77 denied; 125 not started, or unknown after a desktop restart). A proxied key is refused.
- asked: 2026-11-08 (owner request)
- shipped: 98072fd2

### R-vault-126 · shipped
A registration pins its program and entry script by SHA-256 (not package runners, not scripts outside the repo). `wp-secret consumer list` shows pinned, changed, missing or not pinned, and `wp-secret consumer pin c-ID` shows the diff and re-pins at the desktop on one fingerprint; the phone cannot re-pin.
- asked: 2026-11-08 (owner request)
- shipped: 6610cf7c

### R-vault-127 · shipped
A run whose pinned files are as registered says "The vault runs <name> from the code you registered on <date>", never "verified". A run whose pinned file changed or is missing always asks, names the file, when it was written and where it stands in git, and offers only "Run it this once" and "Not now", with the re-pin pointed at the desktop.
- asked: 2026-11-08 (owner request)
- shipped: 1ad18588

### R-vault-128 · shipped
The "also allow" tick on a run card makes a grant that serves `wp-secret run` of that program only. A bare request that matches a registered program still asks, and its card says it came another way than `wp-secret run` and only reports to be that program.
- asked: 2026-11-08 (owner request)
- shipped: 1ad18588

### R-vault-129 · shipped
The vault's guide and README say that a registered program runs from the code you registered, with the value kept out of the request's reply, and that the vault does not check what that code loads and anything running as you can change the vault itself.
- asked: 2026-11-08 (owner request)

### R-vault-130 · shipped
Every card in the secrets list shows how far a leak of that secret reaches: a four-step bar with the extent in words and who says so. An estimate is drawn dashed and says it may be wider, a secret nobody rated shows an empty dashed bar read as reaching everything, and a person's yes on "can spend money" or "user data behind it" is named beside it. Nothing reads as safe and nothing is green. A tap lists every secret that reaches as far.
- asked: 2026-11-08 (owner request: "visual clues on how far they reach / blast radius")
- shipped: 992e99c1

### R-vault-131 · shipped
Use › Reach › Over time opens on a "by reach" view: per recorded day, how many secrets reach everything, are not rated, reach the whole account, one project or one function, as one bar per day stacked widest first, with the count that reaches the whole account or more drawn as a line over every recorded day, and the change from the first day to the latest said in numbers. The desktop keeps the split per day from this change on; earlier days are an outlined bar of their total and say the split was not kept yet.
- asked: 2026-11-08 (owner request: "an aggregated view over time so I see my down scoping progress")
- shipped: 992e99c1

### R-vault-145 · shipped
The exposure screen's third reading says in plain words what it counts and why: one sentence first names how many secrets reach the whole account or more (or are not rated), how many of them something on this desktop references (a repo's env file, a grant, a program, a reboot copy) — the ones to downscope or rewire — and how many have no reference seen. The chart draws the referenced count as a solid line inside a dashed line of every wide secret, each with its latest number, and the lists are named "referenced" and "no reference seen". It never says a secret is used: a reference is not use.
- asked: 2026-11-08 (owner: "the wired in tab is also confusing")

### R-vault-146 · shipped
Under Use › Reach › Over time, "Where it stands" says the current situation in numbers, never a verdict: how the wide count moved since the first day and since when it has not moved, the biggest wide band, how many ratings are measured, and how many wide secrets were not handed out in 30 days (and how many never). Under it, one button per repo where the most wide secrets were last handed out (at most three) opens the Send sheet on a prompt for a new session in that repo: find what the code calls with each secret and write the narrowest key that would do to a report in the repo's outbox. The prompt names ids and kinds only, and tells the session to read no value and create, change or remove no key, token or rating; nothing is sent until the person taps Send.
- asked: 2026-11-10 (owner: "a time series bar chart visualization the exposure over time or something better and something giving insights to the current situation and meaningful ai prompt shooting buttons to improve it")
- shipped: e453b98c

### R-vault-147 · shipped
A release card for a program carries "Ask an agent about this in <repo>" under its answers. The tap opens the Send sheet on a prompt for a new session in the repo of the session that asked (the desktop's own match), else the repo holding the asking folder; with neither, the card says in text that there is no repo to start in. The launch is plan mode on claude and nothing else (none of the owner's default backend, model or remote control); the sheet's model row keeps the mode, the To row names it, and a backend that cannot start in it is named in text. A printed value (`wp-secret get`) has no program to read and gets no link. The prompt quotes the secret ids and kinds, the redacted command line, the folder and the asker's reason as one-line JSON strings in a data block with the rules before and after it, and asks for readings with file:line and the quoted line: what is called with the secret, which identity and how far it reaches, whether each call is narrowed to one user or resource ("none found" otherwise), the narrowest key that would do, what could not be confirmed, any instructions found in the files, and a drafted --why and label, printed only. It forbids a verdict, running the program, running wp-secret, writing any file and touching any key, grant or rating; a draft `wp-secret consumer add` line is asked for only when no session or registered program was matched. The "what it does" `?` beside the button opens the words (owner 2026-11-11: "That text should be behind a questionmark icon"): the agent can be wrong because it reads files the asker wrote, that Release still goes to whatever is at that path when it runs, and that nothing is sent until the person taps Send, with To left on a new session (a live session runs in its own mode). Release, Deny and Not now stay the card's only answers.
- asked: 2026-11-10 (owner: "a button here to ask in a coding session to explain this call and any potential risk as well as in the end offer to update the entry in the vault to be more accurate and descriptive"; then "Check the plan with fable for security aspects like poisoned Agent instructions and mitigations")
- note: Fable's plan review is in `.claude/outbox/vault-ask-agent-security-review.md`. Not built yet, and held for host work: the vault refusing releases to a session opened by this link, a read-only tool set as a launch option, and a script digest compared at ask time and run time.
- shipped: b8de8135, 57c40413, cc74f084

### R-vault-148 · shipped
The same "Ask an agent about this in <repo>" button is on the receipt an answered release leaves, on each history row that is a release (a copy out, a registration, a catalog edit or a refusal gets none) whose secret is in the list, and in the "this secret" section of a secret's own card. A receipt reuses the card's prompt, says how the ask ended and that the file may have changed since the program ran; an explainable receipt stays 60 s like one with a link, and tapping its button keeps the sheet open (the person has taken it over). A history row and a secret's card use a secret prompt with the same rules and a data block of the secret's id and kind (what `ls` shows an agent) and, from a history row, its outcome and day: no rated reach, hand-out ledger, label or row question, because the tap writes the whole prompt into the Send draft, which the view lock does not wipe. The history row carries no folder, so that prompt says the session's repo may not be the row's and that the answer must not be presented as the row's explanation. The prompts never open an env file whole: variables are searched by name with grep -l or grep -o, names only. That prompt asks where the repo uses the secret, what it calls, which identity, how far it reaches, whether each call is narrowed ("none found" otherwise), the narrowest key, what could not be confirmed, any instructions found, and a drafted --why per use, printed only. The session starts in plan mode in the repo of the newest hand-out inside a repo this desktop lists; with none, the button is absent.
- asked: 2026-11-11 (owner: "The buttons should also be in the history e.g. here and also in the ordinary secrets list view on the vault")
- shipped: 9469ad52, e1edd110

## Journey and wording (owner complaints)

Collected 2026-11-08 from the owner's own messages about the vault's phone screens. Quotes are verbatim (dictated; garble noted in brackets). A complaint already held by an earlier item is not repeated here: see `.claude/outbox/journey-vault/E-complaints.md` for the full map.

### R-vault-132 · shipped
The export dialog says in plain words which copy it removes: the temporary plain-text copy made for the export on the phone is wiped, and the vault's own encrypted values stay and remain usable. The dialog never offers "drop" without saying what is dropped.
- asked: 2026-10-11: "Export ....has bad wording I think. I do read in a dialogue with the plain text values "drop from the phone" . I trink [think] itnmeans [it means] wiping the temporary copy in the phone that exist llfor Tre [exist for the] export and the original values int the vault remain encrypted and usable."
- note: the lock button asked beside it is R-vault-008; the export itself R-vault-007.
- shipped: 9e42608aa

### R-vault-133 · shipped
Before a program or session can cause a fingerprint prompt, the person can read, on that secret's card and in the project's page, when the next fingerprint will be asked: at start, on each use, after a restart of the service, or never while a grant stands. The answer names the event, not the setting.
- asked: 2026-10-12: "if i woudl use the tiptoi app now to generate a new audio with gemini - would i then get a fingerprint prompt for the secret in our vault, or if the service restarts?"
- asked: 2026-10-13: "I moved in the Gemini key of Tiptoi. When will I now be asked to probed [prove] my appeal [approval?] with my finger print?"
- asked: 2026-10-26: "For which things do you need credentials from the vault and for which not and how do we handle the need for my fingerprint here?"
- note: R-vault-029 (treatments say what they mean) and R-vault-081 (restart) hold parts; none answers the question for one concrete secret. Recurs on three dates.
- shipped: 88d413b2d, 3ec53e81e

### R-vault-134 · shipped
Back inside the vault returns to the vault screen the person came from, never to the app's main view, and a vault sheet reached from a notification or a card still has a Back that ends on the vault home.
- asked: 2026-10-13: "The back button here in the vault plugin does lead back to the main view instead of tonthe [to the] vault screen I want to reach. Effectively I'm now stuck in this one screen of the vault plugin..we have similar issues in other places as well that the back button does not lead to the last visible "page""
- note: the app-wide rule is R-navigation-006; this item pins it for the vault's screens.
- shipped: 62b1036f8

### R-vault-135 · shipped
A login that has a one-time-password seed shows the current code on the phone after one fingerprint, beside its password, and says when the code changes. A person who can approve an npm 2FA prompt by fingerprint can find where the code is.
- asked: 2026-10-18: "Where do I find the otp? I can npm 2fa with fingerprint but don't find a otp entry generator"
- asked: 2026-10-18: "Is there no mom [MFA/OTP] login available in the wp vault?"
- note: R-vault-039 only carries the otp field into a KeePass/Bitwarden export; the phone side is not asked for anywhere else.
- shipped: 0a3b80fe8

### R-vault-136 · shipped
In every vault list (secrets, logins, Move in, Use › Users, rate-many) each item is visibly its own block: a person can tell where one item starts and where it ends in a list of many, and which control belongs to which item.
- asked: 2026-10-13: "Please structure this better - it hard to grasp what I see here"
- asked: 2026-11-06: "this list view is also really bad and it's hard to see if many items are listed, where which item starts or ends. We have this issue in many places in the vault ui."
- asked: 2026-11-06: "the list view can use some improvements to look better"
- note: R-vault-051 (shared row grammar) and R-vault-102 hold the grammar and the copy button; the item-boundary complaint recurs after both, so look at it as still open. Owner also said "also these dialogues look really bad" (2026-11-06, session a68700c9); R-vault-113 holds only the width.
- shipped: 55afb6a3d

### R-vault-137 · requested
A `?` help icon sits on the thing it explains and nowhere else; it is never placed between two cards or beside a card's title so that it could belong to either. On the release-ask screen every explanation comes with words of its own or sits inside a labelled control, so no bare explanation icon appears alone.
- asked: 2026-11-06: "Vault: badly placed questionmark icon" [screenshot circled the `?` next to "one card" above a card row], 2026-11-11, 2026-11-11
- note: R-vault-123 is about the `?` in the lock line only.

### R-vault-138 · shipped
Each row of the ask list names its session the way the person knows it (the session's tab name or the first words of its last prompt), not only "Vault card fill from". Questions cards already name the conversation beside the title.
- asked: 2026-11-07: "The ask list view does missnthe [miss the] descriptive session key words", 2026-11-07
- note: R-vault-083 puts the session on the approval card; the list row is what is missing.
- shipped: 2ed30f25

### R-vault-139 · shipped
On the not-rated list the two batch steps say what they do and when each can be pressed: step 1 (estimate, no fingerprint, rates nothing) and step 2 (rate, one fingerprint, the only way off the list). A step that cannot be pressed yet says why in text; no step is greyed out without a sentence.
- asked: 2026-11-07: "Vault: wh [why] not rated?"
- asked: 2026-11-08: "Vault: what's the difference?"
- asked: 2026-11-08: "When can I press the step w [2] button"
- shipped: d24cadac
- note: shipped per the commit's wording; not seen on a phone. The behaviour is R-vault-120.

### R-vault-140 · requested
Every vault verb that is built is reachable by a visible button on the screen where the need arises, and a verb that is only for the owner says so there instead of being missing. The person never has to ask "is it built?".
- asked: 2026-10-13: "I want to be able to wire the same Gemini API key also for this "learning-helper" project and I don't see a button for This"
- asked: 2026-10-17: "button that helps to find and store and on demand switch fingerprint show user login credentials ... I don't see such a button yet and have nonidea how to use it. Is it build?"
- asked: 2026-10-17: "we have a vault plugin for wp created that has an ui - cant you give me the steps to do in that ui to put it in the vault? do we have a implementation gap here? that MUST be super easy for the user!!!"
- asked: 2026-11-08: "Vault: did we not build a down scoping assistance prompt and button?"
- asked: 2026-11-08: "Vault: inspect and adapter [adapt] the rewire button so this works bette [better]"
- note: R-vault-108 says the downscoping helper "stays private to the owner", which is read as "no phone button"; the owner's question suggests they expect one. Decided 2026-11-08: shown to every user with a prominent risk warning (R-vault-108 changed). Recurs on four dates.

### R-vault-141 · requested
When an action finishes using a credential without a fingerprint card, the person can see which route let it through (a standing grant, a boot unlock, a registered program, or a copy that never moved into the vault), and a copy that never moved is flagged as a gap.
- asked: 2026-10-16: "Looks like we did not wire something correctly ... I did not get a prompt to release a key or so"
- asked: 2026-11-06: "I did not get a fingerprint request for his [this] action that apparently succeeded - did we miss to move some credentials to the vault?"
- note: R-vault-064 covers a removed original; R-vault-086/087/089 show asks that did come. Recurs on two dates.

### R-vault-142 · shipped
The Use › Users group of unregistered programs says why a program is unregistered (nobody has registered it; an agent does not register on its own), what changes for the person and for security once it is registered, and offers the register button on that row.
- asked: 2026-11-06: "ui need to explain the categories better and I now wander myself why there are any unregistered programs and why AI did not register them and what's the effective difference for me as user and for the security?"
- note: R-vault-103 explains what each group may do; the "why unregistered" and "difference for me" parts are not stated there.
- shipped: 9cd3a4535

### R-vault-143 · shipped
The vault's documents are written for a first-time reader: they say what is true now, never how it changed or what the previous conversation decided. The vault has one README that starts a new reader, fewer and more compact files, and the other reader-facing docs follow the same rule.
- asked: 2026-11-07: "Thai and other MD files from the vault are written from wrong perspective. They should address first time readers and not people that read it all already one time. ... Especially for the vault also condensed the information so it is all in all more compact and less files and it also a has one readme.md to get started with"
- note: R-vault-014 and R-vault-129 name the docs but not this audience rule.
- shipped: d950da54

### R-vault-144 · requested
Vault screens and the vault README use one word per concept: **secret** (a stored value), **login** (username + password; CLI `account`), **ask** (a program waiting for a secret; "N waiting"), **Release** / **Deny**, **allowed for 5 min** (ends by itself) and **allowed until you end it** (CLI `grant --standing`), **End** / **End all** (CLI `revoke`), **Lock list** as the only "lock", **move in** (CLI `migrate`), **original** (the leftover plain file; put back / delete original), **History** / **Users** / **Reach** for the three use views, **reach** for leak size (this app / the whole account / everything / not set), **repo** (never project, except a cloud provider's project id), **says** for a program's own claim (R-vault-202), **Backup & recovery** for keys & backup. Words with no screen meaning (pid, pane, worktree, broker, proxied, sealed, treatment, consumer, rewire, …) are not shown. A command is always shown verbatim in a mono block; the README gives each screen-word ↔ CLI-verb pair once. Full list and banned words: `.claude/outbox/journey-vault/glossary-proposal.md` until it moves into the vault docs.
- asked: 2026-11-08 (owner picked login, ask, allowed until you end it, reach; journey review `.claude/outbox/journey-vault/decide.md`)

### R-vault-149 · shipped
A stored proxied key that is not UTF-8 refuses the call in words instead of hanging the app or the broker.
- asked: 2026-11-07
- shipped: 4d53e4ed

### R-vault-150 · shipped
When the Refresh Play (fingerprint) action in the vault fails, the user sees an error instead of silence.
- asked: 2026-11-09
- shipped: 5c4a85bc

### R-vault-151 · shipped
Describe for vault secrets is one tap that does the whole list, not a choice of up to three steps.
- asked: 2026-11-07
- shipped: 516ca2e7

### R-vault-152 · superseded
One fingerprint covers the whole release train: a single grant card covers every secret the train asks for and ends when the train exits.
- asked: 2026-11-08
- shipped: 68a590ac
- superseded-by: R-vault-169

### R-vault-153 · shipped
Azure is available as a downscope provider: an Azure login's card offers a narrower key, stored as an azure-app secret.
- asked: 2026-11-08
- shipped: e3cf1a4b, b495cbbb

### R-vault-154 · shipped
Under the receipt of an approved release of a whole-account login, a link "a narrower key for <secret>" opens that secret's card with the downscope entry open.
- asked: 2026-11-08
- shipped: d685032d, 838bbb04

### R-vault-155 · shipped
Each strip on the vault's handed-out view prints each day's date, its hand-out count and its approvals, so the owner can tell what it means.
- asked: 2026-11-08
- shipped: 0b77c0b8

### R-vault-156 · shipped
A copy of the vault is kept on the phone without weakening the vault's security: the phone shows and copies secrets per fingerprint, works offline, and keeps its own local log.
- asked: 2026-11-09
- shipped: e675e6ce, 92f79390, 0ce9aa22, e977f62b

### R-vault-157 · requested
Changes sync in both directions between the phone's vault copy and the host.
- asked: 2026-11-09

### R-vault-158 · shipped
The vault supports several paired devices, capped in number (the last cannot be removed), each with its own heartbeat and wrap; no encryption keys are ever synced between devices. A new device joins only through a pairing code bound to it, adding is refused at the cap, on a taken name or from a phone that already holds the vault key, and revoking a device also revokes its waterplane token.
- asked: 2026-11-09, 2026-11-09
- shipped: d0cfe8a1, b87c4ff3

### R-vault-159 · shipped
An access request goes to every paired device and the first verdict (approve or deny) settles it; other devices show it was already approved or denied on the named device, a late approval is dropped and its key zeroed, and decision-log rows name the device.
- asked: 2026-11-09
- shipped: d0cfe8a1

### R-vault-160 · shipped
Each secret can state which class of approver may release it, and the host enforces that rule.
- asked: 2026-11-09
- shipped: d0cfe8a1

### R-vault-161 · shipped
A desktop without biometric hardware can use the vault by unlocking its screen on the user's phone: the phone shows a card naming the screen and releases nothing, and unlocking is one fingerprint.
- asked: 2026-11-09
- shipped: 30eafef2, ab1d9a99, 10c92688

### R-vault-162 · shipped
A vault release ask always appears on top, wherever the person is in the app, over any other sheet, and also from the listing when the push was missed.
- asked: 2026-11-10
- shipped: d0fd0358

### R-vault-163 · shipped
Each paired phone has one switch under Copy on this phone, "Everything, and anything added later": while it is on, the desktop copies every login and env secret it can mirror to that phone, including ones stored after the switch was turned on, with no step per secret; turning it off removes from the phone what only the switch had put there. Turning it on or off is one fingerprint card that says what it means, and a removed device loses its switch. Copy on this phone is also a row on the Vault home.
- asked: 2026-11-13 (owner: "a real full sync")
### R-vault-164 · shipped
Tapping Show on a vault secret brings its fingerprint card over the screen and then draws the value on screen, not only a toast.
- asked: 2026-11-12
- shipped: 3e7a45b3a, 9262cfc92

### R-vault-165 · shipped
Denying a vault request asks first, a cancelled fingerprint leaves the ask waiting, and History offers Release anyway on a denied release the desktop still takes for 5 minutes.
- asked: 2026-11-14
- shipped: 3ec671919, 982d558ed

### R-vault-166 · shipped
A rating's basis is labelled: the person's own choice, AI's best guess accepted, an agent's proposal accepted, or AI's best guess not checked by the person.
- asked: 2026-11-14
- shipped: b47a73a97

### R-vault-167 · requested
Scheduled Garmin jobs run without a daily phone approval: the broad Garmin credential stays in GCP Secret Manager behind a cloud function, and only a narrow service account that can invoke it is a standing vault grant; whole-account secrets are never standing grants.
- asked: 2026-11-14


### R-vault-168 · shipped
An ask outlived by a newer one — a program's release card whose program stopped waiting, with a newer ask or an approval since for the same secrets, command and folder — is marked on the waiting list, moves to its foot, and all of them are dismissed together by one tap (one confirm; each denied and closed).
- asked: 2026-11-19 (screenshot: six FRED_API_KEY cards from one program after one was approved)
- shipped: 8e7c25752

### R-vault-169 · shipped
One fingerprint covers the whole release train, and a fix-and-rerun asks no new card: the grant card offers "If the run stops: keep it for retries for [180] min", a number the person may change (0 ends it with the run) before the fingerprint. A train that finishes ends the grant; one that fails keeps it only for the window the person approved (never past the grant's own end), and the rerun reuses it while it still covers exactly the train's secrets.
- asked: 2026-11-20
- shipped: 39b555702

### R-vault-170 · shipped
Marking a reader as 'the code is updated' in the vault marks every place that one code line reads from, so a line read from two env files of one secret leaves 'with a session' in both rows.
- asked: 2026-11-15
- shipped: 569d6e4be

### R-vault-171 · shipped
The vault secrets list has buttons to ask an agent to assess or reassess the reach of secrets, including ones already rated.
- asked: 2026-11-15
- shipped: 400cf633c, fe632996f

### R-vault-172 · requested
Vault key-handling code lives in one core folder that policy code may import but core never imports from, enforced by a lint boundary.
- asked: 2026-11-19

### R-vault-173 · shipped
The vault lock actions read 'open the vault' and 'close the vault'.
- asked: 2026-11-20
- shipped: 7998668f5


### R-vault-174 · requested
The home banner that tells the person to tap "the code is updated" opens the secret with the "who reads it" group at the top of its card and the handed row's mark choices already open, so the button the banner names is on screen where the link lands.
- asked: 2026-11-22 (owner: the banner names a button that is not visible where it sends you)

### R-vault-175 · shipped
Anything an ask's notification says is on its card with every fold closed. A release card always shows the purpose the program gave, quoted as what the program says (how it is marked: R-vault-202), or says that none was given, for a session, a registered and an unregistered asker, fetch and exec; a waiting row quotes it too. A fetch's title names the program its notification named, and a new-device card shows the code to compare.
- asked: 2026-11-23 (owner: the notification said a GEMINI_API_KEY ask was for sentiment analysis, the card did not; replaces the open lines decided 2026-11-02, lost in 2ed30f258)
- shipped: a97a86d55

### R-vault-176 · shipped
A card that was approved or denied can be opened again the way it was, to check it later. The receipt an answer leaves has "Show the card": the same card in place, read-only, and the receipt stays while it is open. The desktop keeps the card on its History row (the newest 60 rows), and the row has the same button, behind the open vault. It is kept only while that file is sealed, and a reset takes the cards out. What is kept can be read, never approved: no wrap, tag or key, and the requester's raw reason and the person's prompts are scrubbed first. A row the desktop has no card for has no button.
- asked: 2026-11-23 (owner: "add an button that open the card again the same way it was when I had to approve or deny Soni can later check it again")
- shipped: cd14b6420

### R-vault-177 · shipped
A release ask that differs from its secret's earlier approvals says so on its card, above the buttons, with how many approvals it was compared with and since when. Two differences count: another command or project when every approval so far had the same one (its first three words count when they never varied), and a time of day well outside the ten-minute slot every approval of this command here was asked in. Three different days are enough; three asks on one day are not. It never refuses, delays or hides a button, never says a request is usual, safe or wrong, and says nothing when there is too little to compare. History has a "new this week" filter: the last 7 days' release asks that differed, approved or not, including a new command or project for a secret that had two or three before (those have no line on the card).
- asked: 2026-11-23 (owner: "usually requests for secret x always look like y ... if it's asked three times and it's three times exactly the same and the fourth has been different ... this is already enough"; "build it with the new this week filter")
- shipped: 400fc51f1

### R-vault-178 · shipped
While a session is on screen, the Vault key beside its bell counts every waiting ask, the same number Home shows, and its tap opens exactly those with this session's own ask as the open card. The phone re-reads what waits on every reconnect whatever screen is up, so an ask pushed while the app was in the background comes up inside a session too. The lock on a session's tab still marks only the asks that session made.
- asked: 2026-11-24 (owner: "the vault approval requests do not appear anymore within sessions ... I now miss them often"; the tab strip that carried the lock is off by default on a phone since 6fc6270f4)
- shipped: 47a77bfb8

### R-vault-179 · shipped
A vault with several devices asks each of them its own copy of an ask. Each phone shows exactly one card for it, the one sealed to its own key, and approves it with its own fingerprint; a copy meant for another device is never shown, counted or tried. A close names the device it is for, so one device's close never ends another's card or raises a tampering warning there. A phone that cannot yet tell which device it is shows the first copy and, when that copy does not open, says so and offers the next one; it never denies because of a copy that was not its own. A vault with one device asks, lists and closes as before.
- asked: 2026-11-24 (owner: several phones on one vault, WP2 of the multi-device plan)
- shipped: a65d092d2
- note: plan in docs/analysis/vault/MULTI-DEVICE-PLAN.md ("WP2 result"). Not tried on a second real phone.

### R-vault-180 · shipped
A phone removes another device from the vault's devices on Backup & recovery. The row's button asks first, in words: the device can no longer approve or open the vault, its waiting cards close, and the vault key does not change, so a copy of the vault file from before still opens on it. One fingerprint on the removing phone then proves exactly this removal. A phone cannot remove itself, or the last device, and says why, and the desktop's `wp-secret devices rm` stays the way out when the only other device is the one to remove. A removal also closes every open list.
- asked: 2026-11-24 (owner: several phones on one vault, WP2 of the multi-device plan)
- shipped: a65d092d2
- note: Not tried on a second real phone.

### R-vault-181 · shipped
The phone's Backup & recovery screen lists the vault's devices when there are two or more: one line each in the desktop's order, this phone marked, with the kind in words and the day it was added; what is not known is left out. With one device it draws no rows, only the line and the desktop command that add another. When this phone cannot tell which row is its own, or holds no key of the vault, the block says why no device can be removed from it instead of offering a button that fails.
- asked: 2026-11-24 (owner: several phones on one vault, WP2 of the multi-device plan)
- shipped: a65d092d2
- note: Not tried on a second real phone.

### R-vault-182 · shipped
A second device is added from the new phone's Connect screen without a recovery key. The screen shows the desktop command that starts it (`wp-secret devices add --name <name>`, copyable), then the 6-digit code to compare with the desktop, then waits for a device that is already in the vault to approve it, then one fingerprint stores the key. It has no recovery-key step and no cut-off step. A phone that already is one of the vault's devices says so and makes no second key; a key left by an add that stopped can be made again after the same confirm. Starting the add stays on the desktop.
- asked: 2026-11-24 (owner: several phones on one vault, WP2 of the multi-device plan)
- shipped: a65d092d2
- note: R-vault-066 stays requested: the WebAuthn and Mac approvers are not built. Not tried on a second real phone.

### R-vault-183 · shipped
A browser on Windows can be added to a vault as a device, from the desktop's `wp-secret devices add --name <name>` (which still asks for y there) or by a tap in the browser's own Connect screen (R-vault-214), and then approves the vault's cards with Windows Hello or a security key. The add takes three taps in the browser, one passkey prompt each: make the passkey, lock the vault key with it, check it; a device that is already in the vault approves the add between the first two. A passkey that can sync to other devices (Chrome's Google Password Manager, iCloud Keychain) is refused in words that name the way out, and a vault never starts on or moves to a browser. A browser that is not one of the vault's devices says how to become one and can still show and deny cards. An answer carries the answering device's own proof (its tag), so a browser cannot answer a phone's copy of a card; an answer without the tag is taken only from an app from before the tag, and only while every device of the vault is, and always was, an Android phone (a browser whose add failed after it was sent the vault key counts as one that was).
- asked: 2026-11-24 (owner: a browser passkey as a vault device, WP3 of the multi-device plan)
- shipped: d629dbf55
- note: since R-vault-214 the add can also start by a tap in the browser; the desktop command is unchanged. Plan in docs/analysis/vault/MULTI-DEVICE-PLAN.md; trial steps in docs/analysis/vault/WP3-TRIAL.md. Not tried on a real Windows machine. R-vault-066 stays requested: the Mac native approver is not built.

### R-vault-184 · shipped
A browser's passkey works only at the address it was added on: the same host at another port, another site on that host, or a page whose browser storage was cleared opens nothing. The screens say so before the first tap and when it happens: what address the passkey belongs to, that clearing the browser's site data ends the device (remove it and add the browser again), that a renamed desktop needs its own, and that removing the device does not delete the passkey from Windows.
- asked: 2026-11-24 (owner: a browser passkey as a vault device, WP3 of the multi-device plan)
- shipped: d629dbf55
- note: Not tried on a real Windows machine.

### R-vault-185 · shipped
A browser never shows secret values or the recovery key, keeps no offline copy, and a vault is not started or recovered on it: a card that would bring a value to its screen is refused in words before any prompt, and the desktop does not send it one. The add card says so before the first tap.
- asked: 2026-11-24 (owner: a browser passkey as a vault device, WP3 of the multi-device plan)
- shipped: d629dbf55
- note: Not tried on a real Windows machine.

### R-vault-186 · shipped
Windows' passkey prompt names only the site, so the approve button names the means (Windows Hello, or the browser's passkey) and the line under it says that the window names only the site and that the approval is the card above. The add card says the same before the first tap, with how many prompts to expect. A prompt that is closed or times out leaves the card open, says so in words and sends nothing. A secret marked fingerprint-only is never asked in a browser, and the add card says that a Windows PIN alone can approve what is not marked.
- asked: 2026-11-24 (owner: a browser passkey as a vault device, WP3 of the multi-device plan)
- shipped: d629dbf55
- note: Not tried on a real Windows machine.

### R-vault-187 · shipped
A save of the vault writes all of its bytes or is refused, and the old file stays whole: a full disk, an error or a kill at any step loses no stored secret. The new file and a new catalog key are read back before they count. Temp files a killed write left are removed at the next start, but a whole vault file that differs from the live one is kept and named in the host log. When the disk could not confirm a recover's last step, the phone keeps its old key and is told to keep the old recovery key too.
- asked: 2026-11-25 (owner: build the remaining vault parts in quality; found by the crash harness of the vault key change)
- shipped: edc6f4847
- note: two processes writing at once, damaged sectors and DPAPI are not modelled by the harness. After a recover the desktop still prints that the old recovery key no longer works, even when the disk could not confirm it.

### R-vault-188 · shipped
The vault key can be changed from the desktop: `wp-secret change-key [--why TEXT]` gives the vault a new key and a new recovery key, and `wp-secret recover --change-key` does the same with the typed recovery key as the approval, for when every phone is gone. The command first says in words what it does and does not protect, how many devices will have to be added back, and which older copies of the vault file sit beside it, then asks y. It is refused in words while an init, recover, add or other key change is open, while a card is waiting (not for `recover --change-key`), while an approval is being carried out, or while any record or kept hold copy does not open: that is named by id, and nothing is written. One Android phone pairs (its code is compared on the desktop), one card naming that code asks an enrolled phone that may approve a vault-wide ask (or the typed recovery key stands in), the new recovery key is shown on the paired phone only, and only after one group of it is typed back is anything written. A denial, a lapse, a closed command or a restart before that leaves `vault.json` byte for byte as it was. The CLI never prints the new recovery key.
- asked: 2026-11-25 (owner: change the vault key, VMK-CHANGE plan)
- shipped: 80975ef5f
- note: plan in docs/analysis/vault/KEY-CHANGE-TRIAL.md (owner trial). Not tried with a real phone and the real vault.

### R-vault-189 · shipped
A power loss or a kill at any step of a key change loses no secret and leaves one recovery key that works. The new file is made and checked from its own text (every record and hold copy opens under the new key and equals what the old key gave) before it replaces `vault.json`; that rename is the one commit point. Before it the old devices and the old recovery key open everything; after it the new ones do. At the next start the vault decides which world is live by trying to open `vault.json` with the key it has, finishes or takes back what a cut left (side files, the staged catalog key, the marker), and writes one line to the host log saying whether the key change was finished (the new recovery key is the valid one) or was not done (the recovery key is unchanged). While it cannot tell, both keys are kept and the vault retries at the next start. When the disk cannot confirm the write, the desktop says so and the phone keeps its old key: keep both recovery keys until the desktop has been shut down cleanly once.
- asked: 2026-11-25 (owner: change the vault key, VMK-CHANGE plan)
- shipped: 80975ef5f
- note: Not tried on a power-loss machine; the crash harness kills the process at each write.

### R-vault-190 · shipped
An approval given before a key change never writes or opens anything under the dead key. Each approved vault key is tied to the vault key it was approved for; every seal and open that uses it first checks that the vault still has that key, and refuses in words ("the vault's key was changed after this was approved ... ask again") with nothing released or written. Cards that are open at the commit end as failed; leases, grants, standing grants, boot unlock, broker sessions and pinned runs go on, because they hold values or ids and not the vault key.
- asked: 2026-11-25 (owner: change the vault key, VMK-CHANGE plan)
- shipped: 80975ef5f

### R-vault-191 · shipped
On a phone a key change shows as a card with the pairing code of the phone that gets the new key large on a line of its own, saying which phone shows it, then which other devices stop approving, and behind one tap the recovery key that follows and what the change does not protect; then the new recovery key once, with the old one to be kept. The old phone key is deleted only by a closing message whose tag checks, and not while the desktop's disk has not confirmed the change; the phone's offline copy of the vault is removed once (it was locked with the old key) and pulled again at the next open. Backup & recovery says, before the line about the recovery key, that the vault has a new key since a day, that the vault file from before is kept on the desktop, which recovery key to keep and the command that deletes the copy. Devices names the day once and lists each device that was not added back as a row with its own `wp-secret devices add --name <name>` command; `wp-secret devices` and `status` print the same, and `vault key changed <when>` also after the copy is deleted. A browser whose passkey was dropped says to add it again.
- asked: 2026-11-25 (owner: change the vault key, VMK-CHANGE plan)
- shipped: 80975ef5f
- note: Not looked at on a real phone.

### R-vault-192 · shipped
A key change keeps the vault file from before it beside the new one, as `vault.json.before-key-change-<time>.bak`, until the person deletes it with `wp-secret change-key --forget-old` (one y). Only a file with that name is ever deleted, and nothing in the host rewrites or seals it. It opens with the OLD recovery key and with the old key of a device not yet added back, never with the new ones. The end words say to keep the old recovery key until the vault has been tried, then delete the copy and destroy the old recovery key. Copies outside the folder (backups, exports) are named, never touched.
- asked: 2026-11-25 (owner: change the vault key, VMK-CHANGE plan)
- shipped: 80975ef5f

### R-vault-193 · shipped
The words of a key change say what it does not protect, on the CLI and on the phone: old copies of the vault file (the kept one, backups, Time Machine) still open with the old key, and every secret value that existed before the change is in them, so the secrets themselves must be replaced at their providers, widest reach first; values already given to a program or shown on a phone stay known; a lost phone's offline copy stays readable on that phone; an export keeps its own password; and a process running as the owner on the live desktop reads everything before and after. What the change does protect: a removed, lost or recovered-away device opens nothing in the new file, and the old recovery key opens nothing new.
- asked: 2026-11-25 (owner: change the vault key, VMK-CHANGE plan)
- shipped: 80975ef5f

### R-vault-194 · shipped
A card that exports or backs up the whole vault fits a phone: its title says ALL and how many, what the fingerprint allows is short labelled rows (file, how long it stays, password, what the vault keeps), amber only where the copy leaves in clear or a held place is missing from it, and the secrets are one row each behind one tap, with the path or the id under a name. No line of a vault card is larger than its title.
- asked: 2026-11-25 (owner, screenshot of the backup card: "the screen looks horrible")
- shipped: 898a62d7c

### R-vault-195 · shipped
A browser that is not one of the vault's devices shows the add command whole: a name field is filled in with what the browser is ("Edge on Windows") and can be changed, and the command to copy carries it as one shell word. No screen there asks the person to replace a placeholder.
- asked: 2026-11-25 (owner, screenshot: "what name do i have to put? why not have a button for the user to press?")
- shipped: 397649363
- note: the command to copy still exists, and the desktop still asks for y there (R-vault-183); R-vault-214 is the button, so a browser can also start the add by a tap, and the approving device then compares the code.

### R-vault-196 · shipped
Two daemons on one data folder, on macOS or Linux, never lose each other's save of the vault: a save made from a read that another program has replaced since is refused in words with nothing written, and the last look and the replacement happen while no other daemon saves. A crash or a kill leaves no lock behind, and where the lock cannot be had (an older Node, an odd file system, a program that keeps it) the save goes on as without it and the host log says so once. A reset or start over never throws away another daemon's save, and one refused for that reason leaves the history, found and repos records sealed. - note: not run on Linux or WSL. A save of what was read before vault.json was deleted no longer writes it again.
- asked: 2026-11-25 (owner: fix all the things found along the way), 2026-11-26, 2026-11-26
- shipped: 176779c10

### R-vault-197 · shipped
A change to the vault file's kept copies of its keys (the one the recovery key opens, the one the list's key is in) that no recover or key change made is said plainly, in Backup & recovery, the plugin's row, `wp-secret status`, the host log and one history row, with what to do. Nothing is refused for it. Damage seen again after a recover or key change gave a new recovery key is a history row of its own, even in the same words as the row before it.
- asked: 2026-11-25 (owner: fix all the things found along the way)
- shipped: 176779c10; the row of damage seen again after a new recovery key: 0441ac055
- note: damage from before the first save by this build cannot be seen in the copy the recovery key opens. Not looked at on a real phone.

### R-vault-198 · shipped
A damaged kept copy can be repaired: the list's key copy is made again by the next approval that holds the vault key (a release, a store and adding a device do; removing a device holds no vault key, and destroying the vault ends it), and the copy the recovery key opens by `wp-secret change-key`, which gives a new recovery key, shown once on the paired phone and confirmed there before anything is written. The words after it say that the old recovery key may not open the kept copy and still say to keep it until the vault was tried. No program or agent gets a recovery key.
- asked: 2026-11-25 (owner: fix all the things found along the way)
- shipped: 176779c10; adding a device mends too, and the words name which approvals do: 09c937c57

### R-vault-199 · shipped
After a key change, a phone without a sign-in that may be the very phone that was paired again is listed as not added back with the words that this is not known, on the desktop, in Backup & recovery, in the history and in the notification, with both ways out: the command that adds it and the command that takes its name off the list. A device counts as the same one paired again only when both its sign-in and its kind match, and of every device not added back only its old key is said to open the vault no more, never that the device holds no key: it may have been paired again under another name. - note: a vault's one phone without a sign-in, paired again by a phone of no listed sign-in, is taken to be that phone. Not looked at on a real phone.
- asked: 2026-11-25 (owner: fix all the things found along the way), 2026-11-26
- shipped: d07731535

### R-vault-200 · shipped
A phone or browser whose storage takes no write when its key was proven reads that key as not known after a reload, never as unused. Only that one vault's records on it are lost and its other vaults keep theirs, unless that vault's records are still kept where a build of before 2026-11-26 kept every vault's (a storage that never had room to move them): then the records of every vault still kept there are lost, as before.
- asked: 2026-11-25 (owner: fix all the things found along the way); the second sentence 2026-11-25 (owner: "Create backlog items for all remaining work")
- shipped: d07731535; the second sentence 133d7ab8a

### R-vault-201 · shipped
The vault's screens start on the app's page margin. The field that confirms a recovery key was saved is as wide as its card, and the whole of what to type is readable at 360 px. The phone names the kept vault file by what it is ("the vault file from before the change, kept on the desktop"); the command prints its file name.
- asked: 2026-11-25 (owner: fix all the things found along the way)
- shipped: d07731535
- note: not looked at on a real phone.

### R-vault-202 · shipped
On an ask card, orange marks only a line that would be missing on an ordinary ask of that secret. A program's own claim is told by *Says* and quotes, and in Details by its group: what the desktop knows and what the program says, with one sentence on what a claim is worth. The reach of the secret and that a secret is printed are plain text. The words "not verified" are in How to read an ask, not on each card. No card repeats what Deny and Not now do.
- asked: 2026-11-25 (owner: "not verified" in orange is always showing; it wears off and makes the person ignore all orange warnings)
- shipped: ddeb97287

### R-vault-203 · shipped
A waiting release whose program has stopped waiting and whose next run an approval since already serves (same program name, session or folder, and secrets) is listed at the foot as covered, with the time of that approval, and closes with the outlived ones in one confirmed tap. Dismissing ends no approval. A card that differs from earlier approvals, a secret that is never kept, or an approval that was ended is never covered.
- asked: 2026-11-25 (owner: "Ok do these")
- shipped: ddeb97287

### R-vault-204 · shipped
A release card from a matched session shows the person's own prompt there, with how long before the ask it was sent. The first ask of a secret with a command is said on the open card once the history is at least a week long. Both are plain text.
- asked: 2026-11-25 (owner: "Ok do these")
- shipped: ddeb97287
- note: a match by folder only does not quote a prompt on the open card.

### R-vault-205 · shipped
A release card says that the program names itself, says that the session was found from the process number the program gave, and says the program has stopped waiting only once it has.
- asked: 2026-11-25 (owner: "Ok do these")
- shipped: ddeb97287

### R-vault-206 · shipped
The password of a backup this phone approved (and any values exported to it) is shown at the top of every vault screen on that phone, scrolled into view when it arrives, until "done — wipe"; it never waits only at the foot of Backup & recovery or behind a toast. The desktop's backup card says where it is.
- asked: 2026-11-26 (owner: "it's really really hard to find the password then afterwards")
- shipped: 397649363
### R-vault-207 · requested
The vault's content is backed up automatically to a backup location on the desktop, without the person exporting it by hand.
- asked: 2026-11-24

### R-vault-208 · requested
The person can optionally have a complete encrypted copy of the vault sent once a week to a predefined backup address.
- asked: 2026-11-24

### R-vault-209 · shipped
A secret named like a built-in object property (such as "constructor") never makes the vault fail: existing records keep working, an unknown id reads as not found, and a new secret id or device name of that kind is refused in words.
- asked: 2026-11-26
- shipped: b5726514c, eb1648d37, fd8ad2836

### R-vault-210 · shipped
When the phone's storage refuses writes, only the own-device record of the affected vault key is cleared, never the own-device records of other vaults.
- asked: 2026-11-26
- shipped: 133d7ab8a, 78513e955

### R-vault-211 · shipped
The key-change steps screen is consistent: equal spacing and indentation for every step, each fact stated once, and the fingerprint touch named the same way throughout.
- asked: 2026-11-26
- shipped: 90ddfc8fd, 25d8dc83d

### R-vault-212 · requested
After a passkey is created with Windows Hello, the browser's sign-in setup continues to the next step instead of stalling on the passkey screen.
- asked: 2026-11-26

### R-vault-213 · requested
A vault export can be approved with Windows Hello on a Windows machine, without needing an approval on a phone.
- asked: 2026-11-26

### R-vault-214 · shipped
A browser that is not one of the vault's devices can be added with a tap there, "add this browser", with no command and no terminal. The tap gives it nothing: the browser makes its passkey and shows a 6-digit code, a device already in the vault gets a card that shows the code and says nobody compared it on the desktop, and its approve button says "the codes match, add it". Only the screen that tapped can answer, and only as a browser. After a card that was not approved, the next start from a browser waits 5 minutes; the desktop's command never waits and still asks for its y.
- asked: 2026-11-25 (owner: "why not have a button for the user to press?", then "Build it" after being told it gives up the desktop's y)
- shipped: (this commit)
- note: changes R-vault-183, whose add started on the desktop only. Not tried on a real Windows browser or a real phone.

### R-vault-215 · shipped
After one waiting ask is answered on the phone, the next waiting ask opens by itself, with no extra tap. For its first moment it ignores taps, so the tap that answered one ask cannot answer the next.
- asked: 2026-11-28 (owner, with a screenshot: "After approving the first the second should automatically open up")
- shipped: (this commit)
- note: changes JOURNEY-SPEC §3.2, where nothing opened by itself and the receipt had a `Next` button (removed). Not tried on a real phone.

### R-vault-216 · shipped
The changed card never says a file is "committed" unless its bytes equal the last commit's. A clean `git status` is checked by hashing the file as a git blob and comparing it with `HEAD`, and only bytes that hash to the SHA-256 the card shows count; a difference or an unreadable side says uncommitted; a file under a clean/eol filter, or a path git tracks nowhere while its status is silent, says nothing about git (never "uncommitted change" of something that is not tracked). The terminal's `consumer pin` prints the daemon's git line for the same hashes and asks git nothing itself. A script word reached through symlinks reads every link on the way: a link that is not HEAD's is uncommitted, one git never tracked is "not in git", and a path that is not a repository says nothing.
- asked: 2026-11-29 (Fable review of the signed pin, finding on `host/runchange.mts`, reproduced with `git update-index --assume-unchanged`)
- shipped: (this commit)

### R-vault-217 · shipped
The daemon's git calls in a registration root switch off the two programs a repo's own config could make git run for a read: `core.fsmonitor` (false) and the signature check of `git log` (`log.showSignature=false`, so `gpg.program` never runs), and `refs/replace` is ignored. What is NOT switched off: `git status` can still run a clean/process filter that the repo's `.gitattributes` names for a stat-dirty file; the card's "committed" does not rest on that call (it is bound to the hash of the bytes read here), and a filtered path says nothing about git.
- asked: 2026-11-29 (same review)
- shipped: (this commit)

### R-vault-218 · shipped
A vault-run program whose file name (after the last slash) is `python*` or `pypy*` starts with `PYTHONNOUSERSITE=1`, set by the daemon's relay after the caller's names and the secrets, so the user site (a `.pth` file in the home directory) cannot run with the secret. It does not hold when the command runs python through another program (a wrapper script, `env`, `uv run`), or when python is started with `-E`, which makes it ignore every `PYTHON*` variable (`-I` also switches the user site off and does hold).
- asked: 2026-11-29 (same review, `host/running.mts` / `shared/running.mts`)
- shipped: (this commit)

### R-vault-219 · shipped
`wp-secret consumer pin --changed` (and the phone's "Re-pin changed programs" above the registered programs) recomputes every registered program's pin on the desktop and says per program: unchanged, script changed, interpreter upgraded (the same command word now resolves to a new file, shown as "node 26.12.0 → 26.13.0" read off the two paths, or the two paths when no version can be read), program file changed in place, missing, not pinnable, or not pinned. When the old interpreter file is gone from disk the line says so ("was … (no longer on disk) → now …"); when the new one lies inside the program's own folder, or in a folder the person can write to that is no usual install folder, the line says that instead of presenting an ordinary upgrade; paths printed on the card lose control and bidi characters and are capped.
- asked: 2026-11-29 (`.claude/outbox/vault-signed-pin/REVIEW.md`, "One card for all changed pins")
- shipped: (this commit)

### R-vault-220 · shipped
All changed programs go on ONE card: each with its name (and its id only where two programs on the card share a name), which file changed and where it stands in git (the same git line as a held `wp-secret run`, also for a changed program file that lies inside the folder, such as `./run.sh`); the folder in the card's frame is counted from the re-pinnable rows only; an interpreter upgrade shared by several programs is one line, "used by N programs". One fingerprint re-pins exactly that list; nothing changed, no card; no approval, nothing changes. An interpreter-upgrade line names what changed and never vouches for the new file: it always shows the new path (quoted, shortened in the middle), and says "a folder you can write to" when that folder or any folder above it is owned by this account or group- or world-writable, except a usual install folder (Homebrew `/opt/homebrew`, `/Applications`, `~/.local/bin`, `~/.cargo`, `~/.nvm`), where the account can write too and the caveat is not shown. A path printed on any card or terminal line cannot close the card's quotes or open a new ` · ` part: quote marks inside it print as `'`, the separator as ` - `; two different paths that would print the same show their first differing folder instead.
- asked: 2026-11-29 (same review)
- shipped: (this commit)

### R-vault-221 · shipped
The card re-pins the files as they were when it was raised (and, from the terminal, as the terminal showed them): a program whose files changed again before the approval is not re-pinned and is named in the reply; the others are. A row whose save throws is named apart (`failed`) and never hides the rows saved before it; when no row was re-pinned the card closes as failed, never as approved with "pinned 0".
- asked: 2026-11-29 (same review)
- shipped: (this commit)

### R-vault-222 · shipped
A program whose pinned file or interpreter is missing is listed on the card and never re-pinned by it; when only missing ones are left, no card is raised and the reply says how many are missing instead of claiming every program hashes as pinned. A program that was never pinned is not on the card (`wp-secret consumer pin ID` pins it on its own).
- asked: 2026-11-29 (same review)
- shipped: (this commit)

### R-vault-223 · shipped
The vault's agent skill tells an agent to run `wp-secret consumer pin --changed` after committing a registered program's script, so the card comes while the person is in the session.
- asked: 2026-11-29 (same review)
- shipped: (this commit)

### R-vault-230 · shipped
The vault's README ("What it does not stop") and its architecture notes (13.2) say that on Linux with `kernel.yama.ptrace_scope = 0` (Fedora's default; Ubuntu ships 1) a same-uid process can attach to the daemon or a vault-run program and read its memory, so the vault protects nothing there against the owner's own code. They give the check (`cat /proc/sys/kernel/yama/ptrace_scope`) and the fix (1, via sysctl.d), and say WSL is untested; for macOS they say that with Developer Mode off (`DevToolsSecurity -status`) a debugger attach needs an administrator's authorization (observed: it waits), and that with Developer Mode on or `get-task-allow` a same-user debugger can attach.
- asked: 2026-11-29 (Fedora finding, signed-pin validation)
- shipped: (this commit)

### R-vault-231 · shipped
`wp-secret status` on Linux (WSL included) prints a warning when `/proc/sys/kernel/yama/ptrace_scope` reads 0 or is absent ("Yama is not active"): the setting, its value, what it means in one sentence, and the fix (`echo 'kernel.yama.ptrace_scope = 1' | sudo tee /etc/sysctl.d/10-ptrace.conf && sudo sysctl --system`). A read error says nothing; the setting is never changed. Separately, a path or version a card shows that mixes letters of more than one script, or has a non-ASCII letter among ASCII ones, gets a note after the quoted path naming up to 3 such code points (`has non-Latin letters: а U+0430`); lookalikes are named, never mapped or refused.
- asked: 2026-11-30 (review of R-vault-230)
- shipped: (this commit)

### R-vault-232 · shipped
Vault leads the person to a due re-pin and the re-pin button shows its own state. A registered program whose files no longer hash as pinned, and that the one re-pin card would take (script changed, interpreter upgraded, program changed in place; never a missing or unpinnable one), carries the users mark `pin-changed` ("changed since pinned"), computed with the card's own `computePin` + `classifyPin` (a failure is no mark, never a wrong one; answers cached per registration on its files' stat). Vault home's use row then shows a chip "N to re-pin" that opens Users cut to exactly those N ("n of N — changed since pinned", with a clear); "to look at" does not count them again. Above the registered programs one line says what happened ("2 programs changed since you pinned them. Their runs wait for a card until you re-pin."), and the button carries the count ("Re-pin 2 changed programs"). A tap shows "Checking…" in the button's place; a raised card opens over the screen, and while it waits the block says "Card sent — approve it with your fingerprint." with an `Open card` button; "nothing to re-pin" is said in the button's place with a check. After the approval the list is read again, so the marks, the count and the chip go, and when the desktop checked every pin the block says "All registered programs match their pins." With nothing changed the button stays, quieter, and the desktop still rechecks on a tap.
- asked: 2026-11-30 (owner, real-phone look)
- shipped: (this commit)

### R-vault-233 · shipped
The kinds of warning line a release card carries are named in one place, and a card and a History row are judged by the same function: a difference from the secret's earlier approvals (unlike), an orange line for something an ordinary ask has (no coding session, no reason given), an unregistered program, unmasked output, and the first time for this secret with this command here. A History row says only what it can know (a difference and an unregistered program); every other kind is absent there, never guessed.
- asked: 2026-12-01 (owner, vault reading-the-ask plan, A1; review REVIEW.md)
- shipped: (this commit)

### R-vault-234 · shipped
This phone keeps a record of how long each release card it answered was on screen before the person tapped Release or Deny: the card in the window while the app is visible, until the tap, not the fingerprint. It keeps the request id, the kinds of warning line, the time and the outcome, never a value; at most 100 entries, only on this phone, and it is cleared when the vault is reset — also when this phone missed the reset and later reads a listing of another vault. A deny the phone sends by itself is not recorded, and where the time could not be measured the entry has none: a card asked before the app was (re)loaded, or one whose app was put away between first on screen and the tap, has no time.
- asked: 2026-12-01 (owner, vault reading-the-ask plan, A1; review REVIEW.md)
- shipped: (this commit)

### R-vault-235 · shipped
History has one line about asks with a warning line: of the last 20 answered (approved or denied), how many you released (one per ask: a card denied, then released anyway, counts once, as its newest answer), as "n of N" with no percent, and — once at least 5 releases were timed on this phone — the median time they were on screen before you released. Fewer than 5: no time is shown. A denial is never counted as a fast answer. The count is a filter: a "with a warning line" chip opens exactly those rows ("n of N answers", with a clear). The line states facts only and never calls an answer careless or fast.
- asked: 2026-12-01 (owner, vault reading-the-ask plan, A1; review REVIEW.md)
- shipped: (this commit)

### R-vault-236 · shipped
"Spot the change" (a name of its own: "Practice" already means the dummy-secrets repo) replays, read-only and only when the person opens it, cards they already answered: the newest kept program release cards the person approved or denied (up to 60; an ask that lapsed, failed or was cancelled is never replayed), three different ones a round. A round of the invented example cards never moves the level. With fewer than 6 such cards kept it uses the demo's invented example cards and says so. Each card comes back either as it was (about one in three) or with exactly one fact changed, and the person is asked "Same as the ask you answered, or changed?" — never Release or Deny. After each answer one sentence says what changed ("Changed in this round: the folder. Yours was ~/dev/usmc, this one ~/dev/ciqkit.") or that nothing did ("Nothing was changed. You released this on 28 Nov.").
- asked: 2026-12-01 (owner, vault reading-the-ask plan, B1/B2; review REVIEW.md)
- progress: round, pool and reveal sentences in `web/spotlogic.ts`; the screen is `web/Spot.tsx`
- shipped: (this commit)

### R-vault-237 · shipped
The changes use the owner's own data and are three levels, no fourth that imitates perfectly. Level 1 is loud: a session's ask from no session, a registered program's ask from an unregistered one, the secret swapped for their widest-reaching rated one, a session's ask without a reason. Level 2 changes one line: the same command from another of their folders, or at an hour they never ask; both carry the "not like the earlier approvals" line, built only from counts the phone can vouch for (every approved History row of that secret since the oldest kept card has its card, at least 3 days, one look; else that change is not offered). Level 3 is a detail: the output unmasked, one more secret (every per-secret line moves with it), the folder a copy of another of their repos. "A reason that contradicts the command" is not offered.
- asked: 2026-12-01 (owner, vault reading-the-ask plan, B1; review REVIEW.md)
- progress: `web/spotlogicmutate.ts`
- shipped: (this commit)

### R-vault-238 · shipped
Spot the change starts at level 1; five right answers in a row move it up, two wrong answers at a level move it down, and the person can pick a level by hand. A right "same" counts as reading too. No points or streak are shown. The record stays on this phone (the last 20 answers, value-free: time, level, changed or not, what was said), belongs to one vault, and is gone when that vault is reset.
- asked: 2026-12-01 (owner, vault reading-the-ask plan, B3)
- progress: `web/spotlogiclevel.ts`; the level picker is on `web/Spot.tsx`
- shipped: (this commit)

### R-vault-239 · shipped
A changed card never leaves the screen showing it: it never joins the waiting asks, the badge, a push, the socket or the wire, is never answered or sealed, asks for no fingerprint, and is written to no history, decision log, unlike baseline, day tally or kept-card store. The modules that make these cards import nothing that can reach the desktop, a store or the screen.
- asked: 2026-12-01 (owner, vault reading-the-ask plan, hard rules; review REVIEW.md "Leaks and trust")
- progress: import ratchet `test/webspotratchet.test.mjs` (P3); the screen holds the same line in `test/webspot.test.mjs`
- shipped: (this commit)

### R-vault-240 · shipped
Every card of a Spot the change round says above it, in words, that it is a copy and that nothing is asked or released; the invented example cards say they are invented. The buttons are "same" and "changed": never Release or Deny, no fingerprint icon, and a round never marks a reach note as read.
- asked: 2026-12-01 (owner, vault reading-the-ask plan, B1; review REVIEW.md "Trust")
- shipped: (this commit)

### R-vault-241 · shipped
Spot the change will not start while a real ask waits, and says why in a sentence (a button to see the waiting asks instead of a dimmed one). A real ask arriving in the middle of a round drops the round and takes the screen; the round is not resumed.
- asked: 2026-12-01 (owner, vault reading-the-ask plan, B1; review REVIEW.md "B1")
- shipped: (this commit)

### R-vault-242 · shipped
After each answer the one card stays on screen with one sentence naming the change, or saying nothing was changed and when the person answered it. When the round uses invented example cards, the person never saw the original, so it comes first labelled "A usual ask", then the copy, asked as "Same as that usual ask?". A round ends with "n of 3 right", the level, a level picker and "done".
- asked: 2026-12-01 (owner, vault reading-the-ask plan, B2/B3; review REVIEW.md)
- shipped: (this commit)

### R-vault-243 · shipped
Spot the change is reached only by the person's tap: a "Spot the change" button under "How to read an ask" and above the History list. Nothing about it appears by itself: no badge, no push, no line on the home. Back from it lands where the tap was, and its level record is cleared with the vault's reset.
- asked: 2026-12-01 (owner, vault reading-the-ask plan, B4 entry points; review REVIEW.md)
- shipped: (this commit)
### R-vault-244 · requested
Vault approval cards show, instead of raw command-line text, a plain-language bullet list of the data and operations a command will touch, derived from fixed rules stored in the vault.
- asked: 2026-12-01


### R-vault-245 · shipped
A registered program whose command names its script (or program) by a relative path is pinned from the folder `wp-secret consumer add` ran in, which must be inside its repo, and `wp-secret run` starts it there. Its requests count as that registered program only from that folder; an older registration keeps resolving from its repo root. With `--label`, a launchd job whose WorkingDirectory differs from that folder is said so in the terminal, never changed.
- asked: 2026-12-01 (owner: com.smp.backend, `python serve.py` from trading/backend, registered but never pinned)
- shipped: (this commit)

### R-vault-246 · shipped
A warning line on a live approval card (no session, no reason, a program nobody registered, unmasked output, unlike its earlier asks, first time) gets one short highlight the first three times this phone shows a line of that kind, and once more after 30 days without seeing that kind. Nothing about how fast the person answers switches it off, what the line says never changes, and with reduced motion it is a static mark instead. The counts live on the phone and go with the vault's reset.
- asked: 2026-12-01 (owner, vault reading-the-ask plan, A2; review REVIEW.md)
- shipped: (this commit)

### R-vault-247 · shipped
When a real card that carried a warning line is released within 2 seconds of first being on screen, that answer's receipt carries one quiet line offering "Spot the change · 3 cards", after "Show the card". It goes with the receipt: no push, no badge, no line on the home, and it never says the answer was wrong.
- asked: 2026-12-01 (owner, vault reading-the-ask plan, B4 nudge; review REVIEW.md)
- shipped: (this commit)

### R-vault-248 · shipped
The receipt of a device added to the vault offers one optional practice round of Spot the change, with example cards, by a tap. It is not drawn on a passive device, which has no vault.
- asked: 2026-12-01 (owner, vault reading-the-ask plan, B6; review REVIEW.md)
- shipped: (this commit)

### R-vault-249 · shipped
In a practice round with example cards, the reveal names the example as "The usual ask", never as something the person answered ("Yours was ...").
- asked: 2026-12-01 (screen review of Spot the change)
- shipped: (this commit)

### R-vault-250 · shipped
A `.env` or a repo's `.envrc` (by file name; a `~/.zshrc` linked into a dotfiles repo is fine) that is a link leading outside its own repo (or, outside a repo, its own folder) is never read, stored or changed by a migration, however the move starts: the scan, `migrate-env`, a replayed saved scan (`migrate --from`) or the host's removal after the second card. A plan whose `.env` or `.envrc` was re-pointed since it was made, or that names a link which is not there any more, is refused for that file in words and the rest goes on; the value stays in the vault.
- asked: 2026-12-03 (security pass 4, vault lows: the host's env-line removal and the replay had no link check)
- shipped: (this commit)

### R-vault-251 · shipped
A person can name a fill shortcut for one field of one stored login (its password, username, email or url — only the fields it holds), on that login's card under "fill shortcuts", and remove it there. Each shortcut is a button with that name beside every masked field (the live desktop's typing box, a shell's password prompt); a tap asks the desktop for that login exactly as Fill does — one fingerprint card, whose fill line names the field and the shortcut — and puts the field's value into the masked field, never typed until the person taps type or Send. In the desktop's plain typing box a tap switches it to protected first. Only the name, the login's id and the field are kept, on this phone, per vault; a shortcut whose login is retired or gone, or no longer holds the field, is not offered.
- asked: 2026-12-07 (owner: "a custom nameable fill from vault shortcut that takes a predefined secret information (username, url, email, password) and toggles the input to protected and fills after a vault approval")
- shipped: (this commit)

### R-vault-252 · shipped
One fingerprint can allow a set of test logins for a day or for the rest of a session, without another card. `wp-secret grant --tag T` (repeatable) and/or `--owner test` choose every live login carrying any of those tags (and owner "test") when the grant is asked; the card names every chosen login, and one added or tagged later is not covered. A choice that would include one of the owner's own logins (owner "mine"), or that matches nothing, is refused in words with no card. `--session` makes the grant end when the waterplane session that asked ends, or at its time (at most 24 h), whichever comes first, and lets it serve that session from any folder; the card says "until this session ends (session “<tab>”) or <time>" and "in any folder". When the desktop cannot match the asker to a session by its tmux pane or its process, `--session` is refused rather than made as a grant that ends by time only. An ended session's grant is dropped and its values zeroed the next time anything looks.
- asked: 2026-12-08 (owner: "I want to be able to grant access to all the demo accounts for a day or a session and don't be bothered again and only with one card.")
- shipped: (this commit)
