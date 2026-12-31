# -*- coding: utf-8 -*-
"""Clean the motion-interpolated (mci60) frames into solid RGBA loop frames.

The interpolator smears the alpha plane a little (ghost haze under the ahoge, lost alpha inside
hair curls).  We:
  1. binarise its alpha at 0.5 (kills the ghost haze and soft see-through blobs),
  2. solidify: any transparent pocket not connected to the frame border is a lost pocket ->
     inpainted as a deep shadow, exactly like matte4 did for the source frames,
  3. erode 1px + feather 0.55 for a crisp outer contour.
"""
import sys, time
from collections import deque
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter

sys.path.insert(0, str(Path(__file__).resolve().parent))
from matte4 import inpaint

ROOT = Path(__file__).resolve().parent
SRC = ROOT / "mci60"
OUT = ROOT / "loopframes"


def enclosed_transparent(hard):
    """Return pixels that are transparent (~hard) but NOT reachable from the frame border."""
    tr = ~hard
    h, w = tr.shape
    out = np.zeros((h, w), bool)
    out[0, :] = tr[0, :]; out[-1, :] = tr[-1, :]
    out[:, 0] = tr[:, 0]; out[:, -1] = tr[:, -1]
    while True:
        new = out.copy()
        new[1:, :] |= out[:-1, :] & tr[1:, :]
        new[:-1, :] |= out[1:, :] & tr[:-1, :]
        new[:, 1:] |= out[:, :-1] & tr[:, 1:]
        new[:, :-1] |= out[:, 1:] & tr[:, :-1]
        if np.array_equal(new, out):
            break
        out = new
    return tr & ~out


def drop_small_specks(mask, min_area=1200):
    """Remove small opaque islands far from the main figure (stray interpolation specks)."""
    h, w = mask.shape
    main_pts = np.argwhere(mask)
    if not len(main_pts):
        return mask
    y0, x0 = main_pts.min(axis=0)
    seen = np.zeros((h, w), bool)
    ys, xs = np.nonzero(mask)
    comps = []
    for sy, sx in zip(ys.tolist(), xs.tolist()):
        if seen[sy, sx]:
            continue
        seen[sy, sx] = True
        q = deque([(sx, sy)])
        pts = []
        while q:
            x, y = q.popleft()
            pts.append((x, y))
            for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
                if 0 <= nx < w and 0 <= ny < h and mask[ny, nx] and not seen[ny, nx]:
                    seen[ny, nx] = True
                    q.append((nx, ny))
        comps.append(pts)
    comps.sort(key=len, reverse=True)
    if not comps:
        return mask
    out = mask.copy()
    for pts in comps[1:]:
        if len(pts) < min_area:
            py = np.fromiter((p[1] for p in pts), dtype=np.int32, count=len(pts))
            px = np.fromiter((p[0] for p in pts), dtype=np.int32, count=len(pts))
            out[py, px] = False
    return out


def main():
    OUT.mkdir(exist_ok=True)
    fs = sorted(SRC.glob("d_*.png"))
    t0 = time.time()
    stats = []
    for k, f in enumerate(fs):
        rgba = np.asarray(Image.open(f).convert("RGBA")).astype(np.float32)
        rgb = rgba[..., :3].copy()
        a = rgba[..., 3] / 255.0
        hard = a >= 0.5
        # constrain the interpolated alpha with the two neighbouring solid source mattes:
        #   opaque in both neighbours  -> must be opaque here (repairs pockets lost by warping)
        #   transparent in both        -> must be transparent here (kills ghost haze)
        p = k * 0.4
        i0 = int(np.floor(p + 1e-6)); i1 = min(i0 + 1, 22)
        A0 = np.asarray(Image.open(ROOT / "out4" / f"f_{54 + i0:04d}.png").convert("RGBA"))[..., 3] >= 128
        A1 = np.asarray(Image.open(ROOT / "out4" / f"f_{54 + i1:04d}.png").convert("RGBA"))[..., 3] >= 128
        lost = A0 & A1 & ~hard          # opaque on both sides but alpha got lost: refill with shadow
        hard = np.where(A0 & A1, True, hard)
        hard = np.where(~A0 & ~A1, False, hard)
        holes = enclosed_transparent(hard) | lost
        hard2 = hard | holes
        hard2 = drop_small_specks(hard2)
        # colours of the lost pockets: inpaint + blur + deep-shadow, same look as source frames
        if holes.any():
            raw = inpaint(rgb, holes, smooth_iters=4)
            blurred = np.asarray(Image.fromarray(np.clip(raw, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(3.4))).astype(np.float32)
            dark = blurred * 0.62 + np.array([0, 4, 16], dtype=np.float32)
            rgb[holes] = dark[holes]
        m = Image.fromarray((hard2 * 255).astype(np.uint8), "L").filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.55))
        alpha = np.asarray(m)
        out = np.dstack([np.clip(rgb, 0, 255).astype(np.uint8), alpha])
        Image.fromarray(out, "RGBA").save(OUT / f"f_{k:04d}.png", compress_level=4)
        stats.append({"k": k, "holes": int(holes.sum()), "opaque": int((alpha > 128).sum())})
        if k % 8 == 0:
            print(k, "%.1fs" % (time.time() - t0), "holes filled", stats[-1]["holes"], "opaque", stats[-1]["opaque"], flush=True)
    import json
    (ROOT / "postmci_stats.json").write_text(json.dumps(stats), encoding="utf-8")
    print("done", len(fs), "frames", "%.1fs" % (time.time() - t0))


if __name__ == "__main__":
    main()
