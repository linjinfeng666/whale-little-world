/* =========================================================
   sky.js —— 天空与晨雾
   小岛已经落地，不再有云海和浮空石。这里只留天穹：
   颜色按真实的仰角从雾色过渡到晴蓝；地平线颜色取自 MAP.ground.fog，
   所以远处地面的雾和天边是同一块颜色，地图边界就不会露出来。
   ========================================================= */
(function (S) {
  'use strict';

  var SKY = {};
  var C = S.hexToRgb;

  // ---------- 天空穹顶：地平线 = 雾色，向上过渡到晴空蓝 ----------
  SKY.buildDome = function () {
    var fogColor = C(S.MAP.ground.fog.color);
    var geo = new THREE.SphereGeometry(420, 32, 24);
    var mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        cTop: { value: new THREE.Vector3().fromArray(C('#1d5cc4')) },
        cMid: { value: new THREE.Vector3().fromArray(C('#70b8e8')) },
        cHorizon: { value: new THREE.Vector3().fromArray(fogColor) },
        sunDir: { value: new THREE.Vector3(-0.48, 0.50, 0.62).normalize() },
        sunColor: { value: new THREE.Vector3().fromArray(C('#fff3d6')) }
      },
      vertexShader: [
        'varying vec3 vWorld;',
        'void main(){',
        '  vec4 wp = modelMatrix * vec4(position, 1.0);',
        '  vWorld = wp.xyz;',
        '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform vec3 cTop; uniform vec3 cMid; uniform vec3 cHorizon;',
        'uniform vec3 sunDir; uniform vec3 sunColor;',
        'varying vec3 vWorld;',
        'void main(){',
        '  vec3 dir = normalize(vWorld - cameraPosition);',
        '  float up = clamp(dir.y, 0.0, 1.0);',
        '  // 仰角 0° 正好是雾的颜色，往上渐变成天蓝、再往上变深',
        '  vec3 col = mix(cHorizon, cMid, smoothstep(0.0, 0.26, up));',
        '  col = mix(col, cTop, smoothstep(0.16, 0.82, up));',
        '  // 柔和的日光光晕，别太抢',
        '  float sd = max(dot(dir, normalize(sunDir)), 0.0);',
        '  col += sunColor * (pow(sd, 180.0) * 0.8 + pow(sd, 8.0) * 0.08);',
        '  gl_FragColor = vec4(col, 1.0);',
        '}'
      ].join('\n')
    });
    var mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = -10;
    mesh.name = 'sky';
    return mesh;
  };

  // ---------- 贴着草甸的雾带：一圈软软的低雾，把核心区围起来 ----------
  // 场景雾负责「远处褪成雾色」，这些低雾团负责让雾在画面上真的看得见：
  // 它们只摆在核心区外的草甸上（r ≥ 36），不会挡住宅子、山、石台和池塘。
  function makeMistTexture(seed) {
    var w = 256, h = 128;
    var cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    var ctx = cv.getContext('2d');
    var img = ctx.createImageData(w, h);
    var data = img.data;
    var white = [250, 253, 253], cool = [208, 229, 232];
    // 第一遍：把两套噪声的原始值记下来，按这张贴图自己的均值/方差归一化，
    // 这样不同种子的雾团都有差不多的浓淡（不会有的几乎透明、有的糊成一片）。
    var raw = new Float32Array(w * h);
    var sum = 0;
    for (var ry = 0; ry < h; ry++) {
      var rv = ry / (h - 1);
      for (var rx = 0; rx < w; rx++) {
        var ru = rx / (w - 1);
        var nn = S.fbm(ru * 3.4 + seed * 1.7, rv * 1.65 - seed * 0.6, 4, 5.1 + seed) * 0.68
               + S.fbm(ru * 7.8 - seed, rv * 3.9 + seed, 3, 17.3 + seed) * 0.32;
        raw[ry * w + rx] = nn; sum += nn;
      }
    }
    var mean = sum / raw.length, variance = 0;
    for (var ri = 0; ri < raw.length; ri++) { var d = raw[ri] - mean; variance += d * d; }
    var std = Math.sqrt(variance / raw.length) || 1;
    for (var py = 0; py < h; py++) {
      var v = py / (h - 1);
      for (var px = 0; px < w; px++) {
        var u = px / (w - 1);
        // 横向拉长的絮状噪声，读起来像贴地的雾
        var n = raw[py * w + px];
        var z = (n - mean) / std;
        var ex = S.smoothstep(0.0, 0.24, u) * S.smoothstep(1.0, 0.76, u);
        var ey = S.smoothstep(0.0, 0.24, v) * S.smoothstep(1.0, 0.40, v);
        var a = S.smoothstep(-0.85, 1.05, z) * ex * ey;
        var lit = S.smoothstep(0.44, 0.72, n);
        var col = S.mixRgb(cool, white, lit);
        var i = (py * w + px) * 4;
        data[i] = col[0] * 255; data[i + 1] = col[1] * 255; data[i + 2] = col[2] * 255;
        data[i + 3] = a * 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    var tex = new THREE.CanvasTexture(cv);
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    return tex;
  }

  SKY.buildMistDrifts = function () {
    var group = new THREE.Group();
    group.name = 'mistDrifts';
    var rng = S.mulberry32(4711);
    var textures = [makeMistTexture(2.3), makeMistTexture(6.1), makeMistTexture(9.7)];
    var list = [];
    // [角度(度，90=南/镜头方向), 半径, 宽, 高, 不透明度]；北半球放得密一些，镜头看过去是一条雾带
    var defs = [
      [-126, 52, 38, 11.5, 0.54], [-108, 48, 31, 9.5, 0.48], [-92, 45, 28, 8.2, 0.52],
      [-76, 46, 34, 9.8, 0.50], [-60, 51, 40, 12.0, 0.56], [-43, 47, 28, 8.6, 0.44],
      [-152, 46, 30, 9.0, 0.42], [166, 45, 32, 9.0, 0.42],
      [-174, 48, 24, 8.0, 0.38], [-8, 48, 25, 8.0, 0.38],
      [148, 49, 26, 8.0, 0.34], [32, 49, 27, 8.2, 0.36],
      [122, 52, 33, 9.0, 0.36], [58, 52, 33, 9.0, 0.36],
      [-136, 62, 48, 14.0, 0.40], [-72, 64, 52, 15.0, 0.40], [-104, 66, 44, 13.0, 0.36],
      [-164, 60, 38, 11.0, 0.32], [-16, 61, 38, 11.0, 0.32]
    ];
    defs.forEach(function (d, i) {
      var th = d[0] * Math.PI / 180;
      var r = d[1] + (rng() - 0.5) * 4;
      var x = Math.cos(th) * r, z = Math.sin(th) * r;
      var gy = S.land.heightAt(x, z);
      var mat = new THREE.SpriteMaterial({
        map: textures[i % textures.length], transparent: true, depthWrite: false,
        opacity: d[4], color: new THREE.Color('#f4fbfa'), fog: false
      });
      var sp = new THREE.Sprite(mat);
      var w = d[2], h = d[3];
      sp.scale.set(w, h, 1);
      sp.position.set(x, gy + h * 0.20, z);
      sp.renderOrder = 2;
      sp.userData = {
        baseX: x, baseY: gy + h * 0.20, baseZ: z, phase: rng() * Math.PI * 2,
        drift: 0.7 + rng() * 0.9, opacity: d[4]
      };
      sp.name = 'mist:' + i;
      group.add(sp); list.push(sp);
    });
    group.userData.list = list;
    return group;
  };

  // 雾带轻轻地飘、缓缓地呼吸；天空本身不动。
  SKY.update = function (skyGroup, time) {
    var mist = skyGroup && skyGroup.getObjectByName('mistDrifts');
    if (!mist || !mist.userData.list) return;
    mist.userData.list.forEach(function (sp) {
      var u = sp.userData;
      sp.position.x = u.baseX + Math.sin(time * 0.075 + u.phase) * u.drift;
      sp.position.y = u.baseY + Math.sin(time * 0.16 + u.phase * 1.7) * 0.16;
      sp.material.opacity = u.opacity * (0.86 + 0.14 * Math.sin(time * 0.21 + u.phase * 2.1));
    });
  };

  S.Sky = SKY;
})(window.SW3D);
