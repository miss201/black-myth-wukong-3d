/* ===================== 粒子与视觉特效 =====================
 * 加色混合粒子池（颜色渐黑 = 淡出）、冲击波圆环、
 * 棍光、地面警示、碎石、金色符阵。
 * ========================================================= */

// 生成柔和圆形光斑贴图（程序化 Canvas，无外部文件）
function makeGlowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.55)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  return tex;
}

class FX {
  constructor(scene) {
    this.scene = scene;
    this.glowTex = makeGlowTexture();

    /* ---- 加色混合粒子池 ---- */
    this.P_MAX = 900;
    this.pData = [];   // {alive,pos,vel,life,maxLife,r,g,b,drag,grav,baseSize}
    for (let i = 0; i < this.P_MAX; i++) this.pData.push({ alive: false });

    const geo = new THREE.BufferGeometry();
    this.pPos = new Float32Array(this.P_MAX * 3);
    this.pCol = new Float32Array(this.P_MAX * 3);
    for (let i = 0; i < this.P_MAX; i++) this.pPos[i * 3 + 1] = -1000;
    geo.setAttribute('position', new THREE.BufferAttribute(this.pPos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.pCol, 3));
    this.pMat = new THREE.PointsMaterial({
      size: 0.38, map: this.glowTex, vertexColors: true,
      transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, sizeAttenuation: true,
    });
    this.points = new THREE.Points(geo, this.pMat);
    this.points.frustumCulled = false;
    scene.add(this.points);

    /* ---- 共享几何 ---- */
    this.ringGeo = new THREE.RingGeometry(0.82, 1, 48, 1);
    this.discGeo = new THREE.CircleGeometry(1, 40);
    this.debrisGeo = new THREE.BoxGeometry(0.22, 0.22, 0.22);

    /* ---- 活动特效实例 ---- */
    this.rings = [];    // 扩散圆环
    this.discs = [];    // 地面警示圆盘
    this.debris = [];   // 碎石
    this.arcs = [];     // 棍光
  }

  /* ---------- 粒子 ---------- */

  _spawn(x, y, z, vx, vy, vz, life, r, g, b, drag, grav) {
    for (let i = 0; i < this.P_MAX; i++) {
      const p = this.pData[i];
      if (p.alive) continue;
      p.alive = true;
      p.pos = [x, y, z];
      p.vel = [vx, vy, vz];
      p.life = p.maxLife = life;
      p.r = r; p.g = g; p.b = b;
      p.drag = drag === undefined ? 0.92 : drag;
      p.grav = grav || 0;
      return;
    }
  }

  sparks(pos, colorHex, count, speed, life) {
    const c = new THREE.Color(colorHex);
    speed = speed || 5;
    life = life || 0.5;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const b = Math.random() * Math.PI - Math.PI / 2;
      const s = speed * (0.4 + Math.random() * 0.8);
      this._spawn(
        pos.x, pos.y, pos.z,
        Math.cos(a) * Math.cos(b) * s, Math.sin(b) * s + speed * 0.25, Math.sin(a) * Math.cos(b) * s,
        life * (0.6 + Math.random() * 0.8), c.r, c.g, c.b, 0.9, -4
      );
    }
  }

  // 环状爆发（沿地面平铺）
  ringBurst(pos, colorHex, count, speed, life) {
    const c = new THREE.Color(colorHex);
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + Math.random() * 0.3;
      const s = speed * (0.7 + Math.random() * 0.5);
      this._spawn(
        pos.x, pos.y + 0.15, pos.z,
        Math.cos(a) * s, Math.random() * 1.2, Math.sin(a) * s,
        life * (0.7 + Math.random() * 0.6), c.r, c.g, c.b, 0.93, -1.5
      );
    }
  }

  bloodMist(pos) {
    // 暗红血雾，缓慢上飘
    const c = new THREE.Color(0x8a1810);
    for (let i = 0; i < 10; i++) {
      this._spawn(
        pos.x + (Math.random() - 0.5) * 0.5, pos.y + Math.random() * 0.6, pos.z + (Math.random() - 0.5) * 0.5,
        (Math.random() - 0.5) * 1.2, 1 + Math.random() * 1.5, (Math.random() - 0.5) * 1.2,
        0.7 + Math.random() * 0.5, c.r, c.g, c.b, 0.95, 0.5
      );
    }
  }

  soulBurst(pos, colorHex) {
    // 妖气消散：赤色余烬向上飘散
    const c = new THREE.Color(colorHex || 0xff6a28);
    for (let i = 0; i < 26; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = 1 + Math.random() * 3;
      this._spawn(
        pos.x, pos.y + 0.3 + Math.random() * 1.2, pos.z,
        Math.cos(a) * s, 1.5 + Math.random() * 2.5, Math.sin(a) * s,
        0.8 + Math.random() * 0.8, c.r, c.g, c.b, 0.94, 1
      );
    }
    this.ringBurst(pos, 0xff7a30, 14, 4, 0.5);
  }

  dust(pos, count) {
    // 灰尘（碎石/落地扬尘）
    const c = new THREE.Color(0x6a6055);
    for (let i = 0; i < (count || 8); i++) {
      const a = Math.random() * Math.PI * 2;
      const s = 2 + Math.random() * 3;
      this._spawn(
        pos.x, pos.y + 0.1, pos.z,
        Math.cos(a) * s, 0.5 + Math.random() * 2, Math.sin(a) * s,
        0.6 + Math.random() * 0.6, c.r * 0.5, c.g * 0.5, c.b * 0.5, 0.92, -1
      );
    }
  }

  /* ---------- 扩散圆环（冲击波） ---------- */

  ring(pos, colorHex, fromR, toR, dur, width) {
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex, transparent: true, opacity: 0.9,
      side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const mesh = new THREE.Mesh(this.ringGeo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(pos.x, pos.y + 0.08, pos.z);
    this.scene.add(mesh);
    this.rings.push({ mesh, life: 0, dur: dur || 0.5, fromR: fromR || 0.5, toR: toR || 5, width: width || 0.18 });
  }

  /* ---------- 地面警示（攻击前摇红圈） ---------- */

  telegraph(pos, radius, dur) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xb02818, transparent: true, opacity: 0.0,
      side: THREE.DoubleSide, depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.discGeo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(pos.x, 0.1, pos.z);
    mesh.scale.set(radius, radius, 1);
    this.scene.add(mesh);
    const inst = { mesh, life: 0, dur, pulse: true, dead: false };
    this.discs.push(inst);
    return inst; // 可提前 inst.dead = true 取消
  }

  /* ---------- 棍光 ---------- */

  swordArc(pos, yaw, colorHex, radius, dur) {
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex, transparent: true, opacity: 0.85,
      side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const geo = new THREE.RingGeometry(radius * 0.45, radius, 26, 1, -0.4, 2.4);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.rotation.z = -yaw;
    mesh.position.set(pos.x, pos.y + 1.1, pos.z);
    this.scene.add(mesh);
    this.arcs.push({ mesh, life: 0, dur: dur || 0.18 });
  }

  /* ---------- 碎石 ---------- */

  debrisBurst(pos, count) {
    for (let i = 0; i < (count || 10); i++) {
      const mat = new THREE.MeshStandardMaterial({ color: 0x3a3630, roughness: 0.95 });
      const mesh = new THREE.Mesh(this.debrisGeo, mat);
      mesh.castShadow = true;
      const a = Math.random() * Math.PI * 2;
      const s = 3 + Math.random() * 6;
      mesh.position.set(pos.x, pos.y + 0.3, pos.z);
      mesh.scale.setScalar(0.5 + Math.random() * 1.4);
      this.scene.add(mesh);
      this.debris.push({
        mesh, life: 0, dur: 1.6,
        vel: new THREE.Vector3(Math.cos(a) * s * 0.5, 4 + Math.random() * 7, Math.sin(a) * s * 0.5),
        spin: new THREE.Vector3(Math.random() * 8, Math.random() * 8, Math.random() * 8),
      });
    }
  }

  /* ---------- 帧更新 ---------- */

  update(dt) {
    // 粒子池
    for (let i = 0; i < this.P_MAX; i++) {
      const p = this.pData[i];
      if (!p.alive) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.alive = false;
        this.pPos[i * 3 + 1] = -1000;
        this.pCol[i * 3] = this.pCol[i * 3 + 1] = this.pCol[i * 3 + 2] = 0;
        continue;
      }
      const dr = Math.pow(p.drag, dt * 60);
      p.vel[0] *= dr; p.vel[1] = p.vel[1] * dr + p.grav * dt; p.vel[2] *= dr;
      p.pos[0] += p.vel[0] * dt; p.pos[1] += p.vel[1] * dt; p.pos[2] += p.vel[2] * dt;
      if (p.pos[1] < 0.05 && p.grav < 0) { p.pos[1] = 0.05; p.vel[1] *= -0.3; }
      const k = p.life / p.maxLife;
      this.pPos[i * 3] = p.pos[0];
      this.pPos[i * 3 + 1] = p.pos[1];
      this.pPos[i * 3 + 2] = p.pos[2];
      this.pCol[i * 3] = p.r * k;
      this.pCol[i * 3 + 1] = p.g * k;
      this.pCol[i * 3 + 2] = p.b * k;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.color.needsUpdate = true;

    // 扩散圆环
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life += dt;
      const k = Math.min(r.life / r.dur, 1);
      const rad = r.fromR + (r.toR - r.fromR) * (1 - Math.pow(1 - k, 2.2));
      r.mesh.scale.set(rad, rad, 1);
      r.mesh.material.opacity = 0.9 * (1 - k);
      if (k >= 1) { this._kill(r.mesh); this.rings.splice(i, 1); }
    }

    // 地面警示：呼吸闪烁，结束前 0.3s 变亮
    for (let i = this.discs.length - 1; i >= 0; i--) {
      const d = this.discs[i];
      d.life += dt;
      if (d.dead || d.life >= d.dur) {
        this._kill(d.mesh);
        this.discs.splice(i, 1);
        continue;
      }
      const remain = d.dur - d.life;
      const pulse = 0.22 + 0.13 * Math.sin(d.life * 16);
      d.mesh.material.opacity = remain < 0.35 ? 0.55 : pulse;
    }

    // 棍光
    for (let i = this.arcs.length - 1; i >= 0; i--) {
      const a = this.arcs[i];
      a.life += dt;
      const k = a.life / a.dur;
      a.mesh.material.opacity = 0.85 * (1 - k);
      a.mesh.scale.setScalar(1 + k * 0.35);
      if (k >= 1) { this._kill(a.mesh, true); this.arcs.splice(i, 1); }
    }

    // 碎石
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i];
      d.life += dt;
      d.vel.y -= 22 * dt;
      d.mesh.position.addScaledVector(d.vel, dt);
      d.mesh.rotation.x += d.spin.x * dt;
      d.mesh.rotation.y += d.spin.y * dt;
      d.mesh.rotation.z += d.spin.z * dt;
      if (d.mesh.position.y < 0.12) {
        d.mesh.position.y = 0.12;
        d.vel.y *= -0.35; d.vel.x *= 0.6; d.vel.z *= 0.6;
      }
      const k = 1 - d.life / d.dur;
      if (k < 0.3) d.mesh.scale.multiplyScalar(Math.pow(0.985, dt * 60));
      if (d.life >= d.dur) { this._kill(d.mesh); this.debris.splice(i, 1); }
    }
  }

  _kill(mesh, killGeo) {
    this.scene.remove(mesh);
    mesh.material.dispose();
    if (killGeo) mesh.geometry.dispose();
  }
}

window.FX = FX;
window.makeGlowTexture = makeGlowTexture;
