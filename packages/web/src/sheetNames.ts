/**
 * What the sheets are called, as drawn on their own heads. A sentence that
 * names one ("the prompts stay in the Backlog") reads it from here, so a rename is
 * this file plus the UI snapshots — never a sweep for the old word through every
 * toast and title (Schedules → Automation touched fifteen files).
 *
 * `TITLE` is the ONE table of screen titles (whole-app journey spec D1, the
 * glossary in `.claude/outbox/journey-app/glossary.md` §2): a button that opens
 * a screen says its title, or the start of it, and the door registry
 * (`doors/`) names its target by a value of this table — `tools/appdoors.test.mjs`
 * holds both. Keys are overlay ids where one exists (code ids are never
 * renamed, only the words), else a short name for a sub-view.
 */
export const TITLE = {
  // the three merged screens (D4, D7)
  waiting: "Backlog",
  health: "Setup & health",
  connection: "Connection",
  halt: "Halt all AI",
  // files, git, downloads (P5)
  gallery: "Images & documents",
  browse: "Browse files - repo",
  assess: "What is left - repo",
  together: "Start together",
  git: "Changes - repo",
  gitBranch: "Changes - branch",
  commits: "Commits - branch",
  pull: "Downloads - repo",
  pullRules: "What comes by itself",
  build: "Build - repo",
  // session sheets (P11)
  slash: "Slash commands",
  text: "Select text",
  clip: "To desktop clipboard",
  sentlog: "Sent commands - session",
  decisions: "Decision log - session",
  answers: "Answer the list",
  hdrcmd: "Header commands",
  logins: "Logins",
  pad: "Notes that could not be moved",
  fanout: "Fan out",
  weekburn: "Usage pace",
  storage: "Storage on this device",
  secret: "Add a secret",
  context: "Context window & cost",
  sessionBudget: "Budget",
  compactSettings: "Auto-compact",
  outline: "Outline",
  scrollback: "Scrollback",
  toolbar: "Customize toolbar",
  snippets: "Snippets",
  questions: "Questions",
  limits: "Blocked",
  send: "Send",
  // settings and the rest
  home: "Home",
  settings: "Settings",
  notifications: "Notifications",
  tokens: "Token usage",
  hosts: "Desktops",
  addDesktop: "Add a desktop",
  pluginManager: "Plugins",
  archive: "Archive",
  // in-repo extensions (labels live in their own index.ts; the title is said here once)
  permissions: "Permission rules - repo",
  diskspace: "Disk space",
  links: "Links",
} as const;
export type TitleKey = keyof typeof TITLE;

/** The tab and section words of the merged screens, keyed by the code ids in `routing.ts`
 *  (`HealthTab`, `HealthSection`, `ConnectionTab`). */
export const TAB = {
  health: { repo: "This repo", desktop: "This desktop" },
  connection: { health: "Health", speed: "Speed test" },
  gallery: { fromClaude: "From Claude", fromPhone: "From my phone" },
} as const;
export const HEALTH_SECTION = {
  checks: "Checks", score: "Health score", watch: "Watch", optins: "Opt-ins", skills: "Skills", sessions: "Sessions",
} as const;

/** Words for what a sentence names and no title table entry says. */
export const SHEET = {
  weekburn: TITLE.weekburn,
  whatsnew: "What's new",
} as const;
