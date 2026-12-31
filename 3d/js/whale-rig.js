/* =========================================================
   whale-rig.js —— 3D 小岛上的大肥鱼“换动作”小组件
   · 静态内嵌首帧先顶上，等第一段动作视频能播了再淡入动画；
   · 每个动作是一段循环的透明 WebM（VP9 alpha），用 THREE.VideoTexture 当 Sprite 贴图；
   · 一个循环放完（偶尔多放一圈）就随机换下一个动作，四个动作不连着重复同一个；
   · 切换时两段动作交叉淡化 0.42 秒，身体不闪一下；
   · 向左走时用负的横向缩放把整块立牌镜像（外接框中心仍钉在原地）；
   · 设备不支持 / 减少动态效果 / file:// 直接打开时，只有静态立牌，页面照常能用。
   ========================================================= */
(function (S) {
  'use strict';

  var FADE_SEC = 0.42;        // 动作之间交叉淡化
  var EXTRA_LOOP_CHANCE = 0.22; // 偶尔让同一个动作多播一圈再换
  var BOOT_DELAY_MS = 280;    // 页面稳住后再加载第一段动作
  var STALL_MS = 12000;       // 一段视频 12 秒还没播起来就放弃它

  function nowMs() {
    return (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
  }

  function create(opts) {
    var scene = opts.scene;
    var animated = !!opts.animated && !!(opts.actions && opts.actions.length);
    var defs = animated ? Array.prototype.slice.call(opts.actions) : [];
    var stillMeta = opts.stillMeta || { scale: [4.2623, 4.2], center: [0.54678, 0] };
    var states = [];
    var cur = null;
    var fade = null;
    var pending = null;
    var pendingSince = 0;
    var booted = false;
    var bootTimer = null;
    var turnElapsed = 0;
    var turnLoops = 1;
    var actionStartedAt = 0;
    var history = [];
    var suspended = false;   // v0.6.0：长大版展开期间把 Q 版动作视频也停掉（世界都不画了，没必要再解码它们）

    // ---------- 静态首帧（占位 / 兜底 / 减少动态时长期显示） ----------
    var phTex = new THREE.TextureLoader().load(opts.still);
    var phMat = new THREE.SpriteMaterial({ map: phTex, transparent: true, alphaTest: 0.12, depthWrite: true, fog: false, opacity: 1 });
    var phSprite = new THREE.Sprite(phMat);
    phSprite.center.set(stillMeta.center[0], stillMeta.center[1]);
    phSprite.scale.set(stillMeta.scale[0], stillMeta.scale[1], 1);
    phSprite.position.set(opts.x, opts.y, opts.z);
    phSprite.renderOrder = 5;
    scene.add(phSprite);

    var placeholder = {
      id: 'still', label: '大肥鱼', placeholder: true,
      sprite: phSprite, mat: phMat, tex: phTex,
      baseSx: stillMeta.scale[0], baseSy: stillMeta.scale[1],
      ready: true, failed: false, loaded: true, loop: Infinity
    };
    states.push(placeholder);
    cur = placeholder;

    defs.forEach(function (def, i) {
      states.push({
        id: def.id, label: def.label || def.id, def: def, order: i + 1,
        placeholder: false, loaded: false, ready: false, failed: false,
        baseSx: def.scale[0], baseSy: def.scale[1], loop: def.loop
      });
    });

    function createVideoState(st) {
      if (st.loaded || st.failed) return;
      st.loaded = true;
      var video = document.createElement('video');
      video.className = 'whale-action-video';
      video.muted = true;
      video.defaultMuted = true;
      video.loop = true;
      video.playsInline = true;
      video.setAttribute('muted', '');
      video.setAttribute('playsinline', '');
      video.setAttribute('webkit-playsinline', '');
      video.setAttribute('aria-hidden', 'true');
      video.setAttribute('tabindex', '-1');
      video.preload = 'auto';
      try { video.disablePictureInPicture = true; } catch (e) {}
      video.src = st.def.src;

      var tex = new THREE.VideoTexture(video);
      tex.minFilter = THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.generateMipmaps = false;
      tex.wrapS = THREE.ClampToEdgeWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;

      var mat = new THREE.SpriteMaterial({ map: tex, transparent: true, alphaTest: 0.02, depthWrite: true, fog: false, opacity: 0 });
      var sp = new THREE.Sprite(mat);
      sp.center.set(st.def.center[0], st.def.center[1]);
      sp.scale.set(st.baseSx, st.baseSy, 1);
      sp.position.set(opts.x, opts.y, opts.z);
      sp.renderOrder = 5;
      sp.visible = false;
      scene.add(sp);

      st.video = video; st.tex = tex; st.mat = mat; st.sprite = sp;

      video.addEventListener('playing', function () {
        if (pending === st) commit(st);
      });
      video.addEventListener('canplay', function () {
        if (pending === st && video.paused && !document.hidden) attemptPlay(st);
      });
      video.addEventListener('error', function () {
        st.failed = true;
        if (pending === st) pending = null;
        if (cur === st) {
          // 正在显示的动作坏了：退回静态首帧，不影响其它动作
          if (fade) finishFadeNow();
          st.sprite.visible = false; st.mat.opacity = 0;
          cur = placeholder;
          placeholder.mat.opacity = 1; placeholder.sprite.visible = true;
          booted = false;
          if (bootTimer) clearTimeout(bootTimer);
          bootTimer = setTimeout(boot, 700);
        }
      });
      document.body.appendChild(video);
      try { video.load(); } catch (e) {}
    }

    function attemptPlay(st) {
      var v = st.video;
      if (!v || st.failed || suspended) return;
      try {
        if (v.readyState >= 1) v.currentTime = 0;
      } catch (e) {}
      var p;
      try { p = v.play(); } catch (e) { p = null; }
      if (p && typeof p.then === 'function') {
        p.then(function () {
          if (pending === st && v.readyState >= 2) commit(st);
        }).catch(function () {
          // 可能是浏览器还不让自动播放：等用户第一次点/按键时再试（见下方 resume）
        });
      }
    }

    function commit(st) {
      if (pending !== st || fade || st.failed) return;
      pending = null;
      var from = cur;
      st.ready = true;
      st.sprite.visible = true;
      st.mat.opacity = 0;
      if (from && from.mat) from.mat.opacity = 1;
      fade = { from: from, to: st, t: 0, dur: FADE_SEC, start: nowMs() };
      cur = st;
      turnElapsed = 0;
      turnLoops = Math.random() < EXTRA_LOOP_CHANCE ? 2 : 1;
      actionStartedAt = nowMs();
      history.push(st.id);
      S.whaleLastActionChange = { id: st.id, label: st.label, at: Date.now() };
    }

    function finishFadeNow() {
      if (!fade) return;
      var from = fade.from, to = fade.to;
      if (from && from !== to && from.mat) {
        from.mat.opacity = 0;
        if (from.sprite) from.sprite.visible = false;
        if (from.video) { try { from.video.pause(); } catch (e) {} }
      }
      if (to && to.mat) to.mat.opacity = 1;
      fade = null;
    }

    function pickRandom() {
      var pool = states.filter(function (s) { return !s.placeholder && !s.failed && s !== cur; });
      if (!pool.length) return null;
      return pool[Math.floor(Math.random() * pool.length)];
    }

    function selectState(st) {
      if (!animated || !st || st.placeholder || st.failed) return false;
      if (pending) return false;
      pending = st;
      pendingSince = nowMs();
      if (!st.loaded) createVideoState(st);
      attemptPlay(st);
      return true;
    }

    function resolveTarget(target) {
      if (typeof target === 'number') return states[target] || null;
      for (var i = 0; i < states.length; i++) if (states[i].id === target) return states[i];
      return null;
    }

    /** 换到指定动作（'heart' | 'cheer' | 'pout' | 'legacy'）；淡入淡出进行中或正在加载时返回 false。 */
    function select(target) {
      var st = resolveTarget(target);
      if (!st || st.placeholder) return false;
      if (st === cur && !fade && !pending) {
        // 同一个动作：从头再放
        if (st.video) { try { st.video.currentTime = 0; } catch (e) {} turnElapsed = 0; }
        return true;
      }
      return selectState(st);
    }

    /** 测试 / 演示用：不等淡化，直接切到某个动作并从头播放。 */
    function skipTo(target) {
      var st = resolveTarget(target);
      if (!animated || !st || st.placeholder || st.failed) return false;
      if (fade) finishFadeNow();
      pending = null;
      states.forEach(function (s) {
        if (s === st || s.placeholder) return;
        if (s.mat) { s.mat.opacity = 0; if (s.sprite) s.sprite.visible = false; }
        if (s.video) { try { s.video.pause(); } catch (e) {} }
      });
      if (!st.loaded) createVideoState(st);
      placeholder.mat.opacity = 0; placeholder.sprite.visible = false;
      st.sprite.visible = true; st.mat.opacity = 1; st.ready = true;
      cur = st; fade = null; booted = true;
      turnElapsed = 0; turnLoops = 1;
      actionStartedAt = nowMs();
      try { if (st.video.readyState >= 1) st.video.currentTime = 0; } catch (e) {}
      var p = null;
      try { p = st.video.play(); } catch (e) {}
      if (p && p.catch) p.catch(function () {});
      history.push(st.id);
      return true;
    }

    function boot() {
      bootTimer = null;
      if (!animated || booted) return;
      if (pending || fade) return;
      var pool = states.filter(function (s) { return !s.placeholder && !s.failed && s.id !== 'legacy'; });
      if (!pool.length) pool = states.filter(function (s) { return !s.placeholder && !s.failed; });
      if (!pool.length) return;
      booted = true;
      var st = pool[Math.floor(Math.random() * pool.length)];
      selectState(st);
    }

    function resume() {
      if (!animated || suspended) return;
      if (pending && pending.video && pending.video.paused && !pending.failed) attemptPlay(pending);
      else if (booted && cur && cur.video && cur.video.paused && !fade) {
        var p = cur.video.play();
        if (p && p.catch) p.catch(function () {});
      } else if (!booted) {
        boot();
      }
    }

    // 长大版看板娘展开时，Q 版鱼鱼被盖在身后、小岛也停止重绘：把她的动作视频一并暂停，
    // 别让 720×720 的透明 VP9 还在后台白白解码。收回后再从原来的动作继续。
    function suspend() {
      suspended = true;
      states.forEach(function (s) { if (s.video && !s.video.paused) { try { s.video.pause(); } catch (e) {} } });
    }
    function unsuspend() {
      if (!suspended) return;
      suspended = false;
      resume();
    }

    function update(dt) {
      if (!animated) return;
      if (fade) {
        // 用真实时钟推进淡化，低帧率设备上也还是 0.42 秒左右完成
        fade.t = (nowMs() - fade.start) / (fade.dur * 1000);
        var p = Math.min(1, fade.t);
        var e = p * p * (3 - 2 * p);
        if (fade.to && fade.to.mat) fade.to.mat.opacity = e;
        if (fade.from && fade.from.mat) fade.from.mat.opacity = 1 - e;
        if (p >= 1) finishFadeNow();
        return;
      }
      if (pending) {
        if (nowMs() - pendingSince > STALL_MS) {
          pending.failed = true;
          pending = null;
          if (cur === placeholder) {
            booted = false;
            if (bootTimer) clearTimeout(bootTimer);
            bootTimer = setTimeout(boot, 500);
          }
        }
        return;
      }
      if (!booted) return;
      if (cur && !cur.placeholder && cur.ready) {
        // 换动作也按真实时间算：一个循环放满（偶尔两圈）就换，低帧率时不会拖成两倍长
        turnElapsed = (nowMs() - actionStartedAt) / 1000;
        if (turnElapsed >= cur.loop * turnLoops) {
          turnElapsed = 0;
          actionStartedAt = nowMs();
          var next = pickRandom();
          if (next) selectState(next);
        }
      }
    }

    /** 每帧把可见立牌摆到角色脚下：位置、朝向镜像、走路时的小幅摇晃。 */
    function layout(x, y, z, dir, moving, elapsed) {
      var sx = dir < 0 ? -1 : 1;
      var wobble = moving ? Math.sin(elapsed * 9.2) * 0.035 : 0;
      for (var i = 0; i < states.length; i++) {
        var s = states[i];
        if (!s.sprite) continue;
        s.sprite.position.set(x, y, z);
        s.sprite.scale.set(sx * s.baseSx, s.baseSy, 1);
        s.mat.rotation = wobble;
      }
    }

    /** 射线命中当前显示的立牌（含首帧兜底）。 */
    function hitTest(raycaster) {
      var list = [];
      for (var i = 0; i < states.length; i++) {
        var s = states[i];
        if (s.sprite && s.sprite.visible && s.mat && s.mat.opacity >= 0.45) list.push(s.sprite);
      }
      if (!list.length) return false;
      return raycaster.intersectObjects(list, false).length > 0;
    }

    window.addEventListener('pointerdown', resume, { passive: true });
    window.addEventListener('keydown', resume, { passive: true });
    window.addEventListener('touchstart', resume, { passive: true });
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        states.forEach(function (s) { if (s.video) { try { s.video.pause(); } catch (e) {} } });
      } else {
        resume();
      }
    });

    bootTimer = setTimeout(boot, BOOT_DELAY_MS);

    return {
      placeholder: placeholder,
      placeholderSprite: phSprite,
      layout: layout,
      update: update,
      hitTest: hitTest,
      select: select,
      skipTo: skipTo,
      boot: boot,
      suspend: suspend,
      unsuspend: unsuspend,
      pickRandom: pickRandom,
      history: history,
      getActive: function () { return cur ? { id: cur.id, label: cur.label, placeholder: !!cur.placeholder } : null; },
      getState: function () {
        return {
          active: cur ? cur.id : null, pending: pending ? pending.id : null, fading: !!fade,
          booted: booted, history: history.slice(),
          turnElapsed: Math.round(turnElapsed * 100) / 100, turnLoops: turnLoops,
          states: states.map(function (s) {
            return { id: s.id, loaded: !!s.loaded, ready: !!s.ready, failed: !!s.failed, visible: !!(s.sprite && s.sprite.visible), opacity: s.mat ? Math.round(s.mat.opacity * 100) / 100 : null, t: s.video ? Math.round(s.video.currentTime * 100) / 100 : null, paused: s.video ? s.video.paused : null, rs: s.video ? s.video.readyState : null };
          })
        };
      }
    };
  }

  S.createWhaleRig = create;
})(window.SW3D || (window.SW3D = {}));
