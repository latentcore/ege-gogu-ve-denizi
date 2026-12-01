/* ============================ GÖK ============================
   Hillaire (2020) atmosferi (Lodos'tan: geçirgenlik, çoklu saçılma ve gök görünümü LUT'ları),
   gerçek tarih ve saatte Güneş ve Ay (Meeus), yıldızlar, Ay diski, gök küpü (yansımalar için,
   bulutlar dahil). Birimler km (atmosfer), metre (dünya). */
S.skyFonk = S.atmoCore + NOISE_GLSL + `
float camR(){ return RG + uAltKm; }
vec3 sampleTrans(float r, float mu){ return textureLod(uTrans, transRMuToUV(r, mu), 0.0).rgb; }
vec2 skyViewUV(vec3 dir, vec3 light){
  float r = camR();
  float cosBeta = rhoOf(r) / r;
  float beta = acos(clamp(cosBeta, -1.0, 1.0));
  float zha = PI - beta;
  float vzc = clamp(dir.y, -1.0, 1.0);
  vec2 uv;
  if (vzc >= -cosBeta) { float coord = acos(vzc) / zha; coord = 1.0 - sqrt(max(1.0 - coord, 0.0)); uv.y = coord * 0.5; }
  else { float coord = (acos(vzc) - zha) / beta; uv.y = sqrt(max(coord, 0.0)) * 0.5 + 0.5; }
  float dl = length(dir.xz), sl = length(light.xz);
  float lvc = 1.0;
  if (dl > 1e-6 && sl > 1e-6) { lvc = clamp(dot(dir.xz, light.xz) / (dl * sl), -1.0, 1.0); }
  uv.x = sqrt(max(-lvc * 0.5 + 0.5, 0.0));
  return vec2(toSub(uv.x, SKY_RES.x), toSub(uv.y, SKY_RES.y));
}
vec3 skyAtmo(vec3 dir){ return textureLod(uSkyView, skyViewUV(dir, uSunDir), 0.0).rgb * uSunIntensity; }
vec3 moonAtmo(vec3 dir){
  if (uMoonIntensity <= 1e-7) return vec3(0.0);
  return textureLod(uSkyViewM, skyViewUV(dir, uMoonDir), 0.0).rgb * uMoonIntensity * vec3(0.86, 0.94, 1.18);
}
vec3 skyAll(vec3 dir){
  return skyAtmo(dir) + moonAtmo(dir) + vec3(0.000024, 0.000036, 0.000072) * sat(0.35 - uSunDir.y * 2.0);
}
vec3 sunIllum(){ return sampleTrans(camR(), uSunDir.y) * uSunIntensity * smoothstep(-0.06, 0.02, uSunDir.y); }
`;
S.skyCommon = `
uniform sampler2D uTrans, uSkyView, uSkyViewM;
uniform float uAltKm, uHaze, uSunIntensity, uMoonIntensity;
uniform vec3 uSunDir, uMoonDir;
` + S.skyFonk;
/* ocean shader already declares the sun/moon uniforms */
S.skyCommonDeniz = `
uniform sampler2D uTrans, uSkyView, uSkyViewM;
uniform float uAltKm, uHaze;
` + S.skyFonk;
/* sky background: atmosphere, sun disc with limb darkening, moon with phase, stars and the Milky Way */
S.skyBgFrag = `#version 300 es
uniform mat4 uInvViewProj;
uniform mat3 uSkyRot;
uniform vec3 uSunColor, uMoonColor;
uniform float uTime, uStarFade, uSunAng, uMoonAng, uFlash;
in vec2 vUV;
out vec4 fragColor;
` + S.skyCommon + `
const vec3 GAL_POLE = vec3(-0.8676, -0.1979, 0.4560);
void main(){
  vec4 w = uInvViewProj * vec4(vUV * 2.0 - 1.0, 1.0, 1.0);
  vec3 dir = normalize(w.xyz / w.w);
  vec3 col = skyAll(dir);
  if (uStarFade > 0.001 && dir.y > -0.1){
    vec3 eq = uSkyRot * dir;
    float galLat = abs(dot(eq, GAL_POLE));
    float band = 1.0 - smoothstep(0.02, 0.32, galLat);
    if (band > 0.001){
      vec2 gp = vec2(atan(eq.z, eq.x) * 2.4, galLat * 9.0);
      float clouds = fbm(gp * 1.7, 4);
      float lanes = smoothstep(0.34, 0.62, fbm(gp * 3.3 + 4.1, 4));
      col += vec3(0.85, 0.88, 1.0) * band * (0.35 + clouds * 0.9) * (1.0 - lanes * 0.75) * uStarFade * 0.00035;
    }
    vec3 sd = eq * 300.0;
    vec3 cell = floor(sd);
    float h = hash12(cell.xy + cell.z * 17.13);
    if (h > 0.9958 - band * 0.004){
      vec3 jit = vec3(hash12(cell.yz), hash12(cell.zx + 3.1), hash12(cell.xy + 7.7)) - 0.5;
      float d = length(fract(sd) - 0.5 - jit * 0.6);
      float mag = fract(h * 91.7);
      float s = (1.0 - smoothstep(0.0, 0.15, d)) * (0.06 + 2.4 * mag * mag * mag);
      float tw = 0.72 + 0.28 * sin(uTime * (1.4 + fract(h * 311.0) * 3.0) + h * 40.0);
      vec3 tint = mix(vec3(0.72, 0.80, 1.05), vec3(1.05, 0.86, 0.66), pow(fract(h * 53.0), 0.6));
      col += s * tw * tint * uStarFade * 0.030 * exp(-0.28 / max(dir.y + 0.06, 0.06));
    }
  }
  float cm = dot(dir, uMoonDir);
  if (cm > 0.9990){
    float angM = acos(clamp(cm, -1.0, 1.0));
    if (angM < uMoonAng * 1.02){
      vec3 tang = normalize(dir - uMoonDir * cm);
      float s = clamp(sin(angM) / sin(uMoonAng), 0.0, 1.0);
      float cz = sqrt(max(1.0 - s * s, 0.0));
      vec3 nrm = normalize(-uMoonDir * cz + tang * s);
      float mu0 = max(dot(nrm, uSunDir), 0.0), mu = max(dot(nrm, -dir), 0.0);
      float brdf = mu0 / max(mu0 + mu, 1e-3);
      float maria = fbm(nrm.xy * 3.4 + nrm.z * 1.7, 4);
      float albedo = mix(0.135, 0.062, smoothstep(0.44, 0.66, maria));
      vec3 disk = uMoonColor * uMoonIntensity * 340.0 * albedo * brdf + uMoonColor * uMoonIntensity * 6.0 * albedo * (1.0 - mu0) * vec3(0.62, 0.78, 1.25);
      col += disk * (1.0 - smoothstep(0.985, 1.0, s));
    }
  }
  float cs = dot(dir, uSunDir);
  float angS = acos(clamp(cs, -1.0, 1.0));
  if (angS < uSunAng * 1.6){
    float r = clamp(angS / uSunAng, 0.0, 1.0);
    float mu = sqrt(max(1.0 - r * r, 0.0));
    vec3 limb = vec3(1.0) - vec3(0.397, 0.503, 0.652) * (1.0 - mu);
    col += uSunColor * uSunIntensity * 62.0 * limb * (1.0 - smoothstep(0.985, 1.02, angS / uSunAng));
  }
  col += vec3(0.70, 0.78, 1.0) * uFlash * 0.4 * sat(dir.y * 4.0 + 0.2);
  col += (ign(gl_FragCoord.xy) - 0.5) * 0.0016;
  fragColor = vec4(col, 1.0);
}`;

const GOK = {
  sun: [0, 1, 0], moon: [0, -1, 0], sunCol: [1, 1, 1], sunCol0: [1, 1, 1], moonCol: [0.5, 0.5, 0.5], moonI: 0,
  cubeDirty: 6, cubeFace: 0, lastSunY: 9,
};
function gokUniforms(p) {
  const A = RES.atmo;
  p.tex('uTrans', A.trans).tex('uSkyView', A.sky).tex('uSkyViewM', A.skyM)
   .f('uAltKm', Math.max(cam.pos[1], 2) * 0.001).f('uHaze', state.turbidity * 1.5)
   .f('uSunIntensity', 20.0).f('uMoonIntensity', GOK.moonI).v3a('uSunDir', GOK.sun).v3a('uMoonDir', GOK.moon);
  return p;
}
function gokGuncelle() {
  updateAstronomy();
  GOK.sun = sky.sun; GOK.moon = sky.moon;
  GOK.sunCol0 = bodyColorFor(GOK.sun, state.turbidity);
  const vis = BULUT.gunesGorunur;
  GOK.sunCol = [GOK.sunCol0[0] * vis, GOK.sunCol0[1] * vis, GOK.sunCol0[2] * vis];
  GOK.moonCol = bodyColorFor(GOK.moon, state.turbidity);
  GOK.moonI = 20.0 * sky.moonBright;
  // atmosphere LUTs
  const A = RES.atmo, haze = state.turbidity * 1.5;
  gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
  if (A.haze !== haze) {
    bindTarget(A.transFbo, 256, 64); PROG.trans.use().f('uHaze', haze); drawQuad();
    bindTarget(A.msFbo, 32, 32); PROG.ms.use().f('uHaze', haze).tex('uTrans', A.trans); drawQuad();
    A.haze = haze; GOK.cubeDirty = 6; GOK.cubeFace = 0;
  }
  const alt = Math.max(cam.pos[1], 2) * 0.001;
  bindTarget(A.skyFbo, 192, 108);
  PROG.skyView.use().f('uHaze', haze).f('uAltKm', alt).v3a('uLight', GOK.sun).tex('uTrans', A.trans).tex('uMS', A.ms);
  drawQuad();
  if (GOK.moonI > 1e-7) {
    bindTarget(A.skyMFbo, 192, 108);
    PROG.skyView.use().f('uHaze', haze).f('uAltKm', alt).v3a('uLight', GOK.moon).tex('uTrans', A.trans).tex('uMS', A.ms);
    drawQuad();
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  if (Math.abs(GOK.sun[1] - GOK.lastSunY) > 0.002 || state.time - (GOK.lastCubeT || -99) > 2.0) {
    GOK.lastSunY = GOK.sun[1]; GOK.lastCubeT = state.time;
    if (GOK.cubeDirty <= 0) { GOK.cubeDirty = 6; GOK.cubeFace = 0; }
  }
}
/* environment cube: sky + a cheap cloud layer + a dark sea/land lower hemisphere */
S.skyCubeFrag = `#version 300 es
uniform vec3 uFwd, uRight, uUp;
uniform vec3 uGround;
in vec2 vUV;
out vec4 fragColor;
` + S.skyCommon + `
uniform sampler2D uBulutHarita;
uniform vec4 uBulutP;   // x: coverage, y: base (m), z: map scale (1/m), w: on
uniform vec2 uBulutOff;
void main(){
  vec2 p = vUV * 2.0 - 1.0;
  vec3 dir = normalize(uFwd + uRight * p.x + uUp * p.y);
  vec3 d2 = normalize(vec3(dir.x, max(dir.y, 0.002), dir.z));
  vec3 c = skyAll(d2);
  if (uBulutP.w > 0.5 && dir.y > 0.01){
    float t = max(uBulutP.y - uAltKm * 1000.0, 50.0) / dir.y;
    if (t < 60000.0){
      vec2 q = dir.xz * t + uBulutOff;
      float cov = textureLod(uBulutHarita, q * uBulutP.z, 2.0).r;
      float a = smoothstep(1.0 - uBulutP.x, 1.0 - uBulutP.x + 0.25, cov) * (1.0 - smoothstep(20000.0, 60000.0, t));
      vec3 cc = sunIllum() * 0.10 * (0.4 + 0.6 * max(uSunDir.y, 0.0)) + skyAll(vec3(0.0, 1.0, 0.0)) * 0.9;
      c = mix(c, cc, a * 0.85);
    }
  }
  if (dir.y < 0.0){
    vec3 body = uGround * (sunIllum() * max(uSunDir.y, 0.0) * 0.3 + skyAtmo(vec3(0.0, 1.0, 0.0)) * 1.2);
    c = mix(skyAll(normalize(vec3(dir.x, 0.004, dir.z))) * 0.8, body, clamp(-dir.y * 5.0, 0.0, 1.0));
  }
  fragColor = vec4(c, 1.0);
}`;
function gokKupu(count) {
  const skyR = RES.sky;
  if (GOK.cubeDirty <= 0) { return; }
  gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
  const p = PROG.skyCube.use();
  gokUniforms(p);
  BULUT.envBagla(p);
  p.v3('uGround', 0.03, 0.04, 0.045);
  gl.bindFramebuffer(gl.FRAMEBUFFER, skyR.fbo);
  for (let n = 0; n < count && GOK.cubeDirty > 0; n++) {
    const f = GOK.cubeFace % 6;
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_CUBE_MAP_POSITIVE_X + f, skyR.tex, 0);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
    gl.viewport(0, 0, skyR.size, skyR.size);
    const b = CUBE_BASIS[f];
    p.v3a('uFwd', b.f).v3a('uRight', b.r).v3a('uUp', b.u);
    drawQuad();
    GOK.cubeFace++; GOK.cubeDirty--;
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  if (GOK.cubeDirty <= 0) {
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, skyR.tex); gl.generateMipmap(gl.TEXTURE_CUBE_MAP); gl.bindTexture(gl.TEXTURE_CUBE_MAP, null);
  }
}
function gokArkaPlan() {
  const p = PROG.skyBg.use();
  gokUniforms(p);
  p.m4('uInvViewProj', cam.invViewProjRot).m3('uSkyRot', sky.rot)
   .v3a('uSunColor', GOK.sunCol0).v3a('uMoonColor', GOK.moonCol).f('uSunAng', sky.sunAng).f('uMoonAng', sky.moonAng)
   .f('uTime', state.time).f('uStarFade', clamp(1.0 - GOK.sun[1] * 9.0, 0, 1)).f('uFlash', HAVA.flash);
  drawQuad();
}
function createAtmoResources() {
  const o = { filter: gl.LINEAR };
  const A = {
    trans: tex2D(256, 64, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, o), ms: tex2D(32, 32, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, o),
    sky: tex2D(192, 108, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, o), skyM: tex2D(192, 108, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, o), haze: -1,
  };
  A.transFbo = fbo(A.trans); A.msFbo = fbo(A.ms); A.skyFbo = fbo(A.sky); A.skyMFbo = fbo(A.skyM);
  RES.atmo = A;
}
