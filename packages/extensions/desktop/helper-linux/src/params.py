"""The one parameter object a `config` carries, clamped here (helper/PROTOCOL.md, "Params"). A config is
a FULL object: a field left out takes its default, never its previous value."""

import math

from records import say

FULL = (0.0, 0.0, 1.0, 1.0)


def _num(v):
    return float(v) if isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v) else None


def clamp(v, lo, hi):
    return min(hi, max(lo, v))


def bitrate(v):
    n = _num(v)
    return None if n is None else int(clamp(n, 50, 20000))


def _crop(d):
    if not isinstance(d, dict):
        say("param crop: expected {x,y,w,h}, ignored")
        return FULL

    def f(k, dflt):
        n = _num(d.get(k))
        return dflt if n is None else n

    x, y = clamp(f("x", 0.0), 0.0, 0.98), clamp(f("y", 0.0), 0.0, 0.98)
    w, h = clamp(f("w", 1.0), 0.02, 1.0), clamp(f("h", 1.0), 0.02, 1.0)
    return (x, y, min(w, 1.0 - x), min(h, 1.0 - y))


def _source(d):
    kind = d.get("kind") if isinstance(d, dict) else None
    n = _num(d.get("id")) if isinstance(d, dict) else None
    if kind == "display":
        return ("display", None if n is None else int(n))
    if kind == "synthetic":
        return ("synthetic", d.get("idle") is True)
    if kind in ("window", "front"):
        return (kind, None if n is None else int(n))
    say("param source: expected {kind:…}, using the main display")
    return ("display", None)


class Params:
    def __init__(self, o):
        def num(k, dflt):
            if o.get(k) is None:
                return dflt
            n = _num(o[k])
            if n is None:
                say("param %s: expected a number, ignored" % k)
            return dflt if n is None else n

        def flag(k, dflt):
            if o.get(k) is None:
                return dflt
            if not isinstance(o[k], bool):
                say("param %s: expected true/false, ignored" % k)
                return dflt
            return o[k]

        self.codec = o.get("codec") or "h264"
        if self.codec not in ("h264", "jpeg"):
            say('param codec: expected "h264" or "jpeg", ignored')
            self.codec = "h264"
        self.source = _source(o["source"]) if o.get("source") is not None else ("display", None)
        self.crop = _crop(o["crop"]) if o.get("crop") is not None else FULL
        width = num("maxWidth", 1280)
        self.max_width = 0 if width <= 0 else int(clamp(width, 64, 8192))
        self.fps = int(clamp(round(num("fps", 15)), 1, 60))
        self.kbps = int(clamp(num("bitrateKbps", 1000), 50, 20000))
        self.quality = int(clamp(num("jpegQuality", 50), 1, 100))
        self.gray = flag("grayscale", False)
        self.key_every = clamp(num("keyframeEverySec", 0), 0, 3600)
        self.cursor = flag("cursor", True)


def crop_pixels(src_w, src_h, crop):
    """The crop in whole pixels of the source: (left, top, width, height), never empty."""
    x, y, w, h = crop
    left, top = int(round(x * src_w)), int(round(y * src_h))
    return left, top, clamp(int(round(w * src_w)), 2, src_w - left), clamp(int(round(h * src_h)), 2, src_h - top)


def output_size(crop_w, crop_h, max_width, codec):
    """The encoded size of a crop: aspect kept, never upscaled, even numbers. H.264 level 5.x stops at
    4096 on either side."""
    w = float(crop_w if max_width == 0 else min(crop_w, max_width))
    h = w * crop_h / crop_w
    cap = 4096.0 if codec == "h264" else 8192.0
    if h > cap:
        w, h = w * cap / h, cap
    if w > cap:
        w, h = cap, h * cap / w
    return max(16, int(w / 2) * 2), max(16, int(h / 2) * 2)
