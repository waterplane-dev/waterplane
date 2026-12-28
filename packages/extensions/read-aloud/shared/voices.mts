/**
 * What a set-up tap may download: Kyutai's Pocket TTS, one plain table, every file pinned by size and sha256.
 *
 * The program is the official release of github.com/kyutai-labs/pocket-tts (MIT), the English model and the
 * voices are huggingface.co/kyutai/pocket-tts-without-voice-cloning (CC BY 4.0, ungated). Downloaded from
 * upstream on a person's tap; never bundled or redistributed. Left out on purpose: `cosette` (Expresso) and
 * `jean` (EARS) are non-commercial, and the voices that are for other languages.
 */
export interface PinnedFile { readonly file: string; readonly url: string; readonly bytes: number; readonly sha256: string }

export const POCKET_RELEASE = "v4.0.1";
const REL = `https://github.com/kyutai-labs/pocket-tts/releases/download/${POCKET_RELEASE}/`;
const HF = "https://huggingface.co/kyutai/pocket-tts-without-voice-cloning/resolve/";

/** By `${process.platform}-${process.arch}`. The archive holds `<stem>/pocket-tts`. Native Windows has a build
 *  too; the host there runs in WSL, which is `linux-x64`. */
export const POCKET_PROGRAMS: Readonly<Record<string, PinnedFile>> = {
  "darwin-arm64": { file: "pocket-tts-3.3.0-aarch64-apple-darwin.tar.gz", url: `${REL}pocket-tts-3.3.0-aarch64-apple-darwin.tar.gz`, bytes: 7696220, sha256: "ee9ca6c7c000ee72c5846e3a8ba01d08f56636d94a614d2259c3f12b8fd69afa" },
  "darwin-x64": { file: "pocket-tts-3.3.0-x86_64-apple-darwin.tar.gz", url: `${REL}pocket-tts-3.3.0-x86_64-apple-darwin.tar.gz`, bytes: 8376592, sha256: "f04baa94d4fc47a689cc9f11ca2b0ba869dc002f9e78e15d387c6ecaeb1d654b" },
  "linux-arm64": { file: "pocket-tts-3.3.0-aarch64-unknown-linux-gnu.tar.gz", url: `${REL}pocket-tts-3.3.0-aarch64-unknown-linux-gnu.tar.gz`, bytes: 8172287, sha256: "2b9a727bffd86ea6d73370d675cbd91a7db118f11b7f5a60343c2d5da12b187a" },
  "linux-x64": { file: "pocket-tts-3.3.0-x86_64-unknown-linux-gnu.tar.gz", url: `${REL}pocket-tts-3.3.0-x86_64-unknown-linux-gnu.tar.gz`, bytes: 8641335, sha256: "9abff0aa138a804e44052952d8c3bdaae247fb267ca8f4b83fe178897d1a0559" },
};

export const POCKET_MODEL: PinnedFile = { file: "model.safetensors", url: `${HF}a7056f505a4a8ca72d8b5fb1440071d6f1a35739/languages/english/model.safetensors`, bytes: 219029196, sha256: "4c56cbd171c63e8a26ea61f5d48b8a0cd8f3c51f4652c0ab9a19bfcced8c931d" };
export const POCKET_TOKENIZER: PinnedFile = { file: "tokenizer.json", url: `${HF}00eac05ed3d16bdc3f6b5d598874019c34a89214/languages/english/tokenizer.json`, bytes: 245020, sha256: "f498428e1eafee50492f7be13dc9bfafcfc12e508cd0eb1b01c92ecd5d8c6687" };

export interface PocketVoice extends PinnedFile {
  readonly id: string;
  readonly name: string;
  /** Whose recording the voice was made from, for the credit line. */
  readonly from: string;
  readonly licence: "CC BY 4.0" | "CC0";
}
const V = `${HF}a3055dcb533cf2ec90458008a01e7cef550bae2a/languages/english/embeddings/`;
const voice = (id: string, name: string, from: string, licence: PocketVoice["licence"], bytes: number, sha256: string): PocketVoice =>
  ({ id, name, from, licence, file: `${id}.safetensors`, url: `${V}${id}.safetensors`, bytes, sha256 });
const VCTK = "VCTK corpus", ZERO = "Voice-Zero (LibriVox)", GIVEN = "Unmute voice donations";

export const POCKET_DEFAULT_VOICE = "alba";
export const POCKET_VOICES: readonly PocketVoice[] = [
  voice("alba", "Alba", "Alba MacKenna", "CC BY 4.0", 6244152, "4206b7194018c7e345e5cfd99f147caad36285df858ea153d0188c40d9f261e5"),
  voice("anna", "Anna", VCTK, "CC BY 4.0", 7620408, "4f1a928fc92ae04367324cc5d880745c1e6680bd56bf99e5d26a1e80c2cff421"),
  voice("azelma", "Azelma", VCTK, "CC BY 4.0", 7178040, "cc09e106a1acf5fe0b4c5de61b2b7686080b7bab853f9c11bfef219801bf3126"),
  voice("bill_boerst", "Bill Boerst", ZERO, "CC0", 6539064, "063b245f60f682a2403e4c61d2e8754e0a2916d75b2cd515cc97355a9e7a10a8"),
  voice("caro_davy", "Caro Davy", ZERO, "CC0", 5064504, "971a47f7e655e4e377915b2862f2b1242aa4f27659ed936c85387bc2dfe17595"),
  voice("charles", "Charles", VCTK, "CC BY 4.0", 6195000, "21806203b56a8ee954b66a33fcdea636c67cd54760f20f12f7586062d9455337"),
  voice("eponine", "Eponine", VCTK, "CC BY 4.0", 6932280, "897d1d697e433f4ac1f0a8957fd2d69b073e316935c681fe488a7bf63a2b9a7b"),
  voice("eve", "Eve", VCTK, "CC BY 4.0", 6145848, "d31289743fdf306517925afb91e99c27b4d336c127013d2c4d1212791a41cf37"),
  voice("fantine", "Fantine", VCTK, "CC BY 4.0", 6440760, "a1803e41334934b199f4c7a2a4cec1069a75c0b3cb100e3cc3b5e76f0b07dd9e"),
  voice("george", "George", VCTK, "CC BY 4.0", 5900088, "fc5ff4439cbbb532b69d2762524b55844e03352102f13376f2fa00443bc04090"),
  voice("jane", "Jane", VCTK, "CC BY 4.0", 7325496, "495ff63b1757ceb68a7a8e2d369b780e9d60dcd98a25ef784e246c65c9af4d90"),
  voice("javert", "Javert", GIVEN, "CC0", 6145848, "f60f4603404152370ae5ad4d01fa9ad3e1afd3a5df6122aa3dd88ed95fbfd6f8"),
  voice("marius", "Marius", GIVEN, "CC0", 6244152, "6fd2496993221be51edc027820fa465b67221d7e369b8caeab40076040d561dd"),
  voice("mary", "Mary", VCTK, "CC BY 4.0", 5949240, "f05824557190fe66e39837337d65c6c400aa54920bae316e1245eeb4cd447b8b"),
  voice("michael", "Michael", VCTK, "CC BY 4.0", 7128888, "188f29bf53aca645d77accd44455b494a28e17d94b1658fbaec80f679371ad13"),
  voice("paul", "Paul", VCTK, "CC BY 4.0", 6833976, "02b77e48b791c7ece818d7f85b98459bc8dc035104e6327635053ffb56898050"),
  voice("peter_yearsley", "Peter Yearsley", ZERO, "CC0", 3639088, "7410cc6531929ea0ea7daa3a3f083a78239701df31acc60583172585a9304c3e"),
  voice("stuart_bell", "Stuart Bell", ZERO, "CC0", 5064504, "6ccec2880941cd132a9997798c8b0350d3dd547c890e45024873a85b017e5b39"),
  voice("vera", "Vera", VCTK, "CC BY 4.0", 6686520, "6deb7eb7606810edbba1c9639376d6750a8f441e464e279c43341debf5c29765"),
];
export const pocketVoice = (id: string): PocketVoice | undefined => POCKET_VOICES.find((v) => v.id === id);

/** The program's model config with local paths: the English config of the pinned release, its two `hf://`
 *  addresses replaced, so the program never asks the network for anything. Paths are JSON strings, which YAML reads. */
export function pocketConfig(modelPath: string, tokenizerPath: string): string {
  return `# English model config of kyutai-labs/pocket-tts ${POCKET_RELEASE} (MIT), with local paths.
weights_path: ${JSON.stringify(modelPath)}
default_temperature: 0.3
replace_characters:
  '’': "'"
  '‘': "'"
flow_lm:
  insert_bos_before_voice: true
  dtype: float32
  flow: { depth: 6, dim: 512 }
  transformer: { d_model: 1024, hidden_scale: 4, max_period: 10000, num_heads: 16, num_layers: 6 }
  lookup_table: { dim: 1024, n_bins: 4000, tokenizer: tokenizers, tokenizer_path: ${JSON.stringify(tokenizerPath)} }
mimi:
  dtype: float32
  sample_rate: 24000
  inner_dim: 32
  outer_dim: 512
  channels: 1
  frame_rate: 12.5
  seanet: { dimension: 512, channels: 1, n_filters: 64, n_residual_layers: 1, ratios: [6, 5, 4], kernel_size: 7, residual_kernel_size: 3, last_kernel_size: 3, dilation_base: 2, pad_mode: constant, compress: 2 }
  transformer: { d_model: 512, num_heads: 8, num_layers: 2, layer_scale: 0.01, context: 250, dim_feedforward: 2048, input_dimension: 512, output_dimensions: [512] }
  quantizer: { dimension: 32, output_dimension: 512 }
`;
}
