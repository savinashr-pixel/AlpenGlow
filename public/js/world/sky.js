// Sky dome (gradient, sun or moon, clouds, stars, aurora) and the painted 3D mountain ranges on the horizon.
import * as THREE from 'three';
import { Geo, C, SKY_GLSL, clamp, lerp, smooth, noise2, ridged, fbm, TAU, hashStr } from './util.js';

export function createSky(def, th, U, quality) {
  const cl = th.clouds;
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
    defines: { CLOUDS: cl.amount > 0 ? 1 : 0, STARS: th.stars ? 1 : 0, AURORA: th.aurora ? 1 : 0, MOON: th.moon ? 1 : 0, OCT: quality === 'phone' ? 2 : quality === 'low' ? 3 : 5 },
    uniforms: { ...U, uCloud: { value: new THREE.Vector2(cl.amount, cl.scale) }, uCLit: { value: C(cl.lit).clone() }, uCSh: { value: C(cl.shade).clone() }, uAur: { value: C(def.palette.accent).clone() }, uStars: { value: th.stars || 0 } },
    vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }',
    fragmentShader: /* glsl */`
      precision highp float; varying vec3 vD; uniform float uTime, uStars; uniform vec2 uCloud; uniform vec3 uCLit, uCSh, uAur;
      ${SKY_GLSL}
      float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
      float fb(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < OCT; i++){ s += a * vn(p); p = p * 2.07 + 13.1; a *= 0.5; } return s; }
      void main(){
        vec3 d = normalize(vD); vec3 c = skyBase(d); float e = max(d.y, 0.0);
        float s = dot(d, uSunDir);
        #if STARS
          { vec2 q = vec2(atan(d.z, d.x) * 70.0, d.y * 95.0); vec2 i = floor(q); float r = h21(i);
            vec2 o = fract(q) - 0.5 - (vec2(h21(i + 3.1), h21(i + 7.7)) - 0.5) * 0.7;
            float st = step(0.93, r) * smoothstep(0.13, 0.0, length(o * vec2(max(0.25, sqrt(1.0 - d.y * d.y)), 1.0)));
            c += st * uStars * (0.55 + 0.45 * sin(uTime * 2.0 + r * 90.0)) * smoothstep(0.05, 0.3, e) * vec3(0.8, 0.9, 1.0) * (0.5 + h21(i + 1.7)); }
        #endif
        #if MOON
          c += vec3(0.9, 0.95, 1.0) * smoothstep(0.99925, 0.9994, s) * (0.82 + 0.18 * vn(d.xy * 60.0)) + vec3(0.25, 0.4, 0.5) * pow(max(s, 0.0), 220.0) * 0.6;
        #elif STARS == 0
          c = mix(c, uSunCol * 1.25 + 0.25, smoothstep(0.9988, 0.9991, s));
        #endif
        #if AURORA
          { vec3 a = vec3(0.0); float az = atan(d.z, d.x);
            for (int k = 0; k < 3; k++) { float fk = float(k);
              float w = sin(az * (2.0 + fk) + uTime * 0.07 * (1.0 + fk) + fk * 2.1) * 0.09 + sin(az * (5.0 + fk * 2.0) - uTime * 0.11) * 0.035;
              float base = 0.20 + fk * 0.13 + w, hh = d.y - base;
              float ray = 0.45 + 0.55 * vn(vec2(cos(az), sin(az)) * (17.0 + 6.0 * fk) + vec2(sin(uTime * 0.2 + fk), uTime * 0.3 + fk * 9.0));
              float cur = smoothstep(-0.012, 0.012, hh) * exp(-max(hh, 0.0) * (6.5 - fk)) * ray;
              float gate = smoothstep(0.25, 0.7, vn(vec2(cos(az), sin(az)) * 1.5 + fk * 4.0 + 7.0 + uTime * 0.03) + 0.18);
              a += mix(uAur, mix(vec3(0.35, 0.25, 1.0), vec3(1.0, 0.25, 0.65), fk * 0.4), smoothstep(0.02, 0.34, hh)) * cur * gate * (0.85 - 0.18 * fk); }
            c += a; }
        #endif
        #if CLOUDS
          { float yy = max(d.y, 0.02); vec2 q = d.xz / (yy + 0.16) * uCloud.y; q += uTime * 0.006;
            float n = fb(q * 1.25), n2 = fb(q * 1.25 - uSunDir.xz * 0.16);
            float th = 1.0 - uCloud.x; float den = smoothstep(th - 0.02, th + 0.10, n) * smoothstep(0.03, 0.2, d.y);
            float lit = clamp(0.55 + (n - n2) * 5.0, 0.0, 1.0); lit = floor(lit * 4.0 + 0.5) / 4.0;
            vec3 cc = mix(uCSh, uCLit, lit) + uSunCol * pow(max(s, 0.0), 8.0) * 0.35 * uGlow;
            c = mix(c, mix(c, cc, 0.88), den) + den * uFlash * 0.4; }
        #endif
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 4), mat);
  mesh.name = 'sky'; mesh.frustumCulled = false; mesh.renderOrder = -100;
  if (quality === 'phone') { mat.depthTest = true; mesh.renderOrder = 1; } // drawn after the land, so its clouds are only worked out where sky shows
  return mesh;
}

// Peaks are listed as polar positions around the track centre. The mesh is baked: lit by the theme sun, hazed by distance.
export function createMountains(def, th, U, centre, seed = hashStr(def.id)) {
  const M = th.mtn; if (!M) return null;
  const nA = 210, radii = [0, 0.05, 0.11, 0.18, 0.26, 0.34, 0.42, 0.5, 0.58, 0.67, 0.78, 0.9, 1].map((t) => M.r0 + t * (2500 - M.r0));
  const ox = (seed % 97) * 1.7, oz = (seed % 53) * 2.3;
  const height = (x, z, r, a) => {
    const t = clamp((r - M.r0) / (1500 - M.r0));
    let h = M.base + smooth(0, 1, t) * M.amp * (0.18 + ridged(x * 0.001 * M.freq + ox, z * 0.001 * M.freq + oz, 4) * 1.05) * (0.45 + 0.75 * fbm(a * 1.9 + 40, oz, 2));
    let pk = 0;
    for (const p of M.peaks) {
      if (!p.mesa && !p.crater) continue;
      const px = Math.cos(p.a) * p.r, pz = Math.sin(p.a) * p.r, dx = x - px, dz = z - pz;
      const n = ridged(x * 0.0042 + ox, z * 0.0042 + oz, 3), q = Math.hypot(dx, dz) / p.w;
      let v;
      if (p.mesa) v = p.h * (q < 1 ? 1 : q < 1.12 ? lerp(1, 0.45, (q - 1) / 0.12) : Math.max(0, 0.45 - (q - 1.12) * 0.55)) * (0.94 + 0.08 * n);
      else v = p.h * (q < 0.16 ? 0.86 : Math.pow(Math.max(0, 1 - q), 1.35) * 1.27);
      if (v > pk) pk = v;
    }
    return Math.max(h, M.base + pk);
  };
  const g = new Geo(seed), P = [];
  for (let j = 0; j < radii.length; j++) {
    const row = [];
    for (let i = 0; i < nA; i++) {
      const a = ((i + (j % 2) * 0.5) / nA) * TAU, r = radii[j] * (1 + (fbm(i * 0.9, j * 3.1, 1) - 0.5) * 0.03), x = Math.cos(a) * r, z = Math.sin(a) * r;
      row.push([x, height(x, z, r, a), z]);
    }
    P.push(row);
  }
  const sun = U.uSunDir.value, hor = C(def.palette.sky[2]).clone().lerp(C(def.palette.fog), 0.55), top = 420;
  const rock = C(M.rock), rockLit = C(M.rockLit), sL = C(M.snowLit), sS = C(M.snowShade), foot = C(M.foot), tmp = new THREE.Color(), tmp2 = new THREE.Color();
  const n = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
  const sx = sun.x, sz = sun.z, sl = Math.hypot(sx, sz) || 1;
  const face = (a, b, c) => {
    e1.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); e2.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]); n.crossVectors(e1, e2).normalize(); if (n.y < 0) n.negate();
    const y = (a[1] + b[1] + c[1]) / 3, mx = (a[0] + b[0] + c[0]) / 3, mz = (a[2] + b[2] + c[2]) / 3, r = Math.hypot(mx, mz);
    const wob = fbm(mx * 0.012, mz * 0.012, 2);
    const lit = clamp(0.5 + ((n.x * sx + n.z * sz) / sl) * 0.95 + (n.y - 0.6) * 0.5 * sun.y);
    let snowT = smooth(M.snow - 0.1, M.snow + 0.1, y / top + (wob - 0.5) * 0.34) * smooth(0.2, 0.5, n.y + 0.12);
    if (M.peaks.some((p) => p.snow && y > p.h * p.snow * (0.85 + 0.3 * wob) + M.base && Math.hypot(mx - Math.cos(p.a) * p.r, mz - Math.sin(p.a) * p.r) < p.w)) snowT = 1;
    tmp.copy(rock).lerp(rockLit, lit);
    if (th.strata) { const bnd = Math.floor((y + wob * 14) / 26); tmp.multiplyScalar(0.86 + 0.24 * (((bnd * 7) % 5) / 4)); }
    tmp.lerp(foot, (1 - smooth(20, 150, y)) * 0.8 * (0.75 + 0.25 * lit));
    tmp.lerp(tmp2.copy(sS).lerp(sL, lit), snowT);
    const hz = M.haze * clamp(0.35 + (r - M.r0) / 1500 * 0.6) * (1 - 0.62 * smooth(0, 330, y)) + 0.42 * (1 - smooth(-20, 90, y));
    tmp.lerp(hor, clamp(hz));
    g.tri(a, b, c, { r: tmp.r, g: tmp.g, b: tmp.b });
  };
  for (let j = 0; j < P.length - 1; j++) for (let i = 0; i < nA; i++) {
    const k = (i + 1) % nA, a = P[j][i], b = P[j][k], c = P[j + 1][i], d = P[j + 1][k];
    if (j % 2 === 0) { face(a, b, c); face(b, d, c); } else { face(a, b, d); face(a, d, c); }
  }
  // the named peaks: rings of facets drawn out along a few sharp ridges
  M.peaks.forEach((p, pi) => {
    if (p.mesa || p.crater) return;
    const px = Math.cos(p.a) * p.r, pz = Math.sin(p.a) * p.r, nS = p.cone ? 22 : 30, nR = 12, ridges = 4 + (pi % 2), ph = pi * 1.7 + ox, horn = p.horn || 0, R = [], lean = p.cone ? 0 : (0.1 + horn * 0.12) * p.w;
    for (let j = 0; j <= nR; j++) {
      const t = Math.pow(j / nR, 1.15), row = [];
      for (let i = 0; i < nS; i++) {
        const a = ((i + (j % 2) * 0.5) / nS) * TAU, w = Math.abs(Math.sin((a * ridges) / 2 + ph + 0.25 * Math.sin(a * 2 + ph))), ar = p.cone ? 0.12 * w : 0.62 * Math.pow(w, 0.8), q = t * (1 + ar * (1 - 0.25 * t));
        const n = noise2(Math.cos(a) * 2.6 * (1 + t * 2) + ph, Math.sin(a) * 2.6 * (1 + t * 2) + 9) - 0.5, k = p.cone ? 0.1 : 0.34, base = lerp(Math.max(0, 1 - q * 0.86), Math.max(0, 1.06 - Math.pow(q, 0.52)), p.cone ? 0.35 : 0.25 + horn * 0.55);
        const h = j === 0 ? 1 : Math.max(0, base + n * k * Math.min(1, t * 3) * (1 - t * 0.6)), rr = t * p.w * 1.45, up = Math.pow(Math.max(0, 1 - t * 2.2), 1.5);
        row.push([px + Math.cos(a) * rr + Math.cos(ph) * lean * up, M.base - 6 + p.h * h * (1 - smooth(0.86, 1, t) * 0.6), pz + Math.sin(a) * rr + Math.sin(ph) * lean * up]);
      }
      R.push(row);
    }
    for (let j = 0; j < nR; j++) for (let i = 0; i < nS; i++) { const k = (i + 1) % nS, a = R[j][i], b = R[j][k], c = R[j + 1][i], d = R[j + 1][k]; if (j % 2 === 0) { if (j) face(a, b, c); face(b, d, c); if (!j) face(a, d, c); } else { face(a, b, d); face(a, d, c); } }
  });
  const geo = g.build(); geo.deleteAttribute('glow'); geo.deleteAttribute('normal');
  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, uniforms: U,
    vertexShader: 'attribute vec3 color; varying vec3 vC; varying vec3 vP; void main(){ vC = color; vec4 w = modelMatrix * vec4(position,1.0); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `varying vec3 vC; varying vec3 vP; ${SKY_GLSL}
      void main(){ vec3 d = normalize(vP - cameraPosition); vec3 s = skyBase(vec3(d.x, 0.0, d.z) / max(length(d.xz), 1e-3));
        float low = 1.0 - smoothstep(-20.0, 110.0, vP.y); vec3 c = mix(vC, s, 0.12 + low * 0.6); c += uSunCol * uGlow * pow(max(dot(d, uSunDir), 0.0), 10.0) * 0.22;
        gl_FragColor = vec4(c + uFlash * 0.25, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'mountains'; mesh.position.set(centre.x, 0, centre.z); mesh.frustumCulled = false; mesh.renderOrder = -50;
  return mesh;
}
