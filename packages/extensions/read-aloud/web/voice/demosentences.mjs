// Every sentence the demo's voice says for the scenario `read-aloud`, each once: shared by the script that makes the
// clips and the test that holds the clips to the words.
import { closingQuestion } from "../../shared/answer.mts";
import { toSegments } from "../../shared/segments.mts";
import { rewordedSteps } from "../playerLogic.ts";
import { demoWords } from "./demowords.ts";
import { SAMPLE } from "./voiceLogic.ts";

export function demoSentences(answer) {
  const all = [
    ...toSegments(answer),
    ...rewordedSteps(demoWords("gist", answer), "gist", closingQuestion(answer)).segments,
    ...rewordedSteps(demoWords("reworded", answer), "reworded", null).segments,
  ].map((s) => s.say);
  return [...new Set([...all, SAMPLE])];
}
