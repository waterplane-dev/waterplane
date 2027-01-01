/**
 * The kit: what a list sheet is built from. Extensions import this and `sdk/`,
 * nothing else. Everything down to chips is the kit's own; the rest are shared pieces
 * that already existed, re-exported from where they live (no churn).
 */
export { FilterBar } from "./FilterBar";
export { SearchBox } from "./SearchBox";
export { CountChips } from "./CountChips";
export { FilterChip } from "./FilterChip";
export { ViewTabs, type ViewTab } from "./ViewTabs";
export { RadioRows, type RadioOption } from "./RadioRows";
export { StaleHead } from "./StaleHead";
export { ReadAgain } from "./ReadAgain";
export { Button, type ButtonProps } from "./Button";
export { CopyButton, useCopied, type CopyButtonProps } from "./CopyButton";
export { useBusy, useFlash, useSent, markSent } from "./tapState.ts";
export { Hint, type HintProps } from "./Hint";
export { Tag, type TagProps } from "./Tag";
export { Row, RowTitle, RowSub, type RowProps } from "./Row";
export { chipText, toggleChip, chipRows, type Bucket } from "./chips";
export { Sheet, SheetHead } from "../Sheet";
export { Empty } from "../Empty";
export { Unavailable } from "../Unavailable";
export { Explain } from "../Explain";
export { ConfirmButton, askConfirm } from "../Confirm";
export { useRemoteResource, type RemoteResource, type ResourceState } from "../useRemoteResource";
export { useOfflineGate, offlineSentence, type OfflineGate } from "./offlineGate";
export { ago, hhmm, until, when } from "../format";
export { useNow } from "../useNow";
/** A Settings row of the extension's own: declares its `id` (catalogued in its manifest's
 *  `SettingsRowsDef.rows`) so search counts it, finds it and hides it like a core row. */
export { SetCustom } from "../SettingsKit";
/** The note under an extension's own row (`as`/`className`/style pass through; never an `id`). */
export { SetNote } from "../SettingsKit";
/** The uncounted `.set-row` layout line inside a sheet (no id, never a catalogued row). */
export { SetLine } from "../SettingsKit";
/** THE prompt box (CLAUDE.md: never a second one). Lent so a sheet whose words go somewhere other
 *  than a session — the live desktop's typing — writes them in the same box with the same
 *  dictation, and owns only where they go (the composer never sends: its caller does). */
export { PromptComposer } from "../PromptComposer";
/** Dictation, the one voice-input control: `useVoice({read, write, key?})` owns the microphone and where
 *  the words land (APPENDED onto what the box holds at landing, never over it); `VoiceButton` is the round
 *  mic that draws it. A sheet with its own text box wires `read`/`write` to that box and puts the button
 *  beside it; `supported` false means draw nothing. */
export { useVoice, type Voice, type VoiceBox } from "../useVoice";
export { VoiceButton } from "../VoiceButton";
export * from "./chart";
export { showReceipt, dismissReceipt, type ReceiptSpec } from "./receiptStore";
