/* =========================================================
   core.js —— 3D 初版地图的公共小工具（纯数学，不依赖 Three）
   随机数、噪声、样条采样都在这里，Node 测试也能直接加载。
   ========================================================= */
window.SW3D = window.SW3D || {};

(function (S) {
  'use strict';

  S.clamp = function (v, a, b) { return v < a ? a : (v > b ? b : v); };
  S.lerp = function (a, b, t) { return a + (b - a) * t; };

  // 支持 a > b（反向区间）：x 在 a 处为 0，在 b 处为 1
  S.smoothstep = function (a, b, x) {
    var t = S.clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };

  // 多项式平滑最大值，把几块台地/山的边缘柔和地并在一起
  S.smax = function (a, b, k) {
    var h = S.clamp(0.5 + 0.5 * (b - a) / k, 0, 1);
    return S.lerp(a, b, h) + k * h * (1 - h);
  };

  S.mulberry32 = function (seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  function hash2(ix, iy, seed) {
    var n = Math.sin(ix * 127.1 + iy * 311.7 + seed * 74.7) * 43758.5453123;
    return n - Math.floor(n);
  }

  // 二维值噪声（返回 0..1），平滑插值
  S.noise2 = function (x, y, seed) {
    seed = seed || 1;
    var ix = Math.floor(x), iy = Math.floor(y);
    var fx = x - ix, fy = y - iy;
    var u = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
    var v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
    var a = hash2(ix, iy, seed), b = hash2(ix + 1, iy, seed);
    var c = hash2(ix, iy + 1, seed), d = hash2(ix + 1, iy + 1, seed);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };

  // 分形噪声（返回大约 0..1）
  S.fbm = function (x, y, oct, seed) {
    oct = oct || 4; seed = seed || 1;
    var amp = 0.5, freq = 1, sum = 0, norm = 0;
    for (var i = 0; i < oct; i++) {
      sum += amp * S.noise2(x * freq, y * freq, seed + i * 17.3);
      norm += amp;
      amp *= 0.5;
      freq *= 2.03;
    }
    return sum / norm;
  };

  // 一维 Catmull-Rom 采样：把控制点串成圆润的线
  S.sampleCurve = function (points, step) {
    // points: [[x,z], ...]；返回加密后的 [x,z]
    step = step || 0.25;
    if (points.length < 2) return points.slice();
    var out = [];
    var total = 0;
    for (var i = 0; i < points.length - 1; i++) {
      total += Math.hypot(points[i + 1][0] - points[i][0], points[i + 1][1] - points[i][1]);
    }
    var n = Math.max(2, Math.ceil(total / step));
    for (var s = 0; s <= n; s++) {
      var u = s / n * (points.length - 1);
      var k = Math.min(points.length - 2, Math.floor(u));
      var t = u - k;
      var p0 = points[Math.max(0, k - 1)], p1 = points[k], p2 = points[k + 1], p3 = points[Math.min(points.length - 1, k + 2)];
      var t2 = t * t, t3 = t2 * t;
      var x = 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
      var z = 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
      out.push([x, z]);
    }
    return out;
  };

  // 颜色：'#rrggbb' -> [r,g,b]（0..1）
  S.hexToRgb = function (hex) {
    hex = hex.replace('#', '');
    if (hex.length === 3) hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
    var num = parseInt(hex, 16);
    return [((num >> 16) & 255) / 255, ((num >> 8) & 255) / 255, (num & 255) / 255];
  };
  S.mixRgb = function (a, b, t) {
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  };
  S.scaleRgb = function (a, s) { return [a[0] * s, a[1] * s, a[2] * s]; };
})(window.SW3D);
