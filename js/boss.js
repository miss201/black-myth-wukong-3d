/* ===================== Boss：黑风大王·黑熊精 =====================
 * 两阶段状态机：
 *  一阶段 —— 三连熊掌 / 旋扫 / 跳劈震地 / 冲撞
 *  二阶段(50%血) —— 狂焰变大变赤：狂暴连爪 / 黑风赤焰弹幕 / 召唤狼妖
 * 踉跄(poise)系统：累积伤害到阈值会大硬直，给玩家输出窗口。
 * ============================================================== */

class Boss {
  constructor(game) {
    this.game = game;
    this.maxHp = 620;
    this.hp = this.maxHp;
    this.phase = 1;
    this.dead = false;
    this.state = 'idle';
    this.stateTime = 0;
    this.facing = 0;                 // 面朝角 forward=(sin,0,cos)
    this.frozen = 0;
    this.poise = 0;
    this.poiseMax = 130;
    this.invuln = true;              // 出场/魔化演出中无敌
    this._hitFlash = 0;
    this._clawIdx = 0;
    this._clawPhase = 'wind';
    this._clawT = 0;
    this._clawArm = 1;
    this._dashDir = new THREE.Vector3();
    this._leapFrom = new THREE.Vector3();
    this._leapTo = new THREE.Vector3();
    this._hitDone = false;
    this._tele = null;               // 当前地面警示
    this._projTick = 0;
    this._projCount = 0;
    this.projectiles = [];
    this._walkCycle = 0;
    this._spinExtra = 0;
    this._scale = 1;

    this._build();
    this.position = this.group.position;
    this.position._radius = 1.6;
    this.position.set(0, -8, -5);
    this.group.visible = false;
  }

  /* ================= 模型 ================= */

  _mat(color, opts) {
    return new THREE.MeshStandardMaterial(Object.assign({ color, roughness: 0.85 }, opts || {}));
  }

  _build() {
    const g = this.group = new THREE.Group();
    const body = this.body = new THREE.Group();
    g.add(body);

    const furMat = this.bodyMat = this._mat(0x171619, { roughness: 0.92, metalness: 0.05, emissive: 0x000000, emissiveIntensity: 1 });
    const maneMat = this._mat(0x2b2624, { roughness: 0.98 });
    const bronzeMat = this._mat(0x5b4228, { roughness: 0.5, metalness: 0.55 });
    const goldMat = this._mat(0xc9a052, { roughness: 0.35, metalness: 0.8 });
    const fangMat = this._mat(0xd9cdb4, { roughness: 0.55 });
    const clawMat = this.clawMat = this._mat(0x1c1917, { emissive: 0x000000 });
    const glowRed = this.eyeMat = new THREE.MeshStandardMaterial({
      color: 0x240804, emissive: 0xff3a18, emissiveIntensity: 3,
    });

    // ---- 熊躯 ----
    const torso = new THREE.Mesh(new THREE.SphereGeometry(1.3, 12, 10), furMat);
    torso.scale.set(1, 1.08, 0.86);
    torso.position.y = 3.1; torso.castShadow = true;
    body.add(torso);
    // 胸腹棕毛
    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.92, 10, 8), maneMat);
    belly.scale.set(1, 1.05, 0.45);
    belly.position.set(0, 3.15, 0.82);
    body.add(belly);
    // 青铜胸甲 + 金钉
    const chest = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.9, 0.32), bronzeMat);
    chest.position.set(0, 3.55, 0.95); chest.castShadow = true;
    body.add(chest);
    for (let i = -1; i <= 1; i++) {
      const stud = new THREE.Mesh(new THREE.SphereGeometry(0.09, 6, 5), goldMat);
      stud.position.set(i * 0.42, 3.55, 1.12); body.add(stud);
    }
    // 金腰带
    const waist = new THREE.Mesh(new THREE.CylinderGeometry(1.02, 0.92, 0.34, 10), goldMat);
    waist.position.y = 2.05; body.add(waist);
    // 背脊鬃毛
    for (let i = 0; i < 5; i++) {
      const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.7 - i * 0.06, 5), maneMat);
      tuft.position.set(0, 4.1 - i * 0.42, -1.02 - i * 0.04);
      tuft.rotation.x = -0.8;
      body.add(tuft);
    }

    // ---- 熊首 ----
    const head = this.head = new THREE.Group();
    head.position.y = 4.55;
    body.add(head);
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.62, 10, 8), furMat);
    skull.scale.set(1.06, 0.96, 1.0);
    skull.castShadow = true; head.add(skull);
    // 熊吻 + 鼻
    const snout = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.34, 0.42), maneMat);
    snout.position.set(0, -0.14, 0.52); head.add(snout);
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), furMat);
    nose.position.set(0, -0.04, 0.72); head.add(nose);
    // 赤瞳
    [-0.22, 0.22].forEach(x => {
      const e = new THREE.Mesh(new THREE.SphereGeometry(0.085, 7, 6), glowRed);
      e.position.set(x, 0.1, 0.52); head.add(e);
    });
    // 圆熊耳
    [-0.48, 0.48].forEach(x => {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), furMat);
      ear.position.set(x, 0.48, 0); head.add(ear);
      const inner = new THREE.Mesh(new THREE.SphereGeometry(0.11, 7, 5), goldMat);
      inner.position.set(x, 0.48, 0.12); inner.scale.z = 0.4; head.add(inner);
    });
    // 獠牙
    [-0.2, 0.2].forEach(x => {
      const tusk = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.38, 6), fangMat);
      tusk.position.set(x, -0.36, 0.54);
      tusk.rotation.x = Math.PI - 0.2;
      head.add(tusk);
    });
    // 黑风大王金冠
    const crown = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.06, 6, 16), goldMat);
    crown.rotation.x = Math.PI / 2; crown.position.y = 0.36; head.add(crown);
    const crest = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.46, 5), goldMat);
    crest.position.set(0, 0.62, 0.28); crest.rotation.x = -0.35; head.add(crest);

    // ---- 熊臂（巨掌利爪） ----
    const armMat = furMat;
    const makeArm = (side) => {
      const arm = new THREE.Group();
      arm.position.set(1.22 * side, 4.05, 0);
      const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.38, 1.45, 8), armMat);
      upper.position.y = -0.72; upper.castShadow = true;
      arm.add(upper);
      // 肩鬃
      const hump = new THREE.Mesh(new THREE.SphereGeometry(0.56, 8, 6), maneMat);
      hump.position.y = 0.05; hump.scale.set(1, 0.85, 1);
      arm.add(hump);
      const fore = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.42, 1.35, 8), armMat);
      fore.position.y = -2.0; fore.castShadow = true;
      arm.add(fore);
      const bracer = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.32, 8), goldMat);
      bracer.position.y = -2.4; arm.add(bracer);
      for (let i = 0; i < 3; i++) {
        const claw = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.62, 5), fangMat);
        claw.position.set((i - 1) * 0.2, -2.9, 0.1);
        claw.rotation.x = Math.PI - 0.35;
        arm.add(claw);
      }
      body.add(arm);
      return arm;
    };
    this.armR = makeArm(1);
    this.armL = makeArm(-1);

    // ---- 粗壮熊腿 ----
    const makeLeg = (side) => {
      const leg = new THREE.Group();
      leg.position.set(0.58 * side, 1.6, 0);
      const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.4, 1.1, 8), furMat);
      thigh.position.y = -0.55; thigh.castShadow = true;
      leg.add(thigh);
      const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.44, 0.9, 8), furMat);
      shin.position.y = -1.35; shin.castShadow = true;
      leg.add(shin);
      const paw = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.24, 0.8), maneMat);
      paw.position.set(0, -1.75, 0.16); leg.add(paw);
      body.add(leg);
      return leg;
    };
    this.legR = makeLeg(1);
    this.legL = makeLeg(-1);

    // ---- 黑风妖气环绕光 ----
    this.aura = new THREE.PointLight(0xff5a28, 26, 24, 2);
    this.aura.position.y = 3.6;
    g.add(this.aura);

    this.game.scene.add(g);
  }

  /* ================= 出场 / 魔化 / 死亡演出 ================= */

  // main 在 Boss 登场演出时调用；结束后回调开始战斗
  beginRise(onDone) {
    this.group.visible = true;
    this.state = 'rising';
    this.stateTime = 0;
    this._riseDone = onDone;
    this.game.audio.play('roar');
  }

  _transform() {
    this.state = 'transform';
    this.stateTime = 0;
    this.invuln = true;
    this._cancelTele();
    this.game.audio.play('transform');
    this.game.cameraRig.shake(0.5, 2.2);
    this.game.hud.actionFlash('黑风狂焰');
  }

  /* ================= 受击 / 冻结 ================= */

  takeDamage(dmg, fromPos, heavy) {
    if (this.dead || this.invuln || this.state === 'rising') return false;
    this.hp -= dmg;
    this._hitFlash = 0.12;
    this.poise += dmg * (heavy ? 1.9 : 1);

    if (this.hp <= 0) {
      this.hp = 0;
      this.dead = true;
      this._cancelTele();
      this.state = 'dying';
      this.stateTime = 0;
      this.game.audio.play('roar');
      this.game.audio.stopDrums();
      this.game.cameraRig.shake(0.4, 1.0);
      this.game.onBossDefeated();
      return 'died';
    }

    // 二阶段触发
    if (this.phase === 1 && this.hp <= this.maxHp * 0.5) {
      this._transform();
      return 'hit';
    }

    // 踉跄：削韧成功，大硬直
    if (this.poise >= this.poiseMax) {
      this.poise = 0;
      this._cancelTele();
      this.state = 'stagger';
      this.stateTime = 0;
      this.game.audio.play('roarShort');
      this.game.hud.actionFlash('踉 跄');
      this.game.fx.ring(this.position, 0xffe0a0, 1, 4, 0.4);
      this.game.cameraRig.shake(0.2, 0.4);
    }
    return 'hit';
  }

  freeze(dur) {
    if (this.dead || this.invuln || this.state === 'rising') return;
    this.frozen = dur;
    if (!['dying', 'transform', 'stagger'].includes(this.state)) {
      this._cancelTele();
      this.state = 'frozen';
      this.stateTime = 0;
    }
    this.bodyMat.emissive.setHex(0xd8b060);
    this.bodyMat.emissiveIntensity = 0.8;
  }

  _unfreeze() {
    this.frozen = 0;
    this._phaseColor();
    this.state = 'idle';
    this.stateTime = 0;
    this.idleDur = 0.8;
  }

  _phaseColor() {
    this.bodyMat.emissive.setHex(this.phase === 2 ? 0xff2810 : 0x000000);
    this.bodyMat.emissiveIntensity = this.phase === 2 ? 0.35 : 1;
    this.eyeMat.emissive.setHex(this.phase === 2 ? 0xff2010 : 0xff8028);
    this.aura.color.setHex(this.phase === 2 ? 0xff2010 : 0xff7030);
    this.aura.intensity = this.phase === 2 ? 42 : 20;
  }

  _cancelTele() {
    if (this._tele) { this._tele.dead = true; this._tele = null; }
  }

  /* ================= 主更新 ================= */

  update(dt) {
    this.stateTime += dt;
    const player = this.game.player;
    const toPlayer = new THREE.Vector3().subVectors(player.position, this.position).setY(0);
    const dist = toPlayer.length();
    const dir = toPlayer.clone().normalize();
    this._hitFlash = Math.max(0, this._hitFlash - dt);

    if (this.frozen > 0 && this.state !== 'frozen' && !this.dead) {
      this.frozen -= dt;
      if (this.frozen <= 0) this._unfreeze();
    }

    // 攻击节奏：二阶段更快
    const fast = this.phase === 2 ? 0.72 : 1;

    switch (this.state) {
      /* ---------- 出场 ---------- */
      case 'rising': {
        const T = this.stateTime;
        this.group.position.y = -8 + Math.min(T / 2.2, 1) * 8;
        if (T < 2.0 && Math.floor(T * 4) !== Math.floor((T - dt) * 4)) {
          this.game.fx.debrisBurst(new THREE.Vector3(0, 0, -5), 6);
          this.game.cameraRig.shake(0.3, 0.3);
          this.game.audio.play('quake');
        }
        this._faceDir(dir, dt, 4);
        if (T >= 2.4) {
          this.group.position.y = 0;
          this.state = 'idle';
          this.stateTime = 0;
          this.idleDur = 1.0;
          this.invuln = false;
          if (this._riseDone) { const cb = this._riseDone; this._riseDone = null; cb(); }
        }
        break;
      }

      /* ---------- 魔化 ---------- */
      case 'transform': {
        const T = this.stateTime;
        const k = Math.min(T / 2.4, 1);
        this._scale = 1 + k * 0.3;
        this.group.scale.setScalar(this._scale);
        if (T < 2.2 && Math.random() < 0.5) {
          this.game.fx.sparks(
            new THREE.Vector3(this.position.x + (Math.random() - 0.5) * 4, 1 + Math.random() * 5, this.position.z + (Math.random() - 0.5) * 4),
            Math.random() < 0.5 ? 0xff4020 : 0xff8030, 3, 5, 0.5
          );
        }
        if (T >= 0.2 && !this._tfRing) {
          this._tfRing = true;
          this.game.fx.ring(this.position, 0xff5020, 1, 16, 1.4);
          this.game.fx.dust(this.position, 20);
        }
        if (T >= 2.4) {
          this._tfRing = false;
          this.phase = 2;
          this.poiseMax = 190;
          this._phaseColor();
          this.invuln = false;
          this.game.audio.play('roar');
          this.state = 'idle';
          this.stateTime = 0;
          this.idleDur = 0.6;
          // 魔化瞬间震开玩家
          if (dist < 7) {
            const push = new THREE.Vector3().subVectors(player.position, this.position).setY(0).normalize().multiplyScalar(10);
            player.vel.add(push);
          }
        }
        break;
      }

      /* ---------- 踉跄 ---------- */
      case 'stagger': {
        if (this.stateTime >= 1.6) {
          this.state = 'idle';
          this.stateTime = 0;
          this.idleDur = 0.4;
        }
        break;
      }

      /* ---------- 冻结 ---------- */
      case 'frozen': {
        this.frozen -= dt;
        if (this.frozen <= 0) this._unfreeze();
        break;
      }

      /* ---------- 决策 ---------- */
      case 'idle': {
        this._faceDir(dir, dt, 3);
        if (this.stateTime >= (this.idleDur || 1)) this._pickAttack(dist, dir);
        break;
      }

      /* ---------- 追击 ---------- */
      case 'chase': {
        this._faceDir(dir, dt, 5);
        const spd = (this.phase === 2 ? 4.6 : 3.6) * fast;
        if (dist > 3.2) {
          this.position.addScaledVector(dir, spd * dt);
          this._walkCycle += dt * 5;
        } else {
          this.state = 'idle';
          this.stateTime = 0;
          this.idleDur = 0.1;
        }
        // 追击超时直接强行出手
        if (this.stateTime > 3.2) {
          this.state = 'idle'; this.stateTime = 0; this.idleDur = 0;
        }
        break;
      }

      /* ---------- 三连爪 ---------- */
      case 'claw': {
        this._clawT += dt;
        const wind = 0.42 * fast;
        if (this._clawPhase === 'wind') {
          this._faceDir(dir, dt, 7);
          // 前摇：爪子泛红光
          this.clawMat.emissive.setHex(0xff2010);
          this.clawMat.emissiveIntensity = Math.min(this._clawT / wind, 1) * 1.6;
          if (this._clawT >= wind) {
            this._clawPhase = 'hit';
            this._clawT = 0;
            this._hitDone = false;
          }
        } else if (this._clawPhase === 'hit') {
          if (this._clawT < 0.14) {
            this.position.addScaledVector(dir, 5.5 * dt); // 出爪前冲
          }
          if (!this._hitDone && this._clawT >= 0.06) {
            this._hitDone = true;
            this.game.audio.play('swingHeavy');
            const armPos = this._clawArm > 0 ? this.armR : this.armL;
            this.game.fx.swordArc(this.position, this.facing, 0xff6a28, 5.2, 0.16);
            const dmg = this.phase === 2 ? 20 : 16;
            if (Combat.inArc(this.position, this.facing, player.position, 4.6, 120)) {
              Combat.tryHurtPlayer(this.game, dmg, this.position);
            }
          }
          if (this._clawT >= 0.3) {
            this._clawIdx++;
            this.clawMat.emissiveIntensity = 0;
            const total = this.phase === 2 ? 4 : 3;
            if (this._clawIdx >= total) {
              this.state = 'idle';
              this.stateTime = 0;
              this.idleDur = (this.phase === 2 ? 0.7 : 1.2) + Math.random() * 0.6;
            } else {
              this._clawPhase = 'wind';
              this._clawT = 0;
              this._clawArm *= -1;
            }
          }
        }
        break;
      }

      /* ---------- 旋扫 ---------- */
      case 'sweep': {
        const T = this.stateTime;
        const wind = 0.7 * fast;
        if (T < wind) {
          this._faceDir(dir, dt, 3);
        } else if (T < wind + 0.38) {
          // 旋转扫击
          this._spinExtra = ((T - wind) / 0.38) * Math.PI * 2;
          if (!this._hitDone) {
            this._hitDone = true;
            this.game.audio.play('swingHeavy');
            this.game.fx.ring(this.position, 0xff6a28, 1, 5.6, 0.4);
            if (Combat.dist2D(this.position, player.position) < 5.6) {
              Combat.tryHurtPlayer(this.game, this.phase === 2 ? 24 : 20, this.position);
            }
          }
        } else if (T < wind + 1.0) {
          this._spinExtra = 0;
        } else {
          this._hitDone = false;
          this.state = 'idle';
          this.stateTime = 0;
          this.idleDur = 1.0 + Math.random() * 0.5;
        }
        break;
      }

      /* ---------- 跳劈 ---------- */
      case 'leap': {
        const T = this.stateTime;
        if (T < 0.5) {
          // 蓄力 + 地面警示圈锁定落点
          if (!this._tele) {
            this._leapFrom.copy(this.position);
            this._tele = this.game.fx.telegraph(player.position.clone(), 4.6, 1.35);
            this.game.audio.play('roarShort');
          }
          if (T < 0.3) this._leapTo.copy(player.position);
          this._faceDir(dir, dt, 6);
        } else if (T < 1.3) {
          const k = (T - 0.5) / 0.8;
          this.position.lerpVectors(this._leapFrom, this._leapTo, k);
          this.group.position.y = Math.sin(k * Math.PI) * 5.5;
          if (!this._jumpedSfx) { this._jumpedSfx = true; this.game.audio.play('dash'); }
        } else if (T < 1.75) {
          if (!this._hitDone) {
            this._hitDone = true;
            this._jumpedSfx = false;
            this.group.position.y = 0;
            this._cancelTele();
            this.game.audio.play('slam');
            this.game.cameraRig.shake(0.55, 0.6);
            this.game.fx.ring(this._leapTo, 0xffa050, 0.5, 6.5, 0.5);
            this.game.fx.ringBurst(this._leapTo, 0xc88040, 26, 9, 0.6);
            this.game.fx.dust(this._leapTo, 14);
            this.game.fx.debrisBurst(this._leapTo, 8);
            if (Combat.dist2D(this._leapTo, player.position) < 4.6) {
              Combat.tryHurtPlayer(this.game, this.phase === 2 ? 30 : 26, this._leapTo);
            }
          }
        } else {
          this._hitDone = false;
          this.state = 'idle';
          this.stateTime = 0;
          this.idleDur = 0.9;
        }
        break;
      }

      /* ---------- 冲撞 ---------- */
      case 'charge': {
        const T = this.stateTime;
        if (T < 0.65) {
          this._faceDir(dir, dt, 8);
          if (T > 0.4) this._dashDir.copy(dir);
          if (!this._tele) {
            this._tele = this.game.fx.telegraph(this.position.clone(), 2.6, 1.0);
            this.game.audio.play('roarShort');
          }
        } else if (T < 1.2) {
          this._cancelTele();
          this.position.addScaledVector(this._dashDir, 23 * dt);
          this.position.y = 0;
          if (Math.random() < 0.6) this.game.fx.dust(this.position, 2);
          if (!this._hitDone && Combat.dist2D(this.position, player.position) < 2.8) {
            this._hitDone = true;
            Combat.tryHurtPlayer(this.game, this.phase === 2 ? 26 : 22, this.position);
          }
        } else if (T < 1.7) {
          // 撞墙/收势硬直
        } else {
          this._hitDone = false;
          this.state = 'idle';
          this.stateTime = 0;
          this.idleDur = 0.8 + Math.random() * 0.5;
        }
        break;
      }

      /* ---------- 赤焰弹幕（二阶段） ---------- */
      case 'barrage': {
        const T = this.stateTime;
        this._faceDir(dir, dt, 2);
        this._projTick -= dt;
        if (T > 0.4 && this._projTick <= 0 && this._projCount < 11) {
          this._projTick = 0.13;
          this._projCount++;
          this._spawnProjectile(dir);
        }
        if (T >= 2.0) {
          this._projCount = 0;
          this.state = 'idle';
          this.stateTime = 0;
          this.idleDur = 1.0;
        }
        break;
      }

      /* ---------- 召唤狼妖（二阶段） ---------- */
      case 'summon': {
        const T = this.stateTime;
        if (!this._summoned && T >= 0.7) {
          this._summoned = true;
          const alive = this.game.wolves.filter(g => !g.dead).length;
          const n = Math.min(2, 3 - alive);
          for (let i = 0; i < n; i++) {
            const a = Math.random() * Math.PI * 2;
            const g = new Wolf(this.game, this.position.x + Math.cos(a) * 4, this.position.z + Math.sin(a) * 4, 20);
            g.dmg = 12;
            this.game.wolves.push(g);
          }
          if (n > 0) {
            this.game.audio.play('wailBig');
            this.game.fx.ring(this.position, 0xff6a28, 1, 7, 0.6);
          }
        }
        if (T >= 1.8) {
          this._summoned = false;
          this.state = 'idle';
          this.stateTime = 0;
          this.idleDur = 0.6;
        }
        break;
      }

      /* ---------- 死亡 ---------- */
      case 'dying': {
        const T = this.stateTime;
        // 前倾倒下
        this.body.rotation.x = Math.min(T / 1.4, 1) * 1.35;
        this.group.position.y = -Math.min(T / 1.4, 1) * 0.6;
        this.aura.intensity = Math.max(0, 40 * (1 - T / 2));
        if (T < 2.2 && Math.random() < 0.7) {
          this.game.fx.soulBurst(new THREE.Vector3(
            this.position.x + (Math.random() - 0.5) * 3,
            Math.random() * 4,
            this.position.z + (Math.random() - 0.5) * 3
          ), 0xff8030);
        }
        if (T >= 2.6) this.group.visible = false;
        break;
      }
    }

    // 冻结金色闪烁
    if (this.frozen > 0 && !this.dead) {
      this.bodyMat.emissive.setHex(0xd8b060);
      this.bodyMat.emissiveIntensity = 0.5 + Math.sin(this.stateTime * 10) * 0.3;
    } else if (this._hitFlash > 0) {
      this.bodyMat.emissive.setHex(0xff4030);
      this.bodyMat.emissiveIntensity = this._hitFlash * 8;
    } else if (this.state !== 'transform' && !this.dead) {
      this._phaseColor();
    }

    // 边界
    const r = Math.sqrt(this.position.x ** 2 + this.position.z ** 2);
    const maxR = this.game.world.arenaRadius - 2;
    if (r > maxR) { this.position.x *= maxR / r; this.position.z *= maxR / r; }

    this._updateProjectiles(dt);
    this._animate(dt, dist);
  }

  /* ================= 攻击选择 ================= */

  _pickAttack(dist, dir) {
    const p2 = this.phase === 2;
    const roll = Math.random();
    const aliveWolves = this.game.wolves.filter(g => !g.dead).length;

    const start = (name) => {
      this.state = name;
      this.stateTime = 0;
      this._clawIdx = 0;
      this._clawPhase = 'wind';
      this._clawT = 0;
      this._clawArm = 1;
      this._hitDone = false;
      this._projCount = 0;
      this._tele = null;
    };

    if (p2 && aliveWolves < 2 && dist > 6 && roll < 0.18) { start('summon'); return; }
    if (p2 && dist > 5 && roll < 0.30) { start('barrage'); return; }
    if (dist > 11) {
      if (roll < 0.55) start('leap');
      else start('charge');
      return;
    }
    if (dist > 6.5) {
      if (roll < 0.4) start('leap');
      else if (roll < 0.65) start('charge');
      else start('chase');
      return;
    }
    // 近距离
    if (roll < 0.5) start('claw');
    else if (roll < 0.78) start('sweep');
    else if (roll < 0.9) start('leap');
    else start('chase');
  }

  /* ================= 赤焰弹幕 ================= */

  _spawnProjectile(dir) {
    const spread = (Math.random() - 0.5) * 0.5;
    const a = Math.atan2(dir.x, dir.z) + spread;
    const vel = new THREE.Vector3(Math.sin(a), 0, Math.cos(a)).multiplyScalar(10);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xff6a28, emissive: 0xff6a28, emissiveIntensity: 2.2,
    });
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), mat);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: makeGlowTexture(), color: 0xff6a28, transparent: true, opacity: 0.8,
      depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    glow.scale.set(1.6, 1.6, 1);
    mesh.add(glow);
    mesh.position.set(this.position.x + dir.x * 1.2, 2.2, this.position.z + dir.z * 1.2);
    this.game.scene.add(mesh);
    this.projectiles.push({ mesh, vel, life: 4.5 });
    this.game.audio.play('wail');
    this.game.fx.sparks(mesh.position, 0xff6a28, 4, 3, 0.3);
  }

  _updateProjectiles(dt) {
    const player = this.game.player;
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      // 轻微追踪
      const toP = new THREE.Vector3().subVectors(player.position, p.mesh.position).setY(0);
      if (toP.length() > 0.1) {
        toP.normalize().multiplyScalar(10);
        p.vel.lerp(toP, Math.min(dt * 0.9, 1));
      }
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.position.y = 1.4 + Math.sin(p.life * 9) * 0.25;
      if (Math.random() < 0.3) this.game.fx.sparks(p.mesh.position, 0xff6a28, 1, 1, 0.25);

      let remove = p.life <= 0;
      if (!player.dead && Combat.dist2D(p.mesh.position, player.position) < 1.0) {
        Combat.tryHurtPlayer(this.game, 12, p.mesh.position);
        remove = true;
      }
      if (Math.sqrt(p.mesh.position.x ** 2 + p.mesh.position.z ** 2) > this.game.world.arenaRadius + 2) remove = true;
      if (remove) {
        this.game.fx.soulBurst(p.mesh.position, 0xff6a28);
        this.game.scene.remove(p.mesh);
        p.mesh.traverse(o => { if (o.material) o.material.dispose(); });
        this.projectiles.splice(i, 1);
      }
    }
  }

  /* ================= 动画 ================= */

  _faceDir(dir, dt, rate = 4) {
    if (dir.lengthSq() < 0.001) return;
    const want = Math.atan2(dir.x, dir.z);
    let diff = want - this.facing;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.facing += diff * Math.min(rate * dt, 1);
  }

  _animate(dt, dist) {
    // 死亡倒伏动画由 update 的 dying 分支直接驱动
    if (this.state === 'dying') return;
    this.group.rotation.y = this.facing + this._spinExtra;

    const T = this.stateTime;
    // 默认姿态
    let armRx = -0.25, armLx = -0.25, armRz = -0.12, armLz = 0.12;
    let bodyRx = 0.06, bodyY = 0, headRx = 0, legAmp = 0;

    if (this.state === 'chase') {
      legAmp = 0.5;
      bodyRx = 0.18;
      armRx = -0.5 + Math.sin(this._walkCycle) * 0.3;
      armLx = -0.5 - Math.sin(this._walkCycle) * 0.3;
    } else if (this.state === 'idle') {
      bodyY = Math.sin(performance.now() * 0.0012) * 0.06;
      armRx = -0.25 + Math.sin(performance.now() * 0.0012) * 0.04;
    } else if (this.state === 'claw') {
      const wind = this.phase === 2 ? 0.3 : 0.42;
      if (this._clawPhase === 'wind') {
        const k = Math.min(this._clawT / wind, 1);
        if (this._clawArm > 0) { armRx = -0.25 - k * 1.9; armRz = -0.12 - k * 0.5; }
        else { armLx = -0.25 - k * 1.9; armLz = 0.12 + k * 0.5; }
        bodyRx = 0.06 - k * 0.12;
      } else {
        const k = Math.min(this._clawT / 0.25, 1);
        if (this._clawArm > 0) { armRx = -2.15 + k * 1.75; armRz = -0.62 + k * 0.5; }
        else { armLx = -2.15 + k * 1.75; armLz = 0.62 - k * 0.5; }
        bodyRx = -0.06 + k * 0.3;
      }
    } else if (this.state === 'sweep') {
      const wind = 0.7 * (this.phase === 2 ? 0.72 : 1);
      if (T < wind) {
        const k = T / wind;
        armRx = -0.25 - k * 1.3; armLx = -0.25 - k * 1.3;
        armRz = -0.12 - k * 1.1; armLz = 0.12 + k * 1.1;
        bodyY = -k * 0.25;
      } else {
        armRx = -1.4; armLx = -1.4; armRz = -1.2; armLz = 1.2;
        bodyY = -0.2;
      }
    } else if (this.state === 'leap') {
      if (T < 0.5) {
        const k = T / 0.5;
        bodyY = -k * 0.5;
        armRx = armLx = -0.25 - k * 0.6;
      } else if (T < 1.3) {
        armRx = armLx = -2.6;
        bodyRx = 0.35;
      } else {
        const k = Math.min((T - 1.3) / 0.3, 1);
        armRx = armLx = -2.6 + k * 2.2;
        bodyRx = 0.35 - k * 0.5;
      }
    } else if (this.state === 'charge') {
      if (T < 0.65) {
        const k = T / 0.65;
        bodyRx = 0.06 + k * 0.35;
        bodyY = -k * 0.3;
        armRx = armLx = -0.25 + k * 0.4;
      } else {
        bodyRx = 0.45;
        armRx = armLx = -1.8;
        legAmp = 0.8;
      }
    } else if (this.state === 'barrage') {
      armRx = armLx = -2.4;
      armRz = -0.5; armLz = 0.5;
      bodyY = Math.sin(T * 12) * 0.05;
    } else if (this.state === 'summon') {
      armRx = armLx = -1.9;
      headRx = -0.4;
      bodyY = Math.sin(T * 10) * 0.04;
    } else if (this.state === 'stagger') {
      bodyRx = -0.35;
      headRx = 0.5;
      bodyY = -0.35;
      armRx = -0.1; armLx = -0.1;
      bodyY += Math.sin(T * 7) * 0.05;
    } else if (this.state === 'frozen') {
      bodyY = Math.sin(T * 20) * 0.015;
    } else if (this.state === 'transform') {
      const k = Math.min(T / 2.4, 1);
      headRx = -0.5;
      armRx = armLx = -1.2 - k * 0.8;
      armRz = -0.4 - k * 0.7; armLz = 0.4 + k * 0.7;
      bodyY = Math.sin(T * 14) * 0.06;
    } else if (this.state === 'rising') {
      armRx = armLx = -1.6;
      headRx = -0.5;
    }

    this.body.rotation.x = bodyRx;
    this.body.position.y = bodyY;
    this.head.rotation.x = headRx;
    this.armR.rotation.x = armRx;
    this.armR.rotation.z = armRz;
    this.armL.rotation.x = armLx;
    this.armL.rotation.z = armLz;
    const swing = Math.sin(this._walkCycle) * legAmp;
    this.legR.rotation.x = swing;
    this.legL.rotation.x = -swing;

    // 二阶段双臂燃狂焰
    if (this.phase === 2 && !this.dead && Math.random() < 0.35) {
      const arm = Math.random() < 0.5 ? this.armR : this.armL;
      const p = new THREE.Vector3();
      arm.getWorldPosition(p);
      p.y += 1.5;
      this.game.fx.sparks(p, Math.random() < 0.5 ? 0xff4020 : 0xff8030, 1, 2, 0.4);
    }
  }

  dispose() {
    for (const p of this.projectiles) {
      this.game.scene.remove(p.mesh);
      p.mesh.traverse(o => { if (o.material) o.material.dispose(); });
    }
    this.projectiles = [];
    this.game.scene.remove(this.group);
    this.group.traverse(o => { if (o.material) o.material.dispose(); });
  }
}

window.Boss = Boss;
