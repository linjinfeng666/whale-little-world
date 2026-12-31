/* =========================================================
   structures.js —— 人做过的东西
   沙土小路、三座小木桥、小屋、风车、红信箱、圆形石台、月池小岛、长椅、烟囱的烟。
   参考图的法阵神殿换成了鲸鱼女仆的暖色日常：红陶屋顶、奶白墙、木栅栏。
   ========================================================= */
(function (S) {
  'use strict';

  var B = {};
  var C = S.hexToRgb;
  var PI = Math.PI;

  // ---------- 几何小工具 ----------
  function nonIdx(g) { return g.index ? g.toNonIndexed() : g; }
  var G_BOX = nonIdx(new THREE.BoxGeometry(1, 1, 1));
  var G_CYL = nonIdx(new THREE.CylinderGeometry(1, 1, 1, 12, 1));
  var G_CYL8 = nonIdx(new THREE.CylinderGeometry(1, 1, 1, 8, 1));
  var G_CONE = nonIdx(new THREE.ConeGeometry(1, 1, 14, 1));
  var G_SPHERE = nonIdx(new THREE.SphereGeometry(1, 14, 10));
  var G_ICO = nonIdx(new THREE.IcosahedronGeometry(1, 1));
  var G_TORUS = nonIdx(new THREE.TorusGeometry(1, 0.16, 8, 26));
  var G_ICO_TINY = nonIdx(new THREE.IcosahedronGeometry(1, 0));

  function Acc() { this.pos = []; this.nor = []; this.col = []; }
  Acc.prototype.addColored = function (geo, matrix, colorFn) {
    // 带索引的几何体直接按顶点顺序拼会连错三角形，先展开成非索引
    if (geo.index) geo = geo.toNonIndexed();
    var pos = geo.attributes.position, nor = geo.attributes.normal;
    var nm = new THREE.Matrix3().getNormalMatrix(matrix);
    var v = new THREE.Vector3(), n = new THREE.Vector3();
    for (var i = 0; i < pos.count; i++) {
      var lx = pos.getX(i), ly = pos.getY(i), lz = pos.getZ(i);
      v.set(lx, ly, lz).applyMatrix4(matrix);
      n.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize();
      var c = typeof colorFn === 'function' ? colorFn(lx, ly, lz, n.x, n.y, n.z, v.x, v.y, v.z) : colorFn;
      this.pos.push(v.x, v.y, v.z); this.nor.push(n.x, n.y, n.z); this.col.push(c[0], c[1], c[2]);
    }
  };
  Acc.prototype.mesh = function (mat, name, cast, receive) {
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.pos), 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(this.nor), 3));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.col), 3));
    geo.computeBoundingSphere();
    var m = new THREE.Mesh(geo, mat);
    m.name = name || ''; m.castShadow = cast !== false; m.receiveShadow = receive !== false;
    return m;
  };

  function mat(px, py, pz, rx, ry, rz, sx, sy, sz) {
    var q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx || 0, ry || 0, rz || 0));
    return new THREE.Matrix4().compose(new THREE.Vector3(px, py, pz), q, new THREE.Vector3(sx === undefined ? 1 : sx, sy === undefined ? 1 : sy, sz === undefined ? 1 : sz));
  }
  function mul(a, b) { return a.clone().multiply(b); }
  function shade(col, f) { return [col[0] * f, col[1] * f, col[2] * f]; }
  function mix(a, b, t) { return S.mixRgb(a, b, t); }

  // 固定颜色，带一点点上下渐变
  function solid(col, lo, hi, hiCol) {
    return function (lx, ly) {
      var t = S.clamp(ly * 0.5 + 0.5, 0, 1);
      return mix(shade(col, lo || 0.92), hiCol || col, (hi === undefined ? 0.25 : hi) * t);
    };
  }

  // =========================================================
  //  沙土小路
  // =========================================================
  function buildPaths(material) {
    var rng = S.mulberry32(4455);
    var group = new THREE.Group(); group.name = 'paths';
    S.MAP.paths.forEach(function (p) {
      var pts = S.sampleCurve(p.pts, 0.26);
      var n = pts.length;
      var pos = [], col = [], idx = [];
      for (var k = 0; k < n; k++) {
        var a = pts[Math.max(0, k - 1)], b = pts[Math.min(n - 1, k + 1)];
        var tx = b[0] - a[0], tz = b[1] - a[1]; var tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
        var nx = tz, nz = -tx;
        var t = k / (n - 1);
        // 两头收窄，中间宽一点，边缘略微不规整
        var endTaper = 0.78 + 0.22 * Math.min(1, Math.sin(Math.min(1, t * 1.05) * Math.PI) * 2.4);
        // 路也跟着放大 1.6 倍：4.2 的鱼鱼走在原来的小细路上会像走钢丝
        var hw = p.width * 0.5 * 1.6 * endTaper * (0.9 + 0.16 * S.noise2(k * 0.33 + 3.1, p.x || 1.7, 4.2));
        for (var side = 0; side < 2; side++) {
          var sgn = side === 0 ? 1 : -1;
          var px = pts[k][0] + nx * hw * sgn, pz = pts[k][1] + nz * hw * sgn;
          var py = S.land.heightAt(px, pz) + 0.04 + (side === 0 ? 0.004 : 0);
          pos.push(px, py, pz);
          // 中间亮、边缘暖、带一点小石子似的不均匀
          var n1 = S.fbm(px * 0.8, pz * 0.8, 2, 19.0);
          var n2 = S.noise2(px * 2.6, pz * 2.6, 3.3);
          var baseC = mix(C('#ead0a4'), C('#f3ddb9'), S.smoothstep(0.35, 0.7, n1));
          baseC = mix(baseC, C('#dcb98c'), S.smoothstep(0.55, 0.85, n2) * 0.45);
          var edgeC = mix(baseC, C('#cf9f7b'), 0.28 + 0.12 * (1 - endTaper));
          col.push.apply(col, side === 0 ? baseC : edgeC);
        }
        if (k < n - 1) {
          var v = k * 2;
          idx.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
        }
      }
      var geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
      geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(col), 3));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      var m = new THREE.Mesh(geo, material);
      m.receiveShadow = true; m.name = 'path:' + p.name;
      group.add(m);
    });
    return group;
  }

  // =========================================================
  //  小木桥
  // =========================================================
  // 看板娘放大到 4.2 之后，桥也按 2.2 倍重做：桥面宽 4.4（四座能走的桥），木板、纵梁、立柱、扶手全部加粗加高。
  // 桥底离地的拱高和 walk.js 里的 BRIDGE_ARCH 必须是同一个数。
  var BRIDGE_SCALE = 2.2;
  var BRIDGE_ARCH = 0.30;
  function buildBridge(b, acc) {
    var L = b.length, W = b.width;
    var small = !!b.decorative;                 // 月池小桥：只做装饰，按 2.2 倍造型但仍是小桥
    var vs = small ? 0.62 : 1;                  // 竖向/板厚用的比例（装饰小桥原本就小一号）
    var cosr = Math.cos(b.rot), sinr = Math.sin(b.rot);
    // 两端落点的地形高度
    var e0 = S.land.heightAt(b.x - cosr * L * 0.5, b.z - sinr * L * 0.5);
    var e1 = S.land.heightAt(b.x + cosr * L * 0.5, b.z + sinr * L * 0.5);
    var yA = e0 + 0.09, yB = e1 + 0.09;
    if (b.name === '月池小桥') { yA = e0 + 0.07; yB = S.MAP.landmarks.moonIsland.top - 0.015; }
    var root = mat(b.x, 0, b.z, 0, -b.rot, 0, 1, 1, 1);
    function deckY(tLocal) { return S.lerp(yA, yB, tLocal) + BRIDGE_ARCH * Math.sin(PI * tLocal); }   // tLocal 0..1 沿桥长
    var woodA = C('#c18c60'), woodB = C('#a97450'), woodC = C('#d5a474');
    var rng = S.mulberry32(300 + Math.round(b.x * 17) + Math.round(b.z * 3));

    // 桥面板：板宽 0.40、厚 0.12、板间留一道细缝
    var pitch = 0.43 * (small ? 0.72 : 1);
    var planks = Math.max(3, Math.round(L / pitch));
    for (var i = 0; i < planks; i++) {
      var t = (i + 0.5) / planks;
      var lx = (t - 0.5) * L;
      var y = deckY(t);
      var tilt = Math.atan2((deckY(Math.min(1, t + 0.06)) - deckY(Math.max(0, t - 0.06))), (Math.min(1, t + 0.06) - Math.max(0, t - 0.06)) * L);
      var col = [woodA, woodB, woodC][i % 3];
      var m = mul(root, mat(lx, y, 0, 0, (rng() - 0.5) * 0.03, tilt, 0.40 * (small ? 0.5 : 1), 0.12 * vs, W * (0.965 + 0.05 * rng())));
      acc.addColored(G_BOX, m, function (lx2, ly2, lz2, nx, ny, nz) {
        var c = colorRamp(col, ly2);
        // 木纹：沿板长方向几道浅深
        var g = 0.93 + 0.09 * Math.sin(lx2 * 6.0 + Math.sin(lz2 * 5.0 + lx2 * 11.0));
        return shade(c, g);
      });
    }
    // 三根纵梁（桥板下面：两边各一根，中间再加一根托住宽桥面）
    var segs = 6;
    for (var s = 0; s < segs; s++) {
      var t0 = s / segs, t1 = (s + 1) / segs;
      var xm = (t0 + t1 - 1) * L * 0.5, ym = (deckY(t0) + deckY(t1)) / 2 - 0.115 * vs;
      var ang = Math.atan2(deckY(t1) - deckY(t0), (t1 - t0) * L);
      var len = Math.hypot((t1 - t0) * L, deckY(t1) - deckY(t0)) + 0.02;
      [-1, 0, 1].forEach(function (side) {
        var m = mul(root, mat(xm, ym, side * W * 0.31, 0, 0, ang, len, 0.22 * vs, 0.18 * vs));
        acc.addColored(G_BOX, m, shade(C('#8b5c44'), 0.95));
      });
    }
    // 栏杆：两侧立柱 + 扶手
    var postH = 2.2 * (small ? 0.62 : 1);
    var postsN = Math.max(2, Math.round(L / (1.55)) + 1);
    [-1, 1].forEach(function (side) {
      var zz = side * W * 0.465;
      var prev = null;
      for (var p = 0; p < postsN; p++) {
        var tp = p / (postsN - 1);
        var xp = (tp - 0.5) * (L - 0.30);
        var topY = deckY(tp) + 0.06;
        var ph = postH;
        var mp = mul(root, mat(xp, topY + ph * 0.5, zz, 0, 0, 0, 0.155 * (small ? 0.62 : 1), ph, 0.155 * (small ? 0.62 : 1)));
        acc.addColored(G_CYL8, mp, function (lx, ly) { return mix(C('#a8704c'), C('#d19c6f'), S.clamp(ly + 0.5, 0, 1) * 0.6); });
        // 柱顶小圆帽
        var capm = mul(root, mat(xp, topY + ph + 0.07, zz, 0, 0, 0, 0.20 * (small ? 0.62 : 1), 0.15 * (small ? 0.62 : 1), 0.20 * (small ? 0.62 : 1)));
        acc.addColored(G_SPHERE, capm, shade(C('#e0b382'), 1.0));
        if (prev) {
          // 扶手
          var my = (prev.y + topY) / 2 + ph - 0.42 * (small ? 0.62 : 1);
          var mx2 = (prev.x + xp) / 2;
          var ml = Math.hypot(xp - prev.x, topY - prev.y);
          var rz = Math.atan2(topY - prev.y, xp - prev.x);
          var mr = mul(root, mat(mx2, my, zz, 0, 0, rz, ml + 0.05, 0.15 * (small ? 0.62 : 1), 0.14 * (small ? 0.62 : 1)));
          acc.addColored(G_BOX, mr, function (lx, ly) { return mix(C('#bb855c'), C('#e4b787'), S.clamp(ly + 0.5, 0, 1) * 0.55 + 0.15); });
          // 下横档（靠近脚边），让栏杆不显得空
          var my2 = (prev.y + topY) / 2 + ph * 0.38;
          var mr2 = mul(root, mat(mx2, my2, zz, 0, 0, rz, ml + 0.03, 0.085 * (small ? 0.62 : 1), 0.085 * (small ? 0.62 : 1)));
          acc.addColored(G_BOX, mr2, function (lx, ly) { return mix(C('#a97450'), C('#cfa071'), S.clamp(ly + 0.5, 0, 1) * 0.5 + 0.2); });
        }
        prev = { x: xp, y: topY };
      }
    });
    // 两端的斜撑木墩：把桥头稳稳压在两岸的土里（不挡桥面，只在桥板下）
    [-1, 1].forEach(function (side) {
      var xe = side * (L * 0.5 - 0.22);
      var ye = deckY(side < 0 ? 0.05 : 0.95) - 0.02;
      [-1, 1].forEach(function (zzs) {
        var m = mul(root, mat(xe, ye - 0.32 * vs, zzs * W * 0.33, 0, 0, 0, 0.26 * vs, 0.62 * vs, 0.26 * vs));
        acc.addColored(G_BOX, m, shade(C('#7d533f'), 0.95));
      });
    });
    return { yA: yA, yB: yB };
  }

  function colorRamp(col, ly) {
    return shade(col, 0.92 + 0.16 * S.clamp(ly * 0.5 + 0.5, 0, 1));
  }

  // =========================================================
  //  圆形石台（陆地上的） & 月池小岛
  // =========================================================
  var STONE = {
    light: C('#eee4f3'), pale: C('#ddd2ec'), mid: C('#c2b4e2'), deep: C('#a698d0'),
    side: C('#9c90c2'), sideDark: C('#8378ac'), gold: C('#ffd873'), warm: C('#fff2dc')
  };

  function addStoneRing(acc, cx, topY, cz, rIn, rOut, col, thetaStart, thetaLen, yOff, segs) {
    var geo = new THREE.RingGeometry(rIn, rOut, segs || 48, 1, thetaStart || 0, thetaLen || PI * 2);
    var m = mat(cx, topY + (yOff || 0), cz, -PI / 2, 0, 0, 1, 1, 1);
    acc.addColored(geo, m, function (lx, ly, lz) {
      var rr = Math.sqrt(lx * lx + ly * ly);
      var n = S.noise2(lx * 1.7 + 3.0, ly * 1.7 + 7.0, 2.2);
      return mix(col, STONE.light, S.smoothstep(0.45, 0.9, n) * 0.25);
    });
  }

  function buildStonePlaza(acc, glow) {
    var sc = S.MAP.landmarks.stoneCircle;
    var topY = sc.top;
    // 侧面基座（略微收分，像一块打磨过的圆石台）
    var baseGeo = nonIdx(new THREE.CylinderGeometry(sc.r, sc.r + 0.13, 0.26, 48, 2));
    acc.addColored(baseGeo, mat(sc.x, topY - 0.19, sc.z, 0, 0, 0, 1, 1, 1), function (lx, ly) {
      var sideC = mix(STONE.sideDark, STONE.side, S.clamp(ly / 0.26 + 0.5, 0, 1));
      var n = S.noise2(lx * 2.2 + 1.0, ly * 4.0 + lx * 0.4, 8.1);
      return shade(sideC, 0.9 + 0.18 * n);
    });
    // 顶面外圈柔和的边（各层拉开一点高度，避免贴得太近打架）
    addStoneRing(acc, sc.x, topY, sc.z, sc.r - 0.22, sc.r + 0.02, STONE.light, 0, PI * 2, 0.012, 56);
    addStoneRing(acc, sc.x, topY, sc.z, sc.r - 0.44, sc.r - 0.24, STONE.mid, 0, PI * 2, 0.02, 56);
    // 顶面主体：淡紫底
    addStoneRing(acc, sc.x, topY, sc.z, 0.0, sc.r - 0.42, STONE.pale, 0, PI * 2, 0.016, 56);
    // 十二瓣放射纹
    for (var i = 0; i < 12; i++) {
      var a0 = i / 12 * PI * 2;
      addStoneRing(acc, sc.x, topY, sc.z, 1.18, sc.r - 0.48, i % 2 ? STONE.light : STONE.mid, a0, PI / 12, 0.03 + (i % 2) * 0.007, 12);
    }
    // 内圈 + 中心花心
    addStoneRing(acc, sc.x, topY, sc.z, 0.92, 1.2, STONE.light, 0, PI * 2, 0.047, 48);
    addStoneRing(acc, sc.x, topY, sc.z, 0.0, 0.94, STONE.mid, 0, PI * 2, 0.054, 40);
    for (var k = 0; k < 8; k++) {
      addStoneRing(acc, sc.x, topY, sc.z, 0.36, 0.86, k % 2 ? STONE.light : STONE.pale, k / 8 * PI * 2, PI / 8, 0.072, 8);
    }
    // 中心金色小太阳
    addStoneRing(acc, sc.x, topY, sc.z, 0.0, 0.34, STONE.gold, 0, PI * 2, 0.102, 24);
    addStoneRing(acc, sc.x, topY, sc.z, 0.16, 0.24, C('#fff0b0'), 0, PI * 2, 0.12, 20);

    // 残存的几根矮石柱（只做装饰，暗示这里以前有点故事）
    var pillars = [[0.5, -1.0, 0.95, 0.12], [73, 0.95, 0.55, -0.1], [148, 0.8, 0.75, 0.08], [210, 0.55, 0.42, 0.16]];
    pillars.forEach(function (p, idx) {
      var a = p[0] * PI / 180;
      var rr = sc.r - 0.3;
      var px = sc.x + Math.cos(a) * rr, pz = sc.z + Math.sin(a) * rr;
      if (idx === 0) { // 东侧入口，不摆柱子挡路
        return;
      }
      var m = mat(px, topY + p[2] / 2 + 0.02, pz, p[3], a * 1.7, 0.06, p[1], p[2], p[1]);
      acc.addColored(G_CYL8, m, function (lx, ly) {
        var c = mix(STONE.side, STONE.mid, S.clamp(ly + 0.5, 0, 1));
        return shade(c, 0.93 + 0.12 * S.noise2(lx * 5, ly * 7, 3.7));
      });
      // 柱顶小残块
      var m2 = mat(px + 0.02, topY + p[2] + 0.06, pz, p[3] + 0.2, a * 1.7, 0.2, p[1] * 1.15, 0.12, p[1] * 1.15);
      acc.addColored(G_BOX, m2, STONE.light);
    });
  }

  function buildMoonIsland(acc) {
    var mi = S.MAP.landmarks.moonIsland;
    var MS = mi.r / 1.42;                        // 月池小岛放大后的比例（花纹、树池、土面一起放大）
    var topBase = mi.top - 0.055;               // 石台基座顶面，比花纹低一截
    var h = topBase - 0.96;                     // 从水底一直砌到水面之上
    var baseGeo = nonIdx(new THREE.CylinderGeometry(mi.r, mi.r + 0.1 * MS, h, 40, 3));
    acc.addColored(baseGeo, mat(mi.x, topBase - h / 2, mi.z, 0, 0, 0, 1, 1, 1), function (lx, ly) {
      var c = mix(STONE.sideDark, STONE.side, S.clamp(ly / h + 0.5, 0, 1));
      // 水线附近加一点湿湿的暗色
      return shade(c, 0.86 + 0.16 * S.clamp(ly / h + 0.5, 0, 1));
    });
    addStoneRing(acc, mi.x, mi.top, mi.z, mi.r - 0.24 * MS, mi.r + 0.015, STONE.light, 0, PI * 2, 0.012, 44);
    addStoneRing(acc, mi.x, mi.top, mi.z, mi.r - 0.5 * MS, mi.r - 0.26 * MS, STONE.mid, 0, PI * 2, 0.022, 44);
    addStoneRing(acc, mi.x, mi.top, mi.z, 0.72 * MS, mi.r - 0.52 * MS, STONE.pale, 0, PI * 2, 0.018, 40);
    for (var i = 0; i < 10; i++) {
      addStoneRing(acc, mi.x, mi.top, mi.z, 0.72 * MS, mi.r - 0.55 * MS, i % 2 ? STONE.light : STONE.mid, i / 10 * PI * 2, PI / 10, 0.032 + (i % 2) * 0.008, 10);
    }
    // 树池：一圈暖土 + 石头边
    addStoneRing(acc, mi.x, mi.top, mi.z, 0.46 * MS, 0.72 * MS, STONE.light, 0, PI * 2, 0.058 * MS, 28);
    var soil = new THREE.CylinderGeometry(0.47 * MS, 0.47 * MS, 0.045 * MS, 24);
    acc.addColored(nonIdx(soil), mat(mi.x, mi.top + 0.047 * MS, mi.z, 0, 0, 0, 1, 1, 1), function (lx, ly, lz) {
      return mix(C('#8a5a3c'), C('#6e4630'), S.noise2(lx * 8, lz * 8, 2.0));
    });
  }

  // =========================================================
  //  小屋
  // =========================================================
  function buildCottage(acc, glow, group) {
    var lm = S.MAP.landmarks.cottage;
    var y0 = S.land.heightAt(lm.x, lm.z) - 0.05;
    // 整栋小屋放大 2.2 倍：所有部件都挂在 root 上，一道缩放全部跟上（门、窗、烟囱、花箱都同步）
    var root = mat(lm.x, y0, lm.z, 0, lm.rot, 0, 2.2, 2.2, 2.2);
    var W = 3.3, D = 2.5, wallH = 1.78, plinthH = 0.34;
    var wallTop = plinthH + wallH;
    var ridgeY = wallTop + 1.18;
    var cream = C('#fff0d6'), creamLo = C('#efd8b8'), creamHi = C('#fff9ea');

    function wallColor(lx, ly, lz, nx, ny, nz) {
      var t = S.clamp(ly + 0.5, 0, 1);
      var c = mix(creamLo, cream, S.smoothstep(0.0, 0.5, t));
      c = mix(c, creamHi, S.smoothstep(0.6, 1.0, t) * 0.5);
      return shade(c, 0.96 + 0.05 * S.noise2(lx * 6 + lz * 4, ly * 5, 3.1));
    }

    // 地基石台
    var plinthGeo = nonIdx(new THREE.BoxGeometry(W + 0.34, plinthH, D + 0.34));
    acc.addColored(plinthGeo, mul(root, mat(0, plinthH / 2 - 0.05, 0)), function (lx, ly, lz) {
      var c = mix(C('#b7a493'), C('#e0d1bf'), S.clamp(ly + 0.5, 0, 1));
      return shade(c, 0.9 + 0.16 * S.noise2(lx * 6, lz * 3 + ly, 4.4));
    });
    // 墙体
    acc.addColored(G_BOX, mul(root, mat(0, plinthH + wallH / 2, 0, 0, 0, 0, W, wallH, D)), function (lx, ly, lz, nx, ny, nz) {
      // 局部坐标被缩放过：把 ly 还原成世界比例，颜色只按高度变化
      var t = S.clamp(ly + 0.5, 0, 1);
      var c = mix(creamLo, cream, S.smoothstep(0.0, 0.55, t));
      c = mix(c, creamHi, S.smoothstep(0.65, 1.0, t) * 0.45);
      return shade(c, 0.96 + 0.05 * S.noise2(lx * 4 + lz * 9, ly * 3, 3.1));
    });
    // 山墙三角：屋脊沿 X 方向，所以三角山墙在左右两侧（x = ±W/2），底边沿 z 从 -D/2 到 D/2。
    // 旧版误把 D/2 当成宽、又把山墙放在前后墙面上，结果三角从屋脊戳出前坡，正面看是一块灰三角——这次一并修掉。
    function gable(xSide) {
      var gx = xSide * W / 2;
      var p0 = [gx, wallTop, -D / 2], p1 = [gx, wallTop, D / 2], p2 = [gx, ridgeY - 0.02, 0];
      var v0 = new THREE.Vector3().fromArray(p0).applyMatrix4(root);
      var v1 = new THREE.Vector3().fromArray(p1).applyMatrix4(root);
      var v2 = new THREE.Vector3().fromArray(p2).applyMatrix4(root);
      // 反面也铺一层，省得双面材质
      [ [v0, v1, v2], [v1, v0, v2] ].forEach(function (tri) {
        var n = new THREE.Vector3().subVectors(tri[1], tri[0]).cross(new THREE.Vector3().subVectors(tri[2], tri[0])).normalize();
        tri.forEach(function (v) { acc.pos.push(v.x, v.y, v.z); acc.nor.push(n.x, n.y, n.z); acc.col.push(cream[0] * 0.97, cream[1] * 0.97, cream[2] * 0.97); });
      });
    }
    gable(1); gable(-1);

    // 木梁：四角立柱 + 腰线 + 斜撑（正面的木筋）
    var woodD = C('#8f5f47'), woodL = C('#b9805d');
    function beam(matrix, colFn) { acc.addColored(G_BOX, mul(root, matrix), colFn || function (lx, ly) { return mix(woodD, woodL, S.clamp(lx + ly + 0.5, 0, 1) * 0.5); }); }
    [-1, 1].forEach(function (sx) {
      [-1, 1].forEach(function (sz) {
        beam(mat(sx * W / 2, plinthH + wallH / 2, sz * D / 2, 0, 0, 0, 0.12, wallH, 0.12));
      });
    });
    // 正面腰线 & 上沿横梁
    beam(mat(0, plinthH + wallH - 0.12, D / 2 + 0.012, 0, 0, 0, W, 0.1, 0.07));
    beam(mat(0, plinthH + 0.1, D / 2 + 0.012, 0, 0, 0, W, 0.1, 0.07));
    // 正面斜撑
    beam(mat(-1.2, plinthH + wallH - 0.72, D / 2 + 0.02, 0, 0, 0.62, 0.085, 0.9, 0.06));
    beam(mat(1.2, plinthH + wallH - 0.72, D / 2 + 0.02, 0, 0, -0.62, 0.085, 0.9, 0.06));
    // 两侧小木筋
    [-1, 1].forEach(function (sx) {
      acc.addColored(G_BOX, mul(root, mat(sx * (W / 2 + 0.012), plinthH + wallH / 2, 0, 0, 0, 0, 0.07, 0.09, D)), woodD);
    });

    // 屋顶：两片红陶斜板
    var overhangX = 0.34, overhangZ = 0.34;
    var eaveZ = D / 2 + overhangZ, eaveY = wallTop + 0.02;
    var rise = ridgeY + 0.06 - eaveY;
    var slopeLen = Math.hypot(eaveZ, rise);
    var tilt = Math.atan2(rise, eaveZ);
    var roofW = W + overhangX * 2;
    var roofColA = C('#e67e5e'), roofColB = C('#f29973'), roofColD = C('#c55f4b');
    [1, -1].forEach(function (sz) {
      var m = mul(root, mat(0, eaveY + rise / 2 + 0.02, sz * eaveZ / 2, sz * tilt, 0, 0, roofW, 0.095, slopeLen));
      acc.addColored(G_BOX, m, function (lx, ly, lz) {
        // 顺着坡向的瓦垄 + 横向的瓦片节
        var u = lx; // -0.5..0.5
        var v = lz; // -0.5..0.5
        var ridgeC = 0.5 + 0.5 * Math.sin(u * 7.0 * PI * 2 + 1.3);
        var rows = 0.5 + 0.5 * Math.sin(v * 9.0 * PI * 2 + sinSafe(lx * 13.0));
        var c = mix(roofColD, roofColA, 0.35 + 0.5 * ridgeC);
        c = mix(c, roofColB, S.smoothstep(0.55, 0.92, rows) * 0.38);
        // 顶面亮、下缘暗
        return shade(c, 0.86 + 0.24 * S.clamp(ly + 0.5, 0, 1) + 0.12 * S.clamp(v + 0.5, 0, 1));
      });
    });
    // 屋脊圆木
    var ridgeGeo = nonIdx(new THREE.CylinderGeometry(0.095, 0.095, roofW + 0.06, 8, 1));
    acc.addColored(ridgeGeo, mul(root, mat(0, ridgeY + 0.085, 0, 0, 0, PI / 2, 1, 1, 1)), function (lx, ly) {
      return mix(C('#b95844'), C('#ea8f6c'), S.clamp(ly + 0.5, 0, 1) * 0.7 + 0.1);
    });

    // 烟囱（放在屋顶后侧，红砖色）
    var chX = 0.92, chZ = -0.42;
    var chBaseY = ridgeY - 0.55, chTopY = ridgeY + 0.7;
    acc.addColored(G_BOX, mul(root, mat(chX, (chBaseY + chTopY) / 2, chZ, 0, 0.06, 0, 0.44, chTopY - chBaseY, 0.44)), function (lx, ly, lz) {
      var c = mix(C('#a95b4c'), C('#d9876b'), S.clamp(ly + 0.5, 0, 1) * 0.5 + 0.22);
      // 砖缝
      var row = Math.floor((ly + 0.5) * 5.0);
      var band = S.smoothstep(0.42, 0.5, Math.abs((ly + 0.5) * 5.0 - Math.floor((ly + 0.5) * 5.0) - 0.5));
      return shade(c, 0.86 + 0.15 * band);
    });
    acc.addColored(G_BOX, mul(root, mat(chX, chTopY + 0.04, chZ, 0, 0.06, 0, 0.56, 0.1, 0.56)), C('#b76654'));
    acc.addColored(G_BOX, mul(root, mat(chX, chTopY + 0.1, chZ, 0, 0.06, 0, 0.34, 0.05, 0.34)), C('#59434f'));

    // 门（青绿色小拱门）
    var doorX = -0.42, doorW = 0.74, doorH = 1.42;
    function archShape(w, h) {
      var r = w / 2;
      var sh = new THREE.Shape();
      sh.moveTo(-w / 2, 0); sh.lineTo(w / 2, 0); sh.lineTo(w / 2, h - r);
      sh.absarc(0, h - r, r, 0, PI, false);
      sh.lineTo(-w / 2, 0);
      return new THREE.ShapeGeometry(sh, 18);
    }
    // 门框
    acc.addColored(nonIdx(archShape(doorW + 0.16, doorH + 0.09)), mul(root, mat(doorX, plinthH + 0.02, D / 2 + 0.012)), C('#e5c49a'));
    // 门扇
    acc.addColored(nonIdx(archShape(doorW, doorH)), mul(root, mat(doorX, plinthH + 0.06, D / 2 + 0.02)), function (lx, ly) {
      var c = mix(C('#23605e'), C('#3a8a80'), S.clamp(ly / doorH, 0, 1) * 0.7 + 0.12);
      // 竖向拼板
      var plank = 0.5 + 0.5 * Math.sin(lx * 28.0);
      return shade(c, 0.93 + 0.08 * plank);
    });
    // 门上的小圆窗（暖光）
    var gw = new THREE.Mesh(nonIdx(new THREE.CircleGeometry(0.125, 16)), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffe389'), fog: false }));
    gw.applyMatrix4(mul(root, mat(doorX, plinthH + 0.06 + doorH - 0.44, D / 2 + 0.026)));
    group.add(gw);
    // 门把手
    acc.addColored(G_SPHERE, mul(root, mat(doorX + 0.23, plinthH + 0.68, D / 2 + 0.055, 0, 0, 0, 0.05, 0.05, 0.035)), C('#ffd873'));
    // 门口石阶
    acc.addColored(G_BOX, mul(root, mat(doorX, plinthH * 0.5 - 0.06, D / 2 + 0.42, 0, 0, 0, 1.0, 0.12, 0.52)), function (lx, ly, lz) {
      return mix(C('#b9a999'), C('#ded2c0'), S.clamp(ly + 0.5, 0, 1));
    });

    // 正面圆窗（门右边）+ 窗台花箱
    var winX = 0.66, winY = plinthH + 1.02, winR = 0.345;
    var winZ = D / 2 + 0.014;
    acc.addColored(nonIdx(new THREE.CylinderGeometry(winR + 0.075, winR + 0.075, 0.05, 26)), mul(root, mat(winX, winY, winZ, PI / 2, 0, 0)), function (lx, ly, lz, nx, ny, nz) {
      return mix(C('#b57750'), C('#e7b98a'), S.clamp(nz + ly + 0.5, 0, 1) * 0.5 + 0.2);
    });
    var gw2 = new THREE.Mesh(nonIdx(new THREE.CircleGeometry(winR, 26)), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffe48a'), fog: false }));
    gw2.applyMatrix4(mul(root, mat(winX, winY, winZ + 0.028)));
    group.add(gw2);
    // 窗格十字
    acc.addColored(G_BOX, mul(root, mat(winX, winY, winZ + 0.035, 0, 0, 0, winR * 2, 0.045, 0.035)), C('#a3694a'));
    acc.addColored(G_BOX, mul(root, mat(winX, winY, winZ + 0.035, 0, 0, PI / 2, 0.045, winR * 2, 0.035)), C('#a3694a'));
    // 窗台花箱
    acc.addColored(G_BOX, mul(root, mat(winX, winY - winR - 0.15, D / 2 + 0.15, 0, 0, 0, 0.98, 0.16, 0.22)), function (lx, ly) {
      return mix(C('#9a6748'), C('#c58f63'), S.clamp(ly + 0.5, 0, 1));
    });
    // 花箱里的花：粉、玫红、黄、绿叶
    var rngFl = S.mulberry32(771);
    var flCols = [C('#ff9ec7'), C('#ff7ea8'), C('#ffe36b'), C('#ffd1e3')];
    for (var f = 0; f < 9; f++) {
      var fx = winX - 0.4 + f * 0.1 + (rngFl() - 0.5) * 0.04;
      var fz = D / 2 + 0.15 + (rngFl() - 0.5) * 0.1;
      var fm = mul(root, mat(fx, winY - winR - 0.02 + rngFl() * 0.08, fz, 0, 0, 0, 0.085, 0.075, 0.085));
      acc.addColored(G_ICO_TINY, fm, flCols[f % flCols.length]);
      var lm2 = mul(root, mat(fx + 0.03, winY - winR - 0.07, fz + 0.02, 0.5, rngFl() * 3, 0.4, 0.08, 0.03, 0.05));
      acc.addColored(G_ICO_TINY, lm2, C('#5ba85c'));
    }

    // 两侧小圆窗
    [-1, 1].forEach(function (sx) {
      var wx = sx * (W / 2 + 0.012);
      var wgeo = nonIdx(new THREE.CylinderGeometry(0.26, 0.26, 0.045, 20));
      acc.addColored(wgeo, mul(root, mat(wx, plinthH + 1.08, 0.1, 0, 0, PI / 2)), C('#a3694a'));
      var gsw = new THREE.Mesh(nonIdx(new THREE.CircleGeometry(0.205, 20)), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffe48a'), fog: false }));
      gsw.applyMatrix4(mul(root, mat(wx + sx * 0.027, plinthH + 1.08, 0.1, 0, sx * PI / 2, 0)));
      group.add(gsw);
    });

    // 屋顶前坡上的圆窗（嵌在红瓦里的小阁楼窗，正对镜头）
    var winRoofZ = 0.62;
    var winRoofY = ridgeY + 0.1 - (winRoofZ / eaveZ) * rise;
    var winRot = tilt - PI / 2;
    var wr = mul(root, mat(0, winRoofY + 0.03, winRoofZ + 0.02, winRot, 0, 0));
    var rw = new THREE.Mesh(nonIdx(new THREE.CircleGeometry(0.235, 24)), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffe389'), fog: false }));
    rw.applyMatrix4(wr);
    group.add(rw);
    acc.addColored(nonIdx(new THREE.TorusGeometry(0.265, 0.06, 8, 24)), mul(mul(root, mat(0, winRoofY + 0.035, winRoofZ + 0.024, winRot, 0, 0)), mat(0, 0, 0, 0, 0, 0, 1, 1, 1)), function (lx, ly) {
      return mix(C('#b3734f'), C('#f0c796'), S.clamp(ly + 0.5, 0, 1));
    });
    acc.addColored(G_BOX, mul(wr, mat(0, 0, 0.04, 0, 0, 0, 0.44, 0.04, 0.03)), C('#9f6547'));
    acc.addColored(G_BOX, mul(wr, mat(0, 0, 0.04, 0, 0, 0, 0.04, 0.44, 0.03)), C('#9f6547'));

    // 门口挂的小灯笼（暖黄光）
    var lampG = new THREE.SphereGeometry(0.095, 12, 8);
    var lm3 = new THREE.Mesh(nonIdx(lampG), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffe08a'), fog: false }));
    lm3.applyMatrix4(mul(root, mat(0.2, plinthH + 1.42, D / 2 + 0.1)));
    group.add(lm3);
    acc.addColored(G_BOX, mul(root, mat(0.2, plinthH + 1.52, D / 2 + 0.06, 0, 0, -0.5, 0.03, 0.24, 0.03)), C('#6c5148'));
    acc.addColored(G_BOX, mul(root, mat(0.2, plinthH + 1.6, D / 2 + 0.03, 0, 0, 0, 0.06, 0.12, 0.06)), C('#6c5148'));

    // 烟囱顶在世界里的坐标（给烟用）
    var chimneyTop = new THREE.Vector3(0, chTopY + 0.12, 0).applyMatrix4(root).applyMatrix4(new THREE.Matrix4());  // 占位，下面修正
    chimneyTop = new THREE.Vector3(chX, chTopY + 0.12, chZ).applyMatrix4(root);
    B._chimneyTop = chimneyTop;

    return root;
  }
  function sinSafe(v) { return Math.sin(v); }

  // =========================================================
  //  风车
  // =========================================================
  function buildWindmill(acc, glow, group) {
    var lm = S.MAP.landmarks.windmill;
    var y0 = S.land.heightAt(lm.x, lm.z) - 0.08;
    // 风车整体放大 2.2 倍（塔身、走廊、门窗、帽顶都在 root 上）；帆是独立 Group，另外按同一比例放大
    var root = mat(lm.x, y0, lm.z, 0, lm.rot, 0, 2.2, 2.2, 2.2);
    var wallA = C('#fff0d4'), wallB = C('#efd7b5'), wallC = C('#fff9ea');

    // 石基
    acc.addColored(nonIdx(new THREE.CylinderGeometry(1.38, 1.52, 0.42, 18, 1)), mul(root, mat(0, 0.12, 0)), function (lx, ly, lz) {
      var c = mix(C('#a99bbd'), C('#d8cde4'), S.clamp(ly * 2.4 + 0.5, 0, 1));
      return shade(c, 0.9 + 0.14 * S.noise2(lx * 4 + lz * 3, ly * 8, 3.3));
    });
    // 塔身：奶白上细下粗的圆塔
    var th = 3.35, rB = 1.22, rT = 0.82, baseY = 0.3;
    acc.addColored(nonIdx(new THREE.CylinderGeometry(rT, rB, th, 18, 5)), mul(root, mat(0, baseY + th / 2, 0)), function (lx, ly, lz) {
      var t = S.clamp(ly + 0.5, 0, 1);
      var ang = Math.atan2(lz, lx);
      var c = mix(wallB, wallA, 0.35 + 0.55 * t);
      c = mix(c, wallC, S.smoothstep(0.5, 0.95, t) * 0.35);
      // 暖阳从左边来，右侧稍微暗一点
      c = shade(c, 0.9 + 0.12 * Math.cos(ang + 0.8));
      c = shade(c, 0.95 + 0.07 * Math.sin(ang * 14.0 + t * 5.0));
      return c;
    });
    // 腰线木圈
    [0.95, 2.3].forEach(function (yy) {
      var rr = S.lerp(rB, rT, (yy - baseY) / th) + 0.035;
      acc.addColored(nonIdx(new THREE.CylinderGeometry(rr, rr, 0.11, 18, 1, true)), mul(root, mat(0, yy, 0)), function (lx, ly) { return mix(C('#a16d4d'), C('#d09c6d'), S.clamp(ly + 0.5, 0, 1)); });
    });
    // 一圈小回廊（在 2.3 高处）
    var gy = 2.3;
    acc.addColored(nonIdx(new THREE.CylinderGeometry(1.22, 1.22, 0.09, 20, 1)), mul(root, mat(0, gy + 0.06, 0)), function (lx, ly, lz) {
      return mix(C('#b47e57'), C('#dfae7e'), S.clamp(ly + 0.5, 0, 1));
    });
    for (var i = 0; i < 12; i++) {
      var a = i / 12 * PI * 2;
      var px = Math.cos(a) * 1.16, pz = Math.sin(a) * 1.16;
      acc.addColored(G_CYL8, mul(root, mat(px, gy + 0.32, pz, 0, 0, 0, 0.035, 0.5, 0.035)), C('#c79265'));
    }
    // 回廊栏杆
    acc.addColored(nonIdx(new THREE.TorusGeometry(1.16, 0.045, 6, 26)), mul(root, mat(0, gy + 0.55, 0, PI / 2, 0, 0)), C('#d8a577'));

    // 塔顶的珊瑚色锥形帽
    var roofBase = baseY + th;
    acc.addColored(nonIdx(new THREE.ConeGeometry(1.08, 1.2, 18, 3)), mul(root, mat(0, roofBase + 0.58, 0)), function (lx, ly, lz) {
      var ang = Math.atan2(lz, lx);
      var t = S.clamp(ly + 0.5, 0, 1);
      var c = mix(C('#c55e4e'), C('#ec8b6b'), 0.3 + 0.55 * t);
      c = mix(c, C('#ffb38d'), S.smoothstep(0.55, 0.95, t) * 0.35);
      // 一片片锥面
      c = shade(c, 0.9 + 0.12 * Math.abs(Math.sin(ang * 9.0)));
      return c;
    });
    // 屋檐小圆环 + 金色顶珠
    acc.addColored(nonIdx(new THREE.CylinderGeometry(1.12, 1.12, 0.09, 20, 1)), mul(root, mat(0, roofBase + 0.01, 0)), C('#b95b4c'));
    acc.addColored(G_SPHERE, mul(root, mat(0, roofBase + 1.24, 0, 0, 0, 0, 0.13, 0.13, 0.13)), C('#ffd873'));

    // 门（朝前）
    var doorShape = arch(0.6, 1.12);
    acc.addColored(doorShape, mul(root, mat(0, baseY + 0.15, 1.13)), function (lx, ly) {
      return mix(C('#6b4a3a'), C('#a5704c'), S.clamp(ly / 1.1, 0, 1) * 0.5 + 0.2);
    });
    // 门上方小窗 + 中段小窗（暖光）
    function addWin(y, z, r) {
      var g = new THREE.Mesh(nonIdx(new THREE.CircleGeometry(r, 18)), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffe48a'), fog: false }));
      g.applyMatrix4(mul(root, mat(0, y, z + 0.02)));
      group.add(g);
      var ring = new THREE.TorusGeometry(r + 0.045, 0.05, 6, 20);
      acc.addColored(nonIdx(ring), mul(root, mat(0, y, z + 0.03)), C('#b47c55'));
    }
    var zAtDoor = Math.sqrt(Math.max(0.01, rB * rB - 0.0)) - 0.01;
    addWin(baseY + 1.55, S.lerp(rB, rT, (baseY + 1.55 - baseY) / th) + 0.005, 0.17);
    addWin(baseY + 2.55, S.lerp(rB, rT, (baseY + 2.55 - baseY) / th) + 0.005, 0.14);

    // ---------- 会转的帆 ----------
    var hubY = roofBase + 0.02, hubZ = 1.02;
    var hubGeo = nonIdx(new THREE.CylinderGeometry(0.17, 0.19, 0.42, 12, 1));
    acc.addColored(hubGeo, mul(root, mat(0, hubY, hubZ, PI / 2, 0, 0)), C('#8a5a44'));
    // 风车轴心（小轮轴穿出来）
    var shaft = new THREE.Group();
    var rootT = new THREE.Matrix4().compose(new THREE.Vector3(lm.x, y0, lm.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, lm.rot, 0)), new THREE.Vector3(1, 1, 1));
    shaft.position.set(0, hubY, hubZ + 0.24);
    var sailRoot = mat(lm.x, y0, lm.z, 0, lm.rot, 0, 1, 1, 1).multiply(mat(0, hubY, hubZ + 0.25));
    // 轴：在这个局部坐标系里绕 Z 转
    // 为了转动方便，轴心用独立 Group——但我们的累加器是烘焙世界坐标的，没法转；
    // 所以帆单独放进一个 Group，用局部坐标搭建。
    var sails = new THREE.Group();
    sails.matrixAutoUpdate = true;
    sails.position.copy(new THREE.Vector3(0, hubY, hubZ + 0.25).applyMatrix4(root));
    sails.quaternion.setFromEuler(new THREE.Euler(0, lm.rot, 0));
    // 局部帆几何（Y 向上盘旋）
    var sailAcc = new Acc();
    var woodA = C('#8f5e44'), woodB = C('#b47c58'), clothA = C('#fff4dd'), clothB = C('#f2dfc1'), clothHi = C('#fffaf0');
    for (var k = 0; k < 4; k++) {
      var rot = mat(0, 0, 0, 0, 0, k * PI / 2);
      // 主杆（从轴心伸出去）
      sailAcc.addColored(G_BOX, mul(rot, mat(0, 1.55, 0, 0, 0, 0, 0.09, 3.05, 0.075)), function (lx, ly) { return mix(woodA, woodB, S.clamp(ly + 0.5, 0, 1)); });
      // 帆布：偏在杆子的一侧
      sailAcc.addColored(G_BOX, mul(rot, mat(0.3, 1.93, -0.012, 0, 0, 0, 0.52, 2.12, 0.032)), function (lx, ly) {
        var t = S.clamp(ly + 0.5, 0, 1);
        var c = mix(clothB, clothA, 0.35 + 0.6 * t);
        return mix(c, clothHi, S.clamp(lx + 0.5, 0, 1) * 0.3 + 0.05);
      });
      // 帆骨架：横条
      for (var r = 0; r < 6; r++) {
        var yy = 0.9 + r * 0.42;
        sailAcc.addColored(G_BOX, mul(rot, mat(0.3, yy, 0.012, 0, 0, 0, 0.62, 0.055, 0.052)), woodB);
      }
      // 外缘木条
      sailAcc.addColored(G_BOX, mul(rot, mat(0.585, 1.93, 0.0, 0, 0, 0, 0.06, 2.2, 0.06)), woodA);
      // 根部连接的小斜撑
      sailAcc.addColored(G_BOX, mul(rot, mat(0.14, 0.62, 0.02, 0, 0, -0.55, 0.055, 0.56, 0.05)), woodA);
    }
    // 帆中心的轴帽
    sailAcc.addColored(nonIdx(new THREE.CylinderGeometry(0.2, 0.2, 0.24, 12, 1)), mat(0, 0, 0.02, PI / 2, 0, 0, 1, 1, 1), function (lx, ly) { return mix(C('#7a4d3d'), C('#b87d57'), S.clamp(ly + 0.5, 0, 1)); });
    sailAcc.addColored(G_SPHERE, mat(0, 0, 0.17, 0, 0, 0, 0.1, 0.1, 0.09), C('#ffd873'));
    var sailMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    var sailsMesh = sailAcc.mesh(sailMat, 'windmillSails', true, true);
    sailsMesh.scale.set(2.2, 2.2, 2.2);
    sails.add(sailsMesh);
    group.add(sails);
    B._sails = sails;

    return root;
  }

  // 拱形 Shape（返回非索引几何，带法线可选）
  function arch(w, h) {
    var r = w / 2;
    var sh = new THREE.Shape();
    sh.moveTo(-w / 2, 0); sh.lineTo(w / 2, 0); sh.lineTo(w / 2, h - r);
    sh.absarc(0, h - r, r, 0, PI, false);
    sh.lineTo(-w / 2, 0);
    var g = new THREE.ShapeGeometry(sh, 14);
    if (g.index) g = g.toNonIndexed();
    g.computeVertexNormals();
    return g;
  }

  // =========================================================
  //  红信箱、长椅
  // =========================================================
  function buildMailbox(acc) {
    var lm = S.MAP.landmarks.mailbox;
    var y0 = S.land.heightAt(lm.x, lm.z) - 0.03;
    var root = mat(lm.x, y0, lm.z, 0, lm.rot, 0, 2.2, 2.2, 2.2);
    // 木桩
    acc.addColored(G_BOX, mul(root, mat(0, 0.48, 0, 0, 0, 0.03, 0.12, 0.96, 0.12)), function (lx, ly) { return mix(C('#7a4f3e'), C('#b17d5a'), S.clamp(ly + 0.5, 0, 1)); });
    // 红色箱体
    var red = C('#e9534a'), redHi = C('#ff8374'), redLo = C('#b93b3e');
    acc.addColored(G_BOX, mul(root, mat(0, 1.12, 0.04, 0, 0, 0, 0.52, 0.34, 0.68)), function (lx, ly) {
      var t = S.clamp(ly + 0.5, 0, 1);
      return mix(redLo, mix(red, redHi, t * 0.55), 0.35 + 0.65 * t);
    });
    // 圆顶
    var topGeo = nonIdx(new THREE.CylinderGeometry(0.26, 0.26, 0.68, 14, 1, false, 0, PI));
    acc.addColored(topGeo, mul(root, mat(0, 1.29, 0.04, PI / 2, 0, PI / 2)), function (lx, ly, lz, nx, ny, nz) {
      return mix(red, redHi, S.clamp(ny * 0.5 + 0.5, 0, 1) * 0.6 + 0.1);
    });
    // 投信口
    acc.addColored(G_BOX, mul(root, mat(-0.14, 1.16, 0.385, 0, 0, 0, 0.24, 0.035, 0.02)), C('#5e3330'));
    // 小黄旗
    acc.addColored(G_CYL8, mul(root, mat(0.19, 1.24, 0.37, 0, 0, 0, 0.016, 0.36, 0.016)), C('#f5c04d'));
    acc.addColored(G_BOX, mul(root, mat(0.3, 1.36, 0.37, 0, 0, 0, 0.16, 0.11, 0.025)), C('#ffd75e'));
    // 奶油色小牌子
    acc.addColored(G_BOX, mul(root, mat(0, 0.88, 0.386, 0, 0, 0, 0.3, 0.16, 0.022)), C('#fff3dd'));
  }

  function buildBench(acc) {
    // 樱花台地边，朝着草甸
    var bx = -8.35, bz = 11.62;
    var by = S.land.heightAt(bx, bz) - 0.02;
    var root = mat(bx, by, bz, 0, 0.12, 0, 2.2, 2.2, 2.2);
    var woodA = C('#b07a55'), woodB = C('#d6a274'), woodC = C('#8e5f45');
    // 座板（三条）
    for (var i = 0; i < 3; i++) {
      acc.addColored(G_BOX, mul(root, mat(0, 0.5, -0.15 + i * 0.15, 0, 0, 0, 1.5, 0.065, 0.125)), function (lx, ly, lz) { return mix(woodA, woodB, S.clamp(lx + 0.5, 0, 1) * 0.6 + 0.15); });
    }
    // 靠背（两条，微微后仰）
    for (var j = 0; j < 2; j++) {
      acc.addColored(G_BOX, mul(root, mat(0, 0.82 + j * 0.17, -0.27 - j * 0.025, -0.16, 0, 0, 1.5, 0.12, 0.055)), woodA);
    }
    // 腿与扶手柱
    [-1, 1].forEach(function (sx) {
      [-1, 1].forEach(function (sz) {
        acc.addColored(G_BOX, mul(root, mat(sx * 0.62, 0.26, sz * 0.2, 0, 0, 0, 0.09, 0.56, 0.1)), woodC);
      });
      acc.addColored(G_BOX, mul(root, mat(sx * 0.66, 0.74, 0.02, 0, 0, 0, 0.085, 0.08, 0.6)), woodB);
      acc.addColored(G_BOX, mul(root, mat(sx * 0.66, 0.62, 0.24, 0, 0, 0, 0.075, 0.3, 0.075)), woodA);
    });
  }

  // =========================================================
  //  主入口
  // =========================================================
  B.buildStructures = function () {
    var group = new THREE.Group();
    group.name = 'structures';
    var acc = new Acc();
    var glow = [];
    var map = S.MAP;

    // 沙土小路
    var pathMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    group.add(buildPaths(pathMat));

    // 桥（拼进同一个建筑累加器）
    map.bridges.forEach(function (b) { buildBridge(b, acc); });

    // 圆形石台、月池小岛
    buildStonePlaza(acc, group);
    buildMoonIsland(acc);

    // 小屋、风车、信箱、长椅
    buildCottage(acc, group, group);
    buildWindmill(acc, group, group);
    buildMailbox(acc);
    buildBench(acc);

    var structMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    var structMesh = acc.mesh(structMat, 'architecture', true, true);
    group.add(structMesh);

    // ---------- 烟 ----------
    var smokeTex = makeSoftDotTexture();
    var smokes = [];
    var top = (B._chimneyTop || new THREE.Vector3(9.4, 5.4, 2.7)).clone();
    for (var i = 0; i < 7; i++) {
      var sm = new THREE.SpriteMaterial({ map: smokeTex, transparent: true, depthWrite: false, opacity: 0.0, color: new THREE.Color('#fff7ea'), fog: false });
      var sp = new THREE.Sprite(sm);
      sp.userData.phase = i / 7;
      sp.userData.seed = i;
      sp.renderOrder = 7;
      group.add(sp); smokes.push(sp);
    }
    B._smokes = smokes;
    B._smokeTop = top;

    // ---------- 蝴蝶（花丛上方的小彩点） ----------
    var bGroup = new THREE.Group(); bGroup.name = 'butterflies';
    var bSpots = [[5.2, 4.6, 'pink'], [6.6, 8.4, 'lemon'], [2.5, 9.3, 'white'], [-8.7, 11.1, 'rose'], [-2.8, 6.6, 'lemon'], [10.3, 1.9, 'pink'], [-15.7, 6.1, 'white'], [13.7, 2.6, 'lemon'], [8.6, -3.4, 'rose']];
    var bColors = { pink: '#ff9fc6', lemon: '#ffe36b', white: '#fffaf0', rose: '#ff8fab' };
    var butterflies = [];
    bSpots.forEach(function (s, idx) {
      var bg = new THREE.Group();
      var col = new THREE.Color(bColors[s[2]]);
      var wm = new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide, fog: false });
      var wGeo = new THREE.CircleGeometry(0.11, 8);
      // 让翅膀竖着（法线大致朝前/上），左右各一片
      var wl = new THREE.Mesh(wGeo, wm); wl.position.x = -0.085; wl.rotation.y = 0.6;
      var wr = new THREE.Mesh(wGeo, wm); wr.position.x = 0.085; wr.rotation.y = -0.6;
      wl.rotation.x = -PI / 2 + 0.5; wr.rotation.x = -PI / 2 + 0.5;
      var wlG = new THREE.Group(); wlG.add(wl); var wrG = new THREE.Group(); wrG.add(wr);
      bg.add(wlG); bg.add(wrG);
      // 蝴蝶也跟着放大 2 倍，颜色和光点不能比大花还小
      bg.scale.set(2.0, 2.0, 2.0);
      bg.position.set(s[0], S.land.heightAt(s[0], s[1]) + 1.15 * 2.0, s[1]);
      bg.userData = { cx: s[0], cz: s[1], cy: S.land.heightAt(s[0], s[1]) + 1.1 * 2.0, phase: idx * 1.37, wl: wlG, wr: wrG };
      bGroup.add(bg); butterflies.push(bg);
    });
    group.add(bGroup);
    B._butterflies = butterflies;

    B.group = group;
    return group;
  };

  function makeSoftDotTexture() {
    var cv = document.createElement('canvas'); cv.width = cv.height = 128;
    var ctx = cv.getContext('2d');
    var g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
    g.addColorStop(0, 'rgba(255,255,255,0.95)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.5)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(cv);
  }

  // ---------- 每帧更新：风车转、烟飘、蝴蝶飞 ----------
  B.update = function (time, dt) {
    if (B._sails) B._sails.rotation.z = -time * 0.26;
    if (B._smokes && B._smokeTop) {
      var top = B._smokeTop;
      var SK = 2.2;
      B._smokes.forEach(function (sp) {
        var s = (time * 0.115 + sp.userData.phase) % 1;
        sp.position.set(top.x + s * 0.55 * SK + Math.sin(s * 7.5 + sp.userData.phase * 9.0) * 0.22 * SK, top.y + s * 1.75 * SK, top.z + s * 0.2 * SK + Math.cos(s * 6.0 + sp.userData.phase * 5.0) * 0.12 * SK);
        var sc = (0.28 + s * 1.05) * SK;
        sp.scale.set(sc, sc, 1);
        sp.material.opacity = Math.sin(Math.min(1, s * 1.15) * PI) * 0.42;
        sp.material.rotation = s * 1.2 + sp.userData.phase * 3.0;
      });
    }
    if (B._butterflies) {
      var BK = 2.0;
      B._butterflies.forEach(function (b) {
        var u = b.userData;
        b.position.x = u.cx + Math.sin(time * 0.7 + u.phase) * 0.55 * BK + Math.sin(time * 1.9 + u.phase * 2.0) * 0.14 * BK;
        b.position.z = u.cz + Math.cos(time * 0.55 + u.phase * 1.3) * 0.5 * BK;
        b.position.y = u.cy + Math.sin(time * 1.3 + u.phase) * 0.22 * BK;
        var flap = 0.35 + 0.75 * Math.abs(Math.sin(time * 11.0 + u.phase));
        u.wl.rotation.y = flap; u.wr.rotation.y = -flap;
      });
    }
  };

  S.Structures = B;
})(window.SW3D);
