/** The footer of an item nobody changed yet: the verbs `itemSlot.ts` hands over, in the place of cancel and Save. */
import { ConfirmButton } from "../Confirm";
import type { ItemVerb } from "../itemSlot";
import { Button } from "../kit/Button";
import { CantInline } from "../Unavailable";

export function ItemVerbs({ verbs, leave }: { verbs: ItemVerb[]; leave(): void }) {
  const draw = (v: ItemVerb) => {
    if (v.blocked) return <CantInline key={v.id}>{v.label}: {v.blocked}</CantInline>;
    // Nothing was changed, so leaving asks nothing. The sheet goes after the verb, which may have opened a screen;
    // a sheet it opened over this one keeps this one under it (closed now, Back would land on its empty entry).
    const run = () => { if (v.run() !== false && !v.over) leave(); };
    const face = <><v.icon size={16} /> {v.label}</>;
    if (v.confirm) return <ConfirmButton key={v.id} confirm={v.confirm} className={v.tone === "main" ? "send" : v.tone === "danger" ? "key danger" : "key"} onConfirm={run}>{face}</ConfirmButton>;
    return v.tone === "main" ? <button key={v.id} className="send" onClick={run}>{face}</button>
      : <Button key={v.id} variant={v.tone === "danger" ? "danger" : undefined} onClick={run}>{face}</Button>;
  };
  return <div className="item-verbs">{[...verbs.filter((v) => v.tone !== "main"), ...verbs.filter((v) => v.tone === "main")].map(draw)}</div>;
}
