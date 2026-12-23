/* ===================== HUD · Canvas 覆盖层 =====================
 * 微信小游戏无 DOM：所有界面与虚拟摇杆/技能键绘制到 2D canvas，
 * 再由 THREE.CanvasTexture 贴到正交全屏层，叠在 3D 画面之上。
 * 保留原 HUD 对外接口，浏览器预览与微信真机共用同一套代码。
 * =========================================================== */

const HUD_BTN = [
  { id: 'light', label: '棍', x: 348, y: 624, r: 38 },
  { id: 'heavy', label: '蓄', x: 290, y: 670, r: 32 },
  { id: 'roll',  label: '闪', x: 236, y: 618, r: 27 },
  { id: 'spell', label: '定', x: 190, y: 666, r: 25 },
  { id: 'gourd', label: '葫', x: 146, y: 612, r: 24 }
];
const HUD_STICK = { x: 76, y: 652, r: 46 };

class HUD {
  constructor(ctx, w, h) {
    this.ctx = ctx;
    this.w = w || 414;
    this.h = h || 736;
    this.sx = this.w / 414;
    this.sy = this.h / 736;
    this.cb = {}; // 回调，由 Game 注入

    this.visible = true;
    this.lagHp = 1;
    this.lagBoss = 1;
    this.stats = { hp: 110, maxHp: 110, st: 100, maxSt: 100, mp: 100, maxMp: 100 };
    this.gourdCount = 4;
    this.dim = { immobilize: false, gourd: false };
    this.flash = { immobilize: 0, gourd: 0 };
    this.bossShowFlag = false;
    this.bossRatio = 1;
    this.bossName = '黑风大王 · 黑熊精';
    this.tipText = '';
    this.tipTimer = 0;
    this.lowHpFlag = false;
    this.vignette = 0;
    this.actionText = '';
    this.actionTimer = 0;
    this.letterboxOn = false;
    this.centerMain = '';
    this.centerSub = '';
    this.screen = 'title'; // title | death | victory | pause | none
    this.victoryStats = '';
    this.fadeVal = 0;
    this._fade = null;
    this.time = 0;
    this.dmgNums = [];
    this._proj = new THREE.Vector3();

    // 触屏状态
    this.stick = { id: null, dx: 0, dy: 0, active: false };
    this.camTouch = { id: null, x: 0, y: 0 };
    this.btnTouch = {};
    this.pulse = {};
    this.showControls = false;
  }

  bind(callbacks) { this.cb = callbacks || {}; }

  /* ---------- 资源条 ---------- */
  setStats(hp, maxHp, st, maxSt, mp, maxMp) {
    this.stats = { hp, maxHp, st, maxSt, mp, maxMp };
    const h = Math.max(hp / maxHp, 0);
    if (h >= this.lagHp) this.lagHp = h;
    else this.lagHp += (h - this.lagHp) * 0.06;
  }

  setGourd(n) { this.gourdCount = n; }
  setSlotDim(name, dim) { this.dim[name] = !!dim; }
  slotFlash(name) { this.flash[name] = 0.4; }

  /* ---------- Boss 血条 ---------- */
  bossShow(name) {
    this.bossName = name || '黑风大王 · 黑熊精';
    this.bossShowFlag = true;
    this.bossRatio = 1;
    this.lagBoss = 1;
  }
  bossSet(ratio) {
    this.bossRatio = Math.max(ratio, 0);
    if (this.bossRatio >= this.lagBoss) this.lagBoss = this.bossRatio;
    else this.lagBoss += (this.bossRatio - this.lagBoss) * 0.04;
  }
  bossHide() { this.bossShowFlag = false; }

  /* ---------- 提示 / 特效 ---------- */
  tip(text, dur) {
    this.tipText = String(text || '').replace(/<[^>]+>/g, '');
    this.tipTimer = dur || 4.5;
  }
  tipHide() { this.tipText = ''; this.tipTimer = 0; }

  dmgNum(worldPos, text, cls) {
    this.dmgNums.push({
      pos: worldPos.clone(), text: String(text), heavy: cls === 'heavy',
      life: 0, maxLife: cls === 'heavy' ? 1.1 : 0.85,
      drift: (Math.random() - 0.5) * 34
    });
    if (this.dmgNums.length > 24) this.dmgNums.shift();
  }

  vignetteHit() { this.vignette = 1; }
  lowHp(on) { this.lowHpFlag = !!on; }
  actionFlash(text) { this.actionText = text; this.actionTimer = 0.75; }

  letterbox(on) { this.letterboxOn = !!on; }
  centerText(main, sub) {
    this.centerMain = String(main || '').replace(/<[^>]+>/g, '');
    this.centerSub = String(sub || '').replace(/<[^>]+>/g, '');
  }
  centerClear() { this.centerMain = ''; this.centerSub = ''; }

  showHud(on) { this.visible = !!on; }

  fade(target, dur) {
    return new Promise(resolve => {
      this._fade = {
        from: this.fadeVal, to: target, t: 0,
        dur: Math.max(0.05, dur || 0.5), resolve
      };
    });
  }

  setScreen(name, stats) {
    this.screen = name || 'none';
    this.showControls = false;
    if (stats) this.victoryStats = stats;
  }

  /* ---------- 每帧更新 ---------- */
  update(dt, camera) {
    this.time += dt;
    if (this._fade) {
      const f = this._fade;
      f.t += dt;
      const k = Math.min(1, f.t / f.dur);
      this.fadeVal = f.from + (f.to - f.from) * k;
      if (k >= 1) { this._fade = null; f.resolve(); }
    }
    if (this.tipTimer > 0) { this.tipTimer -= dt; if (this.tipTimer <= 0) this.tipText = ''; }
    if (this.actionTimer > 0) { this.actionTimer -= dt; if (this.actionTimer <= 0) this.actionText = ''; }
    this.vignette = Math.max(0, this.vignette - dt * 1.8);
    for (const k in this.flash) this.flash[k] = Math.max(0, this.flash[k] - dt);
    for (const k in this.pulse) this.pulse[k] = Math.max(0, this.pulse[k] - dt);

    for (let i = this.dmgNums.length - 1; i >= 0; i--) {
      const d = this.dmgNums[i];
      d.life += dt;
      d.pos.y += dt * 1.6;
      if (d.life >= d.maxLife) this.dmgNums.splice(i, 1);
    }
    this._camera = camera;
  }

  /* ---------- 触屏命中测试 ---------- */
  hitStart(x, y) {
    const b = this._rect(207, 588, 186, 54);
    return x >= b.x - b.w / 2 && x <= b.x + b.w / 2 && y >= b.y - b.h / 2 && y <= b.y + b.h / 2;
  }
  hitRetry(x, y) {
    const b = this._rect(207, 592, 186, 54);
    return x >= b.x - b.w / 2 && x <= b.x + b.w / 2 && y >= b.y - b.h / 2 && y <= b.y + b.h / 2;
  }
  hitControl(x, y) {
    const sx = this.sx, sy = this.sy, sr = Math.min(sx, sy);
    for (const b of HUD_BTN) {
      const dx = x - b.x * sx, dy = y - b.y * sy, r = (b.r + 10) * sr;
      if (dx * dx + dy * dy <= r * r) return b.id;
    }
    const dx = x - HUD_STICK.x * sx, dy = y - HUD_STICK.y * sy;
    const r = (HUD_STICK.r + 26) * sr;
    if (dx * dx + dy * dy <= r * r) return 'stick';
    return null;
  }

  onTouchStart(pts) {
    for (const p of pts) {
      const x = p.x, y = p.y;
      if (this.screen === 'title') {
        if (this.hitStart(x, y) && this.cb.onStart) this.cb.onStart();
        continue;
      }
      if (this.screen === 'death' || this.screen === 'victory') {
        if (this.hitRetry(x, y) && this.cb.onRetry) this.cb.onRetry();
        continue;
      }
      if (this.screen === 'pause') {
        if (this.cb.onResume) this.cb.onResume();
        continue;
      }
      if (this.letterboxOn && this.cb.onSkipCine) { this.cb.onSkipCine(); continue; }
      if (!this.showControls) continue;

      const hit = this.hitControl(x, y);
      if (hit === 'stick' && this.stick.id == null) {
        this.stick.id = p.id; this.stick.active = true;
        this._updateStick(x, y);
      } else if (hit && hit !== 'stick') {
        this.btnTouch[p.id] = hit;
        this.pulse[hit] = 0.14;
        if (this.cb.onButton) this.cb.onButton(hit, true);
      } else if (x > this.w * 0.42 && this.camTouch.id == null) {
        this.camTouch.id = p.id; this.camTouch.x = x; this.camTouch.y = y;
      }
    }
  }

  onTouchMove(pts) {
    for (const p of pts) {
      if (p.id === this.stick.id) this._updateStick(p.x, p.y);
      else if (p.id === this.camTouch.id) {
        const dx = p.x - this.camTouch.x, dy = p.y - this.camTouch.y;
        this.camTouch.x = p.x; this.camTouch.y = p.y;
        if (this.cb.onCameraDelta) this.cb.onCameraDelta(dx, dy);
      }
    }
  }

  onTouchEnd(pts) {
    for (const p of pts) {
      if (p.id === this.stick.id) {
        this.stick.id = null; this.stick.active = false;
        this.stick.dx = 0; this.stick.dy = 0;
        if (this.cb.onStick) this.cb.onStick(0, 0);
      }
      if (p.id === this.camTouch.id) this.camTouch.id = null;
      const bid = this.btnTouch[p.id];
      if (bid) {
        delete this.btnTouch[p.id];
        if (this.cb.onButton) this.cb.onButton(bid, false);
      }
    }
  }

  _updateStick(x, y) {
    const cx = HUD_STICK.x * this.sx, cy = HUD_STICK.y * this.sy;
    const r = HUD_STICK.r * Math.min(this.sx, this.sy);
    let dx = (x - cx) / r, dy = (y - cy) / r;
    const len = Math.hypot(dx, dy);
    if (len > 1) { dx /= len; dy /= len; }
    this.stick.dx = dx; this.stick.dy = dy;
    if (this.cb.onStick) this.cb.onStick(dx, dy);
  }

  _rect(x, y, w, h) {
    return { x: x * this.sx, y: y * this.sy, w: w * this.sx, h: h * this.sy };
  }

  /* ---------- 绘制工具 ---------- */
  _bar(ctx, x, y, w, h, ratio, lag, col1, col2) {
    ctx.fillStyle = 'rgba(6,6,9,0.78)';
    ctx.fillRect(x - 2, y - 2, w + 4, h + 4);
    if (lag != null && lag > ratio) {
      ctx.fillStyle = 'rgba(220,190,140,0.45)';
      ctx.fillRect(x, y, w * lag, h);
    }
    const g = ctx.createLinearGradient(x, y, x + w, y);
    g.addColorStop(0, col1); g.addColorStop(1, col2);
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w * Math.max(0, Math.min(1, ratio)), h);
    ctx.strokeStyle = 'rgba(216,173,92,0.5)'; ctx.lineWidth = 1;
    ctx.strokeRect(x - 2, y - 2, w + 4, h + 4);
  }

  _goldButton(ctx, b, pressed) {
    ctx.save();
    ctx.translate(b.x, b.y);
    const g = ctx.createLinearGradient(0, -b.h / 2, 0, b.h / 2);
    g.addColorStop(0, pressed ? '#4a3a26' : '#23201d');
    g.addColorStop(1, pressed ? '#2c2319' : '#111115');
    ctx.fillStyle = g; ctx.fillRect(-b.w / 2, -b.h / 2, b.w, b.h);
    ctx.strokeStyle = '#d8ad5c'; ctx.lineWidth = 1.6;
    ctx.strokeRect(-b.w / 2, -b.h / 2, b.w, b.h);
    ctx.strokeStyle = '#8a6a37'; ctx.lineWidth = 1;
    const hw = b.w / 2, hh = b.h / 2;
    ctx.strokeRect(-hw + 4, -hh + 4, 8, 8);
    ctx.strokeRect(hw - 12, -hh + 4, 8, 8);
    ctx.strokeRect(-hw + 4, hh - 12, 8, 8);
    ctx.strokeRect(hw - 12, hh - 12, 8, 8);
    ctx.fillStyle = '#f7d88b';
    ctx.font = 'bold 22px "Songti SC","STSong","SimSun",serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(216,173,92,0.5)'; ctx.shadowBlur = 8;
    ctx.fillText(this._btnLabel, 0, 1);
    ctx.restore();
  }

  _roundBtn(ctx, b, pressed, dim) {
    ctx.save();
    ctx.translate(b.x, b.y);
    const r = b.r * (pressed ? 0.93 : 1);
    if (!dim) { ctx.shadowColor = 'rgba(216,173,92,0.45)'; ctx.shadowBlur = pressed ? 16 : 7; }
    const g = ctx.createRadialGradient(-r * 0.25, -r * 0.3, 2, 0, 0, r);
    g.addColorStop(0, pressed ? '#5a4830' : '#2b2724');
    g.addColorStop(1, pressed ? '#241d16' : '#121216');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, r, 0, 6.283); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = dim ? '#4a453e' : (pressed ? '#f7d88b' : '#8a6a37');
    ctx.lineWidth = pressed ? 2.4 : 1.6;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, 6.283); ctx.stroke();
    ctx.strokeStyle = dim ? 'rgba(120,110,95,0.2)' : 'rgba(216,173,92,0.3)';
    ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(0, 0, r - 5, 0, 6.283); ctx.stroke();
    ctx.fillStyle = dim ? '#6c675e' : (pressed ? '#fff3d2' : '#e8dcc4');
    ctx.font = 'bold ' + Math.round(r * 0.78) + 'px "Songti SC","STSong","SimSun",serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(b.label, 0, 1);
    if (b.id === 'gourd') {
      ctx.fillStyle = '#f7d88b'; ctx.font = 'bold 11px sans-serif';
      ctx.fillText('' + this.gourdCount, r * 0.62, -r * 0.62);
    }
    if (this.flash[b.id === 'spell' ? 'immobilize' : b.id] > 0) {
      ctx.strokeStyle = 'rgba(247,216,139,0.9)'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0, 0, r + 4, 0, 6.283); ctx.stroke();
    }
    ctx.restore();
  }

  /* ---------- 主绘制 ---------- */
  draw() {
    const ctx = this.ctx, w = this.w, h = this.h;
    if (!ctx) return;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);

    // 电影黑边
    if (this.letterboxOn) {
      const lb = 52 * this.sy;
      ctx.fillStyle = 'rgba(0,0,0,0.96)';
      ctx.fillRect(0, 0, w, lb);
      ctx.fillRect(0, h - lb, w, lb);
      ctx.fillStyle = 'rgba(216,173,92,0.55)'; ctx.font = 11 * this.sx + 'px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('轻触任意处跳过', w / 2, h - lb * 0.45);
    }

    // 伤害飘字
    if (this._camera) {
      ctx.textAlign = 'center';
      for (const d of this.dmgNums) {
        this._proj.copy(d.pos).project(this._camera);
        if (this._proj.z > 1) continue;
        const x = (this._proj.x * 0.5 + 0.5) * w + d.drift * d.life;
        const y = (-this._proj.y * 0.5 + 0.5) * h;
        ctx.save();
        ctx.globalAlpha = Math.min((1 - d.life / d.maxLife) * 3, 1);
        ctx.font = 'bold ' + (d.heavy ? 26 : 19) * this.sx + 'px "Songti SC",serif';
        ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(8,8,10,0.85)';
        ctx.strokeText(d.text, x, y);
        ctx.fillStyle = d.heavy ? '#f7d88b' : '#e8dcc4';
        ctx.fillText(d.text, x, y);
        ctx.restore();
      }
    }

    // 受击红晕 / 低血呼吸
    if (this.vignette > 0 || this.lowHpFlag) {
      const a = this.vignette * 0.62 + (this.lowHpFlag ? 0.24 + Math.sin(this.time * 4.5) * 0.14 : 0);
      const vg = ctx.createRadialGradient(w / 2, h / 2, w * 0.2, w / 2, h / 2, h * 0.72);
      vg.addColorStop(0, 'rgba(179,43,36,0)');
      vg.addColorStop(1, 'rgba(179,43,36,' + a.toFixed(3) + ')');
      ctx.fillStyle = vg; ctx.fillRect(0, 0, w, h);
    }

    // 战斗 HUD
    if (this.visible) {
      const s = this.stats;
      const x = 18 * this.sx, y = 58 * this.sy, bw = 186 * this.sx, bh = 11 * this.sy;
      this._bar(ctx, x, y, bw, bh, s.hp / s.maxHp, this.lagHp, '#781d1a', '#e04a36');
      ctx.fillStyle = '#e8dcc4'; ctx.font = 10 * this.sx + 'px sans-serif'; ctx.textAlign = 'left';
      ctx.fillText('命 ' + Math.ceil(s.hp) + ' / ' + s.maxHp, x + 2, y + 24 * this.sy);
      this._bar(ctx, x, y + 30 * this.sy, 146 * this.sx, 7 * this.sy, s.st / s.maxSt, null, '#9a7a35', '#e6c36d');
      this._bar(ctx, x, y + 44 * this.sy, 146 * this.sx, 7 * this.sy, s.mp / s.maxMp, null, '#2f6b60', '#7fd0b8');
      ctx.fillStyle = '#d8ad5c'; ctx.font = 12 * this.sx + 'px "Songti SC",serif';
      ctx.fillText('葫 ×' + this.gourdCount, x + 156 * this.sx, y + 52 * this.sy);

      // Boss 血条
      if (this.bossShowFlag) {
        const b_w = 320 * this.sx, b_x = (w - b_w) / 2, b_y = 140 * this.sy;
        ctx.textAlign = 'center';
        ctx.fillStyle = '#f7d88b';
        ctx.font = 'bold ' + (14 * this.sx) + 'px "Songti SC",serif';
        ctx.shadowColor = 'rgba(0,0,0,0.9)'; ctx.shadowBlur = 6;
        ctx.fillText(this.bossName, w / 2, b_y - 9 * this.sy);
        ctx.shadowBlur = 0;
        this._bar(ctx, b_x, b_y, b_w, 10 * this.sy, this.bossRatio, this.lagBoss, '#5c1512', '#e85032');
      }

      // 教学提示
      if (this.tipText) {
        ctx.save();
        ctx.globalAlpha = Math.min(1, this.tipTimer * 2);
        ctx.fillStyle = 'rgba(8,8,11,0.72)';
        const tw = Math.min(w - 36 * this.sx, 340 * this.sx);
        const ty = 176 * this.sy;
        ctx.fillRect((w - tw) / 2, ty - 16 * this.sy, tw, 32 * this.sy);
        ctx.strokeStyle = 'rgba(216,173,92,0.35)'; ctx.lineWidth = 1;
        ctx.strokeRect((w - tw) / 2, ty - 16 * this.sy, tw, 32 * this.sy);
        ctx.fillStyle = '#e8dcc4'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.font = 12 * this.sx + 'px "Songti SC",serif';
        ctx.fillText(this.tipText, w / 2, ty, tw - 16 * this.sx);
        ctx.restore();
      }

      // 闪身大字
      if (this.actionText) {
        ctx.save();
        ctx.globalAlpha = Math.min(1, this.actionTimer * 2);
        ctx.textAlign = 'center';
        ctx.fillStyle = '#f7d88b';
        ctx.font = 'bold ' + 38 * this.sx + 'px "Songti SC",serif';
        ctx.shadowColor = 'rgba(216,173,92,0.8)'; ctx.shadowBlur = 20;
        ctx.fillText(this.actionText, w / 2, h * 0.36);
        ctx.restore();
      }

      // 虚拟摇杆与技能键
      if (this.showControls) {
        this._drawStick(ctx);
        for (const b of HUD_BTN) {
          const pressed = this.pulse[b.id] > 0 || Object.values(this.btnTouch).includes(b.id);
          const dim = (b.id === 'spell' && (this.dim.immobilize || s.mp < 40)) ||
                      (b.id === 'gourd' && (this.dim.gourd || this.gourdCount <= 0));
          this._roundBtn(ctx, {
            id: b.id, label: b.label,
            x: b.x * this.sx, y: b.y * this.sy, r: b.r * Math.min(this.sx, this.sy)
          }, pressed, dim);
        }
      }
    }

    // 中央叙事文字
    if (this.centerMain) {
      ctx.save();
      ctx.textAlign = 'center';
      ctx.fillStyle = '#f7d88b';
      ctx.font = 'bold ' + (28 * this.sx) + 'px "Songti SC",serif';
      ctx.shadowColor = 'rgba(0,0,0,0.9)'; ctx.shadowBlur = 12;
      ctx.fillText(this.centerMain, w / 2, h * 0.45);
      if (this.centerSub) {
        ctx.shadowBlur = 0;
        ctx.fillStyle = '#e8dcc4';
        ctx.font = 14 * this.sx + 'px "Songti SC",serif';
        ctx.fillText(this.centerSub, w / 2, h * 0.45 + 34 * this.sy, w - 40 * this.sx);
      }
      ctx.restore();
    }

    // 标题 / 死 / 胜 / 暂停
    if (this.screen !== 'none') this._drawScreen(ctx);

    // 黑场淡入淡出
    if (this.fadeVal > 0.001) {
      ctx.fillStyle = 'rgba(0,0,0,' + Math.min(1, this.fadeVal) + ')';
      ctx.fillRect(0, 0, w, h);
    }
    ctx.restore();
  }

  _drawStick(ctx) {
    const x = HUD_STICK.x * this.sx, y = HUD_STICK.y * this.sy;
    const r = HUD_STICK.r * Math.min(this.sx, this.sy);
    ctx.save();
    ctx.fillStyle = 'rgba(10,10,14,0.42)';
    ctx.beginPath(); ctx.arc(x, y, r, 0, 6.283); ctx.fill();
    ctx.strokeStyle = this.stick.active ? 'rgba(216,173,92,0.7)' : 'rgba(216,173,92,0.28)';
    ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(x, y, r, 0, 6.283); ctx.stroke();
    const kx = x + this.stick.dx * r * 0.5, ky = y + this.stick.dy * r * 0.5;
    ctx.fillStyle = this.stick.active ? 'rgba(216,173,92,0.35)' : 'rgba(60,54,45,0.55)';
    ctx.beginPath(); ctx.arc(kx, ky, 20 * Math.min(this.sx, this.sy), 0, 6.283); ctx.fill();
    ctx.strokeStyle = this.stick.active ? '#f7d88b' : '#8a6a37'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(kx, ky, 20 * Math.min(this.sx, this.sy), 0, 6.283); ctx.stroke();
    ctx.restore();
  }

  _drawScreen(ctx) {
    const w = this.w, h = this.h, sx = this.sx, sy = this.sy;
    ctx.save();
    ctx.fillStyle = this.screen === 'title' ? 'rgba(5,5,8,0.56)' : 'rgba(6,5,7,0.82)';
    ctx.fillRect(0, 0, w, h);

    if (this.screen === 'title') {
      ctx.strokeStyle = 'rgba(216,173,92,0.28)'; ctx.lineWidth = 1;
      ctx.strokeRect(22 * sx, 88 * sy, (414 - 44) * sx, (736 - 176) * sy);
      ctx.strokeStyle = 'rgba(216,173,92,0.12)';
      ctx.strokeRect(28 * sx, 94 * sy, (414 - 56) * sx, (736 - 188) * sy);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#8a6a37'; ctx.font = 12 * sx + 'px "Songti SC",serif';
      ctx.fillText('—  东 方 暗 黑 棍 法  —', w / 2, 150 * sy);
      const ty = 286 * sy + Math.sin(this.time * 1.2) * 3;
      ctx.font = 'bold ' + 84 * sx + 'px "Songti SC","STSong","SimSun",serif';
      ctx.lineWidth = 4; ctx.strokeStyle = '#0a0a0d';
      ctx.strokeText('黑 风 山', w / 2, ty);
      const tg = ctx.createLinearGradient(0, ty - 72 * sy, 0, ty + 16 * sy);
      tg.addColorStop(0, '#fbe7b8'); tg.addColorStop(0.55, '#d8ad5c'); tg.addColorStop(1, '#9a6f38');
      ctx.fillStyle = tg; ctx.shadowColor = 'rgba(216,173,92,0.5)'; ctx.shadowBlur = 24;
      ctx.fillText('黑 风 山', w / 2, ty);
      ctx.shadowBlur = 0;
      // 朱印
      ctx.save(); ctx.translate(w / 2 + 112 * sx, ty - 62 * sy); ctx.rotate(-0.08);
      ctx.fillStyle = '#b32b24'; ctx.fillRect(-16 * sx, -16 * sx, 32 * sx, 32 * sx);
      ctx.strokeStyle = '#f2c9b0'; ctx.lineWidth = 1;
      ctx.strokeRect(-13 * sx, -13 * sx, 26 * sx, 26 * sx);
      ctx.fillStyle = '#f7e2cf'; ctx.font = 'bold ' + 13 * sx + 'px "Songti SC",serif';
      ctx.textBaseline = 'middle'; ctx.fillText('天命', 0, 1); ctx.restore();
      ctx.fillStyle = '#e8dcc4'; ctx.font = 20 * sx + 'px "Songti SC",serif';
      ctx.fillText('棍 起 · 天 命', w / 2, ty + 46 * sy);
      ctx.strokeStyle = 'rgba(216,173,92,0.45)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(w / 2 - 66 * sx, ty + 62 * sy); ctx.lineTo(w / 2 + 66 * sx, ty + 62 * sy); ctx.stroke();
      ctx.fillStyle = '#9e9586'; ctx.font = 12 * sx + 'px "Songti SC",serif';
      ctx.fillText('妖气冲天，且看一棍破黑风', w / 2, ty + 92 * sy);
      this._btnLabel = '启  程';
      this._goldButton(ctx, this._rect(207, 588, 186, 54), false);
      ctx.fillStyle = 'rgba(216,173,92,0.6)'; ctx.font = 11 * sx + 'px sans-serif';
      ctx.fillText('左摇杆移动 · 右半屏转视角 · 棍轻击 · 蓄重击', w / 2, 678 * sy);
      ctx.fillStyle = 'rgba(180,172,158,0.42)';
      ctx.fillText('闪翻滚无敌 · 定定身术 · 葫饮葫芦', w / 2, 698 * sy);
    } else if (this.screen === 'death' || this.screen === 'victory') {
      const win = this.screen === 'victory';
      ctx.textAlign = 'center';
      ctx.fillStyle = win ? '#8a6a37' : '#ef4b3a';
      ctx.font = 13 * sx + 'px "Songti SC",serif';
      ctx.fillText(win ? '—  妖 王 伏 诛  —' : '—  败 于 黑 风  —', w / 2, 196 * sy);
      ctx.fillStyle = win ? '#f7d88b' : '#e5c9c3';
      ctx.font = 'bold ' + 48 * sx + 'px "Songti SC",serif';
      ctx.shadowColor = win ? 'rgba(216,173,92,0.5)' : 'rgba(179,43,36,0.5)'; ctx.shadowBlur = 20;
      ctx.fillText(win ? '黑 风 静' : '天 命 未 竟', w / 2, 260 * sy);
      ctx.shadowBlur = 0;
      if (win && this.victoryStats) {
        ctx.fillStyle = '#e8dcc4'; ctx.font = 15 * sx + 'px "Songti SC",serif';
        ctx.fillText(this.victoryStats, w / 2, 316 * sy, w - 48 * sx);
      } else if (!win) {
        ctx.fillStyle = '#9d9486'; ctx.font = 15 * sx + 'px "Songti SC",serif';
        ctx.fillText('百妖未除 · 壮志未酬', w / 2, 316 * sy);
      }
      this._btnLabel = '再  战';
      this._goldButton(ctx, this._rect(207, 592, 186, 54), false);
    } else if (this.screen === 'pause') {
      ctx.textAlign = 'center';
      ctx.fillStyle = '#f7d88b';
      ctx.font = 'bold ' + 48 * sx + 'px "Songti SC",serif';
      ctx.fillText('歇', w / 2, h * 0.44);
      ctx.fillStyle = '#9d9486'; ctx.font = 14 * sx + 'px "Songti SC",serif';
      ctx.fillText('轻触任意处 · 继续降妖', w / 2, h * 0.44 + 40 * sy);
    }
    ctx.restore();
  }
}

window.HUD = HUD;
