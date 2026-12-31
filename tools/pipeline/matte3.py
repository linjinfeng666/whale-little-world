# -*- coding: utf-8 -*-
"""Matte the grown-up whale-girl clip (720x1280, light gray-violet bg, pale watermark) to RGBA frames.

Key observations (measured on the clip):
  * the paper background is a cool light gray: R-G ~ +0.6, B-G ~ +1.2, lum ~244
  * white clothing (apron, frills, stockings) is warmer/pinker: R-G ~ +6..13
  * light outlines / anti-aliased edges have lum < 222, so a tight "pale" threshold keeps
    the flood from leaking into white cloth (old 150-threshold ate the stockings & frills)
  * enclosed background pockets (seen through hair curls, between arm and apron, ...) are
    removed only when their colour is neutral/cool like the paper (R-G <= 3.2).
"""
import json, sys, time
from collections import deque
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parent
SRC = ROOT / "src"
OUT = ROOT / "out3"
LUM_T = 222.0
CHROMA_T = 26.0
HOLE_MIN_AREA = 6
HOLE_MAX_RG = 3.4          # mean(R) - mean(G) of a background pocket
HOLE_MAX_CHROMA = 16.0
HOLE_MIN_LUM = 215.0
ERODE = 1
BLUR = 0.6
BG = np.array([244.4, 243.8, 245.0], dtype=np.float32)


def outside_mask(rgb):
    a = rgb.astype(np.float32)
    mx = a.max(axis=2); mn = a.min(axis=2)
    lum = (77 * a[..., 0] + 150 * a[..., 1] + 29 * a[..., 2]) / 256.0
    cand = (lum > LUM_T) & ((mx - mn) < CHROMA_T)
    out = np.zeros(lum.shape, bool)
    out[0, :] = cand[0, :]; out[-1, :] = cand[-1, :]
    out[:, 0] = cand[:, 0]; out[:, -1] = cand[:, -1]
    while True:
        new = out.copy()
        new[1:, :] |= out[:-1, :] & cand[1:, :]
        new[:-1, :] |= out[1:, :] & cand[:-1, :]
        new[:, 1:] |= out[:, :-1] & cand[:, 1:]
        new[:, :-1] |= out[:, 1:] & cand[:, :-1]
        if np.array_equal(new, out):
            break
        out = new
    return out, lum, cand


def remove_pockets(rgb, outside, cand, collect=False):
    h, w = outside.shape
    holes = cand & ~outside
    seen = np.zeros((h, w), bool)
    removed = np.zeros((h, w), bool)
    ys, xs = np.nonzero(holes)
    a = rgb.astype(np.float32)
    recs = []
    for y0, x0 in zip(ys.tolist(), xs.tolist()):
        if seen[y0, x0]:
            continue
        seen[y0, x0] = True
        q = deque([(x0, y0)])
        pts = []
        while q:
            x, y = q.popleft()
            pts.append((x, y))
            if x + 1 < w and holes[y, x + 1] and not seen[y, x + 1]:
                seen[y, x + 1] = True; q.append((x + 1, y))
            if x > 0 and holes[y, x - 1] and not seen[y, x - 1]:
                seen[y, x - 1] = True; q.append((x - 1, y))
            if y + 1 < h and holes[y + 1, x] and not seen[y + 1, x]:
                seen[y + 1, x] = True; q.append((x, y + 1))
            if y > 0 and holes[y - 1, x] and not seen[y - 1, x]:
                seen[y - 1, x] = True; q.append((x, y - 1))
        n = len(pts)
        if n < HOLE_MIN_AREA:
            continue
        py = np.fromiter((p[1] for p in pts), dtype=np.int32, count=n)
        px = np.fromiter((p[0] for p in pts), dtype=np.int32, count=n)
        col = a[py, px]
        mc = col.mean(axis=0)
        lumv = float((77 * mc[0] + 150 * mc[1] + 29 * mc[2]) / 256.0)
        chroma = float(mc.max() - mc.min())
        rg = float(mc[0] - mc[1])
        ok = (lumv >= HOLE_MIN_LUM and chroma <= HOLE_MAX_CHROMA and rg <= HOLE_MAX_RG)
        if collect and n >= 25:
            recs.append({"area": n, "bb": [int(px.min()), int(py.min()), int(px.max()) + 1, int(py.max()) + 1],
                         "mean": [round(float(v), 1) for v in mc], "rg": round(rg, 1), "lum": round(lumv, 1),
                         "chroma": round(chroma, 1), "removed": bool(ok), "px": px, "py": py})
        if ok:
            removed[py, px] = True
    return removed, recs


def soft_alpha(fg):
    m = Image.fromarray((fg * 255).astype(np.uint8), "L")
    if ERODE > 0:
        m = m.filter(ImageFilter.MinFilter(2 * ERODE + 1))
    if BLUR > 0:
        m = m.filter(ImageFilter.GaussianBlur(BLUR))
    return np.asarray(m).astype(np.float32) / 255.0


def drop_isolated(alpha, keep_big=1500):
    """Erase small alpha>20 blobs that are not the character (leftover watermark glyph bits)."""
    h, w = alpha.shape
    solid = alpha > 0.08
    seen = np.zeros((h, w), bool)
    comps = []
    ys, xs = np.nonzero(solid)
    for y0, x0 in zip(ys.tolist(), xs.tolist()):
        if seen[y0, x0]:
            continue
        seen[y0, x0] = True
        q = deque([(x0, y0)])
        pts = []
        while q:
            x, y = q.popleft()
            pts.append((x, y))
            if x + 1 < w and solid[y, x + 1] and not seen[y, x + 1]:
                seen[y, x + 1] = True; q.append((x + 1, y))
            if x > 0 and solid[y, x - 1] and not seen[y, x - 1]:
                seen[y, x - 1] = True; q.append((x - 1, y))
            if y + 1 < h and solid[y + 1, x] and not seen[y + 1, x]:
                seen[y + 1, x] = True; q.append((x, y + 1))
            if y > 0 and solid[y - 1, x] and not seen[y - 1, x]:
                seen[y - 1, x] = True; q.append((x, y - 1))
        comps.append(pts)
    comps.sort(key=len, reverse=True)
    erased = 0
    small = []
    # mask of the main character blob, dilated by 16px: anything outside it that is a separate
    # component is a watermark bit ( coloured / too dark for the pale flood ) or a speck
    main = comps[0]
    mm = np.zeros((h, w), bool)
    my = np.fromiter((p[1] for p in main), dtype=np.int32, count=len(main))
    mx = np.fromiter((p[0] for p in main), dtype=np.int32, count=len(main))
    mm[my, mx] = True
    dil = Image.fromarray((mm * 255).astype(np.uint8), "L").filter(ImageFilter.MaxFilter(33))
    dil = np.asarray(dil) > 0
    for pts in comps[1:]:
        n = len(pts)
        py = np.fromiter((p[1] for p in pts), dtype=np.int32, count=n)
        px = np.fromiter((p[0] for p in pts), dtype=np.int32, count=n)
        x0, y0, x1, y1 = int(px.min()), int(py.min()), int(px.max()) + 1, int(py.max()) + 1
        near_main = bool(dil[py, px].any())
        # erase speckles, and any larger blob completely detached from the character
        # (watermark bits that the pale flood could not pass)
        if n < keep_big or not near_main:
            alpha[py, px] = 0
            erased += n
            small.append((n, x0, y0, x1, y1))
    return erased, small, [len(c) for c in comps[:5]]


def frame_rgba(rgb):
    outside, lum, cand = outside_mask(rgb)
    removed, recs = remove_pockets(rgb, outside, cand)
    fg = ~(outside | removed)
    alpha = soft_alpha(fg)
    erased, small, big = drop_isolated(alpha)
    a3 = alpha[..., None]
    rf = rgb.astype(np.float32)
    with np.errstate(divide="ignore", invalid="ignore"):
        rec = (rf - (1.0 - a3) * BG) / np.maximum(a3, 0.06)
    rec = np.clip(rec, 0, 255)
    edge = (alpha > 0.02) & (alpha < 0.995)
    out_rgb = np.where(edge[..., None], rec, rf)
    rgba = np.dstack([np.clip(out_rgb, 0, 255).astype(np.uint8), (alpha * 255).astype(np.uint8)])
    return rgba, removed, recs, erased, small, big


def process(lo, hi, tag="out3"):
    OUT.mkdir(parents=True, exist_ok=True)
    fs = sorted(SRC.glob("f_*.png"))
    stats = []
    t0 = time.time()
    for i in range(lo, hi + 1):
        rgb = np.asarray(Image.open(fs[i]).convert("RGB"))
        rgba, removed, recs, erased, small, big = frame_rgba(rgb)
        Image.fromarray(rgba, "RGBA").save(OUT / f"f_{i:04d}.png", compress_level=4)
        alpha = rgba[..., 3]
        ys, xs = np.nonzero(alpha > 8)
        stats.append({"i": i, "bbox": [int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1],
                      "holes_removed": int(removed.sum()), "erased_isolated": erased, "small": small, "big": big})
        if i % 20 == 0:
            print(i, "%.1fs" % (time.time() - t0), stats[-1]["bbox"], "erased", erased, "big", big[:3], flush=True)
    (ROOT / "matte_stats3.json").write_text(json.dumps(stats, ensure_ascii=False), encoding="utf-8")
    print("done", lo, hi, "%.1fs" % (time.time() - t0))


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "one":
        i = int(sys.argv[2])
        rgb = np.asarray(Image.open(SRC / f"f_{i+1:04d}.png").convert("RGB"))
        rgba, removed, recs, erased, small, big = frame_rgba(rgb)
        (ROOT / "test").mkdir(exist_ok=True)
        im = Image.fromarray(rgba, "RGBA")
        base = Image.new("RGBA", im.size, (28, 58, 86, 255)); base.alpha_composite(im)
        base.convert("RGB").save(ROOT / "test" / f"m3_{i}.png")
        for r in recs[:40]:
            r2 = {k: v for k, v in r.items() if k not in ("px", "py")}
            print(r2)
        print("erased", erased, "small", small[:8], "big", big)
    else:
        lo = int(sys.argv[1]) if len(sys.argv) > 1 else 0
        hi = int(sys.argv[2]) if len(sys.argv) > 2 else 120
        process(lo, hi)
