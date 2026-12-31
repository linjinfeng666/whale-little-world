/* =========================================================
   grown-show.js —— 点鱼鱼 → 屏幕右边展开长大版看板娘
   · 整屏只是一层透明点击层：没有底板、没有模糊，镜头和小岛一丝不动；
   · 立绘贴右下角、按屏幕高度撑满（比 9:16 更窄的竖屏改成按宽度撑满，脚仍踩屏幕底边）；
   · 立绘动画 = “真帧翻页”（v0.6.0）：33 张原片真实帧的实心透明图，没有任何
     AI/算法补出来的中间帧；点开以后按 30 步/秒 摆钟来回（0→32→1），每帧都是
     预先解码好的 WebP 图片，只切 visibility —— 不占视频解码器、不吃 VP9 软解；
     网络慢时先解出前 8 张就开始摆，后面的帧到了自动把摆幅接长（0→N→1）；
     “减少动态效果”或一张都还没解出来时，只显示同一姿势的透明静帧；
   · 粒子：半透明气泡往上冒 + 小星星一闪一闪，30 帧/秒画在预渲染精灵上；
   · 展开期间 3D 小岛暂停重绘（main.js 里配合），把 GPU/CPU 全让给立绘；
   · 点她没有覆盖到的屏幕（左边空处等）或按 Esc 收回；点她本人不关。
     命中判定用随包携带的剪影网格（64×114），不依赖读取像素，file:// 也能用。
   ========================================================= */
(function (S) {
  'use strict';

  var COLS = 64, ROWS = 114;
  var TAU = Math.PI * 2;
  // 1 = 这里有她（剪影 + 一格余量）；每行 64 格，从画面上到下
  var COVER = [
    "0000000000000000000000000000000000000000000000000000000000000000",
    "0000000000000000000000011111110000000000000000000000000000000000",
    "0000000000000000000000111111111110000000000000000000000000000000",
    "0000000000000000000001111111111111111000000000000000000000000000",
    "0000000000000000000011111111111111111100000000000000000000000000",
    "0000000000000000000011111111111111111110000000000000000000000000",
    "0000000000000000000011111111111111111111000000000000000000000000",
    "0000000000000000000011111111111111111111000000000000000000000000",
    "0000000000000000000011111111111111111111100000000000000000000000",
    "0000000000000000000011111111111111111111110000000000000000000000",
    "0000000000000000000001111111111111111111111000000000000000000000",
    "0000000000000000000001111111111111111111111000000000000000000000",
    "0000000000000000000001111111111111111111111000000000000000000000",
    "0000000000000000000001111111111111111111111100000000000000000000",
    "0000000000000000000001111111111111111111111110000000000000000000",
    "0000000000000000000011111111111111111111111111100000000000000000",
    "0000000000000000000011111111111111111111111111110000000000000000",
    "0000000000000000000011111111111111111111111111110000000000000000",
    "0000000000000000000011111111111111111111111111110000000000000000",
    "0000000000000000000111111111111111111111111111000000000000000000",
    "0000000000000000001111111111111111111111111110000000000000000000",
    "0000000000000000001111111111111111111111111110000000000000000000",
    "0000000000000000001111111111111111111111111111000000000000000000",
    "0000000000000000001111111111111111111111111111000000000000000000",
    "0000000001110111101111111111111111111111111111100001111111100000",
    "0000000011110111111111111111111111111111111111110011111111100000",
    "0000000011110111111111111111111111111111111111110111111111110000",
    "0000000011110111111111111111111111111111111111111111111111110000",
    "0000000011111111111111111111111111111111111111111111111111110000",
    "0000011111111111111111111111111111111111111111111111111111100000",
    "0000111111111111111111111111111111111111111111111111111110000000",
    "0000111111111111111111111111111111111111111111111111111100000000",
    "0000111111111111111111111111111111111111111111111111110000000000",
    "0000111111111111111111111111111111111111111111111111110000000000",
    "0000111111111111111111111111111111111111111111111111110000000000",
    "0000111111111111111111111111111111111111111111111111110000000000",
    "0000111111111111111111111111111111111111111111111111000000000000",
    "0001111111111111111111111111111111111111111111111110000000000000",
    "0011111111111111111111111111111111111111111111111110000000000000",
    "0011111111111111111111111111111111111111111111111110000000000000",
    "0011111111111111111111111111111111111111111111111110000000000000",
    "0111111111111111111111111111111111111111111111111110000000000000",
    "0111111111111111111111111111111111111111111111111110000000000000",
    "0111111111111111111111111111111111111111111111111110000000000000",
    "0111111111111111111111111111111111111111111111111000000000000000",
    "0011111111111111111111111111111111111111111111111000000000000000",
    "0000001111111111111111111111111111111111111111110000000000000000",
    "0000111111111111111111111111111111111111111111110000000000000000",
    "0011111111111111111111111111111111111111111111110000000000000000",
    "0011111111111111111111111111111111111111111111110000000000000000",
    "0011111111111111111111111111111111111111111111111000000000000000",
    "0011111111111111111111111111111111111111111111111000000000000000",
    "0011111111111111111111111111111111111111111111111000000000000000",
    "0011111111111111111111111111111111111111111111111000000000000000",
    "0011111111111111111111111111111111111111111111111000000000000111",
    "0011111111111111111111111111111111111111111111111110000000001111",
    "0011111111111111111111111111111111111111111111111111000000001111",
    "0011111111111111111111111111111111111111111111111111100000111111",
    "0011111111111111111111111111111111111111111111111111111111111111",
    "0001111111111111111111111111111111111111111111111111111111111111",
    "0000011111111111111111111111111111111111111111111111111111111111",
    "0000011111111111111111111111111111111111111111111111111111111111",
    "0000111111111111111111111111111111111111111111111111111111111111",
    "0000111111111111111111111111111111111111111111111111111111111111",
    "0001111111111111111111111111111111111111111111111111111111111110",
    "0001111111111111111111111111111111111111111111111111111111111100",
    "0011111111111111111111111111111111111111111111111111111111111000",
    "0011111111111111111111111111111111111111111111111100111111110000",
    "0111111111111111111111111111111111111111111111111100011111100000",
    "0111111111111111111111111111111111111111111111111100111111000000",
    "0111111111111111111111111111111111111111111111111110111111000000",
    "0111111111111111111111111111111111111111111111111111111111000000",
    "0111111111111111111111111111111111111111111111111111111111000000",
    "0111111111111111111111111111111111111111111111111111111111000000",
    "0111111111111111111111111111111111111111111111111111111111000000",
    "0111111111111111111111111111111111111111111111111111111111000000",
    "0111111111111111111111111111111111111111111111111111111111000000",
    "0111111111111111111111111111111111111111111111111111111110000000",
    "0011111111111111111111111111111111111111111111111111111110000000",
    "0001111111111111111111111111111111111111111111111111111100000000",
    "0001111111111111111111111111111111111111111111111111111100000000",
    "0000011111111111111111111111111111111111111111111111111000000000",
    "0000011111111111111111111111111111111111111111111111111000000000",
    "0000001111111111111111111111111111111111111111111111110000000000",
    "0000000111111111111111111111111111111111111111111111111000000000",
    "0000000111111111111111111111111111111111111111111111111000000000",
    "0000000111111111111111111111111111111111111111111111111000000000",
    "0000000011111111111111111111111111111111111111111111111100000000",
    "0000000000011111111111111111111111111111111111111111111100000000",
    "0000000000011111111111111111111111111111111111111111111100000000",
    "0000000000001111111111111111111111111111111111111111111110000000",
    "0000000000000111111111111111111111111111111111111111111110000000",
    "0000000000000011111111111111111111111111111111111111111110000000",
    "0000000000000001111111111111111111111111111111111111111110000000",
    "0000000000000000011111111111111111111111111111111111111111000000",
    "0000000000000000000111111111111111111111111111111111111111000000",
    "0000000000000000000000111111111111111111111111111111111111000000",
    "0000000000000000000000000111111111111111111111111111111111000000",
    "0000000000000000000000001111111111111111111111111111111110000000",
    "0000000000000000000000001111111111111111111111111111111100000000",
    "0000000000000000000000011111111111111111111111111111110000000000",
    "0000000000000000000000011111111001111111111111111100000000000000",
    "0000000000000000000000011111111001111111111110000000000000000000",
    "0000000000000000000000011111111001111111000000000000000000000000",
    "0000000000000000000000011111111001111111000000000000000000000000",
    "0000000000000000000000011111111001111111000000000000000000000000",
    "0000000000000000000000011111111001111111000000000000000000000000",
    "0000000000000000000000011111111111111111000000000000000000000000",
    "0000000000000000000000001111111111111111000000000000000000000000",
    "0000000000000000000000001111111111111111000000000000000000000000",
    "0000000000000000000000001111111111111111000000000000000000000000",
    "0000000000000000000000000111111111111111000000000000000000000000",
    "0000000000000000000000000001110111111111000000000000000000000000",
    "0000000000000000000000000000000111111110000000000000000000000000"
  ];

  function nowMs() {
    return (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
  }
  function rand(a, b) { return a + Math.random() * (b - a); }

  function setup(opts) {
    opts = opts || {};
    var root = document.getElementById('grownShow');
    var figure = document.getElementById('grownFigure');
    var frameBox = document.getElementById('grownFrames');
    var canvas = document.getElementById('grownFx');
    if (!root || !figure) return null;

    // ---------- 真帧翻页：33 张 480×854 的 WebP，每张都是原片里真实的一帧 ----------
    var FRAME_COUNT = 33, FRAME_DIR = 'assets/grown/frames/', FRAME_EXT = '.webp';
    var FRAME_MS = 1000 / 30;            // 30 步/秒：60Hz 屏上每帧正好停 2 次刷新，120Hz 上 4 次，节奏均匀
    // 摆钟：当前有 N 张连续可用帧时，序列长 2N-2 步（0→N-1→1）；33 张全到齐 = 64 步 ≈ 2.13s 一个来回
    var reduce = !!opts.reducedMotion;
    var opened = false, timer = null, hintTimer = null;
    var frames = [], decoded = [], avail = 0, framesReady = false, framesFailed = false, framesLoading = false;
    var flipActive = false, flipRaf = 0, flipT0 = 0, flipIdx = -1;
    var MIN_START = 8;   // 前 8 张连续帧解码好就先开演；后续帧到了会自动把摆幅接长（慢网也不至于一直干等）
    var HOLD_N = 17;     // 帧还不够时，节拍照“至少 17 张”的摆钟走；缺的那段就在两端停一下，别抖成高频小碎步

    function frameUrl(i) { return FRAME_DIR + 'gf_' + (i < 10 ? '0' + i : i) + FRAME_EXT; }

    // 把 33 张图一次性建好、下载并解码。前 8 张（0..7）连续就绪后先按这几张摆起来，
    // 之后每多解出一张连续的下一帧（avail+1），摆幅就自动接长，直到 0→32→1 的完整摆钟。
    // 网络慢时一点也不白等；某张失败就只用已经连上的那段前缀继续（一张都不够才回到静帧）。
    function loadFrames() {
      if (reduce || !frameBox || framesLoading || framesReady || framesFailed) return;
      framesLoading = true;
      function oneDone(k) {
        if (decoded[k]) return;
        decoded[k] = true;
        while (avail < FRAME_COUNT && decoded[avail]) avail++;
        if (avail >= FRAME_COUNT) framesReady = true;
        if (opened && !reduce && !flipActive && avail >= MIN_START) startFlip();
      }
      function oneBad(k) {
        framesFailed = true;
      }
      for (var i = 0; i < FRAME_COUNT; i++) {
        (function (k) {
          var im = document.createElement('img');
          im.className = 'grown__frame';
          im.alt = '';
          im.draggable = false;
          im.decoding = 'async';
          im.setAttribute('aria-hidden', 'true');
          im.addEventListener('error', function () { oneBad(k); });
          im.src = frameUrl(k);
          frameBox.appendChild(im);
          frames.push(im);
          var p = null;
          try { p = im.decode ? im.decode() : null; } catch (e) { p = null; }
          if (p && p.then) p.then(function () { oneDone(k); }, function () { oneBad(k); });
          else if (im.complete && im.naturalWidth) oneDone(k);
          else im.addEventListener('load', function () { oneDone(k); });
        })(i);
      }
    }

    function showFlip(i) {
      if (i === flipIdx || !frames[i]) return;
      if (flipIdx >= 0 && frames[flipIdx]) frames[flipIdx].classList.remove('is-on');
      frames[i].classList.add('is-on');
      flipIdx = i;
    }
    // 每一帧只由“经过了多少毫秒”决定该翻到第几张：掉一两次 rAF 也不会累计变慢，更不会卡在半路。
    function flipStep(now) {
      flipRaf = 0;
      if (!flipActive || !opened) return;
      // 以“第一次 rAF 的时间戳”为起点：它有时比 performance.now() 早几毫秒，
      // 直接相减会出现负的步数、开头闪一下末尾的帧，这里从根上避免。
      if (flipT0 < 0) flipT0 = now;
      // 摆幅用“当前连上的连续帧数 avail”算；avail 增长时摆幅自然接长。
      // avail < HOLD_N 时时钟仍按 HOLD_N 张走，显示帧夹到 avail-1 → 在两端轻轻停住等后面的图，
      // 节奏始终是 30 步/秒（不会因为只有 8 张就 0.47 秒来回抖一次）。
      var n = avail;
      if (n < 2) { showFlip(0); flipRaf = requestAnimationFrame(flipStep); return; }
      var vn = n < HOLD_N ? HOLD_N : n;
      var len = vn * 2 - 2;
      var s = Math.floor((now - flipT0) / FRAME_MS) % len;
      if (s < 0) s += len;
      var raw = s < vn ? s : len - s;
      showFlip(raw < n ? raw : n - 1);
      flipRaf = requestAnimationFrame(flipStep);
    }
    function startFlip() {
      if (reduce || !opened || avail < MIN_START || !frames.length) return;
      flipActive = true;
      flipIdx = -1;
      figure.classList.add('is-flip');
      flipT0 = -1;
      showFlip(0);
      if (flipRaf) cancelAnimationFrame(flipRaf);
      flipRaf = requestAnimationFrame(flipStep);
    }
    function stopFlip() {
      flipActive = false;
      if (flipRaf) { cancelAnimationFrame(flipRaf); flipRaf = 0; }
      figure.classList.remove('is-flip');
      if (flipIdx >= 0 && frames[flipIdx]) frames[flipIdx].classList.remove('is-on');
      flipIdx = -1;
    }

    // 进岛安顿好以后，再在浏览器空闲时把这 2MB 小图取回来解码；点开时就能立刻动起来
    function idlePreload() {
      if (reduce) return;
      if (window.requestIdleCallback) window.requestIdleCallback(function () { loadFrames(); }, { timeout: 2200 });
      else setTimeout(loadFrames, 400);
    }
    if (document.readyState === 'complete') setTimeout(idlePreload, 700);
    else window.addEventListener('load', function () { setTimeout(idlePreload, 700); });

    // ---------- 点击：落在她身上不关，落在透明处（左边的空屏幕）就收回 ----------
    function hitFigure(clientX, clientY) {
      var r = figure.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) return false;
      var fx = (clientX - r.left) / r.width;
      var fy = (clientY - r.top) / r.height;
      if (fx < 0 || fx >= 1 || fy < 0 || fy >= 1) return false;
      var col = Math.floor(fx * COLS), row = Math.floor(fy * ROWS);
      if (col < 0) col = 0; else if (col >= COLS) col = COLS - 1;
      if (row < 0) row = 0; else if (row >= ROWS) row = ROWS - 1;
      return COVER[row].charAt(col) === '1';
    }

    // 用 pointerdown 而不是 click：手机点鱼鱼那一下，浏览器随后合成的 click 有时会晚到，
    // 要是监听 click，它可能落在刚出现的这层透明层上，把刚展开的立绘又收回去。
    // pointerdown 只会在手指/鼠标真正按在这层上时才触发，没有这个误伤。
    root.addEventListener('pointerdown', function (e) {
      if (!opened) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (hitFigure(e.clientX, e.clientY)) return;   // 按在她身上：不收回
      close();
    });
    root.addEventListener('pointermove', function (e) {
      if (!opened || e.pointerType === 'touch') return;
      root.style.cursor = hitFigure(e.clientX, e.clientY) ? 'default' : 'pointer';
    });

    // ---------- 粒子（先把气泡、星星画成小图，每帧只贴图 —— 不再每帧新建渐变） ----------
    var fx = null;   // { ctx, w, h, bubbles, stars, burst, spBubble, spWarm, spCool, last, raf, running }
    var BUBBLE_R = 0.46;   // 气泡小图里泡泡半径占图宽的比例
    var STAR_R = 22;       // 星光小图里星星半径（像素）
    var STAR_S = 128;      // 星光小图边长

    function makeBubbleSprite() {
      var c = document.createElement('canvas'); c.width = c.height = 96;
      var x = c.getContext('2d'), r = 96 * BUBBLE_R, cx = 48, cy = 48;
      var g = x.createRadialGradient(cx - r * 0.3, cy - r * 0.35, r * 0.05, cx, cy, r);
      g.addColorStop(0, 'rgba(255,255,255,0.30)');
      g.addColorStop(0.55, 'rgba(205,240,255,0.06)');
      g.addColorStop(0.86, 'rgba(180,228,255,0.05)');
      g.addColorStop(1, 'rgba(200,238,255,0.26)');
      x.fillStyle = g; x.beginPath(); x.arc(cx, cy, r, 0, TAU); x.fill();
      x.lineWidth = r * 0.11; x.strokeStyle = 'rgba(232,249,255,0.78)'; x.stroke();
      x.beginPath(); x.arc(cx, cy, r * 0.7, Math.PI * 1.02, Math.PI * 1.42);
      x.lineWidth = r * 0.18; x.strokeStyle = 'rgba(255,255,255,0.95)'; x.stroke();
      x.beginPath(); x.arc(cx + r * 0.34, cy + r * 0.4, Math.max(0.8, r * 0.085), 0, TAU);
      x.fillStyle = 'rgba(255,255,255,0.75)'; x.fill();
      return c;
    }

    function makeSparkleSprite(warm) {
      var c = document.createElement('canvas'); c.width = c.height = STAR_S;
      var x = c.getContext('2d'), cx = STAR_S / 2, cy = STAR_S / 2, R = STAR_R;
      var glow = x.createRadialGradient(cx, cy, 0, cx, cy, R * 2.4);
      glow.addColorStop(0, warm ? 'rgba(255,238,196,0.55)' : 'rgba(205,240,255,0.55)');
      glow.addColorStop(0.45, warm ? 'rgba(255,232,180,0.16)' : 'rgba(190,235,255,0.16)');
      glow.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = glow;
      x.beginPath(); x.arc(cx, cy, R * 2.4, 0, TAU); x.fill();
      // 四角星：四条内凹的弧线收出尖尖的四个角
      var k = R * 0.19;
      x.fillStyle = warm ? '#fff6dc' : '#f2fbff';
      x.beginPath();
      x.moveTo(cx, cy - R);
      x.quadraticCurveTo(cx + k, cy - k, cx + R, cy);
      x.quadraticCurveTo(cx + k, cy + k, cx, cy + R);
      x.quadraticCurveTo(cx - k, cy + k, cx - R, cy);
      x.quadraticCurveTo(cx - k, cy - k, cx, cy - R);
      x.fill();
      return c;
    }

    function resetBubble(b, w, h, initial) {
      var rf = Math.pow(Math.random(), 1.6);           // 小泡多、大泡少
      b.r = (0.006 + rf * 0.019) * h;                  // 半径约 5 ~ 22px（屏幕高 900 时）
      b.x = rand(0.04, 0.96) * w;
      b.y = initial ? rand(0, h) : h + rand(6, 70) + b.r;
      b.vy = rand(0.03, 0.075) * h * (0.75 + rf * 0.9);
      b.wob = rand(0.25, 0.6); b.wf = rand(0.5, 1.3); b.ph = rand(0, TAU);
      b.a = rand(0.3, 0.68);
      return b;
    }
    function resetStar(s, w, h, initial) {
      s.x = rand(0.03, 0.97) * w;
      s.y = initial ? rand(0.01, 0.8) * h : rand(0.76, 0.94) * h;
      s.R = rand(0.004, 0.0125) * h + 1.2;             // 约 4 ~ 12px 高（屏幕高 900 时）
      s.w = rand(1.5, 4.2); s.ph = rand(0, TAU);
      s.vy = rand(0.003, 0.012) * h;
      s.wob = rand(3, 10); s.drift = rand(0.35, 0.95);
      s.warm = Math.random() < 0.55;
      s.a = rand(0.55, 0.95);
      return s;
    }

    // 星星飘到她脸前时只留一点点微光，别糊在眼睛鼻子上（椭圆按 720×1280 里脸的位置换算）
    function faceSoft(x, y, w, h) {
      var dx = (x / w - 0.515) / 0.105, dy = (y / h - 0.142) / 0.062;
      var d = dx * dx + dy * dy;
      if (d >= 1 || d < 0) return 1;
      return 0.1 + 0.9 * d;
    }

    function setupFx() {
      if (reduce || !canvas) return null;
      var ctx = null;
      try { ctx = canvas.getContext('2d'); } catch (e) { ctx = null; }
      if (!ctx) return null;
      var r = figure.getBoundingClientRect();
      // 画布铺满整块立绘区域；用 layout 尺寸（不受入场缩放 transform 影响）
      var w = Math.max(1, Math.round(figure.offsetWidth || r.width)), h = Math.max(1, Math.round(figure.offsetHeight || r.height));
      // 手机竖屏上粒子画布像素密度封顶 1.25（桌面上限 1.5）：粒子是小光点，够用就行，省填充率
      var dpr = Math.min(window.devicePixelRatio || 1, w < 700 ? 1.25 : 1.5);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      // v0.6.0：粒子数量收一收（手机上原来 13 泡 + 20 星，改成约 10 泡 + 12 星），少画一点是一点
      var nb = Math.max(6, Math.min(12, Math.round(6 + h / 190)));       // 900 高 → 11 颗气泡
      var ns = Math.max(8, Math.min(16, Math.round(nb * 1.25)));         // → 约 12–14 颗星星
      var o = {
        ctx: ctx, w: w, h: h, t: 0, last: 0, raf: 0, running: false, bubbles: [], stars: [], burst: [],
        spBubble: makeBubbleSprite(), spWarm: makeSparkleSprite(true), spCool: makeSparkleSprite(false)
      };
      for (var i = 0; i < nb; i++) o.bubbles.push(resetBubble({}, w, h, true));
      for (var j = 0; j < ns; j++) o.stars.push(resetStar({}, w, h, true));
      return o;
    }

    function drawFrame(dt) {
      var o = fx, ctx = o.ctx, w = o.w, h = o.h, t = (o.t += dt);
      ctx.clearRect(0, 0, w, h);
      // 星星 + 开场小礼花（直接贴预渲染好的小图；v0.6.0 起用普通 alpha 混合，不再用较贵的 lighter 叠加）
      ctx.save();
      for (var i = 0; i < o.stars.length; i++) {
        var s = o.stars[i];
        s.y -= s.vy * dt;
        s.x += Math.sin(t * s.drift + s.ph) * s.wob * dt;
        if (s.x < -8) s.x += w + 16; else if (s.x > w + 8) s.x -= w + 16;
        if (s.y < -s.R * 3) resetStar(s, w, h, false);
        var tw = 0.5 + 0.5 * Math.sin(t * s.w + s.ph);
        var p = tw * tw * (3 - 2 * tw);
        p = p * p;
        var D = s.R * (0.35 + 0.65 * p) / STAR_R * STAR_S;
        var al = s.a * (0.1 + 0.9 * p) * faceSoft(s.x, s.y, w, h);
        if (D < 0.6 || al <= 0.004) continue;
        ctx.globalAlpha = Math.min(1, al);
        ctx.drawImage(s.warm ? o.spWarm : o.spCool, s.x - D / 2, s.y - D / 2, D, D);
      }
      for (var k = o.burst.length - 1; k >= 0; k--) {
        var q = o.burst[k];
        if (q.delay > 0) { q.delay -= dt; continue; }
        q.age += dt;
        var pp = q.age / q.dur;
        if (pp >= 1) { o.burst.splice(k, 1); continue; }
        var env = Math.sin(Math.PI * pp);
        var al2 = env * env * 0.82 * faceSoft(q.x, q.y, w, h);
        if (al2 <= 0.004) continue;
        var D2 = q.R * (0.45 + 0.75 * env) / STAR_R * STAR_S;
        ctx.globalAlpha = Math.min(1, al2);
        ctx.drawImage(q.warm ? o.spWarm : o.spCool, q.x - D2 / 2, q.y - D2 / 2, D2, D2);
      }
      ctx.restore();
      // 气泡（正常透明叠加，保持泡泡的通透）
      for (var b = 0; b < o.bubbles.length; b++) {
        var bb = o.bubbles[b];
        bb.y -= bb.vy * dt;
        bb.x += Math.sin(t * bb.wf + bb.ph) * bb.wob * 16 * dt;
        if (bb.x < bb.r + 2) bb.x = bb.r + 2; else if (bb.x > w - bb.r - 2) bb.x = w - bb.r - 2;
        if (bb.y < -bb.r * 2.4) resetBubble(bb, w, h, false);
        // 刚从底边冒出来时淡入，飘到最上面一段渐隐
        var a = bb.a * Math.min(1, Math.max(0, (h - bb.y) / (h * 0.06)));
        a *= Math.min(1, Math.max(0, (bb.y + bb.r * 2) / (h * 0.14)));
        if (a <= 0.004) continue;
        var DB = bb.r * 2 / BUBBLE_R;      // 小图边长 96，其中泡泡半径 = 96 * BUBBLE_R
        ctx.globalAlpha = Math.min(1, a);
        ctx.drawImage(o.spBubble, bb.x - DB / 2, bb.y - DB / 2, DB, DB);
      }
      ctx.globalAlpha = 1;
    }

    function tick(now) {
      if (!fx || !fx.running) return;
      var dt = (now - fx.last) / 1000;
      fx.raf = requestAnimationFrame(tick);
      // 粒子只按 30 帧/秒重绘（每两三次屏幕刷新画一次）：泡泡和星光本来就飘得慢，肉眼看不出差别
      if (dt < 0.030) return;
      if (!(dt > 0)) dt = 1 / 30;
      if (dt > 0.05) dt = 0.05;
      fx.last = now;
      drawFrame(dt);
    }
    function startFx() {
      if (reduce || !figure) return;
      if (!fx) fx = setupFx();
      if (!fx) return;
      fx.running = true;
      fx.last = nowMs();
      // 开场：几颗稍大的星星在她周围亮一下，然后交回日常的小闪烁
      for (var i = 0; i < 7; i++) {
        fx.burst.push({ x: rand(0.08, 0.92) * fx.w, y: rand(0.12, 0.6) * fx.h,
          R: rand(0.007, 0.02) * fx.h, delay: rand(0, 0.3), dur: rand(0.5, 0.9), age: 0, warm: Math.random() < 0.6 });
      }
      if (fx.raf) cancelAnimationFrame(fx.raf);
      fx.raf = requestAnimationFrame(tick);
    }
    function stopFx() {
      if (!fx) return;
      fx.running = false;
      if (fx.raf) { cancelAnimationFrame(fx.raf); fx.raf = 0; }
      if (fx.ctx) fx.ctx.clearRect(0, 0, fx.w, fx.h);
    }
    function resizeFx() {
      if (!fx) return;
      var running = fx.running;
      if (fx.raf) cancelAnimationFrame(fx.raf);
      fx = setupFx();
      if (!fx) return;
      if (running) { fx.running = true; fx.last = nowMs(); fx.raf = requestAnimationFrame(tick); }
    }
    window.addEventListener('resize', function () { if (fx) resizeFx(); });

    // ---------- 开 / 关 ----------
    function open() {
      if (opened) return;
      opened = true;
      if (timer) { clearTimeout(timer); timer = null; }
      root.hidden = false;
      document.body.classList.add('grown-open');
      root.classList.remove('is-hint-gone');
      figure.classList.remove('is-flip');
      root.style.cursor = '';
      S.stats = S.stats || {};
      S.stats.whaleOpened = (S.stats.whaleOpened || 0) + 1;
      // 已经解出前 8 张 → 立刻从第 0 帧开始摆钟；还不够 → 先显示同一姿势的静帧并马上开始加载
      if (!reduce && !framesReady && !framesLoading && !framesFailed) loadFrames();
      if (avail >= MIN_START) startFlip();
      requestAnimationFrame(function () {
        requestAnimationFrame(function () { if (opened) root.classList.add('is-visible'); });
      });
      startFx();
      if (hintTimer) clearTimeout(hintTimer);
      hintTimer = setTimeout(function () {
        hintTimer = null;
        if (opened) root.classList.add('is-hint-gone');
      }, 5200);
      try { root.focus({ preventScroll: true }); } catch (e) {}
    }

    function close() {
      if (!opened) return;
      opened = false;
      root.classList.remove('is-visible');
      document.body.classList.remove('grown-open');
      if (hintTimer) { clearTimeout(hintTimer); hintTimer = null; }
      stopFlip();
      stopFx();
      try { root.blur(); } catch (e) {}
      if (timer) clearTimeout(timer);
      timer = setTimeout(function () {
        timer = null;
        if (opened) return;
        root.hidden = true;
        root.classList.remove('is-hint-gone');
        figure.classList.remove('is-flip');
      }, 340);
    }

    document.addEventListener('visibilitychange', function () {
      if (!opened) return;
      // 切到后台就停表，回来重新从第 0 帧开始（静帧一直垫在底下，不会黑屏）
      if (document.hidden) { if (flipActive) stopFlip(); }
      else if (avail >= MIN_START && !flipActive) startFlip();
    });

    return {
      open: open,
      close: close,
      isOpen: function () { return opened; },
      hitTest: hitFigure,
      // 动画可用 / 正在翻页 / 当前第几帧：给回归测试与以后排查用
      fxRunning: function () { return !!(fx && fx.running); },
      animated: function () { return !!(avail >= MIN_START && !reduce); },
      flip: {
        count: FRAME_COUNT,
        active: function () { return flipActive; },
        index: function () { return flipIdx; },
        ready: function () { return framesReady; },
        available: function () { return avail; },
        failed: function () { return framesFailed; }
      }
    };
  }

  S.setupGrownShow = setup;
})(window.SW3D || (window.SW3D = {}));
