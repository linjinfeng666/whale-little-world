# tools/pipeline —— 长大版立绘素材管线（原件存档）

> **当前（v0.6.0）主线：真帧翻页**——只取原片真实帧 0–32（33 张），实心抠像 → 缩成 480×854 WebP → 前端翻页。**不补帧、不编码视频**。
> 原因与完整实现见 [`docs/技术存档/08-v0.6.0-真帧翻页与性能修复.md`](../../docs/技术存档/08-v0.6.0-真帧翻页与性能修复.md)。
> 下面“v0.5.0 历史存档”部分（补帧 → 60fps VP9）已经退役，保留作记录；别再拿它出线上素材。

## 一、v0.6.0 当前流程（工作区根目录运行）

```powershell
# 0) 输入：.work/adult/src/f_0001.png … f_0121.png（源视频 720×1280@24fps 的 121 帧）
#    依赖：Python + numpy + Pillow；不需要 ffmpeg

# 1) 实心抠像：源帧 0–32（33 张）→ .work/adult/out6/f_0000…f_0032.png
#    算法完全沿用 matte3 + matte4（内孔补成暗部、实心、外轮廓 1px 柔边 + 去白边）
python tools/pipeline/matte_grown_frames.py 0 32 .work/adult/out6

# 2) 缩到 480×854（Lanczos）并编码 WebP：.work/adult/flip/
#    gf_00.webp … gf_32.webp（q82, method6, alpha_quality95）+ grown-still.webp（q86，首帧静图）
python tools/pipeline/build_flipbook.py .work/adult/out6 .work/adult/flip

# 3) 复制进站内
#    .work/adult/flip/gf_*.webp         → 网页小世界/3d/assets/grown/frames/
#    .work/adult/flip/grown-still.webp  → 网页小世界/3d/assets/grown/grown-still.webp

# 4) 命中剪影 64×114（把输出里的 COVER 贴进 3d/js/grown-show.js）
python tools/pipeline/mkmask.py .work/adult/out6/f_0000.png
```

| 新增/更新文件 | 作用 | 关键参数 / 结果 |
| --- | --- | --- |
| `matte_grown_frames.py` | 对源帧 0–32 跑 `matte4.frame_rgba`（实心抠像），输出 `out6/` + `matte_stats6.json`；不覆盖 v0.5 的 `out4/` | 沿用 `PAD=3, SHADOW_MUL=0.62, SHADOW_ADD=(0,4,16), σ=3.4`；每帧填充内孔约 1.5–2.6 万像素；33 帧封闭透明像素全为 0 |
| `build_flipbook.py` | 33 张 RGBA → 480×854 WebP 帧序列 + 首帧静图 | `--width 480 --height 854 --quality 82 --still-quality 86 --count 33`；帧合计 2,029,724 B，静图 72,166 B；单帧 51–64 KB |
| `mkmask.py` | 从新首帧 `out6/f_0000.png` 生成 64×114 剪影命中表（每格 alpha>28 → 膨胀 1 格不回卷） | `cols=64, rows=114`；v0.6.0：4561 个 1（旧 4471）；写 `.work/adult/mask_rows.json` 并打印 COVER |
| `matte3.py` / `matte4.py` | 未改动；`matte_grown_frames.py` 直接复用其函数 | v0.5 时代参数，实测有效 |

> 想进一步减负：`build_flipbook.py ... --width 432 --height 768`（约再省 19% 像素/内存）；前端不用改，只要保持帧数 33、文件名 `gf_00…gf_32.webp` 与静态首帧同名即可。

---

## 二、v0.5.0 历史存档：抠像 → 实心化 → 补帧 → 编码（已退役）

这些脚本是 **v0.5.0 成片**（`grown.webm` + 576×1024 `grown-still.webp`）实际用过的版本，从工作区 `.work/adult/` 原样复制过来存档（只把 `mkmask.py` 的输入统一为 `out6/f_0000.png` 了，见上）。完整的原理与参数说明见 [`docs/技术存档/05-素材管线-抠像补帧编码.md`](../../docs/技术存档/05-素材管线-抠像补帧编码.md)。
**退役原因**：`minterpolate` 的 MCI 中间帧让裙摆/围裙出现不自然的平涂色块；60fps 带 alpha VP9 在手机上软解掉帧。v0.6.0 起线上不再有 `grown.webm`。

### 输入与目录布局（v0.5.0）

脚本里写死了相对路径 `ROOT = Path('.work/adult')`——即**在工作区根目录**（`网页小世界/` 的上一级）运行，中间文件都放在 `.work/adult/` 下：

```
.work/adult/
├── src/f_0001.png … f_0121.png    主人视频用 ffmpeg 解出来的 121 帧（f_0001 对应源第 0 帧）
├── out3/f_0054.png … f_0077.png   matte3：背景透明（内部孔洞仍透明 —— 旧版成片，会被地图透出来，只作对照）
├── out4/f_0054.png … f_0077.png   matte4：实心化（内部孔洞补成暗部）—— v0.5.0 用
├── out6/f_0000.png … f_0032.png   v0.6.0：对源帧 0–32 的实心抠像（当前使用）
├── flip/gf_00.webp … gf_32.webp + grown-still.webp   v0.6.0：最终 480×854 WebP（当前使用）
├── mci60/d_0000.png … d_0055.png  ffmpeg minterpolate 24→60fps 的插帧样本（RGBA，v0.5）
├── loopframes/f_0000…0055.png     postmci：清理后的实心 60fps 样本（0..22 干净可用，v0.5）
├── loop60b/f_0000…0131.png        build_loop60b：缓入缓出摆钟循环（132 帧 @60fps，2.2s，v0.5）
├── loop60s/f_0000…0131.png        downscale：576×1024（v0.5）
├── grown2_still.webp / grown4_still.webp   旧首帧静图（v0.5 最终是 576×1024 的 grown4_still.webp）
├── grown3_crf26.webm（720p 版）/ grown4_crf28.webm（576p 最终版，v0.5）
└── mask_rows.json                 mkmask：64×114 剪影命中表（贴进 grown-show.js 的 COVER）
```

> 这些逐帧 PNG（121 张 720×1280 + 中间产物）体积很大，**不进仓库**；仓库里只保留最终成片与脚本。
> 原始视频在工作区 `.work/adult/src/`（及聊天附件目录），同样不入库。

### 复现步骤（v0.5.0，仅历史参考）

```powershell
# 1) 背景透明 + 边缘去白边（只对 54–77 段）
python .work/adult/matte3.py 0 120            # 或只切 54..77；输出 out3/（内部孔洞仍透明）

# 2) 实心化：内部孔洞补成暗部（PAD=3、σ=3.4、×0.62 + (0,4,16)）
python .work/adult/matte4.py 54 77            # 输出 out4/

# 3) 运动补帧 24→60fps（mci/aobmc/bidir/vsbmc=1）
ffmpeg -y -framerate 24 -start_number 54 -i .work/adult/out4/f_%04d.png `
  -vf "minterpolate=fps=60:mi_mode=mci:mc_mode=aobmc:me_mode=bidir:vsbmc=1:scd=none" `
  -pix_fmt rgba -start_number 0 .work/adult/mci60/d_%04d.png

# 4) 插帧 alpha 清理 + 丢失孔洞回填暗部 → loopframes/（0..22 为干净段）
python .work/adult/postmci.py

# 5) 缓入缓出摆钟循环（只取样本 0..22；H=66；132 帧 @60fps = 2.2s）→ loop60b/
python .work/adult/build_loop60b.py

# 6) 缩到 576×1024（Lanczos）+ 生成首帧静图 → loop60s/、grown4_still.webp
python .work/adult/downscale.py

# 7) 编码透明 VP9（结果即 grown.webm）
ffmpeg -y -framerate 60 -i .work/adult/loop60s/f_%04d.png `
  -c:v libvpx-vp9 -pix_fmt yuva420p -crf 28 -b:v 0 `
  -deadline good -cpu-used 2 -row-mt 1 -auto-alt-ref 0 -g 132 -an `
  -metadata:s:v:0 alpha_mode=1 .work/adult/grown4_crf28.webm
```

### 文件对照（v0.5.0）

| 文件 | 作用 | 关键参数 |
| --- | --- | --- |
| `matte3.py` | 背景 flood、内孔识别、柔边、边缘去污染、孤立块清理、导出 `out3/` 与 `matte_stats3.json` | `LUM_T=222, CHROMA_T=26, ERODE=1, BLUR=0.6, BG=(244.4,243.8,245.0)`；内孔 `HOLE_MIN_AREA=6, HOLE_MIN_LUM=215, HOLE_MAX_CHROMA=16, HOLE_MAX_RG=3.4`；`drop_isolated` 主块膨胀 33px、小块阈值 1500 |
| `matte4.py` | 实心化：`fg=~outside`，内孔 `removed` 膨胀 `PAD=3` 做 onion 内插 → 模糊 σ3.4 → `×0.62 +(0,4,16)` 暗部 → 输出 `out4/` 与 `matte_stats4.json` | `PAD=3, SHADOW_MUL=0.62, SHADOW_ADD=(0,4,16), smooth_iters=4` |
| `postmci.py` | 清理 60fps 插帧：alpha≥0.5 二值化 → 相邻源帧（`out4/`）双不透明/双透明约束 → 围孔回填暗部 → `MinFilter(3)`+`GaussianBlur(0.55)` → `loopframes/` | 输入 `mci60/d_*.png`，输出 56 帧，`postmci_stats.json` |
| `build_loop60b.py` | 缓动摆钟循环：`H=66`，位置 `22·smoothstep(k/H)`，去程+回程 = 132 帧 → `loop60b/` + `seq.json` | `PMAX=22`（样本 0..22），步进直方图 `{0:88, 1:44}` |
| `downscale.py` | 132 帧 Lanczos → 576×1024 输出 `loop60s/`；首帧 → `grown4_still.webp`（q=88） | 最终静图 89,210 B |
| `checksolid.py` | 质检：叠橙底出图、统计封闭透明像素（应为 0）/半透明/不透明像素数 | 对 `out4/f_0054.png`；v0.6.0 用 `.work/adult/checksolid6.py` 对 33 张 `out6` 全检=0 |
| `dec3.py` | 用 ffmpeg 的 libvpx-vp9 解码器抽帧 → RGBA，叠橙底出预览图 | v0.5 视频用；v0.6.0 不再需要 |

### 注意

- 脚本里的 `ROOT` 都是 `.work/adult`（工作区根下的相对路径）；如果要在别处复现，先搭出同样的目录结构或改脚本里的路径常量。
- 这批脚本依赖中间文件（`src/`、`out3/`、`out4/`、`mci60/` 等）。仓库里没有这些大文件，所以**不能直接 clone 下来就重跑**；它们是“当时实际怎么做的”的存档与参考，需要重做素材时按上面的步骤从头生成中间产物。
- 更早的鱼鱼四动作（`assets/whale/*.webm`）来自另一套处理（主人发的 AI 动图/旧 WebP），不在本管线里；其对齐参数写在 `3d/js/whale-actions.js` 顶部注释里。
