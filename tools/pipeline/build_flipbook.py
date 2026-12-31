# -*- coding: utf-8 -*-
"""v0.6.0 真帧翻页：把实心抠好的原始帧缩成 480×854 的 WebP 序列 + 首帧静图。

只做“缩小 + 编码”，**不插帧、不混合、不改颜色**：每一张输出图都对应源视频里真实存在的一帧。
所以裙摆、发丝不会出现 minterpolate 那种一块块的色斑，也完全不需要浏览器去解码视频。

Usage (在工作区根目录运行):
    python tools/pipeline/build_flipbook.py [matte_dir] [out_dir] [--count 33] [--width 480] [--height 854] [--quality 82]

默认输入: .work/adult/out6/f_0000.png … f_0032.png   （matte_grown_frames.py 的输出）
默认输出: .work/adult/flip/gf_00.webp … gf_32.webp + grown-still.webp
之后把 out_dir 里的内容复制到 网页小世界/3d/assets/grown/ 即可。
"""
import argparse
import shutil
from pathlib import Path

from PIL import Image


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("matte_dir", nargs="?", default=".work/adult/out6")
    ap.add_argument("out_dir", nargs="?", default=".work/adult/flip")
    ap.add_argument("--count", type=int, default=33)
    ap.add_argument("--width", type=int, default=480)
    ap.add_argument("--height", type=int, default=854)
    ap.add_argument("--quality", type=int, default=82)
    ap.add_argument("--still-quality", type=int, default=86)
    a = ap.parse_args()

    src = Path(a.matte_dir)
    out = Path(a.out_dir)
    if out.exists():
        shutil.rmtree(out)
    out.mkdir(parents=True)

    total = 0
    for i in range(a.count):
        im = Image.open(src / f"f_{i:04d}.png").convert("RGBA").resize((a.width, a.height), Image.LANCZOS)
        p = out / f"gf_{i:02d}.webp"
        im.save(p, "WEBP", quality=a.quality, method=6, alpha_quality=95)
        total += p.stat().st_size
        print(i, p.stat().st_size)

    # 首帧静图：与翻页第 0 帧同一姿势、同一尺寸；图片没加载齐 / 减少动态时显示它
    im0 = Image.open(src / "f_0000.png").convert("RGBA").resize((a.width, a.height), Image.LANCZOS)
    still = out / "grown-still.webp"
    im0.save(still, "WEBP", quality=a.still_quality, method=6, alpha_quality=100)
    print("frames", a.count, "frames total", total, "still", still.stat().st_size,
          "size", f"{a.width}x{a.height}")


if __name__ == "__main__":
    main()
