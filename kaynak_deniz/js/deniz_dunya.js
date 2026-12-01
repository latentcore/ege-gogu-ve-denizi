/* ======================= TEK DÜNYA: EGE GÖĞÜ + LODOS DENİZİ (yapıştırıcı, çekirdekten sonra) =======================
   Lodos çekirdeğini Ege'nin kare döngüsüne bağlar. Lodos'un drawFrame'indeki sıralar korunur:
   kaldırma alanı -> gemi fiziği -> çarpışma -> kayan köken -> yelken rüzgârı -> yelken bezi -> yarış -> rakipler ->
   gemi matrisleri ve TAA farkları -> serpinti -> fırtına devrilmeleri; çizimde gemi denizden önce (kırılma gövdeyi
   görsün), denizden sonra kıvrılan dalga -> serpinti -> hayalet. Filo, oyuncu uçakla uçarken de körfezde yarışır. */
const KALYON = { oyuncu: false, lider: null, fov: 42 * DEG, buoyAktif: false, serpintiGuncel: false, bitisT: 0,
  mAbs: M4.create(), mRel: M4.create(), rivRel: [M4.create(), M4.create(), M4.create()], tmp: M4.create(), nm: new Float32Array(9),
  nmI: new Float32Array(9), idM: M4.create(), uyariT: -99 };
const FENER_VERI = /*FENER_VERI*/[];
const FENERLER = [];
function dunyaDisi() { return WORLD.ox !== 0 || WORLD.oz !== 0; }
function kurslariKur() {
  COURSES.forEach((c) => {
    c.bas = ll2oyun(c.basLL[0], c.basLL[1]);
    c.marks = c.ll.map((m) => ll2oyun(m[0], m[1]));
  });
}
/* Lodos rebaseWorld: |konum| > 3000 m iken 600 m katlarıyla kaydır. Ege'de yalnız harita dışında; haritaya
   dönülünce gerçek koordinata geri dönülür. */
function rebaseWorld() {
  const d = RES.dyn, H = DUNYA.HALF + 20000;
  const tx = d.x + WORLD.ox, tz = d.z + WORLD.oz;
  if (dunyaDisi() && Math.abs(WORLD.ox) < 1e9 && Math.abs(WORLD.oz) < 1e9 && Math.abs(tx) < H - 5000 && Math.abs(tz) < H - 5000) {
    const ox = WORLD.ox, oz = WORLD.oz;
    d.x += ox; d.z += oz;
    worldShift(-ox, -oz);
    return;
  }
  if (Math.abs(d.x) < 3000 && Math.abs(d.z) < 3000) { return; }
  if (!dunyaDisi() && Math.abs(tx) < H && Math.abs(tz) < H) { return; }
  const sx = Math.round(d.x / 600) * 600, sz = Math.round(d.z / 600) * 600;
  d.x -= sx; d.z -= sz;
  worldShift(sx, sz);
}

/* ---------------- kurulum ---------------- */
function kur() {
  kurslariKur();
  saveLoad();
  createShipResources();
  fenerleriKur();
  samandiraYukle();
  karmaBaslat();
  DENIZ_SU.f = (x, z, y) => {
    if (!KALYON.buoyAktif) { return 0; }
    const shoal = 0.12 + 0.88 * smoothstep(0.5, 18.0, -y);
    return RES.buoy.heightAt(x, z) * shoal;
  };
}
function fenerleriKur() {
  FENER_VERI.forEach((f) => {
    const p = ll2oyun(f[0], f[1]);
    if (FENERLER.some((q) => Math.hypot(q.x - p[0], q.z - p[1]) < 250)) { return; }
    const F = { x: p[0], z: p[1], ad: f[2] || '', per: f[3] || 0, kule: !!f[2], mesh: null, lamba: null };
    if (F.kule) {
      const M = new MeshBuilder();
      propLighthouse(M, F.x, Math.max(yerY(F.x, F.z), 1.5), F.z);
      F.mesh = geoMesh(M.finalize());
      F.lamba = { x: LIGHTHOUSE.x, y: LIGHTHOUSE.y, z: LIGHTHOUSE.z };
    } else {
      F.lamba = { x: F.x, y: Math.max(yerY(F.x, F.z), 1.5) + 6, z: F.z };
    }
    FENERLER.push(F);
  });
}

/* ---------------- arka plan filosu (oyuncu uçarken) ---------------- */
function karmaBaslat() {
  const ses = state.sound;
  state.sound = false;
  startRace();
  state.sound = ses;
  GAME.mode = 'race'; GAME.countdown = 0; RACE.running = true; RACE.t = 0;
  KALYON.lider = { dyn: RES.dyn, input: { rudder: 0, throttle: 0, brake: 0, boost: false, drift: false, trim: 0.5 }, next: 0, finishT: 0, active: true, skill: 0.93 };
  KALYON.bitisT = 0;
}
function ucakModu() {
  if (KALYON.oyuncu || dunyaDisi()) {
    if (dunyaDisi()) { resetWorld(); }
    KALYON.oyuncu = false;
    INPUT.throttle = 0; INPUT.boost = false; INPUT.brake = 0; INPUT.drift = false;
    karmaBaslat();
  } else if (!KALYON.lider) { karmaBaslat(); }
}
function oyuncuKalyon() {
  const A = OYUN.A;
  ucakKoy(pistBasi('LTBJ', 0));
  A.running = false; A.propOmega = 0; A.ctl.thr = 0; GIRDI.gaz = 0;
  OYUN.arac = 'kalyon'; OYUN.mod = 'ucus'; OYUN.gorev = null; OYUN.harita = false;
  OYUN.mesajT = -99; OYUN.puan = null;   // ucakKoy OYUN.t'yi sıfırlar: uçaktan kalan mesaj/puan kalyon ekranında takılı kalmasın
  KALYON.oyuncu = true; KALYON.lider = null;
  cam.mode = 0; cam.dist = 34; cam.pitch = 0.11; cam.lastDrag = -99;
  if (RES.screen) { RES.screen.taaReset = 1; }
}
function yarisBaslat() { oyuncuKalyon(); startRace(); }
function serbestKalyon() { oyuncuKalyon(); startRace(); GAME.mode = 'free'; RACE.running = false; setupRivals(false); freeRoam(); }

/* ---------------- fizik adımı (FDM'den önce: su yüzeyi bu karede geçerli olsun) ---------------- */
function kalyonAbs() { const d = RES.dyn; M4.compose(KALYON.mAbs, [d.x, d.y, d.z], d.yaw, d.pitch, d.roll, 1); }
function onAdim(dt, tR) {
  SHORE.A = clamp(0.25 + (state.sea ? state.sea.hs * state.amp : 1) * 0.35, 0.2, 1.8);
  SHORE.W = TAU / clamp((state.sea ? state.sea.tp : 6) * 0.9, 5, 12);
  SHORE.db = Math.max(SHORE.A * 1.6, 0.35);
  RES.buoy.amp = state.amp;
  RES.buoy.chop = state.chop;
  RES.buoy.update(tR);
  KALYON.buoyAktif = true;
  if (!(dt > 0)) { kalyonAbs(); return; }
  const wa = state.bearing * DEG, d = RES.dyn;
  let inp = INPUT;
  if (KALYON.oyuncu) {
    d.update(dt, RES.buoy, tR, wa, state.windSpeed, INPUT);
    handleCollisions(dt);
    rebaseWorld();
    updateRace(dt);
  } else if (KALYON.lider) {
    const L = KALYON.lider;
    rivalAI(L);
    L.input.boost = false;
    inp = L.input;
    d.update(dt, RES.buoy, tR, wa, state.windSpeed, L.input);
    collideIslands(d); collideBuoys(d);
    RACE.t += dt;
    const bitti = L.finishT > 0 && RIVALS.every((r) => !r.active || r.finishT > 0);
    if (bitti) { KALYON.bitisT += dt; } else { KALYON.bitisT = 0; }
    if (KALYON.bitisT > 25 && Math.hypot(d.x - cam.pos[0], d.z - cam.pos[2]) > 3000) { karmaBaslat(); }
  }
  updateRivals(dt);
  {
    /* Lodos drawFrame: arcade sail wind, the true wind blended with a following wind that grows with speed */
    const windVec = [Math.sin(wa), 0, Math.cos(wa)];
    const sd = RES.dyn, sfw = sd.forward;
    const fill = clamp(Math.max(sd.speed, 0) / 8, 0, 1) * (inp.brake > 0.05 ? 0.15 : 1);
    const push = 5 + Math.min(Math.max(sd.speed, 0), 40) * 0.9 + (sd.boosting ? 8 : 0);
    const swx = windVec[0] * state.windSpeed * (1 - fill) + sfw[0] * push * fill;
    const swz = windVec[2] * state.windSpeed * (1 - fill) + sfw[1] * push * fill;
    const swm = Math.hypot(swx, swz) || 1;
    SAIL_WIND[0] = swx / swm; SAIL_WIND[2] = swz / swm;
    const flog = (inp.brake > 0.05 || sd.speed < 2) ? 0.35 : 0.05;
    for (let i = 0; i < RES.sails.length; i++) { RES.sails[i].flutter = flog; }
    if (Math.hypot(sd.x - cam.pos[0], sd.z - cam.pos[2]) < 6000) { updateSails(dt, SAIL_WIND, swm); }
  }
  kalyonAbs();
  const G = OYUN.gorev;
  if (G && G.halkalar) {
    G.halkalar.forEach((h) => { if (h.takip) { h.x = h.takip.x + WORLD.ox; h.z = h.takip.z + WORLD.oz; h.y = h.takip.y + 70; } });
  }
  suUyarisi();
}
/* amfibi: tekerler açıkken suya alçalınca uyar (gerçek amfibilerdeki «gear advisory» gibi) */
function suUyarisi() {
  const A = OYUN.A;
  if (!A || !A.samandira || OYUN.arac === 'kalyon' || A.onGround || !A.tekerAsagi) { return; }
  const g = yerY(A.pos[1], A.pos[0]);
  const agl = -A.pos[2] - Math.max(g, 0);
  if (g < 0 && agl < 150 && A.vel[2] > 0.5 && OYUN.t - KALYON.uyariT > 8) {
    KALYON.uyariT = OYUN.t;
    mesaj('UYARI: suya iniyorsun, amfibi tekerler AÇIK — G ile kaldır (pist için açık kalmalı)', 4);
  }
}

/* ---------------- kare başı (kameradan sonra) ---------------- */
function kareOnce(dt) {
  const d = RES.dyn;
  M4.compose(KALYON.mRel, [d.x - cam.pos[0], d.y - cam.pos[1], d.z - cam.pos[2]], d.yaw, d.pitch, d.roll, 1);
  const models = [KALYON.mRel, null, null, null];
  for (let i = 0; i < 3; i++) {
    const r = RIVALS[i];
    if (!r || !r.active) { continue; }
    const m = KALYON.rivRel[i];
    m.set(r.model); m[12] -= cam.pos[0]; m[13] -= cam.pos[1]; m[14] -= cam.pos[2];
    models[i + 1] = m;
  }
  updateShipDeltas(models);
  const wy = RES.buoy.heightAt(cam.pos[0], cam.pos[2]);
  cam.under = cam.pos[1] < wy && (dunyaDisi() || yerY(cam.pos[0], cam.pos[2]) < cam.pos[1]);
  {
    /* Lodos drawFrame: colour of the water seen from below */
    const sun = GOK.sun, s0 = GOK.sunCol0, dim = BULUT.gunesGorunur;
    const day = smoothstep(-0.1, 0.15, sun[1]), li = 20 * Math.max(sun[1], 0) * 0.9 * dim;
    UNDER.col[0] = 0.0028 * (li * s0[0] + 2.0 * day + 0.04);
    UNDER.col[1] = 0.018 * (li * s0[1] + 2.0 * day + 0.04);
    UNDER.col[2] = 0.034 * (li * s0[2] + 2.0 * day + 0.04);
  }
  const A = OYUN.A;
  const ucakSuda = A && A.samandira && A.suda && Math.hypot(A.pos[1] - cam.pos[0], A.pos[0] - cam.pos[2]) < 2000;
  const yakin = Math.hypot(d.x - cam.pos[0], d.z - cam.pos[2]) < 2500 || ucakSuda || (cam.pos[1] < 400 && nearIslands(cam.pos[0], cam.pos[2], 320));
  KALYON.serpintiGuncel = false;
  if (yakin && dt > 0) {
    updateSpray(dt, KALYON.mAbs);
    KALYON.serpintiGuncel = true;
  }
  if (dt > 0) {
    samandiraSerpinti(dt);
    if (cam.pos[1] < 600) { updateSpills(dt); }
  }
  kiyiGuncelle();
}
function kopukGuncelle(dt) {
  if (cam.pos[1] < 900) { updateFoamClip(dt, KALYON.mAbs); } else { RES.foamCenter = [1e9, 1e9]; }
}
function kopukMerkez() { return RES.foamCenter || [1e9, 1e9]; }
function kopukDoku() { return RES.foamW ? RES.foamW[RES.foamCur] : RES.white; }
/* su gövdesi saçılması: Lodos deniz seviyesinden bakış için, Ege yukarıdan bakış için ayarlıydı; kamera
   yüksekliğiyle ikisinin arasında geçilir */
const SAC_L = [0.008, 0.045, 0.075], SAC_E = [0.0011, 0.0078, 0.0155], SAC = [0, 0, 0];
function sacilmaRengi() {
  const k = smoothstep(30, 600, cam.pos[1]);
  for (let i = 0; i < 3; i++) { SAC[i] = lerp(SAC_L[i], SAC_E[i], k); }
  return SAC;
}
/* filo + suda kayan deniz uçağı (şamandıra ölçeği uShipK.w = 0,32: 7 m'lik şamandıra, 24 m'lik kalyona göre) */
function gemileriBagla(p) {
  bindShips(p);
  const A = OYUN.A, f = fleet().length;
  if (A && A.samandira && A.suda && f < 4) {
    const sp = Math.hypot(A.vel[0], A.vel[1]), e = FDM.euler(A), i = f;
    SHIP_U.pos[i * 4] = A.pos[1]; SHIP_U.pos[i * 4 + 1] = A.pos[0];
    SHIP_U.pos[i * 4 + 2] = Math.sin(e.heading); SHIP_U.pos[i * 4 + 3] = Math.cos(e.heading);
    SHIP_U.k[i * 4] = sp; SHIP_U.k[i * 4 + 1] = lerp(0.3536, 0.20, smoothstep(8, 24, sp)); SHIP_U.k[i * 4 + 2] = clamp(sp / 3.2, 0, 1.15) * 0.7; SHIP_U.k[i * 4 + 3] = 0.32;
    p.v4v('uShips', SHIP_U.pos).v4v('uShipK', SHIP_U.k).i('uShipCount', f + 1);
  }
}
const TAA_D = new Float32Array(80);
function taaDelta(ucakDelta) { TAA_D.set(ucakDelta, 0); TAA_D.set(SHIP_U.delta.subarray(0, 64), 16); return TAA_D; }

/* ---------------- çizim ---------------- */
function gemiUniform(p, lampI) {
  p.m4('uViewProj', cam.viewProjRel).f('uFC', cam.fc).v3a('uCamPos', cam.pos)
   .f('uFrame', frameIndex % 64).f('uGhost', 0).f('uGhostI', 1)
   .v3a('uSunColor', GOK.sunCol).v3a('uMoonColor', GOK.moonCol)
   .f('uSkyMips', RES.sky.mips).f('uLamp', lampI).f('uFlash', HAVA.flash).f('uRain', HAVA.yagmur)
   .f('uShadowTexel', 1 / GOLGE.S).f('uDeckCam', OYUN.arac === 'kalyon' && cam.mode === 1 ? 1 : 0)
   .v2('uWaterL', RES.cascades[0].L, (RES.cascades[1] || RES.cascades[0]).L)
   .tex('uSky', RES.sky.tex, gl.TEXTURE_CUBE_MAP)
   .tex('uDispW0', RES.cascades[0].disp).tex('uDispW1', (RES.cascades[1] || RES.cascades[0]).disp)
   .f('uTime', state.time).f('uWet', HAVA.islak).tex('uGolgeA', ARAZI.golge).f('uHALF', DUNYA.HALF)
   .v3('uSailTint', 1, 1, 1).v3('uTrimTint', 1, 1, 1);
  gokUniforms(p); bulutBagla(p); havaPerspektifBagla(p); GOLGE.bagla(p);
}
function uzak(x, z) { return Math.hypot(x - cam.pos[0], z - cam.pos[2]); }
function gemileriCiz() {
  const d = RES.dyn;
  const night = smoothstep(0.10, -0.08, GOK.sun[1]);
  const lampI = 0.08 + 3.2 * night + 1.2 * HAVA.yagmur;
  const p = PROG.ship.use();
  gemiUniform(p, lampI);
  gl.disable(gl.CULL_FACE);
  if (uzak(d.x, d.z) < 20000) {
    p.m4('uModel', KALYON.mRel).m3('uNormalMat', M4.normalMatrix(KALYON.nm, KALYON.mRel)).f('uObjA', 0.125);
    drawMesh(RES.ship, gl.TRIANGLES);
    if (state.sails) { drawMesh(RES.sailMesh, gl.TRIANGLES); }
  }
  for (let i = 0; i < Math.min(RIVALS.length, 3); i++) {
    const r = RIVALS[i];
    if (!r.active || uzak(r.dyn.x, r.dyn.z) > 20000) { continue; }
    const m = KALYON.rivRel[i];
    p.m4('uModel', m).m3('uNormalMat', M4.normalMatrix(KALYON.nm, m)).f('uObjA', (i + 2) * 0.125)
     .v3a('uSailTint', r.def.sail).v3a('uTrimTint', r.def.trim);
    drawMesh(RES.ship, gl.TRIANGLES);
    if (state.sails) { drawMesh(RES.sailMesh, gl.TRIANGLES); }
  }
  p.v3('uSailTint', 1, 1, 1).v3('uTrimTint', 1, 1, 1);
  const nmB = M4.normalMatrix(KALYON.nmI, M4.identity(KALYON.idM));
  RACE.marks.forEach((m, i) => {
    if (uzak(m[0], m[1]) > 9000) { return; }
    const on = (i === RACE.next && !RACE.done && KALYON.oyuncu) ? (0.6 + 0.4 * Math.sin(state.time * 5.0)) * 4.0 : 0.25;
    const B = KALYON.tmp;
    B.set(buoyModel(m, i)); B[12] -= cam.pos[0]; B[13] -= cam.pos[1]; B[14] -= cam.pos[2];
    p.m4('uModel', B).m3('uNormalMat', nmB).f('uLamp', on + 2.0 * night).f('uObjA', 1.0);
    drawMesh(RES.buoyMesh, gl.TRIANGLES);
  });
  if (!dunyaDisi()) {
    FENERLER.forEach((F) => {
      if (!F.mesh || uzak(F.x, F.z) > 25000) { return; }
      M4.identity(KALYON.tmp); KALYON.tmp[12] = -cam.pos[0]; KALYON.tmp[13] = -cam.pos[1]; KALYON.tmp[14] = -cam.pos[2];
      LIGHTHOUSE = F.lamba;
      p.m4('uModel', KALYON.tmp).m3('uNormalMat', nmB).f('uLamp', lighthouseLamp(night)).f('uObjA', 1.0);
      drawMesh(F.mesh, gl.TRIANGLES);
    });
  }
  if (uzak(d.x, d.z) < 1500) { drawGulls(p, night); }
  p.f('uLamp', lampI).f('uObjA', 1.0);
}
function denizUstuCiz() {
  kiyiCiz(GOK.sun, GOK.sunCol);
  if (KALYON.serpintiGuncel) { drawSpray(GOK.sunCol, GOK.sun); }
  hayaletCiz(GOK.sun);
  gl.disable(gl.BLEND); gl.depthMask(true);
}
function hayaletCiz(sun) {
  if (!KALYON.oyuncu || !GAME.ghostOn || !RACE.ghost || (GAME.mode !== 'race' && GAME.mode !== 'countdown')) { return; }
  const gp = ghostPose(GAME.mode === 'race' ? RACE.t : 0);
  if (!gp) { return; }
  const gx = gp[0] - WORLD.ox, gz = gp[1] - WORLD.oz;
  const y = RES.buoy.heightAt(gx, gz) + 0.25;
  M4.compose(GHOST_M, [gx - cam.pos[0], y - cam.pos[1], gz - cam.pos[2]], gp[2], 0, 0, 1);
  gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.ONE);
  gl.enable(gl.DEPTH_TEST); gl.depthMask(false); gl.disable(gl.CULL_FACE);
  const p = PROG.ship.use();
  p.m4('uModel', GHOST_M).m3('uNormalMat', M4.normalMatrix(GHOST_N, GHOST_M))
   .f('uGhost', 1).f('uGhostI', 0.6 + 20 * Math.max(sun[1], 0.03) * 0.25).f('uObjA', 1.0);
  drawMesh(RES.ship, gl.TRIANGLES);
  if (state.sails) { drawMesh(RES.sailMesh, gl.TRIANGLES); }
  p.f('uGhost', 0);
  gl.disable(gl.BLEND);
}
function gemiGolge(mvp, c) {
  if (c > 1) { return; }
  const lim = c === 0 ? 120 : 700;
  const p = PROG.derinlik.use();
  const ciz = (M) => { p.m4('uMVP', M4.mul(KALYON.tmp, mvp, M)); drawMesh(RES.ship, gl.TRIANGLES); if (state.sails) { drawMesh(RES.sailMesh, gl.TRIANGLES); } };
  if (uzak(RES.dyn.x, RES.dyn.z) < lim) { ciz(KALYON.mRel); }
  for (let i = 0; i < Math.min(RIVALS.length, 3); i++) {
    const r = RIVALS[i];
    if (r.active && uzak(r.dyn.x, r.dyn.z) < lim) { ciz(KALYON.rivRel[i]); }
  }
}
function fenerIsiklari(gece) {
  if (dunyaDisi()) { return; }
  const t = state.time;
  FENERLER.forEach((F) => {
    const L = F.lamba;
    const d = uzak(L.x, L.z);
    if (d > 40000) { return; }
    if (F.kule) {
      LIGHTHOUSE = L;
      const lamp = lighthouseLamp(gece);
      isikEkle(L.x, L.y, L.z, 2.6, 1.0, 0.86, 0.6, (0.4 + lamp * 0.25) * Math.max(gece, 0.15));
    } else {
      const per = F.per || 4;
      const on = (t % per) < 0.8 ? 1 : 0;
      isikEkle(L.x, L.y, L.z, 1.2, 1.0, 0.92, 0.75, 2.2 * on * gece);
    }
  });
}

/* ---------------- kıvrılan kıyı dalgası, gerçek kıyı boyunca karo karo ----------------
   Lodos islandContours + buildShoreCurls aynen; tek fark: ada kutusu yerine 2,56 km'lik dünya karosu (20 m bindirmeli),
   ada sahipliği yerine karo sahipliği, karo sınırında kesilen uçlarda solma yok (dalga çizgisi karodan karoya sürer).
   Izgara bir karede değil, kare başına 60 satır hesaplanır (takılma olmasın). */
const KIYI = { karo: new Map(), is: null, TS: 2560, hucre: 5, pay: 20 };
function kiyiGuncelle() {
  if (dunyaDisi() || cam.pos[1] > 400 || !ARAZI.minmax) { return; }
  if (KIYI.is) { kiyiIsAdim(); return; }
  const TS = KIYI.TS, H = DUNYA.HALF, NT = 64;
  const cx = (cam.pos[0] + H) / TS, cz = (H - cam.pos[2]) / TS;
  const mm = ARAZI.minmax[5];
  let en = null, enD = 1e9;
  for (let tj = Math.max(0, Math.floor(cz) - 1); tj <= Math.min(NT - 1, Math.floor(cz) + 1); tj++) {
    for (let ti = Math.max(0, Math.floor(cx) - 1); ti <= Math.min(NT - 1, Math.floor(cx) + 1); ti++) {
      const k = tj * NT + ti;
      if (KIYI.karo.has(k)) { continue; }
      const dx = Math.max(0, Math.abs(ti + 0.5 - cx) - 0.5) * TS, dz = Math.max(0, Math.abs(tj + 0.5 - cz) - 0.5) * TS;
      const dd = Math.hypot(dx, dz);
      if (dd > 1600) { continue; }
      const lo = mm[0][k], hi = mm[1][k];
      if (!(lo < -CURL_DEPTH && hi > -CURL_DEPTH)) { KIYI.karo.set(k, { bos: true }); continue; }
      if (dd < enD) { enD = dd; en = [ti, tj, k]; }
    }
  }
  if (en) {
    const [ti, tj, k] = en, cell = KIYI.hucre, pay = KIYI.pay;
    const x0 = -H + ti * TS - pay, z0 = H - (tj + 1) * TS - pay;
    const n = Math.ceil((TS + 2 * pay) / cell), W = n + 1;
    KIYI.is = { ti, tj, k, x0, z0, n, W, V: new Float32Array(W * W), satir: 0, cx0: -H + ti * TS, cz0: H - (tj + 1) * TS };
  }
  for (const [k, t] of KIYI.karo) {
    const ti = k % NT, tj = Math.floor(k / NT);
    const dd = Math.hypot((ti + 0.5 - cx) * TS, (tj + 0.5 - cz) * TS);
    if (dd > 6000) { if (t.mesh) { disposeMesh(t.mesh); } KIYI.karo.delete(k); }
  }
}
function kiyiIsAdim() {
  const J = KIYI.is, cell = KIYI.hucre;
  const son = Math.min(J.W, J.satir + 60);
  for (let j = J.satir; j < son; j++) {
    for (let i = 0; i < J.W; i++) { J.V[j * J.W + i] = islandH(J.x0 + i * cell, J.z0 + j * cell) + CURL_DEPTH; }
  }
  J.satir = son;
  if (J.satir < J.W) { return; }
  KIYI.is = null;
  const lines = kiyiKonturlari(J);
  const m = kiyiAgi(lines, J);
  KIYI.karo.set(J.k, m ? { mesh: m, ti: J.ti, tj: J.tj } : { bos: true });
}
/* Lodos islandContours: marching squares on the height, chained into continuous polylines */
function kiyiKonturlari(J) {
  const cell = KIYI.hucre, n = J.n, W = J.W, x0 = J.x0, z0 = J.z0, V = J.V;
  const pos = new Map(), adj = new Map();
  const hId = (i, j) => (j * W + i) * 2, vId = (i, j) => (j * W + i) * 2 + 1;
  const put = (id, ia, ja, ib, jb) => {
    if (pos.has(id)) { return; }
    const va = V[ja * W + ia], vb = V[jb * W + ib], s = va / (va - vb);
    pos.set(id, [x0 + (ia + (ib - ia) * s) * cell, z0 + (ja + (jb - ja) * s) * cell]);
  };
  const link = (e1, e2) => {
    if (!adj.has(e1)) { adj.set(e1, []); } if (!adj.has(e2)) { adj.set(e2, []); }
    adj.get(e1).push(e2); adj.get(e2).push(e1);
  };
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const v0 = V[j * W + i], v1 = V[j * W + i + 1], v2 = V[(j + 1) * W + i + 1], v3 = V[(j + 1) * W + i];
      const s0 = v0 > 0, s1 = v1 > 0, s2 = v2 > 0, s3 = v3 > 0;
      const cr = [];
      if (s0 !== s1) { put(hId(i, j), i, j, i + 1, j); cr.push(hId(i, j)); }
      if (s1 !== s2) { put(vId(i + 1, j), i + 1, j, i + 1, j + 1); cr.push(vId(i + 1, j)); }
      if (s3 !== s2) { put(hId(i, j + 1), i, j + 1, i + 1, j + 1); cr.push(hId(i, j + 1)); }
      if (s0 !== s3) { put(vId(i, j), i, j, i, j + 1); cr.push(vId(i, j)); }
      if (cr.length === 2) { link(cr[0], cr[1]); }
      else if (cr.length === 4) {
        const c = (v0 + v1 + v2 + v3) > 0;
        if (c === s0) { link(cr[0], cr[1]); link(cr[2], cr[3]); } else { link(cr[0], cr[3]); link(cr[1], cr[2]); }
      }
    }
  }
  const seen = new Set(), lines = [];
  const walk = (start) => {
    const line = [start]; seen.add(start);
    let prev = -1, cur = start;
    for (;;) {
      const nb = adj.get(cur).filter((x) => x !== prev && !seen.has(x));
      if (!nb.length) { break; }
      prev = cur; cur = nb[0]; seen.add(cur); line.push(cur);
    }
    return line;
  };
  adj.forEach((l, k) => { if (l.length === 1 && !seen.has(k)) { lines.push({ ids: walk(k), closed: false }); } });
  adj.forEach((l, k) => { if (!seen.has(k)) { lines.push({ ids: walk(k), closed: true }); } });
  const TS = KIYI.TS;
  const owner = (q) => q[0] >= J.cx0 && q[0] < J.cx0 + TS && q[1] >= J.cz0 && q[1] < J.cz0 + TS;
  const out = [];
  lines.forEach((L0) => {
    let run = [];
    const flush = (closed) => { if (run.length > 6) { out.push({ pts: run, closed: closed }); } run = []; };
    let broken = false;
    L0.ids.forEach((id) => { const q = pos.get(id); if (owner(q)) { run.push(q); } else { broken = true; flush(false); } });
    flush(L0.closed && !broken);
  });
  return out;
}
/* Lodos buildShoreCurls, karo için */
function kiyiAgi(lines, J) {
  const pos = [], nrm = [], uv = [], seed = [], endf = [], idx = [];
  const TS = KIYI.TS, kenar = (q) => Math.min(q[0] - J.cx0, J.cx0 + TS - q[0], q[1] - J.cz0, J.cz0 + TS - q[1]) < 2 * KIYI.hucre;
  lines.forEach((line) => {
    const pts = resampleLine(line.pts, line.closed, 3.0);
    if (pts.length < 14) { return; }
    let total = 0;
    for (let k = 1; k < pts.length; k++) { total += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]); }
    const kb = kenar(line.pts[0]), ks = kenar(line.pts[line.pts.length - 1]);
    let vacc = 0;
    const base = pos.length / 2;
    for (let k = 0; k < pts.length; k++) {
      const q = pts[k];
      if (k > 0) { vacc += Math.hypot(q[0] - pts[k - 1][0], q[1] - pts[k - 1][1]); }
      const e = 1.5, gx = islandH(q[0] + e, q[1]) - islandH(q[0] - e, q[1]), gz = islandH(q[0], q[1] + e) - islandH(q[0], q[1] - e);
      const gl2 = Math.hypot(gx, gz) || 1;
      const ef = line.closed ? 1 : (kb ? 1 : smoothstep(0, 12, vacc)) * (ks ? 1 : smoothstep(0, 12, total - vacc));
      for (let j = 0; j <= CURL_M; j++) {
        pos.push(q[0], q[1]); nrm.push(-gx / gl2, -gz / gl2); uv.push(j / CURL_M, vacc); seed.push(0.11); endf.push(ef);
      }
    }
    const cnt = pts.length, segs = line.closed ? cnt : cnt - 1;
    for (let k = 0; k < segs; k++) {
      const c0 = base + k * (CURL_M + 1), c1 = base + ((k + 1) % cnt) * (CURL_M + 1);
      for (let j = 0; j < CURL_M; j++) { idx.push(c0 + j, c1 + j, c1 + j + 1, c0 + j, c1 + j + 1, c0 + j + 1); }
    }
  });
  if (!idx.length) { return null; }
  return mesh([{ loc: 0, size: 2, data: new Float32Array(pos) }, { loc: 1, size: 2, data: new Float32Array(nrm) },
    { loc: 2, size: 2, data: new Float32Array(uv) }, { loc: 3, size: 1, data: new Float32Array(seed) },
    { loc: 4, size: 1, data: new Float32Array(endf) }], new Uint32Array(idx));
}
function kiyiCiz(sun, sunCol) {
  const kiyi = !dunyaDisi() && cam.pos[1] < 400 && KIYI.karo.size > 0;
  if (!kiyi && !SPILL.list.length) { return; }
  if (!RES.curlStrip) { RES.curlStrip = buildCurlStrip(); }
  gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
  gl.enable(gl.DEPTH_TEST); gl.depthMask(false); gl.disable(gl.CULL_FACE);
  const p = PROG.curl.use();
  p.m4('uViewProj', cam.viewProjRel).f('uFC', cam.fc).v3a('uCamPos', cam.pos).v3a('uSunDir', sun).v3a('uSunColor', sunCol).f('uSunIntensity', 20.0)
   .f('uSkyMips', RES.sky.mips).f('uTime', state.time).tex('uSky', RES.sky.tex, gl.TEXTURE_CUBE_MAP).tex('uFoamTex', RES.foamTex)
   .tex('uDispW0', RES.cascades[0].disp).tex('uDispW1', (RES.cascades[1] || RES.cascades[0]).disp)
   .v2('uWaterL', RES.cascades[0].L, (RES.cascades[1] || RES.cascades[0]).L);
  if (kiyi) {
    p.v2('uOff', 0, 0).f('uMode', 0).f('uShoreH', SHORE.A * 1.5 * Math.pow(16 / CURL_DEPTH, 0.25) * 0.5).f('uShoreW', SHORE.W).f('uContourD', CURL_DEPTH);
    const TS = KIYI.TS, H = DUNYA.HALF;
    for (const t of KIYI.karo.values()) {
      if (!t.mesh) { continue; }
      const cxw = -H + (t.ti + 0.5) * TS, czw = H - (t.tj + 0.5) * TS;
      if (Math.hypot(cxw - cam.pos[0], czw - cam.pos[2]) > 3400) { continue; }
      drawMesh(t.mesh, gl.TRIANGLES);
    }
  }
  for (let i = 0; i < SPILL.list.length; i++) {
    const s = SPILL.list[i];
    p.f('uMode', 1).v4('uInst', s.x, s.z, s.y, s.len).v4('uInstP', s.dx, s.dz, s.H, s.life);
    drawMesh(RES.curlStrip, gl.TRIANGLES);
  }
  gl.disable(gl.BLEND);
}

/* ---------------- amfibi şamandıra modeli (c172p-pontoon.ac) ---------------- */
const SMD = { hazir: false, vao: null, obj: [], anims: [], spin: null, sig: Object.create(null), tex: [], acc: M4.create(), an: M4.create(), M: M4.create(), nm: new Float32Array(9), tm: M4.create() };
function samandiraYukle() {
  const pk = veriHazir('samandira');
  if (!pk) { note('samandira paketi yok'); return; }
  const meta = pk.meta, vb = veriParca('samandira', 'verts');
  const f = new Float32Array(vb.buffer.slice(vb.byteOffset, vb.byteOffset + vb.byteLength));
  SMD.vao = gl.createVertexArray();
  gl.bindVertexArray(SMD.vao);
  const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, f, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
  gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 32, 12);
  gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 32, 24);
  gl.bindVertexArray(null);
  SMD.meta = meta;
  SMD.obj = meta.objects.map((o) => {
    const mat = meta.materials[o.mat] || { rgb: [1, 1, 1], emis: [0, 0, 0] };
    const key = o.tex !== null ? meta.textures[o.tex] : '';
    const metalik = /Axle|strut|damper|Rtarm|Wire|Cable|Tube|Screws|Catch/i.test(o.name);
    return { name: o.name, v0: o.v0, n: o.n, key: key, rgb: key ? [1, 1, 1] : mat.rgb, emis: mat.emis || [0, 0, 0],
      rough: /floats/.test(key) ? 0.34 : (metalik ? 0.32 : 0.55), metal: metalik ? 0.6 : (/floats/.test(key) ? 0.1 : 0), anims: [] };
  });
  meta.anims.forEach((a, ai) => { a.objs.forEach((nm) => { SMD.obj.forEach((o) => { if (o.name === nm) { o.anims.push(ai); } }); }); });
  SMD.anims = meta.anims;
  SMD.spin = new Float32Array(meta.anims.length);
  resimCoz(veriParca('samandira', 'Models/floats.png')).then((bmp) => {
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
    SMD.floats = tx;
    SMD.hazir = true;
  }).catch((e) => note('samandira doku: ' + e));
}
function smdDoku(key) {
  if (key === 'Models/floats.png') { return SMD.floats; }
  const i = UCAK.meta ? UCAK.meta.textures.indexOf(key) : -1;
  return i >= 0 ? UCAK.tex[i] : null;
}
/* c172p.xml params: gear-amphibious/* (sıkışma ft, konum, yuvarlanma m/s), water-rudder-norm, rudder-pos-norm */
function samandiraSinyal(A, dt) {
  const s = SMD.sig;
  const FTm = 0.3048;
  for (let i = 0; i < 4; i++) {
    const k = 3 + i;
    s['engines/engine[' + k + ']/n1'] = (A.gearComp[i] || 0) / FTm;
    s['engines/engine[' + k + ']/n2'] = A.tekerKonum;
    s['engines/engine[' + k + ']/rpm'] = (A.wheelSpin[i] || 0) * 0.19;
  }
  s['sim/multiplay/generic/float[5]'] = 1 - A.suDumeni;
  s['sim/model/c172p/cockpit/water-rudder-animation'] = 1 - A.suDumeni;
  s['surface-positions/rudder-pos-norm'] = -A.dr / 0.28;
  for (let ai = 0; ai < SMD.anims.length; ai++) {
    const a = SMD.anims[ai];
    if (a.type === 'spin') { SMD.spin[ai] = (SMD.spin[ai] + (s[a.prop] || 0) * a.factor * 6 * dt) % 360; }
  }
}
function smdAnimMat(ai, out) {
  const a = SMD.anims[ai], s = SMD.sig;
  if (a.type === 'spin') { return rotAround(out, a.center, a.axis, SMD.spin[ai] * DEG); }
  const v = s[a.prop] || 0;
  let val = a.interp ? interp(a.interp, v) : v * a.factor + (a['offset-deg'] || a['offset-m'] || 0);
  if (a.ek) { val += interp(a.ek.interp, s[a.ek.prop] || 0); }
  if (a.type === 'translate') { M4.identity(out); out[12] = a.axis[0] * val; out[13] = a.axis[1] * val; out[14] = a.axis[2] * val; return out; }
  return rotAround(out, a.center, a.axis, val * DEG);
}
function smdObjMat(o, base) {
  M4.identity(SMD.acc);
  for (let k = 0; k < o.anims.length; k++) { M4.mul(SMD.acc, smdAnimMat(o.anims[k], SMD.an), SMD.acc); }
  return M4.mul(SMD.M, base, SMD.acc);
}
function samandiraCiz(A, base, p, texUnit, dt) {
  if (!SMD.hazir) { return; }
  samandiraSinyal(A, dt || 0);
  gl.bindVertexArray(SMD.vao);
  for (let i = 0; i < SMD.obj.length; i++) {
    const o = SMD.obj[i];
    const M = smdObjMat(o, base);
    p.unit = texUnit;
    p.m4('uModel', M).m3('uNormalMat', M4.normalMatrix(SMD.nm, M)).v3a('uRgb', o.rgb).v3a('uEmis', o.emis)
     .f('uRough', o.rough).f('uMetal', o.metal).f('uAlpha', 1).f('uGlass', 0).f('uIc', 0).f('uObjA', 0.0);
    const t = o.key ? smdDoku(o.key) : null;
    if (t) { p.tex('uTex', t).f('uHasTex', 1); } else { p.tex('uTex', RES.white).f('uHasTex', 0); }
    gl.drawArrays(gl.TRIANGLES, o.v0, o.n);
  }
  gl.bindVertexArray(null);
}
function samandiraGolge(A, base, mvp) {
  if (!SMD.hazir) { return; }
  const p = PROG.derinlik.use();
  gl.bindVertexArray(SMD.vao);
  for (let i = 0; i < SMD.obj.length; i++) {
    const o = SMD.obj[i];
    p.m4('uMVP', M4.mul(SMD.tm, mvp, smdObjMat(o, base)));
    gl.drawArrays(gl.TRIANGLES, o.v0, o.n);
  }
  gl.bindVertexArray(null);
}
/* şamandıra burnundan kayma serpintisi (Lodos sprayEmit ile; c172p'nin left/right-spray efektinin karşılığı) */
const _SS = { acc: 0, m: M4.create() };
function samandiraSerpinti(dt) {
  const A = OYUN.A;
  if (!A || !A.samandira || !A.suda || OYUN.arac === 'kalyon') { return; }
  const v = A.hidro.vkt;
  if (v < 6) { return; }
  _SS.acc = Math.min(_SS.acc + (v - 6) * 6 * dt, 60);
  const m = ucakMatris(A, _SS.m);
  const fw = [m[0], m[1], m[2]], rt = [m[4], m[5], m[6]];
  const vel = [A.vel[1], -A.vel[2], A.vel[0]];
  while (_SS.acc >= 1) {
    _SS.acc -= 1;
    const side = Math.random() < 0.5 ? -1 : 1;
    const b = FDM.bodyOf(10 + Math.random() * 30, side * 56.889, -46);
    const w = M4.transformPoint([0, 0, 0], m, b);
    const out = 1.2 + Math.random() * 2.5, up = 1.0 + Math.random() * 2.2 + v * 0.05;
    sprayEmit([w[0] + cam.pos[0], w[1] + cam.pos[1], w[2] + cam.pos[2]],
      [vel[0] * 0.4 + rt[0] * side * out + fw[0], up, vel[2] * 0.4 + rt[2] * side * out + fw[2]], 0.22 + Math.random() * 0.35, 0.6 + Math.random() * 0.6);
  }
}

/* ---------------- kalyon kamerası (Lodos updateCamera + drawFrame'deki hız kamerası) ---------------- */
function kalyonKamera(dt, w, h) {
  const d = RES.dyn;
  cam.target = [d.x, d.y + 3.4, d.z];
  const spK = clamp(Math.abs(d.speed) / 22, 0, 1);
  cam.speedK += (spK - cam.speedK) * (1 - Math.exp(-dt * 2.0));
  KALYON.fov += ((42 + 13 * cam.speedK + (d.boosting ? 7 : 0)) * DEG - KALYON.fov) * (1 - Math.exp(-dt * 3.0));
  cam.motion = Math.max(cam.motion, cam.speedK * 0.5);
  if (d.speed > 60) { cam.motion = 1; }
  if (cam.mode === 0 && state.time - cam.lastDrag > 1.2) {
    const want = d.yaw + Math.PI;
    let dd = want - cam.yaw; dd = Math.atan2(Math.sin(dd), Math.cos(dd));
    cam.yaw += dd * (1 - Math.exp(-dt * (1.0 + 2.6 * cam.speedK)));
  }
  const model = KALYON.mAbs;
  const eye = [0, 0, 0];
  let tgt;
  if (cam.mode === 1) {
    const e = M4.transformPoint([0, 0, 0], model, [1.5, 2.95, -5.6]);
    const yaw = d.yaw + cam.deckYaw, p = cam.deckPitch;
    eye[0] = e[0]; eye[1] = e[1]; eye[2] = e[2];
    tgt = [e[0] + Math.sin(yaw) * Math.cos(p) * 60, e[1] + Math.sin(p) * 60, e[2] + Math.cos(yaw) * Math.cos(p) * 60];
  } else {
    const dist = cam.dist * (1 + 0.25 * cam.speedK), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
    cam.pos = [cam.target[0] + Math.sin(cam.yaw) * cp * dist, cam.target[1] + sp * dist, cam.target[2] + Math.cos(cam.yaw) * cp * dist];
    keepCameraClear(model);
    const waterY = RES.buoy.heightAt(cam.pos[0], cam.pos[2]);
    if (cam.pitch > -0.17) { cam.pos[1] = Math.max(cam.pos[1], waterY + 1.1); }
    else if (Math.abs(cam.pos[1] - waterY) < 0.7) { cam.pos[1] = waterY - 0.7; }
    if (!dunyaDisi()) { const g = yerY(cam.pos[0], cam.pos[2]); if (g > 0) { cam.pos[1] = Math.max(cam.pos[1], g + 1.5); } }
    eye[0] = cam.pos[0]; eye[1] = cam.pos[1]; eye[2] = cam.pos[2];
    tgt = cam.target;
  }
  if (CAMFX.shake > 0.002 && SETTINGS.shake !== false && OYUN.ayar.sarsinti) {
    eye[0] += (Math.random() - 0.5) * CAMFX.shake; eye[1] += (Math.random() - 0.5) * CAMFX.shake * 0.6; eye[2] += (Math.random() - 0.5) * CAMFX.shake;
  }
  CAMFX.shake *= Math.exp(-dt * 6.0);
  cam.motion *= Math.pow(0.015, dt);
  const fov = cam.mode === 1 ? 55 * DEG + (KALYON.fov - 42 * DEG) * 0.6 : KALYON.fov;
  cam.near = 0.3;
  kameraBitir(eye, [tgt[0] - eye[0], tgt[1] - eye[1], tgt[2] - eye[2]], [0, 1, 0], fov, w, h);
}
/* Ege kameraGuncelle'nin son bölümü (aynı matris düzeni) */
function kameraBitir(eye, fwd, up, fov, w, h) {
  cam.pos = eye;
  const fl = Math.hypot(fwd[0], fwd[1], fwd[2]) || 1;
  cam.fwd = [fwd[0] / fl, fwd[1] / fl, fwd[2] / fl];
  cam.fovNow = fov;
  cam.aspect = w / h;
  M4.perspective(cam.proj, cam.fovNow, w / h, cam.near, cam.far);
  cam.proj[0] = -cam.proj[0];
  cam.projJ = cam.proj;
  M4.lookAt(cam.view, [0, 0, 0], cam.fwd, up);
  M4.mul(cam.viewProjRel, cam.proj, cam.view);
  M4.invert(cam.invViewProj, cam.viewProjRel);
  cam.invViewProjRot = cam.invViewProj;
  M4.lookAt(cam.viewAbs, cam.pos, [cam.pos[0] + cam.fwd[0], cam.pos[1] + cam.fwd[1], cam.pos[2] + cam.fwd[2]], up);
  cam.fc = 2 / Math.log2(cam.far + 1);
  cam.right = [cam.view[0], cam.view[4], cam.view[8]];
}
function kalyonBakis(dx, dy) {
  if (cam.mode === 1) { cam.deckYaw -= dx * 0.8; cam.deckPitch = clamp(cam.deckPitch - dy * 0.75, -0.6, 0.7); }
  else { cam.yaw -= dx * 0.9; cam.pitch = clamp(cam.pitch + dy * 0.875, -0.55, 1.35); }
  cam.motion = 1; cam.lastDrag = state.time;
}
/* Lodos pollInput + pollPad (kalyon): W/S gaz-fren, A/D dümen, boşluk/Shift nitro, Q drift; kumandada RT/LT, sol çubuk,
   A/RB nitro, B/LB drift, sağ çubuk bakış */
function kalyonGirdi(dt, n) {
  const K = GIRDI.keys;
  let steer = ((K.d || K.arrowright) ? 1 : 0) - ((K.a || K.arrowleft) ? 1 : 0);
  let analog = false;
  let thr = (K.w || K.arrowup) ? 1 : 0, brk = (K.s || K.arrowdown) ? 1 : 0;
  let boost = !!(K[' '] || K.shift), drift = !!K.q;
  if (n) {
    const lx = padDz(n.ax[0], 0.14), rx = padDz(n.ax[2], 0.14), ry = padDz(n.ax[3], 0.14);
    if (Math.abs(lx) > Math.abs(steer)) { steer = lx; analog = true; }
    thr = Math.max(thr, clamp(n.v[7] || 0, 0, 1)); brk = Math.max(brk, clamp(n.v[6] || 0, 0, 1));
    boost = boost || !!n.b[0] || !!n.b[5]; drift = drift || !!n.b[1] || !!n.b[4];
    if (rx || ry) {
      const ryi = OYUN.ayar.tersY ? -ry : ry;
      if (cam.mode === 1) { cam.deckYaw += rx * dt * 2.2; cam.deckPitch = clamp(cam.deckPitch - ryi * dt * 1.4, -0.6, 0.7); }
      else { cam.yaw += rx * dt * 2.6; cam.pitch = clamp(cam.pitch + ryi * dt * 1.6, -0.55, 1.35); }
      cam.lastDrag = state.time; cam.motion = Math.max(cam.motion, 0.6);
    }
  }
  if (GAME.mode === 'countdown') { steer = 0; boost = false; drift = false; thr = 0; brk = 0; }
  INPUT.rudder += (steer - INPUT.rudder) * Math.min(1, dt * (analog ? 14 : 6));
  INPUT.throttle = thr; INPUT.brake = brk; INPUT.boost = boost; INPUT.drift = drift;
}
function kalyonEylem(id) {
  if (id === 'kamera') { cam.mode = 1 - cam.mode; cam.deckYaw = 0; cam.deckPitch = -0.04; if (RES.screen) { RES.screen.taaReset = 1; } mesaj(cam.mode === 1 ? 'güverte kamerası' : 'takip kamerası', 1.5); }
  if (id === 'flapYukari') { restartRace(); }
  if (id === 'merkez') { cam.lastDrag = -99; cam.deckYaw = 0; cam.deckPitch = -0.04; cam.pitch = 0.11; }
  if (id === 'harita') { OYUN.harita = !OYUN.harita; }
  if (id === 'hud') { OYUN.hud = !OYUN.hud; }
  if (id === 'ses') { SES.on = !SES.on; mesaj(SES.on ? 'ses açık' : 'ses kapalı', 1.5); }
}

/* ---------------- kalyon göstergeleri (Lodos updateHUD, Ege şeridinde) ---------------- */
function etiket(id, t) { const e = $(id); if (e && e.textContent !== t) { e.textContent = t; } }
function kalyonHud() {
  const d = RES.dyn, kmh = OYUN.ayar.birim === 'kmh';
  const vAbs = Math.hypot(d.vx, d.vz);
  etiket('hsHiz', 'hız'); etiket('hsAlt', 'süre'); etiket('hsVs', 'şamandıra'); etiket('hsYon', 'rota'); etiket('hAltU', ''); etiket('hVsU', '');
  $('hIas').textContent = d.speed >= HYPER.max ? '∞' : fmtBig(vAbs * (kmh ? 3.6 : 1.94384), kmh ? 0 : 1);
  $('hIasU').textContent = kmh ? 'km/sa' : 'kn';
  const racing = GAME.mode === 'race' || GAME.mode === 'results' || GAME.mode === 'countdown';
  $('hAlt').textContent = racing ? fmtClockT(RACE.t) : '--:--';
  $('hVs').textContent = RACE.done ? 'bitti' : (RACE.next + 1) + '/' + RACE.marks.length;
  let hdg = (d.yaw / DEG) % 360; if (hdg < 0) { hdg += 360; }
  $('hHdg').textContent = String(Math.round(hdg) % 360).padStart(3, '0') + '°';
  $('hThr').textContent = 'nitro ∞' + (d.boosting ? ' ▲' : '') + lightText(vAbs);
  const nAct = RIVALS.filter((r) => r.active).length;
  $('hFlap').textContent = (racing && nAct ? 'sıra ' + racePosition() + '/' + (1 + nAct) + ' · ' : '') + (RACE.best ? 'en iyi ' + fmtClockT(RACE.best) : 'en iyi --');
  $('hGorev').textContent = RACE.dist === undefined || RACE.done ? COURSES[GAME.course].name
    : COURSES[GAME.course].name + ' · şamandıra ' + (RACE.next + 1) + ' · ' + (RACE.dist > 950 ? (RACE.dist / 1000).toFixed(2) + ' km' : Math.round(RACE.dist) + ' m');
  const cd = $('count');
  if (GAME.mode === 'countdown') { cd.textContent = String(Math.max(1, Math.ceil(GAME.countdown))); cd.className = 'on'; }
  else if (GAME.mode === 'race' && RACE.t < 0.9) { cd.textContent = 'BAŞLA'; cd.className = 'on go'; }
  else { cd.className = ''; }
  const recent = OYUN.t < OYUN.mesajT;
  let st;
  if (RACE.done) { st = 'parkur bitti — R ile yeniden'; }
  else if (d.boosting) { st = d.speed > 299792458 ? 'IŞIK HIZI AŞILDI!' : (d.speed > 343 ? 'SES DUVARI AŞILDI!' : 'NİTRO!'); }
  else if (d.drifting) { st = 'drift'; }
  else if (d.speed < -0.3) { st = 'geri geri'; }
  else if (INPUT.throttle < 0.05 && Math.abs(d.speed) < 0.5) { st = (GIRDI.padAktif ? 'RT' : 'W') + ' ile gaz ver'; }
  else { st = (INPUT.throttle > 0.9 ? 'tam yol' : 'yol') + ' · rüzgâr bonusu %' + Math.round(d.windAid * 18); }
  if (HAVA.yagmur > 0.3 && st) { st += ' · yağmur'; }
  if (dunyaDisi()) { st += ' · açık deniz (harita dışı)'; }
  $('hDurum').textContent = st;
  $('hDurum').className = '';
  $('hMesaj').textContent = recent ? OYUN.mesaj : '';
  $('hMesaj').style.opacity = recent ? 1 : 0;
}
function hudEtiketSifirla() { etiket('hsHiz', 'hız'); etiket('hsAlt', 'irtifa'); etiket('hsVs', 'dikey hız'); etiket('hsYon', 'yön'); etiket('hAltU', 'ft'); etiket('hVsU', 'ft/dk'); const cd = $('count'); if (cd) { cd.className = ''; } }
function kalyonMenu(back, sonuc) {
  const it = [];
  const c = () => COURSES[GAME.course];
  if (sonuc && GAME.results) {
    const r = GAME.results;
    it.push({ label: 'Süre', value: () => fmtClockT(r.time || 0) });
    it.push({ label: 'Madalya', value: () => r.medal || '—' });
    it.push({ label: 'En iyi', value: () => (r.record ? 'YENİ REKOR  ' : '') + fmtClockT(RACE.best || r.time || 0) });
    if (r.total > 1) { it.push({ label: 'Sıra', value: () => r.pos + ' / ' + r.total }); }
    it.push({ label: 'Tekrar', act: () => { menuKapat(); yarisBaslat(); } });
    it.push({ label: 'Sonraki parkur', act: () => { selectCourse(1); saveAll(); menuKapat(); yarisBaslat(); } });
  } else {
    it.push({ label: 'Yarışa başla', act: () => { menuKapat(); yarisBaslat(); } });
  }
  it.push({ label: 'Parkur', value: () => c().name + '  ·  ' + bestText(c()), left: () => { selectCourse(-1); saveAll(); }, right: () => { selectCourse(1); saveAll(); } });
  it.push({ label: 'Rakipler', value: () => (GAME.rivals ? 'Açık' : 'Kapalı'), left: () => { GAME.rivals = !GAME.rivals; saveAll(); }, right: () => { GAME.rivals = !GAME.rivals; saveAll(); } });
  it.push({ label: 'Hayalet tekne', value: () => (GAME.ghostOn ? 'Açık' : 'Kapalı'), left: () => { GAME.ghostOn = !GAME.ghostOn; saveAll(); }, right: () => { GAME.ghostOn = !GAME.ghostOn; saveAll(); } });
  it.push({ label: 'Serbest dolaş', act: () => { menuKapat(); serbestKalyon(); } });
  it.push(back);
  const m = RACE.medals || [0, 0, 0];
  if (sonuc && GAME.results) {
    return { baslik: GAME.results.medal ? GAME.results.medal + ' madalya' : 'Parkur bitti', alt: c().name + '\naltın ' + fmtClockT(m[0]) + ' · gümüş ' + fmtClockT(m[1]) + ' · bronz ' + fmtClockT(m[2]), ogeler: it };
  }
  return { baslik: 'Kalyon yarışı', alt: 'Gerçek Ege\'de, Lodos Denizi kalyonuyla · W/S gaz-fren · A/D dümen · boşluk nitro · Q drift\nKumanda: RT/LT gaz-fren · sol çubuk dümen · A nitro · B drift', ogeler: it };
}
function kalyonSonuc() { if (KALYON.oyuncu && OYUN.mod === 'ucus') { menuAc('kalyonSonuc'); } }
function haritaGemiler(ctx, P) {
  ctx.strokeStyle = 'rgba(233,241,246,0.55)'; ctx.lineWidth = 1.5;
  ctx.beginPath();
  RACE.marks.forEach((m, i) => { const q = P(m[0] + WORLD.ox, m[1] + WORLD.oz); if (i === 0) { ctx.moveTo(q[0], q[1]); } else { ctx.lineTo(q[0], q[1]); } });
  ctx.stroke();
  RACE.marks.forEach((m, i) => {
    const q = P(m[0] + WORLD.ox, m[1] + WORLD.oz);
    ctx.fillStyle = (i === RACE.next && !RACE.done) ? '#5ee0de' : (i < RACE.next ? 'rgba(233,241,246,0.35)' : '#e8825a');
    ctx.beginPath(); ctx.arc(q[0], q[1], 3, 0, TAU); ctx.fill();
  });
  const gemi = (dd, col, buyuk) => {
    const q = P(dd.x + WORLD.ox, dd.z + WORLD.oz);
    ctx.save(); ctx.translate(q[0], q[1]); ctx.rotate(dd.yaw);
    ctx.fillStyle = col; ctx.strokeStyle = 'rgba(0,0,0,0.7)'; ctx.lineWidth = 1;
    const s = buyuk ? 9 : 5;
    ctx.beginPath(); ctx.moveTo(0, -s); ctx.lineTo(s * 0.6, s * 0.8); ctx.lineTo(-s * 0.6, s * 0.8); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
  };
  RIVALS.forEach((r) => { if (r.active) { gemi(r.dyn, 'rgb(' + r.def.sail.map((v) => Math.round(Math.min(v, 1) * 255)).join(',') + ')', false); } });
  gemi(RES.dyn, '#e9f1f6', KALYON.oyuncu);
}
/* deniz uçağı iniş puanı: dikey hız, burun açısı (kayma yüzeyi için hafif burun yukarı), yatış, yana kayma */
function suInisPuani(A, lt) {
  const fpm = lt.vs / FDM.FT * 60, e = FDM.euler(A);
  const pitch = e.pitch / DEG, roll = Math.abs(e.roll / DEG);
  const course = Math.atan2(A.vel[1], A.vel[0]);
  let beta = course - e.heading; beta = Math.abs(Math.atan2(Math.sin(beta), Math.cos(beta)) / DEG);
  const pv = clamp(1 - Math.max(fpm - 150, 0) / 450, 0, 1);
  const pp = clamp(1 - Math.abs(pitch - 5) / 8, 0, 1);
  const pr = clamp(1 - roll / 8, 0, 1);
  const pb = clamp(1 - beta / 15, 0, 1);
  const tek = A.tekerKonum > 0.5 ? 0 : 1;
  const sc = Math.round(100 * (0.45 * pv + 0.25 * pp + 0.15 * pr + 0.15 * pb) * tek);
  return { sc: sc, msg: 'su inişi · ' + Math.round(fpm) + ' ft/dk · burun ' + pitch.toFixed(1) + '° · yana kayma ' + beta.toFixed(0) + '°' + (tek ? '' : ' · TEKERLER AÇIKTI') };
}
function gemiHalkalari() {
  const ad = ['lider kalyon', 'ikinci kalyon', 'üçüncü kalyon'];
  return fleet().slice(0, 3).map((d, i) => ({ x: d.x + WORLD.ox, z: d.z + WORLD.oz, y: d.y + 70, ad: ad[i] + ' üstünden alçak geçiş', r: 220, takip: d }));
}

/* ---------------- ses ---------------- */
function sesGuncelle(paused) {
  if (!SES.ctx) { return; }
  if (!AUDIO.ctx) { startAudio(); }
  if (!AUDIO.nodes) { return; }
  GAME.paused = !!paused;
  const A = OYUN.A, kalyon = OYUN.arac === 'kalyon';
  const suY = Math.max(cam.pos[1] - Math.max(dunyaDisi() ? -50 : yerY(cam.pos[0], cam.pos[2]), 0), 0);
  const kokpit = !kalyon && OYUN.kamera === 0;
  LD_AYAR.yakinlik = kalyon ? 1 : (1 - smoothstep(25, 350, suY)) * (kokpit ? 0.35 : 1);
  updateAudio();
  const t = AUDIO.ctx.currentTime, n = AUDIO.nodes, x = AUDIO.x;
  if (!kalyon) {
    // the Lodos wash is the hull through the water: here the floats of the seaplane (same formula)
    const v = A && A.suda ? Math.hypot(A.vel[0], A.vel[1]) : 0;
    const vp = A && A.suda ? Math.max(0, A.w[1]) : 0;
    n.wash[1].gain.setTargetAtTime(clamp(v * 0.045 + vp * 0.6, 0, 0.6), t, 0.1);
    n.rain[1].gain.setTargetAtTime(0, t, 0.5);           // Ege'nin yağmur sesi çalıyor
    if (x) {
      const yakin = Math.hypot(RES.dyn.x - cam.pos[0], RES.dyn.z - cam.pos[2]) < 300 && suY < 120;
      if (!yakin) { x.nextGull = Math.max(x.nextGull, t + 2); x.nextCreak = Math.max(x.nextCreak, t + 2); x.nextSlap = Math.max(x.nextSlap, t + 2); }
    }
  } else if (SES.n && SES.n.rain) {
    SES.n.rain.g.gain.setTargetAtTime(0, SES.ctx.currentTime, 0.4);    // kalyonda Lodos'un yağmuru çalıyor
  }
}

/* ---------------- öz test (Ege ozTest'e eklenir) ---------------- */
function ozTest(ck) {
  ck('deniz_programlar', !!(PROG.ship && PROG.ship.id && PROG.spray && PROG.spray.id && PROG.curl && PROG.curl.id && PROG.foamUpd && PROG.foamUpd.id));
  ck('parkurlar_derin', COURSES.every((c) => yerY(c.bas[0], c.bas[1]) <= -7 && c.marks.every((m) => yerY(m[0], m[1]) <= -7)),
    COURSES.map((c) => c.id + ' ' + c.marks.length).join(', '));
  ck('kopuk_haritasi', !!(RES.foamW && RES.foamW.length === 2));
  ck('fenerler', FENERLER.length > 10, FENERLER.length + ' (' + FENERLER.filter((f) => f.kule).length + ' kule)');
  ck('samandira_modeli', SMD.obj.length > 20, SMD.obj.length);
  // Lodos selfTest: arcade and nitro speeds on the real sea field
  const D = RES.dyn.constructor, dd = new D(), inp = { rudder: 0, throttle: 1, brake: 0, boost: false, drift: false, trim: 0.5 };
  const c0 = COURSES[0];
  dd.x = c0.bas[0]; dd.z = c0.bas[1];
  for (let i = 0; i < 600; i++) { dd.update(1 / 60, RES.buoy, i / 60, state.bearing * DEG, state.windSpeed, inp); }
  const v = Math.hypot(dd.vx, dd.vz) * 1.94384;
  ck('kalyon_hiz', v > 22 && v < 40, +v.toFixed(1));
  inp.boost = true;
  for (let i = 0; i < 180; i++) { dd.update(1 / 60, RES.buoy, 10 + i / 60, state.bearing * DEG, state.windSpeed, inp); }
  const vb = Math.hypot(dd.vx, dd.vz) * 1.94384;
  ck('kalyon_nitro', vb > v + 5, +vb.toFixed(1));
  // collision with the real coast: west of the small island off Urla, sail east into it
  const [ix, iz] = ll2oyun(38.448, 26.750);
  const cc = new D(); cc.x = ix; cc.z = iz; cc.yaw = Math.PI / 2; inp.boost = false;
  let maxH = -99;
  for (let i = 0; i < 2400; i++) { cc.update(1 / 60, RES.buoy, i / 60, 0, 5, inp); collideIslands(cc); maxH = Math.max(maxH, yerY(cc.x, cc.z)); }
  ck('kalyon_kiyi_carpisma', maxH < -1.5, +maxH.toFixed(1));
  // the amphibian floats at rest on the real sea
  const [sx, sz] = ll2oyun(38.415, 27.02);
  const A = FDM.create({ env: DUNYA_ENV, massLb: 2250, samandira: 4, tekerAsagi: 0 });
  FDM.setPose(A, sz, sx, 1.55, 0, 0.03, 0, 0); A.ctl.thr = 0; A.running = false;
  for (let i = 0; i < 240 * 12; i++) { FDM.step(A, 1 / 240); }
  ck('samandira_suda_duruyor', A.suda && Math.abs(A.vel[2]) < 0.15 && !A.damage, 'yükseklik ' + (-A.pos[2]).toFixed(2) + ' m, burun ' + (FDM.euler(A).pitch / DEG).toFixed(1) + '°');
}
