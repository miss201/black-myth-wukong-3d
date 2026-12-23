/* 浏览器实跑核对：标题/教学/Boss 截图 + ?test=1 全流程自测 */
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright');
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/92.0.902.67/msedge.exe';
const ROOT = 'E:/Henry/black-myth-wukong-3d';
const SHOTS = path.join(ROOT, 'shots');
if (!fs.existsSync(SHOTS)) fs.mkdirSync(SHOTS);

async function shot(browser, name, query, waitMs, forceWebGL1) {
  const page = await browser.newPage({ viewport: { width: 414, height: 736 }, deviceScaleFactor: 1 });
  if (forceWebGL1) {
    // 模拟微信开发者工具：无 WebGL2、无 OES_standard_derivatives
    await page.addInitScript(() => {
      const orig = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, attrs) {
        if (type === 'webgl2') return null;
        const ctx = orig.call(this, type, attrs);
        if (ctx && type === 'webgl') {
          const ge = ctx.getExtension.bind(ctx);
          ctx.getExtension = name => (name === 'OES_standard_derivatives' ? null : ge(name));
        }
        return ctx;
      };
    });
  }
  const errs = [];
  page.on('pageerror', e => errs.push(e.message.split('\n')[0]));
  page.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 160)); });
  await page.goto('file:///' + path.join(ROOT, 'preview.html').replace(/\\/g, '/') + (query || ''), { waitUntil: 'load', timeout: 30000 });
  await page.waitForFunction(() => !!window.game && !!window.game.player, null, { timeout: 30000 });
  await page.waitForTimeout(waitMs || 900);
  const info = await page.evaluate(() => ({
    state: window.game.state,
    player: window.game.player.constructor.name,
    wolves: window.game.wolves.length,
    boss: window.game.boss ? window.game.boss.hp : null,
    hudScreen: window.game.hud.screen,
    canvas: [window.game.canvas.width, window.game.canvas.height],
    hudCanvas: [window.game.hudCanvas.width, window.game.hudCanvas.height]
  }));
  const file = path.join(SHOTS, name + '.png');
  await page.screenshot({ path: file });
  console.log('[' + name + ']', JSON.stringify(info), errs.length ? 'ERRORS: ' + errs.join(' | ') : 'OK');
  await page.close();
}

async function runTest(browser) {
  const page = await browser.newPage({ viewport: { width: 414, height: 736 }, deviceScaleFactor: 1 });
  const errs = [];
  page.on('pageerror', e => errs.push(e.message.split('\n')[0]));
  await page.goto('file:///' + path.join(ROOT, 'preview.html').replace(/\\/g, '/') + '?test=1', { waitUntil: 'load', timeout: 30000 });
  try {
    await page.waitForFunction(() => document.title.includes('测试完成'), null, { timeout: 300000 });
  } catch (e) {
    console.log('[selftest] 超时，当前标题:', await page.title());
    console.log('[selftest] 现场:', await page.evaluate(() => {
      const g = window.game;
      return g ? {
        state: g.state, tut: g._tut, wolves: g.wolves.length,
        aliveWolves: g.wolves.filter(w => !w.dead).length,
        boss: !!g.boss, bossState: g.boss && g.boss.state,
        cine: g._cine && { t: g._cine.t, dur: g._cine.dur },
        fade: g.hud && { val: g.hud.fadeVal, active: !!g.hud._fade },
        lastFrame: g._lastFrame, now: performance.now()
      } : null;
    }));
  }
  const log = await page.evaluate(() => ({
    title: document.title,
    text: (document.getElementById('test-log') || {}).textContent || ''
  }));
  console.log('[selftest]', log.title);
  console.log(log.text);
  if (errs.length) console.log('[selftest] PAGE ERRORS:', errs.join(' | '));
  await page.close();
}

(async () => {
  const browser = await chromium.launch({
    executablePath: EDGE, headless: true,
    args: [
      '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox',
      '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
      '--disable-backgrounding-occluded-windows', '--disable-features=IntensiveWakeUpThrottling'
    ]
  });
  try {
    const mode = process.argv[2] || 'shots';
    if (mode === 'shots') {
      await shot(browser, 'title', '?scene=title', 1200);
      await shot(browser, 'tutorial', '?scene=tutorial', 1400);
      await shot(browser, 'boss', '?scene=boss', 1600);
    } else if (mode === 'webgl1') {
      await shot(browser, 'webgl1_boss', '?scene=boss', 1600, true);
    } else {
      await runTest(browser);
    }
  } finally {
    await browser.close();
  }
})().catch(e => { console.error(e); process.exit(1); });
