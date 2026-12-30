/* =========================================================
   页面接线：把小世界里的小人、大看板娘、对话框和点击连起来。
   ========================================================= */
(function () {
  'use strict';

  const SW = window.SmallWorld;

  // ---------- 昼夜与世界时钟 ----------
  // 跟着本机时间走：天色、太阳月亮、星星、萤火虫和小屋的灯都在 js/daynight.js 里
  SW.dayNight.init();

  // ---------- 常量 ----------
  // 看板娘的动画素材是 342 × 337（透明底 WebP）；世界里的小人按这个大小显示（SVG 单位）
  const SMALL_W = 140;
  const SMALL_H = 138;
  const SPRITE_ANIM = 'assets/whale-maid.webp';        // 143 帧会动的小鲸鱼女仆
  const SPRITE_STILL = 'assets/whale-maid-still.png';  // 同一帧的静态图，系统要求减少动态时用
  const SVG_NS = 'http://www.w3.org/2000/svg';

  // 小人可以走的草地范围（世界 SVG 坐标，1440 × 900）
  const WALK_BOUNDS = { cx: 720, cy: 696, rx: 300, ry: 34 };

  // ---------- 元素 ----------
  const walker = document.getElementById('walker');
  const walkerShadow = walker.querySelector('.walker-shadow');
  const walkerMount = document.getElementById('walker-mount');
  const hint = document.getElementById('walker-hint');
  const overlay = document.getElementById('overlay');
  const closeBtn = document.getElementById('closeBtn');
  const lineText = document.getElementById('lineText');
  const portraitImg = document.getElementById('portraitImg');

  // ---------- 同一份动画，放进小人和大看板娘两处 ==========
  // 小人：SVG 里的 <image>，底边中点对准脚下的草地坐标 (0, 0)
  const smallSprite = document.createElementNS(SVG_NS, 'image');
  smallSprite.setAttribute('class', 'walker__sprite');
  smallSprite.setAttribute('x', -SMALL_W / 2);
  smallSprite.setAttribute('y', -SMALL_H);
  smallSprite.setAttribute('width', SMALL_W);
  smallSprite.setAttribute('height', SMALL_H);
  smallSprite.setAttribute('preserveAspectRatio', 'xMidYMax meet');
  smallSprite.setAttribute('aria-hidden', 'true');
  smallSprite.setAttribute('focusable', 'false');
  walkerMount.appendChild(smallSprite);

  const motionQuery = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;

  function applySpritePreference() {
    const src = motionQuery && motionQuery.matches ? SPRITE_STILL : SPRITE_ANIM;
    smallSprite.setAttribute('href', src);
    smallSprite.setAttributeNS('http://www.w3.org/1999/xlink', 'xlink:href', src);
    if (portraitImg) portraitImg.src = src;
  }

  applySpritePreference();

  if (motionQuery) {
    if (motionQuery.addEventListener) motionQuery.addEventListener('change', applySpritePreference);
    else if (motionQuery.addListener) motionQuery.addListener(applySpritePreference);
  }

  // ---------- 角色 ----------
  // 世界画面是按 1440×900 裁切铺满的；屏幕窄的时候（比如手机竖屏），
  // 两侧会被裁掉。把散步范围收进真正看得见的那块草地里，她就跑不丢。
  function visibleWalkBounds() {
    const vw = window.innerWidth || 1440;
    const vh = window.innerHeight || 900;
    const scale = Math.max(vw / 1440, vh / 900);
    const halfVisibleW = (vw / scale) / 2;
    return {
      cx: WALK_BOUNDS.cx,
      cy: WALK_BOUNDS.cy,
      rx: Math.max(46, Math.min(WALK_BOUNDS.rx, halfVisibleW - 88)),
      ry: WALK_BOUNDS.ry
    };
  }

  const whale = new SW.Character({
    bounds: visibleWalkBounds(),
    start: { x: 716, y: 702 }
  });
  whale.dir = 1;

  window.addEventListener('resize', function () {
    whale.setBounds(visibleWalkBounds());
  });

  // 暴露出来，浏览器控制台里可以直接看 / 调（测试、以后加功能都方便）
  SW.whale = whale;

  // ---------- 每帧渲染 ----------
  let lastTime = performance.now();

  function render(now) {
    const dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
    lastTime = now;

    whale.update(dt);

    const k = whale.scaleAt(whale.y);
    let bob = Math.sin(whale.phase * 2.1) * 1.1;   // 发呆时的呼吸起伏
    let lift = 0;

    if (whale.state === 'walk') {
      bob = -1 - Math.abs(Math.sin(whale.walkT * 9.2)) * 4.2; // 一颠一颠地走
    } else if (whale.state === 'expanded') {
      bob = 0;
    }

    if (whale.hopT > 0) {
      const p = 1 - whale.hopT / 0.5;               // 0 → 1
      lift = Math.sin(p * Math.PI) * 12;            // 轻轻跳一下
    }

    walker.setAttribute(
      'transform',
      'translate(' + whale.x.toFixed(2) + ' ' + (whale.y + bob - lift).toFixed(2) + ') ' +
      'scale(' + (whale.dir * k).toFixed(4) + ' ' + k.toFixed(4) + ')'
    );

    // 影子留在草地上，不跟着身体一起上下颠
    walkerShadow.setAttribute('cy', ((lift - bob) / k + 1).toFixed(2));

    // “点我”气泡跟着她头顶走
    hint.setAttribute('transform', 'translate(' + whale.x.toFixed(2) + ' ' + (whale.y - k * SMALL_H - 6).toFixed(2) + ')');

    requestAnimationFrame(render);
  }

  requestAnimationFrame(render);

  // ---------- 台词 ----------
  let openedBefore = false;
  let lastLine = '';
  let typingTimer = null;

  function pickLine() {
    const lines = SW.lines;
    if (!openedBefore) return lines.first;
    const pool = lines.again.filter(function (t) { return t !== lastLine; });
    return pool[Math.floor(Math.random() * pool.length)];
  }

  function stopTyping() {
    if (typingTimer) {
      clearInterval(typingTimer);
      typingTimer = null;
    }
  }

  function typeText(text) {
    stopTyping();
    const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      lineText.textContent = text;
      return;
    }
    let i = 0;
    lineText.textContent = '';
    typingTimer = setInterval(function () {
      i += 1;
      lineText.textContent = text.slice(0, i);
      if (i >= text.length) stopTyping();
    }, 46);
  }

  // ---------- 展开 / 收起 ----------
  let isOpen = false;
  let hideTimer = null;

  function openGreeting() {
    if (isOpen) return;
    isOpen = true;
    if (hideTimer) { clearTimeout(hideTimer); hideTimer = null; }

    whale.expand();
    document.body.classList.add('is-open', 'has-met');
    overlay.hidden = false;

    // 让浏览器先画出初始状态，再加 is-visible，过渡才会生效
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        if (isOpen) overlay.classList.add('is-visible');
      });
    });

    const text = pickLine();
    lastLine = text;
    openedBefore = true;
    typeText(text);

    closeBtn.focus({ preventScroll: true });
  }

  function closeGreeting() {
    if (!isOpen) return;
    isOpen = false;
    overlay.classList.remove('is-visible');
    document.body.classList.remove('is-open');
    stopTyping();
    whale.collapse();

    hideTimer = setTimeout(function () {
      if (!isOpen) overlay.hidden = true;
    }, 340);

    walker.focus({ preventScroll: true });
  }

  // ---------- 事件 ----------
  walker.addEventListener('click', function (e) {
    e.stopPropagation();
    openGreeting();
  });

  walker.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      openGreeting();
    }
  });

  overlay.addEventListener('click', closeGreeting);

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && isOpen) closeGreeting();
  });

  // 方便测试：SW.ui.open / SW.ui.close / SW.ui.isOpen
  SW.ui = {
    open: openGreeting,
    close: closeGreeting,
    isOpen: function () { return isOpen; }
  };
})();
