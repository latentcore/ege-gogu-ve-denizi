/* ============================ BULUT ============================
   İçinden uçulabilen hacimli bulutlar. Dünya eğriliğine oturan iki küre kabuğu arasında (taban ve
   tepe irtifası hava durumundan), hava haritası (kaplama), 128³ Perlin-Worley taban gürültüsü ve
   32³ Worley ayrıntı aşındırması. Her piksel ışını sahnenin derinliğinde durur (dağın arkasındaki
   bulut çizilmez); güneşe doğru 6 adımlık ışık yürüyüşü, Beer + toz (powder) + 3 oktav çoklu saçılma,
   çift loblu faz, gökten ortam ışığı, ay ışığı. Yarım (ya da çeyrek) çözünürlükte, her kare titreşimli;
   zamansal yumuşatma (TAA) gürültüyü toplar. Hava haritası CPU'da da üretilir: güneşin bulut
   arkasında kalması ve bulut gölgesi aynı alandan hesaplanır. */
const BULUT = {
  kaplama: 0.35, taban: 1400, tepe: 3200, yogunluk: 1.0, tip: 0, off: [0, 0], olcek: 1 / 36000, gunesGorunur: 1,
  harita: null, haritaCPU: null, N: 512, tex3: null, det3: null, on: true,
};
/* ---- CPU tileable noise for the weather map ---- */
function _hash2(ix, iy, s) { let h = (ix * 374761393 + iy * 668265263 + s * 2147483647) | 0; h = (h ^ (h >>> 13)) * 1274126177 | 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function _pval(x, y, P, s) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const w = (a) => ((a % P) + P) % P;
  const a = _hash2(w(ix), w(iy), s), b = _hash2(w(ix + 1), w(iy), s), c = _hash2(w(ix), w(iy + 1), s), d = _hash2(w(ix + 1), w(iy + 1), s);
  return (a * (1 - ux) + b * ux) * (1 - uy) + (c * (1 - ux) + d * ux) * uy;
}
function _worley2(x, y, P, s) {
  const ix = Math.floor(x), iy = Math.floor(y);
  let m = 9;
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const cx = ix + i, cy = iy + j, wx = ((cx % P) + P) % P, wy = ((cy % P) + P) % P;
      const px = cx + _hash2(wx, wy, s), py = cy + _hash2(wx, wy, s + 7);
      m = Math.min(m, Math.hypot(px - x, py - y));
    }
  }
  return Math.min(m, 1);
}
function bulutHaritaUret(seed) {
  const N = BULUT.N, out = new Uint8Array(N * N * 4), cpu = new Float32Array(N * N);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const u = x / N, v = y / N;
      let f = 0, a = 0.5, P = 4;
      for (let o = 0; o < 6; o++) { f += a * _pval(u * P, v * P, P, seed + o); a *= 0.5; P *= 2; }
      const w = 1 - (_worley2(u * 6, v * 6, 6, seed + 31) * 0.6 + _worley2(u * 14, v * 14, 14, seed + 37) * 0.4);
      const cov = Math.min(1, Math.max(0, f * 0.75 + w * 0.55 - 0.18));
      const typ = _pval(u * 3, v * 3, 3, seed + 99);
      cpu[y * N + x] = cov;
      out[(y * N + x) * 4 + 1] = typ * 255; out[(y * N + x) * 4 + 2] = 0; out[(y * N + x) * 4 + 3] = 255;
    }
  }
  // histogram equalisation: the raw field sits in ~0.33..0.70; spread it to a uniform 0..1 so that
  // "coverage c" really means "fraction c of the sky has cloud"
  const sorted = Float32Array.from(cpu).sort();
  const rank = (v) => { let lo = 0, hi = sorted.length; while (lo < hi) { const m = (lo + hi) >> 1; if (sorted[m] < v) { lo = m + 1; } else { hi = m; } } return lo / sorted.length; };
  for (let i = 0; i < N * N; i++) { const r = rank(cpu[i]); cpu[i] = r; out[i * 4] = Math.round(r * 255); }
  BULUT.haritaCPU = cpu;
  if (BULUT.harita) { gl.deleteTexture(BULUT.harita); }
  BULUT.harita = tex2D(N, N, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, { data: out, filter: gl.LINEAR, wrap: gl.REPEAT, mips: true });
}
function bulutKaplamaCPU(x, z) {
  const N = BULUT.N, s = BULUT.olcek;
  let u = ((x + BULUT.off[0]) * s) % 1, v = ((z + BULUT.off[1]) * s) % 1;
  if (u < 0) { u += 1; } if (v < 0) { v += 1; }
  const fx = u * N - 0.5, fy = v * N - 0.5, ix = Math.floor(fx), iy = Math.floor(fy), tx = fx - ix, ty = fy - iy;
  const g = (i, j) => BULUT.haritaCPU[(((j % N) + N) % N) * N + (((i % N) + N) % N)];
  return (g(ix, iy) * (1 - tx) + g(ix + 1, iy) * tx) * (1 - ty) + (g(ix, iy + 1) * (1 - tx) + g(ix + 1, iy + 1) * tx) * ty;
}
function bulutKolon(x, z) { // 0..1 column density of the layer above (x, z)
  // same curve as kaplamaW() in the shader
  const c = bulutKaplamaCPU(x, z), k = BULUT.kaplama;
  if (k < 0.005) { return 0; }
  return smoothstep(1 - k, Math.min(1 - k + 0.22, 1), c);
}
/* transmittance from the camera toward the sun through the layer (directional light dimming) */
function bulutGunesGecirgen(px, py, pz, L) {
  if (!BULUT.on || BULUT.kaplama < 0.01 || L[1] <= 0.02) { return 1; }
  const mid = (BULUT.taban + BULUT.tepe) * 0.5;
  if (py > BULUT.tepe) { return 1; }
  const t = (mid - py) / L[1];
  const d = bulutKolon(px + L[0] * t, pz + L[2] * t);
  const thick = (BULUT.tepe - Math.max(py, BULUT.taban)) / (BULUT.tepe - BULUT.taban);
  return Math.exp(-d * 6.0 * BULUT.yogunluk * Math.max(thick, 0.15));
}

/* ---- 3D noise bake (GPU) ---- */
S.gurultu3Frag = `#version 300 es
uniform float uZ, uN;
uniform int uMod;
out vec4 fragColor;
vec3 h33(vec3 p){ p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
float worley(vec3 p, float P){
  vec3 i = floor(p), f = fract(p);
  float m = 9.0;
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++){
    vec3 o = vec3(float(x), float(y), float(z));
    vec3 c = mod(i + o, P);
    vec3 r = o + h33(c) - f;
    m = min(m, dot(r, r));
  }
  return 1.0 - sqrt(m);
}
vec3 grad3(vec3 c){ vec3 h = h33(c * 1.37 + 11.0) * 2.0 - 1.0; return normalize(h + 1e-4); }
float perlin(vec3 p, float P){
  vec3 i = floor(p), f = fract(p);
  vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float n000 = dot(grad3(mod(i, P)), f), n100 = dot(grad3(mod(i + vec3(1,0,0), P)), f - vec3(1,0,0));
  float n010 = dot(grad3(mod(i + vec3(0,1,0), P)), f - vec3(0,1,0)), n110 = dot(grad3(mod(i + vec3(1,1,0), P)), f - vec3(1,1,0));
  float n001 = dot(grad3(mod(i + vec3(0,0,1), P)), f - vec3(0,0,1)), n101 = dot(grad3(mod(i + vec3(1,0,1), P)), f - vec3(1,0,1));
  float n011 = dot(grad3(mod(i + vec3(0,1,1), P)), f - vec3(0,1,1)), n111 = dot(grad3(mod(i + vec3(1,1,1), P)), f - vec3(1,1,1));
  return mix(mix(mix(n000, n100, u.x), mix(n010, n110, u.x), u.y), mix(mix(n001, n101, u.x), mix(n011, n111, u.x), u.y), u.z) * 0.5 + 0.5;
}
float remap(float v, float a, float b, float c, float d){ return c + (v - a) / (b - a) * (d - c); }
void main(){
  vec3 p = vec3(gl_FragCoord.xy, uZ + 0.5) / uN;
  if (uMod == 0){
    float pf = 0.0, a = 0.5, P = 4.0;
    for (int o = 0; o < 5; o++){ pf += a * perlin(p * P, P); a *= 0.5; P *= 2.0; }
    float w1 = worley(p * 4.0, 4.0) * 0.625 + worley(p * 8.0, 8.0) * 0.25 + worley(p * 16.0, 16.0) * 0.125;
    float pw = clamp(remap(pf, w1 - 1.0, 1.0, 0.0, 1.0), 0.0, 1.0);
    float g = worley(p * 8.0, 8.0) * 0.625 + worley(p * 16.0, 16.0) * 0.25 + worley(p * 32.0, 32.0) * 0.125;
    float b = worley(p * 16.0, 16.0) * 0.625 + worley(p * 32.0, 32.0) * 0.25 + worley(p * 64.0, 64.0) * 0.125;
    fragColor = vec4(pw, g, b, 1.0);
  } else {
    float a = worley(p * 2.0, 2.0) * 0.625 + worley(p * 4.0, 4.0) * 0.25 + worley(p * 8.0, 8.0) * 0.125;
    float b = worley(p * 4.0, 4.0) * 0.625 + worley(p * 8.0, 8.0) * 0.25 + worley(p * 16.0, 16.0) * 0.125;
    fragColor = vec4(a, b, 0.0, 1.0);
  }
}`;
function tex3D(n, internal, format, type) {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_3D, t);
  gl.texImage3D(gl.TEXTURE_3D, 0, internal, n, n, n, 0, format, type, null);
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) { gl.texParameteri(gl.TEXTURE_3D, w, gl.REPEAT); }
  gl.bindTexture(gl.TEXTURE_3D, null);
  return t;
}
function bulutGurultuUret() {
  const make = (n, mod) => {
    const t = tex3D(n, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE);
    const f = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    const p = PROG.gurultu3.use();
    p.f('uN', n).i('uMod', mod);
    gl.viewport(0, 0, n, n);
    for (let z = 0; z < n; z++) {
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, t, 0, z);
      gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
      p.f('uZ', z);
      drawQuad();
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(f);
    gl.bindTexture(gl.TEXTURE_3D, t); gl.generateMipmap(gl.TEXTURE_3D); gl.bindTexture(gl.TEXTURE_3D, null);
    return t;
  };
  BULUT.tex3 = make(128, 0);
  BULUT.det3 = make(32, 1);
}

/* ---- ray march ---- */
S.bulutOrtak = `
uniform sampler2D uBulutHarita;
uniform highp sampler3D uGur3, uDet3;
uniform vec4 uBulutP;     // coverage, base, top, density
uniform vec4 uBulutQ;     // map scale, type, time, on
uniform vec2 uBulutOff;   // wind drift + camera world xz
float remapC(float v, float a, float b, float c, float d){ return c + (v - a) / max(b - a, 1e-4) * (d - c); }
float hGrad(float h, float typ){
  float cum = smoothstep(0.0, 0.12, h) * (1.0 - smoothstep(0.55, 1.0, h));
  float str = smoothstep(0.0, 0.08, h) * (1.0 - smoothstep(0.18, 0.32, h));
  return mix(cum, str, typ);
}
float bulutHaritaAt(vec2 w){ return textureLod(uBulutHarita, (w + uBulutOff) * uBulutQ.x, 0.0).r; }
// equalised map: a fraction uBulutP.x of the sky is cloudy, reaching full weight within 0.22 of rank
float kaplamaW(float cov){ float c = uBulutP.x; return smoothstep(1.0 - c, min(1.0 - c + 0.22, 1.0), cov) * step(0.005, c); }
// w: world xz (camera-relative + camera xz in uBulutOff), h: 0..1 in layer
float bulutYog(vec3 rel, float alt, bool detail){
  float h = (alt - uBulutP.y) / (uBulutP.z - uBulutP.y);
  if (h <= 0.0 || h >= 1.0) return 0.0;
  vec2 wxz = rel.xz;
  float cov = bulutHaritaAt(wxz);
  float wc = kaplamaW(cov);
  if (wc <= 0.001) return 0.0;
  vec3 wp = vec3(wxz.x + uBulutOff.x, alt, wxz.y + uBulutOff.y);
  vec4 n = textureLod(uGur3, wp * (1.0 / 3600.0) + vec3(uBulutQ.z * 0.004, 0.0, 0.0), 0.0);
  float lowF = n.g * 0.625 + n.b * 0.25 + n.a * 0.125;
  float base = clamp(remapC(n.r, -(1.0 - lowF), 1.0, 0.0, 1.0), 0.0, 1.0);
  base *= hGrad(h, uBulutQ.y);
  // domed cumulus: a cell rises in proportion to its coverage, so cores reach the top and edges stay low
  float dome = 1.0 - smoothstep(0.55, 1.0, h / max(mix(wc, 1.0, uBulutQ.y * 0.7), 0.06));
  base *= dome;
  float d = clamp(remapC(base, 1.0 - wc, 1.0, 0.0, 1.0), 0.0, 1.0) * wc;
  if (detail && d > 0.0){
    vec4 dn = textureLod(uDet3, wp * (1.0 / 520.0) + vec3(0.0, -uBulutQ.z * 0.01, 0.0), 0.0);
    float df = dn.r * 0.7 + dn.g * 0.3;
    float mod = mix(df, 1.0 - df, clamp(h * 6.0, 0.0, 1.0));
    d = clamp(remapC(d, mod * 0.45, 1.0, 0.0, 1.0), 0.0, 1.0);
  }
  return d * uBulutP.w;
}
// cloud shadow for a lit surface at world-relative position rel (alt = absolute altitude)
float bulutGolge(vec3 rel, float alt, vec3 L){
  if (uBulutQ.w < 0.5 || L.y < 0.02 || alt > uBulutP.z) return 1.0;
  float mid = 0.5 * (uBulutP.y + uBulutP.z);
  float t = (mid - alt) / L.y;
  vec2 q = rel.xz + L.xz * t;
  float wc = kaplamaW(bulutHaritaAt(q));
  return exp(-wc * 2.6 * uBulutP.w);
}
`;
S.bulutFrag = `#version 300 es
uniform mat4 uInvViewProj;
uniform sampler2D uDepth;
uniform float uCamAlt, uFrame, uSteps;
uniform vec2 uRes;
in vec2 vUV;
out vec4 fragColor;
` + S.skyCommon + S.logDepth + S.bulutOrtak + `
vec2 sphHit(vec3 ro, vec3 rd, float R){
  float b = dot(ro, rd), c = dot(ro, ro) - R * R, d = b * b - c;
  if (d < 0.0) return vec2(-1.0);
  float s = sqrt(d); return vec2(-b - s, -b + s);
}
float HG(float c, float g){ float g2 = g * g; return (1.0 - g2) / (4.0 * PI * pow(max(1.0 + g2 - 2.0 * g * c, 1e-4), 1.5)); }
void main(){
  if (uBulutQ.w < 0.5 || uBulutP.x < 0.005){ fragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
  vec4 w = uInvViewProj * vec4(vUV * 2.0 - 1.0, 1.0, 1.0);
  vec3 rd = normalize(w.xyz / w.w);
  float Re = 6371000.0;
  vec3 ro = vec3(0.0, Re + uCamAlt, 0.0);      // earth centre at origin, camera above it
  vec2 hin = sphHit(ro, rd, Re + uBulutP.y), hout = sphHit(ro, rd, Re + uBulutP.z);
  float t0, t1;
  if (uCamAlt < uBulutP.y){ t0 = hin.y; t1 = hout.y; if (rd.y < -0.05) { fragColor = vec4(0.0, 0.0, 0.0, 1.0); return; } }
  else if (uCamAlt < uBulutP.z){ t0 = 0.0; t1 = (hin.x > 0.0) ? hin.x : hout.y; }
  else { if (hout.x < 0.0) { fragColor = vec4(0.0, 0.0, 0.0, 1.0); return; } t0 = hout.x; t1 = (hin.x > 0.0) ? hin.x : hout.y; }
  // stop at the scene (terrain, aircraft, buildings)
  float dz = textureLod(uDepth, vUV, 0.0).r;
  if (dz < 0.99999){
    vec4 fw = uInvViewProj * vec4(0.0, 0.0, 1.0, 1.0);
    vec3 fwd = normalize(fw.xyz / fw.w);
    float sceneT = linFromLog(dz) / max(dot(rd, fwd), 0.05);
    t1 = min(t1, sceneT);
  }
  t1 = min(t1, t0 + 60000.0);
  if (t1 <= t0 || t0 > 120000.0){ fragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
  float steps = uSteps;
  float dt = (t1 - t0) / steps;
  float jit = fract(ign(gl_FragCoord.xy + vec2(uFrame * 5.588, uFrame * 1.31)) + uFrame * 0.618);
  float t = t0 + dt * jit;
  vec3 L = uSunDir;
  float cs = dot(rd, L);
  float ph = mix(HG(cs, 0.8), HG(cs, -0.3), 0.3);
  vec3 sunC = sunIllum();
  vec3 ambTop = skyAll(vec3(0.0, 1.0, 0.0)), ambHor = skyAll(normalize(vec3(rd.x, 0.05, rd.z)));
  vec3 moonC = sampleTrans(camR(), max(uMoonDir.y, 0.0)) * uMoonIntensity * vec3(0.86, 0.94, 1.18) * smoothstep(-0.02, 0.05, uMoonDir.y);
  float moonPh = HG(dot(rd, uMoonDir), 0.6);
  vec3 acc = vec3(0.0);
  float T = 1.0;
  float sigma = 0.035;  // extinction per metre at density 1
  int N = int(steps);
  for (int i = 0; i < 128; i++){
    if (i >= N || T < 0.01) break;
    vec3 rel = rd * t;
    vec3 p = ro + rel;
    float alt = length(p) - Re;
    float d = bulutYog(rel, alt, true);
    if (d > 0.002){
      float od = 0.0, s = 40.0;
      vec3 lp = rel;
      for (int k = 0; k < 6; k++){
        lp += L * s;
        vec3 pl = ro + lp;
        od += bulutYog(lp, length(pl) - Re, k < 2) * s;
        s *= 1.85;
      }
      float h01 = clamp((alt - uBulutP.y) / (uBulutP.z - uBulutP.y), 0.0, 1.0);
      vec3 amb = mix(ambHor * 0.5, ambTop, h01) * (0.35 + 0.65 * h01);
      vec3 S = vec3(0.0);
      float a = 1.0, b = 1.0, c = 1.0;
      for (int o = 0; o < 3; o++){
        float pho = mix(HG(cs, 0.8 * c), HG(cs, -0.3 * c), 0.3);
        S += sunC * a * exp(-od * sigma * b) * pho;
        a *= 0.5; b *= 0.5; c *= 0.5;
      }
      float powder = 1.0 - exp(-d * sigma * 2.0 * 60.0);
      S *= mix(1.0, powder * 1.6, 0.4);
      S += amb * 0.3 + moonC * moonPh * exp(-od * sigma);
      float ext = d * sigma;
      float tr = exp(-ext * dt);
      acc += T * S * (1.0 - tr);
      T *= tr;
    }
    t += dt;
  }
  // aerial perspective on the cloud colour
  float hz = 1.0 - exp(-t0 * 0.000022 * (0.6 + 0.4 * uHaze));
  vec3 hzc = skyAll(normalize(vec3(rd.x, max(rd.y, 0.02), rd.z)));
  acc = mix(acc, hzc * (1.0 - T), hz);
  fragColor = vec4(acc, T);
}`;
S.bulutBirlestirFrag = `#version 300 es
uniform sampler2D uSrc, uBulut;
in vec2 vUV;
out vec4 fragColor;
void main(){
  vec4 c = texture(uBulut, vUV);
  vec3 s = texture(uSrc, vUV).rgb;
  fragColor = vec4(s * c.a + c.rgb, 1.0);
}`;
function bulutBagla(p) {
  p.tex('uBulutHarita', BULUT.harita).tex('uGur3', BULUT.tex3, gl.TEXTURE_3D).tex('uDet3', BULUT.det3, gl.TEXTURE_3D)
   .v4('uBulutP', BULUT.kaplama, BULUT.taban, BULUT.tepe, BULUT.yogunluk)
   .v4('uBulutQ', BULUT.olcek, BULUT.tip, state.time, BULUT.on ? 1 : 0)
   .v2('uBulutOff', cam.pos[0] + BULUT.off[0], cam.pos[2] + BULUT.off[1]);
  return p;
}
BULUT.envBagla = function (p) {
  p.tex('uBulutHarita', BULUT.harita || RES.dummy).v4('uBulutP', BULUT.kaplama, BULUT.taban, BULUT.olcek, BULUT.on && BULUT.harita ? 1 : 0)
   .v2('uBulutOff', cam.pos[0] + BULUT.off[0], cam.pos[2] + BULUT.off[1]);
};
function bulutCiz(scr) {
  if (!BULUT.harita || !BULUT.on) { return false; }
  bindTarget(scr.fboBulut, scr.bulut._w, scr.bulut._h);
  gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
  const p = PROG.bulut.use();
  gokUniforms(p);
  bulutBagla(p);
  p.m4('uInvViewProj', cam.invViewProj).tex('uDepth', scr.depthRead).f('uCamAlt', cam.pos[1]).f('uFrame', frameIndex % 64)
   .f('uSteps', tier().bulutAdim).v2('uRes', scr.bulut._w, scr.bulut._h).f('uFarLog', Math.log2(cam.far + 1));
  drawQuad();
  return true;
}
function bulutGuncelle(dt) {
  const w = HAVA.ruzgarYukseklikte(BULUT.taban);
  BULUT.off[0] -= w[0] * dt; BULUT.off[1] -= w[2] * dt;
  BULUT.gunesGorunur += (bulutGunesGecirgen(cam.pos[0], cam.pos[1], cam.pos[2], GOK.sun) - BULUT.gunesGorunur) * Math.min(1, dt * 2);
}
