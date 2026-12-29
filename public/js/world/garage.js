// Showroom: one car on a turntable in a faceted hall that opens onto a range at last light.
import * as THREE from 'three';
import { Geo, C, SKY_GLSL, worldMaterial } from './util.js';
import { createCarMesh } from './cars.js';

export function createGarage({ renderer, quality = 'high' }) {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(32, 1.6, 0.1, 400), own = [];
  const U = {
    uTop: { value: C('#241f5e').clone() }, uMid: { value: C('#b9548f').clone() }, uHor: { value: C('#ffb27a').clone() }, uFog: { value: C('#f09a86').clone() }, uSunCol: { value: C('#ffb884').clone() },
    uSunDir: { value: new THREE.Vector3(-0.55, 0.32, -0.75).normalize() }, uGlow: { value: 0.9 }, uFlash: { value: 0 }, uTime: { value: 0 }, uFogNF: { value: new THREE.Vector2(60, 400) }, uFogMax: { value: 0.5 },
  };
  const mat = worldMaterial(U), floorMat = worldMaterial(U, { wet: 0.42, ripple: 0 }); own.push(mat, floorMat);
  const skyGeo = new THREE.IcosahedronGeometry(1, 3), skyMat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false, uniforms: U, vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = (projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position,1.0)).xyww; }', fragmentShader: `varying vec3 vD; ${SKY_GLSL} void main(){ gl_FragColor = vec4(skyBase(normalize(vD)), 1.0);\n#include <colorspace_fragment>\n }` });
  const sky = new THREE.Mesh(skyGeo, skyMat); sky.frustumCulled = false; sky.renderOrder = -10; scene.add(sky); own.push(skyGeo, skyMat);
  const g = new Geo(21), fl = new Geo(22);
  // floor and turntable
  for (let i = 0; i < 48; i++) { const a = (i / 48) * Math.PI * 2, b = ((i + 1) / 48) * Math.PI * 2, P = (t, r, y) => [Math.cos(t) * r, y, Math.sin(t) * r];
    fl.tri([0, 0, 0], P(b, 3.5, 0), P(a, 3.5, 0), i % 2 ? '#3a3468' : '#403a72'); fl.quad(P(a, 3.5, 0), P(b, 3.5, 0), P(b, 3.62, 0), P(a, 3.62, 0), '#ff7a4a', 1.5); fl.quad(P(a, 3.62, -0.05), P(b, 3.62, -0.05), P(b, 13, -0.05), P(a, 13, -0.05), (i >> 1) % 2 ? '#2c2756' : '#302b5e'); }
  // open colonnade: angled ribs overhead
  for (let i = -2; i <= 2; i++) { const z = i * 4.4 - 2; for (const s of [-1, 1]) { g.bar([s * 9.5, -0.2, z], [s * 8, 5.2, z], 0.5, '#4a3f86'); g.bar([s * 8, 5.2, z], [0, 7, z], 0.42, '#5a4d9c'); g.bar([s * 7.6, 5.0, z], [s * 2, 6.3, z], 0.09, '#ffd9b8', 1.8); } }
  // range outside
  const rnd = g.rand; for (let layer = 0; layer < 3; layer++) { const r = 120 + layer * 70, n = 30; for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, a2 = ((i + 1) / n) * Math.PI * 2, am = (a + a2) / 2, h = (4 + rnd() * 11) * (1 + layer * 1.5), P = (t, y = -4, q = r) => [Math.cos(t) * q, y, Math.sin(t) * q], top = P(am, h, r + 8), lit = Math.cos(am) * -0.55 + Math.sin(am) * -0.75; const c = [['#3a2f6e', '#5b3f86'], ['#5a3f86', '#a04f86'], ['#a0608e', '#ff9a86']][layer]; g.tri(P(a - 0.05, -3), top, P(am, -3, r - 14), lit > 0 ? c[1] : c[0]).tri(P(am, -3, r - 14), top, P(a2 + 0.05, -3), c[0]); if (layer) { const s = (t) => [top[0] + (t[0] - top[0]) * 0.28, top[1] + (t[1] - top[1]) * 0.28, top[2] + (t[2] - top[2]) * 0.28]; const k = 0.985, q = (p) => [p[0] * k, p[1], p[2] * k]; g.tri(q(s(P(a, -3))), q(top), q(s(P(am, -3, r - 14))), '#ffd2c0').tri(q(s(P(am, -3, r - 14))), q(top), q(s(P(a2, -3))), '#c49ad0'); } } }
  for (let i = 0; i < 40; i++) { const a = (i / 40) * Math.PI * 2, b = ((i + 1) / 40) * Math.PI * 2, P = (t, r, y) => [Math.cos(t) * r, y, Math.sin(t) * r]; g.quad(P(a, 13, -0.1), P(b, 13, -0.1), P(b, 112, -4), P(a, 112, -4), i % 2 ? '#4a3a72' : '#533f7a'); }
  const matD = worldMaterial(U, { side: THREE.DoubleSide }); own.push(matD);
  const env = new THREE.Mesh(g.build(), matD), floor = new THREE.Mesh(fl.build(), floorMat); floor.receiveShadow = true; scene.add(env, floor); own.push(env.geometry, floor.geometry);
  const key = new THREE.DirectionalLight('#ffe2cc', 2.6); key.position.set(4, 7, 6); key.castShadow = quality !== 'phone'; key.shadow.mapSize.set(1024, 1024); Object.assign(key.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 20 }); key.shadow.bias = -0.002; key.shadow.normalBias = 0.03;
  const rim = new THREE.DirectionalLight('#ff8f9a', 2.4); rim.position.set(-6, 4, -7); scene.add(key, rim, new THREE.HemisphereLight('#c0b4ff', '#6a4a70', 1.5));
  let car = null, spin = 0, t = 0;
  const table = new THREE.Group(); scene.add(table);
  return {
    scene, camera,
    setCar(body, color) { if (car) { table.remove(car); car.userData.dispose(); } car = createCarMesh(body, color, U); table.add(car); car.userData.set({ steer: 0.55 }); t = 0; },
    update(dt) { spin += dt * 0.35; t = Math.min(1, t + dt * 2.4); table.rotation.y = 0.7 + spin; const e = 1 - Math.pow(1 - t, 3); table.position.y = (1 - e) * 0.5; table.scale.setScalar(0.9 + 0.1 * e); U.uTime.value += dt;
      camera.position.set(Math.sin(0.35 + Math.sin(U.uTime.value * 0.15) * 0.12) * 8.3, 2.15, Math.cos(0.35 + Math.sin(U.uTime.value * 0.15) * 0.12) * 8.3); camera.lookAt(0, 0.62, 0); },
    render() { renderer.setRenderTarget(null); renderer.toneMapping = THREE.NoToneMapping; renderer.autoClear = true; renderer.shadowMap.enabled = quality !== 'phone'; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.render(scene, camera); },
    // the menu covers the left 40% and the bottom, so the picture is shifted right and up
    resize(w, h) { camera.aspect = w / h; camera.fov = w / h < 1.2 ? 46 : 32; camera.setViewOffset(w, h, -w * 0.17, h * 0.05, w, h); camera.updateProjectionMatrix(); },
    dispose() { if (car) car.userData.dispose(); for (const o of own) o.dispose(); key.shadow.map?.dispose(); key.dispose(); scene.clear(); },
  };
}
