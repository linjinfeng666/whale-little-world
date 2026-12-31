/* =========================================================
   walk.js —— 鱼鱼的“脚”和“路”
   小岛落地后，可站范围跟着地面一起长到了核心区外的草甸上：
   在 MAP.ground.walkRadius 这圈以内，把地面分成能站 / 不能站的格子（水、屋子、桥、石台分开算），
   用 A* 找一条绕开水域、走桥和石台的路线；再沿路把高度贴到地形 / 桥面 / 台面上。
   圈外是雾里还没开放的地方，统一算 OUT；以后扩建把 walkRadius 和地面一起放大就行。
   纯数学，不依赖 Three，也不碰 DOM（Node 里可以直接 require 来量）。
   ========================================================= */
(function (S) {
  'use strict';

  var MAP = S.MAP, land = S.land;
  var clamp = S.clamp, lerp = S.lerp;

  var GROUND = MAP.ground || {};
  var CENTER = GROUND.center || { x: 0, z: 0 };
  var WALK_R = GROUND.walkRadius || 46;
  var CELL = 0.35;
  var X0 = CENTER.x - WALK_R, Z0 = CENTER.z - WALK_R;
  var NX = Math.ceil(2 * WALK_R / CELL) + 1, NZ = Math.ceil(2 * WALK_R / CELL) + 1; // 覆盖整个圆形草甸范围
  var WATER_BANK = 0.22;            // 河岸/湖岸刻痕超过这个值，且地面不高出水面 0.05 以上 = 水
  var PLAZA = MAP.landmarks.stoneCircle;
  var MOON = MAP.landmarks.moonIsland;
  var PLAZA_R = PLAZA.r - 0.04, PLAZA_Y = PLAZA.top + 0.13;
  var MOON_RMAX = MOON.r - 0.05;
  var BRIDGE_ARCH = 0.30;          // 和 structures.js 里的桥拱保持同一个数

  // 能站的种类编码
  var OUT = 0, LAND = 1, WATER = 2, BLOCK = 3, BRIDGE = 4, PLAZA_K = 5, MOON_K = 6;
  var KIND_NAME = ['雾外（暂未开放）', '草地', '水面', '被挡住', '木桥', '圆形石台', '月池小岛'];

  // ---------- 木桥：和 structures.js 用同一套中心线、长度、朝向 ----------
  // 月池小桥只是装饰（月池小岛太小，站不下 4.2 的鱼鱼），不参与寻路；其余四座桥按新的长宽同步
  var bridges = MAP.bridges.filter(function (b) { return !b.decorative; }).map(function (b) {
    var ax = Math.cos(b.rot), az = Math.sin(b.rot);           // 桥 local +X 在世界里的方向
    var e0x = b.x - ax * b.length * 0.5, e0z = b.z - az * b.length * 0.5;
    var e1x = b.x + ax * b.length * 0.5, e1z = b.z + az * b.length * 0.5;
    var e0 = land.heightAt(e0x, e0z), e1 = land.heightAt(e1x, e1z);
    var yA = e0 + 0.09, yB = e1 + 0.09;
    if (b.name === '月池小桥') { yA = e0 + 0.07; yB = MOON.top - 0.015; }
    // 寻路只认桥正中间 2.1 宽的一条带（鱼鱼总是沿中线过桥），桥面两侧的格子仍按下面的地形/水面判断
    return { name: b.name, x: b.x, z: b.z, L: b.length, W: b.width, ax: ax, az: az, yA: yA, yB: yB, half: Math.min(b.width * 0.5 - 0.045, 0.62) };
  });

  function bridgeAt(x, z) {
    for (var k = 0; k < bridges.length; k++) {
      var b = bridges[k];
      var dx = x - b.x, dz = z - b.z;
      var u = dx * b.ax + dz * b.az;
      if (u < -b.L * 0.5 - 0.02 || u > b.L * 0.5 + 0.02) continue;
      var v = -dx * b.az + dz * b.ax;
      if (Math.abs(v) <= b.half) {
        var t = clamp((u + b.L * 0.5) / b.L, 0, 1);
        return { b: b, u: u, v: v, t: t };
      }
    }
    return null;
  }
  function bridgeDeckY(br) {
    return lerp(br.b.yA, br.b.yB, br.t) + BRIDGE_ARCH * Math.sin(Math.PI * br.t) + 0.065;
  }
  // 桥面底下是水面/低洼地的区段（桥真正的"跨水段"）。桥头搭在岸上的那几排格子仍按普通桥面处理，不做强制居中。
  function bridgeSpanAt(x, z) {
    var br = bridgeAt(x, z);
    if (!br) return null;
    var deck = bridgeDeckY(br);
    return land.heightAt(x, z) < deck - 0.32 ? br : null;
  }

  // ---------- 圆形拼花石台上的三根矮石柱（不挡东侧入口） ----------
  var pillars = [];
  (function () {
    var defs = [[73, 0.95], [148, 0.80], [210, 0.55]];
    for (var i = 0; i < defs.length; i++) {
      var a = defs[i][0] * Math.PI / 180, rr = PLAZA.r - 0.3;
      var px = PLAZA.x + Math.cos(a) * rr, pz = PLAZA.z + Math.sin(a) * rr;
      pillars.push({ x: px, z: pz, r: defs[i][1] * 0.5 + 0.22, name: '石柱' });
    }
  })();

  // ---------- 实心障碍：屋子、风车、信箱、长椅、大树的树干、石柱 ----------
  var obstacles = [];
  function circleObstacle(name, x, z, r) { obstacles.push({ type: 'circle', name: name, x: x, z: z, r: r }); }
  // 小瀑布落下来的水花/跌水潭：那圈不站鱼
  var splashZones = [{ x: -7.95, z: -7.38, r: 0.92 }, { x: 10.32, z: -6.95, r: 0.72 }, { x: 1.37, z: -4.82, r: 0.72 }];
  function splashAt(x, z) {
    for (var i = 0; i < splashZones.length; i++) { var s = splashZones[i], dx = x - s.x, dz = z - s.z; if (dx * dx + dz * dz <= s.r * s.r) return s; }
    return null;
  }
  (function () {
    var lm = MAP.landmarks.cottage, c = Math.cos(lm.rot), s = Math.sin(lm.rot);
    // 小屋放大 2.2 倍：屋顶半宽 4.38、半深 3.50、门口石阶探到前面 4.25；四面再留 1.0 的余量，
    // 鱼鱼走到墙边/台阶前就会停下，不会让立牌插进墙里
    obstacles.push({ type: 'rect', name: '小屋', x: lm.x, z: lm.z, rot: lm.rot, hw: 1.99 * 2.2 + 1.0, hd: 1.93 * 2.2 + 1.0 });
    circleObstacle('风车', MAP.landmarks.windmill.x, MAP.landmarks.windmill.z, 1.52 * 2.2 + 2.15);
    circleObstacle('红信箱', MAP.landmarks.mailbox.x, MAP.landmarks.mailbox.z, 0.26 * 2.2 + 2.15);
    circleObstacle('老橘树树干', -9.6, 8.0, 0.36 * 1.5 * 1.8 + 2.3);
    circleObstacle('老榕树树根', -8.6, -12.6, 3.4);
    obstacles.push({ type: 'rect', name: '长椅', x: -8.35, z: 11.62, rot: 0.12, hw: 0.98 * 2.2 + 0.8, hd: 0.50 * 2.2 + 0.8 });
    for (var i = 0; i < pillars.length; i++) circleObstacle('石台石柱', pillars[i].x, pillars[i].z, pillars[i].r);
  })();

  function obstacleAt(x, z) {
    for (var i = 0; i < obstacles.length; i++) {
      var o = obstacles[i];
      if (o.type === 'circle') {
        var dx = x - o.x, dz = z - o.z;
        if (dx * dx + dz * dz <= o.r * o.r) return o;
      } else {
        var rx = x - o.x, rz = z - o.z;
        var c = Math.cos(o.rot), s = Math.sin(o.rot);
        var lx = rx * c - rz * s, lz = rx * s + rz * c;
        if (Math.abs(lx) <= o.hw && Math.abs(lz) <= o.hd) return o;
      }
    }
    return null;
  }

  // ---------- 站在 (x,z) 时是什么、脚底多高 ----------
  // 返回 {kind, hit?, h?}，kind 见上面的编码
  var _res = { kind: 0, hit: null };
  function classify(x, z) {
    var cdx = x - CENTER.x, cdz = z - CENTER.z;
    if (cdx * cdx + cdz * cdz > WALK_R * WALK_R) { _res.kind = OUT; _res.hit = null; return _res; }
    var br = bridgeAt(x, z);
    if (br) { _res.kind = BRIDGE; _res.hit = br; return _res; }
    var info = land.sample(x, z);
    // 圆形石台 / 月池小岛：算可站平台，优先于普通地形
    var px = x - PLAZA.x, pz = z - PLAZA.z;
    if (px * px + pz * pz <= PLAZA_R * PLAZA_R) {
      var ob = obstacleAt(x, z);
      if (ob) { _res.kind = BLOCK; _res.hit = ob; return _res; }
      _res.kind = PLAZA_K; _res.hit = null; return _res;
    }
    var mx = x - MOON.x, mz = z - MOON.z, mr2 = mx * mx + mz * mz;
    if (mr2 <= MOON_RMAX * MOON_RMAX) {
      // 月池小岛放大后做成纯装饰的池塘小岛，鱼鱼不再走上去（树池和树干会穿模）
      _res.kind = BLOCK; _res.hit = { name: '月池小岛' }; return _res;
    }
    var blk = obstacleAt(x, z);
    if (blk) { _res.kind = BLOCK; _res.hit = blk; return _res; }
    if (splashAt(x, z)) { _res.kind = WATER; _res.hit = null; return _res; }
    if (info.bank > WATER_BANK && info.h < info.bankWy + 0.05) { _res.kind = WATER; _res.hit = null; return _res; }
    _res.kind = LAND; _res.hit = null; return _res;
  }
  function kindAt(x, z) { return classify(x, z).kind; }
  function isWalkableKind(k) { return k === LAND || k === BRIDGE || k === PLAZA_K; }
  function isWalkable(x, z) { return isWalkableKind(classify(x, z).kind); }

  // 脚底高度：桥面 / 石台 / 月池小岛 / 草地。没在可站区域时退回地形高度。
  function surfaceHeight(x, z) {
    var br = bridgeAt(x, z);
    if (br) return bridgeDeckY(br);
    var px = x - PLAZA.x, pz = z - PLAZA.z;
    if (px * px + pz * pz <= PLAZA_R * PLAZA_R) return PLAZA_Y;
    return land.heightAt(x, z);
  }

  // ---------- 网格与连通性 ----------
  var state = new Uint8Array(NX * NZ);
  var cellY = new Float32Array(NX * NZ);
  var comp = new Int32Array(NX * NZ);       // 0 = 不可站；>0 = 连通块编号
  var startComp = 0;
  var counts = { land: 0, water: 0, block: 0, bridge: 0, plaza: 0, moon: 0, out: 0 };
  var buildMs = 0;

  function cellX(i) { return X0 + i * CELL; }
  function cellZ(j) { return Z0 + j * CELL; }
  function cellI(x) { return Math.round((x - X0) / CELL); }
  function cellJ(z) { return Math.round((z - Z0) / CELL); }

  function build() {
    var t = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    var codes = [OUT, LAND, WATER, BLOCK, BRIDGE, PLAZA_K, MOON_K];
    counts = { land: 0, water: 0, block: 0, bridge: 0, plaza: 0, moon: 0, out: 0 };
    for (var j = 0; j < NZ; j++) {
      for (var i = 0; i < NX; i++) {
        var idx = j * NX + i;
        var x = cellX(i), z = cellZ(j);
        var k = classify(x, z).kind;
        state[idx] = k;
        if (k === LAND) counts.land++;
        else if (k === WATER) counts.water++;
        else if (k === BLOCK) counts.block++;
        else if (k === BRIDGE) counts.bridge++;
        else if (k === PLAZA_K) counts.plaza++;
        else if (k === MOON_K) counts.moon++;
        else counts.out++;
        if (isWalkableKind(k)) cellY[idx] = surfaceHeight(x, z);
      }
    }
    // 连通块：8 邻域 + 不允许斜穿墙角
    comp = new Int32Array(NX * NZ);
    var cid = 0, sizes = [];
    var queue = new Int32Array(NX * NZ);
    for (var q0 = 0; q0 < NX * NZ; q0++) {
      if (!isWalkableKind(state[q0]) || comp[q0]) continue;
      cid++;
      var head = 0, tail = 0;
      queue[tail++] = q0; comp[q0] = cid;
      while (head < tail) {
        var cur = queue[head++];
        var ci = cur % NX, cj = (cur - ci) / NX;
        for (var dj = -1; dj <= 1; dj++) {
          for (var di = -1; di <= 1; di++) {
            if (!di && !dj) continue;
            var ni = ci + di, nj = cj + dj;
            if (ni < 0 || nj < 0 || ni >= NX || nj >= NZ) continue;
            var nidx = nj * NX + ni;
            if (!isWalkableKind(state[nidx]) || comp[nidx]) continue;
            if (di && dj) {
              // 斜着走必须两边正交格都能站
              if (!isWalkableKind(state[cj * NX + ni]) || !isWalkableKind(state[nj * NX + ci])) continue;
            }
            comp[nidx] = cid; queue[tail++] = nidx;
          }
        }
      }
      sizes.push(tail);
    }
    var wI = cellI(MAP.landmarks.whale.x), wJ = cellJ(MAP.landmarks.whale.z);
    var wIdx = wJ * NX + wI;
    startComp = isWalkableKind(state[wIdx]) ? comp[wIdx] : 0;
    if (!startComp && cid) {
      // 起点格子意外不可站？退到最近的连通块（正常不会发生）
      var nb = nearestCell(MAP.landmarks.whale.x, MAP.landmarks.whale.z, 4, true);
      if (nb) startComp = comp[nb.j * NX + nb.i];
    }
    buildInfo = { sizes: sizes, cid: cid };
    var t2 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    buildMs = t2 - t;
  }

  var buildInfo = { sizes: [], cid: 0 };
  build();

  // ---------- 最近的可站格子（只在起点能到达的连通块里找） ----------
  function nearestCell(x, z, maxR, anyComp) {
    var ci = clamp(cellI(x), 0, NX - 1), cj = clamp(cellJ(z), 0, NZ - 1);
    var maxSteps = Math.ceil(maxR / CELL);
    var best = null, bestD = Infinity;
    for (var dj = -maxSteps; dj <= maxSteps; dj++) {
      var nj = cj + dj; if (nj < 0 || nj >= NZ) continue;
      for (var di = -maxSteps; di <= maxSteps; di++) {
        var ni = ci + di; if (ni < 0 || ni >= NX) continue;
        var idx = nj * NX + ni;
        if (!isWalkableKind(state[idx])) continue;
        if (!anyComp && startComp && comp[idx] !== startComp) continue;
        var wx = cellX(ni), wz = cellZ(nj);
        var d2 = (wx - x) * (wx - x) + (wz - z) * (wz - z);
        if (d2 < bestD) { bestD = d2; best = { i: ni, j: nj, x: wx, z: wz, dist: Math.sqrt(d2), kind: state[idx], idx: idx }; }
      }
    }
    if (best && best.dist > maxR + CELL * 0.71) return null;
    return best;
  }
  function nearestWalkable(x, z, maxR) {
    var c = nearestCell(x, z, maxR == null ? 8 : maxR, false);
    if (!c) return null;
    // 如果落在桥上，把落点收回到桥中心线上，走起来不会贴栏杆
    var br = bridgeAt(c.x, c.z);
    if (br) {
      var u = clamp(br.u, -br.b.L * 0.5, br.b.L * 0.5);
      c = { i: c.i, j: c.j, x: br.b.x + br.b.ax * u, z: br.b.z + br.b.az * u, dist: Math.hypot(br.b.x + br.b.ax * u - x, br.b.z + br.b.az * u - z), kind: c.kind, idx: c.idx };
    }
    return c;
  }

  // ---------- A* ----------
  // 最小堆（存格子下标；key 在调用时由 fScore 给出）
  function Heap() { this.a = []; }
  Heap.prototype.push = function (idx, f) { this.a.push({ idx: idx, f: f }); var k = this.a.length - 1; while (k > 0) { var p = (k - 1) >> 1; if (this.a[p].f <= this.a[k].f) break; var t = this.a[p]; this.a[p] = this.a[k]; this.a[k] = t; k = p; } };
  Heap.prototype.pop = function () {
    var a = this.a; var top = a[0]; var last = a.pop();
    if (a.length) { a[0] = last; var k = 0; for (;;) { var l = k * 2 + 1, r = l + 1, m = k; if (l < a.length && a[l].f < a[m].f) m = l; if (r < a.length && a[r].f < a[m].f) m = r; if (m === k) break; var t = a[m]; a[m] = a[k]; a[k] = t; k = m; } }
    return top;
  };
  Heap.prototype.size = function () { return this.a.length; };
  var total = NX * NZ;
  var gScore = new Float32Array(total), fScore = new Float32Array(total), came = new Int32Array(total), closed = new Uint8Array(total);
  var DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

  function heuristic(i, j, gi, gj) {
    var dx = Math.abs(i - gi) * CELL, dz = Math.abs(j - gj) * CELL;
    return Math.sqrt(dx * dx + dz * dz);
  }

  function astar(si, sj, gi, gj) {
    gScore.fill(Infinity); closed.fill(0); came.fill(-1);
    var start = sj * NX + si, goal = gj * NX + gi;
    gScore[start] = 0;
    var open = new Heap();
    open.push(start, heuristic(si, sj, gi, gj));
    var found = false;
    while (open.size()) {
      var cur = open.pop().idx;
      if (closed[cur]) continue;
      closed[cur] = 1;
      if (cur === goal) { found = true; break; }
      var ci = cur % NX, cj = (cur - ci) / NX;
      var y0 = cellY[cur];
      for (var d = 0; d < 8; d++) {
        var di = DIRS[d][0], dj = DIRS[d][1];
        var ni = ci + di, nj = cj + dj;
        if (ni < 0 || nj < 0 || ni >= NX || nj >= NZ) continue;
        var nidx = nj * NX + ni;
        if (!isWalkableKind(state[nidx]) || closed[nidx]) continue;
        if (startComp && comp[nidx] !== startComp) continue;
        var dist = di && dj ? CELL * 1.41421356 : CELL;
        if (di && dj) {
          if (!isWalkableKind(state[cj * NX + ni]) || !isWalkableKind(state[nj * NX + ci])) continue;
        }
        var slope = Math.abs(cellY[nidx] - y0) / dist;
        // 尽量走平缓的路；但别把爬台地/上山的路算成天价
        var cost = dist * (1 + Math.min(2.5, slope) * 0.42);
        var tg = gScore[cur] + cost;
        if (tg < gScore[nidx]) {
          gScore[nidx] = tg; came[nidx] = cur;
          open.push(nidx, tg + heuristic(ni, nj, gi, gj));
        }
      }
    }
    if (!found) return null;
    var cells = [];
    var c = goal; while (c !== -1) { cells.push(c); c = came[c]; }
    cells.reverse();
    return cells;
  }

  // 直线能不能走：沿线每 0.07 单位查一次（桥面、水、障碍都按同一套 classify 算）
  function lineClear(ax, az, bx, bz) {
    var dx = bx - ax, dz = bz - az;
    var len = Math.hypot(dx, dz);
    if (len < 1e-6) return true;
    var steps = Math.max(1, Math.ceil(len / 0.07));
    for (var i = 1; i <= steps; i++) {
      var t = i / steps;
      var px = ax + dx * t, pz = az + dz * t;
      if (!isWalkable(px, pz) && !bridgeDeckAt(px, pz)) return false;
    }
    return true;
  }

  // 整块桥面（含两侧宽出来的桥板）：只用来校验"人在桥面上"和最后把路线收拢到桥中线，
  // 不让 A* 把桥面当捷径乱穿。
  function bridgeDeckAt(x, z) {
    for (var k = 0; k < bridges.length; k++) {
      var b = bridges[k];
      var dx = x - b.x, dz = z - b.z;
      var u = dx * b.ax + dz * b.az;
      if (u < -b.L * 0.5 - 0.01 || u > b.L * 0.5 + 0.01) continue;
      var v = -dx * b.az + dz * b.ax;
      if (Math.abs(v) <= b.W * 0.5 - 0.06) return { k: k, b: b, u: u, v: v, t: clamp((u + b.L * 0.5) / b.L, 0, 1) };
    }
    return null;
  }

  function pathLength(points) {
    var sum = 0;
    for (var i = 1; i < points.length; i++) sum += Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z);
    return sum;
  }

  // 简化折线：在每一步都保证整段直线可行的情况下，尽量拉直
  function smoothPath(raw) {
    if (raw.length <= 2) return raw.slice();
    var out = [raw[0]];
    var a = 0;
    while (a < raw.length - 1) {
      var far = a + 1;
      for (var b = raw.length - 1; b > a + 1; b--) {
        if (lineClear(raw[a].x, raw[a].z, raw[b].x, raw[b].z)) { far = b; break; }
      }
      out.push(raw[far]); a = far;
    }
    return out;
  }

  // 把穿过桥面的那一段折线改成：到最近的桥头 → 贴着桥中线走到另一头 → 再下桥。
  // 这样不管 A* 从哪个方向碰到桥，鱼鱼都会从桥头规规矩矩走中线，立牌不会从栏杆侧面穿出去。
  function enforceBridgeCenter(pts) {
    if (!pts || pts.length < 2) return pts;
    var samples = [];
    for (var i = 0; i < pts.length - 1; i++) {
      var a = pts[i], b = pts[i + 1];
      var d = Math.hypot(b.x - a.x, b.z - a.z);
      var n = Math.max(1, Math.ceil(d / 0.2));
      for (var s = 0; s < n; s++) {
        var t = s / n;
        samples.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });
      }
    }
    samples.push({ x: pts[pts.length - 1].x, z: pts[pts.length - 1].z });
    var out = [];
    var idx = 0;
    while (idx < samples.length) {
      var di = bridgeDeckAt(samples[idx].x, samples[idx].z);
      if (!di) { out.push(samples[idx]); idx++; continue; }
      var j = idx;
      while (j + 1 < samples.length) {
        var dj = bridgeDeckAt(samples[j + 1].x, samples[j + 1].z);
        if (!dj || dj.k !== di.k) break;
        j++;
      }
      var br = bridges[di.k];
      var atStart = idx === 0, atEnd = j === samples.length - 1;
      var lIn = bridgeDeckAt(samples[idx].x, samples[idx].z);
      var lOut = bridgeDeckAt(samples[j].x, samples[j].z);
      var half = br.L * 0.5;
      function pushCenter(u) { out.push({ x: br.x + br.ax * u, z: br.z + br.az * u }); }
      if (atStart && atEnd) {
        // 起点和终点都在同一座桥上：直接沿中线走过去
        var ua = clamp(lIn.u, -half, half), ub = clamp(lOut.u, -half, half);
        var nn = Math.max(1, Math.ceil(Math.abs(ub - ua) / 0.4));
        for (var q = 0; q <= nn; q++) pushCenter(ua + (ub - ua) * q / nn);
      } else if (atStart) {
        // 起点就在桥面上：从起点 u 收到中线，再走到出口那一头
        var u0 = clamp(lIn.u, -half, half);
        var e0 = lOut.u >= 0 ? half : -half;
        var n0 = Math.max(1, Math.ceil(Math.abs(e0 - u0) / 0.4));
        for (var q0 = 0; q0 <= n0; q0++) pushCenter(u0 + (e0 - u0) * q0 / n0);
      } else {
        var eIn = lIn.u >= 0 ? half : -half;
        var eOut = atEnd ? (lOut.u >= 0 ? half : -half) : (lOut.u >= 0 ? half : -half);
        var n1 = Math.max(1, Math.ceil(Math.abs(eOut - eIn) / 0.4));
        for (var q1 = 0; q1 <= n1; q1++) pushCenter(eIn + (eOut - eIn) * q1 / n1);
        if (atEnd) {
          // 终点在桥面上/桥头：最后一段直走到真正的目标点
          var lastP = out[out.length - 1];
          var endP = samples[j];
          if (Math.hypot(endP.x - lastP.x, endP.z - lastP.z) > 0.01) out.push(endP);
        }
      }
      idx = j + 1;
    }
    var ded = [out[0]];
    for (var k = 1; k < out.length; k++) {
      var lp = ded[ded.length - 1];
      if (Math.hypot(out[k].x - lp.x, out[k].z - lp.z) > 0.005) ded.push(out[k]);
    }
    return ded;
  }

  // 核心：从 (sx,sz) 到 (tx,tz) 的路线。返回 {ok, points, ...}。
  // 目标不可站时：自动走到最近的可站处（水面/障碍最远约 3.2；雾外只肯送到 1.5 以内）。
  // 外围的归鹭池、青蒲塘比核心区的池塘大一点，所以比原来多给了半格多一点的靠岸余量。
  function route(sx, sz, tx, tz, opts) {
    opts = opts || {};
    var maxSnap = opts.maxSnap == null ? 3.2 : opts.maxSnap;
    var clickKind = kindAt(tx, tz);
    var snapped = false, snapDist = 0, dest = null, destKind = clickKind;
    if (isWalkableKind(clickKind)) {
      var ti = cellI(tx), tj = cellJ(tz);
      if (ti >= 0 && tj >= 0 && ti < NX && tj < NZ && isWalkableKind(state[tj * NX + ti]) && (comp[tj * NX + ti] === startComp || !startComp)) {
        dest = { x: tx, z: tz };
      }
    }
    if (!dest) {
      var near = nearestWalkable(tx, tz, clickKind === OUT ? Math.min(maxSnap, 1.5) : maxSnap);
      if (!near) return { ok: false, reason: clickKind === OUT ? 'outside' : 'unreachable', clickKind: clickKind, dest: null, points: null };
      dest = { x: near.x, z: near.z }; snapped = true; snapDist = near.dist; destKind = near.kind;
    }
    // 起点
    var si = cellI(sx), sj = cellJ(sz), sIdx = sj * NX + si;
    var startPt = { x: sx, z: sz };
    if (si < 0 || sj < 0 || si >= NX || sj >= NZ || !isWalkableKind(state[sIdx])) {
      var sn = nearestWalkable(sx, sz, 2.0);
      if (!sn) return { ok: false, reason: 'no-start', clickKind: clickKind, dest: dest, points: null };
      si = sn.i; sj = sn.j; startPt = { x: sn.x, z: sn.z };
    }
    var gi = clamp(cellI(dest.x), 0, NX - 1), gj = clamp(cellJ(dest.z), 0, NZ - 1);
    if (!isWalkableKind(state[gj * NX + gi]) || (startComp && comp[gj * NX + gi] !== startComp)) {
      return { ok: false, reason: 'unreachable', clickKind: clickKind, dest: dest, points: null };
    }
    var cells = astar(si, sj, gi, gj);
    if (!cells) return { ok: false, reason: 'unreachable', clickKind: clickKind, dest: dest, points: null };
    // 格子中心 → 世界点；落在桥上的收回到桥中心线
    var raw = [];
    for (var k = 0; k < cells.length; k++) {
      var idx = cells[k], ci = idx % NX, cj = (idx - ci) / NX;
      var px = cellX(ci), pz = cellZ(cj);
      var br = bridgeSpanAt(px, pz);
      if (br) {
        var u = clamp(br.u, -br.b.L * 0.5, br.b.L * 0.5);
        px = br.b.x + br.b.ax * u; pz = br.b.z + br.b.az * u;
      }
      raw.push({ x: px, z: pz });
    }
    raw[0] = { x: startPt.x, z: startPt.z };
    raw[raw.length - 1] = { x: dest.x, z: dest.z };
    // 去掉重复点
    var raw2 = [raw[0]];
    for (var r = 1; r < raw.length; r++) { var lp = raw2[raw2.length - 1]; if (Math.hypot(raw[r].x - lp.x, raw[r].z - lp.z) > 1e-4) raw2.push(raw[r]); }
    if (raw2.length === 1) raw2.push({ x: dest.x, z: dest.z });
    var pts = smoothPath(raw2);
    pts = enforceBridgeCenter(pts);
    // 保险：简化后的每段直线必须全线可走；若不通过，退回未拉直的格子路线
    var valid = true;
    for (var v = 1; v < pts.length; v++) { if (!lineClear(pts[v - 1].x, pts[v - 1].z, pts[v].x, pts[v].z)) { valid = false; break; } }
    if (!valid) {
      pts = enforceBridgeCenter(raw2); valid = true;
      for (var v2 = 1; v2 < pts.length; v2++) { if (!lineClear(pts[v2 - 1].x, pts[v2 - 1].z, pts[v2].x, pts[v2].z)) { valid = false; break; } }
    }
    if (!valid) return { ok: false, reason: 'not-clear', clickKind: clickKind, dest: dest, points: null };
    return {
      ok: true, points: pts, clickKind: clickKind, destKind: destKind,
      snapped: snapped, snapDist: snapDist, dest: { x: dest.x, z: dest.z, y: surfaceHeight(dest.x, dest.z) },
      length: pathLength(pts)
    };
  }

  // 给测试用：连通/可达统计
  function report() {
    var walk = 0, reach = 0, byKind = {};
    for (var i = 0; i < total; i++) {
      if (!isWalkableKind(state[i])) continue;
      walk++;
      if (comp[i] === startComp) reach++;
      var nm = KIND_NAME[state[i]]; byKind[nm] = (byKind[nm] || 0) + 1;
    }
    return {
      grid: { nx: NX, nz: NZ, cell: CELL, x0: X0, z0: Z0 },
      counts: counts, byKind: byKind,
      components: buildInfo.sizes.slice().sort(function (a, b) { return b - a; }),
      startComp: startComp, walkable: walk, reachable: reach, unreachable: walk - reach,
      walkRadius: WALK_R, center: CENTER, buildMs: Math.round(buildMs * 10) / 10
    };
  }

  // 植被（树、灌木）在 vegetation.js 里按布局生成后，把它们的"挡路圆"交进来再重新烘焙一次网格
  function addObstacles(extra) {
    if (!extra || !extra.length) return;
    for (var i = 0; i < extra.length; i++) {
      var o = extra[i];
      if (o && isFinite(o.x) && isFinite(o.z) && isFinite(o.r) && o.r > 0) obstacles.push({ type: 'circle', name: o.name || '植被', x: o.x, z: o.z, r: o.r });
    }
  }
  function rebuild() { build(); }

  S.Walk = {
    KIND_NAME: KIND_NAME, KINDS: { OUT: OUT, LAND: LAND, WATER: WATER, BLOCK: BLOCK, BRIDGE: BRIDGE, PLAZA: PLAZA_K, MOON: MOON_K },
    CELL: CELL, X0: X0, Z0: Z0, NX: NX, NZ: NZ, WALK_RADIUS: WALK_R, CENTER: CENTER,
    kindAt: kindAt, isWalkable: isWalkable, surfaceHeight: surfaceHeight,
    nearestWalkable: nearestWalkable, route: route, lineClear: lineClear,
    report: report, bridges: bridges, obstacles: obstacles, pillars: pillars,
    addObstacles: addObstacles, rebuild: rebuild, BRIDGE_ARCH: BRIDGE_ARCH,
    // 调试/测试接口
    _dbg: { state: state, comp: comp, cellY: cellY, cellX: cellX, cellZ: cellZ, startComp: startComp, obstacles: obstacles, bridgeAt: bridgeAt }
  };
})(window.SW3D);
