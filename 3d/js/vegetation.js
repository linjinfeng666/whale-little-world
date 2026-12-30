/* =========================================================
   vegetation.js —— 植物：彩色云朵树、老橘树、老榕树、松树、灌木、花、草
   参考图最抓眼的是“一大团一大团的暖色树”：橙红、金、柠檬黄、樱粉、翠绿
   一团团压在台地和草甸上。这里的树冠都是几团软乎乎的球拼出来的。
   ========================================================= */
(function (S) {
  'use strict';

  var V = {};
  var C = S.hexToRgb;
  var UP = new THREE.Vector3(0, 1, 0);

  // ---------- 调色盘：[暗, 基色, 亮色, 高光] ----------
  var PAL = {
    orange:  [C('#c94828'), C('#ec6f33'), C('#ff983f'), C('#ffbb5c')],
    red:     [C('#ad2738'), C('#d93a42'), C('#f7594a'), C('#ff8a63')],
    scarlet: [C('#b5303a'), C('#e0483f'), C('#ff6c4d'), C('#ffa070')],
    gold:    [C('#cf8f1f'), C('#edb22a'), C('#ffd044'), C('#ffe77d')],
    lemon:   [C('#d6aa25'), C('#eec93a'), C('#ffe35a'), C('#fff192')],
    pink:    [C('#d47cb0'), C('#ef97c6'), C('#ffb6da'), C('#ffe2f1')],
    rose:    [C('#d86c93'), C('#f494b0'), C('#ffbccd'), C('#ffe4ec')],
    green:   [C('#2c8659'), C('#43a35f'), C('#69c26a'), C('#9bdc82')],
    lime:    [C('#559f46'), C('#78bd52'), C('#9fd562'), C('#c6ea83')],
    mint:    [C('#368f74'), C('#52b084'), C('#78cf9b'), C('#aae7bf')],
    emerald: [C('#1d7860'), C('#2d9372'), C('#4eb589'), C('#82d4a8')],
    teal:    [C('#2b7c78'), C('#3f9c92'), C('#65c0b0'), C('#99e0cf')]
  };

  // ---------- 顶点累加器 ----------
  function Acc() { this.pos = []; this.nor = []; this.col = []; this.uv = []; }
  Acc.prototype.addColored = function (geo, matrix, colorFn) {
    var pos = geo.attributes.position, nor = geo.attributes.normal;
    var nm = new THREE.Matrix3().getNormalMatrix(matrix);
    var v = new THREE.Vector3(), n = new THREE.Vector3();
    for (var i = 0; i < pos.count; i++) {
      var lx = pos.getX(i), ly = pos.getY(i), lz = pos.getZ(i);
      v.set(lx, ly, lz).applyMatrix4(matrix);
      n.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize();
      var c = colorFn(lx, ly, lz, n.x, n.y, n.z, i);
      if (!c) continue;
      this.pos.push(v.x, v.y, v.z); this.nor.push(n.x, n.y, n.z);
      this.col.push(c[0], c[1], c[2]);
      if (geo.attributes.uv && geo.attributes.uv.count) {
        this.uv.push(geo.attributes.uv.getX(i), geo.attributes.uv.getY(i));
      } else this.uv.push(0, 0);
    }
  };
  Acc.prototype.mesh = function (mat, name, cast, receive) {
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.pos), 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(this.nor), 3));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.col), 3));
    if (this.uv.length === this.pos.length / 3 * 2) geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(this.uv), 2));
    geo.computeBoundingSphere();
    var m = new THREE.Mesh(geo, mat);
    m.name = name || '';
    m.castShadow = cast !== false;
    m.receiveShadow = receive !== false;
    return m;
  };

  var _n = S.mulberry32(9911);
  function rnd(a, b) { return a + (b - a) * _n(); }

  // ---------- 基础几何（都转成非索引，方便逐顶点上色） ----------
  function nonIndexed(g) { return g.index ? g.toNonIndexed() : g; }
  var G_BLOB_BIG = nonIndexed(new THREE.IcosahedronGeometry(1, 2));
  var G_BLOB_SMALL = nonIndexed(new THREE.IcosahedronGeometry(1, 1));
  var G_SPHERE = nonIndexed(new THREE.SphereGeometry(1, 10, 8));
  var G_LIMB = nonIndexed(new THREE.CylinderGeometry(0.72, 1, 1, 7, 2));
  var G_CONE = nonIndexed(new THREE.ConeGeometry(1, 1, 8, 2));
  var G_TINY = nonIndexed(new THREE.IcosahedronGeometry(1, 0));

  function compose(px, py, pz, quat, sx, sy, sz) {
    return new THREE.Matrix4().compose(new THREE.Vector3(px, py, pz), quat || new THREE.Quaternion(), new THREE.Vector3(sx, sy, sz));
  }
  function alignQuat(dir) {
    return new THREE.Quaternion().setFromUnitVectors(UP, dir.clone().normalize());
  }

  // ---------- 各个植物部件共用的累加器 ----------
  var accCanopy = {}, accWood = new Acc(), accFruit = new Acc(), accGrass = new Acc(), accFlower = {};
  Object.keys(PAL).forEach(function (k) { accCanopy[k] = new Acc(); });
  Object.keys(PAL).forEach(function (k) { accFlower[k] = new Acc(); });

  var WOOD = { base: C('#8a5a45'), light: C('#b07d5d'), dark: C('#6b4437') };

  // 一段木头：从 p0 到 p1，底半径 r0、顶半径 r1（通过缩放锥形圆柱）
  function addLimb(acc, p0, p1, r0, r1, tone) {
    var a = new THREE.Vector3().fromArray(p0), b = new THREE.Vector3().fromArray(p1);
    var dir = b.clone().sub(a);
    var len = dir.length();
    var q = alignQuat(dir);
    var m = compose((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2, q, r0, len, r0);
    var light = WOOD.light, base = WOOD.base;
    if (tone === 'dark') { light = WOOD.base; base = WOOD.dark; }
    acc.addColored(G_LIMB, m, function (lx, ly) {
      var t = S.clamp(0.5 - ly, 0, 1);   // 局部 y 从 +0.5(顶) 到 -0.5(底)
      return S.mixRgb(S.mixRgb(base, light, 0.35 + 0.5 * t), C('#c99472'), 0.08 + 0.1 * Math.sin(lx * 31.0 + ly * 17.0));
    });
  }

  // 一团树冠
  function addBlob(palName, cx, cy, cz, rx, ry, rz, shade, jitter) {
    var pal = PAL[palName];
    var base, light;
    if (shade === 'light') { base = pal[2]; light = pal[3]; }
    else if (shade === 'dark') { base = pal[0]; light = pal[1]; }
    else { base = pal[1]; light = pal[2]; }
    var j = jitter || 1;
    var q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd(-0.5, 0.5), rnd(0, 6.28), rnd(-0.5, 0.5)));
    var m = compose(cx, cy, cz, q, rx, ry, rz);
    accCanopy[palName].addColored(G_BLOB_BIG, m, function (lx, ly) {
      var t = S.smoothstep(-0.45, 1.0, ly);
      var col = S.mixRgb(base, light, 0.2 + 0.8 * t);
      // 下半球压暗一点，树冠就有体积感
      col = S.scaleRgb(col, (0.88 + 0.17 * t) * j);
      return col;
    });
  }

  function addSmallBlob(acc, color, cx, cy, cz, rx, ry, rz, lightColor, q) {
    var m = compose(cx, cy, cz, q || new THREE.Quaternion(), rx, ry, rz);
    acc.addColored(G_BLOB_SMALL, m, function (lx, ly) {
      var t = S.smoothstep(-0.6, 1.0, ly);
      return S.mixRgb(color, lightColor || color, 0.15 + 0.7 * t);
    });
  }

  // 外围树冠/灌木用的小圆团：球面（约 140 面）比二十面体更圆润，远看和核心区的云朵树更统一
  function addRoundBlob(acc, color, cx, cy, cz, rx, ry, rz, lightColor, q) {
    var m = compose(cx, cy, cz, q || new THREE.Quaternion(), rx, ry, rz);
    acc.addColored(G_SPHERE, m, function (lx, ly) {
      var t = S.smoothstep(-0.6, 1.0, ly);
      return S.mixRgb(color, lightColor || color, 0.15 + 0.72 * t);
    });
  }

  // ---------- 树形 1：圆滚滚的云朵树（最常用） ----------
  function puffTree(x, z, palette, height, opts) {
    opts = opts || {};
    var y0 = opts.y0 !== undefined ? opts.y0 : S.land.heightAt(x, z) - 0.06;
    var H = height;
    var leanA = rnd(0, Math.PI * 2), lean = rnd(0.0, 0.12) * H;
    var lx = Math.cos(leanA) * lean, lz = Math.sin(leanA) * lean;

    // 树干：两大段带点弯
    var r = H * 0.062 + 0.035;
    var p0 = [x, y0, z];
    var p1 = [x + lx * 0.35, y0 + H * 0.34, z + lz * 0.35];
    var p2 = [x + lx * 0.8, y0 + H * 0.62, z + lz * 0.8];
    addLimb(accWood, p0, p1, r * 1.25, r * 0.9);
    addLimb(accWood, p1, p2, r * 0.92, r * 0.6);
    // 两条小枝丫，把树冠撑开
    var branchA = rnd(0, 6.28);
    addLimb(accWood, p1, [p1[0] + Math.cos(branchA) * H * 0.24, p1[1] + H * 0.16, p1[2] + Math.sin(branchA) * H * 0.24], r * 0.5, r * 0.25);
    addLimb(accWood, p1, [p1[0] - Math.cos(branchA + 0.5) * H * 0.2, p1[1] + H * 0.14, p1[2] - Math.sin(branchA + 0.5) * H * 0.2], r * 0.45, r * 0.22);

    // 树冠：一大团主体 + 周围一圈 + 顶上几团
    var cx = x + lx, cy = y0 + H * 0.72, cz = z + lz;
    var R = H * 0.30;
    // 底部深色团垫底
    for (var b = 0; b < 3; b++) {
      var ba = b / 3 * 6.28 + rnd(-0.3, 0.3);
      addBlob(palette, cx + Math.cos(ba) * R * 0.55, cy - R * 0.35 + rnd(-0.06, 0.06) * R, cz + Math.sin(ba) * R * 0.55,
        R * rnd(0.72, 0.9), R * rnd(0.55, 0.68), R * rnd(0.72, 0.9), 'dark', rnd(0.9, 0.98));
    }
    // 中间主体
    addBlob(palette, cx, cy + R * 0.05, cz, R * 1.02, R * 0.88, R * 0.98, 'mid', 1.0);
    // 周围一圈（上浅下深）
    var ringN = 5 + Math.floor(rnd(0, 2));
    for (var i = 0; i < ringN; i++) {
      var a = i / ringN * 6.28 + rnd(-0.28, 0.28);
      var rr = R * rnd(0.74, 0.95);
      var up = (i % 2 === 0) ? rnd(0.12, 0.34) : rnd(-0.12, 0.16);
      var br = R * rnd(0.58, 0.76);
      addBlob(palette, cx + Math.cos(a) * rr, cy + R * up + br * 0.25, cz + Math.sin(a) * rr,
        br * rnd(0.95, 1.12), br * rnd(0.76, 0.9), br * rnd(0.95, 1.12), up > 0.1 ? 'mid' : 'dark', rnd(0.96, 1.04));
    }
    // 顶上的亮团
    var topN = 2 + Math.floor(rnd(0, 2));
    for (var k = 0; k < topN; k++) {
      var ta = rnd(0, 6.28), td = R * rnd(0.1, 0.5);
      var tr = R * rnd(0.48, 0.64);
      addBlob(palette, cx + Math.cos(ta) * td, cy + R * rnd(0.55, 0.82), cz + Math.sin(ta) * td,
        tr * rnd(0.95, 1.1), tr * rnd(0.72, 0.86), tr * rnd(0.95, 1.1), 'light', rnd(0.99, 1.05));
    }
    // 橘子树上挂几个小橘子
    if (opts.fruits && (palette === 'orange' || palette === 'gold' || palette === 'scarlet')) {
      var n = opts.fruits;
      for (var f = 0; f < n; f++) {
        var fa = rnd(0, 6.28), fe = rnd(-0.35, 0.45), fr = R * rnd(1.0, 1.12);
        var fx = cx + Math.cos(fa) * Math.cos(fe) * fr;
        var fy = cy + Math.sin(fe) * fr * 0.85;
        var fz = cz + Math.sin(fa) * Math.cos(fe) * fr;
        var fs = rnd(0.10, 0.155) * (H / 4.0);
        addFruit(fx, fy, fz, fs);
      }
    }
    return { cx: cx, cy: cy, cz: cz, R: R };
  }

  function addFruit(x, y, z, r) {
    var col = C('#ff9a3d'), hi = C('#ffd166');
    var m = compose(x, y, z, new THREE.Quaternion(), r, r, r);
    accFruit.addColored(G_TINY, m, function (lx, ly) {
      return S.mixRgb(col, hi, S.clamp(ly * 0.5 + 0.5, 0, 1) * 0.7);
    });
  }

  // ---------- 树形 2：老橘树（地标，树干粗、树冠大、挂满橘子） ----------
  function oldOrangeTree(x, z) {
    var y0 = S.land.heightAt(x, z) - 0.08;
    var H = 5.6;
    var r = 0.36;
    var pts = [[x, y0, z], [x - 0.22, y0 + 1.0, z + 0.08], [x - 0.05, y0 + 2.0, z - 0.1], [x + 0.25, y0 + 3.0, z - 0.18]];
    addLimb(accWood, pts[0], pts[1], r * 1.5, r * 1.05);
    addLimb(accWood, pts[1], pts[2], r * 1.05, r * 0.82);
    addLimb(accWood, pts[2], pts[3], r * 0.82, r * 0.56);
    // 露在地面的粗树根
    for (var i = 0; i < 5; i++) {
      var a = i / 5 * 6.28 + 0.4;
      addLimb(accWood, [x + Math.cos(a) * 0.15, y0 + 0.45, z + Math.sin(a) * 0.15],
        [x + Math.cos(a) * 1.05, y0 - 0.08, z + Math.sin(a) * 1.0], r * 0.42, r * 0.16, 'dark');
    }
    // 大枝
    var branches = [[-1.7, 3.9, 1.3, 0.62], [1.9, 4.1, 0.7, 0.55], [0.4, 4.4, -1.5, 0.58], [-0.4, 4.5, 1.7, 0.5]];
    branches.forEach(function (b) {
      addLimb(accWood, pts[3], [x + b[0], y0 + b[1], z + b[2]], r * 0.5, r * 0.16);
    });
    var cx = x + 0.15, cy = y0 + 4.55, cz = z - 0.1;
    var R = 2.25;
    // 底层深橘
    for (var b2 = 0; b2 < 6; b2++) {
      var ba = b2 / 6 * 6.28 + 0.3;
      addBlob(b2 % 2 ? 'orange' : 'scarlet', cx + Math.cos(ba) * R * 0.76, cy - R * 0.25 + (b2 % 2) * 0.18, cz + Math.sin(ba) * R * 0.7,
        R * rnd(0.52, 0.66), R * rnd(0.42, 0.52), R * rnd(0.52, 0.66), 'dark', rnd(0.93, 1.0));
    }
    // 中层
    addBlob('orange', cx, cy + 0.1, cz, R * 0.95, R * 0.76, R * 0.9, 'mid', 1.0);
    addBlob('scarlet', cx - R * 0.55, cy + 0.15, cz + R * 0.34, R * 0.62, R * 0.56, R * 0.62, 'mid', 1.0);
    addBlob('orange', cx + R * 0.6, cy + 0.22, cz + R * 0.22, R * 0.64, R * 0.56, R * 0.62, 'mid', 1.02);
    // 上层亮金 / 橙
    for (var t = 0; t < 7; t++) {
      var ta = t / 7 * 6.28 + 0.5, td = R * rnd(0.18, 0.68);
      addBlob(t % 3 === 0 ? 'gold' : (t % 3 === 1 ? 'orange' : 'scarlet'), cx + Math.cos(ta) * td, cy + R * rnd(0.45, 0.78), cz + Math.sin(ta) * td,
        R * rnd(0.42, 0.56), R * rnd(0.36, 0.46), R * rnd(0.42, 0.56), t % 2 ? 'light' : 'mid', rnd(0.98, 1.04));
    }
    // 挂橘子（沿着外层表面撒一圈）
    var rngF = S.mulberry32(717);
    for (var f = 0; f < 30; f++) {
      var fa = rngF() * 6.28, fe = (rngF() - 0.35) * 1.7;
      var fr = R * (0.86 + rngF() * 0.22);
      var fx = cx + Math.cos(fa) * Math.cos(fe) * fr;
      var fy = cy + Math.sin(fe) * fr * 0.82;
      var fz = cz + Math.sin(fa) * Math.cos(fe) * fr;
      addFruit(fx, fy, fz, 0.15 + rngF() * 0.07);
    }
  }

  // ---------- 树形 3：老榕树（后山左肩，伞一样的大绿冠） ----------
  function oldGreenTree(x, z) {
    var y0 = S.land.heightAt(x, z) - 0.1;
    var r = 0.44;
    var pts = [[x, y0, z], [x + 0.35, y0 + 1.1, z + 0.1], [x + 0.2, y0 + 2.1, z - 0.15], [x - 0.25, y0 + 3.3, z - 0.25]];
    addLimb(accWood, pts[0], pts[1], r * 1.65, r * 1.1);
    addLimb(accWood, pts[1], pts[2], r * 1.1, r * 0.86);
    addLimb(accWood, pts[2], pts[3], r * 0.86, r * 0.56);
    for (var i = 0; i < 6; i++) {
      var a = i / 6 * 6.28 + 0.2;
      addLimb(accWood, [x + Math.cos(a) * 0.18, y0 + 0.5, z + Math.sin(a) * 0.18],
        [x + Math.cos(a) * 1.25, y0 - 0.08, z + Math.sin(a) * 1.2], r * 0.45, r * 0.15, 'dark');
    }
    var branches = [[-2.6, 4.3, 0.9, 0.66], [2.4, 4.3, 1.1, 0.62], [0.6, 4.4, -2.2, 0.68], [-0.9, 4.6, 2.4, 0.6], [2.9, 4.9, -0.8, 0.5]];
    branches.forEach(function (b) {
      addLimb(accWood, pts[3], [x + b[0], y0 + b[1], z + b[2]], r * 0.52, r * 0.14);
    });
    var cx = x - 0.1, cy = y0 + 5.1, cz = z - 0.05;
    // 伞状平顶的一层层冠：底层最深，越靠上越亮
    var layers = [
      { y: -0.35, R: 4.35, n: 10, pal: ['green'], size: [0.95, 1.18], shade: 'dark', flat: 0.52 },
      { y: 0.22, R: 4.05, n: 10, pal: ['green', 'mint'], size: [0.86, 1.06], shade: 'mid', flat: 0.5 },
      { y: 0.78, R: 3.4, n: 8, pal: ['green', 'lime'], size: [0.76, 0.94], shade: 'mid', flat: 0.5 },
      { y: 1.32, R: 2.5, n: 7, pal: ['lime', 'green'], size: [0.64, 0.8], shade: 'light', flat: 0.52 }
    ];
    layers.forEach(function (L, li) {
      for (var k = 0; k < L.n; k++) {
        var a = k / L.n * 6.28 + li * 0.7 + rnd(-0.14, 0.14);
        var rr = L.R * rnd(0.82, 1.0);
        var pr = L.pal[Math.floor(rnd(0, L.pal.length))];
        var sr = rnd(L.size[0], L.size[1]);
        addBlob(pr, cx + Math.cos(a) * rr, cy + L.y + rnd(-0.15, 0.15), cz + Math.sin(a) * rr * 0.82,
          sr, sr * L.flat, sr, L.shade, rnd(0.95, 1.04));
      }
    });
    // 冠心填一团
    addBlob('green', cx, cy + 0.5, cz, 2.6, 1.5, 2.4, 'mid', 1.0);
    // 从枝干垂下来的几缕气根
    var rngR = S.mulberry32(441);
    for (var rr2 = 0; rr2 < 6; rr2++) {
      var bx = cx + (rngR() - 0.5) * 6.4, bz = cz + (rngR() - 0.4) * 3.6;
      var top = cy + 0.2, len = 2.3 + rngR() * 1.6;
      addLimb(accWood, [bx, top, bz], [bx + (rngR() - 0.5) * 0.25, top - len, bz + (rngR() - 0.5) * 0.2], 0.05, 0.025, 'dark');
    }
  }

  // ---------- 树形 4：松 / 杉（层层小伞，做后山的高低起伏） ----------
  function pineTree(x, z, palette, height) {
    var y0 = S.land.heightAt(x, z) - 0.08;
    var H = height;
    addLimb(accWood, [x, y0, z], [x, y0 + H * 0.5, z], H * 0.06, H * 0.04);
    var pal = PAL[palette];
    var tiers = 4;
    for (var i = 0; i < tiers; i++) {
      var t = i / (tiers - 1);
      var rad = H * (0.30 - 0.17 * t);
      var th = H * (0.30 - 0.05 * t);
      var cy = y0 + H * (0.32 + 0.5 * t);
      var base = pal[i === 0 ? 0 : 1], light = pal[i === tiers - 1 ? 3 : 2];
      var q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rnd(0, 6.28), 0));
      var m = compose(x, cy, z, q, rad, th, rad);
      var acc = accCanopy[palette];
      acc.addColored(G_CONE, m, function (lx, ly) {
        var u = S.smoothstep(-0.5, 0.5, ly);
        return S.mixRgb(base, light, 0.2 + 0.65 * u);
      });
    }
  }

  // ---------- 树形 4b：外围草甸上的简版云朵树 ----------
  // 核心区外的树离镜头远、又在雾里，用面数少一档的二十面体拼树冠（约 80 面一团），
  // 这样绕着雾边种上一圈，既看得到远处的林带，也不会把渲染压垮。
  function addBlobLow(palName, cx, cy, cz, rx, ry, rz, shade, jitter) {
    var pal = PAL[palName];
    var base, light;
    if (shade === 'light') { base = pal[2]; light = pal[3]; }
    else if (shade === 'dark') { base = pal[0]; light = pal[1]; }
    else { base = pal[1]; light = pal[2]; }
    var j = jitter || 1;
    var q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd(-0.3, 0.3), rnd(0, 6.28), rnd(-0.3, 0.3)));
    var m = compose(cx, cy, cz, q, rx, ry, rz);
    accCanopy[palName].addColored(G_SPHERE, m, function (lx, ly) {
      var t = S.smoothstep(-0.5, 1.0, ly);
      var col = S.mixRgb(base, light, 0.18 + 0.8 * t);
      return S.scaleRgb(col, (0.86 + 0.18 * t) * j);
    });
  }

  function puffTreeLow(x, z, palette, height, opts) {
    opts = opts || {};
    var y0 = opts.y0 !== undefined ? opts.y0 : S.land.heightAt(x, z) - 0.12;
    var H = height;
    var leanA = rnd(0, Math.PI * 2), lean = rnd(0.0, 0.1) * H;
    var lx = Math.cos(leanA) * lean, lz = Math.sin(leanA) * lean;
    var r = H * 0.052 + 0.045;
    var p1 = [x + lx * 0.35, y0 + H * 0.42, z + lz * 0.35];
    var p2 = [x + lx * 0.85, y0 + H * 0.70, z + lz * 0.85];
    addLimb(accWood, [x, y0 - 0.1, z], p1, r * 1.35, r * 0.88);
    addLimb(accWood, p1, p2, r * 0.88, r * 0.5);
    // 两根简化的撑枝
    var ba = rnd(0, 6.28);
    addLimb(accWood, p1, [p1[0] + Math.cos(ba) * H * 0.2, p1[1] + H * 0.14, p1[2] + Math.sin(ba) * H * 0.2], r * 0.5, r * 0.25, 'dark');
    addLimb(accWood, p1, [p1[0] - Math.cos(ba + 0.6) * H * 0.18, p1[1] + H * 0.12, p1[2] - Math.sin(ba + 0.6) * H * 0.18], r * 0.45, r * 0.22, 'dark');

    var cx = x + lx, cy = y0 + H * 0.72, cz = z + lz;
    var R = H * 0.31;
    // 底部深色团
    for (var b = 0; b < 3; b++) {
      var a = b / 3 * 6.28 + rnd(-0.35, 0.35);
      addBlobLow(palette, cx + Math.cos(a) * R * 0.52, cy - R * 0.32 + rnd(-0.05, 0.05) * R, cz + Math.sin(a) * R * 0.52,
        R * rnd(0.72, 0.9), R * rnd(0.54, 0.68), R * rnd(0.72, 0.9), 'dark', rnd(0.9, 0.98));
    }
    // 中间主体
    addBlobLow(palette, cx, cy + R * 0.04, cz, R * 1.02, R * 0.86, R * 0.98, 'mid', 1.0);
    // 周围一圈
    for (var i = 0; i < 4; i++) {
      var ra = i / 4 * 6.28 + rnd(-0.3, 0.3);
      var rr = R * rnd(0.72, 0.92);
      var up = (i % 2 === 0) ? rnd(0.15, 0.34) : rnd(-0.06, 0.15);
      var br = R * rnd(0.55, 0.72);
      addBlobLow(palette, cx + Math.cos(ra) * rr, cy + R * up + br * 0.22, cz + Math.sin(ra) * rr,
        br * 1.05, br * 0.82, br * 1.05, up > 0.1 ? 'mid' : 'dark', rnd(0.96, 1.04));
    }
    // 顶上亮团
    for (var k = 0; k < 2; k++) {
      var ta = rnd(0, 6.28), td = R * rnd(0.08, 0.42), tr = R * rnd(0.46, 0.62);
      addBlobLow(palette, cx + Math.cos(ta) * td, cy + R * rnd(0.52, 0.8), cz + Math.sin(ta) * td,
        tr, tr * rnd(0.72, 0.86), tr, 'light', rnd(0.99, 1.05));
    }
    return { cx: cx, cy: cy, cz: cz, R: R };
  }

  // ---------- 花草 ----------
  function addFlowerBlossom(palette, x, y, z, r) {
    var pal = PAL[palette] || PAL.pink;
    var base = pal[2], hi = pal[3];
    var q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd(-0.4, 0.4), rnd(0, 6.28), rnd(-0.4, 0.4)));
    var m = compose(x, y, z, q, r * rnd(0.9, 1.25), r * rnd(0.55, 0.8), r * rnd(0.9, 1.25));
    accFlower[palette].addColored(G_TINY, m, function (lx, ly) {
      return S.mixRgb(base, hi, S.clamp(ly * 0.5 + 0.5, 0, 1) * 0.8);
    });
  }

  // ---------- 场景摆放 ----------
  V.buildVegetation = function () {
    _n = S.mulberry32(20261230);
    var group = new THREE.Group();
    group.name = 'vegetation';
    var map = S.MAP;

    // === 树：按区域手摆，和控制点对过地形 ===
    // 后山
    oldGreenTree(-8.6, -12.6);
    pineTree(-1.8, -18.4, 'emerald', 4.6);
    pineTree(2.8, -19.2, 'green', 4.0);
    pineTree(8.6, -16.7, 'emerald', 4.3);
    pineTree(-4.6, -17.0, 'teal', 3.6);

    puffTree(-1.2, -13.9, 'gold', 3.7);
    puffTree(4.6, -15.3, 'orange', 4.0, { fruits: 6 });
    puffTree(6.9, -15.8, 'red', 3.6);
    puffTree(-4.8, -15.2, 'scarlet', 3.3);

    // 水源台地边
    puffTree(-4.7, -10.6, 'pink', 3.5);
    puffTree(8.0, -10.2, 'gold', 3.1);
    puffTree(9.4, -16.3, 'orange', 3.4, { fruits: 5 });

    // 左后 · 橘林台地
    puffTree(-19.2, -4.1, 'red', 4.0);
    puffTree(-17.0, -2.4, 'orange', 4.3, { fruits: 8 });
    puffTree(-15.2, -3.9, 'gold', 3.5);
    puffTree(-19.8, -1.9, 'orange', 3.6, { fruits: 6 });
    puffTree(-18.1, -5.2, 'scarlet', 3.6);
    puffTree(-15.2, -2.1, 'orange', 3.0, { fruits: 4 });
    puffTree(-16.7, -1.0, 'gold', 3.1);
    puffTree(-20.9, -3.4, 'green', 3.1);

    // 右后 · 红林台地
    puffTree(18.6, -6.1, 'red', 4.1);
    puffTree(20.8, -4.3, 'orange', 3.8, { fruits: 6 });
    puffTree(16.9, -4.6, 'red', 3.5);
    puffTree(21.0, -6.9, 'scarlet', 3.4);
    puffTree(17.4, -6.2, 'gold', 3.1);
    puffTree(21.4, -3.3, 'lime', 3.0);
    puffTree(18.1, -2.9, 'gold', 3.0);

    // 风车旁
    puffTree(8.35, -11.4, 'gold', 3.0);
    puffTree(13.4, -13.2, 'red', 3.2);
    puffTree(7.6, -13.9, 'scarlet', 3.3);

    // 左前 · 金叶台地
    puffTree(-21.6, 3.2, 'gold', 3.5);
    puffTree(-22.9, 4.9, 'pink', 3.3);
    puffTree(-19.9, 4.7, 'lemon', 3.1);
    puffTree(-21.9, 5.6, 'orange', 3.2, { fruits: 5 });
    puffTree(-20.2, 2.6, 'pink', 2.9);
    puffTree(-23.5, 3.1, 'green', 2.8);

    // 前左 · 樱花台地
    puffTree(-7.4, 9.9, 'pink', 4.0);
    puffTree(-9.2, 10.8, 'pink', 3.5);
    puffTree(-5.9, 11.0, 'rose', 3.4);
    puffTree(-8.6, 8.6, 'pink', 3.2);
    puffTree(-6.0, 8.7, 'rose', 3.0);
    puffTree(-10.2, 9.3, 'green', 2.9);
    puffTree(-4.7, 10.2, 'gold', 2.8);

    // 前右 · 翠绿台地
    puffTree(17.4, 8.4, 'lime', 4.2);
    puffTree(19.6, 8.0, 'green', 3.7);
    puffTree(18.7, 6.0, 'gold', 3.3);
    puffTree(16.4, 6.8, 'lime', 3.1);
    puffTree(20.2, 6.6, 'orange', 3.0, { fruits: 4 });
    puffTree(19.8, 8.9, 'pink', 2.8);

    // 草甸上的散树
    puffTree(11.5, 2.7, 'pink', 2.8);
    puffTree(7.9, 8.0, 'lime', 3.0);
    puffTree(-15.3, 0.3, 'gold', 3.3);
    puffTree(-16.4, 12.4, 'orange', 3.4, { fruits: 6 });
    puffTree(-15.2, 1.5, 'lime', 3.0);
    puffTree(-9.2, -3.0, 'lime', 3.0);
    puffTree(-10.0, 6.9, 'rose', 3.0);
    puffTree(1.4, 11.2, 'lime', 3.1);
    puffTree(15.3, 12.4, 'lime', 3.5);
    puffTree(13.8, 13.5, 'gold', 3.2);
    puffTree(-1.4, 3.0, 'gold', 3.0);
    puffTree(-12.6, 12.9, 'pink', 3.0);
    puffTree(22.4, 1.9, 'rose', 2.8);
    puffTree(4.0, -1.9, 'green', 2.7);

    // 地标老橘树 + 月池小岛上的金叶树
    oldOrangeTree(-6.8, 4.2);
    puffTree(map.landmarks.moonIsland.x, map.landmarks.moonIsland.z, 'lemon', 2.85, { y0: map.landmarks.moonIsland.top - 0.04, fruits: 4 });

    // === 外围草甸的树：绕着核心区走出几片疏疏的林带，让落地后的世界有纵深 ===
    // 都用面数少一档的 puffTreeLow；位置由固定种子在每片林带里散开，避开溪流和池塘。
    // 想扩建新的片区时，往 clusters 里加一片中心/数量/配色就行。
    var rngO = S.mulberry32(20270117);
    var clusters = [
      // [中心x, 中心z, 棵数, 配色, 最矮, 最高, 散布半径]
      [-15.0, -34.5, 4, ['green', 'lime', 'gold', 'orange'], 4.6, 6.2, 5.0],
      [17.5, -33.0, 4, ['emerald', 'teal', 'mint', 'lime'], 4.8, 6.8, 5.2],
      [-34.0, -27.5, 3, ['green', 'orange', 'lime'], 4.8, 6.2, 4.4],
      [34.5, -27.0, 3, ['green', 'red', 'lime', 'gold'], 4.8, 6.4, 4.5],
      [-43.5, -14.0, 4, ['green', 'lime', 'gold', 'mint'], 4.8, 6.4, 5.0],
      [-45.0, 1.5, 3, ['lime', 'green', 'pink', 'mint'], 4.5, 6.0, 4.4],
      [-38.0, 27.5, 3, ['green', 'green', 'lime', 'pink', 'mint'], 4.4, 5.8, 4.6],
      [43.5, -11.5, 4, ['green', 'lime', 'gold', 'orange'], 5.0, 6.8, 5.0],
      [45.0, 3.0, 3, ['green', 'lime', 'pink', 'mint'], 4.6, 6.2, 4.4],
      [40.5, 18.5, 4, ['lime', 'green', 'gold', 'rose'], 4.6, 6.2, 5.2],
      [-22.5, 33.0, 3, ['green', 'pink', 'lemon', 'lime'], 4.2, 5.6, 4.2],
      [31.5, 26.5, 3, ['lime', 'green', 'mint', 'green', 'gold'], 4.3, 5.8, 4.3],
      [-31.0, -35.0, 2, ['teal', 'emerald', 'mint'], 5.2, 6.6, 3.8],
      [32.0, -38.0, 2, ['teal', 'emerald', 'mint'], 5.2, 6.8, 3.8]
    ];
    var outerPlaced = [];
    clusters.forEach(function (cl) {
      var got = 0, tries = 0;
      while (got < cl[2] && tries < 80) {
        tries++;
        var oa = rngO() * 6.2832, orad = Math.sqrt(rngO()) * cl[6];
        var ox = cl[0] + Math.cos(oa) * orad, oz = cl[1] + Math.sin(oa) * orad;
        if (S.land.islandD(ox, oz) < 1.06) continue;             // 不挤进核心区
        var oinfo = S.land.sample(ox, oz);
        if (oinfo.bank > 0.012) continue;                         // 离水边、溪流远一点
        var tooNear = false;
        for (var op = 0; op < outerPlaced.length; op++) {
          if (Math.hypot(outerPlaced[op].x - ox, outerPlaced[op].z - oz) < 3.4) { tooNear = true; break; }
        }
        if (tooNear) continue;
        var opal = cl[3][Math.floor(rngO() * cl[3].length)];
        var oh = cl[4] + rngO() * (cl[5] - cl[4]);
        puffTreeLow(ox, oz, opal, oh, { y0: oinfo.h - 0.16 });
        outerPlaced.push({ x: ox, z: oz });
        got++;
      }
    });
    // 北边远处的几棵松杉：给后山后面再垫一层深绿的林线
    [[-2.2, -35.2, 'emerald', 8.4], [4.8, -36.3, 'green', 7.4], [-8.4, -34.2, 'teal', 6.8], [11.0, -35.0, 'emerald', 7.8], [2.0, -39.5, 'teal', 7.0]].forEach(function (pp) {
      var pinf = S.land.sample(pp[0], pp[1]);
      if (pinf.bank > 0.012) return;
      pineTree(pp[0], pp[1], pp[2], pp[3]);
    });
    // 外围草甸的灌木：低低的绿色小团，三五团挤在一起，只沿着林带外圈点缀；
    // 不做成一颗颗孤零零的彩色球，免得抢核心区的颜色。
    var rngOB = S.mulberry32(8841);
    var outerBushPal = ['green', 'green', 'green', 'lime', 'lime', 'lime', 'mint', 'mint', 'mint', 'green'];
    var obPlaced = [];
    var obTries = 0;
    while (obPlaced.length < 38 && obTries < 1200) {
      obTries++;
      var oba = rngOB() * 6.2832, obr = 36.5 + rngOB() * 15.5;
      var obx = Math.cos(oba) * obr, obz = Math.sin(oba) * obr;
      var obi = S.land.sample(obx, obz);
      if (obi.d < 1.03 || obi.bank > 0.018) continue;   // 留在核心区外、别长到水里
      var obs = 0.46 + rngOB() * 0.44;
      var obn = outerBushPal[Math.floor(rngOB() * outerBushPal.length)];
      var crowded = false;
      for (var oc = 0; oc < obPlaced.length; oc++) {
        if (Math.hypot(obPlaced[oc].x - obx, obPlaced[oc].z - obz) < 3.0) { crowded = true; break; }
      }
      if (crowded) continue;
      var obpal = PAL[obn];
      var qb0 = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rngOB() * 6.28, 0));
      // 主团 + 两团小一点的，互相咬合着长成一丛
      addRoundBlob(accCanopy[obn], obpal[1], obx, obi.h + obs * 0.36, obz, obs * 1.25, obs * 0.86, obs * 1.12, obpal[2], qb0);
      addRoundBlob(accCanopy[obn], obpal[0], obx + obs * 0.72, obi.h + obs * 0.24, obz + obs * 0.12, obs * 0.74, obs * 0.62, obs * 0.72, obpal[1], qb0);
      addRoundBlob(accCanopy[obn], obpal[1], obx - obs * 0.58, obi.h + obs * 0.28, obz + obs * 0.36, obs * 0.82, obs * 0.66, obs * 0.78, obpal[2], qb0);
      obPlaced.push({ x: obx, z: obz });
    }

    // === 灌木：沿着草甸随机点，避开水面、路和房子 ===
    var rng = S.mulberry32(3377);
    var bushPal = ['green', 'lime', 'mint', 'green', 'lime', 'gold', 'pink', 'orange', 'rose'];
    var bushes = [];
    var tries = 0;
    function nearReserved(x, z, pad) {
      var lm = map.landmarks;
      if (Math.hypot(x - lm.cottage.x, z - lm.cottage.z) < 3.0 + pad) return true;
      if (Math.hypot(x - lm.stoneCircle.x, z - lm.stoneCircle.z) < lm.stoneCircle.r + 0.4) return true;
      if (Math.hypot(x - lm.whale.x, z - lm.whale.z) < 1.6 + pad) return true;
      if (Math.hypot(x - lm.windmill.x, z - lm.windmill.z) < 2.4) return true;
      // 小路附近让一让
      for (var p = 0; p < map.paths.length; p++) {
        var pts = S.sampleCurve(map.paths[p].pts, 0.7);
        for (var k = 0; k < pts.length; k++) {
          if (Math.hypot(x - pts[k][0], z - pts[k][1]) < 0.95 + pad) return true;
        }
      }
      // 桥头也避开
      for (var b = 0; b < map.bridges.length; b++) {
        var br = map.bridges[b];
        if (Math.hypot(x - br.x, z - br.z) < br.length * 0.5 + 0.8) return true;
      }
      return false;
    }
    while (bushes.length < 78 && tries < 4000) {
      tries++;
      var bx = (rng() * 2 - 1) * 26.5, bz = (rng() * 2 - 1) * 21.0;
      var info = S.land.sample(bx, bz);
      if (info.d > 0.84 || info.bank > 0.03 || info.h < 1.35) continue;
      var ny = (S.land.heightAt(bx + 0.3, bz) - S.land.heightAt(bx - 0.3, bz)) / 0.6;
      if (Math.abs(ny) > 0.55) continue;
      if (nearReserved(bx, bz, 0.3)) continue;
      var ok = true;
      // 贴着台地边缘/树脚/水边长最自然：偏好在台地边上
      if (bushes.some(function (b) { return Math.hypot(b.x - bx, b.z - bz) < 1.1; })) ok = false;
      if (!ok) continue;
      var h = info.h;
      var pal = bushPal[Math.floor(rng() * bushPal.length)];
      // 绿灌木居多，彩色的偶尔点缀
      if (rng() < 0.45) pal = ['green', 'lime', 'mint'][Math.floor(rng() * 3)];
      var s = 0.42 + rng() * 0.46;
      bushes.push({ x: bx, z: bz, pal: pal, s: s });
    }
    // 几处指定灌木：小屋、池塘、长椅旁
    [[5.2, 3.55, 'rose', 0.62], [10.9, 4.25, 'green', 0.66], [11.9, 1.55, 'lime', 0.52], [6.5, 7.9, 'pink', 0.45],
     [-14.2, 1.1, 'lime', 0.6], [-9.3, 3.3, 'mint', 0.56], [-5.1, 12.3, 'rose', 0.6], [-9.0, 11.5, 'pink', 0.46],
     [15.0, 5.0, 'gold', 0.55], [12.0, 6.9, 'lime', 0.5], [10.5, -10.9, 'gold', 0.55], [7.0, -4.2, 'lime', 0.52],
     [3.9, 4.4, 'mint', 0.5]].forEach(function (b) {
      // 指定的位置若恰好在水里就跳过
      var inf = S.land.sample(b[0], b[1]);
      if (inf.bank > 0.2 || inf.h < 1.3) return;
      bushes.push({ x: b[0], z: b[1], pal: b[2], s: b[3] });
    });
    bushes.forEach(function (b) {
      var y = S.land.heightAt(b.x, b.z) + b.s * 0.5;
      var pal = PAL[b.pal];
      // 每丛灌木：主团 + 1~2 小团
      addSmallBlob(accCanopy[b.pal], pal[1], b.x, y, b.z, b.s * 1.15, b.s * 0.86, b.s * 1.12, pal[2]);
      if ((b.x * 13 + b.z * 7) % 2 > 1) {
        addSmallBlob(accCanopy[b.pal], pal[2], b.x + b.s * 0.6, y - b.s * 0.1, b.z + b.s * 0.2, b.s * 0.7, b.s * 0.6, b.s * 0.7, pal[3]);
      }
    });

    // === 草丛：小小的叶片簇，铺在空地上 ===
    var grassPal = [C('#6db757'), C('#87cb5f'), C('#a6d96a'), C('#5da85b')];
    var gcount = 0; tries = 0;
    while (gcount < 300 && tries < 3000) {
      tries++;
      var gx = (rng() * 2 - 1) * 26.0, gz = (rng() * 2 - 1) * 20.5;
      var gi = S.land.sample(gx, gz);
      if (gi.d > 0.84 || gi.bank > 0.05 || gi.h < 1.3) continue;
      if (nearReserved(gx, gz, -0.2)) continue;
      var baseCol = grassPal[Math.floor(rng() * grassPal.length)], tipCol = grassPal[Math.floor(rng() * grassPal.length)];
      var blades = 3 + Math.floor(rng() * 3);
      for (var bl = 0; bl < blades; bl++) {
        var ba = rng() * 6.28, bh = 0.22 + rng() * 0.3, lean = 0.18 + rng() * 0.28;
        var qb = new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd(-0.3, 0.3) + Math.cos(ba) * lean, rng() * 6, Math.sin(ba) * lean * 0.6));
        var m = compose(gx + Math.cos(ba) * 0.09, gi.h + bh * 0.5 - 0.02, gz + Math.sin(ba) * 0.09, qb, 0.05 + rng() * 0.025, bh, 0.05 + rng() * 0.025);
        accGrass.addColored(G_CONE, m, (function (bcol, tcol, bh2) {
          return function (lx, ly) {
            var tt = S.clamp(ly + 0.5, 0, 1);
            return S.mixRgb(bcol, tcol, tt);
          };
        })(baseCol, tipCol, bh));
      }
      gcount++;
    }

    // === 花：一簇一簇的小花点 + 几朵近看才有的小花 ===
    var flowerPals = ['pink', 'rose', 'lemon', 'gold', 'scarlet', 'orange', 'pink', 'lemon'];
    var patches = [
      [5.0, 4.4, 1.2], [4.2, 4.9, 0.8], [10.6, 2.2, 1.0], [11.6, 4.8, 0.8], [6.6, 8.6, 1.3], [2.6, 9.8, 1.2],
      [-1.2, 7.0, 1.3], [-2.8, 6.4, 0.8], [-6.6, 11.6, 1.2], [-10.4, 12.0, 0.9], [-4.1, 8.0, 1.0],
      [13.4, 1.7, 0.7], [14.2, 2.8, 0.6], [-15.9, 6.0, 1.0], [-9.2, 5.3, 1.2], [-13.6, 8.6, 0.8],
      [8.9, -3.6, 1.1], [6.0, 0.2, 0.9], [1.6, -3.3, 0.9], [-0.9, 5.4, 1.0], [16.0, 4.0, 0.8],
      [-11.9, -5.8, 0.7], [4.9, 12.0, 1.2], [-6.2, 15.0, 1.0], [11.2, 10.8, 0.8], [19.4, 10.6, 1.0]
    ];
    patches.forEach(function (pt, pi) {
      var pal = flowerPals[pi % flowerPals.length];
      var n = 7 + Math.floor(rng() * 10);
      for (var i = 0; i < n; i++) {
        var a = rng() * 6.28, r = Math.sqrt(rng()) * pt[2];
        var fx = pt[0] + Math.cos(a) * r, fz = pt[1] + Math.sin(a) * r;
        var inf = S.land.sample(fx, fz);
        if (inf.bank > 0.12 || inf.d > 0.86 || inf.h < 1.3) continue;
        var usePal = rng() < 0.25 ? flowerPals[Math.floor(rng() * flowerPals.length)] : pal;
        addFlowerBlossom(usePal, fx, inf.h + 0.11 + rng() * 0.12, fz, 0.075 + rng() * 0.055);
      }
    });
    // 近景的手捧花：小屋前、看板娘脚边、长椅旁
    var heroSpots = [[5.55, 4.65, 'pink'], [6.8, 4.35, 'rose'], [5.9, 4.55, 'lemon'], [7.0, 4.6, 'pink'], [9.8, 4.4, 'lemon'], [10.8, 3.9, 'pink'],
      [5.2, 5.65, 'rose'], [5.0, 5.3, 'lemon'], [6.85, 8.4, 'pink'], [7.0, 8.65, 'lemon'], [2.0, 8.8, 'rose'], [1.7, 8.55, 'pink'],
      [-8.9, 10.5, 'rose'], [-9.3, 10.9, 'pink'], [-8.2, 11.45, 'pink']];
    heroSpots.forEach(function (s) {
      var inf = S.land.sample(s[0], s[1]);
      if (inf.bank > 0.15) return;
      addFlowerBlossom(s[2], s[0], inf.h + 0.28, s[1], 0.13);
      for (var k = 0; k < 2; k++) {
        addFlowerBlossom(s[2], s[0] + (rng() - 0.5) * 0.35, inf.h + 0.19 + rng() * 0.1, s[1] + (rng() - 0.5) * 0.35, 0.09);
      }
      // 两片叶子
      var m = compose(s[0] + 0.12, inf.h + 0.1, s[1] + 0.05, new THREE.Quaternion().setFromEuler(new THREE.Euler(0.4, rng() * 3, 0.7)), 0.16, 0.04, 0.09);
      accGrass.addColored(G_TINY, m, function () { return C('#6db757'); });
    });

    // === 莲池：浮叶、荷花、香蒲 ===
    var rngL = S.mulberry32(812);
    var pond = map.pools[2];
    var accPad = new Acc();
    var padGeo = nonIndexed(new THREE.CircleGeometry(1, 12, 0.35, Math.PI * 2 - 0.7));
    var pads = [[-12.45, 2.15, 0.36], [-11.25, 3.15, 0.31], [-12.0, 3.35, 0.28], [-10.85, 2.2, 0.26], [-12.25, 2.75, 0.22], [-13.05, 2.65, 0.24]];
    pads.forEach(function (pd, idx) {
      var col = idx % 2 ? C('#5bb46a') : C('#6cc274'), hi = C('#9adf86');
      var q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, rngL() * 6.28));
      var m = compose(pd[0], pond.wy + 0.03 + idx * 0.001, pd[1], q, pd[2], pd[2], 1);
      accPad.addColored(padGeo, m, function (lx, ly, lz, nx, ny, nz) {
        return S.mixRgb(col, hi, S.clamp(Math.abs(lx) * 2.5 + idx * 0.08, 0, 1) * 0.5 + 0.15);
      });
    });
    // 两朵荷花（几片粉花瓣围起来）
    [[-12.2, 2.85, 0.18], [-11.45, 2.55, 0.15]].forEach(function (lo, li) {
      var pal = PAL.pink;
      for (var p = 0; p < 6; p++) {
        var a = p / 6 * 6.28 + li;
        var q = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.cos(a) * 0.55, a, Math.sin(a) * 0.55));
        var m = compose(lo[0] + Math.cos(a) * lo[2] * 0.55, pond.wy + 0.10, lo[1] + Math.sin(a) * lo[2] * 0.55, q, lo[2] * 0.95, lo[2] * 0.34, lo[2] * 0.5);
        accFlower.pink.addColored(G_BLOB_SMALL, m, function (lx, ly) {
          return S.mixRgb(pal[1], pal[3], S.clamp(ly * 0.5 + 0.6, 0, 1));
        });
      }
      // 黄色花心
      var mc = compose(lo[0], pond.wy + 0.14, lo[1], new THREE.Quaternion(), lo[2] * 0.36, lo[2] * 0.3, lo[2] * 0.36);
      accFlower.lemon.addColored(G_TINY, mc, function () { return C('#ffe066'); });
    });
    // 镜湖靠岸的几片浮叶
    [[-0.9, -8.2, 0.26], [-0.3, -7.95, 0.22], [5.35, -8.25, 0.25]].forEach(function (pd, idx) {
      var q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, idx * 1.3));
      var m = compose(pd[0], 2.75 + 0.025, pd[1], q, pd[2], pd[2], 1);
      accPad.addColored(padGeo, m, function (lx, ly) { return S.mixRgb(C('#5bb46a'), C('#9adf86'), S.clamp(Math.abs(lx) * 2.0, 0, 1) * 0.5); });
    });

    // 香蒲 / 水边细草：绕着莲池边一圈
    var reeds = [];
    for (var rI = 0; rI < 20; rI++) {
      var ra = rI / 20 * 6.28 + 0.4 + rngL() * 0.2;
      var rr0 = 0.94 + rngL() * 0.1;
      var rx0 = pond.x + Math.cos(ra) * pond.rx * rr0 * 0.98;
      var rz0 = pond.z + Math.sin(ra) * pond.rz * rr0 * 0.98;
      var rh = S.land.heightAt(rx0, rz0);
      // 只留岸上那几根（水里太深的地方不摆）
      if (rh > pond.wy - 0.05 && rh < pond.wy + 0.55 && (rI % 3 !== 0)) reeds.push([rx0, rz0, rh]);
    }
    reeds.forEach(function (rd) {
      var hgt = 0.55 + rngL() * 0.45;
      addLimb(accWood, [rd[0], rd[2] - 0.03, rd[1]], [rd[0] + (rngL() - 0.5) * 0.16, rd[2] + hgt, rd[1] + (rngL() - 0.5) * 0.16], 0.028, 0.018);
      // 棕色蒲棒
      var tx = rd[0] + (rngL() - 0.5) * 0.08, tz = rd[1] + (rngL() - 0.5) * 0.08;
      var mc = compose(tx, rd[2] + hgt - 0.06, tz, new THREE.Quaternion(), 0.055, 0.17, 0.055);
      accFruit.addColored(G_LIMB, mc, function () { return C('#8b5a3c'); });
    });

    // === 把所有累加器变成真正的网格 ===
    var leafMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    var woodMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    Object.keys(accCanopy).forEach(function (k) {
      if (!accCanopy[k].pos.length) return;
      group.add(accCanopy[k].mesh(leafMat, 'canopy:' + k, true, false));
    });
    Object.keys(accFlower).forEach(function (k) {
      if (!accFlower[k].pos.length) return;
      group.add(accFlower[k].mesh(leafMat, 'flower:' + k, false, false));
    });
    if (accWood.pos.length) group.add(accWood.mesh(woodMat, 'wood', true, true));
    if (accFruit.pos.length) group.add(accFruit.mesh(woodMat, 'fruits', true, false));
    if (accGrass.pos.length) group.add(accGrass.mesh(leafMat, 'grass', false, false));
    if (accPad.pos.length) {
      var padMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
      group.add(accPad.mesh(padMat, 'lilypads', false, false));
    }

    V.group = group;
    return group;
  };

  S.Vegetation = V;
})(window.SW3D);
