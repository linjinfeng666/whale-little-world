/* =========================================================
   land.js —— 地形的高度场（纯数学，不依赖 Three）
   小岛已经落地：核心区外面不再有悬空岛底和崖边，而是一整片连绵的草甸。
   先是一层缓缓起伏的草地，再叠上核心区的台地/岩山，让河湖刻出水道；
   更远处用低缓的丘陵收尾，最后交给雾把地图边缘藏起来。
   以后扩建只需要往更外面的地面、或 MAP 里继续加台地/水道/地标。
   ========================================================= */
(function (S) {
  'use strict';

  var MAP = S.MAP;
  var clamp = S.clamp, lerp = S.lerp, smoothstep = S.smoothstep, smax = S.smax, fbm = S.fbm;

  // ---------- 预处理：把河道的控制点加密 ----------
  var channelSamples = [];   // { x, z, bed, r0, r1, wy }
  MAP.channels.forEach(function (ch, ci) {
    var pts = S.sampleCurve(ch.pts, 0.22);
    var taper = ch.widthTaper || null;
    for (var i = 0; i < pts.length; i++) {
      var t = i / (pts.length - 1);
      var wScale = 1;
      if (taper) {
        for (var j = 0; j < taper.length - 1; j++) {
          if (t >= taper[j][0] && t <= taper[j + 1][0]) {
            var u = (t - taper[j][0]) / (taper[j + 1][0] - taper[j][0]);
            wScale = lerp(taper[j][1], taper[j + 1][1], u);
          }
        }
      }
      var bw = ch.bw * wScale;
      channelSamples.push({
        x: pts[i][0], z: pts[i][1],
        bed: ch.wy - ch.depth, wy: ch.wy,
        r0: bw * 0.62, r1: bw + 0.68
      });
    }
  });

  var poolData = MAP.pools.map(function (p) {
    return {
      x: p.x, z: p.z, rx: p.rx, rz: p.rz, wy: p.wy, bed: p.wy - p.depth,
      cos: Math.cos(p.rot || 0), sin: Math.sin(p.rot || 0),
      avgR: (p.rx + p.rz) * 0.5, wobble: p.wobble || [], phase: p.phase || 0
    };
  });

  var highData = MAP.highlands.map(function (m) {
    return {
      m: m, cos: Math.cos(m.rot || 0), sin: Math.sin(m.rot || 0),
      wobble: m.wobble || [], phase: m.phase || 0
    };
  });

  // ---------- 岛的轮廓 ----------
  function islandD(x, z) {
    var R = MAP.island;
    var dx = x / R.Rx, dz = z / R.Rz;
    var th = Math.atan2(dz, dx);
    var wob = 1;
    for (var i = 0; i < R.wobble.length; i++) {
      var w = R.wobble[i];
      wob += w[0] * Math.sin(w[1] * th + w[2]);
    }
    // 略微硬一点的方形感，让岛的轮廓不是个规整的圆
    var q = Math.pow(Math.pow(Math.abs(dx), 2.35) + Math.pow(Math.abs(dz), 2.35), 1 / 2.35);
    return q / wob;
  }

  // ---------- 台地 / 岩山的形状函数 ----------
  var tmp = { r: 0, s: 0, candidate: 0 };
  function highlandValue(hd, x, z) {
    var m = hd.m;
    var dx = x - m.cx, dz = z - m.cz;
    var lx = dx * hd.cos + dz * hd.sin;
    var lz = -dx * hd.sin + dz * hd.cos;
    var nx = lx / m.rx, nz = lz / m.rz;
    var r = Math.sqrt(nx * nx + nz * nz);
    var th = Math.atan2(nz, nx);
    var wob = 1;
    for (var i = 0; i < hd.wobble.length; i++) {
      var w = hd.wobble[i];
      wob += w[0] * Math.sin(w[1] * th + w[2]);
    }
    r /= wob;
    var s = smoothstep(m.edgeA, m.edgeB, r);
    var top;
    if (m.kind === 'mountain') {
      // 山顶有点皱、有点起伏；台地则基本平
      var n = fbm(x * 0.20 + hd.phase * 3.1, z * 0.20 - hd.phase, 4, 11.3) * 2 - 1;
      var fine = fbm(x * 0.55 + hd.phase, z * 0.55 + 3.0, 2, 5.7) * 2 - 1;
      top = m.top + s * (n * m.ridge + fine * 0.10);
    } else {
      top = m.top + s * m.ridge * (fbm(x * 0.30 + hd.phase, z * 0.30 - hd.phase, 2, 8.1) - 0.5) * 2;
    }
    tmp.r = r; tmp.s = s;
    // 台地/山只在自己脚下起作用：范围之外不参与 max 平滑，
    // 不然“山顶 - 落差”的底座会在岛外铺出一圈奇怪的高台。
    tmp.candidate = s <= 0.0001 ? -1000 : top - (1 - s) * m.drop;
    return tmp;
  }

  // ---------- 一层层叠出高度；同时记下河、湖的“刻痕” ----------
  function evaluate(x, z, wantInfo) {
    var R = MAP.island;
    var d = islandD(x, z);

    // 基础草甸：缓缓起伏，从核心区一直连续铺到远方（没有岛缘落差）
    var und = (fbm(x * 0.062 + 11.0, z * 0.062 + 3.0, 3, 3.3) - 0.5) * 0.62
            + (fbm(x * 0.17 + 1.0, z * 0.17 + 7.0, 2, 9.1) - 0.5) * 0.16;
    var h = 1.58 + und;

    // 外围草甸的起伏：离核心区远一点才慢慢隆起，形成一道道看不见尽头的缓丘，
    // 既不会碰到南边的出流池塘，也能让远处的地形在雾里还有层次。
    var rr = Math.sqrt(x * x + z * z);
    var rollT = smoothstep(42.0, 82.0, rr);
    if (rollT > 0) {
      var roll = fbm(x * 0.024 + 4.2, z * 0.024 + 8.6, 4, 22.3) * 2 - 1;
      var roll2 = fbm(x * 0.071 - 3.0, z * 0.071 + 1.5, 3, 14.8) * 2 - 1;
      h += rollT * (roll * 3.4 + roll2 * 0.7);
    }
    // 更远的丘陵：只是雾中淡青的山影，不用做得很细
    var farT = smoothstep(78.0, 155.0, rr);
    if (farT > 0) {
      var ridge = fbm(x * 0.016 - 9.0, z * 0.016 + 6.0, 4, 33.1) * 2 - 1;
      var bumps = fbm(x * 0.038 + 2.0, z * 0.038 - 7.0, 3, 27.4) - 0.5;
      h += farT * (Math.max(0, ridge + 0.08) * 13.0 + bumps * 3.2);
    }

    // 叠上所有台地和山（max 平滑并集：只会抬高，不会把别处挖低）
    for (var i = 0; i < highData.length; i++) {
      var hv = highlandValue(highData[i], x, z);
      if (hv.candidate > h - 0.6) h = smax(h, hv.candidate, highData[i].m.k);
    }

    // 水刻痕（在浅台地上挖出水道和湖盆）
    var bank = 0;      // 0..1，靠水有多近
    var bankWy = 0;

    for (var c = 0; c < channelSamples.length; c++) {
      var cp = channelSamples[c];
      var dx = x - cp.x, dz = z - cp.z;
      if (dx > cp.r1 || dx < -cp.r1 || dz > cp.r1 || dz < -cp.r1) continue;
      var dist = Math.sqrt(dx * dx + dz * dz);
      if (dist >= cp.r1) continue;
      var sc = smoothstep(cp.r1, cp.r0, dist);
      if (sc > 0.001 && h > cp.bed) h = lerp(h, cp.bed, sc);
      if (sc > bank) { bank = sc; bankWy = cp.wy; }
    }

    for (var p = 0; p < poolData.length; p++) {
      var pd = poolData[p];
      var px = x - pd.x, pz = z - pd.z;
      var lx = px * pd.cos + pz * pd.sin;
      var lz = -px * pd.sin + pz * pd.cos;
      var nx = lx / pd.rx, nz = lz / pd.rz;
      var r = Math.sqrt(nx * nx + nz * nz);
      var th = Math.atan2(nz, nx);
      var wob = 1;
      for (var w = 0; w < pd.wobble.length; w++) {
        wob += pd.wobble[w][0] * Math.sin(pd.wobble[w][1] * th + pd.wobble[w][2]);
      }
      r /= wob;
      var io = (r - 1) * pd.avgR;
      if (io > 1.2) continue;
      var s = smoothstep(0.70, -0.22, io);
      if (s > 0.001 && h > pd.bed) h = lerp(h, pd.bed, s);
      if (s > bank) { bank = s; bankWy = pd.wy; }
    }

    if (wantInfo) {
      return { h: h, d: d, bank: bank, bankWy: bankWy };
    }
    return h;
  }

  S.land = {
    islandD: islandD,
    heightAt: function (x, z) { return evaluate(x, z, false); },
    sample: function (x, z) { return evaluate(x, z, true); },
    channelSamples: channelSamples,
    poolData: poolData
  };
})(window.SW3D);
