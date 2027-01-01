/**
 * Favourite files in the session header: a button that exists only while this
 * repo has at least one (`store.ts` `favFiles`), and the list it drops down.
 *
 * The header puts the button at the still end of its button row (`.hdr-view`), not in
 * the strip beside it: that strip scrolls, and a door to the file you
 * look things up in must not be one you scroll to. The list is a full-width
 * child of the header like the burger's menu (`.toolbar`), for the reason that
 * one gives — the header WRAPS, so a row cannot end up off-screen — and the
 * header never has both open. Favourites are starred from the file viewer's
 * own heart (`FilesSheet.tsx`).
 */
import { useEffect } from "react";
import { File as FileIcon, FileHeart } from "lucide-react";
import { core } from "../../sdk";
import { Button } from "../../kit";
import { favLabel } from "./logic";
import { useFavMenuOpen, useFavsOf } from "./store";
import { openFav, setFavMenu } from "./favActions";

export function FavFilesButton({ repoId, size, onOpen }: { repoId: string | null; size: number; onOpen?: () => void }) {
  const favs = useFavsOf(repoId);
  const open = useFavMenuOpen();
  // Another session's header is another repo's list: it starts shut.
  useEffect(() => () => setFavMenu(false), [repoId]);
  if (!favs.length) return null;
  return (
    <Button className={open ? "active" : ""} aria-expanded={open} aria-label="favourite files"
      title={open ? "close the favourite files" : `favourite files — ${favs.length} in this repo`}
      onClick={() => {
        core().say.track("action:favfiles.menu");
        if (!open) onOpen?.();
        setFavMenu(!open);
      }}>
      <FileHeart size={size} />
    </Button>
  );
}

export function FavFilesMenu({ repoId, size }: { repoId: string | null; size: number }) {
  const favs = useFavsOf(repoId);
  if (!favs.length) return null;
  return (
    <div className="toolbar fav-menu" role="menu" aria-label="favourite files">
      {favs.map((f) => {
        const { name, dir } = favLabel(f.path);
        return (
          <Button key={f.path} title={f.path} onClick={() => openFav(f.repoId, f.path)}>
            <FileIcon size={size} /> <span className="fav-name">{name}</span>{dir && <span className="fav-dir">{dir}</span>}
          </Button>
        );
      })}
    </div>
  );
}
