/* ===================== 场景：黑风山 =====================
 * 程序化生成：起伏山岭、血月、星空、枯松、山石经幡、
 * 观音禅院遗迹、漂浮妖火、飘落余烬、地面浓雾。
 * ============================================================ */

function smoothstep(a, b, x) {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
}

class World {
  constructor(scene, fx) {
    this.scene = scene;
    this.fx = fx;
    this.arenaRadius = 26;
    this.elapsed = 0;

    scene.background = new THREE.Color(0x0e0a12);
    scene.fog = new THREE.FogExp2(0x1a141c, 0.009);

    this._lights();
    this._ground();
    this._moon();
    this._stars();
    this._trees();
    this._shrines();
    this._temple();
    this._demonFires();
    this._ash();
    this._groundFog();
  }

  /* ---------- 灯光 ---------- */
  _lights() {
    const hemi = new THREE.HemisphereLight(0x5a6480, 0x3a2a20, 1.15);
    this.scene.add(hemi);

    // 血月平行光（投影主光源）
    const moonLight = new THREE.DirectionalLight(0xc26a58, 2.6);
    moonLight.position.set(-48, 48, -56);
    moonLight.castShadow = true;
    moonLight.shadow.mapSize.set(2048, 2048);
    const sc = moonLight.shadow.camera;
    sc.left = -42; sc.right = 42; sc.top = 42; sc.bottom = -42;
    sc.near = 5; sc.far = 200;
    moonLight.shadow.bias = -0.0008;
    this.scene.add(moonLight);

    // 冷色轮廓光，避免角色糊成一团黑
    const rim = new THREE.DirectionalLight(0x82a0c0, 1.5);
    rim.position.set(30, 24, 50);
    this.scene.add(rim);
  }

  /* ---------- 地面：竞技场平坦，外围群山 ---------- */
  _ground() {
    const geo = new THREE.PlaneGeometry(280, 280, 110, 110);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const base = new THREE.Color(0x4a453c);
    const tmp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const r = Math.sqrt(x * x + z * z);
      let y = 0;
      if (r > 27) {
        const outer = smoothstep(27, 42, r);
        y += outer * (2.5 + 2.0 * Math.sin(x * 0.055) + 2.0 * Math.cos(z * 0.045));
        y += smoothstep(58, 130, r) * (9 + 7 * Math.sin(x * 0.028 + 1.3) * Math.cos(z * 0.024));
        y += Math.sin(x * 0.5) * Math.cos(z * 0.6) * 0.5 * smoothstep(28, 33, r);
      }
      pos.setY(i, y);
      // 顶点色：洼地更暗，高处偏灰
      const v = 0.72 + 0.28 * smoothstep(-2, 10, y) + Math.sin(x * 12.9 + z * 7.7) * 0.04;
      tmp.copy(base).multiplyScalar(v);
      colors[i * 3] = tmp.r; colors[i * 3 + 1] = tmp.g; colors[i * 3 + 2] = tmp.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 0.96, metalness: 0.02, flatShading: true,
    });
    const ground = new THREE.Mesh(geo, mat);
    ground.receiveShadow = true;
    this.scene.add(ground);

    // 竞技场地面略深的土圈，框出战斗区域
    const arenaMat = new THREE.MeshStandardMaterial({ color: 0x35322c, roughness: 0.95 });
    const arena = new THREE.Mesh(new THREE.CircleGeometry(this.arenaRadius, 64), arenaMat);
    arena.rotation.x = -Math.PI / 2;
    arena.position.y = 0.02;
    arena.receiveShadow = true;
    this.scene.add(arena);

    // 边界碎石阵（提示活动范围）
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x3c3a36, roughness: 1, flatShading: true });
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2 + Math.random() * 0.2;
      const r = this.arenaRadius + 0.8 + Math.random() * 1.6;
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.35 + Math.random() * 0.55, 0), rockMat);
      rock.position.set(Math.cos(a) * r, 0.15, Math.sin(a) * r);
      rock.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
      rock.castShadow = true;
      this.scene.add(rock);
    }
  }

  /* ---------- 血月 ---------- */
  _moon() {
    this.moon = new THREE.Mesh(
      new THREE.SphereGeometry(9, 32, 32),
      new THREE.MeshBasicMaterial({ color: 0xff4838, fog: false })
    );
    this.moon.position.set(-55, 42, -115);
    this.scene.add(this.moon);

    const glowMat = new THREE.SpriteMaterial({
      map: makeGlowTexture(), color: 0xff3828, transparent: true,
      opacity: 0.55, fog: false, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    this.moonGlow = new THREE.Sprite(glowMat);
    this.moonGlow.scale.set(70, 70, 1);
    this.moonGlow.position.copy(this.moon.position);
    this.scene.add(this.moonGlow);
  }

  /* ---------- 星空 ---------- */
  _stars() {
    const n = 420;
    const posArr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      // 上半球随机分布，避开血月方向
      let x, y, z;
      do {
        x = Math.random() * 2 - 1; y = Math.random(); z = Math.random() * 2 - 1;
      } while (x * x + y * y + z * z > 1 || x * x + y * y + z * z < 0.1);
      const len = 240;
      posArr[i * 3] = x * len; posArr[i * 3 + 1] = y * len * 0.8 + 20; posArr[i * 3 + 2] = z * len;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
    const mat = new THREE.PointsMaterial({
      color: 0x8a94b8, size: 1.4, sizeAttenuation: false,
      transparent: true, opacity: 0.7, fog: false, depthWrite: false,
    });
    this.scene.add(new THREE.Points(geo, mat));
  }

  /* ---------- 枯树 ---------- */
  _trees() {
    const barkMat = new THREE.MeshStandardMaterial({ color: 0x18120e, roughness: 1 });
    const makeTree = () => {
      const g = new THREE.Group();
      const trunkH = 4.5 + Math.random() * 3;
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.32, trunkH, 6), barkMat);
      trunk.position.y = trunkH / 2;
      trunk.rotation.z = (Math.random() - 0.5) * 0.22;
      trunk.castShadow = true;
      g.add(trunk);
      const nBr = 3 + Math.floor(Math.random() * 4);
      for (let i = 0; i < nBr; i++) {
        const len = 1.2 + Math.random() * 1.8;
        const br = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.1, len, 5), barkMat);
        br.position.y = trunkH * (0.55 + Math.random() * 0.4);
        br.rotation.z = (Math.random() < 0.5 ? 1 : -1) * (0.6 + Math.random() * 0.8);
        br.rotation.y = Math.random() * Math.PI * 2;
        br.translateY(len / 2);
        br.castShadow = true;
        g.add(br);
      }
      return g;
    };
    this.trees = [];
    for (let i = 0; i < 18; i++) {
      const t = makeTree();
      const a = (i / 18) * Math.PI * 2 + Math.random() * 0.3;
      const r = this.arenaRadius + 2.5 + Math.random() * 6;
      t.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
      t.rotation.y = Math.random() * Math.PI * 2;
      t.scale.setScalar(0.85 + Math.random() * 0.5);
      this.scene.add(t);
      this.trees.push(t);
    }
  }

  /* ---------- 山石与残破经幡 ---------- */
  _shrines() {
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x3a3835, roughness: 0.9, flatShading: true });
    const bannerMat = new THREE.MeshStandardMaterial({ color: 0x8b3a24, roughness: 0.95, side: THREE.DoubleSide });
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x221a14, roughness: 1 });
    for (let i = 0; i < 12; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 14 + Math.random() * 10;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (Math.random() < 0.6) {
        const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.7 + Math.random() * 0.5, 0), stoneMat);
        rock.position.set(x, 0.45, z);
        rock.scale.set(1, 1.4 + Math.random() * 0.6, 0.9);
        rock.rotation.set(Math.random() * 0.3, Math.random() * Math.PI, Math.random() * 0.3);
        rock.castShadow = true;
        this.scene.add(rock);
      } else {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 2.6, 5), poleMat);
        pole.position.set(x, 1.3, z);
        const cloth = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 1.1), bannerMat);
        cloth.position.set(x + 0.28, 1.85, z);
        cloth.rotation.y = a + Math.PI / 2;
        this.scene.add(pole, cloth);
      }
    }
  }

  /* ---------- 远处破庙剪影 + 石灯笼 ---------- */
  _temple() {
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x161311, roughness: 1 });
    const t = new THREE.Group();
    // 台基
    const base = new THREE.Mesh(new THREE.BoxGeometry(13, 1.2, 9), darkMat);
    base.position.y = 0.6;
    t.add(base);
    // 残柱
    for (let i = 0; i < 4; i++) {
      const h = 2.5 + Math.random() * 2.5;
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.42, h, 8), darkMat);
      col.position.set(-5.5 + (i % 2) * 11, 1.2 + h / 2, i < 2 ? -3.4 : 3.4);
      col.rotation.z = (Math.random() - 0.5) * 0.12;
      t.add(col);
    }
    // 残墙
    const wall = new THREE.Mesh(new THREE.BoxGeometry(12, 3.4, 0.5), darkMat);
    wall.position.set(0, 2.9, -4.2);
    t.add(wall);
    // 歪斜的屋顶
    const roof = new THREE.Mesh(new THREE.BoxGeometry(14, 0.5, 11), darkMat);
    roof.position.set(0.4, 6.2, 0);
    roof.rotation.z = 0.1; roof.rotation.x = -0.06;
    t.add(roof);
    t.position.set(0, 0, -44);
    this.scene.add(t);

    // 石灯笼（暖光点缀，与赤焰形成明暗层次）
    const lantern = (x, z) => {
      const g = new THREE.Group();
      const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.5, 0.5, 6), darkMat);
      ped.position.y = 0.25;
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.6, 0.55), new THREE.MeshStandardMaterial({
        color: 0x2a2018, emissive: 0xff8030, emissiveIntensity: 0.9, roughness: 0.8,
      }));
      box.position.y = 0.85;
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.55, 0.4, 4), darkMat);
      cap.position.y = 1.3;
      g.add(ped, box, cap);
      const light = new THREE.PointLight(0xff8030, 20, 20, 2);
      light.position.y = 1.0;
      g.add(light);
      g.position.set(x, 0, z);
      this.scene.add(g);
    };
    lantern(-6.5, -32);
    lantern(7, -33.5);
  }

  /* ---------- 漂浮妖火（赤橙） ---------- */
  _demonFires() {
    const n = 20;
    this.fireData = [];
    const posArr = new Float32Array(n * 3);
    const colArr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 5 + Math.random() * 20;
      const d = {
        baseX: Math.cos(a) * r, baseZ: Math.sin(a) * r,
        baseY: 0.6 + Math.random() * 1.8,
        phase: Math.random() * Math.PI * 2, speed: 0.5 + Math.random() * 0.7,
      };
      this.fireData.push(d);
      posArr[i * 3] = d.baseX; posArr[i * 3 + 1] = d.baseY; posArr[i * 3 + 2] = d.baseZ;
      const c = new THREE.Color(0xff6a28);
      colArr[i * 3] = c.r; colArr[i * 3 + 1] = c.g; colArr[i * 3 + 2] = c.b;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
    this.firePts = new THREE.Points(geo, new THREE.PointsMaterial({
      size: 0.9, map: makeGlowTexture(), vertexColors: true, transparent: true,
      depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.85,
    }));
    this.scene.add(this.firePts);

    // 三盏真实点光源随妖火摇曳
    this.fireLights = [];
    for (let i = 0; i < 3; i++) {
      const l = new THREE.PointLight(0xff6a28, 10, 16, 2);
      const d = this.fireData[i * 6];
      l.position.set(d.baseX, d.baseY + 0.4, d.baseZ);
      this.scene.add(l);
      this.fireLights.push({ light: l, base: l.position.clone(), phase: Math.random() * 9 });
    }
  }

  /* ---------- 飘落余烬 ---------- */
  _ash() {
    const n = 240;
    this.ashData = [];
    const posArr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const d = {
        x: (Math.random() - 0.5) * 70, y: Math.random() * 16,
        z: (Math.random() - 0.5) * 70,
        vy: 0.5 + Math.random() * 0.9, phase: Math.random() * Math.PI * 2,
      };
      this.ashData.push(d);
      posArr[i * 3] = d.x; posArr[i * 3 + 1] = d.y; posArr[i * 3 + 2] = d.z;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
    this.ashPts = new THREE.Points(geo, new THREE.PointsMaterial({
      color: 0xc89260, size: 0.14, transparent: true, opacity: 0.65, depthWrite: false,
    }));
    this.scene.add(this.ashPts);
  }

  /* ---------- 地面浓雾 ---------- */
  _groundFog() {
    this.fogSprites = [];
    for (let i = 0; i < 12; i++) {
      const mat = new THREE.SpriteMaterial({
        map: makeGlowTexture(), color: 0x3a322c, transparent: true,
        opacity: 0.05 + Math.random() * 0.06, depthWrite: false, rotation: Math.random() * Math.PI,
      });
      const s = new THREE.Sprite(mat);
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * 34;
      s.position.set(Math.cos(a) * r, 0.8 + Math.random() * 1.6, Math.sin(a) * r);
      const sc = 16 + Math.random() * 22;
      s.scale.set(sc, sc * 0.45, 1);
      this.scene.add(s);
      this.fogSprites.push({ sprite: s, base: s.position.clone(), phase: Math.random() * 9 });
    }
  }

  /* ---------- 帧更新 ---------- */
  update(dt) {
    this.elapsed += dt;

    // 妖火漂浮
    const fp = this.firePts.geometry.attributes.position;
    for (let i = 0; i < this.fireData.length; i++) {
      const d = this.fireData[i];
      const t = this.elapsed * d.speed + d.phase;
      fp.setXYZ(i, d.baseX + Math.sin(t) * 0.8, d.baseY + Math.sin(t * 1.7) * 0.35, d.baseZ + Math.cos(t * 0.8) * 0.8);
    }
    fp.needsUpdate = true;

    // 妖火灯光闪烁
    for (const fl of this.fireLights) {
      fl.light.intensity = 8 + Math.sin(this.elapsed * 7 + fl.phase) * 2.5 + Math.random() * 1.5;
    }

    // 余烬飘落
    const ap = this.ashPts.geometry.attributes.position;
    for (let i = 0; i < this.ashData.length; i++) {
      const d = this.ashData[i];
      d.y -= d.vy * dt;
      d.x += Math.sin(this.elapsed * 0.7 + d.phase) * 0.4 * dt;
      if (d.y < 0) { d.y = 14 + Math.random() * 4; d.x = (Math.random() - 0.5) * 70; d.z = (Math.random() - 0.5) * 70; }
      ap.setXYZ(i, d.x, d.y, d.z);
    }
    ap.needsUpdate = true;

    // 浓雾缓慢游移
    for (const f of this.fogSprites) {
      f.sprite.position.x = f.base.x + Math.sin(this.elapsed * 0.13 + f.phase) * 3;
      f.sprite.position.z = f.base.z + Math.cos(this.elapsed * 0.11 + f.phase) * 3;
      f.sprite.material.rotation += dt * 0.02;
    }

    // 血月呼吸
    this.moonGlow.material.opacity = 0.5 + Math.sin(this.elapsed * 0.6) * 0.08;
  }
}

window.World = World;
window.smoothstep = smoothstep;
