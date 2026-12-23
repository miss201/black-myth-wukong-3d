/* ===================== 自动化自测模式 =====================
 * 仅当 URL 带 ?test=1 时激活（正常双击打开不受影响）。
 * 在页面内自动驱动全流程并记录结果：
 *   document.title  -> 快速状态
 *   #test-log       -> 完整报告（可用 locator 读取）
 * =========================================================== */

(function () {
  if (!location.search.includes('test=1')) return;

  const logEl = document.createElement('pre');
  logEl.id = 'test-log';
  logEl.style.cssText = 'position:fixed;left:4px;top:4px;z-index:9999;color:#8f8;font-size:12px;background:rgba(0,0,0,.7);padding:6px;max-height:60vh;overflow:hidden;pointer-events:none;white-space:pre;';
  document.body.appendChild(logEl);

  // 固定步进泵：抵消无头浏览器 rAF 节流，50ms / 0.05s = 1:1 真实节奏
  const pump = setInterval(() => {
    const g = window.game;
    if (!g) return;
    g._testDelta = 0.05;
    g._loop();
    g._testDelta = 0;
  }, 50);

  const lines = [];
  let pass = 0, fail = 0, total = 0;

  function log(name, ok, info) {
    total++;
    if (ok) pass++; else fail++;
    lines.push((ok ? '✓ ' : '✗ ') + name + (info !== undefined ? ' | ' + info : ''));
    logEl.textContent = '自测 ' + pass + '/' + total + (fail ? ' 失败' + fail : '') + '\n' + lines.join('\n');
    document.title = '自测' + total + '项 ' + (fail ? '失败' + fail : '全过');
  }

  function done() {
    clearInterval(pump);
    document.title = fail === 0 ? ('测试完成 ' + total + '/' + total + ' 全部通过') : ('测试完成 有' + fail + '项失败');
    logEl.textContent += '\n===== 完成: ' + pass + '/' + total + ' =====';
  }

  const wait = (ms) => new Promise(r => setTimeout(r, ms));
  // 轮询等待条件成立（游戏页面可能随时被挂起，需耐心）
  async function waitFor(cond, timeoutMs, stepName) {
    const t0 = performance.now();
    while (performance.now() - t0 < timeoutMs) {
      try { if (cond()) return true; } catch (e) { /* game 未就绪 */ }
      await wait(200);
    }
    return false;
  }

  async function run() {
    // 等待 Game 构造完成
    const okReady = await waitFor(() => window.game && window.game.player, 15000, 'ready');
    if (!okReady) { log('游戏初始化', false, 'window.game 不存在'); done(); return; }
    const g = window.game;
    g._testFast = true;
    const origGetDelta = g.clock.getDelta.bind(g.clock);
    g.clock.getDelta = function () { origGetDelta(); return g._testDelta || 0; };
    log('游戏初始化', g.state === 'title', 'state=' + g.state);

    /* ---------- 1. 标题 -> 开场 ---------- */
    g._startGame();
    const okIntro = await waitFor(() => g.state === 'intro', 20000);
    log('开始游戏进入演出', okIntro, 'state=' + g.state);
    // 快进：等待开场自然结束（10.6s 演出 + 过渡）
    const okTut = await waitFor(() => g.state === 'tutorial', 90000);
    log('演出结束进入教学', okTut, 'state=' + g.state);
    if (!okTut) { clearInterval(pump); done(); return; }

    /* ---------- 2. 教学波次 ---------- */
    // 加速波次计时
    g._tut.t = 10;
    const okWave = await waitFor(() => g.wolves.length === 2, 15000);
    log('第一波狼妖刷新', okWave, 'wolves=' + g.wolves.length);

    // 狼妖 AI 观察：应出现追击/前摇状态
    const okAI = await waitFor(() => g.wolves.some(x => ['windup', 'lunge', 'circle'].includes(x.state)), 20000);
    log('狼妖AI运转', okAI, 'states=' + g.wolves.map(x => x.state).join(','));

    // 模拟轻棍连击杀狼妖：贴近并注入攻击输入
    const wolf0 = g.wolves[0];
    g.player.position.set(wolf0.position.x, 0, wolf0.position.z + 1.2);
    g.player.facing = Math.atan2(wolf0.position.x - g.player.position.x, wolf0.position.z - g.player.position.z);
    for (let i = 0; i < 30 && !wolf0.dead; i++) {
      g.input.edges.attackL = true;
      await wait(350);
    }
    log('轻棍击杀狼妖', wolf0.dead === true, 'ghost.hp=' + wolf0.hp);
    const okMana = g.player.mp > 50; // 初始100，用掉40以下说明回蓝生效（斩杀+10）
    log('斩杀回复法力', okMana, 'mp=' + g.player.mp.toFixed(0));

    // 直接清场进入后续波次
    for (const gh of g.wolves) { if (!gh.dead) gh.takeDamage(999, g.player.position); }
    const okWave2 = await waitFor(() => g._tut.wave >= 4, 20000);
    log('第二波狼妖刷新', okWave2 && g.wolves.length >= 3, 'wave=' + g._tut.wave + ' wolves=' + g.wolves.length);

    // 清场 -> Boss 登场
    for (const gh of g.wolves) { if (!gh.dead) gh.takeDamage(999, g.player.position); }
    g._tut.t = 10;
    const okBossIntro = await waitFor(() => g.state === 'bossIntro' || g.state === 'boss', 25000);
    log('黑熊精登场演出', okBossIntro, 'state=' + g.state);

    const okBoss = await waitFor(() => g.state === 'boss' && g.boss && g.boss.group.visible, 40000);
    if (!okBoss) { log('进入Boss战', false, 'state=' + g.state); done(); return; }
    log('进入Boss战', true, 'boss.hp=' + g.boss.hp);

    /* ---------- 3. 定身术 ---------- */
    g.player.position.set(g.boss.position.x, 0, g.boss.position.z + 8);
    g.player.mp = 100;
    let frozenOk = false;
    for (let i = 0; i < 40 && !frozenOk; i++) {
      // 玩家空闲时注入 Q；受击/施法中则等待
      if (['idle', 'run'].includes(g.player.state)) g.input.edges.q = true;
      if (g.boss.state === 'idle') g.boss.idleDur = 99; // 让黑熊精暂时停手
      await wait(150);
      frozenOk = g.boss.frozen > 0;
    }
    log('定身术冻结黑熊精', frozenOk, 'frozen=' + g.boss.frozen.toFixed(2));

    /* ---------- 4. 闪身判定 ---------- */
    g.player._setState('roll');
    g.player.stateTime = 0.2;
    const dodgeRes = g.player.takeDamage(20, g.boss.position);
    log('翻滚闪身判定', dodgeRes === 'perfect', 'res=' + dodgeRes);
    log('子弹时间触发', g.timeScale < 0.9, 'timeScale=' + g.timeScale.toFixed(2));
    g.player._setState('idle');

    /* ---------- 5. 二阶段 ---------- */
    g.boss.frozen = 0.01;
    await wait(300);
    // 打掉一阶段血量（310/620 恰好过半）
    g.boss.invuln = false;
    g.boss.state = 'idle';
    g.boss.takeDamage(320, g.player.position);
    const okTransform = await waitFor(() => g.boss.phase === 2, 20000);
    log('50%血触发魔化', okTransform, 'phase=' + g.boss.phase + ' scale=' + g.boss.group.scale.x.toFixed(2));

    /* ---------- 6. Boss 攻击循环运转 ---------- */
    const statesSeen = new Set();
    const t0 = performance.now();
    while (performance.now() - t0 < 12000) {
      statesSeen.add(g.boss.state);
      await wait(300);
    }
    const hasAttack = ['claw', 'sweep', 'leap', 'charge', 'barrage', 'summon'].some(s => statesSeen.has(s));
    log('黑熊精攻击循环', hasAttack, [...statesSeen].join(','));

    /* ---------- 7. 击杀 Boss -> 胜利 ---------- */
    g.boss.invuln = false;
    g.boss.state = 'idle';
    g.boss.takeDamage(999, g.player.position);
    const okVictory = await waitFor(() => g.state === 'victory', 8000);
    log('击败黑熊精', okVictory && g.boss.dead, 'state=' + g.state);
    const okVicScreen = await waitFor(() => g.hud.screen === 'victory', 15000);
    log('胜利结算画面', okVicScreen);

    /* ---------- 8. 玩家死亡 ---------- */
    g._retry();
    await waitFor(() => g.state === 'boss', 8000);
    g.player.hurtIframe = 0;
    g.player.state = 'idle';
    g.player.takeDamage(999, new THREE.Vector3(0, 0, 0));
    const okDead = await waitFor(() => g.player.dead, 5000);
    log('玩家死亡', okDead, 'hp=' + g.player.hp);
    const okDeathScreen = await waitFor(() => g.hud.screen === 'death', 10000);
    log('死亡画面', okDeathScreen);

    /* ---------- 9. 死后再战 ---------- */
    g._retry();
    const okRetry = await waitFor(() => g.state === 'boss' && !g.player.dead && g.player.hp === g.player.maxHp, 10000);
    log('再战重置', okRetry, 'state=' + g.state + ' hp=' + g.player.hp);

    /* ---------- 10. 循环存活 ---------- */
    const c1 = g.clock.elapsedTime;
    await wait(1200);
    const c2 = g.clock.elapsedTime;
    log('游戏循环存活', c2 > c1, 'dt=' + (c2 - c1).toFixed(2));

    done();
  }

  run();
})();
