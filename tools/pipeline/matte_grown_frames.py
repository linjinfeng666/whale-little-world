# -*- coding: utf-8 -*-
"""v0.6.0 真帧翻页用的实心抠像：对源视频开头 0–32（33 帧）跑 matte4.frame_rgba，输出到 out6/。

为什么不用 v0.5.0 的 54–77 段：那一段只有“手指缓缓抬起”的小动作，要靠 minterpolate 补到 60fps，
而补帧会在裙摆、围裙上合成出一块块不自然的色斑；开头 0–32 段本身就有完整的“眯眼笑 + 轻轻摇摆”，
33 张真实帧就够撑起 2 秒多的摆钟循环，一张合成帧都不需要。

算法与 matte4.py 完全相同（背景 flood → 内部镂空补成暗部 → 软边/去白边），只是输入输出目录不同，
不覆盖 v0.5.0 的 out4/。

Usage (在工作区根目录运行):
    python tools/pipeline/matte_grown_frames.py [lo hi out_dir]
默认: 0 32 .work/adult/out6   → 读取 .work/adult/src/f_{i+1:04d}.png，写出 out6/f_{i:04d}.png
"""
import json
import sys
import time
from pathlib import Path

from PIL import Image

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import matte4  # noqa: E402

adult = Path(".work/adult").resolve()
matte4.ROOT = adult
matte4.SRC = adult / "src"


def main():
    lo = int(sys.argv[1]) if len(sys.argv) > 1 else 0
    hi = int(sys.argv[2]) if len(sys.argv) > 2 else 32
    out = Path(sys.argv[3]) if len(sys.argv) > 3 else adult / "out6"
    out.mkdir(parents=True, exist_ok=True)
    matte4.OUT = out
    stats = []
    t0 = time.time()
    for i in range(lo, hi + 1):
        rgba, removed, erased, big = matte4.frame_rgba(i)
        Image.fromarray(rgba, "RGBA").save(out / f"f_{i:04d}.png", compress_level=4)
        alpha = rgba[..., 3]
        ys, xs = (alpha > 8).nonzero()
        st = {"i": i, "holes_filled": int(removed.sum()), "erased": erased, "big": big[:3],
              "bbox": [int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1],
              "opaque": int((alpha > 250).sum())}
        stats.append(st)
        print(i, f"{time.time() - t0:.1f}s", "filled", st["holes_filled"], "erased", erased,
              "bbox", st["bbox"], flush=True)
    (adult / "matte_stats6.json").write_text(json.dumps(stats, ensure_ascii=False), encoding="utf-8")
    print("done", lo, hi, out)


if __name__ == "__main__":
    main()
