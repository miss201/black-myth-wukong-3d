/* ===================== 玩家：天命人 =====================
 * 程序化模型（猴面金箍 + 虎皮裙 + 如意金箍棒 + 环绕灵珠），
 * 状态机：idle/run/roll/轻棍三连/蓄力重棍/定身术/饮酒/
 * hurt/dead。含闪身无敌帧与气力管理。
 * ======================================================= */

// 线性关键帧插值 points=[[t,v],...]
function kf(t, pts) {
  if (t <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    if (t <= pts[i][0]) {
      const [t0, v0] = pts[i - 1], [t1, v1] = pts[i];
      return v0 + (v1 - v0) * (t - t0) / (t1 - t0);
    }
  }
  return pts[pts.length - 1][1];
}

class DestinedOne {
  constructor(game) {
    this.game = game;
    this.maxHp = 110; this.maxSt = 100; this.maxMp = 100;
    this.hp = this.maxHp; this.st = this.maxSt; this.mp = this.maxMp;
    this.gourd = 4; this.gourdHeal = 48;
    this.speed = 5.4; this.sprintSpeed = 8.6; this.rollSpeed = 11.5;
    this.state = 'idle';
    this.stateTime = 0;
    this.facing = 0;               // 面朝角，forward = (sin, 0, cos)
    this.vel = new THREE.Vector3();
    this.hitSet = new Set();
    this.attackIndex = 0;
    this.buffered = false;         // 连招缓冲
    this.chargeT = 0;              // 蓄力时长
    this.hurtIframe = 0;
    this.stDelay = 0;
    this.dead = false;
    this._walkCycle = 0;
    this._didActive = false;
    this._didEffect = false;
    this._perfectDone = false;     // 单次翻滚只触发一次闪身
    this._chargeTick = 0;

    this._buildModel();
    this.position = this.group.position;
    this.position._radius = 0.7;
    this.position.set(0, 0, 8);
  }

  /* ================= 模型 ================= */

  _mat(color, opts) {
    return new THREE.MeshStandardMaterial(Object.assign({ color, roughness: 0.85 }, opts || {}));
  }

  _limb(len, r0, r1, mat) {
    // 返回以关节为原点的肢体组，网格向下延伸
    const g = new THREE.Group();
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, len, 7), mat);
    m.position.y = -len / 2;
    m.castShadow = true;
    g.add(m);
    return g;
  }

  _buildModel() {
    const g = this.group = new THREE.Group();
    const body = this.body = new THREE.Group();
    g.add(body);

    const armorMat = this._mat(0x2b2520, { roughness: 0.78, metalness: 0.25 });
    const bronzeMat = this._mat(0x7a5b32, { roughness: 0.5, metalness: 0.65 });
    const goldMat = this._mat(0xd8ad5c, { roughness: 0.32, metalness: 0.85 });
    const furMat = this._mat(0x5c402b, { roughness: 0.95 });
    const faceMat = this._mat(0xc99b74, { roughness: 0.85 });
    const tigerMat = this._mat(0xb47a3a, { roughness: 0.92 });
    const stripeMat = this._mat(0x23170c, { roughness: 0.95 });
    const redMat = this._mat(0x8c241a, { roughness: 0.85 });
    const staffMat = this._mat(0x3b3630, { roughness: 0.4, metalness: 0.75 });
    const blackMat = this._mat(0x14100e, { roughness: 0.95 });

    // ---- 锁子甲上身 ----
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.46, 0.96, 10), armorMat);
    torso.position.y = 1.08; torso.castShadow = true;
    body.add(torso);
    const chest = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.52, 0.16), bronzeMat);
    chest.position.set(0, 1.26, 0.36); chest.castShadow = true;
    body.add(chest);
    const chestGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.08, 0), goldMat);
    chestGem.position.set(0, 1.26, 0.46); body.add(chestGem);
    // 红布斜披
    const sash = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.0, 0.05), redMat);
    sash.position.set(0.1, 1.08, 0.44); sash.rotation.z = 0.48;
    body.add(sash);

    // ---- 虎皮裙 ----
    const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.66, 0.58, 10), tigerMat);
    skirt.position.y = 0.42; skirt.castShadow = true;
    body.add(skirt);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      const st = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.56, 0.03), stripeMat);
      st.position.set(Math.sin(a) * 0.56, 0.42, Math.cos(a) * 0.56);
      st.rotation.y = a;
      body.add(st);
    }
    // 腰带 + 金扣
    const belt = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.14, 0.66), blackMat);
    belt.position.y = 0.74; body.add(belt);
    const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.1), goldMat);
    buckle.position.set(0, 0.74, 0.34); body.add(buckle);
    // 腰间老葫芦
    const gourdMat = this._mat(0x8a5a2a);
    const gourd1 = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), gourdMat);
    gourd1.position.set(-0.42, 0.68, 0.18);
    const gourd2 = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 6), gourdMat);
    gourd2.position.set(-0.42, 0.83, 0.18);
    body.add(gourd1, gourd2);

    // ---- 猴头 + 金箍 ----
    const head = this.head = new THREE.Group();
    head.position.y = 1.8;
    body.add(head);
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.23, 10, 8), furMat);
    skull.scale.set(1.0, 1.12, 0.95); skull.castShadow = true; head.add(skull);
    const muzzle = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.2, 0.1), faceMat);
    muzzle.position.set(0, -0.05, 0.18); head.add(muzzle);
    const face = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.22, 0.06), faceMat);
    face.position.set(0, 0.04, 0.19); head.add(face);
    // 火眼金睛
    const eyeMat = new THREE.MeshStandardMaterial({ color: 0x2a1004, emissive: 0xffa830, emissiveIntensity: 2.6 });
    const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.045, 0.02), eyeMat);
    eyeL.position.set(-0.075, 0.06, 0.225); head.add(eyeL);
    const eyeR = eyeL.clone(); eyeR.position.x = 0.075; head.add(eyeR);
    // 猴耳
    [-0.23, 0.23].forEach(ex => {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.075, 7, 6), furMat);
      ear.scale.set(0.45, 1, 0.8); ear.position.set(ex, 0.02, 0); head.add(ear);
    });
    // 紧箍儿：金环 + 两端翘起
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.225, 0.026, 6, 20), goldMat);
    band.rotation.x = Math.PI / 2; band.position.y = 0.14; head.add(band);
    [-1, 1].forEach(s => {
      const curl = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.016, 5, 10, Math.PI * 1.4), goldMat);
      curl.position.set(s * 0.12, 0.15, 0.2); curl.rotation.z = s * 0.4; head.add(curl);
    });
    // 颈间红巾
    const scarf = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.1, 10), redMat);
    scarf.position.y = -0.24; head.add(scarf);

    // ---- 四肢 ----
    this.armL = this._limb(0.72, 0.12, 0.1, armorMat);
    this.armL.position.set(-0.5, 1.62, 0);
    const pauldronL = new THREE.Mesh(new THREE.SphereGeometry(0.19, 8, 6), bronzeMat);
    pauldronL.scale.set(1, 0.7, 1); this.armL.add(pauldronL);
    const bracerL = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.1, 0.24, 7), goldMat);
    bracerL.position.y = -0.56; this.armL.add(bracerL);
    const handL = new THREE.Mesh(new THREE.SphereGeometry(0.1, 7, 6), furMat);
    handL.position.y = -0.74; this.armL.add(handL);
    body.add(this.armL);

    this.armR = this._limb(0.72, 0.12, 0.1, armorMat);
    this.armR.position.set(0.5, 1.62, 0);
    const pauldronR = new THREE.Mesh(new THREE.SphereGeometry(0.19, 8, 6), bronzeMat);
    pauldronR.scale.set(1, 0.7, 1); this.armR.add(pauldronR);
    const bracerR = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.1, 0.24, 7), goldMat);
    bracerR.position.y = -0.56; this.armR.add(bracerR);
    const handR = new THREE.Mesh(new THREE.SphereGeometry(0.1, 7, 6), furMat);
    handR.position.y = -0.74; this.armR.add(handR);
    body.add(this.armR);

    // ---- 如意金箍棒（挂在右手） ----
    const sword = this.sword = new THREE.Group();
    sword.position.y = -0.78;
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 2.6, 8), staffMat);
    shaft.position.y = 0.55; shaft.castShadow = true; sword.add(shaft);
    // 两端金箍
    [0.05, 1.83].forEach(y => {
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.082, 0.3, 8), goldMat);
      cap.position.y = y; sword.add(cap);
      const ring1 = new THREE.Mesh(new THREE.TorusGeometry(0.083, 0.014, 5, 12), goldMat);
      ring1.rotation.x = Math.PI / 2; ring1.position.y = y + 0.16; sword.add(ring1);
      const ring2 = ring1.clone(); ring2.position.y = y - 0.16; sword.add(ring2);
    });
    // 棒尾红缨
    const tassel = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.22, 5), redMat);
    tassel.position.y = -0.18; tassel.rotation.x = Math.PI; sword.add(tassel);
    this.armR.add(sword);

    // ---- 腿 ----
    const legMat = this._mat(0x2a211c);
    this.legL = this._limb(0.52, 0.13, 0.11, legMat);
    this.legL.position.set(-0.2, 0.52, 0);
    this.legR = this._limb(0.52, 0.13, 0.11, legMat);
    this.legR.position.set(0.2, 0.52, 0);
    [this.legL, this.legR].forEach(l => {
      const greave = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.115, 0.26, 7), bronzeMat);
      greave.position.y = -0.38; l.add(greave);
      const boot = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.1, 0.3), blackMat);
      boot.position.set(0, -0.54, 0.06); l.add(boot);
      body.add(l);
    });

    // 蓄力重棍时泛金红光
    this.bodyMat = armorMat;
  }

  /* ================= 状态切换 ================= */

  _setState(s) {
    this.state = s;
    this.stateTime = 0;
    this._didActive = false;
    this._didEffect = false;
    this._perfectDone = false;
  }

  get busy() {
    return ['attack1', 'attack2', 'attack3', 'heavyCharge', 'heavy', 'immobilize', 'drink', 'hurt', 'dead'].includes(this.state);
  }

  /* ================= 主更新 ================= */

  update(dt) {
    const input = this.game.input;
    const cam = this.game.cameraRig;

    this.stateTime += dt;
    this.hurtIframe = Math.max(0, this.hurtIframe - dt);
    this.stDelay = Math.max(0, this.stDelay - dt);

    // 资源回复
    if (this.stDelay <= 0 && !['roll', 'heavyCharge'].includes(this.state)) {
      this.st = Math.min(this.maxSt, this.st + 26 * dt);
    }
    this.mp = Math.min(this.maxMp, this.mp + 8 * dt);

    // ---- 输入意图 ----
    const mv = new THREE.Vector3();
    const fwd = cam.flatForward().clone();
    const right = cam.flatRight().clone();
    if (input.keys['KeyW']) mv.add(fwd);
    if (input.keys['KeyS']) mv.sub(fwd);
    if (input.keys['KeyA']) mv.sub(right);
    if (input.keys['KeyD']) mv.add(right);
    const moving = mv.lengthSq() > 0.001;
    if (moving) mv.normalize();

    const sprinting = input.keys['ShiftLeft'] && moving && this.st > 1 && !this.busy;

    /* ---------- 各状态 ---------- */
    switch (this.state) {
      case 'idle':
      case 'run': {
        if (this.dead) break;
        const spd = sprinting ? this.sprintSpeed : this.speed;
        if (sprinting) { this.st -= 14 * dt; this.stDelay = 0.5; }
        this._moveToward(mv, spd, dt, 10);
        if (moving) this._faceToward(mv, dt, 12);
        this.state = moving ? 'run' : 'idle';

        // 翻滚
        if (input.edges.space && this.st >= 22) {
          this.st -= 22; this.stDelay = 0.7;
          this._rollDir = moving ? mv.clone() : new THREE.Vector3(Math.sin(this.facing), 0, Math.cos(this.facing));
          this._faceToward(this._rollDir, 1, 99);
          this._setState('roll');
          this.game.audio.play('roll');
          this.game.fx.dust(this.position, 5);
          break;
        }
        // 轻棍
        if (input.edges.attackL && this.st >= 8) {
          this._startLight(0);
          break;
        }
        // 重棍蓄力
        if (input.edges.attackRDown && this.st >= 24) {
          this._setState('heavyCharge');
          this.chargeT = 0;
          this.game.audio.play('chargeStart');
          break;
        }
        // 定身术
        if (input.edges.q && this.mp >= 40) {
          this.mp -= 40;
          this._setState('immobilize');
          this._faceNearestEnemy();
          this.game.audio.play('immobilize');
          this.game.hud.slotFlash('immobilize');
          break;
        }
        // 饮酒
        if (input.edges.r && this.gourd > 0) {
          this.gourd--;
          this.game.stats.gourd++;
          this._setState('drink');
          this.game.audio.play('drink');
          this.game.hud.setGourd(this.gourd);
          break;
        }
        break;
      }

      case 'roll': {
        const T = this.stateTime;
        const spd = this.rollSpeed * (1 - Math.max(T - 0.3, 0) * 1.4);
        this.vel.copy(this._rollDir).multiplyScalar(Math.max(spd, 3));
        this.position.addScaledVector(this.vel, dt);
        if (T >= 0.52) this._setState('idle');
        break;
      }

      case 'attack1':
      case 'attack2':
      case 'attack3': {
        const cfg = DestinedOne.ATTACKS[this.attackIndex];
        // 朝 Boss 自动瞄准（前半段）
        if (this.stateTime < cfg.dur * 0.45) this._faceNearestEnemy(dt, 10);
        this._moveToward(new THREE.Vector3(), 0, dt, 6); // 摩擦
        // 前冲
        const lungeT = cfg.dur * 0.32;
        if (this.stateTime > lungeT && this.stateTime < lungeT + 0.12) {
          this.vel.set(Math.sin(this.facing), 0, Math.cos(this.facing)).multiplyScalar(cfg.lunge);
          this.position.addScaledVector(this.vel, dt);
        }
        // 主动帧：结算伤害
        if (!this._didActive && this.stateTime >= cfg.active) {
          this._didActive = true;
          this.game.audio.play('swing');
          this.game.fx.swordArc(this.position, this.facing, 0xffe0a0, cfg.range + 0.6, 0.16);
          Combat.playerStrike(this.game, this.hitSet, cfg.range, cfg.arc, cfg.dmg, false);
        }
        // 连招缓冲：主动帧后可接下一式
        if (input.edges.attackL && this.stateTime >= cfg.active) this.buffered = true;
        if (this.buffered && this.stateTime >= cfg.chain && this.attackIndex < 2 && this.st >= 8) {
          this._startLight(this.attackIndex + 1);
          break;
        }
        if (this.stateTime >= cfg.dur) this._setState('idle');
        break;
      }

      case 'heavyCharge': {
        this.chargeT += dt;
        this._moveToward(new THREE.Vector3(), 0, dt, 8);
        this.stDelay = 0.6;
        if (this.chargeT > 0.35) {
          this._chargeTick -= dt;
          if (this._chargeTick <= 0) {
            this._chargeTick = 0.09;
            const tip = this.swordTipWorld();
            const c = this.chargeT > 1.4 ? 0xff6030 : 0xffc060;
            this.game.fx.sparks(tip, c, 3, 2.5, 0.35);
          }
        }
        if (input.edges.attackRUp || !input.keys['KeyK'] && !input.mouse.r) {
          this._releaseHeavy();
        }
        if (this.chargeT > 2.2) this._releaseHeavy();
        break;
      }

      case 'heavy': {
        const T = this.stateTime;
        this._faceNearestEnemy(dt, 8);
        this._moveToward(new THREE.Vector3(), 0, dt, 6);
        if (T > 0.18 && T < 0.34) {
          this.vel.set(Math.sin(this.facing), 0, Math.cos(this.facing)).multiplyScalar(7);
          this.position.addScaledVector(this.vel, dt);
        }
        if (!this._didActive && T >= 0.24) {
          this._didActive = true;
          this.game.audio.play('swingHeavy');
          this.game.fx.swordArc(this.position, this.facing, 0xff8040, 4.2, 0.22);
          this.game.cameraRig.shake(0.16, 0.2);
          Combat.playerStrike(this.game, this.hitSet, 3.5, 150, this._heavyDmg, true);
          this.game.fx.ring(this.position, 0xffa050, 0.5, 4, 0.35);
        }
        if (T >= 0.55) this._setState('idle');
        break;
      }

      case 'immobilize': {
        const T = this.stateTime;
        this._moveToward(new THREE.Vector3(), 0, dt, 8);
        if (!this._didActive && T >= 0.28) {
          this._didActive = true;
          const n = Combat.immobilize(this.game, 9);
          this.game.fx.ring(this.position, 0xffd870, 1, 9.5, 0.55);
          this.game.fx.ring(this.position, 0xfff0c0, 0.5, 8.5, 0.4);
          this.game.fx.sparks(new THREE.Vector3(this.position.x, this.position.y + 1.2, this.position.z), 0xffd870, 20, 6, 0.6);
          if (n > 0) {
            this.game.hud.actionFlash('缚！');
            this.game.cameraRig.shake(0.1, 0.25);
          }
        }
        if (T >= 0.6) this._setState('idle');
        break;
      }

      case 'drink': {
        const T = this.stateTime;
        this._moveToward(new THREE.Vector3(), 0, dt, 8);
        if (!this._didActive && T >= 0.55) {
          this._didActive = true;
          this.hp = Math.min(this.maxHp, this.hp + this.gourdHeal);
          this.game.audio.play('heal');
          this.game.fx.sparks(new THREE.Vector3(this.position.x, this.position.y + 1.4, this.position.z), 0x8fe08f, 14, 3, 0.7);
          this.game.hud.dmgNum(new THREE.Vector3(this.position.x, this.position.y + 2.2, this.position.z), '+' + this.gourdHeal, 'heal');
        }
        if (T >= 1.05) this._setState('idle');
        break;
      }

      case 'hurt': {
        this._moveToward(new THREE.Vector3(), 0, dt, 7);
        if (this.stateTime >= 0.32) this._setState('idle');
        break;
      }

      case 'dead': {
        // 倒地由动画处理
        this._moveToward(new THREE.Vector3(), 0, dt, 5);
        break;
      }
    }

    // 竞技场边界
    const r = Math.sqrt(this.position.x ** 2 + this.position.z ** 2);
    const maxR = this.game.world.arenaRadius - 0.6;
    if (r > maxR) {
      this.position.x *= maxR / r;
      this.position.z *= maxR / r;
    }

    this._animate(dt, moving, sprinting);
  }

  /* ================= 动作辅助 ================= */

  _startLight(index) {
    this.attackIndex = index;
    this.buffered = false;
    this.hitSet = new Set();
    this.st -= 8; this.stDelay = 0.55;
    this._faceNearestEnemy(1, 99);
    this._setState('attack' + (index + 1));
  }

  _releaseHeavy() {
    this.game.audio.stopCharge();
    this.game.audio.play('chargeRelease');
    const charge = Math.min(this.chargeT / 1.6, 1);
    this._heavyDmg = 34 + 30 * charge;
    this.st -= 24; this.stDelay = 0.7;
    this.hitSet = new Set();
    this._faceNearestEnemy(1, 99);
    this._setState('heavy');
  }

  _faceNearestEnemy(dt = 0.016, rate = 10) {
    // 攻击自动瞄准：优先妖王
    let target = null;
    const boss = this.game.boss;
    if (boss && !boss.dead && Combat.dist2D(this.position, boss.position) < 16) target = boss.position;
    else {
      let best = 99;
      for (const g of this.game.wolves) {
        if (g.dead) continue;
        const d = Combat.dist2D(this.position, g.position);
        if (d < best && d < 10) { best = d; target = g.position; }
      }
    }
    if (!target) return;
    const want = Math.atan2(target.x - this.position.x, target.z - this.position.z);
    this.facing = this._lerpAngle(this.facing, want, Math.min(rate * dt, 1));
  }

  _lerpAngle(a, b, t) {
    let diff = b - a;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    return a + diff * t;
  }

  _faceToward(dir, dt, rate) {
    const want = Math.atan2(dir.x, dir.z);
    this.facing = this._lerpAngle(this.facing, want, Math.min(rate * dt, 1));
  }

  _moveToward(desiredVel, speed, dt, accel) {
    const k = Math.min(accel * dt, 1);
    this.vel.lerp(desiredVel.clone().multiplyScalar(speed), k);
    this.position.addScaledVector(this.vel, dt);
  }

  swordTipWorld() {
    const v = new THREE.Vector3(0, 1.5, 0);
    this.sword.localToWorld(v);
    return v;
  }

  /* ================= 受击 ================= */

  inRollIframe() {
    return this.state === 'roll' && this.stateTime > 0.04 && this.stateTime < 0.42;
  }

  takeDamage(dmg, fromPos) {
    if (this.dead) return false;
    // ---- 闪身：翻滚无敌帧内被击中 ----
    if (this.inRollIframe() && !this._perfectDone) {
      this._perfectDone = true;
      this.game.onPerfectDodge();
      return 'perfect';
    }
    if (this.hurtIframe > 0 || this.state === 'roll') return false;

    this.hp -= dmg;
    this.hurtIframe = 0.8;
    this.game.stats.hits++;
    this.game.audio.play('hurt');
    this.game.hud.vignetteHit();
    this.game.cameraRig.shake(0.22, 0.3);
    const hpPos = new THREE.Vector3(this.position.x, this.position.y + 1.4, this.position.z);
    this.game.fx.bloodMist(hpPos);
    this.game.hud.dmgNum(hpPos, Math.round(dmg), 'player');
    // 击退
    if (fromPos) {
      const kb = new THREE.Vector3().subVectors(this.position, fromPos).setY(0).normalize().multiplyScalar(7);
      this.vel.add(kb);
    }
    if (this.hp <= 0) {
      this.hp = 0;
      this.die();
      return 'hit';
    }
    // 饮酒/蓄力被打断
    if (['drink', 'heavyCharge'].includes(this.state)) {
      this.game.audio.stopCharge();
    }
    this._setState('hurt');
    return 'hit';
  }

  die() {
    this.dead = true;
    this._setState('dead');
    this.game.audio.stopCharge();
    this.game.onPlayerDeath();
  }

  reset(pos) {
    this.hp = this.maxHp; this.st = this.maxSt; this.mp = this.maxMp;
    this.gourd = 4; this.dead = false;
    this.hurtIframe = 0;
    this.vel.set(0, 0, 0);
    this._setState('idle');
    this.group.visible = true;
    this.position.copy(pos || new THREE.Vector3(0, 0, 8));
    this.facing = Math.PI;
    this.game.hud.setGourd(4);
  }

  /* ================= 动画 ================= */

  _animate(dt, moving, sprinting) {
    this.group.rotation.y = this.facing;

    // ---- 基础姿态 ----
    const P = {
      bodyY: 0, bodyRx: 0, bodyRz: 0, twist: 0,
      armRx: -0.3, armRz: -0.08, armLx: -0.25, armLz: 0.08,
      swordRx: 0.15, swordRy: 0, swordRz: 0,
      headRx: 0, legAmp: 0, legPhase: this._walkCycle,
      bob: 0,
    };

    if (this.state === 'run') {
      const spd = this.vel.length();
      this._walkCycle += dt * (4 + spd * 1.1);
      P.legAmp = THREE.MathUtils.clamp(spd / this.sprintSpeed, 0.2, 1) * 0.75;
      P.armRx += Math.sin(this._walkCycle) * 0.4;
      P.armLx += -Math.sin(this._walkCycle) * 0.4;
      P.bob = Math.abs(Math.sin(this._walkCycle)) * 0.05;
      P.bodyRx = 0.08;
    } else if (this.state === 'idle') {
      P.bob = Math.sin(performance.now() * 0.0018) * 0.025;
      P.armRx += Math.sin(performance.now() * 0.0018) * 0.03;
    }

    // ---- 动作覆盖 ----
    const T = this.stateTime;
    switch (this.state) {
      case 'roll': {
        P.bodyRx = -T / 0.52 * Math.PI * 2;
        P.bodyY = -0.18 + Math.sin(T / 0.52 * Math.PI) * 0.12;
        P.armRx = -1.0; P.armLx = -0.9;
        P.swordRx = 1.2;
        break;
      }
      case 'attack1': { // 右→左 横扫
        P.armRx = kf(T, [[0, -0.3], [0.12, -1.45], [0.26, -1.3], [0.42, -0.3]]);
        P.armRz = kf(T, [[0, -0.08], [0.12, -1.1], [0.26, 0.75], [0.42, -0.08]]);
        P.twist = kf(T, [[0, 0], [0.12, 0.45], [0.26, -0.4], [0.42, 0]]);
        P.swordRz = 1.5;
        P.bodyRx = 0.1;
        break;
      }
      case 'attack2': { // 左→右 回扫
        P.armRx = kf(T, [[0, -0.3], [0.1, -1.4], [0.24, -1.25], [0.42, -0.3]]);
        P.armRz = kf(T, [[0, -0.08], [0.1, 0.8], [0.24, -1.0], [0.42, -0.08]]);
        P.twist = kf(T, [[0, 0], [0.1, -0.4], [0.24, 0.45], [0.42, 0]]);
        P.swordRz = -1.5;
        break;
      }
      case 'attack3': { // 劈砍
        P.armRx = kf(T, [[0, -0.3], [0.16, -2.7], [0.3, -0.55], [0.55, -0.3]]);
        P.armLx = kf(T, [[0, -0.25], [0.16, -2.2], [0.3, -0.4], [0.55, -0.25]]);
        P.bodyY = kf(T, [[0, 0], [0.16, 0.1], [0.3, -0.16], [0.55, 0]]);
        P.swordRx = 0.3;
        break;
      }
      case 'heavyCharge': {
        const c = Math.min(this.chargeT / 1.6, 1);
        P.armRx = -0.3 - c * 2.2;
        P.armRz = -0.08 - c * 0.5;
        P.bodyY = -c * 0.16;
        P.bodyRx = -c * 0.12;
        P.twist = c * 0.55;
        P.swordRx = 0.5;
        break;
      }
      case 'heavy': {
        P.armRx = kf(T, [[0, -2.5], [0.24, -0.35], [0.55, -0.3]]);
        P.armLx = kf(T, [[0, -2.0], [0.24, -0.3], [0.55, -0.25]]);
        P.bodyY = kf(T, [[0, 0.05], [0.24, -0.22], [0.55, -0.05]]);
        P.bodyRx = kf(T, [[0, -0.15], [0.24, 0.3], [0.55, 0.1]]);
        break;
      }
      case 'immobilize': {
        P.armRx = kf(T, [[0, -0.3], [0.2, -1.5], [0.6, -1.4]]);
        P.armLx = kf(T, [[0, -0.25], [0.2, -1.5], [0.6, -1.4]]);
        P.bodyRx = 0.06;
        break;
      }
      case 'drink': {
        P.armLx = kf(T, [[0, -0.25], [0.3, -2.3], [0.85, -2.35], [1.05, -0.25]]);
        P.headRx = kf(T, [[0, 0], [0.35, -0.4], [0.85, -0.35], [1.05, 0]]);
        break;
      }
      case 'hurt': {
        P.bodyRx = kf(T, [[0, 0], [0.08, -0.22], [0.32, 0]]);
        P.armRx = kf(T, [[0, -0.3], [0.1, -0.8], [0.32, -0.3]]);
        break;
      }
      case 'dead': {
        const k = Math.min(T / 0.9, 1);
        P.bodyRx = -k * Math.PI / 2 * 0.92;
        P.bodyY = -k * 0.32;
        P.armRx = -0.6 * k; P.armLx = -0.5 * k;
        P.swordRx = 1.4 * k;
        break;
      }
    }

    // ---- 应用 ----
    this.body.position.y = P.bodyY + P.bob;
    this.body.rotation.x = P.bodyRx;
    this.body.rotation.z = P.bodyRz;
    this.body.rotation.y = P.twist;
    this.armR.rotation.x = P.armRx;
    this.armR.rotation.z = P.armRz;
    this.armL.rotation.x = P.armLx;
    this.armL.rotation.z = P.armLz;
    this.sword.rotation.x = P.swordRx;
    this.sword.rotation.y = P.swordRy;
    this.sword.rotation.z = P.swordRz;
    this.head.rotation.x = P.headRx;
    const swing = Math.sin(P.legPhase) * P.legAmp;
    this.legL.rotation.x = swing;
    this.legR.rotation.x = -swing;
    // 重棍蓄力时袍身发暗红光
    const glow = this.state === 'heavyCharge' ? Math.min(this.chargeT / 1.6, 1) : 0;
    this.bodyMat.emissive.setHex(0xff3010);
    this.bodyMat.emissiveIntensity = glow * 0.35;
  }

}

/* 三段轻棍参数 */
DestinedOne.ATTACKS = [
  { dmg: 12, dur: 0.42, active: 0.15, chain: 0.3, range: 2.8, arc: 115, lunge: 3.2 },
  { dmg: 14, dur: 0.42, active: 0.15, chain: 0.3, range: 2.8, arc: 115, lunge: 3.2 },
  { dmg: 20, dur: 0.58, active: 0.2, chain: 9, range: 3.1, arc: 120, lunge: 4.6 },
];

window.DestinedOne = DestinedOne;
window.ZhongKui = DestinedOne;
window.kf = kf;
