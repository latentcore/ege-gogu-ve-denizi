/* ============================ DÜNYANIN İÇİ ============================
   Binalar: OSM'deki gerçek oturumlardan, 2,56 km'lik karolarda istek üzerine yükseltilir (duvar,
   düz ya da kırma kiremit çatı, kat kat pencere, gece rastgele yanan odalar). Ağaçlar: arazi
   örtüsüne göre zeytin, kızılçam, servi (örneklenmiş çizim). Sokak lambaları: OSM yollarından.
   Havalimanları: OSM'deki gerçek pistler; ICAO işaretleri, çalışan PAPI, kenar/eşik/yaklaşma ışıkları. */
const NESNE = { tiles: new Map(), NT: 64, binaHam: null, lambaHam: null, agac: null, lambaTiles: new Map(), pist: null, isikBuf: null };

/* ---------- buildings ---------- */
S.binaVert = `#version 300 es
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNrm;
layout(location = 2) in vec4 aUV;      // u (m along wall), v (m up), building seed, material
uniform mat4 uViewProj;
uniform vec3 uOrigin;                  // tile origin relative to the camera
out vec3 vRel;
out vec3 vN;
out vec4 vUV;
out float vAlt;
` + S.egrilik + S.logDepth + `
void main(){
  vec3 rel = egri(aPos + uOrigin);
  vRel = rel; vN = aNrm; vUV = aUV; vAlt = aPos.y;
  gl_Position = uViewProj * vec4(rel, 1.0);
  logDepthOut(gl_Position);
}`;
S.binaFrag = `#version 300 es
precision highp sampler2DArray;
uniform sampler2DArray uDetay;
uniform samplerCube uSky;
uniform vec3 uSunColor, uMoonColor, uCamAbs;
uniform float uSkyMips, uGece, uTime, uFlash, uWet;
in vec3 vRel;
in vec3 vN;
in vec4 vUV;
in float vAlt;
out vec4 fragColor;
` + S.skyCommon + S.havaPerspektifi + S.bulutOrtak + YAKIN_GOLGE_GLSL + `
void main(){
  vec3 N = normalize(vN);
  float seed = vUV.z, mat = vUV.w;
  vec3 V = normalize(-vRel);
  vec3 alb; float rough = 0.85; float win = 0.0; vec3 emis = vec3(0.0);
  if (mat < 0.5){
    // facade: Aegean whites and warm pastels, floors 3 m, windows every 2.6 m
    vec3 tint = mix(vec3(0.82, 0.80, 0.74), vec3(0.88, 0.76, 0.58), fract(seed * 7.13));
    tint = mix(tint, vec3(0.70, 0.66, 0.60), step(0.82, fract(seed * 3.7)));
    vec3 pl = texture(uDetay, vec3(vUV.xy * 0.35, 9.0)).rgb;
    alb = tint * (0.75 + 0.5 * pl.g);
    vec2 g = vec2(vUV.x / 2.6, (vUV.y - 0.9) / 3.0);
    vec2 f = fract(g);
    float floorN = floor(g.y);
    float isWin = step(0.2, f.x) * step(f.x, 0.8) * step(0.22, f.y) * step(f.y, 0.75) * step(0.0, g.y) * step(vUV.y, vUV.y);
    win = isWin;
    if (isWin > 0.5){
      float r = hash12(floor(g) + seed * 91.0);
      alb = mix(vec3(0.05, 0.06, 0.07), vec3(0.32, 0.22, 0.14), step(0.7, r) * 0.6);
      rough = 0.1;
      float lit = step(0.62, fract(r * 13.7 + floor(uTime / 400.0) * 0.17)) * uGece;
      emis = vec3(1.0, 0.72, 0.42) * lit * (0.6 + 0.8 * fract(r * 31.0));
    }
  } else if (mat < 1.5){
    vec3 c = texture(uDetay, vec3(vUV.xy * 0.2, 5.0)).rgb;
    alb = c * vec3(0.95, 0.94, 0.92) * 0.85;
    // rooftop solar water heaters, everywhere on Turkish roofs
    vec2 q = fract(vUV.xy / 6.0);
    if (fract(seed * 17.0) > 0.35 && q.x > 0.2 && q.x < 0.55 && q.y > 0.3 && q.y < 0.5) { alb = vec3(0.05, 0.07, 0.1); rough = 0.15; }
  } else {
    alb = texture(uDetay, vec3(vUV.xy * 0.45, 7.0)).rgb * vec3(1.05, 0.92, 0.85);
    rough = 0.7;
  }
  alb = pow(alb, vec3(2.2)) * 1.1;
  vec3 L = uSunDir;
  float NoL = max(dot(N, L), 0.0);
  float sh = csm(vRel, NoL) * bulutGolge(vRel, vAlt, L);
  vec3 sunE = uSunColor * uSunIntensity;
  vec3 skyN = textureLod(uSky, N, uSkyMips).rgb;
  float ao = mix(0.55, 1.0, clamp(vUV.y / 6.0, 0.0, 1.0));
  vec3 col = alb * (sunE * NoL * sh * INV_PI + skyN * 1.2 * ao);
  vec3 R = reflect(-V, N);
  float Fr = 0.04 + 0.96 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
  col += textureLod(uSky, R, rough * uSkyMips).rgb * Fr * (win > 0.5 ? 1.0 : 0.15 + 0.3 * uWet);
  col += sunE * sh * pow(max(dot(N, normalize(L + V)), 0.0), win > 0.5 ? 400.0 : 30.0) * Fr * (win > 0.5 ? 4.0 : 0.3);
  col += alb * uMoonColor * uMoonIntensity * max(dot(N, uMoonDir), 0.0) * INV_PI;
  col += emis * 0.06;
  col += alb * vec3(0.7, 0.78, 1.0) * uFlash;
  col = aerial(col, vRel, vAlt);
  fragColor = vec4(col, 1.0);
}`;
function earClip(pts) {
  const n = pts.length, idx = [];
  if (n < 3) { return idx; }
  let area = 0;
  for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n]; area += a[0] * b[1] - b[0] * a[1]; }
  const V = [];
  for (let i = 0; i < n; i++) { V.push(area > 0 ? i : n - 1 - i); }
  let guard = 0;
  const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  while (V.length > 3 && guard++ < 4 * n) {
    let found = false;
    for (let i = 0; i < V.length; i++) {
      const i0 = V[(i + V.length - 1) % V.length], i1 = V[i], i2 = V[(i + 1) % V.length];
      const a = pts[i0], b = pts[i1], c = pts[i2];
      if (cross(a, b, c) <= 1e-6) { continue; }
      let inside = false;
      for (let k = 0; k < V.length; k++) {
        const vk = V[k];
        if (vk === i0 || vk === i1 || vk === i2) { continue; }
        const p = pts[vk];
        if (cross(a, b, p) >= 0 && cross(b, c, p) >= 0 && cross(c, a, p) >= 0) { inside = true; break; }
      }
      if (inside) { continue; }
      idx.push(i0, i1, i2); V.splice(i, 1); found = true; break;
    }
    if (!found) { break; }
  }
  if (V.length === 3) { idx.push(V[0], V[1], V[2]); }
  return idx;
}
function binaKaroUret(ti, tj) {
  const raw = NESNE.binaHam;
  if (!raw) { return null; }
  const NT = NESNE.NT, k = tj * NT + ti;
  const dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const off = dv.getUint32(k * 8, true), cnt = dv.getUint32(k * 8 + 4, true);
  if (!cnt) { return { empty: true }; }
  const H = DUNYA.HALF, TS = 2 * H / NT;
  const ox = -H + ti * TS, oz = H - (tj + 1) * TS;
  const base = NT * NT * 8;
  const P = [], Nn = [], U = [];
  let p = base + off;
  const push = (x, y, z, nx, ny, nz, u, v, s, m) => { P.push(x - ox, y, z - oz); Nn.push(nx, ny, nz); U.push(u, v, s, m); };
  for (let b = 0; b < cnt; b++) {
    const cx = dv.getFloat32(p, true), cz = dv.getFloat32(p + 4, true), hg = dv.getUint16(p + 8, true) / 10, roof = dv.getUint8(p + 10), n = dv.getUint8(p + 11);
    p += 12;
    const pts = [];
    for (let i = 0; i < n; i++) { pts.push([cx + dv.getInt16(p + i * 4, true) / 4, cz + dv.getInt16(p + i * 4 + 2, true) / 4]); }
    p += n * 4;
    let gmin = 1e9;
    for (const q of pts) { gmin = Math.min(gmin, yerY(q[0], q[1])); }
    if (gmin < 0.3) { continue; }
    const y0 = gmin - 1.2, y1 = gmin + hg;
    const seed = ((Math.sin(cx * 0.013 + cz * 0.029) * 43758.5453) % 1 + 1) % 1;
    // walls
    let u = 0;
    let ccw = 0;
    for (let i = 0; i < n; i++) { const a = pts[i], c = pts[(i + 1) % n]; ccw += a[0] * c[1] - c[0] * a[1]; }
    for (let i = 0; i < n; i++) {
      const a = pts[i], c = pts[(i + 1) % n];
      const ex = c[0] - a[0], ez = c[1] - a[1], L = Math.hypot(ex, ez);
      if (L < 0.2) { continue; }
      let nx = ez / L, nz = -ex / L;
      if (ccw < 0) { nx = -nx; nz = -nz; }
      push(a[0], y0, a[1], nx, 0, nz, u, y0 - gmin, seed, 0); push(c[0], y0, c[1], nx, 0, nz, u + L, y0 - gmin, seed, 0);
      push(c[0], y1, c[1], nx, 0, nz, u + L, hg, seed, 0);
      push(a[0], y0, a[1], nx, 0, nz, u, y0 - gmin, seed, 0); push(c[0], y1, c[1], nx, 0, nz, u + L, hg, seed, 0);
      push(a[0], y1, a[1], nx, 0, nz, u, hg, seed, 0);
      u += L;
    }
    // roof
    if (roof === 1 && n <= 12) {
      const rh = Math.min(2.2, 0.35 * Math.sqrt(Math.abs(ccw) * 0.5) * 0.3 + 0.8);
      for (let i = 0; i < n; i++) {
        const a = pts[i], c = pts[(i + 1) % n];
        const e1 = [c[0] - a[0], 0, c[1] - a[1]], e2 = [cx - a[0], rh, cz - a[1]];
        let nr = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
        if (nr[1] < 0) { nr = [-nr[0], -nr[1], -nr[2]]; }
        const nl = Math.hypot(nr[0], nr[1], nr[2]) || 1;
        push(a[0], y1, a[1], nr[0] / nl, nr[1] / nl, nr[2] / nl, a[0], a[1], seed, 2);
        push(c[0], y1, c[1], nr[0] / nl, nr[1] / nl, nr[2] / nl, c[0], c[1], seed, 2);
        push(cx, y1 + rh, cz, nr[0] / nl, nr[1] / nl, nr[2] / nl, cx, cz, seed, 2);
      }
    } else {
      const tri = earClip(pts);
      for (let t = 0; t < tri.length; t++) { const q = pts[tri[t]]; push(q[0], y1, q[1], 0, 1, 0, q[0], q[1], seed, 1); }
      // parapet line around flat roofs
    }
  }
  if (!P.length) { return { empty: true }; }
  const m = mesh([{ loc: 0, size: 3, data: new Float32Array(P) }, { loc: 1, size: 3, data: new Float32Array(Nn) }, { loc: 2, size: 4, data: new Float32Array(U) }]);
  return { mesh: m, ox: ox, oz: oz, n: cnt };
}

/* ---------- trees (instanced) ---------- */
S.agacVert = `#version 300 es
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNrm;
layout(location = 2) in vec4 aInst;   // x, y, z relative to tile origin, scale
layout(location = 3) in vec2 aInst2;  // kind, rot
uniform mat4 uViewProj;
uniform vec3 uOrigin;
out vec3 vRel;
out vec3 vN;
out vec3 vLocal;
out float vKind;
out float vAlt;
` + S.egrilik + S.logDepth + `
void main(){
  float k = aInst2.x, c = cos(aInst2.y), s = sin(aInst2.y);
  vec3 p = aPos;
  // kinds: 0 olive (round, low), 1 red pine (umbrella), 2 cypress (column)
  if (k < 0.5) p *= vec3(1.25, 0.75, 1.25);
  else if (k < 1.5) p *= vec3(1.5, 1.5, 1.5);
  else p *= vec3(0.45, 2.2, 0.45);
  p = vec3(c * p.x - s * p.z, p.y, s * p.x + c * p.z) * aInst.w;
  vec3 w = aInst.xyz + p;
  vRel = egri(w + uOrigin);
  vN = normalize(vec3(c * aNrm.x - s * aNrm.z, aNrm.y, s * aNrm.x + c * aNrm.z));
  vLocal = aPos; vKind = k; vAlt = w.y;
  gl_Position = uViewProj * vec4(vRel, 1.0);
  logDepthOut(gl_Position);
}`;
S.agacFrag = `#version 300 es
uniform samplerCube uSky;
uniform vec3 uSunColor, uMoonColor;
uniform float uSkyMips, uFlash;
in vec3 vRel;
in vec3 vN;
in vec3 vLocal;
in float vKind;
in float vAlt;
out vec4 fragColor;
` + S.skyCommon + S.havaPerspektifi + S.bulutOrtak + YAKIN_GOLGE_GLSL + `
void main(){
  bool trunk = vLocal.y < 0.32 && length(vLocal.xz) < 0.12;
  vec3 N = normalize(vN);
  float n = fbm(vLocal.xz * 9.0 + vLocal.y * 7.0, 3);
  vec3 alb;
  if (trunk) alb = vec3(0.09, 0.07, 0.05);
  else if (vKind < 0.5) alb = mix(vec3(0.10, 0.12, 0.07), vec3(0.20, 0.22, 0.15), n);       // olive: grey-green
  else if (vKind < 1.5) alb = mix(vec3(0.03, 0.07, 0.03), vec3(0.08, 0.12, 0.05), n);       // pine: dark
  else alb = mix(vec3(0.02, 0.05, 0.025), vec3(0.06, 0.09, 0.04), n);                         // cypress
  alb = alb * 0.8;
  vec3 L = uSunDir;
  float NoL = max(dot(N, L), 0.0) * 0.8 + 0.2 * max(dot(-N, L), 0.0);
  float sh = csm(vRel, NoL) * bulutGolge(vRel, vAlt, L);
  float ao = 0.45 + 0.55 * clamp(vLocal.y, 0.0, 1.0);
  vec3 col = alb * (uSunColor * uSunIntensity * NoL * sh * INV_PI + textureLod(uSky, N, uSkyMips).rgb * 1.1 * ao);
  col += alb * uMoonColor * uMoonIntensity * NoL * INV_PI;
  col += alb * vec3(0.7, 0.78, 1.0) * uFlash;
  col = aerial(col, vRel, vAlt);
  fragColor = vec4(col, 1.0);
}`;
function agacModel() {
  const M = new MeshBuilder();
  M.tube([0, 0, 0], [0, 0.38, 0], 0.08, 0.06, 6, 0);
  M.sphere(0, 0.68, 0, 0.42, 0.36, 0.42, 0, 9);
  M.sphere(0.12, 0.82, -0.08, 0.28, 0.24, 0.28, 0, 7);
  const g = M.finalize();
  return mesh([{ loc: 0, size: 3, data: g.pos }, { loc: 1, size: 3, data: g.nrm }], g.idx);
}
function agacKaroUret(ti, tj) {
  // 4 x 4 subcells of 640 m tiles within the 2.56 km tile? Use the land cover at 40 m directly.
  const H = DUNYA.HALF, NT = NESNE.NT, TS = 2 * H / NT;
  const ox = -H + ti * TS, oz = H - (tj + 1) * TS;
  const inst = [], inst2 = [];
  const cell = 20;
  const nC = Math.round(TS / cell);
  for (let j = 0; j < nC; j++) {
    for (let i = 0; i < nC; i++) {
      const x = ox + (i + 0.5) * cell, z = oz + (j + 0.5) * cell;
      const o = ortuAt(x, z);
      const hsh = Math.abs(Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1;
      const pTree = o[0] * 0.95 + o[1] * 0.12 + o[3] * 0.06;
      if (hsh > pTree) { continue; }
      const jx = (Math.abs(Math.sin(x * 3.1 + z * 1.7) * 9131.1) % 1 - 0.5) * cell, jz = (Math.abs(Math.sin(x * 1.3 + z * 4.9) * 7177.3) % 1 - 0.5) * cell;
      const px = x + jx, pz = z + jz;
      if (pistIcinde(px, pz, 120)) { continue; }
      const y = yerY(px, pz);
      if (y < 1.0) { continue; }
      const nr = yerNormal(px, pz, [0, 0, 0]);
      if (nr[1] < 0.7) { continue; }
      const k = o[0] > 0.5 ? (hsh < pTree * 0.12 ? 2 : 1) : (hsh < pTree * 0.2 ? 2 : 0);
      const s = (k === 1 ? 9 : (k === 2 ? 8 : 5)) * (0.7 + 0.6 * ((hsh * 7.3) % 1));
      inst.push(px - ox, y - 0.2, pz - oz, s); inst2.push(k, hsh * 40);
    }
  }
  if (!inst.length) { return { empty: true }; }
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const T = NESNE.agac;
  gl.bindBuffer(gl.ARRAY_BUFFER, T.buffers[0]); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ARRAY_BUFFER, T.buffers[1]); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
  const b1 = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b1); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(inst), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(2, 1);
  const b2 = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b2); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(inst2), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 2, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(3, 1);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, T.index);
  gl.bindVertexArray(null);
  return { vao: vao, bufs: [b1, b2], n: inst.length / 4, ox: ox, oz: oz };
}

/* ---------- tile streaming (buildings + trees) ---------- */
function nesneGuncelle() {
  if (LD.dunyaDisi()) { return; }
  const H = DUNYA.HALF, NT = NESNE.NT, TS = 2 * H / NT;
  const alt = Math.max(cam.pos[1] - Math.max(yerY(cam.pos[0], cam.pos[2]), 0), 0);
  const rB = Math.min(4200 + alt * 2.0, 9000), rT = Math.min(1600 + alt * 0.6, 2600);
  const cx = (cam.pos[0] + H) / TS, cz = (H - cam.pos[2]) / TS;
  const want = new Set();
  let built = 0;
  const R = Math.ceil(rB / TS) + 1;
  const cand = [];
  for (let tj = Math.max(0, Math.floor(cz) - R); tj <= Math.min(NT - 1, Math.floor(cz) + R); tj++) {
    for (let ti = Math.max(0, Math.floor(cx) - R); ti <= Math.min(NT - 1, Math.floor(cx) + R); ti++) {
      const dx = Math.max(0, Math.abs(ti + 0.5 - cx) - 0.5) * TS, dz = Math.max(0, Math.abs(tj + 0.5 - cz) - 0.5) * TS;
      const d = Math.hypot(dx, dz);
      if (d > rB) { continue; }
      cand.push([d, ti, tj]);
    }
  }
  cand.sort((a, b) => a[0] - b[0]);
  for (const [d, ti, tj] of cand) {
    const k = tj * NT + ti;
    want.add(k);
    let t = NESNE.tiles.get(k);
    if (!t) { t = { bina: null, agac: null }; NESNE.tiles.set(k, t); }
    if (!t.bina && built < 2) { t.bina = binaKaroUret(ti, tj) || { empty: true }; built++; }
    if (d < rT && !t.agac && built < 3) { t.agac = agacKaroUret(ti, tj); built++; }
    t.d = d; t.ti = ti; t.tj = tj;
  }
  for (const [k, t] of NESNE.tiles) {
    if (!want.has(k) || t.d > rB + TS) {
      if (t.bina && t.bina.mesh) { disposeMesh(t.bina.mesh); }
      if (t.agac && t.agac.vao) { gl.deleteVertexArray(t.agac.vao); t.agac.bufs.forEach((b) => gl.deleteBuffer(b)); }
      NESNE.tiles.delete(k);
    } else if (t.agac && t.d > rT + TS * 0.5) {
      if (t.agac.vao) { gl.deleteVertexArray(t.agac.vao); t.agac.bufs.forEach((b) => gl.deleteBuffer(b)); }
      t.agac = null;
    }
  }
}
function nesneCiz() {
  if (LD.dunyaDisi()) { return; }
  const gece = smoothstep(0.08, -0.1, GOK.sun[1]);
  let p = PROG.bina.use();
  p.m4('uViewProj', cam.viewProjRel).f('uFC', cam.fc);
  gokUniforms(p); bulutBagla(p); havaPerspektifBagla(p); GOLGE.bagla(p);
  p.tex('uDetay', VT.detay, gl.TEXTURE_2D_ARRAY).tex('uSky', RES.sky.tex, gl.TEXTURE_CUBE_MAP).f('uSkyMips', RES.sky.mips)
   .v3a('uSunColor', GOK.sunCol).v3a('uMoonColor', GOK.moonCol).f('uGece', gece).f('uTime', state.time).f('uFlash', HAVA.flash).f('uWet', HAVA.islak);
  for (const t of NESNE.tiles.values()) {
    if (!t.bina || !t.bina.mesh) { continue; }
    p.v3('uOrigin', t.bina.ox - cam.pos[0], -cam.pos[1], t.bina.oz - cam.pos[2]);
    drawMesh(t.bina.mesh, gl.TRIANGLES);
  }
  p = PROG.agac.use();
  p.m4('uViewProj', cam.viewProjRel).f('uFC', cam.fc);
  gokUniforms(p); bulutBagla(p); havaPerspektifBagla(p); GOLGE.bagla(p);
  p.tex('uSky', RES.sky.tex, gl.TEXTURE_CUBE_MAP).f('uSkyMips', RES.sky.mips).v3a('uSunColor', GOK.sunCol).v3a('uMoonColor', GOK.moonCol).f('uFlash', HAVA.flash);
  for (const t of NESNE.tiles.values()) {
    if (!t.agac || !t.agac.vao) { continue; }
    p.v3('uOrigin', t.agac.ox - cam.pos[0], -cam.pos[1], t.agac.oz - cam.pos[2]);
    gl.bindVertexArray(t.agac.vao);
    gl.drawElementsInstanced(gl.TRIANGLES, NESNE.agac.count, NESNE.agac.indexType, 0, t.agac.n);
  }
  gl.bindVertexArray(null);
}
/* shadow casters: buildings within ~450 m and trees within ~200 m into the near cascades */
function nesneGolge(mvp, c) {
  if (c > 1) { return; }
  const lim = c === 0 ? 900 : 2600;
  const p = PROG.derinlikO.use();
  for (const t of NESNE.tiles.values()) {
    if (t.d > lim) { continue; }
    if (t.bina && t.bina.mesh) {
      p.m4('uMVP', mvp).v3('uOrigin', t.bina.ox - cam.pos[0], -cam.pos[1], t.bina.oz - cam.pos[2]).f('uInst', 0);
      drawMesh(t.bina.mesh, gl.TRIANGLES);
    }
  }
  const q = PROG.derinlikA.use();
  for (const t of NESNE.tiles.values()) {
    if (t.d > lim || !t.agac || !t.agac.vao) { continue; }
    q.m4('uMVP', mvp).v3('uOrigin', t.agac.ox - cam.pos[0], -cam.pos[1], t.agac.oz - cam.pos[2]);
    gl.bindVertexArray(t.agac.vao);
    gl.drawElementsInstanced(gl.TRIANGLES, NESNE.agac.count, NESNE.agac.indexType, 0, t.agac.n);
  }
  gl.bindVertexArray(null);
}
S.derinlikOVert = `#version 300 es
layout(location = 0) in vec3 aPos;
uniform mat4 uMVP;
uniform vec3 uOrigin;
void main(){ gl_Position = uMVP * vec4(aPos + uOrigin, 1.0); }`;
S.derinlikAVert = `#version 300 es
layout(location = 0) in vec3 aPos;
layout(location = 2) in vec4 aInst;
layout(location = 3) in vec2 aInst2;
uniform mat4 uMVP;
uniform vec3 uOrigin;
void main(){
  float k = aInst2.x, c = cos(aInst2.y), s = sin(aInst2.y);
  vec3 p = aPos;
  if (k < 0.5) p *= vec3(1.25, 0.75, 1.25); else if (k < 1.5) p *= vec3(1.5); else p *= vec3(0.45, 2.2, 0.45);
  p = vec3(c * p.x - s * p.z, p.y, s * p.x + c * p.z) * aInst.w;
  gl_Position = uMVP * vec4(aInst.xyz + p + uOrigin, 1.0);
}`;

/* ---------- lights: streets, runways, PAPI ---------- */
S.noktaVert = `#version 300 es
layout(location = 0) in vec4 aP;     // rel xyz, size (m)
layout(location = 1) in vec4 aC;     // rgb, intensity
uniform mat4 uViewProj;
uniform float uPx, uMinPx;
out vec4 vC;
out float vFade;
` + S.egrilik + S.logDepth + `
void main(){
  vec3 rel = egri(aP.xyz);
  gl_Position = uViewProj * vec4(rel, 1.0);
  float px = aP.w * uPx / max(gl_Position.w, 0.1);
  gl_PointSize = clamp(px, uMinPx, 24.0);
  vFade = clamp(px / uMinPx, 0.15, 1.0);
  logDepthOut(gl_Position);
  vC = aC;
}`;
S.noktaFrag = `#version 300 es
in vec4 vC;
in float vFade;
out vec4 fragColor;
void main(){
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(q, q);
  if (r2 > 1.0) discard;
  fragColor = vec4(vC.rgb * vC.a * vFade * (exp(-r2 * 6.0) + 0.15 * exp(-r2 * 1.5)), 0.0);
}`;
const ISIK = { max: 120000, buf: null, col: null, mesh: null, n: 0 };
function isikKaynak() {
  ISIK.buf = new Float32Array(ISIK.max * 4); ISIK.col = new Float32Array(ISIK.max * 4);
  ISIK.mesh = mesh([{ loc: 0, size: 4, data: ISIK.buf, dynamic: true }, { loc: 1, size: 4, data: ISIK.col, dynamic: true }]);
}
function isikEkle(x, y, z, size, r, g, b, I) {
  if (ISIK.n >= ISIK.max) { return; }
  const k = ISIK.n++ * 4;
  ISIK.buf[k] = x - cam.pos[0]; ISIK.buf[k + 1] = y - cam.pos[1]; ISIK.buf[k + 2] = z - cam.pos[2]; ISIK.buf[k + 3] = size;
  ISIK.col[k] = r; ISIK.col[k + 1] = g; ISIK.col[k + 2] = b; ISIK.col[k + 3] = I;
}
function isiklarTopla() {
  ISIK.n = 0;
  const gece = smoothstep(0.1, -0.12, GOK.sun[1]);
  const gun = 1 - gece;
  // airport lights first (always on in low visibility / at night; PAPI always)
  if (LD.dunyaDisi()) { return; }
  PIST.isiklar(gece, gun);
  LD.fenerIsiklari(gece);
  OTONOM.isiklar(gece);
  if (gece > 0.01 && NESNE.lambaHam) {
    const H = DUNYA.HALF, NT = NESNE.NT, TS = 2 * H / NT;
    const alt = Math.max(cam.pos[1], 50);
    const r = Math.min(9000 + alt * 10, 42000);
    const cx = (cam.pos[0] + H) / TS, cz = (H - cam.pos[2]) / TS, R = Math.ceil(r / TS);
    const raw = NESNE.lambaHam, dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength), base = NT * NT * 8;
    const cols = [[1.0, 0.85, 0.65], [1.0, 0.62, 0.28], [1.0, 0.55, 0.22]];
    for (let tj = Math.max(0, Math.floor(cz) - R); tj <= Math.min(NT - 1, Math.floor(cz) + R); tj++) {
      for (let ti = Math.max(0, Math.floor(cx) - R); ti <= Math.min(NT - 1, Math.floor(cx) + R); ti++) {
        const d = Math.hypot((ti + 0.5 - cx) * TS, (tj + 0.5 - cz) * TS);
        if (d > r) { continue; }
        const k = tj * NT + ti, off = dv.getUint32(k * 8, true), cnt = dv.getUint32(k * 8 + 4, true);
        if (!cnt) { continue; }
        const L = lambaKaro(k, ti, tj, dv, base, off, cnt);
        const step = d > 15000 ? 3 : (d > 6000 ? 2 : 1);
        for (let i = 0; i < cnt; i += step) {
          const c = cols[L[i * 4 + 3]];
          isikEkle(L[i * 4], L[i * 4 + 1], L[i * 4 + 2], 1.6, c[0], c[1], c[2], 1.6 * gece * step);
          if (ISIK.n >= ISIK.max) { break; }
        }
      }
    }
  }
}
function lambaKaro(k, ti, tj, dv, base, off, cnt) {
  let L = NESNE.lambaTiles.get(k);
  if (L) { return L; }
  const H = DUNYA.HALF, TS = 2 * H / NESNE.NT;
  const ox = -H + ti * TS, oz = H - tj * TS;
  L = new Float32Array(cnt * 4);
  for (let i = 0; i < cnt; i++) {
    const p = base + (off + i) * 5;
    const x = ox + dv.getUint16(p, true) / 25, z = oz - dv.getUint16(p + 2, true) / 25;
    L[i * 4] = x; L[i * 4 + 1] = yerY(x, z) + 9; L[i * 4 + 2] = z; L[i * 4 + 3] = dv.getUint8(p + 4);
  }
  NESNE.lambaTiles.set(k, L);
  return L;
}
NESNE.yCache = function (x, z) { return yerY(x, z); };
function isiklarCiz() {
  if (!ISIK.n) { return; }
  gl.bindBuffer(gl.ARRAY_BUFFER, ISIK.mesh.buffers[0]); gl.bufferSubData(gl.ARRAY_BUFFER, 0, ISIK.buf.subarray(0, ISIK.n * 4));
  gl.bindBuffer(gl.ARRAY_BUFFER, ISIK.mesh.buffers[1]); gl.bufferSubData(gl.ARRAY_BUFFER, 0, ISIK.col.subarray(0, ISIK.n * 4));
  gl.bindBuffer(gl.ARRAY_BUFFER, null);
  gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.ONE); gl.depthMask(false);
  PROG.nokta.use().m4('uViewProj', cam.viewProjRel).f('uPx', cam.proj[5] * 0.5 * RES.screen.h).f('uMinPx', 1.6).f('uFC', cam.fc);
  gl.bindVertexArray(ISIK.mesh.vao);
  gl.drawArrays(gl.POINTS, 0, ISIK.n);
  gl.bindVertexArray(null);
  gl.disable(gl.BLEND); gl.depthMask(true);
}
