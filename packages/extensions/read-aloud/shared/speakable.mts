/**
 * Plain English text in, the words a voice gets out: the last step before any engine.
 *
 * Why it exists: Pocket read "1,524" as "524" and "8770" as "870" until they were spelled out; spelled out it
 * made no mistake (`docs/analysis/read-aloud/README.md`). So NO digit is left in what comes out, not even in
 * "h264" or "P20": a name's letters and digits are read one after the other ("h two six four").
 *
 * What must never happen is a changed meaning: a dropped minus, a dropped decimal point, a dropped "not". A
 * sign that says something is worded (≠, ≤, ❌, a leading "!"); one that only decorates becomes a pause.
 * Where a wording could claim too much, the neutral one is used ("iPhone/iPad" is a pause, never "or").
 *
 * The passes run in this order because each leaves no digits behind for the next to misread: dates before
 * ranges, codes and versions before plain numbers. No node builtins: this runs in the phone's bundle.
 */

const ONES = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
const TENS = "_ _ twenty thirty forty fifty sixty seventy eighty ninety".split(" ");
const MONTHS = "January February March April May June July August September October November December".split(" ");
const ON_SCREEN = "a number on the screen";
const HASH = "a hash on the screen";

function cardinal(n: number): string {
  if (n < 20) return ONES[n] ?? "";
  if (n < 100) return (TENS[Math.floor(n / 10)] ?? "") + (n % 10 ? `-${ONES[n % 10]}` : "");
  for (const [size, name] of [[1e9, "billion"], [1e6, "million"], [1e3, "thousand"], [100, "hundred"]] as const) {
    if (n >= size) return `${cardinal(Math.floor(n / size))} ${name}${n % size ? ` ${cardinal(n % size)}` : ""}`;
  }
  return "";
}

const ORDINAL_END: Record<string, string> = { one: "first", two: "second", three: "third", five: "fifth", eight: "eighth", nine: "ninth", twelve: "twelfth" };
function ordinal(n: number): string {
  const all = cardinal(n), at = Math.max(all.lastIndexOf(" "), all.lastIndexOf("-")) + 1, w = all.slice(at);
  return all.slice(0, at) + (ORDINAL_END[w] ?? (w.endsWith("y") ? `${w.slice(0, -1)}ieth` : `${w}th`));
}

const digits = (s: string): string => [...s].map((c) => ONES[Number(c)]).join(" ");

const isYear = (s: string): boolean => /^(19\d\d|20[0-3]\d)$/.test(s);
function year(n: number): string {
  const rest = n % 100;
  if (n >= 2000 && n < 2010) return cardinal(n);
  return `${cardinal(Math.floor(n / 100))} ${rest === 0 ? "hundred" : rest < 10 ? `oh ${ONES[rest]}` : cardinal(rest)}`;
}

/** One part of a version or an address: "48" is forty-eight, "007" and a long build number go digit by digit. */
function versionPart(p: string): string {
  if (!/^\d+$/.test(p)) return p;
  if (p.length >= 7) return ON_SCREEN;
  return (p.length > 1 && p.startsWith("0")) || p.length > 4 ? digits(p) : cardinal(Number(p));
}
const version = (v: string): string => v.split(".").map(versionPart).join(" point ");

/** Digits inside a name ("P20", "sha256", "R-web-001"). */
function inName(d: string): string {
  if (d.includes(".")) return version(d);
  if (d.length >= 7) return ON_SCREEN;
  if (isYear(d)) return year(Number(d));
  return d.length > 2 || (d.length === 2 && d.startsWith("0")) ? digits(d) : cardinal(Number(d));
}

/** A code: a port, a process id, an issue number. */
const code = (d: string): string => (d.length >= 7 ? ON_SCREEN : digits(d));

function whole(raw: string, asYear: boolean): string {
  const bare = raw.replace(/,/g, "");
  const n = Number(bare);
  // Two million is a number a person can hear; 219,029,196 is one to look at.
  if (bare.length >= 7) return raw.includes(",") && n % 100_000 === 0 && n < 1e12 ? cardinal(n) : ON_SCREEN;
  if (bare.length > 1 && bare.startsWith("0")) return digits(bare);
  return asYear && raw === bare && isYear(bare) ? year(n) : cardinal(n);
}
function number(raw: string, asYear = false): string {
  const [int = "0", frac] = raw.split(".");
  if (frac === undefined) return whole(int, asYear);
  return frac.length > 6 ? ON_SCREEN : `${whole(int, false)} point ${digits(frac)}`;
}

function clock(h: string, m: string, s: string | undefined, half: string | undefined): string {
  const hour = Number(h), min = Number(m);
  const tail = (s && Number(s) ? ` and ${cardinal(Number(s))} second${Number(s) === 1 ? "" : "s"}` : "") + (half ? ` ${half.toUpperCase()} M` : "");
  if (!min && !half && (hour === 0 || hour === 24)) return `midnight${tail}`;
  return cardinal(hour) + (min ? ` ${min < 10 ? "oh " : ""}${cardinal(min)}` : half ? "" : " o'clock") + tail;
}

/** Unit → [for exactly one, for any other amount]. */
const pair = (one: string, many = `${one}s`): readonly [string, string] => [one, many];
/** After the number, with or without a space, or with a hyphen ("5-min break"). */
const UNITS: Readonly<Record<string, readonly [string, string]>> = {
  "%": pair("percent", "percent"), pp: pair("percentage point"), ns: pair("nanosecond"), "µs": pair("microsecond"), "μs": pair("microsecond"),
  ms: pair("millisecond"), s: pair("second"), sec: pair("second"), secs: pair("second"), min: pair("minute"), mins: pair("minute"),
  h: pair("hour"), hr: pair("hour"), hrs: pair("hour"), KB: pair("kilobyte"), kB: pair("kilobyte"), MB: pair("megabyte"), GB: pair("gigabyte"), TB: pair("terabyte"),
  KiB: pair("kibibyte"), MiB: pair("mebibyte"), GiB: pair("gibibyte"), Kbps: pair("kilobit per second", "kilobits per second"),
  Mbps: pair("megabit per second", "megabits per second"), Gbps: pair("gigabit per second", "gigabits per second"),
  px: pair("pixel"), dp: pair("d p", "d p"), kHz: pair("kilohertz", "kilohertz"), MHz: pair("megahertz", "megahertz"), GHz: pair("gigahertz", "gigahertz"), Hz: pair("hertz", "hertz"),
  fps: pair("frame per second", "frames per second"), dB: pair("decibel"), km: pair("kilometre"), cm: pair("centimetre"), mm: pair("millimetre"), kg: pair("kilogram"),
  kW: pair("kilowatt"), kWh: pair("kilowatt hour"), mAh: pair("milliamp hour"), tok: pair("token"), req: pair("request"),
  "°C": pair("degree Celsius", "degrees Celsius"), "°F": pair("degree Fahrenheit", "degrees Fahrenheit"), "°": pair("degree"),
  "€": pair("euro"), am: pair("A M", "A M"), pm: pair("P M", "P M"), AM: pair("A M", "A M"), PM: pair("P M", "P M"),
  "a.m.": pair("A M", "A M"), "p.m.": pair("P M", "P M"), "×": pair("time"),
};
/** Only right after the number: apart, these letters are words, options or names ("plan 2 B"). */
const TIGHT_UNITS: Readonly<Record<string, readonly [string, string]>> = {
  x: pair("time"), d: pair("day"), g: pair("gram"), W: pair("watt"), V: pair("volt"), k: pair("thousand", "thousand"), M: pair("million", "million"),
};
/** Only apart: "512 B" is bytes, "8B" is a model's size. */
const LOOSE_UNITS: Readonly<Record<string, readonly [string, string]>> = { B: pair("byte") };
const alternation = (keys: string[]): string => keys.sort((a, b) => b.length - a.length).map((k) => k.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&")).join("|");

const NUM = String.raw`(?:\d{1,3}(?:,\d{3})+(?!\d)|\d+)(?:\.\d+)?`;
const END = String.raw`(?![\p{L}\p{N}])`;
const UNIT = String.raw`(?:(\s?|-)(${alternation(Object.keys(UNITS))})${END}|(${alternation(Object.keys(TIGHT_UNITS))})${END}|\s(${alternation(Object.keys(LOOSE_UNITS))})${END})`;
/** A magnitude, as a letter or as its word: the currency is said after either ("$1.5 million"). */
const MAG = String.raw`(?:(bn|[kKmMB]|\s(?:[Tt]housand|[Mm]illion|[Bb]illion|[Tt]rillion))${END})?`;
/** [sign] [currency] number [magnitude] ["+"] [- [currency] number [magnitude]] [unit]: one amount, or one range of amounts. */
const VALUE = new RegExp(
  String.raw`(?<![\p{L}\p{N}_])((?<=^|[\s([{,=:;~<>|/])[-–+])?(US\$|[$€£])?([-+])?(${NUM})${MAG}(\+(?![\p{L}\p{N}]))?`
  + String.raw`(?:(\s?[-–]\s?)([$€£])?(${NUM})${MAG}(?!\.?\d))?(?:${UNIT})?`, "gu");
const MAGNITUDE: Readonly<Record<string, string>> = { k: "thousand", K: "thousand", m: "million", M: "million", B: "billion", bn: "billion" };
const magnitude = (m: string): string => MAGNITUDE[m] ?? m.trim().toLowerCase();
const SCALE: Readonly<Record<string, number>> = { thousand: 1e3, million: 1e6, billion: 1e9, trillion: 1e12 };
const CURRENCY: Readonly<Record<string, readonly [string, string, string, string]>> = {
  "$": ["dollar", "dollars", "cent", "cents"], "US$": ["dollar", "dollars", "cent", "cents"],
  "€": ["euro", "euros", "cent", "cents"], "£": ["pound", "pounds", "penny", "pence"],
};

/** `$0.002` stays a decimal, `$12.50` is dollars and cents, `$1.2M` a million. */
function money(cur: string, n: string, mag: string | undefined): string {
  const [one, many, cent, cents] = CURRENCY[cur] ?? ["", "", "", ""];
  if (mag) return `${number(n)} ${magnitude(mag)} ${many}`;
  const m = /^([\d,]+)\.(\d\d)$/.exec(n);
  if (!m) return `${number(n)} ${n === "1" ? one : many}`;
  const big = Number((m[1] ?? "").replace(/,/g, "")), small = Number(m[2]);
  const smallWords = small ? `${cardinal(small)} ${small === 1 ? cent : cents}` : "";
  if (!big && small) return smallWords;
  return `${number(m[1] ?? "0")} ${big === 1 ? one : many}${small ? ` and ${smallWords}` : ""}`;
}

const NOT_A_NOUN = /^\s(?:of|and|or|in|on|at|is|are|was|were|for|to|it|that|which|with|by|from|as|when|while|than|but|if|so|before|after|because|faster|slower|more|less|longer|higher|lower|ago|free|left|again|later|earlier)(?!\p{L})/u;

function valueWords(all: string, ...g: (string | number | undefined)[]): string {
  const s = g as (string | undefined)[];
  const [sign, cur, sign2, a = "0", magA, plus, dash, cur2, b, magB, gap, unit, tight, loose] = s;
  const at = g[14] as number, text = g[15] as string;
  // A capital or a stray letter is a magnitude only of money ("$3B", "$2m"); of a bare number only "128k" and "5M" are.
  const barred = (m: string | undefined): string => (m && !cur && !cur2 && !/^(?:[kM]$|\s)/.test(m) ? m : "");
  const u = unit ? UNITS[unit] : tight ? TIGHT_UNITS[tight] : loose ? LOOSE_UNITS[loose] : undefined;
  const minus = sign === "-" || sign === "–" || sign2 === "-" ? "minus " : sign === "+" || sign2 === "+" ? "plus " : "";
  const bare = (n: string, m: string | undefined): string =>
    number(n, !u && !m && !minus) + (m ? barred(m) ? ` ${m}` : ` ${magnitude(m)}` : "");
  let out: string;
  if (b === undefined) {
    out = cur ? money(cur, a, magA) : bare(a, magA);
    if (plus) out += " or more";
  } else {
    // "500 thousand - 2 million" rises. A lone letter that is not said as a magnitude ("2 m - 50") scales nothing.
    const size = (n: string, m: string | undefined): number =>
      Number(n.replace(/,/g, "")) * (m && (!barred(m) || (magA && magB)) ? SCALE[magnitude(m)] ?? 1 : 1);
    const up = size(b, magB) >= size(a, magA);
    const spaced = dash !== undefined && /^\s.*\s$/.test(dash);
    const taken = spaced && ((!up && dash.includes("-")) || /^\s*equals/.test(text.slice(at + all.length)));
    const word = taken ? " minus " : spaced && !up ? ", " : " to ";
    const c = cur ?? cur2;
    out = c && !taken
      ? `${bare(a, magA)}${word}${money(c, b, magB)}`
      : `${cur ? money(cur, a, magA) : bare(a, magA)}${word}${cur2 ? money(cur2, b, magB) : bare(b, magB)}`;
  }
  const rest = text.slice(at + all.length), next = rest[0] ?? "";
  // "the 8 GB limit", "a 40 s clip": before a noun the unit stands in the singular.
  const adjective = /(?:^|\s)(?:the|an?|its|this|that|your|our|each|every)\s$/i.test(text.slice(0, at)) && /^\s\p{Ll}/u.test(rest) && !NOT_A_NOUN.test(rest);
  if (u) out += ` ${(b === undefined && a === "1" && !magA) || gap === "-" || adjective ? u[0] : u[1]}`;
  return minus + out + (/\p{L}/u.test(next) ? " " : "");
}

const MONTH = "(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sept?(?:ember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)";
const monthOf = (w: string): string => MONTHS.find((m) => m.startsWith(w.slice(0, 3))) ?? w;
const TH = "(?:st|nd|rd|th)?";
const onDay = (month: string, d0: string, d1: string | undefined, y: string | undefined): string =>
  `${month} ${ordinal(Number(d0))}${d1 ? ` to ${ordinal(Number(d1))}` : ""}${y ? ` ${year(Number(y))}` : ""}`;

function dates(t: string): string {
  return t
    .replace(/(\d\d:\d\d)(?:\.\d+)?Z(?!\p{L})/gu, "$1 UTC")
    .replace(/(?<!\d|\d-)(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])(?:[T\s](?=\d\d:\d\d)|(?!\d))/gu, (m, y: string, mo: string, d: string) =>
      onDay(MONTHS[Number(mo) - 1] ?? "", d, undefined, y) + (/[T\s]$/.test(m) ? " at " : ""))
    .replace(new RegExp(String.raw`(?<![\p{L}\p{N}.,:-])(\d{1,2})${TH}(?:\s?[-–]\s?(\d{1,2})${TH})?\s(?:of\s)?${MONTH}(?!\p{L})\.?(?:,?\s(\d{4})(?!\d))?`, "gu"),
      (m, a: string, b: string | undefined, mo: string, y: string | undefined) => Number(a) < 1 || Number(b ?? a) > 31 ? m : onDay(monthOf(mo), a, b, y) + stop(m))
    .replace(new RegExp(String.raw`(?<!\p{L})${MONTH}\.?\s(\d{1,2})${TH}(?:\s?[-–]\s?(\d{1,2})${TH})?(?![\p{N}:%]|[.,]\d)(?:,?\s((?:19|20)\d\d)(?!\d))?`, "gu"),
      (m, mo: string, a: string, b: string | undefined, y: string | undefined) => Number(a) < 1 || Number(b ?? a) > 31 ? m : onDay(monthOf(mo), a, b, y))
    // "11-03", as a dated note writes it. Only with a leading zero somewhere: "10-12" is a range.
    .replace(/(?<![\p{L}\p{N}.:-])(?=0\d-|\d\d-0)(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])(?![\p{L}\p{N}:-]|\.\d|\s?%)/gu, (_, mo: string, d: string) => onDay(MONTHS[Number(mo) - 1] ?? "", d, undefined, undefined))
    .replace(/(?<![\p{L}\p{N}.-])(20\d\d)-(0[1-9]|1[0-2])(?![\p{L}\p{N}-])/gu, (_, y: string, mo: string) => `${MONTHS[Number(mo) - 1]} ${year(Number(y))}`);
}
/** "24 Dec." keeps the full stop it may have ended a sentence with. */
const stop = (m: string): string => (m.endsWith(".") ? "." : "");

const TIME = String.raw`([01]?\d|2[0-4]):([0-5]\d)(?::([0-5]\d))?(?:\s?([ap])\.?m\.?${END})?`;
const TIMES = new RegExp(String.raw`(?<![\p{L}\p{N}:.])${TIME}(?:\s?[-–]\s?${TIME})?(?![\p{N}:])`, "giu");
const times = (t: string): string => t.replace(TIMES, (_, h: string, m: string, s?: string, half?: string, h2?: string, m2?: string, s2?: string, half2?: string) =>
  clock(h, m, s, half) + (h2 && m2 ? ` to ${clock(h2, m2, s2, half2)}` : ""));

/** What may stand after a number that is a place or a code; "on 8770 files" is a count. */
const ALONE = String.raw`(?=[^\p{L}\p{N}\s,.%]|[.,](?!\d)|\s*$|\s+(?:and|or|is|are|was|were|for|while|to|in|at|with|as|now|so|but|again|because|until|which|that|the|a|on|by|from|has|had|does|answers?|stays?)${END}|\s+[^\p{L}\p{N}])`;
const CODES = new RegExp(String.raw`(?<!\p{L})(ports?|pids?|codes?|errno|pin|errors?|issues?|tickets?|builds?|process|extension)(\s*[:=#]\s*|\s+(?:number\s+|is\s+|was\s+)?)(\d{4,5}(?!\d|[.,]\d))((?:(?:\s*[,/]\s*|,?\s+(?:and|or|to)\s+|\s?[-–]\s?)\d{4,5}${ALONE})*)`, "giu");
function codes(t: string): string {
  return t
    .replace(/\.(tsx?|mts|mjs|jsx?|json|md|py|sh|css|html|swift|kt|java|go|rs|ya?ml|toml|sql):(\d{1,6})(?:-(\d{1,6}))?(?::\d+)?(?![\p{L}\p{N}])/giu, (_, ext: string, a: string, b?: string) =>
      `.${ext} line${b ? "s" : ""} ${cardinal(Number(a))}${b ? ` to ${cardinal(Number(b))}` : ""}`)
    .replace(/(?<![\p{L}\p{N}])(localhost|[\p{L}\p{N}][\p{L}\p{N}-]{0,62}(?:\.[\p{L}\p{N}-]{1,63}){1,8}):(\d{2,5})(?![\p{L}\p{N}:.]?\d)/gu, (_, host: string, p: string) => `${host} port ${code(p)}`)
    .replace(/(?<![\p{L}\p{N}:])(?:ports?\s+)?:(\d{2,5})(?![\p{L}\p{N}:])/giu, (_, p: string) => `port ${code(p)}`)
    .replace(/(?<!\p{L})(ports?\s+)(\d{2,3})(?![\p{L}\p{N}]|[.,]\d)/giu, (_, w: string, p: string) => w + code(p))
    .replace(CODES, (_, w: string, gap: string, d: string, more: string) =>
      `${w}${/[:=#]/.test(gap) ? " " : gap}${code(d)}${more.replace(/\s?[-–]\s?/g, " to ").replace(/\d+/g, code)}`)
    .replace(new RegExp(String.raw`(?<!\p{L})(on|at)\s(\d{4,5})${ALONE}`, "giu"), (m, w: string, d: string) => (isYear(d) ? m : `${w} ${code(d)}`))
    .replace(/#(\d+)(?!\p{L})/gu, (_, d: string) => ` number ${d.length > 4 ? code(d) : cardinal(Number(d))}`);
}

const PRE = String.raw`(?:-(alpha|beta|rc|canary|next|dev|preview|pre|snapshot)(?:[.-]?(\d+))?)?`;
const pre = (name?: string, n?: string): string => (name ? ` ${name}${n ? ` ${versionPart(n)}` : ""}` : "");
function versions(t: string): string {
  return t
    .replace(/(\d\.\d+\.\d+)\s?[-–]\s?(?=v?\d+\.\d)/gu, "$1 to ")
    .replace(new RegExp(String.raw`(?<![\p{L}\p{N}])(version\s+)?v(\d+(?:\.(?:\d+|x))*)(?![\p{L}\p{N}])${PRE}`, "giu"), (m, _w: string | undefined, v: string, name?: string, n?: string) =>
      m.startsWith("V") && !_w ? `V ${version(v)}${pre(name, n)}` : `version ${version(v)}${pre(name, n)}`)
    .replace(new RegExp(String.raw`(?<![\p{L}\p{N}]|\d\.)(\d+(?:\.\d+){2,}(?:\.x(?!\p{L}))?)(?!\d)${PRE}`, "gu"), (_, v: string, name?: string, n?: string) => version(v) + pre(name, n))
    .replace(/(?<![\p{L}\p{N}.])(\d+(?:\.\d+)*\.x)(?![\p{L}\p{N}])/gu, (_, v: string) => version(v))
    .replace(/(?<!\p{L})(versions?|SDK|API|Node|Python|Java|Android|iOS|macOS|iPadOS|watchOS|Swift|Kotlin|TypeScript|contract|protocol)\s(\d+\.\d+)(?![\p{L}\p{N}]|\.\d)/gu, (_, w: string, v: string) => `${w} ${version(v)}`);
}

const HTTP = new Set("200 201 204 206 301 302 303 304 307 308 400 401 402 403 404 405 409 410 412 413 415 422 425 426 429 500 501 502 503 504".split(" "));
const PARTS: Readonly<Record<string, string>> = { "1/2": "one half", "1/3": "one third", "2/3": "two thirds", "1/4": "one quarter", "3/4": "three quarters", "1/5": "one fifth", "1/8": "one eighth", "1/10": "one tenth" };
const VULGAR: Readonly<Record<string, string>> = { "½": "1/2", "⅓": "1/3", "⅔": "2/3", "¼": "1/4", "¾": "3/4", "⅕": "1/5", "⅛": "1/8" };
function fractions(t: string): string {
  return t
    .replace(/(\d{1,6})?\s?([½⅓⅔¼¾⅕⅛])/gu, (_, n: string | undefined, f: string) => (n ? `${n} and ${(PARTS[VULGAR[f] ?? ""] ?? "").replace(/^one half/, "a half")}` : PARTS[VULGAR[f] ?? ""] ?? ""))
    .replace(/(?<![\p{L}\p{N}./])24\/7(?![\p{N}/])/gu, "twenty-four seven")
    .replace(/(?<![\p{L}\p{N}./,$€£])(\d{1,6})\/(\d{1,6})(?![\p{L}\p{N}/]|[.,]\d)(?=(\s(?:of|a|an|hours?|the)(?!\p{L}))?)/gu, (_, a: string, b: string, part: string | undefined, at: number, all: string) => {
      if (part && PARTS[`${a}/${b}`]) return PARTS[`${a}/${b}`] ?? "";
      if (a !== b && HTTP.has(a) && HTTP.has(b)) return `${a} or ${b}`;
      // "Windows 10/11" names two; "14/14 passed" and "step 2/3" count.
      const named = a !== b && /(?<!\p{L})(?!(?:step|part|page|phase|round|batch|tests?|score|passed|checks?|got|only|now)\s)\p{Lu}\p{L}{1,30}\s$/iu.exec(all.slice(Math.max(0, at - 32), at));
      return Number(a) <= Number(b) && !(named && /^\p{Lu}/u.test(named[0])) ? `${a} of ${b}` : `${a} slash ${b}`;
    })
    .replace(/(?<![\p{L}\p{N}./:])(\d{1,3}):(\d{1,3})(?![\p{L}\p{N}:])/gu, "$1 to $2");
}

/** Names with digits in them: letters stay, digits become words, whatever joined them is a space. */
function names(t: string): string {
  return t
    .replace(/(?<!\p{L})(sub|mid|pre|post|under|over|non)-(?=\d)/giu, "$1 ")
    .replace(/(?<!\p{L})(UTC|GMT)\s?([-–+])\s?(?=\d)/gu, (_, z: string, s: string) => `${z} ${s === "+" ? "plus" : "minus"} `)
    .replace(/(?<![\p{L}\p{N}_-])([a-z])\s?-\s?(?=\d(?![\p{L}\p{N}-]))/gu, "$1 minus ")
    .replace(/(?<![\p{L}\p{N}_])\p{L}[\p{L}\p{N}_]*(?:[-.][\p{L}\p{N}_]+)*/gu, (token) => !/\d/.test(token) ? token
      : token.split(/(\d+(?:\.\d+)*)/).map((p, i) => (i % 2 ? inName(p) : p.replace(/^[-_.]{1,3}|[-_.]{1,3}$/g, ""))).filter(Boolean).join(" "));
}

function numbers(t: string): string {
  return t
    .replace(/(?<![\p{L}\p{N}.])\.(?=\d)/gu, "0.")
    .replace(/(\d)\s?\.{2,3}\s?(?=\d)/gu, "$1 to ")
    .replace(/(?<![\p{L}\p{N}.,])(\d+(?:\.\d+)?)e([-+]?)(\d+)(?![\p{L}\p{N}])/giu, (_, a: string, s: string, b: string) => `${number(a)} times ten to the ${s === "-" ? "minus " : ""}${number(b)}`)
    .replace(/(?<![\p{L}\p{N}])(\d{1,3})\s?h\s?(\d{1,2})\s?(?:m|min)(?![\p{L}\p{N}])/gu, "$1 h $2 min")
    .replace(/(?<![\p{L}\p{N}])(\d{1,3})\s?m\s?(\d{1,2})\s?s(?![\p{L}\p{N}])/gu, "$1 min $2 s")
    .replace(/(\d(?:[.,]\d{1,9}){0,4})\s?[x×]\s?(?=\d[\d.,]*(\s+equals)?)/gu, (_, a: string, eq?: string) => `${a}${eq ? " times " : " by "}`)
    .replace(/(?<![\p{L}\p{N}])(1[5-9]\d0|20\d0)'?s(?!\p{L})/gu, (_, y: string) => `${year(Number(y))}s`.replace(/ys$/, "ies"))
    .replace(/(?<![\p{L}\p{N}.])(\d{1,6})(?:st|nd|rd|th)(?!\p{L})/gu, (_, n: string) => ordinal(Number(n)))
    .replace(/(?<![\p{L}\p{N}.-])\d+(?:-\d+){2,}(?![\p{L}\p{N}-])/gu, (m) => m.split("-").map((p) => (p.length > 3 ? digits(p) : versionPart(p))).join(" "))
    .replace(new RegExp(String.raw`(\d(?:\s?(?:${alternation([...Object.keys(UNITS), ...Object.keys(TIGHT_UNITS)])})))\s?[-–]\s?(?=[$€£]?\d)`, "gu"), "$1 to ")
    .replace(/(\d)\s?\*\s?(?=\d)/gu, "$1 times ")
    .replace(/(\d)\s?\^\s?(?=\d)/gu, "$1 to the ")
    .replace(VALUE, valueWords)
    .replace(/\d+/g, (d) => ` ${code(d)} `);
}

const MODIFIER_KEYS: Readonly<Record<string, string>> = { "⌘": "command ", "⌥": "option ", "⇧": "shift ", "⌃": "control ", "⏎": "return ", "↵": "return ", "⌫": "delete " };

/** Pictures that carry the meaning: without the word "🚫 Push to main" says the opposite, and a red and a green row the same. */
const PICTURES: Readonly<Record<string, string>> = {
  "🚫": "not allowed", "⛔": "not allowed", "🛑": "stop", "👎": "thumbs down", "👍": "thumbs up",
  "🔴": "red", "🟠": "orange", "🟡": "yellow", "🟢": "green", "🔵": "blue", "🟣": "purple", "🟤": "brown", "⚫": "black", "⚪": "white",
  "🟥": "red", "🟧": "orange", "🟨": "yellow", "🟩": "green", "🟦": "blue", "🟪": "purple", "🟫": "brown",
};
/** With the words that follow, after a pause; alone it is the answer itself ("State: 🔴"). */
const PICTURED = new RegExp(String.raw`(${Object.keys(PICTURES).join("|")})[\uFE0F\u{1F3FB}-\u{1F3FF}]{0,2}(\s?(?=[\p{L}\p{N}]))?`, "gu");

const ELEMENTS = "a|abbr|address|article|aside|audio|b|blockquote|body|br|button|caption|center|cite|code|col|colgroup|dd|del|details|dfn|dialog|div|dl|dt|em|fieldset|figcaption|figure|footer|form|h[1-6]|head|header|hr|html|i|iframe|img|input|ins|kbd|label|legend|li|link|main|mark|menu|meta|nav|ol|optgroup|option|p|pre|q|s|samp|script|section|select|small|source|span|strong|style|sub|summary|sup|svg|table|tbody|td|template|textarea|tfoot|th|thead|title|tr|u|ul|video";
/** `name=value`, or one of the words that stand alone: any other word after a name is a sentence ("a<b and c>d"). */
const ATTRIBUTE = String.raw`\s+(?:[a-z_:][\w:.-]*\s*=\s*(?:"[^"<>]*"|'[^'<>]*'|[^\s"'<>=]+)|(?:open|hidden|checked|disabled|selected|readonly|required|multiple|autofocus|autoplay|controls|loop|muted|defer|async)(?![\w-]))`;
/** An HTML tag, opening or closing, and nothing that only looks like one. */
export const HTML_TAG = String.raw`<(?:/(?:${ELEMENTS})\s*|(?:${ELEMENTS})(?:${ATTRIBUTE})*\s*/?)>`;
// U+0001 stands where a bracket was until all are gone: an inner generic must not put a space into the outer one.
const TYPE = String.raw`[\p{L}_\u0001][\p{L}\p{N}_.?\[\]\u0001-]*`;
/**
 * Brackets that compare nothing: a tag, a generic's types, and "<your token>", which is glued to no word before
 * it and has no space before its end.
 */
const BRACKETED = new RegExp(String.raw`${HTML_TAG}|</[a-z][\w:-]*\s*>|<${TYPE}(?:\s?[,|&]\s?${TYPE})*>|(?<![\p{L}\p{N}_])<\p{L}(?:[^<>]*[^<>\s])?>`, "giu");

function unbracket(t: string): string {
  let out = t;
  // Again while something went: generics are nested.
  for (let before = ""; before !== out;) {
    before = out;
    out = out.replace(BRACKETED, (m) => `\u0001${m.replace(/^<\/?|\/?>$/g, "")}\u0001`);
  }
  return out.replace(/\u0001/g, " ");
}

/** Signs that say something, worded while the numbers beside them can still be seen. */
function signs(t: string): string {
  return unbracket(t
    // A tick beside words only repeats them; standing alone it IS the answer. A cross is never dropped.
    .replace(/[✅✓✔☑]\uFE0F?(?!\s?[\p{L}\p{N}])/gu, "yes").replace(/[❌✗✘✖❎]\uFE0F?(\s?[\p{L}\p{N}])?/gu, (_, next?: string) => (next ? `no, ${next.trim()}` : "no"))
    .replace(/⚠\uFE0F?(?!\s?warning)/giu, "warning: ")
    .replace(PICTURED, (_, picture: string, more?: string) => ` ${PICTURES[picture] ?? ""}${more === undefined ? " " : ": "}`)
    .replace(/[⌘⌥⇧⌃⏎↵⌫]\+?/gu, (k) => MODIFIER_KEYS[k[0] ?? ""] ?? "")
    .replace(/([\d%])\s?(?:→|⇒|➜|[-=]{1,2}>)\s?(?=[~$€£+-]?\.?\d)/gu, "$1 to ")
    .replace(/\s?(?:<-+>|↔|⇄)\s?/gu, " and ").replace(/\s?(?:→|⇒|➜|➔|›|▸|[-=]{1,2}>)\s?/gu, ", then ").replace(/\s?(?:←|<-(?=\s))\s?/gu, ", from ")
    .replace(/↑/gu, " up ").replace(/↓/gu, " down ")
    )
    // One glued comparison between words ("x<y").
    .replace(/(?<=[\p{L}\p{N}_)\]])<(?=[\p{L}_])/gu, " less than ").replace(/(?<=[\p{L}\p{N}_)\]])>(?=[\p{L}_])/gu, " greater than ")
    .replace(/\s?(?:!==?|≠)\s?/gu, " is not ").replace(/\s?(?:>=|≥|⩾)\s?/gu, " at least ").replace(/\s?(?:<=|≤|⩽)\s?/gu, " at most ")
    .replace(/={3}(?!\s?[\p{L}\p{N}])/gu, " ").replace(/\s?={1,3}\s?/gu, " equals ")
    .replace(/(?:(?<=\s|^|\()>|(?<=\S)>(?=\d))\s?(?=[-~$€£\d.\p{L}])/gu, " more than ").replace(/(?:(?<=\s|^|\()<|(?<=\S)<(?=\d))\s?(?=[-~$€£\d.\p{L}])/gu, " less than ")
    .replace(/\s?(?:±|\+\s?\/\s?[-–−])\s?/gu, " plus or minus ").replace(/\s?[−]\s?/gu, " minus ").replace(/\s?≈\s?/gu, " about ")
    .replace(/(?<![\p{L}\p{N}])~\s?(?=[$€£]?[-.]?\d)/gu, "about ").replace(/about about/g, "about")
    .replace(/§\s?/gu, "section ").replace(/∞/gu, " infinity ")
    .replace(/²/gu, " squared").replace(/³/gu, " cubed")
    .replace(/(?<![\p{L}\p{N}])!(?=\p{L})(?!important)/gu, "not ");
}

const PER: Readonly<Record<string, string>> = { s: "second", sec: "second", min: "minute", h: "hour", hr: "hour", d: "day", wk: "week", mo: "month", yr: "year", MTok: "million tokens", Mtok: "million tokens", tok: "token", req: "request" };
const PER_WORDS = `${Object.keys(PER).join("|")}|second|minute|hour|day|week|month|year`;
const EITHER = /(?<![\p{L}/])(yes|true|on|and|either|pass|win|before|up|he|his|open)\/(no|false|off|or|fail|lose|after|down|she|her|closed?)(?![\p{L}/])/giu;

function slashes(t: string): string {
  return t
    .replace(new RegExp(String.raw`(\p{L})\s?\/\s?(${PER_WORDS})(?![\p{L}\p{N}/])`, "gu"), (_, w: string, p: string) => `${w} per ${PER[p] ?? p}`)
    .replace(/(dollars?|cents?|euros?|pounds?|pence)\s?\/\s?(?=\p{L})/gu, "$1 per ")
    .replace(/(?<!\p{L})w\/o(?!\p{L})\s?/giu, "without ").replace(/(?<!\p{L})w\/\s?(?=\p{L})/giu, "with ").replace(/(?<!\p{L})n\/a(?!\p{L})/giu, "not available")
    .replace(EITHER, (_, a: string, b: string) => (/^and$/i.test(a) ? "and or" : /^either$/i.test(a) ? "either or" : `${a} or ${b}`))
    // CI/CD, I/O, A/B: one name, no pause.
    .replace(/(?<![\p{L}/])(\p{Lu}{1,3})\/(?=\p{Lu}{1,3}(?![\p{L}/]))/gu, "$1 ")
    .replace(/(?<![\p{L}/])(origin|upstream|feat|feature|fix|bugfix|hotfix|chore|release)\/(?=\p{L})/gu, "$1 ")
    .replace(/(?<=^|[\s,(])\/(?=\p{L})/gu, "slash ")
    .replace(/\s?\/{1,3}\s?/g, ", ");
}

const SHORT_FORMS: readonly (readonly [RegExp, string])[] = [
  // A callout's label ("> [!WARNING]"), before its "!" is taken for a "not".
  ...["Note", "Tip", "Important", "Warning", "Caution"].map((w) => [new RegExp(String.raw`\[!${w}\]`, "giu"), `${w}.`] as const),
  [/(?<!\p{L})e\.\s?g\.?(?!\p{L})/giu, "for example"], [/(?<!\p{L})i\.\s?e\.?(?!\p{L})/giu, "that is"],
  // The folder is spelled, never "and so on". Without its full stop "etc" is the short form only after a comma ("the etc folder").
  [/(?<=(?:^|[\s("'])~?\/)etc(?![\p{L}\p{N}])|(?<![\p{L}\p{N}])etc(?=\/)/gu, "E T C"],
  // The same folder at the end of a path from a variable, the root, a dot or a system folder. The literal is
  // looked for first, so that the look back is not made at every character.
  [/etc(?![\p{L}\p{N}])(?<=(?:^|[\s("'])(?:(?:\$|\/|(?:~|\.{1,2})(?=\/))\S*|(?:usr|var|opt|private)(?:\/[^\s/]+)*)\/etc)/gu, "E T C"],
  [/(?<!\p{L})etc\.(?=\s+\p{Lu}|\s*$)/gu, "and so on."], [/(?<!\p{L})etc\.|(?<=,\s?)etc(?![\p{L}\p{N}])/gu, "and so on"],
  [/(?<!\p{L})vs\.?(?!\p{L})/giu, "versus"], [/(?<!\p{L})approx\.?(?!\p{L})/giu, "about"], [/(?<!\p{L})incl\.(?!\p{L})/giu, "including"], [/(?<!\p{L})cf\.(?!\p{L})/giu, "see"],
  [/(?<![\p{L}\p{N}])e2e(?![\p{L}\p{N}])/giu, "end to end"], [/(?<![\p{L}\p{N}])k8s(?![\p{L}\p{N}])/giu, "kubernetes"],
  [/(?<![\p{L}\p{N}])i18n(?![\p{L}\p{N}])/giu, "internationalization"], [/(?<![\p{L}\p{N}])a11y(?![\p{L}\p{N}])/giu, "accessibility"],
  [/(?<!\p{L})C\+\+/gu, "C plus plus"], [/(?<!\p{L})([CF])#/gu, "$1 sharp"],
];

const squeeze = (t: string): string => t.replace(/\s+/g, " ");

/** Things to look at, not to hear: links, ids, hashes, colours. */
function toLookAt(t: string): string {
  return t
    // The brackets round a link or an address go first: "at" and "a link to" would make words of what is inside.
    .replace(/<((?:https?:\/\/|mailto:)[^\s<>]+|[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+)>/giu, " $1 ")
    .replace(/https?:\/\/(?:www\.)?([^\s/<>()"']+)(\/[^\s<>()"']*)?/giu, (all, site: string) => `a link to ${site.replace(/[.,;:!?]$/, "")}${/[.,;:!?]$/.exec(all)?.[0] ?? ""}`)
    .replace(/(?<![\p{L}\p{N}._%+-])([\p{L}\p{N}._%+-]+)@((?:[\p{L}\p{N}-]+\.)+\p{L}{2,})/gu, "$1 at $2")
    .replace(/(?<![\p{L}\p{N}])[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}(?![\p{L}\p{N}])/giu, "an ID on the screen")
    .replace(/#(?=[0-9a-f]*[a-f])(?:[0-9a-f]{6}|[0-9a-f]{8}|[0-9a-f]{3}(?=[^\p{L}\p{N}]|$))(?![\p{L}\p{N}])/giu, "a colour on the screen")
    .replace(/(?<![\p{L}\p{N}])0x[0-9a-f]+(?![\p{L}\p{N}])/giu, "a hex value on the screen")
    .replace(/(?<![\p{L}\p{N}_.])(?=[0-9a-f]*\d)(?=[0-9a-f]*[a-f])[0-9a-f]{7,64}(?![\p{L}\p{N}_])/giu, HASH);
}

/** What is left is punctuation: a pause where a reader would make one, nothing where not. */
function pauses(t: string): string {
  return t
    .replace(/(\p{L})\(s\)/gu, "$1s").replace(/\(\)/g, "")
    .replace(/(?:…|\.{3})(?=\s\p{Lu}|\s?$)/gu, ".").replace(/\s?(?:…|\.{3})\s?/gu, ", ")
    .replace(/(\p{L})–(?=\p{L})/gu, "$1 to ").replace(/\s?[—–]\s?/gu, ", ").replace(/(?<=\s)-{1,3}(?=\s)/g, ",")
    .replace(/(?<=^|[\s,(])--?(?=\p{L}{1,2}(?!\p{L}))/gu, (d) => (d === "-" ? "dash " : "")).replace(/(?<=^|[\s,(])--?(?=\p{L})/gu, "")
    .replace(/\|\|/g, " or ").replace(/\s?[·•|]\s?/gu, ", ").replace(/&+/g, " and ").replace(/%/g, " percent").replace(/@/g, " at ").replace(/\+/g, " plus ").replace(/\s\*\s/g, " times ")
    .replace(/(?<![\p{L}.])((?:\p{L}\.){2,})(?=\s\p{Lu}|\s?$)/gu, (m) => `${m.slice(0, -1).replace(/\./g, " ")}.`).replace(/(?<![\p{L}.])(?:\p{L}\.){2,}/gu, (m) => m.replace(/\./g, " "))
    .replace(/(?<=\p{L})\.(?=\p{L})/gu, " dot ").replace(/(?<=^|[\s,(])\.(?=\p{L})/gu, "dot ")
    .replace(/(?<=\p{L}):(?=\p{L})/gu, " ")
    .replace(/(?<=^|[\s(])'{1,3}(?=\S)|(?<=\S)'{1,3}(?=[\s).,;:!?]|$)/gu, "")
    .replace(/\s?\(\s?/g, ", ").replace(/\s?\)/g, ", ")
    .replace(/[^\p{L}\p{M}\s.,;:!?'-]/gu, " ")
    .replace(/(?<!\p{L})-{1,3}|-{1,3}(?!\p{L})/gu, " ");
}

function tidy(t: string): string {
  return squeeze(squeeze(t)
    .replace(/\b(the|a|an|this|that|its|your|my|our) an? (number|hash|ID|colour|hex value) on the screen/gi, "$1 $2 on the screen")
    .replace(/a (hash|number) on the screen(?:(?: ?,| and| or|, and|, or)? a \1 on the screen)+/g, (_, w: string) => `${w === "hash" ? "hashes" : "numbers"} on the screen`)
    // Of two marks in a row the stronger one stays: a comma never does.
    .replace(/,(?=\s?[.,;:!?])/g, "").replace(/([.!?;:])\s?,/g, "$1")
    .replace(/[!?]{0,3}\?[!?]{0,3}/g, "?").replace(/!{2,3}/g, "!").replace(/\.{2,3}/g, ".").replace(/([.!?:;])(?:\s?\.){1,3}/g, "$1").replace(/\.\s?(?=[:;!?])/g, "")
    .replace(/([.,;:!?])(?=[^\s.,;:!?])/g, "$1 "))
    .replace(/ (?=[.,;:!?])/g, "").replace(/^(?:[.,;:] ?){1,6}/, "").trim();
}

/** Plain English text → the words a voice gets. Never a digit in it; empty when there was nothing to say. */
export function speakable(text: string): string {
  // Every pass below may count on single spaces and on at most three of the same sign in a row.
  let t = squeeze(text.normalize("NFC")).replace(/[\u200B-\u200D\u2060\uFEFF\u00AD]/g, "").replace(/[\u2010\u2011]/g, "-").replace(/[’‘ʼ]/g, "'").replace(/[„“”«»]/g, "\"").replace(/([^\p{L}\p{N}\s])\1{3,}/gu, "$1$1$1")
    // A quoted phrase runs into the words around it without a pause; a quoted word does not.
    .replace(/"([^"]+)"/g, (_, q: string) => (q.trim().split(" ").length > 3 ? `, ${q}, ` : q)).replace(/"/g, "");
  t = toLookAt(t);
  for (const [re, word] of SHORT_FORMS) t = t.replace(re, word);
  t = codes(times(dates(t)));
  t = squeeze(signs(t)).replace(/\p{Extended_Pictographic}|[\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}\uFE0F\u20E3]/gu, " ");
  t = fractions(t).replace(/[^\d\P{N}]/gu, (c) => c.normalize("NFKC").replace(/\u2044/g, "/"));
  t = squeeze(numbers(names(versions(t))));
  const said = tidy(pauses(squeeze(slashes(t))));
  // A closing bracket is a pause only when something follows it.
  return said.endsWith(",") && !text.trimEnd().endsWith(",") ? said.slice(0, -1) : said;
}
