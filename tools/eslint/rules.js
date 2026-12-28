/**
 * Repo-specific lint rules.
 *
 * These are not style. Each one is an invariant that `CLAUDE.md` states in
 * prose and that has already cost a real bug once — the kind a future session
 * only obeys if it happened to read the right paragraph. The project's own
 * stated preference is a rule enforced by patching a global rather than a
 * helper every call site must remember (`settings.ts`, `hostUrl.ts`,
 * `hints.ts`); this is the build-time half of the same argument.
 */

import { noSilentSend } from "./silentsend.js";
import { totalWireWords } from "./totalwords.js";
import {
  FEATURE_DENY, featureBoundary, featureBoundaryRule, hostBoundary, hostBoundaryRule,
  extensionBoundary, coreExtensionImport, extensionBoundaryRule,
} from "./boundaries.js";

/** The pure deciders, for the tests that call them without ESLint. */
export { FEATURE_DENY, featureBoundary, hostBoundary, extensionBoundary, coreExtensionImport };

/** @type {import("eslint").Rule.RuleModule} */
const noCorsWildcard = {
  meta: {
    type: "problem",
    docs: { description: "never reintroduce `access-control-allow-origin: *`" },
    schema: [],
    messages: {
      wildcard:
        "`access-control-allow-origin: *` lets any web page drive the daemon. " +
        "Origin/Host are the browser half of the security boundary (origin.ts) — " +
        "reflect one allowed origin, never `*`.",
    },
  },
  create(ctx) {
    const isAcao = (n) =>
      (n.type === "Literal" && typeof n.value === "string" && /access-control-allow-origin/i.test(n.value)) ||
      (n.type === "Identifier" && /accessControlAllowOrigin/i.test(n.name));
    const isStar = (n) => n.type === "Literal" && n.value === "*";
    return {
      Property(node) {
        if (isAcao(node.key) && isStar(node.value)) ctx.report({ node, messageId: "wildcard" });
      },
      CallExpression(node) {
        // res.setHeader("access-control-allow-origin", "*")
        if (node.arguments.length >= 2 && isAcao(node.arguments[0]) && isStar(node.arguments[1])) {
          ctx.report({ node, messageId: "wildcard" });
        }
      },
    };
  },
};

/** @type {import("eslint").Rule.RuleModule} */
const noFunctionalSetOutbox = {
  meta: {
    type: "problem",
    docs: { description: "the send queue is a store written by writeOutbox alone; never a functional updater" },
    schema: [],
    messages: {
      functional:
        "The send queue has one writer and one derivation: `writeOutbox()` computes the next list " +
        "from `outboxRef.current` and sets `outboxStore`. A functional `outboxStore.set(prev => …)` " +
        "is a second derivation of the same list. Call `writeOutbox()` with the next value.",
    },
  },
  create(ctx) {
    return {
      CallExpression(node) {
        const f = node.callee;
        if (f.type !== "MemberExpression" || f.computed || f.property.name !== "set" ||
            f.object.type !== "Identifier" || f.object.name !== "outboxStore") return;
        const a = node.arguments[0];
        if (a && (a.type === "ArrowFunctionExpression" || a.type === "FunctionExpression")) {
          ctx.report({ node, messageId: "functional" });
        }
      },
    };
  },
};

/** @type {import("eslint").Rule.RuleModule} */
const noSecondSocket = {
  meta: {
    type: "problem",
    docs: { description: "one WebSocket per tab; ws.ts owns it" },
    schema: [],
    messages: {
      second:
        "One WebSocket per tab carries everything (see the wire invariants). " +
        "Go through `ws.ts`'s single `HostConnection` — a second socket has its own " +
        "attach state, its own seq, and its own idea of when the link died.",
    },
  },
  create(ctx) {
    return {
      NewExpression(node) {
        if (node.callee.type === "Identifier" && node.callee.name === "WebSocket") {
          ctx.report({ node, messageId: "second" });
        }
      },
    };
  },
};

/** @type {import("eslint").Rule.RuleModule} */
const oneCopyPath = {
  meta: {
    type: "problem",
    docs: { description: "the clipboard is written through copyText() only" },
    schema: [],
    messages: {
      direct:
        "Write the clipboard through `copyText()` (`webapi/webapiClipboard.ts`, `api.ts`; `@waterplane/sdk` for an extension). " +
        "A webview such as a VS Code tab denies `navigator.clipboard.writeText` but allows its execCommand fallback, " +
        "and a direct write skips `scrubTickets`. Only a secret that must not be altered is excepted (an eslint-disable that says so).",
    },
  },
  create(ctx) {
    return {
      MemberExpression(node) {
        const o = node.object;
        const isWrite = !node.computed && node.property.type === "Identifier" && node.property.name === "writeText";
        if (isWrite && o.type === "MemberExpression" && !o.computed && o.property.type === "Identifier" && o.property.name === "clipboard") {
          ctx.report({ node, messageId: "direct" });
        }
      },
    };
  },
};

/** @type {import("eslint").Rule.RuleModule} */
const noStorageKeyLiteral = {
  meta: {
    type: "problem",
    docs: { description: "localStorage keys come from the registry in storage.ts (and its storage/keys*.ts slices)" },
    // `prefixes`: every storage prefix the app has had, current AND legacy
    // (`eslint.config.js` derives them from the brand words), so a key literal
    // under an old prefix is refused as firmly as one under the new.
    schema: [{ type: "object", properties: { prefixes: { type: "array", items: { type: "string" } } }, additionalProperties: false }],
    messages: {
      literal:
        "`{{key}}` is a storage key literal. Keys live in `storage.ts`'s `LS` registry (declared in `storage/keys*.ts`) — " +
        "that is where a key's name, its group, and whether it follows the USER or the " +
        "DEVICE are stated together, and it is what stops a rename leaving the old " +
        "literal behind in the one file nobody grepped.",
    },
  },
  create(ctx) {
    const prefixes = (ctx.options[0] && ctx.options[0].prefixes) || [];
    const keyed = (v) => typeof v === "string" && prefixes.some((p) => v.startsWith(p));
    return {
      Literal(node) {
        if (keyed(node.value)) ctx.report({ node, messageId: "literal", data: { key: node.value } });
      },
      TemplateElement(node) {
        // `<prefix>trSeen.${sid}` — a built key is still a key.
        if (keyed(node.value.cooked)) ctx.report({ node, messageId: "literal", data: { key: node.value.cooked } });
      },
    };
  },
};

/**
 * The ACCESS half of `no-storage-key-literal`: `localStorage` and `sessionStorage` are reached
 * through `storage.ts` (`lsGet`/`lsSet`/`lsDel`/`lsJson…`, `lsSetChecked` for a write that must
 * say it failed, `lsStore()` to hand a `Storage` to a pure function, `ssGet`/`ssSet`/`ssDel`).
 *
 * A key from the registry still slipped past it at the call: a bare `removeItem`, a
 * `sessionStorage` read, a `globalThis.localStorage?.setItem`, an `Object.keys(localStorage)`
 * walk — each with its own try/catch, its own idea of "storage off", and invisible to the
 * warn-level `no-restricted-properties` that only knew `localStorage.getItem`/`setItem`. Refused:
 * any reference to either GLOBAL (a local or parameter of the same name is not one) and either
 * one read off `globalThis`/`window`/`self`. The owners (`storage.ts`, the `settings.ts` patch,
 * the demo's facade `demo/world.ts`) are exempted in `eslint.config.js`.
 */
const STORAGE_GLOBALS = new Set(["localStorage", "sessionStorage"]);
const GLOBAL_OBJECTS = new Set(["globalThis", "window", "self"]);
/** @type {import("eslint").Rule.RuleModule} */
const noRawStorage = {
  meta: {
    type: "problem",
    docs: { description: "localStorage/sessionStorage are reached through storage.ts" },
    schema: [],
    messages: {
      raw:
        "`{{name}}` touched directly. Go through `storage.ts`: `lsGet`/`lsSet`/`lsDel`/`lsJson`/`lsBool`/`lsNum` " +
        "swallow the private-mode and quota throws once, `lsSetChecked` is the write that says it failed, " +
        "`lsStore()` hands the store to a pure function, `ssGet`/`ssSet`/`ssDel` are the tab-life corner.",
    },
  },
  create(ctx) {
    const source = ctx.sourceCode ?? ctx.getSourceCode();
    const propName = (m) =>
      !m.computed && m.property.type === "Identifier" ? m.property.name
        : m.computed && m.property.type === "Literal" && typeof m.property.value === "string" ? m.property.value
          : null;
    return {
      MemberExpression(node) {
        const name = propName(node);
        if (name && STORAGE_GLOBALS.has(name) && node.object.type === "Identifier" && GLOBAL_OBJECTS.has(node.object.name)) {
          ctx.report({ node, messageId: "raw", data: { name: `${node.object.name}.${name}` } });
        }
      },
      "Program:exit"(node) {
        // `through` = references that resolve to nothing declared in the file: the globals.
        for (const ref of source.getScope(node).through) {
          if (STORAGE_GLOBALS.has(ref.identifier.name) && ref.isValueReference !== false) {
            ctx.report({ node: ref.identifier, messageId: "raw", data: { name: ref.identifier.name } });
          }
        }
      },
    };
  },
};

/**
 * A product name spelled in code instead of read from `shared/src/brand.ts`.
 *
 * Every brand-bearing value is a field of `BRAND` (or of `LEGACY`, for what an
 * old install still has on disk), so the next rename edits one file. A string
 * literal, template chunk or JSX text that contains one of the `words` (the
 * current names AND every legacy word, case-insensitive) is a value that rename
 * would miss. Import/export SOURCES are skipped — the workspace scope is a
 * package name, renamed by its own sweep, not a value. `brand.ts` is exempted
 * in `eslint.config.js`; `tools/brand.test.mjs` pins the `words` option to the
 * built `BRAND`/`LEGACY`.
 */
const noBrandLiteral = {
  meta: {
    type: "problem",
    docs: { description: "brand-bearing values come from shared/src/brand.ts" },
    schema: [
      {
        type: "object",
        properties: { words: { type: "array", items: { type: "string" } } },
        additionalProperties: false,
      },
    ],
    messages: {
      literal:
        "`{{text}}` spells the product name (`{{word}}`). Read it from `BRAND`/`LEGACY` " +
        "in `shared/src/brand.ts` (`lsKey`, `envName`, `env()`, `logTag`, …), so the next " +
        "rename is one file and not a grep.",
    },
  },
  create(ctx) {
    const words = ((ctx.options[0] && ctx.options[0].words) || []).map((w) => w.toLowerCase()).filter(Boolean);
    if (words.length === 0) return {};
    const isSource = (node) => {
      const p = node.parent;
      if (!p) return false;
      if ((p.type === "ImportDeclaration" || p.type === "ExportNamedDeclaration" ||
           p.type === "ExportAllDeclaration" || p.type === "ImportExpression") && p.source === node) return true;
      if (p.type === "TSExternalModuleReference") return true;
      if (p.type === "TSModuleDeclaration" && p.id === node) return true;
      if (p.type === "TSImportType") return true;
      return false;
    };
    const check = (node, text) => {
      if (typeof text !== "string" || !text) return;
      const lower = text.toLowerCase();
      const word = words.find((w) => lower.includes(w));
      if (!word) return;
      const shown = text.length > 60 ? `${text.slice(0, 57)}...` : text;
      ctx.report({ node, messageId: "literal", data: { text: shown.replace(/\s+/g, " "), word } });
    };
    return {
      Literal(node) { if (!isSource(node)) check(node, node.value); },
      TemplateElement(node) { check(node, node.value.cooked); },
      JSXText(node) { check(node, node.value); },
    };
  },
};

/**
 * The three `BackendInfo.caps` flags that are OPTIONAL on the wire, where
 * `undefined` means INHERIT and not "no".
 *
 * `fork ?? transcript`, `resumePick ?? transcript`, `contextSeries ??
 * contextMeter` (`shared/wire/backend.ts`, `web/backendCaps.ts`). They went on
 * the wire optional precisely so a desktop one version behind keeps its
 * controls: its descriptor answers `undefined`, which read raw is FALSY, which
 * silently deletes *fork from here* / *pick an older conversation* / the
 * context graph from a working claude session on that host.
 *
 * This was a paragraph in `docs/notes/web.md` claiming `backendCaps.test.mjs`
 * would catch a raw read. It could not: that test exercises `backendCaps.ts`,
 * and a `b.caps.fork` written into `App.tsx` passes every test in the repo.
 * The rule is the enforcement the paragraph promised.
 */
const OPT_CAPS = new Set(["fork", "resumePick", "contextSeries"]);
const OPT_CAP_FALLBACK = { fork: "transcript", resumePick: "transcript", contextSeries: "contextMeter" };

/** The name a property node reads as, or null when it is computed from a
 *  value (`caps[cap]`) — which is how `backendCaps.ts` itself reads them. */
function propName(node, computed) {
  if (!computed && node.type === "Identifier") return node.name;
  if (node.type === "Literal" && typeof node.value === "string") return node.value;
  return null;
}
const isCapsObject = (n) => n && n.type === "MemberExpression" && propName(n.property, n.computed) === "caps";

/** @type {import("eslint").Rule.RuleModule} */
const noRawOptionalCap = {
  meta: {
    type: "problem",
    docs: { description: "optional capability flags resolve through hasCap/capReason, never raw" },
    schema: [],
    messages: {
      raw:
        "`caps.{{cap}}` is OPTIONAL on the wire and absent means INHERIT `{{fallback}}`, not “no”. " +
        "Read raw it is `undefined` on every desktop whose descriptor predates the field — falsy — " +
        "so this removes a control that works there, with no sentence anywhere on the path. " +
        "Ask `hasCap(backends, id, \"{{cap}}\")`, or `capReason`/`sessionCants` for the sentence " +
        "that stands where the control would have been. That resolution lives in `backendCaps.ts` " +
        "and nowhere else, which is the only reason there is one answer to it.",
    },
  },
  create(ctx) {
    return {
      // `b.caps.fork`, `info?.caps?.fork`, `b.caps["fork"]`.
      MemberExpression(node) {
        const cap = propName(node.property, node.computed);
        if (!cap || !OPT_CAPS.has(cap) || !isCapsObject(node.object)) return;
        ctx.report({ node, messageId: "raw", data: { cap, fallback: OPT_CAP_FALLBACK[cap] } });
      },
      // `const { fork } = b.caps` — a destructured read is still a read, and is
      // the shape somebody reaches for to avoid repeating the member chain.
      VariableDeclarator(node) {
        if (!isCapsObject(node.init) || node.id.type !== "ObjectPattern") return;
        for (const p of node.id.properties) {
          if (p.type !== "Property") continue;
          const cap = propName(p.key, p.computed);
          if (cap && OPT_CAPS.has(cap)) {
            ctx.report({ node: p, messageId: "raw", data: { cap, fallback: OPT_CAP_FALLBACK[cap] } });
          }
        }
      },
    };
  },
};

/**
 * A `<a download>` of a host URL, or a hand-rolled anchor click, is DEAD IN THE
 * APK.
 *
 * In a browser tab it is the browser's own download; inside the Capacitor
 * WebView the click does nothing at all — no download listener, no error, no
 * file — so the button looked like it worked and the file existed nowhere a file
 * manager could reach (`web/nativeSave.ts` documents the same hole from the save
 * side). Every download in this app goes through `web/download.ts`, which files
 * the ask in the resumable queue and hands the bytes over natively.
 *
 * `pull.ts` (now `pull/pullSave.ts`) is exempt: it IS the fallback, and the only place allowed to click
 * an anchor, from a blob it already holds.
 */
/** Walk up the scope chain for a variable by name. */
function findVar(scope, name) {
  for (let s = scope; s; s = s.upper) {
    const hit = s.variables.find((v) => v.name === name);
    if (hit) return hit;
  }
  return null;
}

/** @type {import("eslint").Rule.RuleModule} */
const noAnchorDownload = {
  meta: {
    type: "problem",
    docs: { description: "downloads go through download.ts, never a hand-rolled anchor" },
    schema: [],
    messages: {
      anchor:
        "An `<a download>` (or an anchor click) is the browser's download in a tab " +
        "and does NOTHING AT ALL in the Capacitor WebView — no listener, no error, " +
        "no file. Use `startDownload`/`downloadTap` from `download.ts`: one queue, " +
        "one Downloads sheet, resumable, and handed to the phone through " +
        "`ShellSavePlugin`. `pull.ts` owns the one legitimate anchor.",
    },
  },
  create(ctx) {
    const file = ctx.filename ?? ctx.getFilename();
    if (/(^|\/)pull\.ts$|(^|\/)pull\/pullSave\.ts$/.test(file)) return {};
    // Deliberately not airtight: `a.setAttribute("download", …)`,
    // `Object.assign(a, { download })` and a spread of props all slip past. It
    // catches the shape people actually write, which is the point of a rule
    // that exists because this exact line keeps being re-typed.
    return {
      // <a download …> — on an `a` element only, so a future component prop
      // that happens to be called `download` is not flagged.
      JSXAttribute(node) {
        if (node.name.type !== "JSXIdentifier" || node.name.name !== "download") return;
        const el = node.parent;
        const nameNode = el && el.type === "JSXOpeningElement" ? el.name : null;
        if (nameNode && nameNode.type === "JSXIdentifier" && nameNode.name === "a") {
          ctx.report({ node, messageId: "anchor" });
        }
      },
      // a.download = "…" on an element the code just made. Narrowed to a
      // variable that was assigned a `createElement("a")`, so an unrelated
      // `cfg.download = true` is left alone.
      AssignmentExpression(node) {
        const l = node.left;
        if (l.type !== "MemberExpression" || l.computed) return;
        if (l.property.type !== "Identifier" || l.property.name !== "download") return;
        if (l.object.type !== "Identifier") return;
        const scope = ctx.sourceCode.getScope(node);
        const variable = findVar(scope, l.object.name);
        const madeAnchor = (variable?.defs ?? []).some((d) => {
          const init = d.node?.init;
          return init?.type === "CallExpression"
            && init.callee?.type === "MemberExpression"
            && init.callee.property?.name === "createElement"
            && init.arguments?.[0]?.value === "a";
        });
        if (madeAnchor) ctx.report({ node, messageId: "anchor" });
      },
    };
  },
};

/** @type {import("eslint").Rule.RuleModule} */
const noDraftClobber = {
  meta: {
    type: "problem",
    docs: { description: "seed a sheet draft through `seedSheetDraft`, so typed words are never silently replaced" },
    schema: [],
    messages: {
      clobber:
        "`saveSheetDraft` here replaces whatever is in that slot. A draft is left behind whenever " +
        "anything breaks the one route back to the sheet that wrote it (a routing bug, a reload, an " +
        "OTA bundle swap, a killed tab), and this store has no listing of its own — so the overwrite " +
        "is the last copy going. Use `seedSheetDraft` (keeps it where the pad can offer it back) or " +
        "`clearSheetDraft` for a deliberate discard. The sheet that OWNS the draft may still call " +
        "`saveSheetDraft` per keystroke — that is what the eslint.config scope is for.",
    },
  },
  create(ctx) {
    return {
      CallExpression(node) {
        if (node.callee.type === "Identifier" && node.callee.name === "saveSheetDraft") {
          ctx.report({ node, messageId: "clobber" });
        }
      },
    };
  },
};

/**
 * `local/effect-listener-cleanup`: a `useEffect` that adds a listener or an interval and returns
 * nothing that takes it off again leaks one per re-run. Precision over recall — only the clear
 * cases: no cleanup at all, or an inline cleanup function with no matching remove/clear/abort.
 * A returned identifier or call (`return off;`, `return subscribe(...)`) is trusted.
 */
const EFFECT_HOOKS = new Set(["useEffect", "useLayoutEffect"]);
const FN_TYPES = new Set(["ArrowFunctionExpression", "FunctionExpression", "FunctionDeclaration"]);

/** Visit nodes under `root`, not entering nested functions (the root itself may be one). */
function walkOwn(root, visit) {
  const go = (n, top) => {
    if (!n || typeof n.type !== "string") return;
    if (!top && FN_TYPES.has(n.type)) return;
    visit(n);
    for (const k of Object.keys(n)) {
      if (k === "parent" || k === "loc" || k === "range") continue;
      const v = n[k];
      if (Array.isArray(v)) v.forEach((c) => go(c, false));
      else if (v && typeof v.type === "string") go(v, false);
    }
  };
  go(root, true);
}

/** @type {import("eslint").Rule.RuleModule} */
const effectListenerCleanup = {
  meta: {
    type: "problem",
    docs: { description: "an effect that adds a listener or interval must remove it in its cleanup" },
    schema: [],
    messages: {
      listener:
        "`{{recv}}.addEventListener({{type}})` in an effect has no matching `removeEventListener` in the " +
        "cleanup the effect returns — one listener leaks per re-run. Return a cleanup that removes it " +
        "(or pass `{ signal }` and `.abort()` in the cleanup, or `{ once: true }`).",
      interval:
        "`setInterval` in an effect has no `clearInterval` in the cleanup the effect returns — one timer " +
        "leaks per re-run.",
    },
  },
  create(ctx) {
    const src = ctx.sourceCode ?? ctx.getSourceCode();
    const text = (n) => src.getText(n);
    const isIntervalCall = (n) =>
      n.type === "CallExpression" &&
      ((n.callee.type === "Identifier" && n.callee.name === "setInterval") ||
        (n.callee.type === "MemberExpression" && !n.callee.computed &&
          n.callee.object.type === "Identifier" && /^(window|globalThis|self)$/.test(n.callee.object.name) &&
          n.callee.property.name === "setInterval"));

    function check(fn) {
      const adds = [];
      const intervals = [];
      const returns = [];
      const locals = new Map(); // name -> init node / function node declared in the effect body
      walkOwn(fn.body.type === "BlockStatement" ? fn.body : { type: "ExpressionStatement", expression: fn.body }, (n) => {
        if (n.type === "ReturnStatement" && n.argument) returns.push(n.argument);
        if (n.type === "VariableDeclarator" && n.id.type === "Identifier" && n.init) locals.set(n.id.name, n.init);
        if (n.type === "FunctionDeclaration" && n.id) locals.set(n.id.name, n);
        if (n.type === "CallExpression") {
          if (n.callee.type === "MemberExpression" && !n.callee.computed && n.callee.property.name === "addEventListener") adds.push(n);
          else if (isIntervalCall(n)) intervals.push(n);
        }
      });
      // setInterval in a nested function (a callback) is out of scope; so is a bare expression-bodied effect.
      if (!adds.length && !intervals.length) return;

      // What the cleanup contains. Any returned value that is not an inline function is trusted.
      let cleanup = "";
      for (const r of returns) {
        let node = r;
        if (r.type === "Identifier" && locals.has(r.name)) node = locals.get(r.name);
        if (FN_TYPES.has(node.type)) {
          cleanup += `\n${text(node)}`;
          // a helper the cleanup calls that is defined in the effect body counts as part of it
          for (const [name, def] of locals) {
            if (FN_TYPES.has(def.type) && new RegExp(`\\b${name}\\s*\\(`).test(text(node))) cleanup += `\n${text(def)}`;
          }
        } else if (r.type === "Identifier" && !locals.has(r.name)) return; // `return off;` from outside
        else if (r.type === "Identifier" || r.type === "CallExpression" || r.type === "MemberExpression" || r.type === "ConditionalExpression" || r.type === "LogicalExpression") {
          if (r.type === "Identifier" && FN_TYPES.has(node.type)) continue;
          return; // `return off;` where off = subscribe(...), `return subscribe()`: trusted
        }
      }
      const hasCleanup = returns.length > 0;

      for (const call of adds) {
        const recv = text(call.callee.object);
        const typeArg = call.arguments[0];
        const type = typeArg ? text(typeArg) : "";
        const opts = call.arguments[2];
        if (opts && opts.type === "ObjectExpression") {
          const keys = new Map(opts.properties.filter((p) => p.type === "Property" && p.key).map((p) => [p.key.name ?? p.key.value, p.value]));
          if (keys.get("once")?.value === true) continue;
          if (keys.has("signal") && hasCleanup) continue; // aborted in (or outside) the cleanup
        } else if (opts && opts.type !== "Literal") {
          // options passed as a variable: cannot see once/signal
          if (!hasCleanup) continue;
        }
        // A listener on an element this effect created itself dies with the element.
        const root = call.callee.object.type === "Identifier" ? locals.get(call.callee.object.name) : null;
        if (root && (root.type === "NewExpression" || (root.type === "CallExpression" && /createElement|new\b/.test(text(root.callee))))) continue;
        if (hasCleanup) {
          const removes = [...cleanup.matchAll(/removeEventListener\s*\(/g)].length > 0;
          if (removes) {
            const sameRecv = cleanup.includes(`${recv}.removeEventListener`) || cleanup.includes(`${recv}?.removeEventListener`);
            const sameType = type && cleanup.includes(type);
            if (sameRecv || sameType) continue;
            // a remove loop over receivers/types: trust when the receiver is not a plain identifier/member
            if (!/^[\w.$]+$/.test(recv)) continue;
          }
        }
        ctx.report({ node: call, messageId: "listener", data: { recv, type } });
      }
      for (const call of intervals) {
        if (hasCleanup && /clearInterval\s*\(/.test(cleanup)) continue;
        ctx.report({ node: call, messageId: "interval" });
      }
    }

    return {
      CallExpression(node) {
        const c = node.callee;
        const name = c.type === "Identifier" ? c.name : c.type === "MemberExpression" && !c.computed ? c.property.name : "";
        if (!EFFECT_HOOKS.has(name)) return;
        const fn = node.arguments[0];
        if (fn && (fn.type === "ArrowFunctionExpression" || fn.type === "FunctionExpression")) check(fn);
      },
    };
  },
};

export default {
  rules: {
    "host-boundary": hostBoundaryRule,
    "no-anchor-download": noAnchorDownload,
    "no-brand-literal": noBrandLiteral,
    "no-cors-wildcard": noCorsWildcard,
    "no-draft-clobber": noDraftClobber,
    "effect-listener-cleanup": effectListenerCleanup,
    "feature-boundary": featureBoundaryRule,
    "extension-boundary": extensionBoundaryRule,
    "no-silent-send": noSilentSend,
    "no-functional-setoutbox": noFunctionalSetOutbox,
    "no-raw-optional-cap": noRawOptionalCap,
    "no-second-socket": noSecondSocket,
    "one-copy-path": oneCopyPath,
    "no-raw-storage": noRawStorage,
    "no-storage-key-literal": noStorageKeyLiteral,
    "total-wire-words": totalWireWords,
  },
};
