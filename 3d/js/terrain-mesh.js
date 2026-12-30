/* =========================================================
   terrain-mesh.js —— 把落地后的高度场画成一整张连续的地面
   核心区细（约 0.25 单位一格），外面用越来越疏的网格一直铺到 ±320：
   草甸 / 暖棕层崖 / 紫灰岩山 / 水边细沙写进顶点颜色；
   更外面的草地颜色慢慢变深一点，再由场景雾把真正的边界藏掉。
   ========================================================= */
(function (S) {
  'use strict';

  var T = {};
  var G = S.MAP.ground;
  var OUT = G.extent;
  var CORE = G.core;
  var BOUNDS = { xmin: -OUT, xmax: OUT, zmin: -OUT, zmax: OUT };
  // 核心区里的目标格距；410×375 个顶点：核心区约 0.25 一格，外围一格约 4～5 个单位
  var NX = 410, NZ = 375, STEP = 0.25;

  var C = S.hexToRgb;
  var PAL = {
    grassA: C('#86b84e'),
    grassB: C('#a9d260'),
    grassC: C('#69a856'),
    grassD: C('#c4dd70'),
    highGrassA: C('#62aa56'),
    highGrassB: C('#88c25c'),
    sand: C('#e8cc9b'),
    sandDark: C('#d2b183'),
    outerA: C('#57935f'),
    outerB: C('#82b46c'),
    outerGold: C('#b6c77a'),
    warm: [C('#c78658'), C('#e5b17a'), C('#b26c4c'), C('#f0cb93'), C('#d59660')],
    cool: [C('#8a86b4'), C('#a7a2c8'), C('#7874a0'), C('#c1bcd8'), C('#9590ba')]
  };

  function fract(v) { return v - Math.floor(v); }

  // 一条坐标轴：中间 coreHalf 范围等距细分，两侧平滑接上等距的粗网格，直到 outerHalf。
  function makeAxis(N, coreHalf, outerHalf, step) {
    var intervals = N - 1;
    var t0 = (coreHalf * 2 / step) / intervals;
    var arr = new Float32Array(N);
    for (var k = 0; k < N; k++) {
      var t = -1 + 2 * k / intervals;
      var a = Math.abs(t), s = t < 0 ? -1 : 1;
      if (a <= t0) arr[k] = s * coreHalf * a / t0;
      else arr[k] = s * (coreHalf + (a - t0) / (1 - t0) * (outerHalf - coreHalf));
    }
    return arr;
  }

  function strata(h, x, z, cols, scale, warpAmp, seed) {
    var warp = (S.fbm(x * 0.42, z * 0.42, 3, seed) - 0.5) * warpAmp
             + (S.fbm(x * 1.25, z * 1.25, 2, seed + 5) - 0.5) * warpAmp * 0.25;
    var f = h / scale + warp;
    var idx = Math.floor(f);
    var band = fract(f);
    var a = cols[((idx % cols.length) + cols.length) % cols.length];
    var b = cols[(((idx + 1) % cols.length) + cols.length) % cols.length];
    // 一层层叠上去的柔和过渡
    var t = S.smoothstep(0.72, 1.0, band);
    var col = S.mixRgb(a, b, t);
    // 每一层内部下深上浅，像被太阳晒久了的岩层
    var lift = 0.88 + 0.19 * band;
    return S.scaleRgb(col, lift);
  }

  function terrainColor(x, z, h, ny, info) {
    var n1 = S.fbm(x * 0.105 + 5.0, z * 0.105 + 9.0, 3, 31.0);
    var n2 = S.fbm(x * 0.4 + 2.0, z * 0.4 + 1.0, 2, 17.0);
    var n3 = S.fbm(x * 1.35 + 7.0, z * 1.35 + 4.0, 2, 5.0);

    // ---- 草地：黄绿为主，带点亮堂堂的斑块 ----
    var grass = S.mixRgb(PAL.grassA, PAL.grassB, S.smoothstep(0.44, 0.66, n1));
    grass = S.mixRgb(grass, PAL.grassC, S.smoothstep(0.48, 0.72, 1 - n1) * 0.55);
    grass = S.mixRgb(grass, PAL.grassD, S.smoothstep(0.58, 0.82, n2) * 0.34);
    grass = S.scaleRgb(grass, 0.93 + 0.14 * n3);

    // 高处的草更翠、更冷一点
    var highT = S.smoothstep(2.65, 4.2, h);
    var highGrass = S.mixRgb(PAL.highGrassA, PAL.highGrassB, S.smoothstep(0.4, 0.68, n2));
    grass = S.mixRgb(grass, highGrass, highT * 0.6);

    // ---- 崖壁：低处是暖棕粉的千层糕，高处是紫灰岩 ----
    var warm = strata(h, x, z, PAL.warm, 0.37, 0.62, 3.0 + 0.6 * n1);
    var cool = strata(h, x, z, PAL.cool, 0.48, 1.25, 7.0 + 0.5 * n1);
    var coolT = S.smoothstep(2.75, 3.9, h + (n1 - 0.5) * 0.8);
    var rock = S.mixRgb(warm, cool, coolT);
    // 山岩上的苔藓绿斑
    var moss = S.smoothstep(0.52, 0.72, n2) * (1 - S.smoothstep(0.86, 0.97, ny)) * coolT;
    moss = Math.min(0.72, moss * 1.5);
    rock = S.mixRgb(rock, S.mixRgb(PAL.highGrassA, PAL.grassC, n3), moss);
    // 岩层的明暗：偶尔暗一条，像岩缝
    var crack = S.smoothstep(0.56, 0.7, S.fbm(x * 1.8, z * 1.8, 2, 41.0));
    rock = S.scaleRgb(rock, 1 - 0.075 * crack * (1 - coolT * 0.3));

    // ---- 水边细沙 ----
    var sandMask = 0;
    if (info.bank > 0.04) {
      sandMask = S.smoothstep(0.04, 0.22, info.bank) * S.smoothstep(info.bankWy + 0.36, info.bankWy + 0.12, h);
    }
    var sand = S.mixRgb(PAL.sand, PAL.sandDark, S.smoothstep(0.4, 0.7, n3) * 0.6 + 0.2 * (1 - ny));

    // ---- 合成 ----
    var grassness = S.smoothstep(0.68, 0.83, ny);
    // 低处接近水面的缓坡先让给细沙
    grassness *= 1 - sandMask * 0.85;
    var col = S.mixRgb(rock, grass, grassness);
    col = S.mixRgb(col, sand, sandMask * 0.9);

    // 崖脚/朝下处稍微沉一点，给悬崖一点厚重感
    var footShade = 1 - 0.07 * S.smoothstep(0.75, 0.35, ny);
    col = S.scaleRgb(col, footShade);

    // ---- 核心区外的连绵草甸：和核心区同一种绿，只是更沉、更柔和，衬出雾里的层次 ----
    var outerT = S.smoothstep(1.02, 1.42, info.d);
    if (outerT > 0) {
      var meadow = S.mixRgb(PAL.outerA, PAL.outerB, S.smoothstep(0.37, 0.68, n1));
      // 大块的草色斑纹（远看才连成片，近看也不突兀）
      meadow = S.mixRgb(meadow, PAL.outerGold, S.smoothstep(0.58, 0.8, n2) * 0.22);
      col = S.mixRgb(col, meadow, outerT * 0.76);
      // 坡顶受光、沟里略暗
      col = S.scaleRgb(col, 1 - 0.06 * outerT * S.smoothstep(0.82, 0.45, ny));
    }
    return col;
  }

  T.buildTerrain = function () {
    var xs = makeAxis(NX, CORE.halfX, OUT, STEP);
    var zs = makeAxis(NZ, CORE.halfZ, OUT, STEP);
    var nx = NX, nz = NZ;

    var positions = new Float32Array(nx * nz * 3);
    var colors = new Float32Array(nx * nz * 3);
    var k = 0;
    for (var iz = 0; iz < nz; iz++) {
      var z = zs[iz];
      for (var ix = 0; ix < nx; ix++) {
        var x = xs[ix];
        var h = S.land.heightAt(x, z);
        positions[k * 3] = x; positions[k * 3 + 1] = h; positions[k * 3 + 2] = z;
        k++;
      }
    }

    // 整张地面都保留：从核心区到雾外边缘是一块连续的地，没有任何裁切或方形接缝
    var indices = new Uint32Array((nx - 1) * (nz - 1) * 6);
    var ii = 0;
    for (var jz = 0; jz < nz - 1; jz++) {
      for (var jx = 0; jx < nx - 1; jx++) {
        var a = jz * nx + jx, b = a + 1, c = a + nx, d = c + 1;
        indices[ii++] = a; indices[ii++] = c; indices[ii++] = b;
        indices[ii++] = b; indices[ii++] = c; indices[ii++] = d;
      }
    }

    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setIndex(new THREE.BufferAttribute(indices, 1));
    geo.computeVertexNormals();

    // 法线有了以后，再上色（颜色要看坡度和水边）
    var normals = geo.attributes.normal.array;
    k = 0;
    for (var cz = 0; cz < nz; cz++) {
      var zz = zs[cz];
      for (var cx = 0; cx < nx; cx++) {
        var xx = xs[cx];
        var idx = cz * nx + cx;
        var hh = positions[idx * 3 + 1];
        var ny = normals[idx * 3 + 1];
        var info = S.land.sample(xx, zz);
        var col = terrainColor(xx, zz, hh, ny, info);
        colors[idx * 3] = col[0]; colors[idx * 3 + 1] = col[1]; colors[idx * 3 + 2] = col[2];
      }
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeBoundingSphere();

    var mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    var mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    mesh.name = 'terrain';
    T.lastXs = xs; T.lastZs = zs;
    return mesh;
  };

  T.terrainColor = terrainColor;
  T.BOUNDS = BOUNDS;
  T.grid = { nx: NX, nz: NZ, step: STEP, coreHalfX: CORE.halfX, coreHalfZ: CORE.halfZ, half: OUT };
  S.Terrain = T;
})(window.SW3D);
