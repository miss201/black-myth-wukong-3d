/* ===================== 主程序 · 状态机 =====================
 * title -> intro(演出) -> tutorial(两波教学) -> bossIntro(登场)
 *  -> boss(两阶段决战) -> victory / dead -> 再战
 * 子弹时间（闪身）、竖屏 3D 相机、Canvas HUD 覆盖层、触屏/键鼠双输入。
 * =========================================================== */

class Game {
  constructor(opts) {
    opts = opts || {};
    this.isWx = !!opts.isWx;
    var fv = typeof window !== 'undefined' && window.__MM_VIEWPORT;
    this.logicW = opts.width || (fv && fv.w) || (typeof window !== 'undefined' && window.innerWidth) || 414;
    this.logicH = opts.height || (fv && fv.h) || (typeof window !== 'undefined' && window.innerHeight) || 736;
    this.dpr = opts.dpr || Math.min((typeof window !== 'undefined' && window.devicePixelRatio) || 1, 2);

    /* ---- 渲染器 ---- */
    this.canvas = opts.canvas || document.createElement('canvas');
    if (!this.isWx) {
      this.canvas.style.width = this.logicW + 'px';
      this.canvas.style.height = this.logicH + 'px';
      this.canvas.style.display = 'block';
      document.body.style.margin = '0';
      document.body.style.background = '#050608';
      document.body.style.overflow = 'hidden';
      if (!this.canvas.parentNode) document.body.appendChild(this.canvas);
    } else {
      this.canvas.width = Math.round(this.logicW * this.dpr);
      this.canvas.height = Math.round(this.logicH * this.dpr);
    }

    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true });
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(this.logicW, this.logicH, !this.isWx);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.65;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(72, this.logicW / this.logicH, 0.1, 600);
    this.clock = new THREE.Clock();
    // 随主角移动的暖光，避免暗黑国风场景里角色糊成一团黑
    this.heroLight = new THREE.PointLight(0xffc48a, 12, 18, 2);
    this.heroLight.position.set(0, 3, 9);
    this.scene.add(this.heroLight);

    /* ---- Canvas HUD 覆盖层（CanvasTexture 贴到正交全屏）---- */
    this.hudCanvas = opts.hudCanvas || (this.isWx ? wx.createCanvas() : document.createElement('canvas'));
    this.hudCanvas.width = this.logicW;
    this.hudCanvas.height = this.logicH;
    this.hud = new HUD(this.hudCanvas.getContext('2d'), this.logicW, this.logicH);
    this.hudTex = new THREE.CanvasTexture(this.hudCanvas);
    this.hudTex.minFilter = THREE.LinearFilter;
    this.hudTex.magFilter = THREE.LinearFilter;
    this.hudScene = new THREE.Scene();
    this.hudCam = new THREE.OrthographicCamera(0, this.logicW, this.logicH, 0, -1, 1);
    this.hudQuad = new THREE.Mesh(
      new THREE.PlaneGeometry(this.logicW, this.logicH),
      new THREE.MeshBasicMaterial({ map: this.hudTex, transparent: true, depthTest: false, depthWrite: false })
    );
    this.hudQuad.position.set(this.logicW / 2, this.logicH / 2, 0);
    this.hudScene.add(this.hudQuad);

    /* ---- 子系统 ---- */
    this.audio = new AudioSys();
    this.fx = new FX(this.scene);
    this.world = new World(this.scene, this.fx);
    this.cameraRig = new CameraRig(this.camera);
    this.cameraRig.dist = 11.2;
    this.cameraRig.pitch = 0.40;
    this.player = new DestinedOne(this);
    this.scene.add(this.player.group);

    this.wolves = [];
    this.boss = null;
    this.input = { keys: {}, mouse: { l: false, r: false }, edges: {} };
    this.state = 'title';
    this.stage = 'tutorial';          // 重生回到的关卡
    this.timeScale = 1;
    this._slowmoLeft = 0;
    this._slowmoScale = 1;
    this.stats = { hits: 0, gourd: 0, startTime: 0, time: 0 };
    this._cine = null;
    this._tut = { wave: 0, t: 0, firstKillTip: false };
    this._victoryT = 0;
    this._deadT = 0;
    this._titleAngle = 0;

    this.hud.bind({
      onStart: () => this._startGame(),
      onRetry: () => this._retry(),
      onResume: () => this._resume(),
      onSkipCine: () => this._skipCine(),
      onButton: (id, down) => this._onTouchButton(id, down),
      onStick: (dx, dy) => this._onStick(dx, dy),
      onCameraDelta: (dx, dy) => this.cameraRig.onMouseDelta(dx * 1.6, dy * 1.6)
    });

    this._bindEvents();
    this._setupTitle();

    window.game = this; // 调试用
    this._lastFrame = performance.now();
    this._loop = this._loop.bind(this);
    requestAnimationFrame(this._loop);
    // 看门狗：页面后台 rAF 停摆时用 setInterval 维持游戏逻辑
    setInterval(() => {
      if (performance.now() - this._lastFrame > 350) this._loop();
    }, 120);
  }

  /* ================= 输入 ================= */

  _onTouchButton(id, down) {
    const ed = this.input.edges;
    if (!down) {
      if (id === 'heavy') ed.attackRUp = true;
      return;
    }
    if (id === 'light') ed.attackL = true;
    else if (id === 'heavy') ed.attackRDown = true;
    else if (id === 'roll') ed.space = true;
    else if (id === 'spell') ed.q = true;
    else if (id === 'gourd') ed.r = true;
  }

  _onStick(dx, dy) {
    const k = this.input.keys;
    k['KeyW'] = dy < -0.28;
    k['KeyS'] = dy > 0.28;
    k['KeyA'] = dx < -0.28;
    k['KeyD'] = dx > 0.28;
  }

  _mapTouchPoint(t) {
    if (this.isWx) return { id: t.identifier != null ? t.identifier : 0, x: t.clientX, y: t.clientY };
    const r = this.canvas.getBoundingClientRect();
    return { id: t.identifier != null ? t.identifier : 0, x: t.clientX - r.left, y: t.clientY - r.top };
  }

  _bindEvents() {
    if (this.isWx) {
      wx.onTouchStart && wx.onTouchStart(e => this.hud.onTouchStart((e.touches || []).map(t => this._mapTouchPoint(t))));
      wx.onTouchMove && wx.onTouchMove(e => this.hud.onTouchMove((e.touches || []).map(t => this._mapTouchPoint(t))));
      wx.onTouchEnd && wx.onTouchEnd(e => this.hud.onTouchEnd((e.changedTouches || []).map(t => this._mapTouchPoint(t))));
      wx.onTouchCancel && wx.onTouchCancel(e => this.hud.onTouchEnd((e.changedTouches || []).map(t => this._mapTouchPoint(t))));
      wx.onWindowResize && wx.onWindowResize(() => {
        const sys = wx.getSystemInfoSync();
        this.logicW = sys.windowWidth; this.logicH = sys.windowHeight;
        this.camera.aspect = this.logicW / this.logicH;
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(this.logicW, this.logicH, false);
        this.hud.w = this.logicW; this.hud.h = this.logicH;
        this.hud.sx = this.logicW / 414; this.hud.sy = this.logicH / 736;
        this.hudCanvas.width = this.logicW; this.hudCanvas.height = this.logicH;
        this.hudTex.needsUpdate = true;
      });
      return;
    }

    // 浏览器预览：键盘 + Canvas 虚拟控件
    window.addEventListener('resize', () => {
      this.logicW = window.innerWidth; this.logicH = window.innerHeight;
      this.camera.aspect = this.logicW / this.logicH;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(this.logicW, this.logicH, true);
      this.hud.w = this.logicW; this.hud.h = this.logicH;
      this.hud.sx = this.logicW / 414; this.hud.sy = this.logicH / 736;
      this.hudCanvas.width = this.logicW; this.hudCanvas.height = this.logicH;
      this.hudTex.needsUpdate = true;
    });

    window.addEventListener('keydown', (e) => {
      if (e.code === 'Space') e.preventDefault();
      if (e.repeat) return;
      this.input.keys[e.code] = true;
      if (this.state === 'title' && (e.code === 'Enter' || e.code === 'Space')) { this._startGame(); return; }
      if (this._cine) { this._skipCine(); return; }
      if (this.state === 'paused') { this._resume(); return; }
      const ed = this.input.edges;
      if (e.code === 'Space') ed.space = true;
      if (e.code === 'KeyJ') ed.attackL = true;
      if (e.code === 'KeyK') ed.attackRDown = true;
      if (e.code === 'KeyQ') ed.q = true;
      if (e.code === 'KeyR') ed.r = true;
    });
    window.addEventListener('keyup', (e) => {
      this.input.keys[e.code] = false;
      if (e.code === 'KeyK') this.input.edges.attackRUp = true;
    });
    // touchstart/touchmove/touchend/touchcancel
    this.canvas.addEventListener('touchstart', e => {
      e.preventDefault();
      this.hud.onTouchStart(Array.prototype.map.call(e.changedTouches, t => this._mapTouchPoint(t)));
    }, { passive: false });
    this.canvas.addEventListener('touchmove', e => {
      e.preventDefault();
      this.hud.onTouchMove(Array.prototype.map.call(e.changedTouches, t => this._mapTouchPoint(t)));
    }, { passive: false });
    this.canvas.addEventListener('touchend', e => {
      e.preventDefault();
      this.hud.onTouchEnd(Array.prototype.map.call(e.changedTouches, t => this._mapTouchPoint(t)));
    }, { passive: false });
    this.canvas.addEventListener('touchcancel', e => {
      e.preventDefault();
      this.hud.onTouchEnd(Array.prototype.map.call(e.changedTouches, t => this._mapTouchPoint(t)));
    }, { passive: false });
    // 鼠标模拟触点（桌面预览可直接点按钮）
    let mouseId = 99;
    this.canvas.addEventListener('mousedown', e => {
      e.preventDefault();
      this.hud.onTouchStart([{ id: mouseId, x: e.clientX, y: e.clientY }]);
    });
    window.addEventListener('mousemove', e => {
      this.hud.onTouchMove([{ id: mouseId, x: e.clientX, y: e.clientY }]);
    });
    window.addEventListener('mouseup', e => {
      this.hud.onTouchEnd([{ id: mouseId, x: e.clientX, y: e.clientY }]);
    });
  }

  _resume() {
    this.hud.setScreen('none');
    this.state = this._prevState || 'tutorial';
    if (this.state === 'boss') this.audio.startDrums();
    this.hud.showControls = ['tutorial', 'boss'].includes(this.state);
  }

  /* ================= 标题 ================= */

  _setupTitle() {
    this.hud.fade(0, 1.2);   // 亮出背景：血月黑风山
    this.hud.setScreen('title');
    this.hud.showHud(false);
    this._titleAngle = 0.55;
    this.camera.position.set(Math.sin(this._titleAngle) * 26, 10, Math.cos(this._titleAngle) * 26);
    this.camera.lookAt(0, 6, -8);
  }

  _startGame() {
    if (this.state !== 'title') return;
    this.audio.ensure();
    this.audio.play('ui');
    this.audio.startAmbient();
    this.hud.setScreen('none');
    this.hud.fade(1, 0.7).then(() => this._startIntro());
  }

  /* ================= 开场演出 ================= */

  _startIntro() {
    this.state = 'intro';
    this.input.keys = {};
    this.hud.letterbox(true);
    this.hud.centerClear();

    this._runCine([
      { at: 0.2, fn: () => this.hud.fade(0, 2.2) },
      { at: 0.8, fn: () => this.hud.centerText('第一回 · 黑风山', '花果山灵根未泯，天命人再踏取经旧路') },
      { at: 4.0, fn: () => this.hud.centerText('黑风大王据山为祟', '血月之下，妖气冲天，山门尽毁') },
      { at: 7.2, fn: () => this.hud.centerText('今夜 · 棍起天命', '且看一棍破黑风') },
    ], 10.6, () => {
      this.hud.centerClear();
      this.hud.fade(1, 0.8).then(() => {
        this.hud.letterbox(false);
        this._startTutorial();
      });
    });
  }

  _introCamera(t) {
    // 相机从血月摇下，推进到玩家身后
    const a = new THREE.Vector3(-42, 34, -58);
    const b = new THREE.Vector3(8, 5.5, 17);
    const lookA = new THREE.Vector3(-70, 55, -115);
    const lookB = new THREE.Vector3(0, 1.6, 4);
    const k = smoothstep(2.2, 8.6, t);
    this.camera.position.lerpVectors(a, b, k);
    this._introLook = this._introLook || lookA.clone();
    this._introLook.lerpVectors(lookA, lookB, k);
    this.camera.lookAt(this._introLook);
  }

  /* ================= 教学 ================= */

  _startTutorial() {
    this.state = 'tutorial';
    this.stage = 'tutorial';
    this._tut = { wave: 0, t: 0, firstKillTip: false };
    this.player.reset(new THREE.Vector3(0, 0, 6));
    this.cameraRig.enabled = true;
    this.cameraRig.yaw = Math.PI;
    this.cameraRig.pitch = 0.40;
    this.cameraRig.snap(this.player.position);
    this.hud.showHud(true);
    this.hud.showControls = true;
    this.hud.fade(0, 1.2);
    this.hud.tip('左摇杆移动 · 右半屏转动视角（PC 可 WASD / 鼠标）', 5);
  }

  _updateTutorial(dt) {
    const t = this._tut;
    t.t += dt;

    if (t.wave === 0 && t.t > 4.5) {
      this.hud.tip('闪 翻滚无敌 — 极限闪避触发「闪身」子弹时间', 5);
      t.wave = 1;
      t.t = 0;
      return;
    }
    if (t.wave === 1 && t.t > 4.5) {
      t.wave = 2; t.t = 0;
      this.hud.tip('棍 轻击 — 连按三段连击，斩杀回法力', 6);
      this._spawnWolves([[-7, -3], [7, -3]]);
      return;
    }
    if (t.wave === 2 && this._wolvesAllDead()) {
      t.wave = 3; t.t = 0;
      this.hud.tip('狼妖已除 · 法力随斩杀回复', 3.5);
      return;
    }
    if (t.wave === 3 && t.t > 3.5) {
      t.wave = 4; t.t = 0;
      this.hud.tip('定 定身术（耗法力） · 葫 饮葫芦回血（仅四口）', 6);
      this._spawnWolves([[-9, -1], [9, 1], [0, -10]]);
      return;
    }
    if (t.wave === 4 && this._wolvesAllDead()) {
      t.wave = 5; t.t = 0;
      this.hud.tip('蓄 按住蓄力重棍 — 削韧可令妖王踉跄', 5);
      return;
    }
    if (t.wave === 5 && t.t > 4.5) {
      t.wave = 6;
      this.hud.tip('夜风骤紧——黑风山深处，有什么东西要出来了……', 4);
      this._startBossIntro();
      return;
    }
  }

  _spawnWolves(list) {
    for (const [x, z] of list) {
      this.wolves.push(new Wolf(this, x, z, 32));
    }
  }

  _wolvesAllDead() {
    return this.wolves.every(g => g.dead);
  }

  _clearWolves() {
    for (const g of this.wolves) g.dispose();
    this.wolves = [];
  }

  /* ================= Boss 登场 ================= */

  _startBossIntro() {
    this.state = 'bossIntro';
    this.input.keys = {};
    this.hud.showHud(false);
    this.hud.showControls = false;
    this.hud.fade(1, 0.8).then(() => {
      this.hud.letterbox(true);
      this.hud.fade(0, 1.2);
      this.cameraRig.enabled = false;
      this.camera.position.set(0, 4.5, 14);
      this.camera.lookAt(0, 2.8, -5);

      this.boss = new Boss(this);
      this._runCine([
        { at: 0.5, fn: () => this.boss.beginRise() },
        { at: 3.0, fn: () => {
          this.hud.centerText('黑风大王 · 黑熊精', '「哈哈哈哈——天命人？今夜便叫你有来无回！」');
        } },
        { at: 5.6, fn: () => {} },
      ], 6.4, () => {
        this.hud.centerClear();
        this.hud.letterbox(false);
        this._startBossFight();
      });
    });
  }

  _startBossFight() {
    this.state = 'boss';
    this.stage = 'boss';
    this.player.position.set(0, 0, 6);
    this.stats.startTime = performance.now();
    this.cameraRig.enabled = true;
    this.cameraRig.yaw = Math.PI;
    this.cameraRig.snap(this.player.position);
    this.hud.bossShow(this.boss.phase === 2 ? '黑熊精 · 狂焰' : '黑风大王 · 黑熊精');
    this.hud.showHud(true);
    this.hud.showControls = true;
    this.audio.startDrums();
    this.hud.tip('直视它 — 闪 翻滚躲技，看准前摇出手', 5);
  }

  /* ================= 结局 ================= */

  onBossDefeated() {
    this.state = 'victory';
    this._victoryT = 0;
    this.stats.time = performance.now() - this.stats.startTime;
    this.slowmo(0.15, 1.3);
    this.hud.bossHide();
    this.hud.showControls = false;
    this.cameraRig.enabled = false;
    // 妖王既倒，余妖随主消散
    for (const g of this.wolves) {
      if (!g.dead) {
        g.dead = true;
        g.state = 'dying';
        g.stateTime = 0;
        this.audio.play('ghostDie');
        this.fx.soulBurst(g.position, 0xff6a28);
      }
    }
    setTimeout(() => this.audio.play('victory'), 2400);
  }

  _updateVictory(realDt) {
    this._victoryT += realDt;
    // 环绕镜头看妖王消散
    const a = this._victoryT * 0.35 + 1;
    const cx = this.boss.position.x + Math.cos(a) * 12;
    const cz = this.boss.position.z + Math.sin(a) * 12;
    this.camera.position.lerp(new THREE.Vector3(cx, 4.5, cz), Math.min(realDt * 2, 1));
    this.camera.lookAt(this.boss.position.x, 2.5, this.boss.position.z);

    if (this._victoryT > 3.6 && !this._victoryShown) {
      this._victoryShown = true;
      this.hud.fade(1, 1.2).then(() => {
        const s = this.stats;
        const sec = Math.floor(s.time / 1000);
        this.hud.setScreen('victory',
          Math.floor(sec / 60) + '分' + (sec % 60) + '秒降妖 · ' + s.hits + '次受创 · ' + s.gourd + '口葫芦');
        this.hud.showHud(false);
      });
    }
  }

  onPlayerDeath() {
    this.state = 'dead';
    this._deadT = 0;
    this.slowmo(0.2, 1.0);
    this.audio.play('death');
    this.audio.stopDrums();
    this.cameraRig.shake(0.3, 0.8);
  }

  _updateDead(realDt) {
    this._deadT += realDt;
    if (this._deadT > 2.2 && !this._deathShown) {
      this._deathShown = true;
      this.hud.fade(1, 1.2).then(() => {
        this.hud.setScreen('death');
        this.hud.showHud(false);
        this.hud.bossHide();
      });
    }
  }

  /* ================= 重试 ================= */

  _retry() {
    this._deathShown = false;
    this._victoryShown = false;
    this.hud.setScreen('none');
    this.hud.showHud(true);
    this.hud.showControls = true;
    this.hud.fade(0, 1.0);
    this.timeScale = 1;
    this._slowmoLeft = 0;
    this.stats = { hits: 0, gourd: 0, startTime: performance.now(), time: 0 };

    this._clearWolves();
    this.player.reset(new THREE.Vector3(0, 0, 6));

    if (this.stage === 'boss') {
      if (this.boss) this.boss.dispose();
      this.boss = new Boss(this);
      this.boss.beginRise(() => {});
      this.state = 'boss';
      this.stats.startTime = performance.now() + 2400; // 出场时间不计
      this.hud.bossShow('黑风大王 · 黑熊精');
      this.cameraRig.enabled = true;
      this.cameraRig.snap(this.player.position);
      this.audio.startDrums();
    } else {
      this._tut = { wave: 1, t: 0, firstKillTip: false };
      this.state = 'tutorial';
      this.cameraRig.enabled = true;
      this.cameraRig.snap(this.player.position);
      this.hud.tip('狼妖又至 —— 棍 挥棒', 4);
    }
  }

  /* ================= 子弹时间 ================= */

  slowmo(scale, durReal) {
    this._slowmoScale = scale;
    this._slowmoLeft = durReal;
    this.timeScale = scale;
  }

  onPerfectDodge() {
    this.slowmo(0.25, 0.38);
    this.hud.actionFlash('闪 身');
    this.audio.play('perfect');
    this.player.st = Math.min(this.player.maxSt, this.player.st + 25);
    const p = this.player.position;
    this.fx.ring(new THREE.Vector3(p.x, 0, p.z), 0xfff0c0, 0.5, 3, 0.35);
    this.fx.sparks(new THREE.Vector3(p.x, p.y + 1.2, p.z), 0xffe9b0, 16, 6, 0.5);
  }

  onWolfKilled() {
    this.player.mp = Math.min(this.player.maxMp, this.player.mp + 10);
    if (!this._tut.firstKillTip && this.stage === 'tutorial') {
      this._tut.firstKillTip = true;
    }
  }

  /* ================= 演出系统 ================= */

  _runCine(events, dur, onEnd) {
    this._cine = { t: 0, dur, events: events.map(e => ({ ...e, done: false })), onEnd };
  }

  _updateCine(realDt) {
    const c = this._cine;
    if (!c) return;
    c.t += realDt;
    for (const e of c.events) {
      if (!e.done && c.t >= e.at) { e.done = true; e.fn(); }
    }
    if (this.state === 'intro') this._introCamera(c.t);
    if (c.t >= c.dur) {
      this._cine = null;
      c.onEnd();
    }
  }

  _skipCine() {
    const c = this._cine;
    if (!c) return;
    for (const e of c.events) if (!e.done) { e.done = true; e.fn(); }
    this._cine = null;
    this.hud.centerClear();
    c.onEnd();
  }

  /* ================= 主循环 ================= */

  _loop() {
    requestAnimationFrame(this._loop);
    this._lastFrame = performance.now();
    const realDt = Math.min(this.clock.getDelta(), 0.05);

    // 子弹时间计时（用真实时间）
    if (this._slowmoLeft > 0) {
      this._slowmoLeft -= realDt;
      if (this._slowmoLeft <= 0) this.timeScale = 1;
    } else {
      this.timeScale += (1 - this.timeScale) * Math.min(realDt * 6, 1);
    }

    this.audio.update();
    this.heroLight.position.set(this.player.position.x, this.player.position.y + 2.8, this.player.position.z);

    switch (this.state) {
      case 'title': {
        this._titleAngle += realDt * 0.06;
        const r = 26;
        this.camera.position.set(Math.sin(this._titleAngle) * r, 10, Math.cos(this._titleAngle) * r);
        this.camera.lookAt(0, 6, -8);
        this.world.update(realDt);
        this.fx.update(realDt);
        this.player.update(realDt * 0.0001);
        break;
      }

      case 'intro': {
        this._updateCine(realDt);
        this.world.update(realDt);
        this.fx.update(realDt);
        break;
      }

      case 'bossIntro': {
        this._updateCine(realDt);
        this.world.update(realDt);
        this.fx.update(realDt);
        if (this.boss) this.boss.update(realDt);
        this.player.update(0.0001);
        break;
      }

      case 'tutorial': {
        const dt = realDt * this.timeScale;
        this.player.update(dt);
        this._updateTutorial(dt);
        this._updateWolves(dt);
        this._commonUpdate(dt, realDt);
        break;
      }

      case 'boss': {
        const dt = realDt * this.timeScale;
        this.player.update(dt);
        if (this.boss) {
          this.boss.update(dt);
          this.hud.bossSet(this.boss.hp / this.boss.maxHp);
        }
        this._updateWolves(dt);
        this._commonUpdate(dt, realDt);
        break;
      }

      case 'victory': {
        const dt = realDt * this.timeScale;
        this.player.update(dt);
        if (this.boss) this.boss.update(dt);
        this._updateWolves(dt);
        this._commonUpdate(dt, realDt, false);
        this._updateVictory(realDt);
        break;
      }

      case 'dead': {
        const dt = realDt * this.timeScale;
        this.player.update(dt);
        if (this.boss) this.boss.update(dt);
        this._updateWolves(dt);
        this._commonUpdate(dt, realDt, false);
        this._updateDead(realDt);
        break;
      }

      case 'paused':
        break;
    }

    // 清空单帧输入边沿 + 统一驱动 HUD 淡入淡出/飘字/提示
    this.input.edges = {};
    this.hud.update(realDt, this.camera);
    if (this._testFast) return; // 自测快进：只跑逻辑，不做逐帧软渲染
    this.renderer.autoClear = false;
    this.renderer.clear(true, true, true);
    this.renderer.render(this.scene, this.camera);
    this.hud.draw();
    this.hudTex.needsUpdate = true;
    this.renderer.render(this.hudScene, this.hudCam);
  }

  _updateWolves(dt) {
    for (let i = this.wolves.length - 1; i >= 0; i--) {
      const g = this.wolves[i];
      g.update(dt);
      if (g.removeMe) { g.dispose(); this.wolves.splice(i, 1); }
    }
  }

  _commonUpdate(dt, realDt, camFollow = true) {
    this.world.update(dt);
    this.fx.update(dt);
    if (camFollow && this.cameraRig.enabled) {
      const bossPos = (this.boss && !this.boss.dead && this.boss.group.visible) ? this.boss.position : null;
      this.cameraRig.update(dt, this.player.position, bossPos);
    }
    const p = this.player;
    this.hud.setStats(p.hp, p.maxHp, p.st, p.maxSt, p.mp, p.maxMp);
    this.hud.setSlotDim('immobilize', p.mp < 40);
    this.hud.lowHp(p.hp > 0 && p.hp < p.maxHp * 0.28);
  }
}

window.Game = Game;

/* ===================== 浏览器预览启动 ===================== */
if (typeof wx === 'undefined') {
  window.addEventListener('DOMContentLoaded', () => {
    if (window.THREE) new Game();
  });
}
