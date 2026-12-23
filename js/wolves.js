/* ===================== 黑风狼妖 =====================
 * 低伏逼近 -> 环绕游走 -> 嚎叫前摇 -> 扑咬 -> 硬直。
 * 可被定身术冻结（金色化），死亡时妖气化作黑风余烬。
 * ======================================================== */

const GHOST_COLORS = [0x2e2c2a, 0x3c322a, 0x242832];

class Wolf {
  constructor(game, x, z, hp) {
    this.game = game;
    this.hp = this.maxHp = hp || 32;
    this.dmg = 10;
    this.state = 'spawn';
    this.stateTime = 0;
    this.dead = false;
    this.removeMe = false;
    this.frozen = 0;
    this.cooldown = 1.2 + Math.random();
    this.circleDir = Math.random() < 0.5 ? 1 : -1;
    this.hitPlayer = false;
    this._phase = Math.random() * Math.PI * 2;
    this._baseColor = GHOST_COLORS[Math.floor(Math.random() * GHOST_COLORS.length)];

    this._build(x, z);
    this.position = this.group.position;
    this.position._radius = 0.6;
  }

  _build(x, z) {
    const g = this.group = new THREE.Group();
    const bodyMat = this.bodyMat = new THREE.MeshStandardMaterial({
      color: this._baseColor, transparent: true, opacity: 1,
      emissive: 0x000000, emissiveIntensity: 0.35, roughness: 0.92,
    });
    const darkFur = new THREE.MeshStandardMaterial({ color: 0x161414, roughness: 0.98 });
    const clawMat = new THREE.MeshStandardMaterial({ color: 0xb8ab96, roughness: 0.55 });
    const eyeMat = this.eyeMat = new THREE.MeshStandardMaterial({
      color: 0x240804, emissive: 0xff4020, emissiveIntensity: 3,
    });

    // ---- 低伏狼躯 ----
    const body = this.body = new THREE.Mesh(new THREE.CapsuleGeometry(0.34, 0.62, 4, 10), bodyMat);
    body.position.y = 1.02;
    body.rotation.x = Math.PI * 0.36;
    body.castShadow = true;
    g.add(body);
    // 鬃毛
    const mane = new THREE.Mesh(new THREE.ConeGeometry(0.38, 0.5, 8), darkFur);
    mane.position.set(0, 1.22, 0.32); mane.rotation.x = -0.5;
    g.add(mane);

    // ---- 狼首 ----
    const head = new THREE.Group();
    head.position.set(0, 1.32, 0.52);
    g.add(head);
    const skull = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.28, 0.34), bodyMat);
    skull.castShadow = true; head.add(skull);
    const snout = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.14, 0.26), darkFur);
    snout.position.set(0, -0.05, 0.26); head.add(snout);
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 5), darkFur);
    nose.position.set(0, -0.03, 0.4); head.add(nose);
    // 赤瞳
    [-0.1, 0.1].forEach(ex => {
      const e = new THREE.Mesh(new THREE.SphereGeometry(0.04, 6, 5), eyeMat);
      e.position.set(ex, 0.05, 0.17); head.add(e);
    });
    // 尖耳
    [-0.12, 0.12].forEach(ex => {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.26, 5), darkFur);
      ear.position.set(ex, 0.22, -0.02); ear.rotation.z = -ex * 1.8;
      head.add(ear);
    });
    // 獠牙
    [-0.06, 0.06].forEach(fx => {
      const fang = new THREE.Mesh(new THREE.ConeGeometry(0.025, 0.12, 4), clawMat);
      fang.position.set(fx, -0.15, 0.3); fang.rotation.x = Math.PI;
      head.add(fang);
    });

    // ---- 前爪 ----
    this.arms = [];
    [-0.3, 0.3].forEach(ax => {
      const arm = new THREE.Group();
      arm.position.set(ax, 0.96, 0.26);
      const limb = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.055, 0.62, 6), bodyMat);
      limb.position.y = -0.31; limb.castShadow = true; arm.add(limb);
      for (let i = 0; i < 3; i++) {
        const claw = new THREE.Mesh(new THREE.ConeGeometry(0.024, 0.14, 4), clawMat);
        claw.position.set((i - 1) * 0.045, -0.66, 0.05); claw.rotation.x = Math.PI - 0.4;
        arm.add(claw);
      }
      g.add(arm);
      this.arms.push(arm);
    });

    // ---- 后腿 ----
    [-0.22, 0.22].forEach(lx => {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.07, 0.62, 6), darkFur);
      leg.position.set(lx, 0.34, -0.22); leg.rotation.x = -0.2; leg.castShadow = true;
      g.add(leg);
    });

    // ---- 蓬松狼尾 ----
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.66, 6), darkFur);
    tail.position.set(0, 1.12, -0.6); tail.rotation.x = -1.1;
    g.add(tail);

    g.position.set(x, -1.6, z);
    this.game.scene.add(g);

    // 破土特效
    this.game.fx.dust(new THREE.Vector3(x, 0, z), 8);
    this.game.fx.soulBurst(new THREE.Vector3(x, 0.5, z), 0xff6a28);
  }

  /* ---------- 受击 / 冻结 / 死亡 ---------- */

  takeDamage(dmg, fromPos) {
    if (this.dead) return false;
    this.hp -= dmg;
    if (this.hp <= 0) {
      this.dead = true;
      this.state = 'dying';
      this.stateTime = 0;
      this.game.audio.play('ghostDie');
      this.game.fx.soulBurst(this.position, 0xff6a28);
      return 'died';
    }
    // 硬直 + 击退（冻结时被打不动但掉血）
    if (this.frozen <= 0) {
      this.state = 'stagger';
      this.stateTime = 0;
      const kb = new THREE.Vector3().subVectors(this.position, fromPos).setY(0).normalize().multiplyScalar(3.2);
      this.position.add(kb);
    }
    return 'hit';
  }

  freeze(dur) {
    if (this.dead) return;
    this.frozen = dur;
    this.state = 'frozen';
    this.stateTime = 0;
    this.bodyMat.emissive.setHex(0xd8b060);
    this.bodyMat.emissiveIntensity = 1.4;
  }

  unfreeze() {
    this.frozen = 0;
    this.bodyMat.emissive.setHex(0x000000);
    this.bodyMat.emissiveIntensity = 0;
    this.state = 'float';
    this.cooldown = 0.8;
  }

  /* ---------- AI ---------- */

  update(dt) {
    this.stateTime += dt;
    const player = this.game.player;
    const toPlayer = new THREE.Vector3().subVectors(player.position, this.position).setY(0);
    const dist = toPlayer.length();
    const dir = toPlayer.clone().normalize();

    // 冻结倒计时
    if (this.frozen > 0) {
      this.frozen -= dt;
      if (this.frozen <= 0) this.unfreeze();
    }

    switch (this.state) {
      case 'spawn': {
        const k = Math.min(this.stateTime / 0.7, 1);
        this.group.position.y = -1.6 + k * 1.85;
        if (k >= 1) { this.state = 'float'; this.stateTime = 0; }
        break;
      }

      case 'float': {
        this._faceDir(dir, dt);
        if (this.frozen <= 0) {
          const speed = dist > 3 ? 2.6 : 0.8;
          this.position.addScaledVector(dir, speed * dt);
          // 距离合适时择机进攻
          this.cooldown -= dt;
          if (dist < 5 && this.cooldown <= 0) {
            if (Math.random() < 0.55) { this._windup(); }
            else { this.state = 'circle'; this.stateTime = 0; this.circleDur = 0.7 + Math.random() * 1.0; }
          }
        }
        break;
      }

      case 'circle': {
        this._faceDir(dir, dt);
        if (this.frozen <= 0) {
          const tangent = new THREE.Vector3(-dir.z * this.circleDir, 0, dir.x * this.circleDir);
          this.position.addScaledVector(tangent, 2.4 * dt);
          this.position.addScaledVector(dir, (dist > 4.2 ? 1.6 : -0.6) * dt);
          if (this.stateTime > this.circleDur) {
            if (dist < 6) this._windup();
            else { this.state = 'float'; this.cooldown = 0.6; }
            this.stateTime = 0;
          }
        }
        break;
      }

      case 'windup': {
        this._faceDir(dir, dt, 6);
        if (!this._didWail) {
          this._didWail = true;
          this.game.audio.play('wail');
        }
        // 前摇：膨胀 + 变亮
        const p = Math.min(this.stateTime / 0.55, 1);
        this.bodyMat.emissive.setHex(0xff3010);
        this.bodyMat.emissiveIntensity = p * 1.4;
        this.group.scale.setScalar(1 + p * 0.18);
        if (this.stateTime >= 0.55) {
          this.state = 'lunge';
          this.stateTime = 0;
          this.hitPlayer = false;
          this._lungeDir = dir.clone();
          this.group.scale.setScalar(1);
        }
        break;
      }

      case 'lunge': {
        this.position.addScaledVector(this._lungeDir, 13 * dt);
        if (!this.hitPlayer && dist < 1.15) {
          this.hitPlayer = true;
          Combat.tryHurtPlayer(this.game, this.dmg, this.position);
        }
        if (this.stateTime >= 0.34) {
          this.state = 'recover';
          this.stateTime = 0;
          this._didWail = false;
          this.bodyMat.emissive.setHex(0x000000);
          this.bodyMat.emissiveIntensity = 0;
        }
        break;
      }

      case 'recover': {
        this._faceDir(dir, dt, 3);
        if (this.stateTime >= 0.75) {
          this.state = 'float';
          this.cooldown = 1.4 + Math.random() * 1.2;
        }
        break;
      }

      case 'stagger': {
        // 被打断：恢复体积与亮度
        this.group.scale.setScalar(1);
        this.bodyMat.emissive.setHex(0x000000);
        this.bodyMat.emissiveIntensity = 0;
        if (this.stateTime >= 0.35) { this.state = 'float'; this.cooldown = Math.min(this.cooldown, 0.4); }
        break;
      }

      case 'frozen': {
        // 冻结中颤抖一下（粒子）
        break;
      }

      case 'dying': {
        const k = Math.min(this.stateTime / 0.6, 1);
        this.group.scale.setScalar(1 - k * 0.7);
        this.group.position.y -= dt * 0.5;
        this.bodyMat.opacity = 1 - k;
        if (k >= 1) this.removeMe = true;
        break;
      }
    }

    // 边界约束
    const r = Math.sqrt(this.position.x ** 2 + this.position.z ** 2);
    const maxR = this.game.world.arenaRadius - 0.5;
    if (r > maxR) { this.position.x *= maxR / r; this.position.z *= maxR / r; }

    // 漂浮动画（死亡除外）
    if (this.state !== 'dying') {
      const t = performance.now() * 0.001 + this._phase;
      this.body.position.y = 1.05 + Math.sin(t * 2.2) * 0.1;
      this.arms[0].rotation.x = Math.sin(t * 2.6) * 0.25;
      this.arms[1].rotation.x = Math.sin(t * 2.6 + 1) * 0.25;
      if (this.state !== 'spawn') this.group.position.y = 0.25 + Math.sin(t * 1.6) * 0.08;
    }
  }

  _windup() {
    this.state = 'windup';
    this.stateTime = 0;
    this._didWail = false;
  }

  _faceDir(dir, dt, rate = 5) {
    if (dir.lengthSq() < 0.001) return;
    const want = Math.atan2(dir.x, dir.z);
    let diff = want - this.group.rotation.y;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.group.rotation.y += diff * Math.min(rate * dt, 1);
  }

  dispose() {
    this.game.scene.remove(this.group);
    this.group.traverse(o => { if (o.material) o.material.dispose(); });
  }
}

window.Wolf = Wolf;
window.Ghost = Wolf;
