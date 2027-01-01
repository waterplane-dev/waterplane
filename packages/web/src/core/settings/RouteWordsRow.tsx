/** The words the start page goes by (`shared/routewords.ts`): written by hand here, or suggested by a model on a tap and
 *  added by the person. Each keystroke is kept at once, since this box is the only copy of what was typed. */
import { useMemo } from "react";
import { Loader2, Sparkles, TextSearch } from "lucide-react";
import { ROUTE_WORDS_DEFAULT, addRouteWords, parseRouteWords, unknownRouteRepos } from "@waterplane/shared";
import { api } from "../../api";
import { ConfirmButton } from "../../Confirm";
import { Button } from "../../kit/Button";
import { core } from "../api.ts";
import { SetCustom, SetLine, SetNote, SetWarn } from "../../SettingsKit";
import { setPref, usePref } from "../prefs";
import { wordsWorld } from "../start/startLogic.ts";
import { useStore } from "../../sdk/store.ts";
import { askRouteWords, dropRouteWordsAnswer, routeWordsAsked } from "./routeWordsAsk.ts";

const count = (n: number, one: string): string => `${n} ${one}${n === 1 ? "" : "s"}`;

export function RouteWordsRow() {
  const text = usePref("routeWords");
  const words = useMemo(() => parseRouteWords(text), [text]);
  const repos = core().world.repos;
  // With no list of repos yet nothing can be called unknown.
  const unknown = repos.length ? unknownRouteRepos(words, wordsWorld(repos, []).repos) : [];
  const mine = words.rules.filter((r) => !r.target.startsWith("@"));
  const { asking, answer } = useStore(routeWordsAsked);
  const add = answer?.ok ? answer.add : [];
  return (
    <SetCustom id="route-words" label="words that fill in the start page" icon={TextSearch}
      note={`${count(mine.filter((r) => !unknown.includes(r.target)).length, "line")} for repos, ${words.rules.length - mine.length} for time, model and the rest. A repo's own name always counts.`}
      more={<>
        <p>One line each: a repo's name, a colon, then what you call it: <b>my-shop: invoice*, check out, /order \d+/</b>. Words match whole, in any case; <b>*</b> at the end allows any ending; between slashes stands a regular expression. A line starting with # is a comment.</p>
        <p>Lines with @ say when or how: <b>@tonight</b>, <b>@tomorrow</b>, <b>@free</b> (when nothing runs there), <b>@backlog</b>, <b>@reset</b>, <b>@repeat</b>, <b>@now</b>, <b>@build</b>, <b>@model opus</b>, <b>@open usage</b>.</p>
        <p>Words that fit two repos pick neither: the start page offers both. Everything is read on this phone, also without a connection.</p>
        <p><b>suggest words</b> sends your repos' names, the first line of their README, the open sessions' names and how your earlier requests began to the model that also names your tabs (Claude, unless the desktop is set to another). Only on your tap, and nothing is added before you say so.</p>
      </>}>
      <textarea className="guardrail-text" rows={10} value={text} aria-label="words that fill in the start page"
        placeholder="my-shop: invoice*, check out" autoCapitalize="off" autoCorrect="off" spellCheck={false}
        onChange={(e) => setPref("routeWords", e.target.value)} />
      {words.bad.slice(0, 5).map((b) => <SetWarn key={`${b.line}|${b.text}`}>Line {b.line}, “{b.text.slice(0, 60)}” is not used: {b.why}.</SetWarn>)}
      {words.bad.length > 5 && <SetWarn>{words.bad.length - 5} more are not used.</SetWarn>}
      {unknown.length > 0 && <SetWarn tone="plain">No repo here is called {unknown.slice(0, 5).join(", ")}{unknown.length > 5 ? ` and ${unknown.length - 5} more` : ""}.</SetWarn>}
      <SetLine>
        <Button onClick={() => void askRouteWords(text, api.routeWords)}>{asking ? <Loader2 size={14} className="spin" aria-hidden /> : <Sparkles size={14} aria-hidden />} {asking ? "writing words, about a minute…" : "suggest words"}</Button>
        {text !== ROUTE_WORDS_DEFAULT && <ConfirmButton className="link-btn" confirm="replace my list?" onConfirm={() => { dropRouteWordsAnswer(); setPref("routeWords", ROUTE_WORDS_DEFAULT); }}>built-in list</ConfirmButton>}
      </SetLine>
      <div role="status">
        {answer && !answer.ok && <SetWarn>{answer.why}</SetWarn>}
        {answer?.ok && !add.length && <SetNote as="p">No new words: the list has what could be told apart.</SetNote>}
        {add.length > 0 && <>
          {add.map((a) => <SetNote as="p" key={a.target}><b>{a.target}</b>: {a.words.join(", ")}</SetNote>)}
          <SetLine>
            {/* Onto the list as it is now: it may have been typed in while the model wrote. */}
            <Button variant="primary" onClick={() => { setPref("routeWords", addRouteWords(text, add)); dropRouteWordsAnswer(); }}>add these to {count(add.length, "repo")}</Button>
            <Button onClick={() => dropRouteWordsAnswer()}>no thanks</Button>
          </SetLine>
        </>}
      </div>
    </SetCustom>
  );
}
