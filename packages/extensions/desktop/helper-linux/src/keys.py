"""Key names and typed text → X keysyms, by the keyboard layout the desktop is using.

The desktop types a keysym only when its CURRENT layout has it and drops any other without a word, so
what the layout has is worked out here first (libxkbcommon, which every Linux desktop carries) and a
text with anything else in it is refused whole. Two ways around that were tried on Ubuntu 26.04 and
dropped: RemoteDesktop's SetKeymap crashed GNOME Shell (mutter 50.1), and typing codes with
Ctrl+Shift+U left stray digits in the text."""

import ctypes
import functools
import unicodedata

NAMED = {
    "Escape": 0xFF1B, "Esc": 0xFF1B, "Tab": 0xFF09, "Return": 0xFF0D, "Enter": 0xFF0D, "Backspace": 0xFF08,
    "Delete": 0xFFFF, "ArrowLeft": 0xFF51, "ArrowUp": 0xFF52, "ArrowRight": 0xFF53, "ArrowDown": 0xFF54,
    "Home": 0xFF50, "End": 0xFF57, "PageUp": 0xFF55, "PageDown": 0xFF56, "Space": 0x20,
    **{"F%d" % n: 0xFFBD + n for n in range(1, 13)},
}
SHIFT, LEVEL3, CAPS = 0xFFE1, 0xFE03, 0xFFE5
NEVER = 9  # a level nothing reaches
MODS = {"cmd": 0xFFEB, "meta": 0xFFEB, "alt": 0xFFE9, "option": 0xFFE9, "ctrl": 0xFFE3, "control": 0xFFE3, "shift": SHIFT}
# The flag bits the Mac helper logs, so a dry-input line reads the same everywhere.
FLAGS = {0xFFEB: 0x100000, 0xFFE9: 0x80000, 0xFFE3: 0x40000, SHIFT: 0x20000}
# Combining accent → the dead key that makes it: é is typed as ´ then e where the layout has no é.
DEAD = {0x300: 0xFE50, 0x301: 0xFE51, 0x302: 0xFE52, 0x303: 0xFE53, 0x304: 0xFE54, 0x306: 0xFE55, 0x307: 0xFE56,
        0x308: 0xFE57, 0x30A: 0xFE58, 0x30B: 0xFE59, 0x30C: 0xFE5A, 0x327: 0xFE5B, 0x328: 0xFE5C}
# Where a US keyboard has its characters (evdev codes): a shortcut such as Ctrl+C still has to work on a
# layout without Latin letters.
US_CODES = {ch: first + i for first, row in ((2, "1234567890-="), (16, "qwertyuiop[]"), (30, "asdfghjkl;'`"), (43, "\\zxcvbnm,./"))
            for i, ch in enumerate(row)}
# Often a dead key only: followed by a space it stands alone.
ALONE = {"`": 0xFE50, "^": 0xFE52, "~": 0xFE53}
ASCII = "".join(map(chr, range(0x20, 0x7F)))


class _Names(ctypes.Structure):
    _fields_ = [(k, ctypes.c_char_p) for k in ("rules", "model", "layout", "variant", "options")]


def _xkb():
    lib, ptr, u32 = ctypes.CDLL("libxkbcommon.so.0"), ctypes.c_void_p, ctypes.c_uint32
    for name, ret, args in (
        ("xkb_context_new", ptr, [ctypes.c_int]), ("xkb_context_unref", None, [ptr]),
        ("xkb_keymap_new_from_names", ptr, [ptr, ctypes.POINTER(_Names), ctypes.c_int]), ("xkb_keymap_unref", None, [ptr]),
        ("xkb_keymap_min_keycode", u32, [ptr]), ("xkb_keymap_max_keycode", u32, [ptr]),
        ("xkb_keymap_num_levels_for_key", u32, [ptr, u32, u32]),
        ("xkb_keymap_key_get_syms_by_level", ctypes.c_int, [ptr, u32, u32, u32, ctypes.POINTER(ctypes.POINTER(u32))]),
        ("xkb_keysym_to_utf32", u32, [u32]), ("xkb_keymap_layout_get_name", ctypes.c_char_p, [ptr, u32]),
    ):
        fn = getattr(lib, name)
        fn.restype, fn.argtypes = ret, args
    return lib


class Layout:
    """One keyboard layout: `chars` maps a character to (level, keysym) and `syms` a keysym to its level.
    Level 0 is the bare key, 1 Shift, 2 AltGr, 3 both. The desktop presses the FIRST key that has a symbol,
    whatever the level there, also where a later key has it more simply: `<` on many layouts sits on
    AltGr+Shift+Y and on a key of its own. So the first key's level is the one that counts."""

    def __init__(self, layout="us", variant="", options=""):
        self.name, self.chars, self.syms = layout, {}, {}
        try:
            self._read(_xkb(), layout, variant, options)
        except (OSError, AttributeError):
            pass
        if not self.chars:  # no library or no such layout: what every Latin layout has
            self.chars = {c: (0, ord(c)) for c in ASCII}

    def _read(self, lib, layout, variant, options):
        ctx = lib.xkb_context_new(0)
        names = _Names(b"evdev", b"pc105", layout.encode(), variant.encode(), options.encode())
        keymap = lib.xkb_keymap_new_from_names(ctx, ctypes.byref(names), 0) if ctx else None
        if keymap:
            for code in range(lib.xkb_keymap_min_keycode(keymap), lib.xkb_keymap_max_keycode(keymap)):
                for level in range(lib.xkb_keymap_num_levels_for_key(keymap, code, 0)):
                    syms = ctypes.POINTER(ctypes.c_uint32)()
                    n = lib.xkb_keymap_key_get_syms_by_level(keymap, code, 0, level, ctypes.byref(syms))
                    for sym in syms[:n]:
                        self.syms.setdefault(sym, level if n == 1 else NEVER)
            for sym, level in self.syms.items():
                point = lib.xkb_keysym_to_utf32(sym)
                if level > 3 or point < 0x20 or 0x7F <= point < 0xA0 or 0xFF80 <= sym <= 0xFFBF:
                    continue  # out of reach, a control character, or the number pad's twin
                if level < self.chars.get(chr(point), (NEVER,))[0]:
                    self.chars[chr(point)] = (level, sym)
            name = lib.xkb_keymap_layout_get_name(keymap, 0)
            self.name = name.decode("utf-8", "replace") if name else layout
            lib.xkb_keymap_unref(keymap)
        if ctx:
            lib.xkb_context_unref(ctx)

    def strokes(self, ch):
        """The (level, keysym) presses that make one character, or None when this layout cannot."""
        if ch in ("\n", "\r"):
            return [(0, NAMED["Return"])]
        if ch == "\t":
            return [(0, NAMED["Tab"])]
        if ch in self.chars:
            return [self.chars[ch]]
        parts = unicodedata.normalize("NFD", ch)
        dead, base = (ALONE[ch], " ") if ch in ALONE else (DEAD.get(ord(parts[1])), parts[0]) if len(parts) == 2 else (None, "")
        if self.syms.get(dead, NEVER) > 3 or base not in self.chars:
            return None
        return [(self.syms[dead], dead), self.chars[base]]

    @functools.cached_property
    def typeable(self):
        """Every character this layout can type, for the phone to check a text against."""
        accents = "".join(chr(p) for p in list(range(0xC0, 0x180)) + [0x1E9E, 0x20AC])
        return "".join(sorted({c for c in [*self.chars, *accents, *ALONE] if self.strokes(c)}))


read = functools.lru_cache(maxsize=16)(Layout)  # reading one takes longer than everything a text needs besides
