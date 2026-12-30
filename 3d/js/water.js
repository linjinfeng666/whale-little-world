/* =========================================================
   water.js —— 河、湖、瀑布
   水是青绿色的，亮处像果冻；河面有慢慢流动的纹路和细碎的高光；
   瀑布是几条滚动的白练，落进湖里会腾起一小团水雾。
   小岛落地后不再有冲下云海的“云瀑”：两条出流继续向前，分别汇进外围草甸的池塘。
   ========================================================= */
(function (S) {
  'use strict';

  var W = {};
  var C = S.hexToRgb;
  var sharedTime = { value: 0 };

  var NOISE_GLSL = [
    'float hash21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }',
    'float vnoise(vec2 p){',
    '  vec2 i = floor(p), f = fract(p);',
    '  f = f * f * (3.0 - 2.0 * f);',
    '  float a = hash21(i), b = hash21(i + vec2(1.0, 0.0));',
    '  float c = hash21(i + vec2(0.0, 1.0)), d = hash21(i + vec2(1.0, 1.0));',
    '  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);',
    '}'
  ].join('\n');

  // ---------- 河面 / 湖面共用的水材质 ----------
  function makeWaterMaterial() {
    return new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      transparent: false,
      fog: false,
      uniforms: {
        uTime: sharedTime,
        cDeep: { value: new THREE.Vector3().fromArray(C('#1b86d3')) },
        cMid: { value: new THREE.Vector3().fromArray(C('#36b8e4')) },
        cLight: { value: new THREE.Vector3().fromArray(C('#7ae4f3')) },
        cFoam: { value: new THREE.Vector3().fromArray(C('#f2fdff')) }
      },
      vertexShader: [
        'attribute float aEdge;',
        'varying vec3 vWorld; varying float vEdge;',
        'void main(){',
        '  vec4 wp = modelMatrix * vec4(position, 1.0);',
        '  vWorld = wp.xyz; vEdge = aEdge;',
        '  gl_Position = projectionMatrix * viewMatrix * wp;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform float uTime;',
        'uniform vec3 cDeep; uniform vec3 cMid; uniform vec3 cLight; uniform vec3 cFoam;',
        'varying vec3 vWorld; varying float vEdge;',
        NOISE_GLSL,
        'void main(){',
        '  vec2 p = vWorld.xz;',
        '  float t = uTime;',
        // 顺流而下的几股细纹（整体向南、也就是向屏幕下方流）
        '  float f1 = vnoise(vec2(p.x * 0.75 + 3.0, p.y * 0.42 - t * 0.55));',
        '  float f2 = vnoise(vec2(p.x * 1.9 - 5.0, p.y * 0.95 - t * 1.05));',
        '  float f3 = vnoise(vec2(p.x * 4.6 + 1.0, p.y * 2.6 - t * 1.8));',
        '  float flow = f1 * 0.55 + f2 * 0.3 + f3 * 0.15;',
        // 底色：中间偏深蓝青、靠岸浅一点，像能看见水的深浅
        '  vec3 col = mix(cDeep, cMid, 0.38 + 0.55 * flow);',
        '  col = mix(col, cLight, smoothstep(0.56, 0.8, flow) * 0.42);',
        // 边缘的柔光
        '  col = mix(col, cLight, smoothstep(0.55, 1.0, vEdge) * 0.30);',
        // 流动的亮纹
        '  float streak = smoothstep(0.60, 0.78, vnoise(vec2(p.x * 2.6 + 8.0, p.y * 1.15 - t * 1.35)));',
        '  col = mix(col, cLight, streak * 0.42);',
        // 细碎的小闪光
        '  float sp = vnoise(vec2(p.x * 6.5 + t * 0.5, p.y * 5.2 - t * 1.7));',
        '  float spark = smoothstep(0.865, 0.95, sp) * (1.0 - smoothstep(0.2, 0.95, vEdge) * 0.5);',
        '  col += vec3(0.55, 0.72, 0.74) * spark * 0.42;',
        // 岸边一圈会呼吸的白色水沫
        '  float edgeNoise = vnoise(vec2(p.x * 2.3, p.y * 2.3 - t * 0.5));',
        '  float foam = smoothstep(0.80, 0.99, vEdge + 0.07 * sin(t * 1.3 + p.x * 1.7 + p.y * 1.1) + 0.08 * (edgeNoise - 0.5));',
        '  col = mix(col, cFoam, foam * 0.62);',
        '  gl_FragColor = vec4(col, 1.0);',
        '}'
      ].join('\n')
    });
  }

  function taperAt(taper, t) {
    var s = 1;
    if (!taper) return s;
    for (var j = 0; j < taper.length - 1; j++) {
      if (t >= taper[j][0] && t <= taper[j + 1][0]) {
        var u = (t - taper[j][0]) / (taper[j + 1][0] - taper[j][0]);
        s = S.lerp(taper[j][1], taper[j + 1][1], u);
      }
    }
    return s;
  }

  // ---------- 河道：沿中心线铺一条柔软的带子 ----------
  function buildChannel(ch, mat) {
    var pts = S.sampleCurve(ch.pts, 0.24);
    var n = pts.length;
    var pos = [], edge = [], idx = [];
    var lens = [0];
    for (var i = 1; i < n; i++) lens[i] = lens[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    for (var k = 0; k < n; k++) {
      var a = pts[Math.max(0, k - 1)], b = pts[Math.min(n - 1, k + 1)];
      var tx = b[0] - a[0], tz = b[1] - a[1];
      var tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
      var nx = tz, nz = -tx;   // 垂直方向
      var hw = ch.bw * taperAt(ch.widthTaper, k / (n - 1)) + 0.30;
      var y = ch.wy - 0.004;
      // 汇入池塘的河段：最后约 2 个单位慢慢沉到池面下面，让池面自然盖住河带收口
      if (ch.sinkTail) y -= ch.sinkTail * S.smoothstep(lens[n - 1] - 2.2, lens[n - 1] - 0.15, lens[k]);
      pos.push(pts[k][0] + nx * hw, y, pts[k][1] + nz * hw);
      pos.push(pts[k][0] - nx * hw, y, pts[k][1] - nz * hw);
      edge.push(1, 1);
      if (k < n - 1) {
        var v = k * 2;
        idx.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
      }
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
    geo.setAttribute('aEdge', new THREE.BufferAttribute(new Float32Array(edge), 1));
    geo.setIndex(idx);
    geo.computeBoundingSphere();
    var mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = 1;
    mesh.name = 'river:' + ch.name;
    return mesh;
  }

  // ---------- 湖：每个湖是一张圆润的扇面，比岸线略大，多出来的部分藏在岸下面 ----------
  function buildPool(p, mat) {
    var segs = 56, rings = 9, rMax = 1.45;
    var pos = [], edge = [], idx = [];
    var cos = Math.cos(p.rot || 0), sin = Math.sin(p.rot || 0);
    function wobAt(th) {
      var wob = 1;
      (p.wobble || []).forEach(function (w) { wob += w[0] * Math.sin(w[1] * th + w[2]); });
      return wob;
    }
    // 圆心
    pos.push(p.x, p.wy, p.z); edge.push(0);
    for (var r = 1; r <= rings; r++) {
      var rr = rMax * r / rings;
      for (var s = 0; s < segs; s++) {
        var th = s / segs * Math.PI * 2;
        var wob = wobAt(th);
        var lx = Math.cos(th) * p.rx * wob * rr;
        var lz = Math.sin(th) * p.rz * wob * rr;
        var wx = p.x + lx * cos - lz * sin;
        var wz = p.z + lx * sin + lz * cos;
        pos.push(wx, p.wy, wz);
        edge.push(S.clamp((rr - 0.76) / 0.27, 0, 1));
      }
    }
    for (var s0 = 0; s0 < segs; s0++) {
      var s1 = (s0 + 1) % segs;
      idx.push(0, 1 + s0, 1 + s1);
    }
    for (var r0 = 1; r0 < rings; r0++) {
      var base0 = 1 + (r0 - 1) * segs, base1 = 1 + r0 * segs;
      for (var s2 = 0; s2 < segs; s2++) {
        var s3 = (s2 + 1) % segs;
        idx.push(base0 + s2, base1 + s2, base0 + s3, base0 + s3, base1 + s2, base1 + s3);
      }
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
    geo.setAttribute('aEdge', new THREE.BufferAttribute(new Float32Array(edge), 1));
    geo.setIndex(idx);
    geo.computeBoundingSphere();
    var mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = 2;
    mesh.name = 'pool:' + p.name;
    return mesh;
  }

  // ---------- 瀑布：一条从崖顶垂下来的弧形水帘 ----------
  function makeFallMaterial() {
    return new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
      uniforms: {
        uTime: sharedTime,
        uTop: { value: new THREE.Vector3().fromArray(C('#63d8f2')) },
        uMid: { value: new THREE.Vector3().fromArray(C('#9eeaf8')) },
        uWhite: { value: new THREE.Vector3().fromArray(C('#ffffff')) },
        uBase: { value: new THREE.Vector3().fromArray(C('#d6f5ff')) }
      },
      vertexShader: [
        'varying vec2 vUv; varying float vS;',
        'void main(){',
        '  vUv = uv; vS = uv.y;',
        '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform float uTime; uniform vec3 uTop; uniform vec3 uMid; uniform vec3 uWhite; uniform vec3 uBase;',
        'varying vec2 vUv; varying float vS;',
        NOISE_GLSL,
        'void main(){',
        '  float t = uTime;',
        '  float x = vUv.x;',
        '  float flow = vUv.y * 5.2 - t * 1.55;',
        '  // 几条粗细不同的白练往下滚',
        '  float s1 = vnoise(vec2(x * 7.0, flow * 1.9));',
        '  float s2 = vnoise(vec2(x * 15.0 + 4.0, flow * 3.6));',
        '  float s3 = vnoise(vec2(x * 3.2 + 9.0, flow * 1.1));',
        '  float streak = s1 * 0.5 + s2 * 0.28 + s3 * 0.22;',
        '  vec3 col = mix(uTop, uMid, smoothstep(0.25, 0.65, streak));',
        '  col = mix(col, uWhite, smoothstep(0.46, 0.72, streak) * 0.9);',
        '  // 砸下去的地方全是碎成白沫的水',
        '  float foamT = smoothstep(0.55, 0.95, vS);',
        '  col = mix(col, uBase, foamT * 0.55);',
        '  col = mix(col, uWhite, smoothstep(0.5, 0.8, streak + foamT * 0.35) * 0.6);',
        '  // 两侧柔和的边、底部渐隐',
        '  float edgeFade = smoothstep(0.0, 0.2, x) * smoothstep(1.0, 0.8, x);',
        '  float botFade = smoothstep(1.0, 0.86, vS);',
        '  float topFade = smoothstep(0.0, 0.08, vS);',
        '  float alpha = edgeFade * mix(0.86, 0.35, foamT) * botFade;',
        '  alpha *= 0.72 + 0.28 * streak;',
        '  gl_FragColor = vec4(col, alpha);',
        '}'
      ].join('\n')
    });
  }

  function buildFall(f, mat) {
    var segs = f.kind === 'mountain' ? 14 : 12;
    var pos = [], uv = [], idx = [];
    var dx = f.bottom[0] - f.top[0], dz = f.bottom[2] - f.top[2];
    var hl = Math.hypot(dx, dz);
    var dirx = hl > 1e-4 ? dx / hl : 0, dirz = hl > 1e-4 ? dz / hl : 1;
    var px = dirz, pz = -dirx;
    var fdx = dirx, fdz = dirz;
    var top = null, bot = null;
    for (var i = 0; i <= segs; i++) {
      var s = i / segs;
      var bow = Math.sin(Math.PI * s) * (f.bulge || 0.35);
      var cx = S.lerp(f.top[0], f.bottom[0], s) + fdx * bow;
      var cz = S.lerp(f.top[2], f.bottom[2], s) + fdz * bow;
      var cy = S.lerp(f.top[1], f.bottom[1], Math.pow(s, 1.08));
      if (i === 0) top = { x: cx, y: cy, z: cz };
      if (i === segs) bot = { x: cx, y: cy, z: cz };
      var hw = S.lerp(f.wTop, f.wBot, Math.pow(s, 0.8));
      pos.push(cx - px * hw, cy, cz - pz * hw);
      pos.push(cx + px * hw, cy, cz + pz * hw);
      uv.push(0, s, 1, s);
      if (i < segs) {
        var v = i * 2;
        idx.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
      }
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uv), 2));
    geo.setIndex(idx);
    geo.computeBoundingSphere();
    var mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = 4;
    mesh.name = 'fall:' + f.name;
    mesh.userData.top = top; mesh.userData.bottom = bot;
    return mesh;
  }

  // ---------- 水雾 ----------
  function makeMistTexture() {
    var size = 128;
    var cv = document.createElement('canvas'); cv.width = cv.height = size;
    var ctx = cv.getContext('2d');
    var g = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
    g.addColorStop(0, 'rgba(255,255,255,0.9)');
    g.addColorStop(0.45, 'rgba(240,252,255,0.45)');
    g.addColorStop(1, 'rgba(230,248,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, size, size);
    var tex = new THREE.CanvasTexture(cv);
    return tex;
  }

  W.buildWater = function () {
    var group = new THREE.Group();
    group.name = 'water';
    var waterMat = makeWaterMaterial();
    var fallMat = makeFallMaterial();
    var mists = [];

    S.MAP.channels.forEach(function (ch) { group.add(buildChannel(ch, waterMat)); });
    S.MAP.pools.forEach(function (p) { group.add(buildPool(p, waterMat)); });
    S.MAP.falls.forEach(function (f) { group.add(buildFall(f, fallMat)); });

    var mistTex = makeMistTexture();
    S.MAP.falls.forEach(function (f, i) {
      if (f.kind === 'mountain') return;   // 山瀑落进湖里，水雾容易把湖面糊住，先只给跌水加水雾
      var count = 3;
      var fx0 = f.bottom[0], fy0 = f.bottom[1], fz0 = f.bottom[2];
      for (var k = 0; k < count; k++) {
        var m = new THREE.SpriteMaterial({ map: mistTex, transparent: true, depthWrite: false, opacity: 0.5, color: new THREE.Color('#ffffff'), fog: false });
        var sp = new THREE.Sprite(m);
        var rnd = S.mulberry32(91 + i * 13 + k * 7);
        var bx = fx0, by = fy0, bz = fz0;
        var baseScale = 0.9;
        sp.userData = {
          bx: bx + (rnd() - 0.5) * f.wBot * 2.4,
          by: by + 0.15 + rnd() * 0.25,
          bz: bz + 0.15 + rnd() * 0.5,
          phase: rnd() * Math.PI * 2,
          baseScale: baseScale * (0.7 + rnd() * 0.6),
          baseOpacity: 0.3
        };
        sp.renderOrder = 6;
        group.add(sp);
        mists.push(sp);
      }
    });

    group.userData.mists = mists;
    return group;
  };

  W.update = function (time) {
    sharedTime.value = time;
    var group = S.scene && S.scene.getObjectByName('water');
    if (!group || !group.userData.mists) return;
    group.userData.mists.forEach(function (sp) {
      var u = sp.userData;
      var bob = Math.sin(time * 0.9 + u.phase);
      var s = u.baseScale * (0.86 + 0.22 * bob);
      sp.scale.set(s * 1.35, s, 1);
      sp.position.set(u.bx + Math.sin(time * 0.5 + u.phase) * 0.25, u.by + 0.15 * bob, u.bz + Math.cos(time * 0.45 + u.phase) * 0.2);
      sp.material.opacity = u.baseOpacity * (0.75 + 0.25 * Math.sin(time * 1.25 + u.phase));
    });
  };

  S.Water = W;
})(window.SW3D);
