/* ============================ ÇİZİM ============================
   Kare sırası: atmosfer LUT'ları -> gök küpü (yüz yüz) -> arazi gölgesi (güneş oynarsa) ->
   FFT okyanus -> yakın gölge haritası -> sahne (gök, arazi, pistler, binalar, ağaçlar, uçak) ->
   deniz (kırılma + SSR) -> ışıklar -> bulut (yarım çözünürlük, sahne derinliğinde durur) ->
   zamansal yumuşatma (kamera ve uçağın kendi hareketiyle geri izdüşüm) -> göz uyumu -> parıltı ->
   AgX ton eşleme, yağmur, vinyet. Dinamik çözünürlük GPU süresine göre ölçeği ayarlar. */
const TIERS = [
  { name: 'DÜŞÜK', fftN: 64, cascades: 2, ringsR: 120, ringsA: 240, dpr: 0.75, ssr: 0, ssrStride: 0, bloomMips: 4, taa: false, skyCube: 96, bulutAdim: 28, bulutDiv: 4, araziK: 0.8, golge: 1024 },
  { name: 'ORTA', fftN: 128, cascades: 2, ringsR: 150, ringsA: 300, dpr: 1.0, ssr: 12, ssrStride: 2.2, bloomMips: 5, taa: false, skyCube: 128, bulutAdim: 36, bulutDiv: 4, araziK: 1.0, golge: 2048 },
  { name: 'YÜKSEK', fftN: 256, cascades: 4, ringsR: 180, ringsA: 360, dpr: 1.5, ssr: 24, ssrStride: 1.6, bloomMips: 5, taa: true, skyCube: 128, bulutAdim: 44, bulutDiv: 2, araziK: 1.2, golge: 2048 },
  { name: 'ULTRA', fftN: 256, cascades: 4, ringsR: 230, ringsA: 460, dpr: 2.0, ssr: 40, ssrStride: 1.15, bloomMips: 5, taa: true, skyCube: 192, bulutAdim: 60, bulutDiv: 2, araziK: 1.5, golge: 2048 },
];
TIERS.forEach((t, i) => { t.foamRes = i >= 3 ? 1024 : 512; });
const state = {
  windSpeed: 4, bearing: 120, fetchKm: 60, swellHs: 0.4, swellLength: 90, swellBearing: 160, swellSpread: 48,
  amp: 1.0, chop: 1.1, tod: 13.5, turbidity: 1.8, year: 2026, month: 6, day: 21, lat: 38.4, lon: 27.0, tz: 3,
  tier: 2, autoTier: false, time: 0, sea: null, running: false, timeScale: 0,
  sound: true, sails: true, weather: true, foamBias: 0,
};
const cam = {
  pos: [0, 100, 0], fwd: [0, 0, 1], right: [1, 0, 0], near: 0.3, far: 400000, fovNow: 55 * DEG, aspect: 16 / 9, fc: 0.1,
  view: M4.create(), viewAbs: M4.create(), proj: M4.create(), viewProjRel: M4.create(), invViewProj: M4.create(), invViewProjRot: M4.create(),
  vpNJ: M4.create(), prevVpNJ: M4.create(), prevPos: [0, 0, 0], invVpNJ: M4.create(),
  mode: 0, under: false, yaw: 2.35, pitch: 0.11, dist: 34, target: [0, 3.2, 0], motion: 0, lastDrag: -99, deckYaw: 0, deckPitch: -0.04, speedK: 0,
};
const RES = { cascades: [], screen: null, sky: null, ready: false };
const PROG = {};
const SETTINGS = { araziKalite: 1.2 };
const DRS = { scale: 1.0, min: 0.6, t: 0, hold: 0 };
let frameIndex = 0;
function tier() { return TIERS[clamp(state.tier, 0, 3)]; }
function defines() {
  const t = tier();
  return '#define CASCADES ' + t.cascades + '\n#define SSR_ON ' + (t.ssr > 0 ? 1 : 0) + '\n#define BLOOM_ON 1\n#define SHAFTS_ON 0\n';
}
/* my TAA: camera-relative world, log depth, aircraft id in alpha */
S.taaFrag = `#version 300 es
uniform sampler2D uCurrent, uHistory, uDepth;
uniform mat4 uInvVP, uPrevVP;
uniform mat4 uDelta[5];
uniform vec3 uCamDelta, uFwd;
uniform vec2 uResolution, uJitter;
uniform float uBlend, uReset, uFarLog;
in vec2 vUV;
out vec4 fragColor;
vec3 rgb2ycocg(vec3 c){ return vec3(0.25*c.r+0.5*c.g+0.25*c.b, 0.5*c.r-0.5*c.b, -0.25*c.r+0.5*c.g-0.25*c.b); }
vec3 ycocg2rgb(vec3 c){ return vec3(c.x+c.y-c.z, c.x+c.z, c.x-c.y-c.z); }
// NaN/Inf killer (bit test: survives fast-math compilers that drop isnan); one bad pixel must not poison history
bool bozuk(float v){ return (floatBitsToUint(v) & 0x7f800000u) == 0x7f800000u; }
vec3 temiz(vec3 c){ return (bozuk(c.x) || bozuk(c.y) || bozuk(c.z)) ? vec3(0.0) : clamp(c, vec3(0.0), vec3(65000.0)); }
void main(){
  vec2 texel = 1.0 / uResolution;
  vec4 cur4 = texture(uCurrent, vUV);
  vec3 curr = temiz(cur4.rgb);
  float d = texture(uDepth, vUV).r;
  vec2 uvU = vUV - uJitter * 0.5;
  vec4 w = uInvVP * vec4(uvU * 2.0 - 1.0, 1.0, 1.0);
  vec3 dir = normalize(w.xyz / w.w);
  float dist = d >= 0.99999 ? 1e7 : (exp2(d * uFarLog) - 1.0) / max(dot(dir, uFwd), 1e-3);
  vec3 p = dir * dist;
  if (cur4.a < 0.95) { p = (uDelta[clamp(int(cur4.a * 8.0 + 0.5), 0, 4)] * vec4(p, 1.0)).xyz; } else { p += uCamDelta; }   // 0 uçak, 1-4 gemiler
  vec4 pp = uPrevVP * vec4(p, 1.0);
  vec2 puv = (pp.xy / pp.w) * 0.5 + 0.5;
  vec3 mn = rgb2ycocg(curr), mx = mn, sum = mn;
  for (int y = -1; y <= 1; y++){ for (int x = -1; x <= 1; x++){
    if (x == 0 && y == 0) continue;
    vec3 s = rgb2ycocg(temiz(texture(uCurrent, vUV + vec2(float(x), float(y)) * texel).rgb));
    mn = min(mn, s); mx = max(mx, s); sum += s; } }
  vec3 avg = sum / 9.0;
  mn = mix(mn, avg, 0.04); mx = mix(mx, avg, 0.04);
  vec3 hist = temiz(texture(uHistory, puv).rgb);
  hist = ycocg2rgb(clamp(rgb2ycocg(hist), mn, mx));
  float off = float(puv.x < 0.0 || puv.x > 1.0 || puv.y < 0.0 || puv.y > 1.0 || uReset > 0.5 || pp.w <= 0.0);
  float blend = mix(uBlend, 0.0, off);
  float wc = 1.0 / (1.0 + luma(curr)), wh = 1.0 / (1.0 + luma(hist));
  vec3 o = (curr * wc * (1.0 - blend) + hist * wh * blend) / max(wc * (1.0 - blend) + wh * blend, 1e-5);
  fragColor = vec4(o, cur4.a);
}`;
S.bulutBirlestirFrag = `#version 300 es
uniform sampler2D uSrc, uBulut;
in vec2 vUV;
out vec4 fragColor;
void main(){
  vec4 c = texture(uBulut, vUV);
  vec4 s = texture(uSrc, vUV);
  fragColor = vec4(s.rgb * c.a + c.rgb, s.a);
}`;
/* 3D rain: line streaks in a box that wraps around the camera. Each drop falls with the wind; the streak is
   its velocity relative to the camera over the shutter time, so it slants with airspeed. No buffers: gl_VertexID. */
S.yagmurVert = `#version 300 es
uniform mat4 uViewProj;
uniform vec3 uCamMod, uFall, uRel;
uniform float uTime, uBox;
out float vA;
` + S.logDepth + `
float h1(float n){ return fract(sin(n) * 43758.5453); }
void main(){
  int id = gl_VertexID / 2, e = gl_VertexID - id * 2;
  float f = float(id);
  vec3 r = vec3(h1(f * 1.17 + 0.3), h1(f * 2.31 + 4.1), h1(f * 3.73 + 9.2)) * uBox;
  vec3 p = mod(r + uFall * uTime - uCamMod, uBox) - 0.5 * uBox;   // camera-relative, wrapped
  float len = clamp(length(uRel) * 0.022, 0.25, 2.5);
  vec3 s = p - normalize(uRel + vec3(0.0, -1e-3, 0.0)) * len * float(e);
  float d = length(p);
  vA = (1.0 - float(e) * 0.85) * smoothstep(0.6, 2.0, d) * (1.0 - smoothstep(uBox * 0.3, uBox * 0.5, d));
  gl_Position = uViewProj * vec4(s, 1.0);
  logDepthOut(gl_Position);
}`;
S.yagmurFrag = `#version 300 es
uniform vec3 uCol;
in float vA;
out vec4 fragColor;
void main(){ fragColor = vec4(uCol * vA, 0.0); }`;
function yagmurCiz(A) {
  if (HAVA.yagmur < 0.02) { return; }
  const box = 40, n = Math.round(6000 * clamp(HAVA.yagmur, 0, 1));
  const wnd = HAVA.ruzgarYukseklikte(Math.max(cam.pos[1], 10));
  const fall = [wnd[0], -8.5, wnd[2]];
  const cv = [A.vel[1], -A.vel[2], A.vel[0]];
  const rel = [fall[0] - cv[0], fall[1] - cv[1], fall[2] - cv[2]];
  const m = (v) => ((v % box) + box) % box;
  const lum = 0.25 + 1.2 * Math.max(GOK.sun[1], 0) + HAVA.flash * 2.0;
  gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.ONE); gl.depthMask(false);
  PROG.yagmur.use().m4('uViewProj', cam.viewProjRel).f('uFC', cam.fc).v3('uCamMod', m(cam.pos[0]), m(cam.pos[1]), m(cam.pos[2]))
    .v3a('uFall', fall).v3a('uRel', rel).f('uTime', state.time % 1000).f('uBox', box).v3('uCol', 0.55 * lum * 0.35, 0.6 * lum * 0.35, 0.68 * lum * 0.35);
  if (!quadVAO) { quadVAO = gl.createVertexArray(); }
  gl.bindVertexArray(quadVAO);
  gl.drawArrays(gl.LINES, 0, n * 2);
  gl.bindVertexArray(null);
  gl.disable(gl.BLEND); gl.depthMask(true);
}
/* screen-space rain on the windscreen (cockpit): beads and streaks */
S.camYagmurFrag = `#version 300 es
uniform sampler2D uSrc;
uniform float uRain, uTime, uSpeed;
in vec2 vUV;
out vec4 fragColor;
void main(){
  vec2 uv = vUV;
  vec2 g = uv * vec2(28.0, 16.0);
  vec2 id = floor(g), f = fract(g) - 0.5;
  float h = hash12(id);
  vec2 o = vec2(hash12(id + 3.1), hash12(id + 7.7)) - 0.5;
  float slide = fract(uTime * (0.05 + 0.3 * uSpeed) * (0.3 + h) + h);
  vec2 q = f - o * 0.6 - vec2(0.0, 0.5 - slide) * uSpeed;
  float drop = smoothstep(0.12, 0.0, length(q * vec2(1.0, 1.0 + uSpeed * 2.0))) * step(1.0 - uRain * 0.9, h);
  vec2 off = q * drop * 0.035;
  vec4 c = texture(uSrc, uv + off);
  c.rgb *= 1.0 - drop * 0.15;
  fragColor = c;
}`;
function buildPrograms() {
  Object.keys(PROG).forEach((k) => { if (PROG[k]) { PROG[k].dispose(); } });
  const d = defines();
  const q = S.quadVert;
  const L = [
    ['spectrum', q, S.spectrumFrag], ['fft', q, S.fftFrag], ['unpack', q, S.unpackFrag], ['trans', q, S.transFrag], ['ms', q, S.msFrag],
    ['skyView', q, S.skyViewFrag], ['skyCube', q, S.skyCubeFrag], ['skyBg', q, S.skyBgFrag], ['ocean', S.oceanVert, S.oceanFrag],
    ['bloomDown', q, S.bloomDownFrag], ['bloomUp', q, S.bloomUpFrag], ['taa', q, S.taaFrag], ['adapt', q, S.adaptFrag], ['composite', q, S.compositeFrag],
    ['fxaa', q, S.fxaaFrag], ['foamGen', q, S.foamGenFrag], ['gurultu3', q, S.gurultu3Frag], ['bulut', q, S.bulutFrag], ['bulutBirlestir', q, S.bulutBirlestirFrag],
    ['arazi', S.araziVert, S.araziFrag], ['araziGolge', q, S.araziGolgeFrag], ['ucak', S.ucakVert, S.ucakFrag], ['isik', S.isikVert, S.isikFrag],
    ['derinlik', S.derinlikVert, S.derinlikFrag], ['derinlikO', S.derinlikOVert, S.derinlikFrag], ['derinlikA', S.derinlikAVert, S.derinlikFrag],
    ['bina', S.binaVert, S.binaFrag], ['agac', S.agacVert, S.agacFrag], ['nokta', S.noktaVert, S.noktaFrag], ['pist', S.pistVert, S.pistFrag],
    ['camYagmur', q, S.camYagmurFrag], ['yagmur', S.yagmurVert, S.yagmurFrag],
    ['ship', S.shipVert, S.shipFrag], ['spray', S.sprayVert, S.sprayFrag], ['foamUpd', q, S.foamUpdFrag], ['curl', S.curlVert, S.curlFrag],
  ];
  for (const [n, v, f] of L) { PROG[n] = new Program(v, f, d, n); }
}
function rebuildSpectra() {
  const t = tier(), Ls = cascadeLayout(t.cascades);
  const U = Math.max(0.6, state.windSpeed), F = state.fetchKm * 1000;
  const dir = Math.PI / 2 - state.bearing * DEG, sdir = Math.PI / 2 - state.swellBearing * DEG;
  state.sea = seaState(U, F);
  let prevNyq = 0, slope = 0;
  for (let i = 0; i < RES.cascades.length; i++) {
    const c = RES.cascades[i], N = c.N;
    const nyq = Math.PI * N / Ls[i];
    const h0 = buildH0(N, Ls[i], i === 0 ? 0 : prevNyq, nyq, U, F, dir, sdir, 1337 + i * 7717);
    prevNyq = nyq; c.L = Ls[i];
    gl.bindTexture(gl.TEXTURE_2D, c.h0);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, N, N, 0, gl.RGBA, gl.FLOAT, h0.data);
    gl.bindTexture(gl.TEXTURE_2D, null);
    slope += h0.slopeVariance;
    if (i === 0 && RES.buoy) { RES.buoy.adopt(h0.data, N, Ls[i], state.amp); }
  }
  RES.slopeResolved = slope;
  if (RES.buoy) { RES.buoy.amp = state.amp; }
}
function createSimResources() {
  const t = tier(), N = t.fftN;
  const fmt = CAPS.colorFloat ? gl.RGBA32F : gl.RGBA16F, type = CAPS.colorFloat ? gl.FLOAT : gl.HALF_FLOAT;
  RES.cascades.forEach((c) => {
    [c.h0, c.chainA, c.chainB, c.disp, c.deriv[0], c.deriv[1], c.mom].forEach((x) => gl.deleteTexture(x));
    [c.fboA, c.fboB, c.out[0], c.out[1]].forEach((f) => gl.deleteFramebuffer(f));
  });
  RES.cascades = [];
  if (RES.butterfly) { gl.deleteTexture(RES.butterfly); gl.deleteTexture(RES.scratch); gl.deleteFramebuffer(RES.scratchFBO); }
  const Ls = cascadeLayout(t.cascades);
  RES.butterfly = tex2D(Math.round(Math.log2(N)), N, gl.RGBA32F, gl.RGBA, gl.FLOAT, { data: makeButterfly(N) });
  RES.scratch = tex2D(N, N, fmt, gl.RGBA, type);
  RES.scratchFBO = fbo(RES.scratch);
  const lin = { filter: gl.LINEAR, wrap: gl.REPEAT, mips: true };
  for (let i = 0; i < t.cascades; i++) {
    const c = { L: Ls[i], N: N };
    c.h0 = tex2D(N, N, gl.RGBA32F, gl.RGBA, gl.FLOAT, {});
    c.chainA = tex2D(N, N, fmt, gl.RGBA, type); c.chainB = tex2D(N, N, fmt, gl.RGBA, type);
    c.fboA = fbo(c.chainA); c.fboB = fbo(c.chainB);
    c.disp = tex2D(N, N, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, lin);
    c.deriv = [tex2D(N, N, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, lin), tex2D(N, N, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, lin)];
    c.mom = tex2D(N, N, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, lin);
    [c.deriv[0], c.deriv[1], c.mom].forEach((x) => setAniso(x, 8));
    c.out = [fbo([c.disp, c.deriv[0], c.mom]), fbo([c.disp, c.deriv[1], c.mom])];
    c.cur = 0;
    RES.cascades.push(c);
  }
  RES.buoy = new LD.BuoyancyField(Math.min(128, N));
  LD.createFoamResources(t.foamRes);
  denizKaynak();
  if (RES.sky) { gl.deleteTexture(RES.sky.tex); gl.deleteFramebuffer(RES.sky.fbo); }
  RES.sky = createSkyCube(t.skyCube);
  if (!RES.atmo) { createAtmoResources(); }
  if (!RES.foamTex) {
    RES.foamTex = tex2D(512, 512, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, { filter: gl.LINEAR, wrap: gl.REPEAT, mips: true });
    const f = fbo(RES.foamTex); bindTarget(f, 512, 512);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); PROG.foamGen.use(); drawQuad();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(f);
    gl.bindTexture(gl.TEXTURE_2D, RES.foamTex); gl.generateMipmap(gl.TEXTURE_2D); gl.bindTexture(gl.TEXTURE_2D, null);
  }
  rebuildSpectra();
  GOK.cubeDirty = 6; GOK.cubeFace = 0;
}
function createScreenResources(w, h) {
  const O = RES.screen;
  if (O) {
    [O.colorA, O.colorB, O.depth, O.depthRead, O.ldr, O.hist0, O.hist1, O.lum[0], O.lum[1], O.bulut, O.tmp].forEach((t) => t && gl.deleteTexture(t));
    [O.fboScene, O.fboOcean, O.fboA, O.fboB, O.fboLdr, O.fboDepthCopy, O.fboHist[0], O.fboHist[1], O.fboLum[0], O.fboLum[1], O.fboBulut, O.fboTmp].forEach((f) => f && gl.deleteFramebuffer(f));
    (O.bloom || []).forEach((b) => { gl.deleteTexture(b.tex); gl.deleteFramebuffer(b.fbo); });
  }
  const lin = { filter: gl.LINEAR }, mip = { filter: gl.LINEAR, mips: true };
  const o = { w: w, h: h };
  o.colorA = tex2D(w, h, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, lin);
  o.colorB = tex2D(w, h, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, mip);
  o.tmp = tex2D(w, h, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, lin);
  o.hist0 = tex2D(w, h, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, mip);
  o.hist1 = tex2D(w, h, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, mip);
  o.lum = [tex2D(1, 1, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, {}), tex2D(1, 1, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, {})];
  o.ldr = tex2D(w, h, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, lin);
  o.depth = tex2D(w, h, gl.DEPTH_COMPONENT32F, gl.DEPTH_COMPONENT, gl.FLOAT, {});
  o.depthRead = tex2D(w, h, gl.DEPTH_COMPONENT32F, gl.DEPTH_COMPONENT, gl.FLOAT, {});
  o.fboScene = fbo(o.colorA, o.depth);
  o.fboOcean = fbo(o.colorB, o.depth);
  o.fboA = fbo(o.colorA); o.fboB = fbo(o.colorB); o.fboTmp = fbo(o.tmp);
  o.fboHist = [fbo(o.hist0), fbo(o.hist1)];
  o.fboLdr = fbo(o.ldr);
  o.fboLum = [fbo(o.lum[0]), fbo(o.lum[1])];
  o.lumIdx = 0; o.lumTex = o.lum[0];
  o.fboDepthCopy = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, o.fboDepthCopy);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, o.depthRead, 0);
  gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  o.bloom = [];
  let bw = w, bh = h;
  for (let i = 0; i < tier().bloomMips; i++) {
    bw = Math.max(1, bw >> 1); bh = Math.max(1, bh >> 1);
    const t = tex2D(bw, bh, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, lin);
    o.bloom.push({ tex: t, fbo: fbo(t), w: bw, h: bh });
  }
  const bd = tier().bulutDiv;
  o.bulut = tex2D(Math.max(1, Math.ceil(w / bd)), Math.max(1, Math.ceil(h / bd)), gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, lin);
  o.fboBulut = fbo(o.bulut);
  o.histIdx = 0; o.taaReset = 1;
  RES.screen = o;
}
function resize(force) {
  const canvas = $('gl');
  const nd = Math.min(window.devicePixelRatio || 1, 2);
  const cw = Math.max(2, Math.round(canvas.clientWidth * nd)), ch = Math.max(2, Math.round(canvas.clientHeight * nd));
  if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
  RES.out = { w: cw, h: ch };
  const rd = Math.min(window.devicePixelRatio || 1, tier().dpr) * DRS.scale;
  const w = Math.max(2, Math.round(canvas.clientWidth * rd)), h = Math.max(2, Math.round(canvas.clientHeight * rd));
  if (!force && RES.screen && RES.screen.w === w && RES.screen.h === h) { return; }
  createScreenResources(w, h);
}
function drsStep(now) {
  if (!DRS.hold) { DRS.hold = now + 6000; }
  if (!OYUN.ayar.drs || now < DRS.hold || now - DRS.t < 1500) { return; }
  DRS.t = now;
  let gpu = GPUPROF.on && GPUPROF.total > 0 ? GPUPROF.total : 0;
  if (!gpu) { const f = perf.frames.slice(-40); gpu = f.reduce((a, b) => a + b, 0) / Math.max(f.length, 1); }
  const target = OYUN.ayar.hedefFps >= 60 ? 14.0 : 28.0;
  let s = DRS.scale;
  if (gpu > target * 1.04) { s = Math.max(DRS.min, s * Math.sqrt(target / gpu) * 0.98); } else if (gpu < target * 0.72) { s = Math.min(1.0, s * 1.06); }
  s = Math.round(s * 20) / 20;
  if (Math.abs(s - DRS.scale) >= 0.049) { DRS.scale = s; resize(true); }
}
function kaliteUygula() {
  const q = OYUN.ayar.kalite;
  const t = q < 0 ? (CAPS.zayif ? 1 : 2) : q;
  if (t !== state.tier || !RES.cascades.length) {
    state.tier = t;
    DRS.hold = performance.now() + 3000;
    if (RES.ready) { buildPrograms(); createSimResources(); resize(true); }
  }
  SETTINGS.araziKalite = tier().araziK;
}
const perf = { frames: [], simMs: 0, cpuMs: 0 };
const HALTON = [[0.5, 0.333333], [0.25, 0.666667], [0.75, 0.111111], [0.125, 0.444444], [0.625, 0.777778], [0.375, 0.222222], [0.875, 0.555556], [0.0625, 0.888889]];
const _CZ = { ucakPrev: M4.create(), ucakCur: M4.create(), inv: M4.create(), delta: M4.create(), hasPrev: false };

function kareCiz(dt) {
  const t = tier(), scr = RES.screen, w = scr.w, h = scr.h, A = OYUN.A;
  const taaOn = t.taa;
  // camera (jittered + unjittered)
  const jx = taaOn ? (HALTON[frameIndex % 8][0] * 2 - 1) / w : 0;
  const jy = taaOn ? (HALTON[frameIndex % 8][1] * 2 - 1) / h : 0;
  kameraGuncelle(A, dt, w, h, 0, 0);
  M4.mul(cam.vpNJ, cam.proj, cam.view);
  M4.invert(cam.invVpNJ, cam.vpNJ);
  cam.proj[8] += jx; cam.proj[9] += jy;
  M4.mul(cam.viewProjRel, cam.proj, cam.view);
  M4.invert(cam.invViewProj, cam.viewProjRel);
  LD.kareOnce(dt);
  GPUPROF.begin('gök');
  gokGuncelle();
  gokKupu(frameIndex < 3 ? 6 : 1);
  araziGolgePisir(false);
  GPUPROF.begin('dalga');
  simulateOcean(dt);
  LD.kopukGuncelle(dt);
  if (!LD.dunyaDisi()) { VT.update(cam.pos); }
  nesneGuncelle();
  GPUPROF.begin('gölge');
  GOLGE.ciz();
  GPUPROF.begin('sahne');
  bindTarget(scr.fboScene, w, h);
  gl.depthMask(true); gl.clearColor(0, 0, 0, 1); gl.clearDepth(1);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.disable(gl.DEPTH_TEST); gl.depthMask(false); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
  gokArkaPlan();
  gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LEQUAL);
  araziCiz(cam.viewProjRel, GOLGE);
  pistCiz();
  nesneCiz();
  const kokpit = OYUN.kamera === 0 && !OYUN.tekrar;
  if (OYUN.arac !== 'kalyon') { ucakCiz(A, dt, kokpit); }
  LD.gemileriCiz();
  GPUPROF.begin('deniz');
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, scr.fboScene);
  gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, scr.fboB);
  gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
  gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, scr.fboDepthCopy);
  gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
  bindTarget(scr.fboOcean, w, h);
  gl.enable(gl.DEPTH_TEST); gl.depthMask(true);
  denizCiz(scr, GOLGE);
  LD.denizUstuCiz();
  isiklarTopla();
  isiklarCiz();
  if (OYUN.arac !== 'kalyon') { ucakIsiklar(A); }
  yagmurCiz(A);
  // depth with the sea for the cloud march
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, scr.fboOcean);
  gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, scr.fboDepthCopy);
  gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
  gl.disable(gl.DEPTH_TEST); gl.depthMask(false);
  GPUPROF.begin('bulut');
  let src = scr.colorB;
  if (bulutCiz(scr)) {
    bindTarget(scr.fboA, w, h);
    PROG.bulutBirlestir.use().tex('uSrc', scr.colorB).tex('uBulut', scr.bulut);
    drawQuad();
    src = scr.colorA;
  }
  if (kokpit && HAVA.yagmur > 0.05) {
    const dst = src === scr.colorA ? scr.fboTmp : scr.fboA;
    bindTarget(dst, w, h);
    PROG.camYagmur.use().tex('uSrc', src).f('uRain', HAVA.yagmur).f('uTime', state.time).f('uSpeed', clamp(A.tas / 50, 0, 1));
    drawQuad();
    src = dst === scr.fboTmp ? scr.tmp : scr.colorA;
  }
  GPUPROF.begin('son işlem');
  let hdr = src;
  if (taaOn) {
    // aircraft motion for reprojection: prev_rel * inv(cur_rel)
    ucakMatris(A, _CZ.ucakCur);
    if (!_CZ.hasPrev) { _CZ.ucakPrev.set(_CZ.ucakCur); _CZ.hasPrev = true; }
    M4.invert(_CZ.inv, _CZ.ucakCur);
    M4.mul(_CZ.delta, _CZ.ucakPrev, _CZ.inv);
    const dst = scr.histIdx;
    bindTarget(scr.fboHist[dst], w, h);
    PROG.taa.use().m4('uInvVP', cam.invVpNJ).m4('uPrevVP', cam.prevVpNJ).m4('uDelta', LD.taaDelta(_CZ.delta))
      .v3('uCamDelta', cam.pos[0] - cam.prevPos[0], cam.pos[1] - cam.prevPos[1], cam.pos[2] - cam.prevPos[2]).v3a('uFwd', cam.fwd)
      .v2('uResolution', w, h).v2('uJitter', jx, jy).f('uBlend', 0.82 - 0.3 * HAVA.flash).f('uReset', scr.taaReset).f('uFarLog', Math.log2(cam.far + 1))
      .tex('uCurrent', src).tex('uHistory', dst === 0 ? scr.hist1 : scr.hist0).tex('uDepth', scr.depthRead);
    drawQuad();
    hdr = dst === 0 ? scr.hist0 : scr.hist1;
    scr.histIdx = 1 - dst; scr.taaReset = 0;
    // previous aircraft matrix must be relative to the *next* frame's camera: store absolute and rebuild
    _CZ.ucakPrev.set(_CZ.ucakCur);
  }
  // eye adaptation
  gl.bindTexture(gl.TEXTURE_2D, hdr); gl.generateMipmap(gl.TEXTURE_2D); gl.bindTexture(gl.TEXTURE_2D, null);
  const ld = scr.lumIdx;
  bindTarget(scr.fboLum[ld], 1, 1);
  PROG.adapt.use().f('uDt', Math.min(dt, 0.1)).f('uReset', frameIndex < 3 ? 1 : 0).tex('uHDR', hdr).tex('uPrev', scr.lum[1 - ld]);
  drawQuad();
  scr.lumTex = scr.lum[ld]; scr.lumIdx = 1 - ld;
  // bloom
  {
    let s = hdr, sw = w, sh = h;
    const dp = PROG.bloomDown.use();
    for (let i = 0; i < scr.bloom.length; i++) {
      const b = scr.bloom[i];
      bindTarget(b.fbo, b.w, b.h);
      dp.unit = 0;
      dp.v2('uTexel', 1 / sw, 1 / sh).f('uFirst', i === 0 ? 1 : 0).f('uAuto', 1).f('uEV', 1).f('uExposure', 0.9).tex('uSrc', s).tex('uAdapt', scr.lumTex);
      drawQuad();
      s = b.tex; sw = b.w; sh = b.h;
    }
    const up = PROG.bloomUp.use();
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    for (let i = scr.bloom.length - 1; i > 0; i--) {
      const d = scr.bloom[i - 1], sb = scr.bloom[i];
      bindTarget(d.fbo, d.w, d.h); up.unit = 0;
      up.v2('uTexel', 1 / sb.w, 1 / sb.h).f('uRadius', 1.25).tex('uSrc', sb.tex);
      drawQuad();
    }
    gl.disable(gl.BLEND);
  }
  const useFxaa = !taaOn;
  if (useFxaa) { bindTarget(scr.fboLdr, w, h); } else { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, RES.out.w, RES.out.h); }
  PROG.composite.use().f('uExposure', 0.9).f('uBloomAmount', 0.045).f('uShaftAmount', 0).f('uTime', state.time).f('uRain', OYUN.kamera === 0 ? 0 : HAVA.yagmur * 0.8)
    .f('uFlash', HAVA.flash).f('uVignette', OYUN.kamera === 0 ? 0.28 : 0.18).f('uAberration', 0.0015).f('uAuto', 1).f('uEV', 1)
    .tex('uAdapt', scr.lumTex).tex('uHDR', hdr).tex('uDepthT', scr.depthRead).v2('uSrcTexel', 1 / w, 1 / h)
    .f('uSharp', useFxaa ? 0 : clamp((RES.out.w / w - 1) * 0.6, 0, 0.35)).f('uUnder', cam.under ? 1 : 0).f('uNear', cam.near).f('uFar', cam.far)
    .f('uFarLog', Math.log2(cam.far + 1)).f('uBikubik', !useFxaa && RES.out.w > w * 1.05 ? 1 : 0)
    .v3a('uUnderCol', LD.UNDER.col).v3a('uUnderAbs', LD.UNDER.abs).m4('uInvVPc', cam.invViewProj).v3('uCamPosC', 0, 0, 0).f('uWarp', OYUN.arac === 'kalyon' ? LD.warpAmount() : 0)
    .tex('uBloom', scr.bloom[0].tex).tex('uShafts', hdr);
  drawQuad();
  if (useFxaa) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, RES.out.w, RES.out.h);
    PROG.fxaa.use().v2('uTexel', 1 / w, 1 / h).tex('uSrc', scr.ldr); drawQuad();
  }
  cam.prevVpNJ.set(cam.vpNJ);
  cam.prevPos = cam.pos.slice();
  frameIndex++;
  GPUPROF.frame();
}
