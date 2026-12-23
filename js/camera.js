/* ===================== 第三人称相机 =====================
 * 鼠标控制偏航/俯仰，平滑跟随，Boss 软锁定（鼠标静止时
 * 缓慢朝向 Boss），受击/重击震屏。
 * ======================================================= */

class CameraRig {
  constructor(camera) {
    this.camera = camera;
    this.yaw = Math.PI;          // 初始在玩家身后朝向场地
    this.pitch = 0.34;
    this.dist = 8.2;
    this.enabled = true;         // 演出时置 false，由 main 直接摆相机
    this.mouseIdle = 99;

    this.pos = new THREE.Vector3(0, 6, 14);
    this.lookTarget = new THREE.Vector3(0, 1.6, 0);
    this._shakeAmp = 0;
    this._shakeTime = 0;
    this._shakeDur = 0;
    this._v = new THREE.Vector3();
    this._v2 = new THREE.Vector3();
  }

  onMouseDelta(dx, dy) {
    if (!this.enabled) return;
    const sens = 0.0026;
    this.yaw -= dx * sens;
    this.pitch += dy * sens;
    this.pitch = THREE.MathUtils.clamp(this.pitch, -0.12, 1.05);
    this.mouseIdle = 0;
  }

  // 玩家移动用：相机水平前向 / 右向
  flatForward() { return this._v.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)); }
  flatRight() { return this._v2.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw)); }

  shake(amp, dur) {
    this._shakeAmp = Math.max(this._shakeAmp, amp);
    this._shakeTime = this._shakeDur = dur;
  }

  snap(focus) {
    this.pos.set(
      focus.x - Math.sin(this.yaw) * this.dist,
      focus.y + 3,
      focus.z - Math.cos(this.yaw) * this.dist
    );
  }

  update(dt, focus, bossPos) {
    if (!this.enabled) return;
    this.mouseIdle += dt;

    // ---- Boss 软锁定：鼠标静止且 Boss 在附近时，镜头缓慢偏向 Boss ----
    if (bossPos) {
      const dx = bossPos.x - focus.x, dz = bossPos.z - focus.z;
      const d = Math.sqrt(dx * dx + dz * dz);
      if (d < 30 && this.mouseIdle > 1.0) {
        const desired = Math.atan2(dx, dz);
        let diff = desired - this.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.yaw += diff * Math.min(dt * 0.9, 1) * 0.45;
      }
    }

    // ---- 理想机位 ----
    const cd = this.dist * Math.cos(this.pitch);
    const idealX = focus.x - Math.sin(this.yaw) * cd;
    const idealZ = focus.z - Math.cos(this.yaw) * cd;
    const idealY = focus.y + this.dist * Math.sin(this.pitch) + 1.35;

    const k = 1 - Math.exp(-9 * dt);
    this.pos.x += (idealX - this.pos.x) * k;
    this.pos.y += (idealY - this.pos.y) * k;
    this.pos.z += (idealZ - this.pos.z) * k;
    if (this.pos.y < 0.55) this.pos.y = 0.55;   // 不穿地

    // ---- 注视点：玩家头胸之间，Boss 存在时略偏向 Boss ----
    const look = this.lookTarget;
    look.set(focus.x, focus.y + 1.9, focus.z);
    if (bossPos) {
      look.x += (bossPos.x - focus.x) * 0.16;
      look.y += (bossPos.y + 2.6 - look.y) * 0.14;
      look.z += (bossPos.z - focus.z) * 0.16;
    }

    // ---- 震屏 ----
    let sx = 0, sy = 0, sz = 0;
    if (this._shakeTime > 0) {
      this._shakeTime -= dt;
      const decay = Math.max(this._shakeTime / this._shakeDur, 0);
      const amp = this._shakeAmp * decay * decay;
      sx = (Math.random() - 0.5) * 2 * amp;
      sy = (Math.random() - 0.5) * 2 * amp;
      sz = (Math.random() - 0.5) * 2 * amp;
      if (this._shakeTime <= 0) this._shakeAmp = 0;
    }

    this.camera.position.set(this.pos.x + sx, this.pos.y + sy, this.pos.z + sz);
    this.camera.lookAt(look);
  }
}

window.CameraRig = CameraRig;
