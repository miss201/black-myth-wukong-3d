/* ===================== 微信小游戏启动 ===================== */
(function () {
  if (typeof wx === 'undefined') return;
  var sys = wx.getSystemInfoSync();
  new Game({
    isWx: true,
    width: sys.windowWidth,
    height: sys.windowHeight,
    dpr: Math.min(sys.pixelRatio || 1, 2),
    canvas: wx.createCanvas(),   // 第一个 canvas = 上屏 WebGL
    hudCanvas: wx.createCanvas() // 第二个 canvas = 离屏 HUD 2D
  });
})();
