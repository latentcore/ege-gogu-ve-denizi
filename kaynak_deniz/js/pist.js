/* ============================ HAVALİMANLARI ============================
   OSM'deki gerçek pistler (yön, uzunluk, genişlik). ICAO Ek 14 işaretleri: eşik (piyano
   tuşları), pist numarası, orta çizgi, nişan noktası, temas bölgesi, kenar çizgileri, lastik
   izleri. Taksi yolu ve apron. Işıklar: kenar (son 600 m sarı), eşik yeşil / son kırmızı,
   uzun pistlerde yaklaşma ışıkları ve akan flaşörler, PAPI (gözlemcinin açısına göre beyaz/kırmızı),
   taksi yolu mavi kenar ışıkları. */
const PIST = { list: [], mesh: null, taksi: null, apron: null, atlas: null, meydanlar: [] };
S.pistVert = `#version 300 es
layout(location = 0) in vec3 aPos;      // world relative to the runway origin
layout(location = 1) in vec4 aRw;       // s (m along), t (m across), runway index, kind (0 runway, 1 taxi, 2 apron)
uniform mat4 uViewProj;
uniform vec3 uOrigin;
out vec3 vRel;
out vec4 vRw;
out float vAlt;
out float vW;
` + S.egrilik + S.logDepth + `
void main(){
  vRel = egri(aPos + uOrigin);
  vRw = aRw; vAlt = aPos.y;
  // decal bias: slide the vertex toward the eye along its own view ray (screen position unchanged), so the coarser
  // distant terrain LODs can never poke through the runway / taxiway / apron surface
  // strict layering where OSM surfaces overlap: runway over taxiway over apron (otherwise they z-fight)
  float d = length(vRel);
  // (near the camera per-pixel depth already separates the layers, so the pull is tiny there and keeps the
  // wheels visibly on the surface; it grows with distance where coarse terrain LODs need the margin)
  float kb = aRw.w < 0.5 ? d * 0.0012 : (aRw.w < 1.5 ? d * 0.0006 : 0.0);
  vec3 drawP = vRel * (1.0 - min((0.02 + d * 0.0035 + kb) / max(d, 1.0), 0.6));
  gl_Position = uViewProj * vec4(drawP, 1.0);
  vW = 1.0 + gl_Position.w;
  logDepthOut(gl_Position);
}`;
S.pistFrag = `#version 300 es
precision highp sampler2DArray;
uniform sampler2DArray uDetay;
uniform sampler2D uAtlas;
uniform samplerCube uSky;
uniform vec3 uSunColor, uMoonColor;
uniform float uSkyMips, uWet, uFlash;
uniform vec4 uRwA[16];   // length, width, aiming-point distance, ok
uniform vec4 uRwB[16];   // designator glyphs end 1: d0, d1, letter, -
uniform vec4 uRwC[16];   // designator glyphs end 2
uniform vec3 uLand; uniform vec3 uLandDir; uniform float uLandOn;
in vec3 vRel;
in vec4 vRw;
in float vAlt;
in float vW;
uniform float uFC;
out vec4 fragColor;
` + S.skyCommon + S.havaPerspektifi + S.bulutOrtak + YAKIN_GOLGE_GLSL + `
float box(vec2 p, vec2 a, vec2 b){ vec2 q = step(a, p) * step(p, b); return q.x * q.y; }
float glyph(vec2 uv, float g){
  // atlas: 16 glyphs in a row: 0-9, L, R, C
  if (g < 0.0 || uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return 0.0;
  return texture(uAtlas, vec2((g + uv.x) / 16.0, 1.0 - uv.y)).r;
}
float numbers(vec2 p, vec4 g, float w){
  // p: (x across, y along from the threshold), digits 18 m tall, 6 m wide
  float m = 0.0;
  float y0 = 48.0, hgt = 18.0, dw = 6.6;
  float n = g.y < 0.0 ? 1.0 : 2.0;
  float x0 = -dw * n * 0.5 - 0.6 * (n - 1.0);
  m = max(m, glyph(vec2((p.x - x0) / dw, (p.y - y0) / hgt), g.x));
  if (n > 1.5) m = max(m, glyph(vec2((p.x - x0 - dw - 1.2) / dw, (p.y - y0) / hgt), g.y));
  if (g.z >= 0.0) m = max(m, glyph(vec2((p.x + dw * 0.5) / dw, (p.y - y0 - hgt - 6.0) / hgt), g.z));
  return m;
}
float markings(float s, float t, int ri){
  vec4 A = uRwA[ri];
  float L = A.x, W = A.y, AP = A.z;
  float at = abs(t);
  float m = 0.0;
  // edge lines
  if (W >= 30.0) m = max(m, step(W * 0.5 - 1.5, at) * step(at, W * 0.5 - 0.6));
  for (int e = 0; e < 2; e++){
    float d = e == 0 ? s : L - s;           // distance from this threshold
    float x = e == 0 ? t : -t;              // across, as seen from this end
    // threshold piano keys
    float nk = W >= 45.0 ? 6.0 : (W >= 30.0 ? 4.0 : 3.0);
    if (d > 6.0 && d < 36.0){
      float k = (at - 3.0) / 3.6;
      if (at > 3.0 && k < nk) m = max(m, step(fract(k), 0.5));
    }
    // designator
    vec4 g = e == 0 ? uRwB[ri] : uRwC[ri];
    m = max(m, numbers(vec2(x, d), g, W));
    // aiming point
    if (d > AP && d < AP + 45.0 && at > (W >= 45.0 ? 6.0 : 4.5) && at < (W >= 45.0 ? 16.0 : 10.5)) m = 1.0;
    // touchdown zone pairs
    for (int z = 1; z <= 5; z++){
      float zd = 150.0 * float(z);
      if (abs(zd - AP) < 60.0 || zd > L * 0.4) continue;
      float nb = z <= 1 ? 3.0 : (z <= 3 ? 2.0 : 1.0);
      if (d > zd && d < zd + 22.5 && at > 5.0 && at < 5.0 + nb * 3.0 && fract((at - 5.0) / 3.0) < 0.6) m = 1.0;
    }
  }
  // centreline dashes 30 m / 20 m gaps
  if (s > 80.0 && s < L - 80.0 && at < 0.45 && fract((s - 80.0) / 50.0) < 0.6) m = 1.0;
  return m;
}
void main(){
  // per-pixel logarithmic depth: the runway quads are 25 m long, and per-vertex log depth interpolated across
  // them is wrong enough near the camera for the finer terrain 12 cm below to win the depth test
  gl_FragDepth = log2(vW) * uFC * 0.5;
  int ri = int(vRw.z + 0.5);
  float kind = vRw.w;
  vec2 wxz = vRel.xz;
  vec3 asph = texture(uDetay, vec3(vRw.xy * 0.18, 8.0)).rgb;
  vec3 alb;
  float rough = 0.85;
  if (kind < 0.5){
    float s = vRw.x, t = vRw.y;
    alb = asph * 0.75;
    // rubber deposits in the touchdown zones
    float L = uRwA[ri].x;
    float tz = (smoothstep(250.0, 450.0, s) * (1.0 - smoothstep(600.0, 900.0, s)) + smoothstep(250.0, 450.0, L - s) * (1.0 - smoothstep(600.0, 900.0, L - s)));
    float streak = fbm(vec2(vRw.y * 0.7, vRw.x * 0.02), 3);
    alb *= 1.0 - 0.6 * tz * smoothstep(0.35, 0.7, streak) * (1.0 - smoothstep(4.0, 9.0, abs(t)));
    float mk = markings(s, t, ri);
    float wear = 0.75 + 0.25 * fbm(vRw.xy * 0.5, 2);
    alb = mix(alb, vec3(0.78) * wear, mk);
  } else if (kind < 1.5){
    alb = asph * 0.8;
    float cl = (1.0 - smoothstep(0.12, 0.22, abs(vRw.y)));
    alb = mix(alb, vec3(0.75, 0.6, 0.12), cl);
  } else {
    alb = texture(uDetay, vec3(vRw.xy * 0.12, 5.0)).rgb * 0.75;
  }
  alb = pow(alb, vec3(2.2));
  vec3 N = vec3(0.0, 1.0, 0.0);
  vec3 V = normalize(-vRel);
  vec3 L = uSunDir;
  float sh = csm(vRel, L.y) * bulutGolge(vRel, vAlt, L);
  vec3 sunE = uSunColor * uSunIntensity;
  vec3 col = alb * (sunE * max(L.y, 0.0) * sh * INV_PI + textureLod(uSky, N, uSkyMips).rgb * 1.2);
  // wet runway: mirror-like reflections and specular streaks
  vec3 R = reflect(-V, N);
  float Fr = 0.02 + 0.98 * pow(1.0 - max(V.y, 0.0), 5.0);
  col += textureLod(uSky, R, mix(4.0, 1.0, uWet)).rgb * Fr * (0.15 + 0.85 * uWet);
  col += alb * uMoonColor * uMoonIntensity * max(uMoonDir.y, 0.0) * INV_PI;
  // aircraft landing light
  if (uLandOn > 0.5){
    vec3 d = vRel - uLand;
    float dist = length(d);
    float cone = smoothstep(0.93, 0.985, dot(d / max(dist, 1e-3), uLandDir));
    col += alb * vec3(1.0, 0.95, 0.85) * cone * 1600.0 / (dist * dist + 40.0);
  }
  col += alb * vec3(0.7, 0.78, 1.0) * uFlash;
  col = aerial(col, vRel, vAlt);
  fragColor = vec4(col, 1.0);
}`;
function pistAtlas() {
  const cv = document.createElement('canvas');
  cv.width = 16 * 64; cv.height = 128;
  const c = cv.getContext('2d');
  c.fillStyle = '#000'; c.fillRect(0, 0, cv.width, cv.height);
  c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.font = 'bold 118px "Arial Narrow", Arial, sans-serif';
  const G = '0123456789LRC';
  for (let i = 0; i < G.length; i++) {
    c.save(); c.translate(i * 64 + 32, 66); c.scale(0.62, 1.0); c.fillText(G[i], 0, 0); c.restore();
  }
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, cv);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.bindTexture(gl.TEXTURE_2D, null);
  return t;
}
function glyphs(des) {
  // "16L" -> [1, 6, L]
  const m = /^(\d{1,2})([LRC]?)$/.exec(des || '');
  if (!m) { return [-1, -1, -1, 0]; }
  const n = m[1].padStart(2, '0');
  const lt = { L: 10, R: 11, C: 12 }[m[2]];
  return [+n[0], +n[1], lt === undefined ? -1 : lt, 0];
}
function pistKaynak() {
  const meta = veriMeta('dunya');
  if (!meta) { return; }
  PIST.meydanlar = meta.meydanlar;
  PIST.atlas = pistAtlas();
  const P = [], R = [];
  const list = [];
  meta.pistler.forEach((r, i) => {
    if (i >= 16) { return; }
    const L = r.len, ux = (r.x2 - r.x1) / L, uz = (r.z2 - r.z1) / L;
    const hdg = (Math.atan2(ux, uz) / DEG - SAPMA + 360) % 360;   // magnetic heading of end 1 -> end 2
    let d1 = '', d2 = '';
    const parts = (r.ref || '').split(/[/-]/);
    if (parts.length === 2) { d1 = parts[0].trim(); d2 = parts[1].trim(); }
    if (glyphs(d1)[0] < 0 || glyphs(d2)[0] < 0) {
      const n1 = Math.round(hdg / 10) % 36 || 36, n2 = Math.round(((hdg + 180) % 360) / 10) % 36 || 36;
      d1 = String(n1).padStart(2, '0'); d2 = String(n2).padStart(2, '0');
    }
    // OSM ref order may not match the way direction: keep the number whose heading matches end 1
    const n1 = parseInt(d1, 10);
    if (isFinite(n1) && Math.abs(((n1 * 10 - hdg + 540) % 360) - 180) > 90) { const tt = d1; d1 = d2; d2 = tt; }
    const pr = { i: i, x1: r.x1, z1: r.z1, x2: r.x2, z2: r.z2, L: L, W: r.wid, ux: ux, uz: uz, h1: r.h1, h2: r.h2, d1: d1, d2: d2,
      meydan: r.meydan, ap: L > 2400 ? 400 : (L > 1200 ? 300 : 150), cx: (r.x1 + r.x2) / 2, cz: (r.z1 + r.z2) / 2, hdgMag: hdg };
    list.push(pr);
    const nS = Math.ceil(L / 25), nT = 4;
    const base = P.length / 3;
    for (let a = 0; a <= nS; a++) {
      const s = L * a / nS;
      const y = r.h1 + (r.h2 - r.h1) * (s / L) + 0.12;
      for (let b = 0; b <= nT; b++) {
        const t = -r.wid / 2 + r.wid * b / nT;
        const x = r.x1 + ux * s + uz * t, z = r.z1 + uz * s - ux * t;
        P.push(x, y, z); R.push(s, t, i, 0);
      }
    }
    pr.idx0 = base; pr.nS = nS; pr.nT = nT;
  });
  PIST.list = list;
  DUNYA.pistler = list.map((p) => ({ cx: p.cx, cz: p.cz, ux: p.ux, uz: p.uz, len: p.L, wid: p.W + 4 }));
  const idx = [];
  list.forEach((pr) => {
    for (let a = 0; a < pr.nS; a++) {
      for (let b = 0; b < pr.nT; b++) {
        const v = pr.idx0 + a * (pr.nT + 1) + b;
        idx.push(v, v + pr.nT + 1, v + 1, v + 1, v + pr.nT + 1, v + pr.nT + 2);
      }
    }
  });
  // taxiways (strips following the terrain) and aprons
  meta.taksi.forEach((tw) => {
    const pts = tw.p, w = tw.w;
    if (pts.length < 2) { return; }
    let s = 0;
    const base = P.length / 3;
    for (let k = 0; k < pts.length; k++) {
      const a = pts[Math.max(k - 1, 0)], b = pts[Math.min(k + 1, pts.length - 1)];
      let dx = b[0] - a[0], dz = b[1] - a[1]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      if (k > 0) { s += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]); }
      for (const side of [-1, 1]) {
        const x = pts[k][0] + dz * side * w / 2, z = pts[k][1] - dx * side * w / 2;
        P.push(x, yerY(x, z) + 0.1, z); R.push(s, side * w / 2, 0, 1);
      }
    }
    for (let k = 0; k < pts.length - 1; k++) { const v = base + k * 2; idx.push(v, v + 2, v + 1, v + 1, v + 2, v + 3); }
  });
  meta.apron.forEach((poly) => {
    if (poly.length < 4) { return; }
    const pts = poly.slice(0, -1);
    const tri = earClip(pts);
    const base = P.length / 3;
    pts.forEach((q) => { P.push(q[0], yerY(q[0], q[1]) + 0.08, q[1]); R.push(q[0], q[1], 0, 2); });
    tri.forEach((t) => idx.push(base + t));
  });
  // vertices relative to a fixed origin (keeps float32 precision)
  PIST.origin = [0, 0, 0];
  const pos = new Float32Array(P);
  PIST.mesh = mesh([{ loc: 0, size: 3, data: pos }, { loc: 1, size: 4, data: new Float32Array(R) }], new Uint32Array(idx));
  PIST.uA = new Float32Array(64); PIST.uB = new Float32Array(64); PIST.uC = new Float32Array(64);
  list.forEach((p, k) => {
    PIST.uA.set([p.L, p.W, p.ap, 1], k * 4);
    PIST.uB.set(glyphs(p.d1), k * 4); PIST.uC.set(glyphs(p.d2), k * 4);
  });
  // airport lights (static positions)
  const L = [];
  list.forEach((p) => {
    const at = (s, t, hh) => [p.x1 + p.ux * s + p.uz * t, p.h1 + (p.h2 - p.h1) * clamp(s / p.L, 0, 1) + (hh || 0.4), p.z1 + p.uz * s - p.ux * t];
    for (let s = 0; s <= p.L + 0.1; s += 60) {
      for (const side of [-1, 1]) { L.push({ p: at(s, side * (p.W / 2 + 1.5)), k: 'kenar', s: s, r: p }); }
    }
    for (let t = -p.W / 2; t <= p.W / 2 + 0.1; t += 3) { L.push({ p: at(-1.5, t), k: 'esik1', r: p }); L.push({ p: at(p.L + 1.5, t), k: 'esik2', r: p }); }
    if (p.L > 1800) {
      for (const e of [0, 1]) {
        for (let d = 60; d <= 900; d += 30) {
          const s = e === 0 ? -d : p.L + d;
          L.push({ p: at(s, 0, 0.8 + d * 0.004), k: 'yaklasma', d: d, e: e, r: p });
          if (d === 300) { for (let t = -15; t <= 15; t += 3) { L.push({ p: at(s, t, 2.0), k: 'bar', r: p }); } }
        }
      }
    }
    // PAPI on the left side of each threshold, 2.5 / 2.83 / 3.17 / 3.5 deg from the outer unit inwards
    for (const e of [0, 1]) {
      const s = e === 0 ? p.ap : p.L - p.ap;
      const side = e === 0 ? -1 : 1;
      for (let u = 0; u < 4; u++) {
        const t = side * (p.W / 2 + 15 + (3 - u) * 9);
        L.push({ p: at(s, t, 0.9), k: 'papi', ang: [3.5, 3.17, 2.83, 2.5][u], e: e, r: p });
      }
    }
  });
  meta.taksi.forEach((tw) => {
    let acc = 0;
    for (let k = 0; k < tw.p.length - 1; k++) {
      const a = tw.p[k], b = tw.p[k + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      let dx = (b[0] - a[0]) / (l || 1), dz = (b[1] - a[1]) / (l || 1);
      for (let s = acc; s < l; s += 60) {
        for (const side of [-1, 1]) {
          const x = a[0] + dx * s + dz * side * (tw.w / 2 + 1), z = a[1] + dz * s - dx * side * (tw.w / 2 + 1);
          L.push({ p: [x, yerY(x, z) + 0.4, z], k: 'taksi' });
        }
      }
      acc = (acc + Math.ceil((l - acc) / 60) * 60) - l;
    }
  });
  PIST.isikList = L;
}
PIST.isiklar = function (gece, gun) {
  const L = PIST.isikList;
  if (!L) { return; }
  const vis = HAVA.sis > 0.0003 ? 1 : 0;
  const on = Math.max(gece, vis * 0.8);
  const t = state.time;
  for (let i = 0; i < L.length; i++) {
    const l = L[i], p = l.p;
    const dx = cam.pos[0] - p[0], dz = cam.pos[2] - p[2];
    const d2 = dx * dx + dz * dz;
    if (d2 > 4.0e8) { continue; }
    if (l.k === 'papi') {
      const r = l.r;
      // observer elevation angle seen from the unit, along the approach side
      const along = (cam.pos[0] - p[0]) * r.ux + (cam.pos[2] - p[2]) * r.uz;
      const ahead = l.e === 0 ? -along : along;
      if (ahead < 0) { continue; }
      const el = Math.atan2(cam.pos[1] - p[1], Math.max(Math.sqrt(d2), 1)) / DEG;
      const white = el > l.ang;
      const I = 3.0 + 6.0 * gun;
      if (white) { isikEkle(p[0], p[1], p[2], 1.2, 1.0, 0.97, 0.9, I); } else { isikEkle(p[0], p[1], p[2], 1.2, 1.0, 0.05, 0.02, I); }
      continue;
    }
    if (on < 0.02) { continue; }
    if (l.k === 'kenar') {
      const r = l.r;
      const along = (cam.pos[0] - r.x1) * r.ux + (cam.pos[2] - r.z1) * r.uz;
      const fromEnd1 = along < r.L / 2;
      const remain = fromEnd1 ? r.L - l.s : l.s;
      const yellow = remain < 600;
      isikEkle(p[0], p[1], p[2], 0.8, 1.0, yellow ? 0.8 : 0.95, yellow ? 0.35 : 0.85, 1.8 * on);
    } else if (l.k === 'esik1' || l.k === 'esik2') {
      const r = l.r;
      const along = (cam.pos[0] - r.x1) * r.ux + (cam.pos[2] - r.z1) * r.uz;
      const before = l.k === 'esik1' ? along < 0 : along > r.L;
      const green = before || (l.k === 'esik1' ? along < r.L / 2 : along > r.L / 2);
      if (green) { isikEkle(p[0], p[1], p[2], 0.9, 0.15, 1.0, 0.35, 2.0 * on); } else { isikEkle(p[0], p[1], p[2], 0.9, 1.0, 0.08, 0.05, 2.0 * on); }
    } else if (l.k === 'yaklasma' || l.k === 'bar') {
      isikEkle(p[0], p[1], p[2], 1.0, 1.0, 0.95, 0.85, 2.2 * on);
      if (l.k === 'yaklasma') {
        const seq = (t * 2.0) % 1;
        const ph = 1 - l.d / 900;
        if (Math.abs(seq - ph) < 0.035) { isikEkle(p[0], p[1] + 0.3, p[2], 2.6, 1, 1, 1, 30 * on); }
      }
    } else if (l.k === 'taksi') {
      if (d2 < 2.5e7) { isikEkle(p[0], p[1], p[2], 0.6, 0.15, 0.3, 1.0, 1.2 * on); }
    }
  }
};
function pistCiz() {
  if (!PIST.mesh || LD.dunyaDisi()) { return; }
  const p = PROG.pist.use();
  p.m4('uViewProj', cam.viewProjRel).f('uFC', cam.fc).v3('uOrigin', -cam.pos[0], -cam.pos[1], -cam.pos[2]);
  gokUniforms(p); bulutBagla(p); havaPerspektifBagla(p); GOLGE.bagla(p);
  p.tex('uDetay', VT.detay, gl.TEXTURE_2D_ARRAY).tex('uAtlas', PIST.atlas).tex('uSky', RES.sky.tex, gl.TEXTURE_CUBE_MAP).f('uSkyMips', RES.sky.mips)
   .v3a('uSunColor', GOK.sunCol).v3a('uMoonColor', GOK.moonCol).f('uWet', HAVA.islak).f('uFlash', HAVA.flash)
   .v4v('uRwA', PIST.uA).v4v('uRwB', PIST.uB).v4v('uRwC', PIST.uC);
  const ld = OYUN.inisFari();
  p.v3a('uLand', ld.p).v3a('uLandDir', ld.d).f('uLandOn', ld.on ? 1 : 0);
  gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-2, -4);
  drawMesh(PIST.mesh, gl.TRIANGLES);
  gl.disable(gl.POLYGON_OFFSET_FILL);
}
