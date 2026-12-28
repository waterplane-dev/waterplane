/**
 * The words a voice gets (`shared/speakable.mts`): every number and sign spelled out, no meaning changed.
 *
 *     node --test packages/extensions/read-aloud/web/speakable.test.mjs
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { speakable } from "../shared/speakable.mts";

const all = (pairs) => { for (const [written, said] of pairs) assert.equal(speakable(written), said, written); };

test("counts, decimals and long numbers", () => all([
  ["1,524 turns", "one thousand five hundred twenty-four turns"],
  ["7539 tests", "seven thousand five hundred thirty-nine tests"],
  ["0.79 of 3.14", "zero point seven nine of three point one four"],
  ["1,234.5", "one thousand two hundred thirty-four point five"],
  [".5 left", "zero point five left"],
  ["007 and 0", "zero zero seven and zero"],
  ["1,2,3", "one, two, three"],
  ["2,000,000 rows", "two million rows"],
  ["build 2612241030 is up", "build a number on the screen is up"],
  ["the 219029196 bytes", "the number on the screen bytes"],
]));

test("a minus, a decimal point and a not are never lost", () => all([
  ["-5 and −0.5", "minus five and minus zero point five"],
  ["from -3 to +3", "from minus three to plus three"],
  ["(-2)", "minus two"],
  ["-0.5–0.5", "minus zero point five to zero point five"],
  ["-$5", "minus five dollars"],
  ["n-1 items, UTC-5", "n minus one items, UTC minus five"],
  ["10 - 3 = 7", "ten minus three equals seven"],
  ["a != b, a ≠ b", "a is not b, a is not b"],
  ["!ready", "not ready"],
  ["it isn’t, don't, not", "it isn't, don't, not"],
  ["Windows: ❌", "Windows: no"],
  ["❌ Linux", "no, Linux"],
]));

test("a picture that carries the meaning is worded", () => all([
  ["🚫 Push to main.", "not allowed: Push to main."],
  ["⛔ Delete the backup.", "not allowed: Delete the backup."],
  ["State: 🟢", "State: green"],
  ["State: 🔴.", "State: red."],
  ["🔴 e2e, ⚪️ lint", "red: end to end, white: lint"],
  ["Review: 👎🏽", "Review: thumbs down"],
]));

test("versions are read part by part, decimals digit by digit", () => all([
  ["version 0.1.48", "version zero point one point forty-eight"],
  ["v2.1.3 is out.", "version two point one point three is out."],
  ["v0.1.46-beta.2", "version zero point one point forty-six beta two"],
  ["SDK 1.24, not 1.24 s", "SDK one point twenty-four, not one point two four seconds"],
  ["0.1.46 → 0.1.48", "zero point one point forty-six to zero point one point forty-eight"],
  ["3.2.x", "three point two point x"],
]));

test("codes go digit by digit, counts and lines do not", () => all([
  ["port 8770, and Kokoro listens on 8101.", "port eight seven seven zero, and Kokoro listens on eight one zero one."],
  ["ports 8770 and 8101 are busy", "ports eight seven seven zero and eight one zero one are busy"],
  ["on :8797 and localhost:8770", "on port eight seven nine seven and localhost port eight seven seven zero"],
  ["pid 48213", "pid four eight two one three"],
  ["on 4096 tokens", "on four thousand ninety-six tokens"],
  ["line 1234, exit code 1", "line one thousand two hundred thirty-four, exit code one"],
  ["core.md:5", "core dot md line five"],
  ["#123 and #112194", "number one hundred twenty-three and number one one two one nine four"],
]));

test("money, percent and units", () => all([
  ["$0.002, $0.47, $12.50, $1", "zero point zero zero two dollars, forty-seven cents, twelve dollars and fifty cents, one dollar"],
  ["$60-120 or $60–$120", "sixty to one hundred twenty dollars or sixty to one hundred twenty dollars"],
  ["€5, 5 €, $1.2M, ~$225", "five euros, five euros, one point two million dollars, about two hundred twenty-five dollars"],
  ["$3/MTok", "three dollars per million tokens"],
  ["47%, 10–15% fewer", "forty-seven percent, ten to fifteen percent fewer"],
  ["250ms, 15.1 s, 1 s, 5 min, 1 h", "two hundred fifty milliseconds, fifteen point one seconds, one second, five minutes, one hour"],
  ["2h 20m, a 5-min break", "two hours twenty minutes, a five minute break"],
  ["64 KB, 8GB, 1.5 TB, 512 B", "sixty-four kilobytes, eight gigabytes, one point five terabytes, five hundred twelve bytes"],
  ["the 8 GB limit, the 8 GB of it", "the eight gigabyte limit, the eight gigabytes of it"],
  ["390px, 24 kHz, 60fps, 5 MB/s", "three hundred ninety pixels, twenty-four kilohertz, sixty frames per second, five megabytes per second"],
  ["14.5x faster, 2× slower", "fourteen point five times faster, two times slower"],
  ["540 x 1280", "five hundred forty by one thousand two hundred eighty"],
  ["128k and 5M", "one hundred twenty-eight thousand and five million"],
  ["100+ tests, 5+ GB", "one hundred or more tests, five or more gigabytes"],
]));

test("ranges, dates and clock times", () => all([
  ["6-9, 6–9 px, 0.1–0.2 s", "six to nine, six to nine pixels, zero point one to zero point two seconds"],
  ["2026-12-24", "December twenty-fourth twenty twenty-six"],
  ["24 Dec, 3 December 2026, Dec 24, 2026", "December twenty-fourth, December third twenty twenty-six, December twenty-fourth twenty twenty-six"],
  ["9–21 December", "December ninth to twenty-first"],
  ["2026-12-24T09:41:00Z", "December twenty-fourth twenty twenty-six at nine forty-one UTC"],
  ["at 09:41, 14:05, 09:00, 4:30 am", "at nine forty-one, fourteen oh five, nine o'clock, four thirty A M"],
  ["20:00-06:00", "twenty o'clock to six o'clock"],
  ["in 2026, 1999, 2005 and the 1990s", "in twenty twenty-six, nineteen ninety-nine, two thousand five and the nineteen nineties"],
  ["1st, 2nd, 18th, 21st", "first, second, eighteenth, twenty-first"],
]));

test("a slash is a fraction only where it is one", () => all([
  ["23 of 24, 14/14 passed", "twenty-three of twenty-four, fourteen of fourteen passed"],
  ["3/4 of the files, 3/4 done", "three quarters of the files, three of four done"],
  ["gets 401/403", "gets four hundred one or four hundred three"],
  ["on Windows 10/11", "on Windows ten slash eleven"],
  ["yes/no, and/or, w/o it", "yes or no, and or, without it"],
  // "or" would be a claim: the text says both.
  ["iPhone/iPad, CI/CD", "iPhone, iPad, CI CD"],
  ["type /fast", "type slash fast"],
]));

test("signs become words or a pause", () => all([
  ["~66 (≥ 5, > 8 GB)", "about sixty-six, at least five, more than eight gigabytes"],
  ["size <= 10 && x < 3", "size at most ten and x less than three"],
  ["voice → draft, 103→62", "voice, then draft, one hundred three to sixty-two"],
  ["this & that — done… Next", "this and that, done. Next"],
  ["he said \"no\" twice", "he said no twice"],
  ["the \"do not touch this\" sign", "the, do not touch this, sign"],
  ["Tuesday–Thursday", "Tuesday to Thursday"],
  ["🎉 Done ✅", "Done yes"],
  ["Use e.g. this, etc. The end", "Use for example this, and so on. The end"],
]));

test("names with digits lose the digits, not the name; things to look at are named", () => all([
  ["h264, m4a, P20, sha256", "h two six four, m four a, P twenty, sha two five six"],
  ["gemma3:4b, GPT-5.6, 2FA, e2e", "gemma three four b, GPT five point six, two FA, end to end"],
  ["R-web-001", "R-web zero zero one"],
  ["commit c1b7824.", "commit a hash on the screen."],
  ["(59eefddb, 52fe4403c)", "hashes on the screen"],
  ["see https://www.example.com/a/b?c=1.", "see a link to example dot com."],
  ["the facade and the decade", "the facade and the decade"],
]));

/** Pseudo-random, the same every run. */
function* mixes(count, parts) {
  let seed = 11;
  const next = (n) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
  for (let i = 0; i < count; i++) yield Array.from({ length: 1 + next(12) }, () => parts[next(parts.length)]).join("");
}
const PARTS = [" ", " ", ".", ",", "-", "–", "/", ":", "$", "€", "%", "~", "x", "×", "1", "7", "0", "42", "2026", "8770", "1,524", "3.5", "0.1.48", "12:30", "Dec", "port", "ms", " GB", "k", "v", "a", "word", "(", ")", "\"", "'", "+", "=", ">", "<", "→", "#", "@", "½", "²", "é", "🎉", "٣", "①", "\n", "_", "&", "|", "!", "?", "…", "[", "`", "*"];

test("whatever comes in: no digit and no sign comes out", () => {
  for (const t of mixes(20_000, PARTS)) {
    const said = speakable(t);
    assert.doesNotMatch(said, /[^\p{L}\p{M} .,;:!?'-]/u, JSON.stringify(t));
    assert.doesNotMatch(said, /^[\s.,;:]| $| {2}| [.,;:!?]/, JSON.stringify(t));
  }
});

test("a very long run of one sign takes no noticeable time", () => {
  const start = performance.now();
  for (const p of [...PARTS, "1-", "1.", "a.", "a@", "http://a.", "port 8770, ", "e.g. ", "$1", "Dec 24-", "12:30-"]) speakable(p.repeat(Math.ceil(8000 / p.length)));
  assert.ok(performance.now() - start < 15_000);
});

test("money keeps its magnitude before the currency, and gets no cents from it", () => all([
  ["It costs $1.5 million a month.", "It costs one point five million dollars a month."],
  ["Saves $1.50 million.", "Saves one point five zero million dollars."],
  ["We raised $2 billion.", "We raised two billion dollars."],
  ["About €5 thousand.", "About five thousand euros."],
  ["$1-2 Million", "one to two million dollars"],
  ["1 million € and 2 million rows", "one million euros and two million rows"],
]));

test("a range whose ends carry different magnitudes is not a subtraction", () => all([
  ["Budget: $500 thousand - $2 million.", "Budget: five hundred thousand to two million dollars."],
  ["between 800 thousand - 1.2 million users", "between eight hundred thousand to one point two million users"],
  ["$800m - $1.2B", "eight hundred million to one point two billion dollars"],
  ["800m - 1.2bn users", "eight hundred m to one point two bn users"],
  ["$2 million - $500 thousand", "two million dollars minus five hundred thousand dollars"],
  ["2 m - 1 m", "two m minus one m"],
]));

test("the folder etc is not \"and so on\"", () => all([
  ["The file /etc is broken.", "The file slash E T C is broken."],
  ["Look in /etc.", "Look in slash E T C."],
  ["Edit etc/hosts", "Edit E T C, hosts"],
  ["Delete the etc folder.", "Delete the etc folder."],
  ["logs, pictures, etc and more", "logs, pictures, and so on and more"],
  ["logs etc. and more", "logs and so on and more"],
]));

test("plus or minus keeps its minus", () => all([
  ["It is +/- 5% off.", "It is plus or minus five percent off."],
  ["It is +/-3 ms.", "It is plus or minus three milliseconds."],
]));

test("two glued comparisons are no tag, and a single one keeps its sign", () => all([
  ["a<b and c>d", "a less than b and c greater than d"],
  ["If x<y and z>w, stop.", "If x less than y and z greater than w, stop."],
  ["Keep x<y here.", "Keep x less than y here."],
  ["count>limit fails", "count greater than limit fails"],
  ["if size <limit and count >max", "if size less than limit and count more than max"],
]));

test("brackets of a tag, a generic, a placeholder, a link or an address compare nothing", () => all([
  ["an Array<string> here", "an Array string here"],
  ["a Promise<Array<string>> and a Map<string, number>", "a Promise Array string and a Map string, number"],
  ["Type <your token> here", "Type your token here"],
  ["Mail Jo<jo@example.com> today", "Mail Jo jo at example dot com today"],
  ["See <https://example.com/a> now", "See a link to example dot com now"],
  ["a => b, c -> d, e <- f", "a, then b, c, then d, e, from f"],
]));

test("a callout's label at the start of a quote is its word, not a \"not\"", () => all([
  ["[!WARNING] The lamp is hot.", "Warning. The lamp is hot."],
  ["[!NOTE]", "Note."],
  ["[!TIP] Wait.", "Tip. Wait."],
  ["[!important] Save first.", "Important. Save first."],
  ["[!CAUTION] !ready", "Caution. not ready"],
]));

test("a variable or relative path ending in etc before a full stop is named", () => all([
  ["It is in $PREFIX/etc.", "It is in PREFIX, E T C."],
  ["Edit ~/conf/etc. Then stop.", "Edit, conf, E T C. Then stop."],
  ["Look in ${ROOT}/usr/local/etc.", "Look in ROOT, usr, local, E T C."],
  ["Copy the logs/pictures/etc.", "Copy the logs, pictures, and so on."],
]));
