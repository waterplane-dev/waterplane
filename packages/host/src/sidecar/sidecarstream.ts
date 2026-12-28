/**
 * Reads a `claude -p` run that prints its answer word by word (`--output-format stream-json --include-partial-messages`): one JSON
 * object a line, the words in `text_delta`s, and as the last line the envelope `--output-format json` would have printed alone.
 */
export interface TextStream {
  /** Stdout as it comes; a chunk may end anywhere. */
  push(chunk: string): void;
  /** The run is over: the envelope, else whatever it printed that was no JSON (a CLI that refused in words). Never the stream itself,
   *  whose lines about the account would read as one that is blocked. */
  end(): string;
}

const fields = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? v : {}) as Record<string, unknown>;

export function createTextStream(onText: (soFar: string) => void): TextStream {
  let open = "", text = "", envelope: string | null = null;
  const loose: string[] = [];
  const read = (raw: string): boolean => {
    const line = raw.trim();
    if (!line) return false;
    let o: Record<string, unknown>;
    try { o = fields(JSON.parse(line)); } catch { loose.push(line); return false; }
    if (o.type === "result") envelope = line;
    if (o.type !== "stream_event") return false;
    const e = fields(o.event), delta = fields(e.delta);
    // A call the CLI had to begin again writes from the start.
    if (e.type === "message_start") text = "";
    if (e.type !== "content_block_delta" || delta.type !== "text_delta" || typeof delta.text !== "string") return false;
    text += delta.text;
    return true;
  };
  return {
    push(chunk) {
      open += chunk;
      let more = false;
      for (let nl = open.indexOf("\n"); nl >= 0; nl = open.indexOf("\n")) {
        more = read(open.slice(0, nl)) || more;
        open = open.slice(nl + 1);
      }
      if (more) onText(text);
    },
    end() { read(open); open = ""; return envelope ?? loose.join("\n"); },
  };
}
