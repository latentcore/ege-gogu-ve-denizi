/* ============================ UÇAK MODELİ ============================
   FlightGear c172p modeli (GPL-2.0, c172p-team): dış gövde, 3B kokpit, altı ana gösterge,
   devir, yakıt/yağ, pusula, lövye, pedallar. Model dosyasındaki animasyonlar (FlightGear
   rotate/spin/translate) burada yeniden kuruldu: kumanda yüzeyleri, flaplar, trim tabı,
   amortisörler, tekerlekler, pervane (yavaşta pala, hızda disk), ibreler ve lövye. Tescil TC-EGE. */
const UCAK = {
  meta: null, vao: null, vbo: null, tex: [], obj: [], anims: [], byObj: new Map(), spinAng: [], sig: Object.create(null),
  M: M4.create(), tmp: M4.create(), tmp2: M4.create(), nm: new Float32Array(9), ready: false, isik: null, isikPos: null,
};
const UCAK_TEKER_RE = /^(Axle|LeftWheel|LeftWheelBrake|LeftWheelStrut|NoseWheel|NoseWheelStrut|RightWheel|RightWheelBrake|RightWheelStrut|fairing[123])$/;
S.ucakVert = `#version 300 es
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aUV;
uniform mat4 uModel, uViewProj;
uniform mat3 uNormalMat;
out vec3 vRel;
out vec3 vN;
out vec2 vUV;
out vec3 vBody;
` + S.logDepth + `
void main(){
  vec4 w = uModel * vec4(aPos, 1.0);
  vRel = w.xyz;
  vN = normalize(uNormalMat * aNormal);
  vUV = aUV;
  vBody = aPos;
  gl_Position = uViewProj * w;
  logDepthOut(gl_Position);
}`;
S.ucakFrag = `#version 300 es
uniform sampler2D uTex;
uniform samplerCube uSky;
uniform vec3 uSunColor, uMoonColor, uRgb, uEmis;
uniform float uSkyMips, uRough, uMetal, uHasTex, uAlpha, uGlass, uObjA, uPanelIsik, uYagmur, uIc, uFlash, uKir;
uniform vec3 uCamAbs;
in vec3 vRel;
in vec3 vN;
in vec2 vUV;
in vec3 vBody;
out vec4 fragColor;
` + S.skyCommon + S.havaPerspektifi + S.bulutOrtak + YAKIN_GOLGE_GLSL + `
float D_GGX(float NoH, float a){ float a2 = a * a; float d = NoH * NoH * (a2 - 1.0) + 1.0; return a2 / (PI * d * d); }
float V_S(float NoV, float NoL, float a){ float a2 = a * a; return 0.5 / max(NoL * sqrt(NoV * NoV * (1.0 - a2) + a2) + NoV * sqrt(NoL * NoL * (1.0 - a2) + a2), 1e-5); }
vec3 envBRDF(vec3 F0, float r, float NoV){
  const vec4 c0 = vec4(-1.0, -0.0275, -0.572, 0.022); const vec4 c1 = vec4(1.0, 0.0425, 1.04, -0.04);
  vec4 rr = r * c0 + c1; float a004 = min(rr.x * rr.x, exp2(-9.28 * NoV)) * rr.x + rr.y;
  vec2 AB = vec2(-1.04, 1.04) * a004 + rr.zw; return F0 * AB.x + AB.y;
}
void main(){
  vec4 tx = uHasTex > 0.5 ? texture(uTex, vUV) : vec4(1.0);
  vec3 alb = pow(tx.rgb, vec3(2.2)) * uRgb;
  float a = tx.a * uAlpha;
  if (uGlass < 0.5 && a < 0.45) discard;
  vec3 N = normalize(vN);
  vec3 V = normalize(-vRel);
  if (dot(N, V) < 0.0) N = -N;
  vec3 L = uSunDir;
  float NoL = max(dot(N, L), 0.0), NoV = max(dot(N, V), 1e-3);
  float sh = csm(vRel, NoL) * bulutGolge(vRel, uCamAbs.y + vRel.y, L);
  float r = uRough;
  // dirt and grime near the cowling, belly and exhaust
  float grime = uKir * smoothstep(0.2, 0.8, vBody.z) * (0.5 + 0.5 * fbm(vBody.xy * 6.0, 3));
  alb *= 1.0 - 0.25 * grime; r = mix(r, 0.75, grime);
  float rr = max(r * r, 0.002);
  vec3 F0 = mix(vec3(0.04), alb, uMetal);
  vec3 H = normalize(L + V);
  vec3 F = F0 + (1.0 - F0) * pow(1.0 - max(dot(H, V), 0.0), 5.0);
  vec3 sunE = uSunColor * uSunIntensity;
  vec3 kd = (1.0 - F) * (1.0 - uMetal);
  vec3 col = (kd * alb * INV_PI + F * D_GGX(max(dot(N, H), 0.0), rr) * V_S(NoV, max(NoL, 1e-3), rr)) * sunE * NoL * sh;
  vec3 irr = textureLod(uSky, N, uSkyMips).rgb * 2.0;
  vec3 R = reflect(-V, N);
  vec3 pref = textureLod(uSky, R, r * uSkyMips).rgb;
  float occ = mix(1.0, 0.35, uIc);      // the cabin sees less sky
  col += kd * alb * irr * occ + pref * envBRDF(F0, r, NoV) * occ;
  col += alb * uMoonColor * uMoonIntensity * max(dot(N, uMoonDir), 0.0) * INV_PI;
  col += uEmis * alb * 4.0 + alb * vec3(1.0, 0.45, 0.32) * uPanelIsik * uIc;
  col += alb * vec3(0.70, 0.78, 1.0) * uFlash * 1.5;
  if (uGlass > 0.5){
    float Fr = 0.04 + 0.96 * pow(1.0 - NoV, 5.0);
    vec3 refl = textureLod(uSky, R, 1.0).rgb * Fr + sunE * pow(max(dot(R, L), 0.0), 800.0) * 2.0 * sh;
    float ga = clamp(0.06 + Fr * 0.9 + uYagmur * 0.05, 0.0, 0.95) * max(a, 0.6);
    col = aerial(refl, vRel, uCamAbs.y + vRel.y);
    fragColor = vec4(col, ga);
    return;
  }
  col = aerial(col, vRel, uCamAbs.y + vRel.y);
  fragColor = vec4(col, uObjA);
}`;
/* light sprites (nav, beacon, strobe) */
S.isikVert = `#version 300 es
layout(location = 0) in vec4 aP;     // rel xyz, size
layout(location = 1) in vec4 aC;     // colour rgb, intensity
uniform mat4 uViewProj;
uniform float uPx;
out vec4 vC;
` + S.logDepth + `
void main(){
  gl_Position = uViewProj * vec4(aP.xyz, 1.0);
  gl_PointSize = clamp(aP.w * uPx / max(gl_Position.w, 0.1), 2.0, 64.0);
  logDepthOut(gl_Position);
  vC = aC;
}`;
S.isikFrag = `#version 300 es
in vec4 vC;
out vec4 fragColor;
void main(){
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(q, q);
  if (r2 > 1.0) discard;
  float core = exp(-r2 * 9.0), halo = exp(-r2 * 2.2) * 0.25;
  fragColor = vec4(vC.rgb * vC.a * (core + halo), 0.0);
}`;

function ucakYukle() {
  const p = veriHazir('ucak');
  if (!p) { return Promise.reject(new Error('uçak verisi yok')); }
  const meta = UCAK.meta = p.meta;
  const vb = veriParca('ucak', 'verts');
  const f = new Float32Array(vb.buffer.slice(vb.byteOffset, vb.byteOffset + vb.byteLength));
  UCAK.vao = gl.createVertexArray();
  gl.bindVertexArray(UCAK.vao);
  UCAK.vbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, UCAK.vbo);
  gl.bufferData(gl.ARRAY_BUFFER, f, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
  gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 32, 12);
  gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 32, 24);
  gl.bindVertexArray(null);
  UCAK.obj = meta.objects.map((o) => {
    const mat = meta.materials[o.mat] || { rgb: [1, 1, 1], trans: 0, emis: [0, 0, 0], shi: 20 };
    const tname = o.tex !== null ? meta.textures[o.tex] : '';
    const glass = mat.trans > 0.2 || /glass|glas/i.test(tname) || /^glas|window/i.test(o.name) && o.tex === null;
    let rough = 0.55, metal = 0;
    if (/fuselage|wing|tail/.test(tname)) { rough = 0.32; }
    if (/prop/.test(tname) || /Spinner|Exhaust|Axle|Link|Strut/.test(o.name)) { rough = 0.3; metal = 0.6; }
    if (/panel|interior|yoke|pedal/.test(tname)) { rough = 0.7; }
    return { name: o.name, part: o.part, v0: o.v0, n: o.n, tex: o.tex, glass: glass, rough: rough, metal: metal,
      rgb: tname ? [1, 1, 1] : mat.rgb, emis: mat.emis || [0, 0, 0], alpha: 1 - (mat.trans || 0), c: o.c, min: o.min, max: o.max, hidden: false, anims: [] };
  });
  const byName = new Map();
  UCAK.obj.forEach((o, i) => { if (!byName.has(o.name)) { byName.set(o.name, []); } byName.get(o.name).push(i); });
  UCAK.anims = meta.anims;
  meta.anims.forEach((a, ai) => {
    a.objs.forEach((nm) => { (byName.get(nm) || []).forEach((oi) => { if (UCAK.obj[oi].part === a.part) { UCAK.obj[oi].anims.push(ai); } }); });
  });
  UCAK.spinAng = new Float32Array(meta.anims.length);
  // things never shown in this aircraft
  UCAK.obj.forEach((o) => { if (/BeaconOffX|Propeller\.Fast$|radiator$|courtesyon|marker|chock/i.test(o.name)) { o.hidden = o.name !== 'Propeller.Fast'; } });
  UCAK.prop = UCAK.obj.filter((o) => o.name === 'Propeller');
  UCAK.propFast = UCAK.obj.filter((o) => o.name === 'Propeller.Fast');
  UCAK.wheels = { LeftWheel: 1, RightWheel: 2, NoseWheel: 0 };
  // textures
  const jobs = meta.textures.map((t, i) => resimCoz(veriParca('ucak', 't' + i)).then((bmp) => {
    const tx = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tx);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, bmp);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    gl.generateMipmap(gl.TEXTURE_2D);
    setAniso(tx, 8);
    gl.bindTexture(gl.TEXTURE_2D, null);
    bmp.close();
    UCAK.tex[i] = tx;
  }));
  // lights in FlightGear model coords -> body
  const fb = (x, y, z) => [0.067 - x, y, -0.306 - z];
  UCAK.isikPos = { navR: fb(0.102, 5.66, 0.53459), navL: fb(0.108, -5.66, 0.53365), navT: fb(6.11, 0.0042, 0.9722),
    strL: fb(0.15, -5.66, 0.53365), strR: fb(0.15, 5.66, 0.53459), bcn: fb(5.42, 0, 1.12), land: fb(0.95, -1.95, 0.3) };
  UCAK.isik = { buf: new Float32Array(8 * 8), mesh: null };
  UCAK.isik.mesh = mesh([{ loc: 0, size: 4, data: new Float32Array(8 * 4), dynamic: true }, { loc: 1, size: 4, data: new Float32Array(8 * 4), dynamic: true }]);
  return Promise.all(jobs).then(() => { UCAK.ready = true; });
}
function interp(tab, v) {
  if (v <= tab[0][0]) { return tab[0][1]; }
  for (let i = 1; i < tab.length; i++) { if (v <= tab[i][0]) { const a = tab[i - 1], b = tab[i]; return a[1] + (b[1] - a[1]) * (v - a[0]) / Math.max(b[0] - a[0], 1e-9); } }
  return tab[tab.length - 1][1];
}
/* FlightGear properties fed from our simulation */
function ucakSinyal(A, dt) {
  const s = UCAK.sig, e = FDM.euler(A), c = A.ctl;
  const KT = FDM.KT;
  s['surface-positions/elevator-pos-norm'] = A.de < 0 ? A.de / 0.49 : A.de / 0.4;
  s['surface-positions/left-aileron-pos-norm'] = A.da / 0.3;
  s['surface-positions/right-aileron-pos-norm'] = -A.da / 0.3;
  s['surface-positions/rudder-pos-norm'] = -A.dr / 0.28;
  s['surface-positions/flap-pos-norm'] = A.flap / 30;
  s['controls/flight/elevator-trim'] = c.trim;
  s['gear/gear[0]/compression-norm'] = clamp(A.gearComp[0] / 0.18, 0, 1);
  s['gear/gear[1]/compression-norm'] = clamp(A.gearComp[1] / 0.18, 0, 1);
  s['gear/gear[2]/compression-norm'] = clamp(A.gearComp[2] / 0.18, 0, 1);
  s['fdm/jsbsim/fcs/steer-pos-deg'] = -A.dr / 0.28 * 10;
  s['controls/engines/current-engine/throttle'] = c.thr;
  s['controls/engines/current-engine/mixture'] = c.mixture;
  s['sim/model/c172p/cockpit/yoke-aileron'] = c.ail;
  s['sim/model/c172p/cockpit/yoke-aileron-abs'] = Math.abs(c.ail);
  s['sim/model/c172p/cockpit/yoke-elevator'] = c.elev;
  s['sim/model/c172p/cockpit/flaps-lever'] = c.flapCmd / 30;
  s['sim/model/c172p/cockpit/parking-lever'] = c.parking ? 1 : 0;
  const gs = GOSTERGE;
  s['fdm/jsbsim/velocities/vias-kts'] = gs.ias;
  s['instrumentation/altimeter/indicated-altitude-ft'] = gs.alt;
  s['instrumentation/attitude-indicator/indicated-pitch-deg'] = gs.aiPitch;
  s['instrumentation/attitude-indicator/indicated-roll-deg'] = gs.aiRoll;
  s['instrumentation/heading-indicator/indicated-heading-deg'] = gs.hi;
  s['instrumentation/magnetic-compass/indicated-heading-deg-final'] = gs.mag;
  s['instrumentation/magnetic-compass/pitch-deg'] = e.pitch * 57.3;
  s['instrumentation/magnetic-compass/roll-deg'] = e.roll * 57.3;
  s['instrumentation/slip-skid-ball/indicated-slip-skid'] = gs.ball;
  s['instrumentation/turn-indicator/indicated-turn-rate'] = gs.turn;
  s['instrumentation/vertical-speed-indicator/indicated-speed-fpm-final'] = gs.vsi;
  s['engines/active-engine/indicated-oil-final-temperature-degf'] = A.oilT * 1.8 + 32;
  s['engines/active-engine/indicated-oil-pressure-psi'] = A.oilP;
  s['consumables/fuel/tank[0]/indicated-level-gal_us'] = A.fuel / 6.0 / 2;
  s['consumables/fuel/tank[1]/indicated-level-gal_us'] = A.fuel / 6.0 / 2;
  s['autopilot/settings/heading-bug-deg'] = gs.bug;
  s['systems/electrical/outputs/turn-coordinator'] = 14;
  s['controls/switches/master-bat'] = 1; s['controls/switches/master-alt'] = 1; s['controls/switches/master-avionics'] = 1;
  s['controls/lighting/nav-lights'] = OYUN.isiklar.nav ? 1 : 0; s['controls/lighting/beacon'] = OYUN.isiklar.beacon ? 1 : 0;
  s['controls/lighting/strobe'] = OYUN.isiklar.strobe ? 1 : 0; s['controls/lighting/landing-lights'] = OYUN.isiklar.land ? 1 : 0;
  s['controls/lighting/taxi-light'] = OYUN.isiklar.land ? 1 : 0;
  s['__rpm'] = A.rpm;
  for (let ai = 0; ai < UCAK.anims.length; ai++) {
    const a = UCAK.anims[ai];
    if (a.type !== 'spin' || a.part === 'ic') { continue; }
    const v = /engines\/engine\[\d\]\/rpm/.test(a.prop) ? A.rpm : (s[a.prop] || 0);
    UCAK.spinAng[ai] = (UCAK.spinAng[ai] + v * a.factor * 6 * dt) % 360;
  }
}
function animMat(ai, out, dt) {
  const a = UCAK.anims[ai];
  let v;
  if (/engines\/engine\[\d\]\/rpm/.test(a.prop)) { v = UCAK.sig.__rpm; } else { v = UCAK.sig[a.prop]; }
  if (v === undefined) { v = 0; }
  const c = a.center, ax = a.axis;
  if (a.type === 'spin') {
    if (a.part === 'ic') { return null; }
    return rotAround(out, c, ax, UCAK.spinAng[ai] * DEG);
  }
  let val = a.interp ? interp(a.interp, v) : v * a.factor + (a['offset-deg'] || a['offset-m'] || 0);
  if (a['min-deg'] !== undefined) { val = Math.max(val, a['min-deg']); }
  if (a['max-deg'] !== undefined) { val = Math.min(val, a['max-deg']); }
  if (a['min-m'] !== undefined) { val = Math.max(val, a['min-m']); }
  if (a['max-m'] !== undefined) { val = Math.min(val, a['max-m']); }
  if (a.type === 'translate') {
    M4.identity(out); out[12] = ax[0] * val; out[13] = ax[1] * val; out[14] = ax[2] * val;
    return out;
  }
  return rotAround(out, c, ax, val * DEG);
}
function rotAround(out, c, ax, ang) {
  // T(c) * R(ax, ang) * T(-c)   (right-hand rule in the body frame)
  const x = ax[0], y = ax[1], z = ax[2], cs = Math.cos(ang), sn = Math.sin(ang), t = 1 - cs;
  const r00 = t * x * x + cs, r01 = t * x * y - sn * z, r02 = t * x * z + sn * y;
  const r10 = t * x * y + sn * z, r11 = t * y * y + cs, r12 = t * y * z - sn * x;
  const r20 = t * x * z - sn * y, r21 = t * y * z + sn * x, r22 = t * z * z + cs;
  out[0] = r00; out[1] = r10; out[2] = r20; out[3] = 0;
  out[4] = r01; out[5] = r11; out[6] = r21; out[7] = 0;
  out[8] = r02; out[9] = r12; out[10] = r22; out[11] = 0;
  out[12] = c[0] - (r00 * c[0] + r01 * c[1] + r02 * c[2]);
  out[13] = c[1] - (r10 * c[0] + r11 * c[1] + r12 * c[2]);
  out[14] = c[2] - (r20 * c[0] + r21 * c[1] + r22 * c[2]);
  out[15] = 1;
  return out;
}
/* aircraft body -> camera-relative world matrix */
function ucakMatris(A, out) {
  const m = FDM.qToMat(A.q, new Float64Array(9));
  // world (x east = e, y up = -d, z north = n) from NED rows
  const ex = [m[3], -m[6], m[0]], ey = [m[4], -m[7], m[1]], ez = [m[5], -m[8], m[2]];
  out[0] = ex[0]; out[1] = ex[1]; out[2] = ex[2]; out[3] = 0;
  out[4] = ey[0]; out[5] = ey[1]; out[6] = ey[2]; out[7] = 0;
  out[8] = ez[0]; out[9] = ez[1]; out[10] = ez[2]; out[11] = 0;
  out[12] = A.pos[1] - cam.pos[0]; out[13] = -A.pos[2] - cam.pos[1]; out[14] = A.pos[0] - cam.pos[2]; out[15] = 1;
  return out;
}
const _UA = { anim: M4.create(), acc: M4.create(), obj: M4.create() };
function ucakObjMat(o, base, dt) {
  M4.identity(_UA.acc);
  for (let k = 0; k < o.anims.length; k++) {
    const m = animMat(o.anims[k], _UA.anim, dt);
    if (m) { M4.mul(_UA.acc, m, _UA.acc); }
  }
  // wheels spin from the FDM
  const wi = UCAK.wheels[o.name];
  if (wi !== undefined) {
    const c = o.c;
    UCAK.wheelAng = UCAK.wheelAng || [0, 0, 0];
    return M4.mul(_UA.obj, base, M4.mul(_UA.tmp || (_UA.tmp = M4.create()), _UA.acc, rotAround(_UA.anim, c, [0, 1, 0], UCAK.wheelAng[wi])));
  }
  return M4.mul(_UA.obj, base, _UA.acc);
}
function ucakCiz(A, dt, ic, gecis) {
  if (!UCAK.ready) { return; }
  ucakSinyal(A, dt);
  UCAK.wheelAng = UCAK.wheelAng || [0, 0, 0];
  for (let i = 0; i < 3; i++) { UCAK.wheelAng[i] = (UCAK.wheelAng[i] + A.wheelSpin[i] * dt) % TAU; }
  const base = ucakMatris(A, UCAK.M);
  const p = PROG.ucak.use();
  p.m4('uViewProj', cam.viewProjRel).f('uFC', cam.fc).v3a('uCamAbs', cam.pos);
  gokUniforms(p); bulutBagla(p); havaPerspektifBagla(p); GOLGE.bagla(p);
  p.tex('uSky', RES.sky.tex, gl.TEXTURE_CUBE_MAP).f('uSkyMips', RES.sky.mips).v3a('uSunColor', GOK.sunCol).v3a('uMoonColor', GOK.moonCol)
   .f('uPanelIsik', OYUN.isiklar.panel * smoothstep(0.1, -0.1, GOK.sun[1]) * 0.02).f('uYagmur', HAVA.yagmur).f('uFlash', HAVA.flash).f('uKir', 0.6);
  const texUnit = p.unit;
  gl.bindVertexArray(UCAK.vao);
  const rpm = A.rpm;
  const fast = rpm > 650;
  const dCam = Math.hypot(A.pos[1] - cam.pos[0], -A.pos[2] - cam.pos[1], A.pos[0] - cam.pos[2]);
  const drawIc = ic || dCam < 30;
  for (let pass = 0; pass < 2; pass++) {
    // destination alpha carries the TAA aircraft id: blend colour only, keep alpha
    if (pass === 1) { gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE); gl.depthMask(false); }
    for (let i = 0; i < UCAK.obj.length; i++) {
      const o = UCAK.obj[i];
      if (o.hidden && !(o.name === 'Propeller.Fast')) { continue; }
      if (A.samandira && UCAK_TEKER_RE.test(o.name)) { continue; }
      if (o.part === 'ic' && !drawIc) { continue; }
      const isFast = o.name === 'Propeller.Fast';
      if (isFast && !fast) { continue; }
      if (o.name === 'Propeller' && fast) { continue; }
      const trans = o.glass || isFast;
      if ((pass === 0) === trans) { continue; }
      if (gecis && gecis !== o.part) { continue; }
      const M = ucakObjMat(o, base, i === 0 ? dt : dt);
      p.unit = texUnit;
      p.m4('uModel', M).m3('uNormalMat', M4.normalMatrix(UCAK.nm, M)).v3a('uRgb', o.rgb).v3a('uEmis', o.emis)
       .f('uRough', o.rough).f('uMetal', o.metal).f('uAlpha', isFast ? clamp((rpm - 650) / 400, 0, 1) * (ic ? 0.1 : 0.85) : o.alpha)
       .f('uGlass', o.glass ? 1 : 0).f('uIc', o.part === 'ic' ? 1 : 0).f('uObjA', 0.0);
      if (o.tex !== null && UCAK.tex[o.tex]) { p.tex('uTex', UCAK.tex[o.tex]).f('uHasTex', 1); } else { p.tex('uTex', RES.white).f('uHasTex', 0); }
      gl.drawArrays(gl.TRIANGLES, o.v0, o.n);
    }
    if (pass === 0 && A.samandira) { LD.samandiraCiz(A, base, p, texUnit, dt); gl.bindVertexArray(UCAK.vao); }
  }
  gl.bindVertexArray(null);
  gl.disable(gl.BLEND); gl.depthMask(true);
}
/* animation-less spin bookkeeping happens in ucakCiz (dt); shadows use the static pose */
function ucakGolge(A, mvp) {
  if (!UCAK.ready) { return; }
  const base = ucakMatris(A, UCAK.M);
  const p = PROG.derinlik.use();
  gl.bindVertexArray(UCAK.vao);
  for (let i = 0; i < UCAK.obj.length; i++) {
    const o = UCAK.obj[i];
    if (o.part === 'ic' || o.glass || o.hidden || o.name === 'Propeller.Fast') { continue; }
    if (A.samandira && UCAK_TEKER_RE.test(o.name)) { continue; }
    const M = ucakObjMat(o, base, 0);
    p.m4('uMVP', M4.mul(UCAK.tmp2, mvp, M));
    gl.drawArrays(gl.TRIANGLES, o.v0, o.n);
  }
  gl.bindVertexArray(null);
  if (A.samandira) { LD.samandiraGolge(A, base, mvp); }
}
function ucakIsiklar(A) {
  if (!UCAK.ready) { return; }
  const base = ucakMatris(A, UCAK.M);
  const L = UCAK.isikPos, I = OYUN.isiklar, t = state.time;
  const list = [];
  const night = 0.25 + 0.75 * smoothstep(0.15, -0.1, GOK.sun[1]);
  if (I.nav) {
    list.push([L.navR, [0.1, 1.0, 0.2], 6 * night, 0.25]); list.push([L.navL, [1.0, 0.08, 0.05], 6 * night, 0.25]); list.push([L.navT, [1, 1, 1], 4 * night, 0.2]);
  }
  if (I.strobe) {
    const ph = t % 1.1;
    const on = ph < 0.05 || (ph > 0.15 && ph < 0.2);
    if (on) { list.push([L.strL, [1, 1, 1], 60, 0.6]); list.push([L.strR, [1, 1, 1], 60, 0.6]); }
  }
  if (I.beacon) {
    const b = Math.max(0, Math.sin(t * TAU * 0.9)) ** 6;
    list.push([L.bcn, [1.0, 0.12, 0.05], 18 * b * night + 0.01, 0.35]);
  }
  if (I.land) { list.push([L.land, [1.0, 0.95, 0.85], 25 * night, 0.5]); }
  const P = new Float32Array(32), Cc = new Float32Array(32);
  list.slice(0, 8).forEach((l, k) => {
    const w = M4.transformPoint([0, 0, 0], base, l[0]);
    P[k * 4] = w[0]; P[k * 4 + 1] = w[1]; P[k * 4 + 2] = w[2]; P[k * 4 + 3] = l[3];
    Cc[k * 4] = l[1][0]; Cc[k * 4 + 1] = l[1][1]; Cc[k * 4 + 2] = l[1][2]; Cc[k * 4 + 3] = l[2];
  });
  if (!list.length) { return; }
  gl.bindBuffer(gl.ARRAY_BUFFER, UCAK.isik.mesh.buffers[0]); gl.bufferSubData(gl.ARRAY_BUFFER, 0, P);
  gl.bindBuffer(gl.ARRAY_BUFFER, UCAK.isik.mesh.buffers[1]); gl.bufferSubData(gl.ARRAY_BUFFER, 0, Cc);
  gl.bindBuffer(gl.ARRAY_BUFFER, null);
  gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.ONE); gl.depthMask(false);
  PROG.isik.use().m4('uViewProj', cam.viewProjRel).f('uPx', cam.proj[5] * 0.5 * RES.screen.h).f('uFC', cam.fc);
  gl.bindVertexArray(UCAK.isik.mesh.vao);
  gl.drawArrays(gl.POINTS, 0, Math.min(list.length, 8));
  gl.bindVertexArray(null);
  gl.disable(gl.BLEND); gl.depthMask(true);
}
