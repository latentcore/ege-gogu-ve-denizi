/* ============================ ARAZİ ============================
   CDLOD (Strugar 2009): 163,84 km'lik dünya 12 kademeli dörtlü ağaç; her düğüm 32x32 hücrelik
   ızgara, örneklenerek (instanced) çizilir, kademe geçişinde köşeler yumuşakça kaba ızgaraya
   kayar (çatlak, pop yok). Yükseklik R16UI 6144² dokudan Catmull-Rom ile (CPU ile aynı formül,
   türevleri de aynı 16 örnekten). Renk: Sentinel-2 uydu sanal dokusu (10/20/40 m karo önbelleği
   + 80 m genel bakış); yakında arazi örtüsüne göre CC0 PBR ayrıntı dokuları, eğimde kaya.
   Işık: güneş + bulut gölgesi + pişmiş arazi gölgesi + yakın gölge haritası (uçak, bina, ağaç),
   gökten ortam, hava perspektifi. */
const ARAZI = {
  S0: 80, LV: 12, GRID: 32, mesh: null, inst: null, instBuf: null, nodes: 0,
  hTex: null, minmax: null, golge: null, golgeFbo: null, golgeSun: [9, 9, 9],
  vt: null, detay: null, ortuTex: null, genelTex: null,
};
S.araziOrtak = `
uniform highp usampler2D uH;
uniform float uHN, uHCS, uHALF;
float hFetch(ivec2 c){ c = clamp(c, ivec2(0), ivec2(int(uHN) - 1)); return float(texelFetch(uH, c, 0).r) * 0.05 - 50.0; }
vec4 crw(float t){ float t2 = t * t, t3 = t2 * t; return vec4(-0.5 * t3 + t2 - 0.5 * t, 1.5 * t3 - 2.5 * t2 + 1.0, -1.5 * t3 + 2.0 * t2 + 0.5 * t, 0.5 * t3 - 0.5 * t2); }
vec4 crd(float t){ float t2 = t * t; return vec4(-1.5 * t2 + 2.0 * t - 0.5, 4.5 * t2 - 5.0 * t, -4.5 * t2 + 4.0 * t + 0.5, 1.5 * t2 - t); }
// height and gradient (dh/dx, dh/dz) at world xz
vec3 yer(vec2 xz){
  if (abs(xz.x) > uHALF || abs(xz.y) > uHALF) return vec3(-50.0, 0.0, 0.0);   // harita dışı: açık deniz
  float fx = (xz.x + uHALF) / uHCS - 0.5, fz = (uHALF - xz.y) / uHCS - 0.5;
  float ix = floor(fx), iz = floor(fz);
  vec4 wx = crw(fx - ix), wz = crw(fz - iz), dx = crd(fx - ix), dz = crd(fz - iz);
  float h = 0.0, gx = 0.0, gz = 0.0;
  for (int b = 0; b < 4; b++){
    vec4 r = vec4(hFetch(ivec2(int(ix) - 1, int(iz) - 1 + b)), hFetch(ivec2(int(ix), int(iz) - 1 + b)),
                  hFetch(ivec2(int(ix) + 1, int(iz) - 1 + b)), hFetch(ivec2(int(ix) + 2, int(iz) - 1 + b)));
    float rw = dot(wx, r), rd = dot(dx, r);
    h += wz[b] * rw; gx += wz[b] * rd; gz += dz[b] * rw;
  }
  return vec3(h, gx / uHCS, -gz / uHCS);
}
`;
S.araziVert = `#version 300 es
layout(location = 0) in vec2 aGrid;          // 0..32
layout(location = 1) in vec4 aNode;          // x0, z0, size, lod (world)
uniform mat4 uViewProj;
uniform vec3 uCam;                           // camera world position
uniform vec4 uRange[12];                     // x: morph start, y: morph end
out vec3 vRel;
out vec3 vWorld;
out vec3 vN;
out float vMorph;
` + S.araziOrtak + S.egrilik + S.logDepth + `
void main(){
  float size = aNode.z;
  int lod = int(aNode.w + 0.5);
  vec2 wp = aNode.xy + aGrid / 32.0 * size;
  vec3 y0 = yer(wp);
  float dist = length(vec3(wp.x, y0.x, wp.y) - uCam);
  vec4 rg = uRange[lod];
  float m = clamp((dist - rg.x) / (rg.y - rg.x), 0.0, 1.0);
  vec2 frac = fract(aGrid * 0.5) * 2.0;
  wp -= frac * (size / 32.0) * m;
  vec3 y = yer(wp);
  vec3 world = vec3(wp.x, y.x, wp.y);
  vWorld = world;
  vN = normalize(vec3(-y.y, 1.0, -y.z));
  vMorph = m;
  vec3 rel = egri(world - uCam);
  vRel = rel;
  gl_Position = uViewProj * vec4(rel, 1.0);
  logDepthOut(gl_Position);
}`;
S.araziFrag = `#version 300 es
precision highp sampler2DArray;
uniform sampler2DArray uVT, uDetay, uDetayN;
uniform highp usampler2D uPage;
uniform sampler2D uGenel, uOrtu, uGolgeA;
uniform samplerCube uSky;
uniform vec3 uSunColor, uMoonColor, uCam;
uniform float uSkyMips, uTime, uAlbedoK, uWet, uFlash, uGeceIsik, uDbg;
uniform sampler2D uDispW0, uDispW1;
uniform vec2 uWaterL;
uniform float uSuKiyi;
in vec3 vRel;
in vec3 vWorld;
in vec3 vN;
in float vMorph;
layout(location = 0) out vec4 fragColor;
` + S.skyCommon + S.havaPerspektifi + S.bulutOrtak + YAKIN_GOLGE_GLSL + S.causticGLSL + `
uniform float uHALF;
const float BRD = 4.0;
vec2 gDX, gDY;   // dünya xz'nin ekran türevleri (main'de, düzgün akışta alınır)
vec3 vtLevel(vec2 xz, int lv, out float ok){
  float n = float(64 >> lv);
  float span = 2.0 * uHALF / n;
  vec2 uv = vec2(xz.x + uHALF, uHALF - xz.y) / span;
  vec2 ti = floor(uv);
  ok = 0.0;
  if (ti.x < 0.0 || ti.y < 0.0 || ti.x >= n || ti.y >= n) return vec3(0.0);
  ivec2 pc = ivec2(ti) + (lv == 0 ? ivec2(0, 0) : (lv == 1 ? ivec2(0, 64) : ivec2(0, 96)));
  uint s = texelFetch(uPage, pc, 0).r;
  if (s == 0u) return vec3(0.0);
  vec2 f = (uv - ti) * 256.0 + BRD;
  ok = 1.0;
  float gk = 256.0 / span / (256.0 + 2.0 * BRD);
  return textureGrad(uVT, vec3(f / (256.0 + 2.0 * BRD), float(s - 1u)), gDX * gk, gDY * gk).rgb;
}
vec3 albedoSat(vec2 xz, float lodf){
  vec2 guv = vec2(xz.x + uHALF, uHALF - xz.y) / (2.0 * uHALF);
  vec3 g = texture(uGenel, guv).rgb;
  float ok0, ok1, ok2;
  int l0 = int(clamp(floor(lodf), 0.0, 3.0));
  float fr = clamp(lodf - float(l0), 0.0, 1.0);
  vec3 c = g;
  if (l0 <= 2){
    vec3 a = vtLevel(xz, l0, ok0);
    vec3 b = l0 < 2 ? vtLevel(xz, l0 + 1, ok1) : g;
    if (l0 == 2) ok1 = 1.0;
    if (ok0 < 0.5 && l0 < 2){ a = b; ok0 = ok1; }
    if (ok1 < 0.5){ b = g; }
    if (ok0 < 0.5){ a = g; }
    // unsharp mask from the coarser level: 10 m imagery looks soft up close, boost what the 20 m level lacks
    if (l0 == 0 && ok0 > 0.5 && ok1 > 0.5){ a = max(a + (a - b) * 0.75, vec3(0.0)); }
    c = mix(a, b, fr);
  }
  return c;
}
void main(){
  vec3 N = normalize(vN);
  vec2 xz = vWorld.xz;
  float dist = length(vRel);
  // screen footprint -> albedo level (10 m = 0)
  gDX = dFdx(xz); gDY = dFdy(xz);
  vec2 dd = fwidth(xz);
  float foot = max(max(dd.x, dd.y), 0.01);
  float lodf = clamp(log2(foot / 10.0) + 0.5, 0.0, 3.0);
  vec3 sat = albedoSat(xz, lodf);
  if (uDbg > 0.5){
    float k0; vec3 c0 = vtLevel(xz, 0, k0);
    fragColor = vec4(uDbg < 1.5 ? (k0 > 0.5 ? c0 * 6.0 : vec3(6.0, 0.0, 6.0)) : vec3(lodf * 2.0, 0.0, 2.0 - lodf), 1.0);
    return;
  }
  // TCI value ~ reflectance / 0.3 (TAHMİN of the full-scale), stored as linear RGBA8
  vec3 alb = sat * uAlbedoK;
  // land cover and detail textures (fade out by 2 km)
  vec2 ouv = vec2(xz.x + uHALF, uHALF - xz.y) / (2.0 * uHALF);
  vec4 o = texture(uOrtu, ouv);
  float slope = 1.0 - N.y;
  float dfade = 1.0 - smoothstep(250.0, 2200.0, dist);
  vec3 Nd = N;
  if (dfade > 0.0 && vWorld.y > -0.5){
    vec2 u1 = xz * 0.25, u2 = xz * 0.031;
    // layers: 0 grass, 1 dry ground, 2 forest floor, 3 soil, 4 rock, 5 concrete, 6 sand
    float wTree = o.r, wGreen = o.g, wBuilt = o.b, wBare = o.a;
    float wRock = smoothstep(0.32, 0.55, slope);
    float wSand = (1.0 - smoothstep(0.6, 3.0, vWorld.y)) * (1.0 - wBuilt);
    float tot = wTree + wGreen + wBuilt + wBare + 0.05;
    vec4 d = vec4(0.0); vec3 dn = vec3(0.0);
    vec3 det;
    #define LAY(k, w) { vec4 a = texture(uDetay, vec3(u1, float(k))) * 0.65 + texture(uDetay, vec3(u2, float(k))) * 0.35; d += a * (w); dn += (texture(uDetayN, vec3(u1, float(k))).xyz * 2.0 - 1.0) * (w); }
    LAY(0, wGreen / tot * (1.0 - wRock) * 0.55)
    LAY(1, (wGreen * 0.45 + wBare * 0.5) / tot * (1.0 - wRock))
    LAY(2, wTree / tot * (1.0 - wRock))
    LAY(3, wBare * 0.5 / tot * (1.0 - wRock))
    LAY(5, wBuilt / tot * (1.0 - wRock))
    LAY(4, wRock + 0.05 / tot)
    float ws = wSand;
    vec4 sd = texture(uDetay, vec3(u1, 6.0));
    d = mix(d, sd * (d.a + 0.001) / max(sd.a, 0.001), 0.0);
    d.rgb = mix(d.rgb, sd.rgb * (d.r + d.g + d.b + 0.001) / max(sd.r + sd.g + sd.b, 0.001), ws * 0.8);
    // sub-pixel variation of the 10 m imagery: patchy brightness at 30-120 m scales (crop rows, scrub, soil)
    float pv = texture(uDetay, vec3(xz * 0.0087, 1.0)).g * 0.6 + texture(uDetay, vec3(xz * 0.0031 + 0.37, 3.0)).g * 0.4;
    alb *= mix(1.0, 0.78 + 0.5 * pv, dfade * (1.0 - wBuilt) * 0.9);
    float lum = max(dot(d.rgb, vec3(0.333)), 1e-3);
    vec3 detMod = d.rgb / max(lum, 1e-3) * 0.15 + 0.85;
    float lumMod = clamp(dot(d.rgb, vec3(0.333)) / max(d.a, 0.05), 0.55, 1.6);
    alb *= mix(vec3(1.0), detMod * lumMod, dfade * 0.85);
    vec3 T = normalize(cross(N, vec3(0.0, 0.0, 1.0)));
    vec3 Bt = cross(T, N);
    vec3 nd = normalize(vec3(dn.xy * 0.9, 1.0));
    Nd = normalize(mix(N, normalize(T * nd.x + Bt * nd.y + N * nd.z), dfade * 0.8));
  }
  // wet ground after rain
  alb *= 1.0 - 0.35 * uWet * (1.0 - o.b);
  // LODOS terrainFrag: su çizgisinde ıslak bant, güneşli sığ tabanda kostik
  float waterY = 0.0, wetK = 0.0;
  if (uSuKiyi > 0.5 && vWorld.y < 3.0 && vWorld.y > -25.0){
    waterY = texture(uDispW0, xz / uWaterL.x).y + texture(uDispW1, xz / uWaterL.y).y;
    wetK = 1.0 - smoothstep(waterY + 0.1, waterY + 1.4, vWorld.y);
    alb = mix(alb, alb * 0.5, wetK);
  }
  vec3 L = uSunDir;
  float NoL = max(dot(Nd, L), 0.0);
  vec2 suv = vec2(xz.x + uHALF, uHALF - xz.y) / (2.0 * uHALF);
  float shT = texture(uGolgeA, suv).r;
  float shC = bulutGolge(vRel, vWorld.y, L);
  float shN = csm(vRel, NoL);
  float sh = min(shT, shN) * shC;
  vec3 sunE = uSunColor * uSunIntensity;
  vec3 skyU = textureLod(uSky, vec3(0.0, 1.0, 0.0), uSkyMips).rgb;
  vec3 skyN = textureLod(uSky, Nd, uSkyMips).rgb;
  float ao = 1.0 - 0.35 * o.r - 0.15 * o.b;
  vec3 col = alb * (sunE * NoL * sh * INV_PI + (skyU * 0.55 + skyN * 0.8) * (0.5 + 0.5 * Nd.y) * ao);
  // moon and wet sheen
  col += alb * uMoonColor * uMoonIntensity * max(dot(Nd, uMoonDir), 0.0) * INV_PI;
  vec3 V = normalize(-vRel);
  vec3 H = normalize(V + L);
  col += sunE * sh * pow(max(dot(Nd, H), 0.0), 60.0) * (0.01 + 0.06 * uWet);
  col += sunE * sh * pow(max(dot(Nd, H), 0.0), 120.0) * 0.08 * wetK;
  if (uSuKiyi > 0.5 && vWorld.y < waterY && vWorld.y > -25.0){
    col += alb * sunE * max(L.y, 0.0) * caustic(xz, uTime) * exp(-(waterY - vWorld.y) * 0.18) * 0.35 * sh;
  }
  // night: city glow from built-up cover (lit windows, street lights seen from altitude)
  float city = o.b * uGeceIsik;
  if (city > 0.001){
    float sp = hash12(floor(xz / 9.0));
    float lamp = smoothstep(0.55, 0.95, sp) * (0.6 + 0.4 * sin(sp * 50.0 + uTime * 0.0));
    col += vec3(1.0, 0.62, 0.32) * city * (0.0025 + 0.03 * lamp) * smoothstep(0.15, 0.6, o.b);
  }
  col += alb * vec3(0.70, 0.78, 1.0) * uFlash * 1.2;
  col = aerial(col, vRel, vWorld.y);
  fragColor = vec4(col, 1.0);
}`;
/* terrain sun-shadow bake: march toward the sun over the height field (2048² over the world) */
S.araziGolgeFrag = `#version 300 es
uniform vec3 uSunDir;
out vec4 fragColor;
` + S.araziOrtak + `
void main(){
  vec2 uv = gl_FragCoord.xy / 2048.0;
  vec2 xz = vec2(uv.x * 2.0 * uHALF - uHALF, uHALF - uv.y * 2.0 * uHALF);
  float h0 = max(yer(xz).x, 0.0) + 1.0;
  vec3 L = uSunDir;
  if (L.y <= -0.02){ fragColor = vec4(0.0); return; }
  float sh = 1.0, t = 30.0;
  vec2 dir = normalize(L.xz + 1e-6);
  float tanE = L.y / max(length(L.xz), 1e-4);
  for (int i = 0; i < 56; i++){
    vec2 q = xz + dir * t;
    float h = yer(q).x;
    float rise = h - (h0 + t * tanE);
    sh = min(sh, clamp(1.0 - rise / (t * 0.02 + 2.0), 0.0, 1.0));
    if (sh <= 0.0 || h0 + t * tanE > 2200.0) break;
    t *= 1.12;
  }
  fragColor = vec4(sh, 0.0, 0.0, 1.0);
}`;

/* ---- resources ---- */
function araziKaynak() {
  const N = DUNYA.N;
  ARAZI.hTex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, ARAZI.hTex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16UI, N, N, 0, gl.RED_INTEGER, gl.UNSIGNED_SHORT, DUNYA.h);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.bindTexture(gl.TEXTURE_2D, null);
  // node grid (33 x 33 vertices)
  const G = ARAZI.GRID, V = G + 1;
  const pos = new Float32Array(V * V * 2);
  for (let j = 0; j < V; j++) { for (let i = 0; i < V; i++) { pos[(j * V + i) * 2] = i; pos[(j * V + i) * 2 + 1] = j; } }
  const idx = new Uint16Array(G * G * 6);
  let k = 0;
  for (let j = 0; j < G; j++) {
    for (let i = 0; i < G; i++) {
      const a = j * V + i, b = a + 1, c = a + V, d = c + 1;
      if ((i + j) & 1) { idx[k++] = a; idx[k++] = c; idx[k++] = b; idx[k++] = b; idx[k++] = c; idx[k++] = d; }
      else { idx[k++] = a; idx[k++] = c; idx[k++] = d; idx[k++] = a; idx[k++] = d; idx[k++] = b; }
    }
  }
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, pos, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  ARAZI.inst = new Float32Array(4 * 4096);
  ARAZI.instBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, ARAZI.instBuf); gl.bufferData(gl.ARRAY_BUFFER, ARAZI.inst.byteLength, gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(1, 1);
  const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  ARAZI.mesh = { vao: vao, count: idx.length };
  // min/max pyramid for culling (leaf = 80 m = 3 x 26.7 m cells)
  araziMinMax();
  ARAZI.golge = tex2D(2048, 2048, gl.R8, gl.RED, gl.UNSIGNED_BYTE, { filter: gl.LINEAR });
  ARAZI.golgeFbo = fbo(ARAZI.golge);
}
function araziMinMax() {
  const N = DUNYA.N, h = DUNYA.h;
  const L = 2048, mm = [];
  let mn = new Float32Array(L * L), mx = new Float32Array(L * L);
  for (let j = 0; j < L; j++) {
    for (let i = 0; i < L; i++) {
      let a = 1e9, b = -1e9;
      for (let jj = j * 3 - 1; jj <= j * 3 + 3; jj++) {
        const jc = jj < 0 ? 0 : (jj >= N ? N - 1 : jj);
        for (let ii = i * 3 - 1; ii <= i * 3 + 3; ii++) {
          const ic = ii < 0 ? 0 : (ii >= N ? N - 1 : ii);
          const v = h[jc * N + ic];
          if (v < a) { a = v; } if (v > b) { b = v; }
        }
      }
      mn[j * L + i] = a * 0.05 - 50 - 3; mx[j * L + i] = b * 0.05 - 50 + 3;
    }
  }
  mm.push([mn, mx, L]);
  let n = L;
  while (n > 1) {
    const m2 = n >> 1, a2 = new Float32Array(m2 * m2), b2 = new Float32Array(m2 * m2);
    for (let j = 0; j < m2; j++) {
      for (let i = 0; i < m2; i++) {
        const k = (j * 2) * n + i * 2;
        a2[j * m2 + i] = Math.min(mn[k], mn[k + 1], mn[k + n], mn[k + n + 1]);
        b2[j * m2 + i] = Math.max(mx[k], mx[k + 1], mx[k + n], mx[k + n + 1]);
      }
    }
    mn = a2; mx = b2; n = m2; mm.push([mn, mx, n]);
  }
  ARAZI.minmax = mm; // mm[lod] -> arrays for nodes of size S0 * 2^lod
}
/* CDLOD selection */
const _AR = { planes: new Float32Array(24) };
function araziSec(camPos, vp) {
  const S0 = ARAZI.S0, LV = ARAZI.LV, H = DUNYA.HALF;
  const range = [];
  const K = (SETTINGS.araziKalite || 1.0) * 2.0;
  for (let l = 0; l < LV; l++) { range.push(S0 * Math.pow(2, l) * K); }
  ARAZI.range = range;
  // frustum planes in camera-relative space from vp
  const m = vp, P = _AR.planes;
  const rows = [[m[3] + m[0], m[7] + m[4], m[11] + m[8], m[15] + m[12]], [m[3] - m[0], m[7] - m[4], m[11] - m[8], m[15] - m[12]],
    [m[3] + m[1], m[7] + m[5], m[11] + m[9], m[15] + m[13]], [m[3] - m[1], m[7] - m[5], m[11] - m[9], m[15] - m[13]]];
  let n = 0;
  const out = ARAZI.inst;
  const curveK = 1 / (2 * 6371000);
  function visible(x0, z0, s, lod, ix, iz) {
    const mm = ARAZI.minmax[lod];
    const hmin = mm[0][iz * mm[2] + ix], hmax = mm[1][iz * mm[2] + ix];
    // camera-relative box (with curvature drop at its near corner)
    const rx0 = x0 - camPos[0], rx1 = x0 + s - camPos[0], rz0 = z0 - camPos[2], rz1 = z0 + s - camPos[2];
    const nx = Math.max(0, Math.max(rx0, -rx1)), nz = Math.max(0, Math.max(rz0, -rz1));
    const drop = (nx * nx + nz * nz) * curveK;
    const fx = Math.max(Math.abs(rx0), Math.abs(rx1)), fz = Math.max(Math.abs(rz0), Math.abs(rz1));
    const dropF = (fx * fx + fz * fz) * curveK;
    const ry0 = hmin - camPos[1] - dropF, ry1 = hmax - camPos[1] - drop;
    for (let p = 0; p < 4; p++) {
      const r = rows[p];
      const px = r[0] >= 0 ? rx1 : rx0, py = r[1] >= 0 ? ry1 : ry0, pz = r[2] >= 0 ? rz1 : rz0;
      if (r[0] * px + r[1] * py + r[2] * pz + r[3] < 0) { return false; }
    }
    return true;
  }
  function dist2(x0, z0, s, lod, ix, iz) {
    const mm = ARAZI.minmax[lod];
    const hmin = mm[0][iz * mm[2] + ix], hmax = mm[1][iz * mm[2] + ix];
    const dx = Math.max(x0 - camPos[0], 0, camPos[0] - (x0 + s));
    const dz = Math.max(z0 - camPos[2], 0, camPos[2] - (z0 + s));
    const dy = Math.max(hmin - camPos[1], 0, camPos[1] - hmax);
    return dx * dx + dy * dy + dz * dz;
  }
  function sel(lod, ix, iz) {
    const s = S0 * Math.pow(2, lod);
    const x0 = -H + ix * s, z0 = H - (iz + 1) * s;   // iz counts from the north edge
    if (!visible(x0, z0, s, lod, ix, iz)) { return; }
    if (lod === 0 || dist2(x0, z0, s, lod, ix, iz) > range[lod - 1] * range[lod - 1]) {
      if (n < 4096) { out[n * 4] = x0; out[n * 4 + 1] = z0; out[n * 4 + 2] = s; out[n * 4 + 3] = lod; n++; }
      return;
    }
    sel(lod - 1, ix * 2, iz * 2); sel(lod - 1, ix * 2 + 1, iz * 2); sel(lod - 1, ix * 2, iz * 2 + 1); sel(lod - 1, ix * 2 + 1, iz * 2 + 1);
  }
  sel(LV - 1, 0, 0);
  ARAZI.nodes = n;
  gl.bindBuffer(gl.ARRAY_BUFFER, ARAZI.instBuf);
  gl.bufferSubData(gl.ARRAY_BUFFER, 0, out.subarray(0, n * 4));
  gl.bindBuffer(gl.ARRAY_BUFFER, null);
}
function araziGolgePisir(force) {
  const s = GOK.sun, o = ARAZI.golgeSun;
  if (!force && Math.abs(s[0] - o[0]) + Math.abs(s[1] - o[1]) + Math.abs(s[2] - o[2]) < 0.006) { return; }
  ARAZI.golgeSun = [s[0], s[1], s[2]];
  bindTarget(ARAZI.golgeFbo, 2048, 2048);
  gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
  const p = PROG.araziGolge.use();
  araziHBagla(p);
  p.v3a('uSunDir', s);
  drawQuad();
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
}
function araziHBagla(p) {
  p.tex('uH', ARAZI.hTex).f('uHN', DUNYA.N).f('uHCS', DUNYA.CS).f('uHALF', DUNYA.HALF);
  return p;
}
function araziCiz(vpRel, golge) {
  if (LD.dunyaDisi()) { return; }
  araziSec(cam.pos, vpRel);
  if (!ARAZI.nodes) { return; }
  const p = PROG.arazi.use();
  araziHBagla(p);
  const rg = new Float32Array(48);
  for (let l = 0; l < ARAZI.LV; l++) { const r = ARAZI.range[l]; rg[l * 4] = r * 0.62; rg[l * 4 + 1] = r * 0.98; }
  p.m4('uViewProj', vpRel).v3a('uCam', cam.pos).v4v('uRange', rg).f('uFC', cam.fc).f('uFarLog', Math.log2(cam.far + 1));
  gokUniforms(p);
  bulutBagla(p);
  havaPerspektifBagla(p);
  VT.bagla(p);
  p.tex('uGolgeA', ARAZI.golge).tex('uSky', RES.sky.tex, gl.TEXTURE_CUBE_MAP).f('uSkyMips', RES.sky.mips)
   .v3a('uSunColor', GOK.sunCol).v3a('uMoonColor', GOK.moonCol).v3a('uCam', cam.pos).f('uTime', state.time)
   .f('uAlbedoK', 0.3).f('uDbg', window.EGE_DBG || 0)
   .tex('uDispW0', RES.cascades[0].disp).tex('uDispW1', (RES.cascades[1] || RES.cascades[0]).disp)
   .v2('uWaterL', RES.cascades[0].L, (RES.cascades[1] || RES.cascades[0]).L).f('uSuKiyi', 1).f('uWet', HAVA.islak).f('uFlash', HAVA.flash).f('uGeceIsik', smoothstep(0.05, -0.12, GOK.sun[1]));
  golge.bagla(p);
  gl.bindVertexArray(ARAZI.mesh.vao);
  gl.drawElementsInstanced(gl.TRIANGLES, ARAZI.mesh.count, gl.UNSIGNED_SHORT, 0, ARAZI.nodes);
  gl.bindVertexArray(null);
}
function havaPerspektifBagla(p) {
  p.f('uCamAlt', cam.pos[1]).f('uHazeK', HAVA.pus).f('uFogK', HAVA.sis).v3a('uFogCol', HAVA.sisRenk);
  return p;
}

/* ---- virtual texture (satellite albedo) ---- */
const VT = {
  SLOT: 192, BRD: 4, TS: 264, tex: null, page: null, pageData: null, genel: null, ortu: null, detay: null, detayN: null,
  slots: [], free: [], map: new Map(), pending: new Set(), uploads: [], tick: 0,
  init() {
    this.tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.tex);
    // Sentinel-2 TCI is (close to) linear in reflectance, not sRGB: store and filter it as linear
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 3, gl.RGBA8, this.TS, this.TS, this.SLOT);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAX_LEVEL, 2);
    { const ext = gl.getExtension('EXT_texture_filter_anisotropic'); if (ext) { gl.texParameterf(gl.TEXTURE_2D_ARRAY, ext.TEXTURE_MAX_ANISOTROPY_EXT, 8); } }
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
    for (let i = this.SLOT - 1; i >= 0; i--) { this.free.push(i); }
    this.pageData = new Uint16Array(64 * 112);
    this.page = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.page);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16UI, 64, 112, 0, gl.RED_INTEGER, gl.UNSIGNED_SHORT, this.pageData);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.bindTexture(gl.TEXTURE_2D, null);
  },
  pageRow(lv, tx, ty) { return lv === 0 ? ty * 64 + tx : (lv === 1 ? (64 + ty) * 64 + tx : (96 + ty) * 64 + tx); },
  key(lv, tx, ty) { return lv === 0 ? tx + '_' + ty : lv + '_' + tx + '_' + ty; },
  bytesOf(lv, tx, ty) { return lv === 0 ? veriParca('uydu0', tx + '_' + ty) : veriParca('uydu12', lv + '_' + tx + '_' + ty); },
  update(camPos) {
    // wanted tiles: radius grows with altitude
    const alt = Math.max(camPos[1], 50);
    const want = [];
    const H = DUNYA.HALF;
    const rads = [5000 + alt * 2.2, 11000 + alt * 3, 26000 + alt * 4];
    for (let lv = 0; lv < 3; lv++) {
      const n = 64 >> lv, span = 2 * H / n;
      const cx = (camPos[0] + H) / span, cz = (H - camPos[2]) / span, r = rads[lv] / span;
      for (let ty = Math.max(0, Math.floor(cz - r)); ty <= Math.min(n - 1, Math.floor(cz + r)); ty++) {
        for (let tx = Math.max(0, Math.floor(cx - r)); tx <= Math.min(n - 1, Math.floor(cx + r)); tx++) {
          const dx = tx + 0.5 - cx, dz = ty + 0.5 - cz, d = Math.hypot(dx, dz);
          if (d > r + 0.75) { continue; }
          want.push([lv, tx, ty, d + lv * 0.3]);
        }
      }
    }
    want.sort((a, b) => a[3] - b[3]);
    this.tick++;
    const keep = new Set();
    for (const w of want) {
      const k = w[0] + ':' + w[1] + ':' + w[2];
      keep.add(k);
      const e = this.map.get(k);
      if (e) { e.t = this.tick; continue; }
      if (this.pending.has(k) || this.pending.size > 6) { continue; }
      const b = this.bytesOf(w[0], w[1], w[2]);
      if (!b) { this.map.set(k, { slot: -1, t: this.tick }); continue; }
      this.pending.add(k);
      resimCoz(b).then(async (bmp) => {
        const o = { premultiplyAlpha: 'none', colorSpaceConversion: 'none', resizeQuality: 'high' };
        const b1 = await createImageBitmap(bmp, Object.assign({ resizeWidth: this.TS >> 1, resizeHeight: this.TS >> 1 }, o));
        const b2 = await createImageBitmap(bmp, Object.assign({ resizeWidth: this.TS >> 2, resizeHeight: this.TS >> 2 }, o));
        this.uploads.push([k, w, bmp, b1, b2]);
      }).catch(() => { this.pending.delete(k); });
    }
    // uploads (a few per frame)
    let up = 0;
    while (this.uploads.length && up < 4) {
      const [k, w, bmp, b1, b2] = this.uploads.shift();
      this.pending.delete(k);
      let slot = this.free.pop();
      if (slot === undefined) {
        // evict least recently wanted
        let worst = null, wt = Infinity;
        for (const [kk, e] of this.map) { if (e.slot >= 0 && e.t < wt && !keep.has(kk)) { wt = e.t; worst = kk; } }
        if (!worst) { bmp.close(); b1.close(); b2.close(); continue; }
        const e = this.map.get(worst); slot = e.slot; this.map.delete(worst);
        const p = worst.split(':').map(Number); this.pageData[this.pageRow(p[0], p[1], p[2])] = 0;
      }
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.tex);
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, slot, this.TS, this.TS, 1, gl.RGBA, gl.UNSIGNED_BYTE, bmp);
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 1, 0, 0, slot, this.TS >> 1, this.TS >> 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, b1);
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 2, 0, 0, slot, this.TS >> 2, this.TS >> 2, 1, gl.RGBA, gl.UNSIGNED_BYTE, b2);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
      bmp.close(); b1.close(); b2.close();
      this.map.set(k, { slot: slot, t: this.tick });
      this.pageData[this.pageRow(w[0], w[1], w[2])] = slot + 1;
      up++;
    }
    if (up) {
      gl.bindTexture(gl.TEXTURE_2D, this.page);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 64, 112, gl.RED_INTEGER, gl.UNSIGNED_SHORT, this.pageData);
      gl.bindTexture(gl.TEXTURE_2D, null);
    }
  },
  bagla(p) {
    p.tex('uVT', this.tex, gl.TEXTURE_2D_ARRAY).tex('uPage', this.page).tex('uGenel', this.genel).tex('uOrtu', this.ortu)
     .tex('uDetay', this.detay, gl.TEXTURE_2D_ARRAY).tex('uDetayN', this.detayN, gl.TEXTURE_2D_ARRAY).f('uHALF', DUNYA.HALF);
  },
};
