/* =========================================================
   whale-speech.js —— 3D 小岛上那只 Q 版鱼鱼的几句碎碎念
   · 她在地图上发呆/散步时，隔一阵子自己嘀咕一句，小气泡跟着她头顶走；
   · 长大版展开期间不说话（气泡收起），收回后会说一句“变回来啦”；
   · 纯展示：不挡点击，不影响走路、镜头和寻路；减少动态效果时同样可用（只是不做淡入）。
   ========================================================= */
(function (S) {
  'use strict';

  var FIRST_DELAY = 3600;                       // 进岛后过一会儿先说第一句
  var GAP_MIN = 15000, GAP_MAX = 26000;         // 之后每次开口的间隔
  var HOLD_BASE = 2600, HOLD_PER_CHAR = 95;     // 气泡停留多久：字越多停越久

  var INTRO = '嗨～我是大肥鱼，这座小岛就是我的家。';
  var IDLE = [
    '今天的风暖乎乎的～要不要跟我去桥上走走？',
    '风车转啊转，看得我都想打个小盹…不行不行，还要散步呢。',
    '石台那边风景最好，就是台阶有点多。',
    '月池中间那小岛只站得下一棵树，我只好在岸上看它。',
    '点我一下，我能“唰”地长成大姑娘哦。',
    '小屋门口那棵老橘树，看着就酸酸甜甜的。',
    '溪水声哗啦哗啦的，听着听着肚子就饿了…',
    '走累了就站一会儿呗，反正小岛又不会跑。',
    '荷叶圆圆的好想躺上去…会不会咕嘟一下沉下去？'
  ];
  var BACK = [
    '呼——还是小小的时候自在。',
    '变回来啦，继续陪你逛小岛～',
    '长大一小会儿就够啦，这样走路轻快。'
  ];

  var el = null, txt = null;
  var curText = '', hideAt = 0, nextAt = 0, hideTimer = null;
  var wasGrown = false, backPending = false, introDone = false, lastLine = '';

  function isGrownOpen() {
    return !!(S.whaleShow && S.whaleShow.isOpen && S.whaleShow.isOpen());
  }

  function pick(pool) {
    var candidates = pool.filter(function (t) { return t !== lastLine; });
    if (!candidates.length) candidates = pool;
    var line = candidates[Math.floor(Math.random() * candidates.length)];
    lastLine = line;
    return line;
  }

  function hideNow() {
    curText = '';
    hideAt = 0;
    if (el) el.classList.remove('is-show');
    if (hideTimer) clearTimeout(hideTimer);
    hideTimer = setTimeout(function () {
      hideTimer = null;
      if (!curText && el) el.hidden = true;
    }, 260);
  }

  // 把气泡摆到 Q 版鱼鱼头顶上方；太靠边就收进屏幕里
  function place() {
    if (!el || !curText) return;
    var p = S.player;
    var sp = S.worldToScreen(p.x, p.visY + 4.7, p.z);
    var half = el.offsetWidth / 2 || 90;
    var x = Math.min(window.innerWidth - half - 8, Math.max(half + 8, sp.x));
    var y = Math.max(el.offsetHeight + 22, sp.y);
    el.style.left = Math.round(x) + 'px';
    el.style.top = Math.round(y) + 'px';
  }

  function show(text, now) {
    if (isGrownOpen()) return;
    curText = text;
    txt.textContent = text;
    el.hidden = false;
    el.classList.remove('is-show');
    place();
    // 先让浏览器按未展开的样子排一次版，再加 class 做淡入
    requestAnimationFrame(function () {
      if (curText === text) { el.classList.add('is-show'); place(); }
    });
    hideAt = now + HOLD_BASE + text.length * HOLD_PER_CHAR;
  }

  function tick(now) {
    requestAnimationFrame(tick);
    if (!el) return;
    var grown = isGrownOpen();
    if (grown) {
      if (!wasGrown) { wasGrown = true; hideNow(); }
      return;
    }
    if (wasGrown) {
      // 长大版收回了：稍等一下，让她“变回来”后冒一句
      wasGrown = false;
      backPending = true;
      nextAt = now + 700;
    }
    if (curText) {
      if (now >= hideAt) {
        hideNow();
        nextAt = now + GAP_MIN + Math.random() * (GAP_MAX - GAP_MIN);
      } else {
        place();
      }
    } else if (nextAt && now >= nextAt) {
      if (document.hidden || !S.player) { nextAt = now + 1500; return; }
      var line;
      if (!introDone) { introDone = true; line = INTRO; backPending = false; }
      else if (backPending) { backPending = false; line = pick(BACK); }
      else line = pick(IDLE);
      show(line, now);
    }
  }

  function boot() {
    el = document.getElementById('whaleSpeech');
    txt = document.getElementById('whaleSpeechText');
    if (!el || !txt || !S.worldToScreen || !S.player) return;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      // 减少动态时不做缩放动画，但气泡照常出现
      el.style.transition = 'none';
    }
    window.addEventListener('resize', function () { if (curText) place(); });
    nextAt = performance.now() + FIRST_DELAY;
    requestAnimationFrame(tick);
  }

  function waitReady() {
    if (S.ready) boot();
    else setTimeout(waitReady, 200);
  }
  if (document.readyState === 'complete') waitReady();
  else window.addEventListener('load', waitReady);
  setTimeout(function () { if (!el) waitReady(); }, 2600);
})(window.SW3D || (window.SW3D = {}));
