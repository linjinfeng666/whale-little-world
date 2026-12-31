/* =========================================================
   main.js —— 3D 初版地图的主程序
   小岛已经落地：地面是一整张连续草甸，远处由雾遮住边界；场景和灯光按晨雾里的草甸来调。
   看板娘会循着路网走到核心区与雾边草甸上任何可站的地方。
   镜头：拖动环视、滚轮/双指/按钮缩放（最远可放到约 8.7 倍）、右键/Shift+拖动平移、F 跟随鱼鱼。
   ========================================================= */
(function (S) {
  'use strict';

  S.VERSION = '0.6.0';   // 与仓库根目录 VERSION、CHANGELOG.md 对应

  var canvas = document.getElementById('world');
  var loading = document.getElementById('loading');
  var hintBar = document.getElementById('hintBar');
  var toastEl = document.getElementById('toast');
  var followBtn = document.getElementById('followBtn');
  var zoomInBtn = document.getElementById('zoomIn');
  var zoomOutBtn = document.getElementById('zoomOut');

  // ---------- 渲染器 ----------
  var renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, powerPreference: 'high-performance' });
  } catch (err) {
    // 很老的浏览器/关掉了 WebGL：好好说一声，别只留一块黑屏
    var txt = loading && loading.querySelector('.loading__text');
    if (txt) txt.textContent = '这台设备暂时看不清小岛：浏览器没有打开 WebGL。换新版 Edge / Chrome 再试试吧。';
    canvas.style.background = 'linear-gradient(180deg,#1d4aa8,#58c9f6)';
    return;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  S.renderer = renderer;

  var scene = new THREE.Scene();
  var fogCfg = S.MAP.ground.fog;
  scene.fog = new THREE.Fog(new THREE.Color(fogCfg.color), fogCfg.near, fogCfg.far);
  S.scene = scene;

  var camera = new THREE.PerspectiveCamera(36, window.innerWidth / window.innerHeight, 0.6, 800);
  S.camera = camera;

  // ---------- 灯光：参考图那种暖阳晒在彩色小岛上的感觉 ----------
  var hemi = new THREE.HemisphereLight(new THREE.Color('#e2f3ff'), new THREE.Color('#ffd9b4'), 0.46);
  scene.add(hemi);

  var sun = new THREE.DirectionalLight(new THREE.Color('#fff0d2'), 0.72);
  sun.position.set(-32, 52, 26);
  sun.target.position.set(0, 1.0, -2.0);
  sun.castShadow = true;
  // 树、风车、小屋都放大了：阴影相机覆盖范围跟着放大，不然高处的树冠和风车帆投不下影子
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -50; sun.shadow.camera.right = 50;
  sun.shadow.camera.top = 50; sun.shadow.camera.bottom = -50;
  sun.shadow.camera.near = 8; sun.shadow.camera.far = 190;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.05;
  scene.add(sun); scene.add(sun.target);
  S.sun = sun;

  var fill = new THREE.DirectionalLight(new THREE.Color('#bfe6ff'), 0.13);
  fill.position.set(34, 22, -24);
  scene.add(fill);

  // ---------- 建世界 ----------
  var t0 = performance.now();
  var skyGroup = new THREE.Group(); skyGroup.name = 'skyGroup';
  skyGroup.add(S.Sky.buildDome());
  skyGroup.add(S.Sky.buildMistDrifts());
  scene.add(skyGroup);
  S.skyGroup = skyGroup;

  var terrain = S.Terrain.buildTerrain();
  scene.add(terrain);

  if (S.Water) {
    var water = S.Water.buildWater();
    scene.add(water);
  }
  if (S.Vegetation) {
    var veg = S.Vegetation.buildVegetation();
    scene.add(veg);
  }
  if (S.Structures) {
    var structs = S.Structures.buildStructures();
    scene.add(structs);
  }
  // 树木和灌木也放大了：把它们的位置交给 walk.js 当作"挡路圆"，重新烘焙一次可走网格
  if (S.Walk && S.Vegetation && S.Vegetation.obstacles) {
    S.Walk.addObstacles(S.Vegetation.obstacles);
    S.Walk.rebuild();
  }
  // 点地面时优先看得到的东西：水面、木桥桥面、石台、小屋……比只点“地形下面的底”准
  var pickables = [terrain];
  if (typeof water !== 'undefined' && water) pickables.push(water);
  if (typeof structs !== 'undefined' && structs) pickables.push(structs);

  // ---------- 看板娘：四种动作随机切换的小鲸鱼立牌 ----------
  var whale = null, whaleRig = null, whaleBlob = null;
  var player = {
    x: 0, z: 0, visY: 0, dir: 1, moving: false, path: null, wp: 0, dest: null,
    speed: 3.6, steps: 0
  };
  S.player = player;
  S.stats = { fps: 0 };

  var reducedMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  var lm = S.MAP.landmarks.whale;
  var wy = S.Walk.surfaceHeight(lm.x, lm.z);
  if (S.whaleStill && S.createWhaleRig) {
    // 什么时候启用动作视频：
    //  · 不能是“减少动态效果”偏好；
    //  · 浏览器要支持带透明通道的 WebM（Edge / Chrome / Firefox 桌面版可以；纯 Safari 不行，退回静态首帧）；
    //  · 页面要经 http(s) 打开（file:// 下视频贴图会被浏览器当成跨源、传不上 WebGL；双击直接打开仍能看静态立牌）。
    var whaleAnimated = false;
    if (!reducedMotion && S.whaleActions && S.whaleActions.length) {
      try {
        var probe = document.createElement('video');
        var canVp9 = !!(probe.canPlayType && probe.canPlayType('video/webm; codecs="vp9"'));
        var ua = navigator.userAgent || '';
        var isSafariOnly = /AppleWebKit/.test(ua) && /Safari/.test(ua) && !/Chrome|Chromium|CriOS|Edg|Android/.test(ua);
        whaleAnimated = canVp9 && !isSafariOnly && location.protocol !== 'file:';
      } catch (e) { whaleAnimated = false; }
    }
    whaleRig = S.createWhaleRig({
      scene: scene, still: S.whaleStill, stillMeta: S.whaleStillMeta,
      actions: S.whaleActions, animated: whaleAnimated,
      x: lm.x, y: wy + 0.03, z: lm.z
    });
    whale = whaleRig.placeholderSprite;
    S.whaleRig = whaleRig;
    S.whaleAnimated = whaleAnimated;
    player.x = lm.x; player.z = lm.z; player.visY = wy;

    // 地上的柔和影子跟着立牌一起放大（原来 1.35 × 0.62）
    var shadowTex = makeBlobShadow();
    whaleBlob = new THREE.Mesh(
      new THREE.PlaneGeometry(2.6, 1.17),
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.55, fog: false })
    );
    whaleBlob.rotation.x = -Math.PI / 2;
    whaleBlob.position.set(lm.x, wy + 0.05, lm.z - 0.02);
    whaleBlob.renderOrder = 3;
    scene.add(whaleBlob);
  }

  function makeBlobShadow() {
    var cv = document.createElement('canvas'); cv.width = cv.height = 128;
    var ctx = cv.getContext('2d');
    var g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
    g.addColorStop(0, 'rgba(20,40,80,0.55)');
    g.addColorStop(0.55, 'rgba(20,40,80,0.32)');
    g.addColorStop(1, 'rgba(20,40,80,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(cv);
  }

  // 目的地的小光圈：点下去就能看见鱼鱼要往哪儿走
  var marker = null;
  if (S.Walk) {
    marker = new THREE.Mesh(
      new THREE.RingGeometry(0.55, 0.72, 32),
      new THREE.MeshBasicMaterial({ color: new THREE.Color('#fff1a6'), transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide, fog: false })
    );
    marker.rotation.x = -Math.PI / 2;
    marker.renderOrder = 6;
    marker.visible = false;
    scene.add(marker);
  }

  // ---------- 镜头：高处的沙盘视角，可以拖、可以缩放、可以平移、也可以跟着鱼鱼 ----------
  // 落地后默认视角比原来稍低、稍远一点：能同时看到整座小岛、流到草甸里的两条溪和外围林带。
  var HOME = { x: 0, y: 0.4, z: 1.0, yaw: -0.035, pitch: 0.72, zoom: 1.12 };
  var ZOOM_MIN = 0.19, ZOOM_MAX = 1.55;       // 树冠放大抬高后，最近机位放到约 15 个单位，镜头不会钻进树冠里看穿模
  var YAW_LIMIT = 1.15, PITCH_MIN = 0.50, PITCH_MAX = 1.30;
  var FOLLOW_ZOOM = 0.42;                      // 点“跟随鱼鱼”时，如果还离得很远，就顺便拉近到这个距离
  var view = {
    target: new THREE.Vector3(HOME.x, HOME.y, HOME.z),
    goalTarget: new THREE.Vector3(HOME.x, HOME.y, HOME.z),
    yaw: HOME.yaw, pitch: HOME.pitch, zoom: HOME.zoom,
    goalYaw: HOME.yaw, goalPitch: HOME.pitch, goalZoom: HOME.zoom,
    baseDist: 80, fit: 1, following: false
  };
  S.view = view;

  function computeFit() {
    var aspect = window.innerWidth / Math.max(1, window.innerHeight);
    // 竖屏/窄屏时把镜头往后退，让整座岛仍然在画面里（封顶 3.3：特别窄的窗口里岛略宽一点，靠拖动/缩放看，
    // 不让镜头退到雾和地面都失去层次的地方）
    view.fit = Math.min(3.3, Math.max(1.0, 1.52 / aspect));
    // 最近机位始终对到同样的实际距离（约 9.2 个单位），所以竖屏时 zoom 的下限要按 fit 折算
    view.goalZoom = S.clamp(view.goalZoom, minZoom(), ZOOM_MAX);
    view.zoom = S.clamp(view.zoom, minZoom(), ZOOM_MAX);
  }
  function minZoom() { return ZOOM_MIN / Math.max(1, view.fit); }
  function applyCamera() {
    var dist = view.baseDist * view.fit * view.zoom;
    var cp = Math.cos(view.pitch), sp = Math.sin(view.pitch);
    var x = view.target.x + Math.sin(view.yaw) * cp * dist;
    var z = view.target.z + Math.cos(view.yaw) * cp * dist;
    var y = view.target.y + sp * dist;
    camera.position.set(x, y, z);
    camera.lookAt(view.target);
  }
  // 雾的远近跟着相机到目标的距离走：桌面默认机位用配置里的 94/168；
  // 竖屏把镜头推远时，雾也一起退远，这样岛仍然清晰，±320 的地面边缘却始终在完全遮蔽之外。
  function updateFogForCamera() {
    if (!scene.fog) return;
    var dist = camera.position.distanceTo(view.target);
    scene.fog.near = Math.max(fogCfg.near, dist * fogCfg.nearFactor);
    scene.fog.far = Math.max(fogCfg.far, dist * fogCfg.farFactor);
  }
  computeFit();
  applyCamera();
  updateFogForCamera();

  // ---------- 小提示 ----------
  var toastTimer = 0;
  function showToast(text) {
    S.ui = S.ui || {}; S.ui.lastToast = text;
    if (!toastEl) return;
    toastEl.textContent = text;
    toastEl.classList.add('is-show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('is-show'); }, 2600);
  }
  function hideToast() {
    clearTimeout(toastTimer);
    if (toastEl) toastEl.classList.remove('is-show');
  }
  function markInteracted() {
    interacted = true;
    if (hintBar) hintBar.classList.add('is-dim');
  }
  function updateFollowUI() {
    if (!followBtn) return;
    followBtn.classList.toggle('is-on', view.following);
    followBtn.setAttribute('aria-pressed', view.following ? 'true' : 'false');
    var lbl = followBtn.querySelector('.follow__label');
    if (lbl) lbl.textContent = view.following ? '正在跟鱼鱼' : '跟随鱼鱼';
  }
  function setFollowing(on) {
    if (!S.Walk || !whale) return;
    view.following = !!on;
    if (view.following) {
      var followZoom = FOLLOW_ZOOM / Math.max(1, view.fit);
      if (view.goalZoom > followZoom) view.goalZoom = followZoom;
      var fy = S.Walk.surfaceHeight(player.x, player.z);
      view.goalTarget.set(player.x, fy + 2.1, player.z);
    }
    updateFollowUI();
    markInteracted();
  }
  function zoomBy(factor) {
    view.goalZoom = S.clamp(view.goalZoom * factor, minZoom(), ZOOM_MAX);
    markInteracted();
  }
  function resetView() {
    if (tapTimer) { clearTimeout(tapTimer); tapTimer = null; }
    view.following = false;
    updateFollowUI();
    view.goalTarget.set(HOME.x, HOME.y, HOME.z);
    view.goalYaw = HOME.yaw; view.goalPitch = HOME.pitch; view.goalZoom = HOME.zoom;
    hideToast();
  }

  // 右键 / Shift+左键拖动：平移镜头看的那块地面（松开“跟随”）
  var panMin = (S.MAP.ground.walkRadius || 46) - 4; // 可以平移到外围草甸边上，但不追到雾外
  function panBy(dx, dy) {
    if (!S.Walk) return;
    if (view.following) { view.following = false; updateFollowUI(); }
    var dist = view.baseDist * view.fit * view.zoom;
    var wpp = 2 * Math.tan(camera.fov * Math.PI / 360) * dist / Math.max(1, window.innerHeight);
    var yaw = view.goalYaw;
    var rx = Math.cos(yaw), rz = -Math.sin(yaw);       // 镜头右方向在地面上的投影
    var fx = -Math.sin(yaw), fz = -Math.cos(yaw);      // 镜头看向的方向在地面上的投影
    var gx = view.goalTarget.x - rx * dx * wpp + fx * dy * wpp;
    var gz = view.goalTarget.z - rz * dx * wpp + fz * dy * wpp;
    gx = S.clamp(gx, -panMin, panMin); gz = S.clamp(gz, -panMin, panMin);
    view.goalTarget.x = gx; view.goalTarget.z = gz;
    view.goalTarget.y = Math.max(0.4, S.Walk.surfaceHeight(gx, gz) + 1.6);
  }

  // ---------- 点地面 → 找路 → 让鱼鱼走过去 ----------
  var raycaster = new THREE.Raycaster();
  var ndc = new THREE.Vector2();

  function whaleHitAt(clientX, clientY) {
    if (!whaleRig) return false;
    var rect = canvas.getBoundingClientRect();
    ndc.set(((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1, -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    return whaleRig.hitTest(raycaster);
  }

  function beginMove(tx, tz) {
    if (!S.Walk || !whale) return { ok: false, reason: 'not-ready' };
    var res = S.Walk.route(player.x, player.z, tx, tz);
    S.lastRoute = res;
    if (!res.ok) {
      if (res.reason === 'outside') showToast('那边雾太浓啦，鱼鱼看不清路，只在草甸这边走～');
      else showToast('那边鱼鱼暂时绕不过去…');
      return res;
    }
    player.path = res.points;
    player.wp = 1;
    player.moving = true;
    player.dest = { x: res.dest.x, z: res.dest.z };
    S.stats.moves = (S.stats.moves || 0) + 1;
    if (marker) {
      marker.position.set(res.dest.x, res.dest.y + 0.09, res.dest.z);
      marker.visible = true;
    }
    markInteracted();
    var msg = null;
    if (res.clickKind === S.Walk.KINDS.WATER) msg = '那儿是水面，鱼鱼走到岸边等你～';
    else if (res.clickKind === S.Walk.KINDS.BLOCK) msg = '那儿被挡住了，鱼鱼在旁边的空地等你～';
    else if (res.clickKind === S.Walk.KINDS.OUT) msg = '那边雾太浓啦，鱼鱼走到雾边看得清的地方等你～';
    else if (res.snapped) msg = '那儿站不下，鱼鱼走到最近的空地～';
    if (msg) showToast(msg); else hideToast();
    return res;
  }

  function tapAt(clientX, clientY) {
    if (!S.Walk || !whale) return;
    var rect = canvas.getBoundingClientRect();
    ndc.set(((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1, -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    // 点中鱼鱼本人 → 展开大看板娘；点别处还是照旧走过去
    if (whaleRig && whaleRig.hitTest(raycaster)) {
      S.lastTap = { hit: true, whale: true };
      if (S.whaleShow) S.whaleShow.open();
      return;
    }
    var hits = raycaster.intersectObjects(pickables, true).filter(function (h) { return h.object && h.object.isMesh && h.object.visible !== false; });
    if (!hits.length) {
      S.lastTap = { hit: false };
      showToast('雾里看不清路，鱼鱼只在草甸上走～');
      return;
    }
    var hp = hits[0].point;
    S.lastTap = { hit: true, x: hp.x, z: hp.z };
    beginMove(hp.x, hp.z);
  }

  // ---------- 交互 ----------
  var pointers = new Map();
  var dragging = false, lastX = 0, lastY = 0, pinchDist = 0;
  var panId = null, panX = 0, panY = 0;
  var downInfo = null, tapTimer = null;
  var interacted = false;

  canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  canvas.addEventListener('pointerdown', function (e) {
    if (tapTimer) { clearTimeout(tapTimer); tapTimer = null; }
    canvas.style.cursor = '';
    // 右键 / Shift+左键：平移镜头
    if ((e.pointerType === 'mouse' && e.button === 2) || (e.pointerType === 'mouse' && e.button === 0 && e.shiftKey)) {
      panId = e.pointerId; panX = e.clientX; panY = e.clientY;
      try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
      canvas.classList.add('grabbing');
      markInteracted();
      return;
    }
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) {
      dragging = true; lastX = e.clientX; lastY = e.clientY;
      downInfo = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), moved: 0, multi: false };
      try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
      canvas.classList.add('grabbing');
    } else if (pointers.size === 2) {
      var arr = Array.from(pointers.values());
      pinchDist = Math.hypot(arr[0].x - arr[1].x, arr[0].y - arr[1].y);
      dragging = false;
      if (downInfo) downInfo.multi = true;
    }
    markInteracted();
  });
  canvas.addEventListener('pointermove', function (e) {
    if (panId === e.pointerId) {
      var pdx = e.clientX - panX, pdy = e.clientY - panY;
      panX = e.clientX; panY = e.clientY;
      panBy(pdx, pdy);
      return;
    }
    if (pointers.size === 0) {
      // 只是鼠标滑过：经过鱼鱼时变成手型，提示她可以点
      canvas.style.cursor = whaleHitAt(e.clientX, e.clientY) ? 'pointer' : '';
      return;
    }
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (downInfo && downInfo.id === e.pointerId) {
      downInfo.moved = Math.max(downInfo.moved, Math.hypot(e.clientX - downInfo.x, e.clientY - downInfo.y));
    }
    if (pointers.size === 2) {
      var arr = Array.from(pointers.values());
      var d = Math.hypot(arr[0].x - arr[1].x, arr[0].y - arr[1].y);
      if (pinchDist > 0 && d > 1) view.goalZoom = S.clamp(view.goalZoom * (pinchDist / d), minZoom(), ZOOM_MAX);
      pinchDist = d;
      return;
    }
    if (!dragging) return;
    var dx = e.clientX - lastX, dy = e.clientY - lastY;
    lastX = e.clientX; lastY = e.clientY;
    view.goalYaw = S.clamp(view.goalYaw - dx * 0.0042, -YAW_LIMIT, YAW_LIMIT);
    view.goalPitch = S.clamp(view.goalPitch + dy * 0.0036, PITCH_MIN, PITCH_MAX);
  });
  canvas.addEventListener('pointerleave', function () { canvas.style.cursor = ''; });
  function endPointer(e) {
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinchDist = 0;
    if (pointers.size === 0) {
      dragging = false;
      canvas.classList.remove('grabbing');
    } else {
      var only = pointers.values().next().value;
      lastX = only.x; lastY = only.y; dragging = true;
    }
  }
  canvas.addEventListener('pointerup', function (e) {
    if (panId === e.pointerId) {
      panId = null;
      canvas.classList.remove('grabbing');
      return;
    }
    if (!pointers.has(e.pointerId)) return;
    var info = downInfo && downInfo.id === e.pointerId ? downInfo : null;
    endPointer(e);
    if (!info) return;
    var moved = Math.max(info.moved, Math.hypot(e.clientX - info.x, e.clientY - info.y));
    var dur = performance.now() - info.t;
    if (pointers.size === 0) downInfo = null;
    if (info.multi) return;
    if (moved <= 7 && dur < 700) {
      // 等一小会儿：如果是双击复位，就不要再走一步了
      var px = e.clientX, py = e.clientY;
      if (tapTimer) clearTimeout(tapTimer);
      tapTimer = setTimeout(function () { tapTimer = null; tapAt(px, py); }, 230);
    }
  });
  canvas.addEventListener('pointercancel', function (e) {
    if (panId === e.pointerId) { panId = null; canvas.classList.remove('grabbing'); return; }
    endPointer(e);
    if (downInfo && downInfo.id === e.pointerId) downInfo = null;
  });
  canvas.addEventListener('wheel', function (e) {
    // 按着 Ctrl（或 Mac 的 Command）滚轮 / 触控板捏合：留给浏览器自己的页面缩放，不拦
    if (e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    var delta = e.deltaY;
    if (e.deltaMode === 1) delta *= 18;
    else if (e.deltaMode === 2) delta *= 600;
    view.goalZoom = S.clamp(view.goalZoom * Math.exp(delta * 0.0011), minZoom(), ZOOM_MAX);
    markInteracted();
  }, { passive: false });
  canvas.addEventListener('dblclick', function (e) {
    if (e && e.preventDefault) e.preventDefault();
    resetView();
  });
  window.addEventListener('keydown', function (e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    var k = e.key;
    if (S.whaleShow && S.whaleShow.isOpen()) {
      if (k === 'Escape') S.whaleShow.close();
      return;
    }
    if (k === 'r' || k === 'R' || k === 'Home') resetView();
    else if (k === 'f' || k === 'F') setFollowing(!view.following);
    else if (k === '+' || k === '=') zoomBy(1 / 1.25);
    else if (k === '-' || k === '_') zoomBy(1.25);
  });
  if (zoomInBtn) zoomInBtn.addEventListener('click', function () { zoomBy(1 / 1.22); });
  if (zoomOutBtn) zoomOutBtn.addEventListener('click', function () { zoomBy(1.22); });
  if (followBtn) followBtn.addEventListener('click', function () { setFollowing(!view.following); });
  window.addEventListener('resize', function () {
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    camera.aspect = window.innerWidth / Math.max(1, window.innerHeight);
    camera.updateProjectionMatrix();
    computeFit();
  });

  // ---------- 点鱼鱼 → 屏幕右边展开长大版看板娘 ----------
  // 透明整屏点击层（无底板、无模糊、不动镜头），逻辑与气泡/星光粒子都在 grown-show.js 里。
  var grownShow = S.setupGrownShow ? S.setupGrownShow({ reducedMotion: reducedMotion }) : null;
  S.grownShow = grownShow;
  S.whaleShow = grownShow || { open: function () {}, close: function () {}, isOpen: function () { return false; } };

  // 给实拍/自动化测试用的投影小工具：世界坐标 → 屏幕像素
  S.worldToScreen = function (x, y, z) {
    var v = new THREE.Vector3(x, y, z).project(camera);
    return { x: (v.x * 0.5 + 0.5) * window.innerWidth, y: (-v.y * 0.5 + 0.5) * window.innerHeight };
  };
  S.groundToScreen = function (x, z) {
    var y = S.Walk ? S.Walk.surfaceHeight(x, z) : S.land.heightAt(x, z);
    return S.worldToScreen(x, y, z);
  };
  S.beginMove = beginMove;
  S.tapAt = tapAt;
  S.resetView = resetView;
  S.setFollowing = setFollowing;
  S.zoomBy = zoomBy;

  // ---------- 鱼鱼每帧的动作：沿路线走路、贴地、过桥、上石台 ----------
  function updatePlayer(dt, elapsed) {
    if (!whale) return;
    var gy = S.Walk.surfaceHeight(player.x, player.z);
    var hop = 0;
    if (player.moving && player.path && player.wp < player.path.length) {
      var remain = player.speed * dt;
      var movedDist = 0;
      while (remain > 0 && player.wp < player.path.length) {
        var p = player.path[player.wp];
        var dx = p.x - player.x, dz = p.z - player.z;
        var d = Math.hypot(dx, dz);
        if (d < 1e-5) { player.wp++; continue; }
        var step = Math.min(remain, d);
        player.x += dx / d * step; player.z += dz / d * step;
        remain -= step; movedDist += step;
        if (Math.abs(dx) / d > 0.05) player.dir = dx > 0 ? 1 : -1;
        if (step >= d - 1e-6) player.wp++; else break;
      }
      gy = S.Walk.surfaceHeight(player.x, player.z);
      player.steps += movedDist;
      if (player.wp >= player.path.length) {
        player.moving = false; player.path = null; player.wp = 0; player.dest = null;
        if (marker) marker.visible = false;
        S.stats.arrived = (S.stats.arrived || 0) + 1;
      }
    }
    // 脚底高度平滑跟随：上台地、上桥、上拼花石台时不会一帧弹上去
    var ky = 1 - Math.exp(-dt * 16);
    player.visY += (gy - player.visY) * ky;
    if (Math.abs(gy - player.visY) < 0.002) player.visY = gy;
    if (player.moving) {
      hop = Math.abs(Math.sin(elapsed * 9.2)) * 0.12 + Math.abs(Math.sin(elapsed * 4.6)) * 0.035;
      if (reducedMotion) hop *= 0.35;
    } else {
      hop = Math.sin(elapsed * 1.7) * 0.035;
    }
    // 静态首帧、正在淡入淡出的两段动作一起摆到脚下；往左走时整块镜像
    if (whaleRig) whaleRig.layout(player.x, player.visY + 0.03 + hop, player.z, player.dir, player.moving, elapsed);
    if (whaleBlob) {
      whaleBlob.position.set(player.x, gy + 0.05, player.z - 0.02);
      var bs = 1 - Math.min(0.16, hop * 0.9);
      whaleBlob.scale.set(bs, bs, 1);
    }
    if (marker && marker.visible) {
      var ms = 1 + 0.16 * Math.sin(elapsed * 5.2);
      marker.scale.set(ms, ms, ms);
      marker.material.opacity = 0.62 + 0.28 * Math.sin(elapsed * 5.2);
      marker.position.y = S.Walk.surfaceHeight(marker.position.x, marker.position.z) + 0.09;
    }
  }

  // ---------- 主循环 ----------
  var clock = new THREE.Clock();
  var elapsed = 0;
  var frames = 0;
  var fpsT = 0;
  var grownWasOpen = false;   // 上一帧看板娘是否展开（用来在开/关的那一帧暂停、恢复 Q 版鱼鱼的动作视频）

  function frame() {
    requestAnimationFrame(frame);
    var raw = Math.min(0.06, clock.getDelta());
    var grownOpen = !!(S.grownShow && S.grownShow.isOpen && S.grownShow.isOpen());
    if (grownOpen !== grownWasOpen) {
      grownWasOpen = grownOpen;
      // 展开：Q 版鱼鱼的动作视频也暂停（她的 rAF 还在走，但世界已经停止重绘，她看不见了）；
      // 收回：恢复她原来的动作，世界接着画。无论从哪条路径开/关（点击、Esc、脚本调用）都在这里统一处理。
      if (grownOpen) { if (whaleRig && whaleRig.suspend) whaleRig.suspend(); }
      else if (whaleRig && whaleRig.unsuspend) whaleRig.unsuspend();
    }
    if (grownOpen) {
      // v0.6.0：长大版立绘展开期间，3D 小岛彻底停止重绘（不再以 30 帧“陪跑”）。
      // 画面就冻结在点开前的最后一帧当背景，省下的 GPU/CPU 全留给立绘的翻页和粒子；
      // 世界时间也一起停住，收回后从停住的地方继续，镜头和鱼鱼不会瞬移。
      return;
    }
    var dt = Math.min(0.09, raw);
    elapsed += dt;

    // 镜头顺滑地追上目标值
    var k = 1 - Math.exp(-dt * 7.5);
    if (view.following && whale && S.Walk) {
      var fy = S.Walk.surfaceHeight(player.x, player.z);
      view.goalTarget.set(player.x, fy + 2.1, player.z);
    }
    view.yaw += (view.goalYaw - view.yaw) * k;
    view.pitch += (view.goalPitch - view.pitch) * k;
    view.zoom += (view.goalZoom - view.zoom) * k;
    view.target.lerp(view.goalTarget, view.following ? 1 - Math.exp(-dt * 9) : k);
    // 没人动的时候，镜头几乎察觉不到地呼吸一下
    var breath = (interacted || reducedMotion) ? 0 : Math.sin(elapsed * 0.22) * 0.022;
    var savedYaw = view.yaw;
    view.yaw = savedYaw + breath;
    applyCamera();
    updateFogForCamera();
    view.yaw = savedYaw;

    updatePlayer(dt, elapsed);
    if (whaleRig) whaleRig.update(dt, elapsed);
    S.Sky.update(skyGroup, elapsed);
    if (S.Water) S.Water.update(elapsed);
    if (S.Vegetation && S.Vegetation.update) S.Vegetation.update(elapsed, dt);
    if (S.Structures && S.Structures.update) S.Structures.update(elapsed, dt);

    renderer.render(scene, camera);
    S.stats.worldFrames = (S.stats.worldFrames || 0) + 1;   // 已绘制的小岛帧数（回归测试用来确认展开期间真的停了）

    frames++;
    if (elapsed - fpsT > 0.5) {
      S.stats.fps = frames / (elapsed - fpsT);
      frames = 0; fpsT = elapsed;
    }
  }

  // 等一下贴图解码（看板娘）和第一帧渲染，再把加载遮罩淡掉
  var started = false;
  function start() {
    if (started) return; started = true;
    S.ready = true;
    S.buildMs = Math.round(performance.now() - t0);
    frame();
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        if (loading) loading.classList.add('is-hidden');
        document.body.classList.add('is-ready');
      });
    });
  }
  // 看板娘贴图从 data URI 解码几乎立刻完成，但给它一点点时间
  if (document.readyState === 'complete') setTimeout(start, 60);
  else window.addEventListener('load', function () { setTimeout(start, 60); });
  // 保险：万一 load 已经错过
  setTimeout(start, 2500);
})(window.SW3D);
