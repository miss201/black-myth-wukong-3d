/* ===================== 战斗判定 =====================
 * 扇形/范围命中、伤害结算、玩家受击与「闪身」判定。
 * 面朝角约定：forward = (sin(yaw), 0, cos(yaw))
 * ===================================================== */

const Combat = {

  // 目标是否处于 origin 朝 yaw 方向、半径 range、张角 arcDeg 的扇形内
  inArc(origin, yaw, targetPos, range, arcDeg) {
    const dx = targetPos.x - origin.x;
    const dz = targetPos.z - origin.z;
    const dist = Math.sqrt(dx * dx + dz * dz);
    if (dist > range + (targetPos._radius || 0)) return false;
    if (dist < 0.6) return true; // 贴身必中
    const ang = Math.atan2(dx, dz);
    let diff = Math.abs(ang - yaw);
    while (diff > Math.PI) diff = Math.PI * 2 - diff;
    return diff < THREE.MathUtils.degToRad(arcDeg) * 0.5;
  },

  dist2D(a, b) {
    const dx = a.x - b.x, dz = a.z - b.z;
    return Math.sqrt(dx * dx + dz * dz);
  },

  /* ---------- 玩家攻击结算 ----------
   * 由玩家攻击动作的主动帧调用。
   * 返回命中对象列表（每个敌人单次攻击只结算一次）。
   */
  playerStrike(game, hitSet, range, arcDeg, dmg, heavy) {
    const origin = game.player.position;
    const yaw = game.player.facing;
    const hits = [];
    const tryHit = (enemy, isBoss) => {
      if (!enemy || enemy.dead || hitSet.has(enemy)) return;
      if (!this.inArc(origin, yaw, enemy.position, range, arcDeg)) return;
      hitSet.add(enemy);
      this.applyHit(game, enemy, dmg, origin, heavy, isBoss);
      hits.push(enemy);
    };
    for (const g of game.wolves) tryHit(g, false);
    if (game.boss) tryHit(game.boss, true);
    return hits;
  },

  applyHit(game, enemy, dmg, fromPos, heavy, isBoss) {
    const res = enemy.takeDamage(dmg, fromPos, heavy);
    if (res === false) return;   // 目标无敌（演出/已死）
    // 命中特效：取敌人胸口位置
    const p = enemy.position;
    const hitPos = new THREE.Vector3(p.x, p.y + (isBoss ? 3 : 0.9), p.z);
    game.fx.sparks(hitPos, heavy ? 0xffc060 : 0xffe9b0, heavy ? 14 : 8, heavy ? 7 : 5);
    if (!isBoss) game.fx.bloodMist(hitPos);
    game.audio.play(heavy ? 'hitHeavy' : 'hit');
    game.hud.dmgNum(hitPos, Math.round(dmg), heavy ? 'heavy' : '');
    if (res === 'died' && !isBoss) {
      game.onWolfKilled(enemy);
    }
  },

  /* ---------- 敌方攻击结算 ----------
   * 由狼妖/黑熊精/赤焰弹幕调用。返回 'perfect' | 'hit' | false
   */
  tryHurtPlayer(game, dmg, fromPos, opts) {
    const player = game.player;
    if (player.dead) return false;
    return player.takeDamage(dmg, fromPos, opts);
  },

  /* ---------- 定身术 ----------
   * 冻结范围内敌人；返回命中数量
   */
  immobilize(game, radius) {
    let n = 0;
    const origin = game.player.position;
    for (const g of game.wolves) {
      if (g.dead || g.frozen > 0) continue;
      if (this.dist2D(origin, g.position) <= radius) { g.freeze(3.2); n++; }
    }
    if (game.boss && !game.boss.dead && game.boss.hp > 0 && this.dist2D(origin, game.boss.position) <= radius + 1.5) {
      game.boss.freeze(1.5); n++;
    }
    return n;
  },
};

window.Combat = Combat;
