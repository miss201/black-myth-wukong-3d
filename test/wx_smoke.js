/* 微信小游戏 CommonJS 启动冒烟：模拟 wx 环境加载 game.js 并驱动触控 */
const Module = require('module');
const assert = require('assert');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');

let canvasCount = 0;
const touchHandlers = {};
const fakeCtx2d = {
  clearRect() {}, fillRect() {}, strokeRect() {}, save() {}, restore() {},
  setTransform() {}, translate() {}, rotate() {}, scale() {},
  beginPath() {}, arc() {}, fill() {}, stroke() {}, moveTo() {}, lineTo() {},
  fillText() {}, strokeText() {}, createLinearGradient() { return { addColorStop() {} }; },
  createRadialGradient() { return { addColorStop() {} }; },
  drawImage() {}
};
function makeCanvas() {
  canvasCount++;
  const c = {
    width: 0, height: 0, style: {},
    getContext(type) { return type === '2d' ? fakeCtx2d : null; },
    addEventListener() {}, getBoundingClientRect() { return { left: 0, top: 0 }; }
  };
  return c;
}

const wx = {
  createCanvas: makeCanvas,
  getSystemInfoSync: () => ({ windowWidth: 414, windowHeight: 736, pixelRatio: 2, platform: 'devtools' }),
  requestAnimationFrame: () => 0,
  cancelAnimationFrame: () => {},
  onTouchStart: fn => { touchHandlers.start = fn; },
  onTouchMove: fn => { touchHandlers.move = fn; },
  onTouchEnd: fn => { touchHandlers.end = fn; },
  onTouchCancel: fn => { touchHandlers.end = fn; },
  onWindowResize: () => {},
  createWebAudioContext: () => ({
    createOscillator: () => ({ connect() {}, start() {}, stop() {}, frequency: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} }, type: '' }),
    createGain: () => ({ connect() {}, gain: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {} } }),
    createBufferSource: () => ({ connect() {}, start() {}, stop() {}, buffer: null, loop: false }),
    createBuffer: () => ({ getChannelData: () => new Float32Array(64) }),
    createBiquadFilter: () => ({ connect() {}, frequency: { value: 0 }, Q: { value: 0 }, type: '' }),
    destination: {}, state: 'running'
  }),
  setStorageSync() {}, getStorageSync() { return ''; },
  onShow() {}, onHide() {}
};
global.wx = wx;

// 拦截 three.min.js，替换 WebGLRenderer 为轻量桩（不测 GPU，只测启动与逻辑）
const origLoad = Module._load;
Module._load = function (request, parent, isMain) {
  const res = origLoad.apply(this, arguments);
  if (request === './lib/three.min.js' && parent && parent.filename === path.join(ROOT, 'game.js')) {
    res.WebGLRenderer = class {
      constructor(opts) { this.domElement = opts.canvas; this.shadowMap = {}; }
      setPixelRatio() {} setSize() {} clear() {} render() {}
    };
  }
  return res;
};

let pass = 0;
function ok(name, cond, info) {
  assert.ok(cond, name + (info ? ' | ' + info : ''));
  console.log('✓ ' + name);
  pass++;
}

require(path.join(ROOT, 'game.js'));
const g = global.game;
ok('微信启动创建 Game 实例', !!g && g.isWx === true);
ok('THREE 通过 CommonJS 正确挂载', !!global.THREE && !!global.THREE.Scene);
ok('双 canvas：WebGL 上屏 + HUD 离屏', canvasCount >= 2 && g.hudCanvas !== g.canvas);
ok('逻辑视口 414×736', g.logicW === 414 && g.logicH === 736);
ok('标题态 + Canvas HUD', g.state === 'title' && g.hud.screen === 'title');
ok('玩家为天命人', g.player.constructor.name === 'DestinedOne');
ok('触屏回调已注册', !!(touchHandlers.start && touchHandlers.move && touchHandlers.end));

// 模拟点击「启程」按钮（逻辑坐标 207,588，缩放 sx=1 sy=1）
touchHandlers.start({ touches: [{ identifier: 7, clientX: 207, clientY: 588 }] });
ok('点击启程触发状态切换', g.state === 'title' && !!g.hud._fade);
// 模拟虚拟摇杆与技能键
g.hud.setScreen('none');
g.state = 'tutorial';
g.hud.showControls = true;
touchHandlers.start({ touches: [{ identifier: 8, clientX: 76, clientY: 652 }] });
ok('摇杆触点被捕获', g.hud.stick.id === 8, JSON.stringify(g.hud.stick));
touchHandlers.move({ touches: [{ identifier: 8, clientX: 76, clientY: 610 }] });
ok('摇杆上推映射 KeyW', g.input.keys['KeyW'] === true);
touchHandlers.end({ changedTouches: [{ identifier: 8, clientX: 76, clientY: 610 }] });
ok('抬手释放摇杆', g.hud.stick.id === null && g.input.keys['KeyW'] === false);

touchHandlers.start({ touches: [{ identifier: 9, clientX: 348, clientY: 624 }] });
ok('点「棍」触发轻击输入', g.input.edges.attackL === true);
touchHandlers.end({ changedTouches: [{ identifier: 9, clientX: 348, clientY: 624 }] });
touchHandlers.start({ touches: [{ identifier: 10, clientX: 290, clientY: 670 }] });
ok('按住「蓄」触发蓄力输入', g.input.edges.attackRDown === true);
touchHandlers.end({ changedTouches: [{ identifier: 10, clientX: 290, clientY: 670 }] });
ok('松「蓄」触发抬手边沿', g.input.edges.attackRUp === true);

g._loop();
ok('主循环无异常执行', g._lastFrame > 0);

// 微信 WebGL1 着色器兼容：场景不得有依赖 dFdx 的 Standard/Physical 材质
let stdCount = 0, phongCount = 0;
g.scene.traverse(o => {
  const mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
  for (const m of mats) {
    if (m.isMeshStandardMaterial || m.isMeshPhysicalMaterial) stdCount++;
    if (m.isMeshPhongMaterial) phongCount++;
  }
});
ok('无 dFdx 依赖的 MeshStandardMaterial', stdCount === 0, 'std=' + stdCount + ' phong=' + phongCount);
ok('兼容材质已生效', phongCount > 20, 'phong=' + phongCount);

console.log('\n微信冒烟 ' + pass + '/' + pass + ' 全过');
process.exit(0);
