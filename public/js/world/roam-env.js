// Valmora's light and air: the day/night cycle, regional weather, the sky dome, and the materials that share one uniform block.
import * as THREE from 'three';
import { C, SKY_GLSL, clamp, lerp, smooth, noise2, worldMaterial } from './util.js';

// hour: top, mid, horizon, fog, sun colour, sun strength, sky light, ground light, ambient, sun halo
const K = [
  [0, '#060a24', '#101a4a', '#25356e', '#1d2a58', '#9db8ff', 0.75, '#5a72c0', '#1c2448', 1.25, 0.12],
  [4.6, '#0a1034', '#1d2a62', '#4a4a86', '#333c70', '#9db8ff', 0.6, '#5f76c4', '#232a50', 1.25, 0.12],
  [5.8, '#27387e', '#8a6aa8', '#ff9f7a', '#c98c98', '#ffb08a', 1.2, '#a79ce0', '#6e5678', 1.75, 0.9],
  [7.2, '#3f74c8', '#9cc0ea', '#ffe0b8', '#dcd3d8', '#ffdcae', 2.4, '#aec0e2', '#9a9094', 1.6, 0.7],
  [10, '#2a72d4', '#7cbcf2', '#dff0fa', '#c3dcf0', '#fff2dc', 3.0, '#b6cbe6', '#aba498', 1.7, 0.35],
  [14.5, '#2a72d4', '#7cbcf2', '#dff0fa', '#c3dcf0', '#fff0d6', 3.0, '#b6cbe6', '#aba498', 1.7, 0.35],
  [17, '#3565c0', '#9ab0e6', '#ffdca8', '#dcc4c4', '#ffd49a', 2.7, '#acb6de', '#9c868a', 1.6, 0.8],
  [18.6, '#2f3f94', '#b0709c', '#ff9a62', '#cf8a88', '#ff9a60', 2.1, '#a598e0', '#7e5a70', 1.75, 1.25],
  [19.7, '#141d58', '#54407e', '#d0688a', '#6a4c78', '#ff8a70', 0.7, '#8482d0', '#4c3e68', 1.75, 0.7],
  [21, '#080d2e', '#152054', '#33417c', '#26315f', '#9db8ff', 0.7, '#5a72c0', '#1f274c', 1.28, 0.14],
  [24, '#060a24', '#101a4a', '#25356e', '#1d2a58', '#9db8ff', 0.75, '#5a72c0', '#1c2448', 1.25, 0.12],
];
const KC = K.map((k) => ({ h: k[0], c: [k[1], k[2], k[3], k[4], k[5], k[7], k[8]].map(C), n: [k[6], k[9], k[10]] }));

// cloud cover, haze (0..1), snow, rain, storm, light kept
export const WEATHERS = { clear: [0.32, 0, 0, 0, 0, 1], cloudy: [0.62, 0.1, 0, 0, 0, 0.82], snow: [0.72, 0.42, 1, 0, 0, 0.72], rain: [0.85, 0.36, 0, 1, 0, 0.58], fog: [0.92, 0.85, 0, 0, 0, 0.75], storm: [0.96, 0.4, 0, 1, 1, 0.42] };
const DAY_MINUTES = 26;

export function createEnv() {
  const U = {
    uTop: { value: new THREE.Color() }, uMid: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uFog: { value: new THREE.Color() }, uSunCol: { value: new THREE.Color() }, uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uGlow: { value: 0.5 }, uFlash: { value: 0 }, uTime: { value: 0 }, uFogNF: { value: new THREE.Vector2(500, 6500) }, uFogMax: { value: 0.85 },
    uNight: { value: 0 }, uWet: { value: 0 }, uHead: { value: new THREE.Vector3() }, uHeadDir: { value: new THREE.Vector3(0, 0, 1) }, uHeadI: { value: 0 }, uFocus: { value: new THREE.Vector3() },
  };
  const sky = { uCloud: { value: 0.3 }, uCLit: { value: new THREE.Color() }, uCSh: { value: new THREE.Color() }, uStars: { value: 0 }, uAurora: { value: 0 }, uDisc: { value: new THREE.Vector3() }, uMoon: { value: 0 } };
  const cur = WEATHERS.clear.slice(), grey = new THREE.Color(), white = new THREE.Color('#ffffff');
  const env = { U, sky, hour: 9, running: true, mode: 'auto', kind: 'clear', w: cur, dayLight: 1, night: 0, north: 0, sunI: 3, hemi: { sky: new THREE.Color(), ground: new THREE.Color(), I: 1 }, set, update };

  function set(h) { env.hour = ((h % 24) + 24) % 24; apply(); }
  function pick(region, y, day) { // the sky each region tends to have, drifting slowly
    const n = noise2(day * 1.7 + region.charCodeAt(0) * 3.1, region.length * 9.7);
    if (region === 'glacier') return n > 0.45 ? 'snow' : n > 0.3 ? 'cloudy' : 'clear';
    if (region === 'alps') return y > 125 ? (n > 0.5 ? 'snow' : 'clear') : n > 0.62 ? 'cloudy' : 'clear';
    if (region === 'forest') return n > 0.66 ? 'rain' : n > 0.5 ? 'fog' : 'clear'; if (region === 'canyon') return n > 0.8 ? 'cloudy' : 'clear';
    if (region === 'coast' || region === 'city') return n > 0.76 ? 'storm' : n > 0.62 ? 'rain' : n > 0.5 ? 'cloudy' : 'clear';
    return n > 0.75 ? 'rain' : n > 0.55 ? 'cloudy' : 'clear';
  }
  let dayClock = 0.35;
  function update(dt, region, y) {
    if (env.running) { const night = env.hour > 21 || env.hour < 4.6; env.hour = (env.hour + (dt / 60) * (24 / DAY_MINUTES) * (night ? 1.9 : 1)) % 24; dayClock += dt / 240; }
    let k = env.mode === 'auto' ? pick(region, y, dayClock) : env.mode; if (k === 'rain' && region === 'glacier') k = 'snow'; env.kind = k; env.north += ((region === 'glacier' ? 1 : region === 'alps' ? 0.75 : 0.12) - env.north) * (1 - Math.exp(-dt * 0.4));
    const t = WEATHERS[k] || WEATHERS.clear, f = 1 - Math.exp(-dt * 0.45); for (let i = 0; i < 6; i++) cur[i] += (t[i] - cur[i]) * f; apply();
  }
  function snap(region, y) { const t = WEATHERS[env.mode === 'auto' ? pick(region, y, dayClock) : env.mode] || WEATHERS.clear; for (let i = 0; i < 6; i++) cur[i] = t[i]; env.north = region === 'glacier' ? 1 : region === 'alps' ? 0.75 : 0.12; apply(); }
  env.snap = snap;
  function apply() {
    const h = env.hour; let i = 0; while (i < KC.length - 2 && KC[i + 1].h <= h) i++;
    const a = KC[i], b = KC[i + 1], t = smooth(0, 1, (h - a.h) / (b.h - a.h)), m = (o, j) => o.copy(a.c[j]).lerp(b.c[j], t), [cloud, haze, , , storm, keep] = cur;
    m(U.uTop.value, 0); m(U.uMid.value, 1); m(U.uHor.value, 2); m(U.uFog.value, 3); m(U.uSunCol.value, 4); m(env.hemi.sky, 5); m(env.hemi.ground, 6);
    // the sun crosses from east to west by the south, the moon takes over at night
    const day = clamp((h - 5.3) / 14.2), up = h > 5.3 && h < 19.5, n = clamp(((h < 12 ? h + 24 : h) - 19.5) / 9.8), p = up ? day : n, az = Math.PI * p, el = up ? 0.06 + Math.sin(Math.PI * p) * 0.92 : 0.3 + Math.sin(Math.PI * p) * 0.5;
    U.uSunDir.value.set(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el) * 0.9 + 0.12).normalize();
    const night = env.night = 1 - smooth(5.2, 6.8, h) * (1 - smooth(18.4, 19.8, h)); U.uNight.value = Math.max(night, storm * 0.55, haze * 0.3);
    const over = smooth(0.45, 0.95, cloud), G = grey.copy(U.uMid.value).lerp(U.uHor.value, 0.5), l = 0.3 * G.r + 0.59 * G.g + 0.11 * G.b; G.setRGB(l * 0.86, l * 0.93, l * 1.06).multiplyScalar(lerp(1, 0.42, storm));
    U.uTop.value.lerp(G, over * 0.75).multiplyScalar(lerp(1, 0.8, storm)); U.uMid.value.lerp(G, over * 0.8); U.uHor.value.lerp(G, over * 0.72); U.uFog.value.lerp(G, over * 0.75);
    U.uGlow.value = lerp(a.n[2], b.n[2], t) * (1 - over * 0.85); env.sunI = lerp(a.n[0], b.n[0], t) * lerp(1, 0.25, over) * keep; if (Math.min(Math.abs(h - 5.3), Math.abs(h - 19.5)) < 0.35) env.sunI *= Math.min(Math.abs(h - 5.3), Math.abs(h - 19.5)) / 0.35; // sun and moon swap in the dark
    env.hemi.I = lerp(a.n[1], b.n[1], t) * lerp(1, 1.12, over) * lerp(1, 0.8, storm);
    const thick = smooth(0.5, 0.85, haze); U.uFogNF.value.set(lerp(420, 30, haze) * lerp(1, 0.1, thick), lerp(6800, 1900, Math.pow(haze, 0.6)) * lerp(1, 0.14, thick)); // real fog closes in to about 300 m U.uFogMax.value = lerp(0.84, 0.97, haze); U.uWet.value = cur[3];
    sky.uCloud.value = cloud; sky.uStars.value = night * (1 - over); sky.uMoon.value = up ? 0 : 1; env.auroraMax = night * (1 - over); sky.uAurora.value = env.auroraMax * env.north;
    sky.uCLit.value.copy(U.uSunCol.value).lerp(white, 0.55).multiplyScalar(lerp(1, 0.22, night)).lerp(G, over * 0.6); sky.uCLit.value.multiplyScalar(lerp(1, 0.5, storm)); sky.uCSh.value.copy(U.uMid.value).lerp(U.uHor.value, 0.45).multiplyScalar(lerp(0.92, 0.6, night) * lerp(1, 0.55, storm));
  }
  apply();
  return env;
}

export function createDome(env, L) {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: false, defines: { OCT: L.octaves }, uniforms: { ...env.U, ...env.sky },
    vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }',
    fragmentShader: /* glsl */`precision highp float; varying vec3 vD; uniform float uTime, uStars, uCloud, uAurora, uMoon; uniform vec3 uCLit, uCSh; ${SKY_GLSL}
      float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
      float fb(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < OCT; i++){ s += a * vn(p); p = p * 2.07 + 13.1; a *= 0.5; } return s; }
      void main(){
        vec3 d = normalize(vD), c = skyBase(d); float e = max(d.y, 0.0), s = dot(d, uSunDir);
        if (uStars > 0.01) { vec2 q = vec2(atan(d.z, d.x) * 70.0, d.y * 95.0), i = floor(q); float r = h21(i); vec2 o = fract(q) - 0.5 - (vec2(h21(i + 3.1), h21(i + 7.7)) - 0.5) * 0.7;
          c += step(0.92, r) * smoothstep(0.13, 0.0, length(o * vec2(max(0.25, sqrt(1.0 - d.y * d.y)), 1.0))) * uStars * (0.55 + 0.45 * sin(uTime * 2.0 + r * 90.0)) * smoothstep(0.04, 0.25, e) * vec3(0.8, 0.9, 1.0) * (0.5 + h21(i + 1.7)); }
        if (uMoon > 0.5) c += (vec3(0.95, 0.97, 1.0) * smoothstep(0.99925, 0.9994, s) * (0.8 + 0.2 * vn(d.xy * 60.0)) + vec3(0.25, 0.35, 0.5) * pow(max(s, 0.0), 220.0) * 0.6) * (1.0 - uCloud * 0.6);
        else c = mix(c, uSunCol * 1.25 + 0.25, smoothstep(0.9986, 0.9990, s) * (1.0 - smoothstep(0.6, 0.9, uCloud)));
        if (uAurora > 0.01) { vec3 a = vec3(0.0); vec2 dir = normalize(d.xz + 1e-5); float az = atan(d.z, d.x);
          for (int k = 0; k < 3; k++) { float fk = float(k), w = sin(az * (2.0 + fk) + uTime * 0.07 * (1.0 + fk) + fk * 2.1) * 0.09 + sin(az * (5.0 + fk * 2.0) - uTime * 0.11) * 0.035, hh = d.y - (0.2 + fk * 0.13 + w);
            float ray = 0.45 + 0.55 * vn(dir * (17.0 + 6.0 * fk) + vec2(sin(uTime * 0.2 + fk), uTime * 0.3 + fk * 9.0)), cur = smoothstep(-0.012, 0.012, hh) * exp(-max(hh, 0.0) * (6.5 - fk)) * ray, gate = smoothstep(0.25, 0.7, vn(dir * 1.5 + fk * 4.0 + 7.0 + uTime * 0.03) + 0.18);
            a += mix(vec3(0.16, 1.0, 0.62), mix(vec3(0.3, 0.4, 1.0), vec3(1.0, 0.3, 0.7), fk * 0.4), smoothstep(0.02, 0.34, hh)) * cur * gate * (0.8 - 0.18 * fk); }
          c += a * uAurora; }
        if (uCloud > 0.02) { float yy = max(d.y, 0.02); vec2 q = d.xz / (yy + 0.16) * 0.9 + uTime * 0.006; float n = fb(q * 1.25), n2 = fb(q * 1.25 - uSunDir.xz * 0.16), th = 0.98 - uCloud * 0.72, den = smoothstep(th - 0.02, th + 0.1, n) * smoothstep(0.02, 0.18, d.y);
          float lit = floor(clamp(0.55 + (n - n2) * 5.0, 0.0, 1.0) * 4.0 + 0.5) / 4.0; vec3 cc = mix(uCSh, uCLit, lit) + uSunCol * pow(max(s, 0.0), 8.0) * 0.35 * uGlow; c = mix(c, mix(c, cc, 0.88), den) + den * uFlash * 0.4; }
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
        ${globalThis.ROAM_GAPS ? 'gl_FragColor = vec4(1.0, 0.0, 1.0, 1.0);' : ''}
      }`,
  });
  const m = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 4), mat); m.name = 'sky'; m.frustumCulled = false; m.renderOrder = -100; return m;
}

// Adds Valmora's own behaviour to the shared material. The glow attribute reads: > 0 lamp (dim by day), < 0 window pane (glass by day, lit at night).
// leafy: a tree draws its branches in when the camera passes through it.
// range: instances shrink into the ground between 82% and 98% of it, so nothing pops. cutIn/cutOut: hidden nearer/farther than that, so two
// detail levels of one thing swap at the same distance; centre: a merged mesh that carries each building's place in `ctr`. morph: terrain levels blend by distance.
export function roamMaterial(U, o = {}) {
  const { range = 0, cutIn = 0, cutOut = 0, centre = false, leafy = false, sky = false, morph = false, road = false, ground = false, ...rest } = o, m = worldMaterial(U, { side: THREE.DoubleSide, ...rest }), base = m.onBeforeCompile, key = m.customProgramCacheKey();
  m.shadowSide = THREE.BackSide; // every surface is drawn from both sides: open undersides and strips never show as holes
  if (o.offset) { m.polygonOffset = true; m.polygonOffsetFactor = o.offset; m.polygonOffsetUnits = o.offset * 4; } if (o.flat) m.flatShading = true;
  m.onBeforeCompile = (sh, r) => {
    base(sh, r);
    if (range || cutIn || cutOut) { sh.uniforms.uSpan = { value: new THREE.Vector3(cutIn, cutOut || 1e9, range || 1e9) }; sh.vertexShader = sh.vertexShader.replace('attribute float glow;', `attribute float glow; uniform vec3 uSpan; ${centre ? 'attribute vec2 ctr;' : ''}`).replace('#include <project_vertex>', `
      { vec2 at = ${centre ? 'ctr' : 'vec2(instanceMatrix[3][0], instanceMatrix[3][2])'}; float gd = distance(at, cameraPosition.xz); transformed *= 1.0 - smoothstep(uSpan.z * 0.82, uSpan.z * 0.98, gd); ${leafy ? 'transformed.xz *= mix(0.1, 1.0, smoothstep(1.5, 4.8, gd));' : ''} if (gd < uSpan.x || gd >= uSpan.y) transformed = vec3(0.0, -9999.0, 0.0); }
      #include <project_vertex>`); }
    if (morph) sh.vertexShader = sh.vertexShader.replace('attribute float glow;', 'attribute float glow; attribute float low; uniform float uSplit; uniform vec3 uEye;').replace('vGlow = glow;', 'vGlow = glow; { float md = distance((modelMatrix * vec4(position, 1.0)).xz, uEye.xz); transformed.y = mix(position.y, low, smoothstep(uSplit * 0.68, uSplit * 0.97, md)); }');
    if (road) {
      sh.vertexShader = sh.vertexShader.replace('attribute float glow;', 'attribute float glow; attribute vec4 rd; varying vec4 vR;').replace('vGlow = glow;', 'vGlow = 0.0; vR = rd;');
      sh.fragmentShader = sh.fragmentShader.replace('varying float vGlow;', 'varying float vGlow; varying vec4 vR; uniform float uWet;').replace('#include <color_fragment>', `#include <color_fragment>
        { float x = vR.x, s = vR.y, h = vR.z, k = vR.w, fx = fwidth(x) + 1e-4, a = abs(x); vec3 c = diffuseColor.rgb;
          float far = smoothstep(1.2, 0.25, fx);
          #define LINE(at, w) (smoothstep((w) + fx, (w), abs(x - (at))) * min(1.0, (w) / fx * 2.0 + 0.12))
          c *= 0.95 + 0.10 * mix(0.5, vnz(vec2(x * 1.1, s * 0.4)), far);
          if (k > 0.5 && k < 3.5) { // tarmac: 1 highway, 2 street, 3 mountain
            float tyre = exp(-pow((a - h * 0.5) / 0.75, 2.0)); c *= 1.0 - 0.10 * tyre;
            vec3 white = vec3(0.86, 0.87, 0.92), amber = vec3(1.0, 0.62, 0.16); float edge = LINE(h - 0.55, 0.09) + LINE(-h + 0.55, 0.09);
            float dash = step(fract(s / 9.0), 0.45), mid = k < 1.5 ? LINE(0.16, 0.07) + LINE(-0.16, 0.07) : LINE(0.0, 0.075) * dash; if (k < 1.5) mid += (LINE(h * 0.5, 0.06) + LINE(-h * 0.5, 0.06)) * dash * 0.8;
            c = mix(c, white, clamp(edge, 0.0, 1.0) * 0.85); c = mix(c, k < 1.5 || k > 2.5 ? amber : white, clamp(mid, 0.0, 1.0) * 0.85);
          } else if (k > 3.5) { // 4 dirt or sand, 5 snow, 6 ice: worn wheel tracks, soft edges
            float rut = exp(-pow((a - 0.95) / 0.42, 2.0)) + 0.5 * exp(-pow((a - h * 0.62) / 0.5, 2.0)); rut *= 0.6 + 0.5 * vnz(vec2(x * 0.6, s * 0.09)); c = mix(c, c * (k > 4.5 ? vec3(0.80, 0.87, 0.95) : vec3(0.76, 0.72, 0.70)), clamp(rut, 0.0, 1.0) * 0.75);
            if (k > 5.5) { float cr = smoothstep(0.035, 0.0, abs(vnz(vec2(x, s) * 0.21) - 0.5)); c = mix(c, vec3(0.9, 0.98, 1.0), cr * 0.55 * far); }
          }
          diffuseColor.rgb = c * (1.0 - 0.3 * uWet * step(k, 4.5)); }`);
    }
    if (ground) sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        { float fd = length(vW - cameraPosition), nr = smoothstep(130.0, 20.0, fd), md = smoothstep(900.0, 160.0, fd); diffuseColor.rgb *= 1.0 + nr * (vnz(vW.xz * 1.9) - 0.5) * 0.17 + md * (vnz(vW.xz * 0.31) - 0.5) * 0.15; }`);
    if (sky) { sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n if (dot(normal, (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz) < -0.15) normal = -normal;'); } // land is always lit from above, also a sliver seen from its back
    if (road) sh.fragmentShader = sh.fragmentShader.replace(/float amt = .*;/, 'float amt = (0.03 + 0.55 * uWet) * (0.12 + 0.88 * fr) * mix(0.35, 1.0, smoothstep(-0.25, 0.1, R.y));');
    // the player's headlights light whatever stands in their cone
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uHead, uHeadDir; uniform float uHeadI;').replace('vec3 vdir = normalize(vW - cameraPosition);', `vec3 vdir = normalize(vW - cameraPosition);
        if (uHeadI > 0.01) { vec3 hv = vW - uHead; float hd = length(hv), hc = dot(hv / max(hd, 0.01), uHeadDir), hn = 0.35 + 0.65 * abs(dot(normalize(vWN), hv / max(hd, 0.01))); outgoingLight += (diffuseColor.rgb * 1.5 + 0.06) * vec3(1.0, 0.88, 0.68) * uHeadI * smoothstep(0.80, 0.975, hc) * (0.35 + 0.65 * smoothstep(0.93, 0.995, hc)) * smoothstep(95.0, 8.0, hd) * smoothstep(0.5, 4.0, hd) * hn; }`);
    if (!rest.vein) sh.fragmentShader = sh.fragmentShader.replace('varying float vGlow;', 'varying float vGlow; uniform float uNight;').replace(/totalEmissiveRadiance \+= vColor\.rgb \* (vGlow|max\(vGlow, 0\.0\));/, `if (vGlow < -0.01) { float vdn = length(vW - cameraPosition); vec3 gl = mix(vec3(0.10, 0.14, 0.19), uHor * 0.42, 0.45); diffuseColor.rgb = mix(gl, vColor.rgb * 0.3, uNight); totalEmissiveRadiance += vColor.rgb * (-vGlow) * uNight; } else totalEmissiveRadiance += vColor.rgb * vGlow * ${rest.steady ? '1.0' : 'mix(0.22, 1.0, uNight)'};`);
  };
  if (globalThis.ROAM_GAPS) { // gap check (tests only): green = something solid, red = the inside of something right at the camera, magenta = sky
    const h = m.onBeforeCompile; m.onBeforeCompile = (sh, r) => { h(sh, r); sh.fragmentShader = sh.fragmentShader.replace(/}\s*$/, `gl_FragColor = gl_FrontFacing || length(vW - cameraPosition) > 14.0 ? vec4(0.0, 1.0, 0.0, 1.0) : vec4(1.0, 0.0, 0.0, 1.0); }`); };
  }
  m.customProgramCacheKey = () => `${key}|v${range || cutIn || cutOut ? 1 : 0}${centre ? 1 : 0}${leafy ? 1 : 0}${sky ? 1 : 0}${morph ? 1 : 0}${road ? 1 : 0}${ground ? 1 : 0}${rest.steady ? 1 : 0}`;
  return m;
}
