// 黑风山·棍起 3D — 微信小游戏入口
var G = typeof globalThis !== 'undefined' ? globalThis : this;
G.window = G;
G.self = G;
G.location = G.location || { search: '' };
if (typeof wx !== 'undefined') {
  if (wx.requestAnimationFrame) G.requestAnimationFrame = wx.requestAnimationFrame.bind(wx);
  if (wx.cancelAnimationFrame) G.cancelAnimationFrame = wx.cancelAnimationFrame.bind(wx);
  G.document = G.document || {
    createElement: function () { return wx.createCanvas(); },
    createElementNS: function () { return wx.createCanvas(); },
    addEventListener: function () {},
    body: { appendChild: function () {}, style: {} },
    documentElement: { style: {} }
  };
}
G.THREE = require('./lib/three.min.js');
require('./js/compat.js');
require('./js/audio.js');
require('./js/effects.js');
require('./js/combat.js');
require('./js/world.js');
require('./js/camera.js');
require('./js/hud.js');
require('./js/player.js');
require('./js/wolves.js');
require('./js/boss.js');
require('./js/main.js');
require('./js/wx-entry.js');
