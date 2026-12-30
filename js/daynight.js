/* =========================================================
   昼夜：岛上现在是几点、天该是什么颜色。
   - sample(hours)：纯计算。给一个 0~24 的小时数，返回这一刻的天空、海水、日月、灯火、星星、滤镜。
   - init()：把算出来的东西写到页面上，并让时钟跟着本机时间一秒一秒走。
   想改日出日落的时间、或者配色，从这里改就够了。
   ========================================================= */
(function () {
  'use strict';
  window.SmallWorld = window.SmallWorld || {};

  // ---------- 一天里的关键时刻（本机当地时间的“几点钟”） ----------
  const DAY_START = 5.0;        // 05:00 天开始蒙蒙亮
  const DAY_FULL = 7.0;         // 07:00 完全亮透
  const DUSK_START = 17.0;      // 17:00 太阳开始偏西、天色转暖
  const NIGHT_FULL = 19.5;      // 19:30 完全入夜
  const SUNRISE = 5 + 40 / 60;  // 05:40 太阳从左边海平线升起
  const SUNSET = 18 + 30 / 60;  // 18:30 太阳落到右边海平线
  const MOONRISE = 18 + 48 / 60;// 18:48 月亮从右边升起
  const MOONSET = 5 + 48 / 60;  // 05:48 月亮从左边的晨光里落下
  const MOON_LEN = 11;          // 月亮在天空里待 11 小时

  const NAVY = [0.035, 0.075, 0.25]; // 夜色滤镜混进的月光蓝
  const WARM = [1.0, 0.70, 0.48];    // 清晨/黄昏给小岛披上的暖色

  // ---------- 小工具 ----------
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function smooth(a, b, x) {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function hex(h) {
    const s = h.replace('#', '');
    return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
  }
  function mix(a, b, t) {
    const u = clamp(t, 0, 1);
    return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
  }
  function mixRgba(a, b, t) {
    const u = clamp(t, 0, 1);
    return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u, a[3] + (b[3] - a[3]) * u];
  }
  function css(c) {
    return 'rgb(' + Math.round(c[0]) + ', ' + Math.round(c[1]) + ', ' + Math.round(c[2]) + ')';
  }
  function cssA(c) {
    return 'rgba(' + Math.round(c[0]) + ', ' + Math.round(c[1]) + ', ' + Math.round(c[2]) + ', ' + c[3].toFixed(3) + ')';
  }
  function num(v) { return (Math.abs(v) < 0.00005 ? 0 : v).toFixed(4); }

  // ---------- 配色表：[夜里, 白天, 清晨/黄昏的暖色, 暖色占比] ----------
  const SKY = {
    top:     [hex('#07122e'), hex('#3d94e0'), hex('#4c539c'), 0.58],
    mid:     [hex('#0f1c44'), hex('#6fc1f0'), hex('#a06fa8'), 0.66],
    low:     [hex('#1a2b58'), hex('#b9e6fb'), hex('#ffae7c'), 0.86],
    horizon: [hex('#293a68'), hex('#e8f8ff'), hex('#ffd49c'), 0.88]
  };
  const SEA = {
    top:    [hex('#0f2244'), hex('#9feaf0'), hex('#ffc991'), 0.80],
    mid:    [hex('#123057'), hex('#61c9e6'), hex('#e89a86'), 0.66],
    deep:   [hex('#133558'), hex('#339dcc'), hex('#916f9e'), 0.46],
    bottom: [hex('#0a1f3f'), hex('#1b6da3'), hex('#50538c'), 0.36]
  };
  // 三朵云各自的底色、夜里/暖光里的颜色和基础不透明度（沿用 v0.2 的云色）
  const CLOUDS = [
    { day: hex('#fffaf0'), night: hex('#5c6ca0'), warm: hex('#ffd8c4'), base: 0.90 },
    { day: hex('#fff6e6'), night: hex('#566698'), warm: hex('#ffd1be'), base: 0.82 },
    { day: hex('#fff0da'), night: hex('#526292'), warm: hex('#ffdcc8'), base: 0.78 }
  ];
  // 整个大看板娘的夜色：亮着的浅色墙、草地会被染成月光下的蓝灰
  const OVERLAY = {
    glowCenter: { day: [255, 236, 198, 0.62], night: [190, 210, 255, 0.46], warm: [255, 214, 170, 0.68] },
    glowMid:    { day: [255, 214, 160, 0.28], night: [120, 150, 230, 0.18], warm: [255, 170, 125, 0.34] },
    shadeA:     { day: [34, 74, 112, 0.62],  night: [8, 16, 42, 0.80],     warm: [72, 48, 96, 0.68] },
    shadeB:     { day: [22, 52, 88, 0.78],   night: [4, 8, 26, 0.90],      warm: [40, 28, 72, 0.82] },
    haloInner:  { day: [255, 246, 220, 0.92], night: [206, 222, 255, 0.82], warm: [255, 230, 196, 0.94] },
    haloOuter:  { day: [255, 228, 172, 0.42], night: [130, 160, 240, 0.36], warm: [255, 190, 140, 0.48] }
  };

  function stopColor(def, night, golden) {
    return css(mix(mix(def[0], def[1], night.d), def[2], night.golden * def[3]));
  }
  function overlayColor(def, night, golden) {
    const base = mixRgba(def.day, def.night, night.n);
    return cssA(mixRgba(base, def.warm, golden * 0.6));
  }

  // ---------- 太阳和月亮走到哪儿了 ----------
  function sunAt(t) {
    const p = (t - SUNRISE) / (SUNSET - SUNRISE);
    if (p <= 0 || p >= 1) return { x: 250, y: 580, opacity: 0, p: p };
    return {
      x: 250 + p * 1000,                              // 从左边海面升到右边海面
      y: 580 - Math.sin(Math.PI * p) * 430,           // 正午最高
      opacity: smooth(0, 0.04, p) * (1 - smooth(0.965, 1, p)),
      p: p
    };
  }
  function moonAt(t) {
    let q;
    if (t >= MOONRISE) q = (t - MOONRISE) / MOON_LEN;
    else if (t < MOONSET) q = (t + 24 - MOONRISE) / MOON_LEN; // 后半夜：过了零点还在天上
    else q = -1;
    if (q <= 0 || q >= 1) return { x: 1230, y: 575, opacity: 0, q: q };
    return {
      x: 1230 - q * 980,                              // 傍晚从右边升起，清晨从左边落下
      y: 575 - Math.sin(Math.PI * q) * 430,
      opacity: smooth(0, 0.045, q) * (1 - smooth(0.955, 1, q)),
      q: q
    };
  }
  // 两个时刻相差多少小时（结果在 -12 ~ 12 之间，用来跨零点算“离日出/日落还有多远”）
  function hoursApart(a, b) {
    let x = (a - b) % 24;
    if (x < -12) x += 24;
    if (x > 12) x -= 24;
    return x;
  }

  function phaseLabel(t) {
    if (t < 5) return '深夜';
    if (t < 7) return '清晨';
    if (t < 11.5) return '上午';
    if (t < 13.5) return '正午';
    if (t < 17) return '下午';
    if (t < 19.5) return '黄昏';
    return '夜晚';
  }

  // ---------- 纯计算：某一时刻的整个世界 ----------
  /**
   * @param {number} hours 0~24 的当地小时数（可以带小数，比如 18.0833 = 18:05）
   */
  function sample(hours) {
    const t = ((hours % 24) + 24) % 24;

    // 白天程度 d：0 = 深夜，1 = 亮透
    let d;
    if (t < DAY_START) d = 0;
    else if (t < DAY_FULL) d = smooth(DAY_START, DAY_FULL, t);
    else if (t < DUSK_START) d = 1;
    else if (t < NIGHT_FULL) d = 1 - smooth(DUSK_START, NIGHT_FULL, t);
    else d = 0;
    const n = 1 - d; // 夜晚程度

    // 金色时刻：日出前后、日落前后最浓
    const golden = Math.min(1, Math.max(
      Math.exp(-Math.pow(hoursApart(t, 6.05) / 0.9, 2)),
      Math.exp(-Math.pow(hoursApart(t, 17.95) / 1.15, 2))
    ));

    const night = { n: n, d: d, golden: golden };

    // ---- 天空、海水 ----
    const sky = {
      top: stopColor(SKY.top, night, golden),
      mid: stopColor(SKY.mid, night, golden),
      low: stopColor(SKY.low, night, golden),
      horizon: stopColor(SKY.horizon, night, golden)
    };
    const sea = {
      top: stopColor(SEA.top, night, golden),
      mid: stopColor(SEA.mid, night, golden),
      deep: stopColor(SEA.deep, night, golden),
      bottom: stopColor(SEA.bottom, night, golden)
    };

    // ---- 云、海鸥、波浪、花瓣 ----
    const clouds = CLOUDS.map(function (c) {
      const base = mix(mix(c.night, c.day, d), c.warm, golden * 0.82);
      return { fill: css(base), opacity: c.base * (1 - 0.56 * n) };
    });
    const birdsStroke = mix(mix(hex('#8799c2'), hex('#5c7d9c'), d), hex('#6b5a86'), golden * 0.4);
    const birdsOpacity = 1 - 0.78 * n;
    const wavesStroke = mix(mix(hex('#9db7e6'), hex('#eafcff'), d), hex('#ffe2c4'), golden * 0.6);
    const petalsOpacity = 1 - 0.58 * n;

    // ---- 前景夜色滤镜（feColorMatrix 的 4×5 矩阵）----
    // 夜里：每个颜色都往月光蓝里混 48%；黄昏：再轻轻覆一层暖色。正午时它就是“不变”。
    const k = 1 - 0.48 * n;
    const w = golden * 0.13;
    const gain = (1 - w) * k;
    const bias = [0, 1, 2].map(function (i) {
      return (1 - w) * (1 - k) * NAVY[i] + w * WARM[i];
    });
    const matrix = [
      num(gain), '0', '0', '0', num(bias[0]),
      '0', num(gain), '0', '0', num(bias[1]),
      '0', '0', num(gain), '0', num(bias[2]),
      '0', '0', '0', '1', '0'
    ].join(' ');

    // ---- 太阳 ----
    const sunGeo = sunAt(t);
    const warmSun = clamp(golden * 1.05, 0, 1); // 太阳越靠近海平线越橘
    const sun = {
      x: sunGeo.x, y: sunGeo.y, opacity: sunGeo.opacity,
      body: css(mix(hex('#fff6d6'), hex('#ffb35e'), warmSun)),
      core: css(mix(hex('#fffdf2'), hex('#ffe2a6'), warmSun)),
      haloInner: css(mix(hex('#fff9e0'), hex('#ffe0a0'), warmSun)),
      haloOuter: css(mix(hex('#ffe9b3'), hex('#ff9f7a'), warmSun)),
      glintColor: css(mix(hex('#ffedb8'), hex('#ffc475'), golden)),
      glowColor: css(mix(hex('#ffeac0'), hex('#ffc07d'), golden))
    };

    // ---- 月亮 ----
    const moonGeo = moonAt(t);
    const moonVisible = moonGeo.opacity * smooth(0.05, 0.45, n);

    // ---- 星星、萤火虫、灯火 ----
    const starsOpacity = Math.pow(n, 2) * 0.96;
    const firefliesOpacity = Math.pow(n, 1.7) * 0.95;
    const lamps = smooth(0.06, 0.82, n);
    const roundWindowFill = css(mix(hex('#ffe7a3'), hex('#ffe066'), lamps));
    const roomWindowFill = css(mix(hex('#ffe39b'), hex('#ffd95e'), lamps));

    // ---- 水面上的倒影：白天跟着太阳，夜里换成月亮 ----
    const useSun = sun.opacity >= moonVisible;
    const reflectX = useSun ? sun.x : (moonVisible > 0 ? moonGeo.x : 1128);
    const reflection = {
      x: reflectX,
      opacity: useSun ? sun.opacity * 0.92 : moonVisible * 0.80,
      glintsFill: useSun ? sun.glintColor : '#d7e5ff',
      glowFill: useSun ? sun.glowColor : '#c8d8ff'
    };

    // ---- 大看板娘展开时的背景配色 ----
    const overlay = {};
    Object.keys(OVERLAY).forEach(function (key) {
      overlay[key] = overlayColor(OVERLAY[key], night, golden);
    });

    // ---- 钟面 ----
    const hh = Math.floor(t + 1e-9);
    const mm = Math.floor((t - hh) * 60 + 1e-6);
    const phase = phaseLabel(t);

    return {
      hours: t,
      timeText: pad2(hh) + ':' + pad2(mm),
      time24: pad2(hh) + ':' + pad2(mm),
      phase: phase,
      // 钟面的日月图标/深蓝小牌等天真的暗下来再换（约 18:37 之后、清晨 05:43 之前），
      // 免得太阳还挂在天边、暮色正金的时候钟面就急着挂月亮
      isNight: n > 0.72,
      darkness: n,
      daylight: d,
      golden: golden,
      sky: sky,
      sea: sea,
      clouds: clouds,
      birds: { stroke: css(birdsStroke), opacity: birdsOpacity },
      waves: { stroke: css(wavesStroke) },
      petalsOpacity: petalsOpacity,
      landMatrix: matrix,
      sun: sun,
      moon: { x: moonGeo.x, y: moonGeo.y, opacity: moonVisible },
      reflection: reflection,
      starsOpacity: starsOpacity,
      firefliesOpacity: firefliesOpacity,
      lamps: { haloOpacity: lamps * 0.85, roundWindowFill: roundWindowFill, roomWindowFill: roomWindowFill },
      overlay: overlay
    };
  }

  // ---------- 跟着本机时间的“现在几点” ----------
  function currentHours(date) {
    return date.getHours() + date.getMinutes() / 60 + date.getSeconds() / 3600 + date.getMilliseconds() / 3600000;
  }

  /** 预览用：?t=18:05 或 ?t=22 → 返回 0~24 的小时数；没写或写错返回 null。 */
  function parsePreview(value) {
    if (value == null) return null;
    const m = /^(\d{1,2})(?::(\d{2}))?$/.exec(String(value).trim());
    if (!m) return null;
    const h = Number(m[1]);
    const min = m[2] === undefined ? 0 : Number(m[2]);
    if (h < 0 || h > 23 || min < 0 || min > 59) return null;
    return h + min / 60;
  }

  // ---------- 夜空里的小东西：星星和萤火虫 ----------
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const STAR_COLORS = ['#fdf6dd', '#ffffff', '#dfe9ff', '#fff3d6'];

  function seededRandom(seed) {
    let s = seed >>> 0;
    return function () {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function buildStars(group) {
    if (!group) return;
    // 三朵云常待的位置（云会慢慢漂 ±30 多，留一点余量），星星不往云里钻
    const cloudBoxes = [
      { x0: 55, x1: 400, y0: 115, y1: 235 },
      { x0: 640, x1: 920, y0: 85, y1: 190 },
      { x0: 330, x1: 685, y0: 235, y1: 345 }
    ];
    const rnd = seededRandom(20261230);
    let made = 0, guard = 0;
    while (made < 108 && guard < 4000) {
      guard += 1;
      const x = 6 + rnd() * 1428;
      const y = 10 + rnd() * 492;
      let insideCloud = false;
      for (let i = 0; i < cloudBoxes.length; i++) {
        const b = cloudBoxes[i];
        if (x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1) { insideCloud = true; break; }
      }
      if (insideCloud) continue;

      const size = rnd();
      const r = size < 0.72 ? 0.75 + size * 1.5 : 1.5 + (size - 0.72) * 3.4; // 多数是小点，少数亮一点
      const twinkle = rnd() < 0.34;
      const color = STAR_COLORS[Math.floor(rnd() * STAR_COLORS.length)];
      const baseOpacity = 0.4 + rnd() * 0.55;

      const star = document.createElementNS(SVG_NS, 'circle');
      star.setAttribute('cx', x.toFixed(1));
      star.setAttribute('cy', y.toFixed(1));
      star.setAttribute('r', r.toFixed(2));
      star.setAttribute('fill', color);
      if (twinkle) {
        star.setAttribute('class', 'star star--twinkle');
        star.setAttribute('opacity', num(Math.max(0.7, baseOpacity)));
        star.setAttribute('style', '--tw:' + (2.4 + rnd() * 3.4).toFixed(2) + 's;--td:' + (-rnd() * 5).toFixed(2) + 's');
      } else {
        star.setAttribute('opacity', num(baseOpacity));
      }
      group.appendChild(star);
      made += 1;
    }
  }

  function buildFireflies(group) {
    if (!group) return;
    // 草丛、树下、花旁、小屋前……都是它们爱晃的地方
    const spots = [
      [338, 618], [402, 592], [470, 646], [536, 676], [600, 614], [668, 636], [724, 604], [790, 678],
      [850, 620], [902, 690], [952, 696], [1112, 624], [1152, 668], [520, 700], [824, 698], [600, 666], [356, 588], [1030, 694]
    ];
    const rnd = seededRandom(20261231);
    const colors = ['#ffe680', '#fff2a0', '#eaffb0'];
    spots.forEach(function (pos) {
      const g = document.createElementNS(SVG_NS, 'g');
      g.setAttribute('class', 'firefly');
      const dx = (rnd() < 0.5 ? -1 : 1) * (8 + rnd() * 14);
      const dy = -(6 + rnd() * 12);
      g.setAttribute('style',
        '--dx:' + dx.toFixed(1) + 'px;--dy:' + dy.toFixed(1) + 'px;--dur:' + (4.8 + rnd() * 4.2).toFixed(2) + 's;--delay:' + (-rnd() * 6).toFixed(2) + 's');
      const glow = document.createElementNS(SVG_NS, 'circle');
      glow.setAttribute('class', 'firefly__glow');
      glow.setAttribute('cx', pos[0]);
      glow.setAttribute('cy', pos[1]);
      glow.setAttribute('r', (5 + rnd() * 3.4).toFixed(1));
      glow.setAttribute('fill', colors[Math.floor(rnd() * colors.length)]);
      glow.setAttribute('opacity', '.34');
      g.appendChild(glow);
      const core = document.createElementNS(SVG_NS, 'circle');
      core.setAttribute('cx', pos[0]);
      core.setAttribute('cy', pos[1]);
      core.setAttribute('r', (1.6 + rnd() * 0.9).toFixed(1));
      core.setAttribute('fill', '#fffbdc');
      g.appendChild(core);
      group.appendChild(g);
    });
  }

  // ---------- 接到页面上 ----------
  let active = null;

  function init() {
    const root = document.documentElement;
    const byId = function (id) { return document.getElementById(id); };

    const els = {
      clock: byId('clock'),
      clockTime: byId('clockTime'),
      clockPhase: byId('clockPhase'),
      stars: byId('stars'),
      moon: byId('moon'),
      sun: byId('sun'),
      sunBody: byId('sunBody'),
      sunCore: byId('sunCore'),
      reflection: byId('reflection'),
      seaGlow: byId('seaGlow'),
      glints: byId('glints'),
      lampHalo: byId('lampHalo'),
      roundWindow: byId('roundWindow'),
      roomWindow: byId('roomWindow'),
      fireflies: byId('fireflies'),
      landMatrix: byId('landMatrix'),
      waves: document.querySelector('.waves'),
      birds: document.querySelector('.birds'),
      petals: document.querySelector('.petals')
    };
    const stops = {
      skyTop: byId('skyTop'), skyMid: byId('skyMid'), skyLow: byId('skyLow'), skyHorizon: byId('skyHorizon'),
      seaTop: byId('seaTop'), seaMid: byId('seaMid'), seaDeep: byId('seaDeep'), seaBottom: byId('seaBottom'),
      haloInner: byId('haloInner'), haloOuter: byId('haloOuter')
    };
    const clouds = Array.prototype.slice.call(document.querySelectorAll('.cloud'));
    const shores = Array.prototype.slice.call(document.querySelectorAll('.shore'));

    buildStars(els.stars);
    buildFireflies(els.fireflies);

    const previewHours = parsePreview(new URLSearchParams(window.location.search).get('t'));
    let lastState = null;
    let timer = null;

    function apply(state) {
      lastState = state;

      // 钟面
      els.clockTime.textContent = state.timeText;
      els.clockTime.setAttribute('datetime', state.time24);
      els.clockPhase.textContent = state.phase;
      els.clock.classList.toggle('is-night', state.isNight);
      els.clock.setAttribute('title', previewHours === null ? '小岛的时间跟着你的电脑走' : '预览时间（地址里的 ?t=）');
      els.clock.setAttribute('aria-label', '小岛现在的时间：' + state.timeText + '，' + state.phase);

      // 天空与海水的渐变
      stops.skyTop.setAttribute('stop-color', state.sky.top);
      stops.skyMid.setAttribute('stop-color', state.sky.mid);
      stops.skyLow.setAttribute('stop-color', state.sky.low);
      stops.skyHorizon.setAttribute('stop-color', state.sky.horizon);
      stops.seaTop.setAttribute('stop-color', state.sea.top);
      stops.seaMid.setAttribute('stop-color', state.sea.mid);
      stops.seaDeep.setAttribute('stop-color', state.sea.deep);
      stops.seaBottom.setAttribute('stop-color', state.sea.bottom);

      // 云、海鸥、岸边远影、海浪、花瓣
      clouds.forEach(function (el, i) {
        const c = state.clouds[i];
        if (!c) return;
        el.setAttribute('fill', c.fill);
        el.setAttribute('opacity', num(c.opacity));
      });
      if (els.birds) {
        els.birds.setAttribute('stroke', state.birds.stroke);
        els.birds.setAttribute('opacity', num(state.birds.opacity));
      }
      shores.forEach(function (el) {
        el.style.opacity = num(Number(el.getAttribute('data-base-opacity') || 0.5) * (1 - 0.42 * state.darkness));
      });
      if (els.waves) els.waves.setAttribute('stroke', state.waves.stroke);
      if (els.petals) els.petals.style.opacity = num(state.petalsOpacity);

      // 前景：月光/暖色滤镜
      if (els.landMatrix) els.landMatrix.setAttribute('values', state.landMatrix);

      // 太阳
      if (els.sun) {
        els.sun.setAttribute('transform', 'translate(' + (state.sun.x - 1128).toFixed(2) + ' ' + (state.sun.y - 228).toFixed(2) + ')');
        els.sun.setAttribute('opacity', num(state.sun.opacity));
      }
      if (els.sunBody) els.sunBody.setAttribute('fill', state.sun.body);
      if (els.sunCore) els.sunCore.setAttribute('fill', state.sun.core);
      if (stops.haloInner) stops.haloInner.setAttribute('stop-color', state.sun.haloInner);
      if (stops.haloOuter) stops.haloOuter.setAttribute('stop-color', state.sun.haloOuter);

      // 月亮
      if (els.moon) {
        els.moon.setAttribute('transform', 'translate(' + state.moon.x.toFixed(2) + ' ' + state.moon.y.toFixed(2) + ')');
        els.moon.setAttribute('opacity', num(state.moon.opacity));
      }

      // 水面倒影
      if (els.reflection) {
        els.reflection.setAttribute('transform', 'translate(' + (state.reflection.x - 1128).toFixed(2) + ' 0)');
        els.reflection.setAttribute('opacity', num(state.reflection.opacity));
      }
      if (els.glints) els.glints.setAttribute('fill', state.reflection.glintsFill);
      if (els.seaGlow) els.seaGlow.setAttribute('fill', state.reflection.glowFill);

      // 星星、萤火虫、小屋灯火
      if (els.stars) els.stars.setAttribute('opacity', num(state.starsOpacity));
      if (els.fireflies) els.fireflies.setAttribute('opacity', num(state.firefliesOpacity));
      if (els.lampHalo) els.lampHalo.setAttribute('opacity', num(state.lamps.haloOpacity));
      if (els.roundWindow) els.roundWindow.setAttribute('fill', state.lamps.roundWindowFill);
      if (els.roomWindow) els.roomWindow.setAttribute('fill', state.lamps.roomWindowFill);

      // 展开后的大看板娘：连暖光一起换成月光
      root.style.setProperty('--overlay-glow-center', state.overlay.glowCenter);
      root.style.setProperty('--overlay-glow-mid', state.overlay.glowMid);
      root.style.setProperty('--overlay-shade-a', state.overlay.shadeA);
      root.style.setProperty('--overlay-shade-b', state.overlay.shadeB);
      root.style.setProperty('--portrait-glow-in', state.overlay.haloInner);
      root.style.setProperty('--portrait-glow-out', state.overlay.haloOuter);

      // 小小的大肥鱼：夜里稍微暗一点点，带一圈很淡的月光边
      root.style.setProperty('--sprite-bright', (1 - 0.10 * state.darkness).toFixed(3));
      root.style.setProperty('--sprite-sat', (1 - 0.12 * state.darkness).toFixed(3));
      root.style.setProperty('--sprite-glow', (state.darkness * 0.5).toFixed(3));
    }

    function tick() {
      apply(sample(currentHours(new Date())));
      timer = setTimeout(tick, 1000);
    }

    if (previewHours !== null) {
      // 预览模式：把天色定在 ?t= 指定的时刻，不跟着真实时间走
      apply(sample(previewHours));
    } else {
      tick();
    }

    const api = {
      previewHours: previewHours,
      getState: function () { return lastState; },
      stop: function () { if (timer) { clearTimeout(timer); timer = null; } }
    };
    active = api;
    return api;
  }

  window.SmallWorld.dayNight = {
    init: init,
    sample: sample,
    parsePreview: parsePreview,
    currentHours: currentHours,
    getState: function () { return active ? active.getState() : null; }
  };
})();
