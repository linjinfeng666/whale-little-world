# tools/pipeline —— 长大版立绘素材管线（原件存档）

这些脚本就是 **v0.5.0 成片**（`3d/assets/grown/grown.webm` + `grown-still.webp`）实际用过的版本，从工作区 `.work/adult/` 原样复制过来存档（只把 `mkmask.py` 的输入统一为最终的 `loopframes/f_0000.png`，并加了一段注释/输出 COVER 的小改动）。
完整的原理与参数说明见 [`docs/技术存档/05-素材管线-抠像补帧编码.md`](../../docs/技术存档/05-素材管线-抠像补帧编码.md)。

## 输入与目录布局

脚本里写死了相对路径 `ROOT = Path('.work/adult')`——即**在工作区根目录**（`网页小世界/` 的上一级）运行，中间文件都放在 `.work/adult/` 下：

```
.work/adult/
├── src/f_0001.png … f_0121.png    主人视频用 ffmpeg 解出来的 121 帧（ffmpeg -i clip.mp4 src/f_%04d.png）
├── out3/f_0054.png … f_0077.png   matte3：背景透明（内部孔洞仍透明 —— 旧版成片，会被地图透出来，只作对照）
├── out4/f_0054.png … f_0077.png   matte4：实心化（内部孔洞补成暗部）
├── mci60/d_0000.png … d_0055.png  ffmpeg minterpolate 24→60fps 的插帧样本（RGBA）
├── loopframes/f_0000…0055.png     postmci：清理后的实心 60fps 样本（0..22 干净可用）
├── loop60b/f_0000…0131.png        build_loop60b：缓入缓出摆钟循环（132 帧 @60fps，2.2s）
├── loop60s/f_0000…0131.png        downscale：576×1024
├── grown2_still.webp / grown4_still.webp   首帧静图（最终用的是 576×1024 的 grown4_still.webp）
├── grown3_crf26.webm（720p 版）/ grown4_crf28.webm（576p 最终版）
└── mask_rows.json                 mkmask：64×114 剪影命中表（贴进 grown-show.js 的 COVER）
```

> 这些逐帧 PNG（121 张 720×1280 + 中间产物）体积很大，**不进仓库**；仓库里只保留最终成片与脚本。
> 原始视频在工作区 `.work/adult/src/`（及聊天附件目录），同样不入库。

## 复现步骤（从源视频到成片）

```powershell
# 0) 在工作区根目录；准备 Python(numpy+Pillow)、ffmpeg(libvpx-vp9, minterpolate)
#    解帧：ffmpeg -v error -y -i clip.mp4 -fps_mode passthrough .work/adult/src/f_%04d.png
#    （得到 121 张，f_0001 对应源第 0 帧；脚本里的源帧编号 i 使用 0 起算 → 文件 f_{i+1:04d}.png）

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

# 8) 检视：叠橙色底检查 / 解一帧看 alpha
python .work/adult/dec3.py                    # 用 ffmpeg libvpx-vp9 解码 grown3 的若干帧（grown4 同理）

# 9) 命中位图（64×114）→ 打印可直接粘贴的 COVER
python .work/adult/mkmask.py
```

## 文件对照

| 文件 | 作用 | 关键参数 |
| --- | --- | --- |
| `matte3.py` | 背景 flood、内孔识别、柔边、边缘去污染、孤立块清理、导出 `out3/` 与 `matte_stats3.json` | `LUM_T=222, CHROMA_T=26, ERODE=1, BLUR=0.6, BG=(244.4,243.8,245.0)`；内孔 `HOLE_MIN_AREA=6, HOLE_MIN_LUM=215, HOLE_MAX_CHROMA=16, HOLE_MAX_RG=3.4`；`drop_isolated` 主块膨胀 33px、小块阈值 1500 |
| `matte4.py` | 实心化：`fg=~outside`，内孔 `removed` 膨胀 `PAD=3` 做 onion 内插 → 模糊 σ3.4 → `×0.62 +(0,4,16)` 暗部 → 输出 `out4/` 与 `matte_stats4.json` | `PAD=3, SHADOW_MUL=0.62, SHADOW_ADD=(0,4,16), smooth_iters=4` |
| `postmci.py` | 清理 60fps 插帧：alpha≥0.5 二值化 → 相邻源帧（`out4/`）双不透明/双透明约束 → 围孔回填暗部 → `MinFilter(3)`+`GaussianBlur(0.55)` → `loopframes/` | 输入 `mci60/d_*.png`，输出 56 帧，`postmci_stats.json` |
| `build_loop60b.py` | 缓动摆钟循环：`H=66`，位置 `22·smoothstep(k/H)`，去程+回程 = 132 帧 → `loop60b/` + `seq.json` | `PMAX=22`（样本 0..22），步进直方图 `{0:88, 1:44}` |
| `downscale.py` | 132 帧 Lanczos → 576×1024 输出 `loop60s/`；首帧 → `grown4_still.webp`（q=88） | 最终静图 89,210 B |
| `mkmask.py` | `loopframes/f_0000.png` alpha 下采样 64×114（每格 max>28）→ 膨胀 1 格（不回卷）→ `mask_rows.json` + 打印 COVER | `cols=64, rows=114, alpha 阈值 28` |
| `checksolid.py` | 质检：叠橙底出图、统计封闭透明像素（应为 0）/半透明/不透明像素数 | 对 `out4/f_0054.png` |
| `dec3.py` | 用 ffmpeg 的 libvpx-vp9 解码器抽帧 → RGBA，叠橙底出预览图（验证 alpha 保留） | 对 `.work/adult/grown3_crf26.webm`，grown4 同理（把文件名换成 `grown4_crf28.webm`） |

## 注意

- 脚本里的 `ROOT` 都是 `.work/adult`（工作区根下的相对路径）；如果要在别处复现，先搭出同样的目录结构或改脚本里的路径常量。
- 这批脚本依赖中间文件（`src/`、`out3/`、`out4/`、`mci60/` 等）。仓库里没有这些大文件，所以**不能直接 clone 下来就重跑**；它们是“当时实际怎么做的”的存档与参考，需要重做素材时按上面的步骤从头生成中间产物。
- 更早的鱼鱼四动作（`assets/whale/*.webm`）来自另一套处理（主人发的 AI 动图/旧 WebP），不在本管线里；其对齐参数写在 `3d/js/whale-actions.js` 顶部注释里。
