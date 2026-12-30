/* =========================================================
   角色模型：只管“她在哪、在干嘛”，不碰页面，也不管长什么样。
   想知道以后怎么加状态，读这一个类就够了。
   ========================================================= */
(function () {
  window.SmallWorld = window.SmallWorld || {};

  /**
   * @param {Object} options
   * @param {{cx:number, cy:number, rx:number, ry:number}} options.bounds 能走动的那块草地（SVG 坐标里的椭圆）
   * @param {{x:number, y:number}} options.start 初始位置
   */
  function Character(options) {
    this.bounds = options.bounds;
    this.x = options.start.x;
    this.y = options.start.y;
    this.dir = 1;          // 1 朝右，-1 朝左
    this.state = 'idle';   // idle 发呆 | walk 散步 | expanded 被点开、展开着
    this.timer = 1.0;      // 当前状态还剩多久
    this.target = null;    // 散步的目的地
    this.walkT = 0;        // 这一步走了多久（渲染时用来做一颠一颠）
    this.phase = Math.random() * Math.PI * 2; // 呼吸起伏的相位
    this.hopT = 0;         // 回到岛上时的小跳
    this.speed = 46;       // SVG 单位 / 秒
    this.onStateChange = null;
  }

  Character.prototype._setState = function (next) {
    if (this.state === next) return;
    this.state = next;
    if (typeof this.onStateChange === 'function') this.onStateChange(next);
  };

  /** 每帧调用一次；dt 是距上一帧的秒数。 */
  Character.prototype.update = function (dt) {
    this.phase += dt;
    if (this.hopT > 0) this.hopT = Math.max(0, this.hopT - dt);

    // 展开成看板娘时，世界里的她先停下不动
    if (this.state === 'expanded') return;

    if (this.state === 'idle') {
      this.timer -= dt;
      if (this.timer <= 0) this._pickTarget();
      return;
    }

    if (this.state === 'walk' && this.target) {
      const dx = this.target.x - this.x;
      const dy = this.target.y - this.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 0.5) { this._arrive(); return; }

      // 快到目的地时自然放慢一点，不要“咔”地停住
      const ease = dist < 28 ? Math.max(0.4, dist / 28) : 1;
      const step = Math.min(dist, this.speed * dt * ease);
      this.x += (dx / dist) * step;
      this.y += (dy / dist) * step;

      if (Math.abs(dx) > 1.5) this.dir = dx >= 0 ? 1 : -1;
      this.walkT += dt;

      if (step >= dist - 0.01) this._arrive();
    }
  };

  Character.prototype._arrive = function () {
    this.target = null;
    this.walkT = 0;
    this._setState('idle');
    this.timer = 1.5 + Math.random() * 3.2; // 发一会儿呆，再考虑去哪
  };

  /** 在草地椭圆里随机挑一个看得见的目的地。 */
  Character.prototype._pickTarget = function () {
    const b = this.bounds;
    for (let i = 0; i < 16; i++) {
      const angle = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * 0.9; // 开方：让整片草地被走到的机会更均匀
      const x = b.cx + Math.cos(angle) * b.rx * r;
      const y = b.cy + Math.sin(angle) * b.ry * r;
      if (Math.hypot(x - this.x, y - this.y) < 80) continue; // 太近了没意思
      this.target = { x: x, y: y };
      this.walkT = 0;
      this._setState('walk');
      return;
    }
    this.timer = 1.2; // 实在挑不到就再等等
  };

  /** 被点开：站住，让位给大看板娘。 */
  Character.prototype.expand = function () {
    this.target = null;
    this.walkT = 0;
    this._setState('expanded');
  };

  /** 收起：回到岛上，先小小跳一下，再继续发呆、散步。 */
  Character.prototype.collapse = function () {
    this.timer = 1.4;
    this.hopT = 0.5;
    this._setState('idle');
  };

  /** 换了屏幕大小之后，把散步范围换掉；正在走的话先停一下，重新挑路。 */
  Character.prototype.setBounds = function (bounds) {
    this.bounds = bounds;
    if (this.state === 'walk') {
      this.target = null;
      this.walkT = 0;
      this._setState('idle');
      this.timer = 0.2;
    }
  };

  /** 深度感：越靠前（y 越大）稍微大一点。 */
  Character.prototype.scaleAt = function (y) {
    const b = this.bounds;
    const t = Math.max(0, Math.min(1, (y - (b.cy - b.ry)) / (b.ry * 2)));
    return 0.86 + 0.14 * t;
  };

  window.SmallWorld.Character = Character;
})();
