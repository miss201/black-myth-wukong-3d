/* ===================== 微信 WebGL1 兼容层 =====================
 * 微信开发者工具/部分安卓机的 WebGL1 上下文不支持
 * GL_OES_standard_derivatives，而 Three.js r160 的 MeshStandardMaterial
 * 片元着色器无条件调用 dFdx/dFdy（lights_physical_fragment），
 * 会导致 "Shader Error 1282 - VALIDATE_STATUS false"。
 *
 * 这里把 MeshStandardMaterial 透明映射为不依赖导数的 MeshPhongMaterial，
 * 保留 roughness/metalness 参数并换算成 shininess/specular，
 * 视觉质感接近，且所有平台都不再触发 dFdx。
 * ============================================================= */
(function () {
  if (typeof THREE === 'undefined') return;
  var Phong = THREE.MeshPhongMaterial;
  if (!Phong) return;

  THREE.MeshStandardMaterial = function (params) {
    var p = Object.assign({}, params || {});
    var rough = p.roughness != null ? p.roughness : 0.85;
    var metal = p.metalness != null ? p.metalness : 0;
    delete p.roughness;
    delete p.metalness;
    delete p.flatShading;          // FLAT_SHADED 也会用到 dFdx
    if (p.shininess == null) p.shininess = Math.max(4, Math.round((1 - rough) * 90));
    if (p.specular == null && metal > 0.2) {
      p.specular = new THREE.Color(0x9a9a9a).multiplyScalar(0.35 + metal * 0.65);
    }
    return new Phong(p);
  };
  THREE.MeshStandardMaterial.prototype = Phong.prototype;
})();
