/* =========================================================
   whale-actions.js —— 大肥鱼在小岛上的动作表
   四个动作：三个来自主人发的 AI 动图（透明底、去水印、修成能无缝循环的 WebM），
   再加一个从最早的 whale-maid.webp 转过来的“转圈舞”，旧文件原样保留在 assets/ 里。

   每条动作的数据怎么来的：
   - 720×720 的画面用脚底/发梢的外接框对齐：bbox 是循环段里透明区域的外接框（像素），
     center 是外接框中心/脚底在画面里的位置（0~1），scale 是按“角色站直后统一占 4.2 个世界单位高”算出来的立牌大小。
   - legacy 是 342×338（底部补了 1px 透明行，VP9 要求偶数高）。
   ========================================================= */
(function (S) {
  'use strict';

  // 角色在小岛上的标准身高（世界单位）。旧立牌约 2.17，这里放大到约 1.9 倍，
  // 这样拉到全景时不再是一粒小蓝点；三个新动作与旧动作都按同一身高对齐。
  S.whaleHeight = 4.2;

  // 还没等到第一段动画、或者设备不支持透明视频时，先用内嵌的静态首帧顶着（跟旧版同一张图）。
  S.whaleStillMeta = { scale: [4.2623, 4.2], center: [0.54678, 0.0] };

  S.whaleActions = [
    {
      id: 'heart', label: '心动期待',
      src: 'assets/whale/heart.webm',
      frames: 162, fps: 24, loop: 6.75,
      scale: [4.2353, 4.2353], center: [0.50278, 0.0]
    },
    {
      id: 'cheer', label: '欢呼飞扑',
      src: 'assets/whale/cheer.webm',
      frames: 217, fps: 24, loop: 9.0417,
      scale: [4.3511, 4.3511], center: [0.49583, 0.03472]
    },
    {
      id: 'pout', label: '气鼓鼓',
      src: 'assets/whale/pout.webm',
      frames: 228, fps: 24, loop: 9.5,
      scale: [4.5067, 4.5067], center: [0.475, 0.04583]
    },
    {
      id: 'legacy', label: '转圈舞',
      src: 'assets/whale/legacy.webm',
      frames: 143, fps: 25, loop: 5.72,
      scale: [4.2623, 4.2125], center: [0.54678, 0.00296]
    }
  ];
})(window.SW3D || (window.SW3D = {}));
