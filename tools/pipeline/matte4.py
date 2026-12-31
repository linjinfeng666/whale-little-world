# -*- coding: utf-8 -*-
"""Solid matte for the grown-up whale-girl (v2).

Same background detection as matte3, but the enclosed background pockets that were
transparent before (between hair strands, between arm and skirt, ...) are NOT cut out any
more: they are inpainted with the colours of the surrounding character so the standee is
one solid piece and the map behind can never show through her. Only the outer contour
keeps a soft 1px edge.

Usage: python matte4.py [first last]   (source frame indices, inclusive; default 54..77)
"""
import json, sys, time
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter

sys.path.insert(0, str(Path(__file__).resolve().parent))
from matte3 import outside_mask, remove_pockets, soft_alpha, drop_isolated, BG

ROOT = Path(__file__).resolve().parent
SRC = ROOT / "src"
OUT = ROOT / "out4"
NEIGH = [(-1, 0, 1.0), (1, 0, 1.0), (0, -1, 1.0), (0, 1, 1.0),
         (-1, -1, 0.7071), (-1, 1, 0.7071), (1, -1, 0.7071), (1, 1, 0.7071)]


def inpaint(rgb, fill, smooth_iters=3):
    """Fill `fill` pixels by onion-peel averaging from the known boundary inward."""
    out = rgb.astype(np.float32).copy()
    known = ~fill
    h, w = fill.shape
    rest = fill.copy()
    guard = 0
    while rest.any():
        guard += 1
        if guard > 600:
            break
        acc = np.zeros((h, w, 3), np.float32)
        cnt = np.zeros((h, w), np.float32)
        for dy, dx, wt in NEIGH:
            sy0, sy1 = max(0, dy), h + min(0, dy)
            sx0, sx1 = max(0, dx), w + min(0, dx)
            ty0, ty1 = max(0, -dy), h + min(0, -dy)
            tx0, tx1 = max(0, -dx), w + min(0, -dx)
            kn = known[sy0:sy1, sx0:sx1]
            acc[ty0:ty1, tx0:tx1] += out[sy0:sy1, sx0:sx1] * kn[..., None] * wt
            cnt[ty0:ty1, tx0:tx1] += kn * wt
        newm = rest & (cnt > 0)
        if not newm.any():
            break
        out[newm] = acc[newm] / cnt[newm][:, None]
        known |= newm
        rest &= ~newm
    # relax the onion rings a little inside the filled area
    for _ in range(smooth_iters):
        acc = np.zeros((h, w, 3), np.float32)
        cnt = np.zeros((h, w), np.float32)
        for dy, dx, wt in NEIGH[:4]:
            sy0, sy1 = max(0, dy), h + min(0, dy)
            sx0, sx1 = max(0, dx), w + min(0, dx)
            ty0, ty1 = max(0, -dy), h + min(0, -dy)
            tx0, tx1 = max(0, -dx), w + min(0, -dx)
            acc[ty0:ty1, tx0:tx1] += out[sy0:sy1, sx0:sx1] * wt
            cnt[ty0:ty1, tx0:tx1] += wt
        avg = acc / cnt[..., None]
        out[fill] = out[fill] * 0.45 + avg[fill] * 0.55
    return out


PAD = 3            # grow the pocket mask by a few px so the pale anti-aliased rim is replaced too
SHADOW_MUL = 0.62  # turn the inpainted pocket into a deep shadow between strands / cloth
SHADOW_ADD = np.array([0, 4, 16], dtype=np.float32)


def frame_rgba(i):
    rgb = np.asarray(Image.open(SRC / f"f_{i + 1:04d}.png").convert("RGB"))
    outside, lum, cand = outside_mask(rgb)
    removed, _ = remove_pockets(rgb, outside, cand)
    fg = ~outside                       # pockets stay part of the solid figure
    filled = rgb.astype(np.float32)
    if removed.any():
        m = Image.fromarray((removed * 255).astype(np.uint8), "L").filter(ImageFilter.MaxFilter(2 * PAD + 1))
        fill = (np.asarray(m) > 0) & fg
        raw = inpaint(rgb, fill, smooth_iters=4)
        blurred = np.asarray(Image.fromarray(np.clip(raw, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(3.4))).astype(np.float32)
        dark = blurred * SHADOW_MUL + SHADOW_ADD
        filled = filled.copy()
        filled[fill] = dark[fill]
        removed = fill
    filled = np.clip(filled, 0, 255)
    alpha = soft_alpha(fg)
    erased, small, big = drop_isolated(alpha)
    a3 = alpha[..., None]
    with np.errstate(divide="ignore", invalid="ignore"):
        rec = (filled - (1.0 - a3) * BG) / np.maximum(a3, 0.06)
    rec = np.clip(rec, 0, 255)
    edge = (alpha > 0.02) & (alpha < 0.995)
    out_rgb = np.where(edge[..., None], rec, filled)
    rgba = np.dstack([np.clip(out_rgb, 0, 255).astype(np.uint8), (alpha * 255 + 0.5).astype(np.uint8)])
    return rgba, removed, erased, big


def main():
    lo = int(sys.argv[1]) if len(sys.argv) > 1 else 54
    hi = int(sys.argv[2]) if len(sys.argv) > 2 else 77
    OUT.mkdir(exist_ok=True)
    stats = []
    t0 = time.time()
    for i in range(lo, hi + 1):
        rgba, removed, erased, big = frame_rgba(i)
        Image.fromarray(rgba, "RGBA").save(OUT / f"f_{i:04d}.png", compress_level=4)
        alpha = rgba[..., 3]
        inner = alpha[96:-96, 24:-24]
        stats.append({"i": i, "holes_filled": int(removed.sum()), "erased": erased, "big": big[:3],
                      "alpha_min_inside": int(inner.min()), "outer_alpha_px": int((alpha > 8).sum())})
        print(i, f"{time.time() - t0:.1f}s", "filled", stats[-1]["holes_filled"], "erased", erased,
              "inner alpha min", stats[-1]["alpha_min_inside"], "big", big[:3], flush=True)
    (ROOT / "matte_stats4.json").write_text(json.dumps(stats, ensure_ascii=False), encoding="utf-8")


if __name__ == "__main__":
    main()
