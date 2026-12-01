/* ============================ OYUN ============================
   Kameralar (kokpit, takip, dış yörünge, geçiş), başlangıç noktaları, 5 görev, iniş puanı,
   60 saniyelik anlık tekrar, gösterge şeridi, harita, menüler, ayarların kaydı. */
const OYUN = {
  mod: 'menu', durdu: false, kamera: 0, kamAd: ['kokpit', 'takip', 'dış', 'geçiş'], bakis: { yaw: 0, pitch: -0.08, zoom: 1 },
  yorunge: { yaw: Math.PI * 0.8, pitch: 0.18, dist: 22 }, gecis: null, isiklar: { nav: true, beacon: true, strobe: true, land: false, panel: 1 },
  zorluk: 'kolay', gorev: null, mesaj: '', mesajT: -99, puan: null, kayit: [], kayitT: 0, tekrar: null, harita: false, hud: true,
  ayar: { kalite: -1, hacim: 0.85, tersY: false, sarsinti: true, birim: 'kn', titresim: true, hedefFps: 60, drs: true, zorluk: 'ultra' },
  A: null, AP: null, t: 0,
};
const DEPO = 'egegogu.v1';
function ayarKaydet() {
  try { localStorage.setItem(DEPO, JSON.stringify({ ayar: OYUN.ayar, rekor: OYUN.rekor || {}, bind: GIRDI.bind, v2: true })); } catch (e) {}
}
function ayarYukle() {
  try {
    const s = JSON.parse(localStorage.getItem(DEPO) || 'null');
    if (!s) { return; }
    Object.assign(OYUN.ayar, s.ayar || {}); OYUN.rekor = s.rekor || {};
    if (!s.v2) { OYUN.ayar.zorluk = 'ultra'; }   // one-time switch to the new ultra-easy default
    if (s.bind) { Object.assign(GIRDI.bind.key, s.bind.key || {}); Object.assign(GIRDI.bind.pad, s.bind.pad || {}); }
  } catch (e) {}
}
OYUN.rekor = {};

/* ---------- start points ---------- */
function meydanBul(icao) {
  const list = PIST.list.filter((p) => p.meydan === icao);
  if (!list.length) { return null; }
  list.sort((a, b) => b.L - a.L);
  return list[0];
}
function pistBasi(icao, uc) {
  // position on the runway threshold of end `uc` (0 or 1), facing down the runway
  const r = meydanBul(icao) || PIST.list[0];
  if (!r) { return { x: 0, z: 0, y: 2, hdg: 0 }; }
  const s = uc === 0 ? 40 : r.L - 40;
  const dir = uc === 0 ? 1 : -1;
  const x = r.x1 + r.ux * s, z = r.z1 + r.uz * s;
  return { x: x, z: z, y: yerY(x, z) + 0.12, hdg: Math.atan2(r.ux * dir, r.uz * dir), r: r, uc: uc };   // runway surface
}
function finalNoktasi(icao, uc, nm, aglFt) {
  const r = meydanBul(icao) || PIST.list[0];
  const dir = uc === 0 ? 1 : -1;
  const tx = uc === 0 ? r.x1 + r.ux * r.ap : r.x2 - r.ux * r.ap, tz = uc === 0 ? r.z1 + r.uz * r.ap : r.z2 - r.uz * r.ap;
  const d = nm * 1852;
  const x = tx - r.ux * dir * d, z = tz - r.uz * dir * d;
  const th = uc === 0 ? r.h1 : r.h2;
  return { x: x, z: z, y: th + Math.max(aglFt * FDM.FT, d * Math.tan(3 * DEG)), hdg: Math.atan2(r.ux * dir, r.uz * dir), r: r, uc: uc };
}
/* reset the aircraft somewhere (on the ground if speed 0) */
function ucakKoy(p, speedKt, cfg) {
  const A = OYUN.A;
  const c = cfg || {};
  Object.assign(A, FDM.create({ massLb: c.lb || 2250, fuelLb: c.yakit || 180, running: c.motor !== false, env: DUNYA_ENV, samandira: c.samandira || 0, tekerAsagi: c.teker === undefined ? 1 : c.teker }));
  A.ctl.flapCmd = c.flap || 0; A.flap = c.flap || 0;
  const ground = !speedKt;
  const y = ground ? p.y + (c.samandira ? (p.su ? 1.55 : 2.06) : 1.08) : p.y;
  FDM.setPose(A, p.z, p.x, y, p.hdg, ground ? 0.03 : 0.035, 0, (speedKt || 0) * FDM.KT);
  if (!ground) { A.propOmega = 2250 / 60 * TAU; A.ctl.thr = c.thr !== undefined ? c.thr : 0.55; }
  else { A.ctl.thr = 0; A.propOmega = A.running ? 800 / 60 * TAU : 0; A.ctl.parking = !p.su; }
  OYUN.AP = OTOPILOT.create();
  GIRDI.gaz = A.ctl.thr;
  GIRDI.trim = 0; A.ctl.trim = 0;
  if (!ground) { A.ctl.trim = -0.18; GIRDI.trim = -0.18; }   // a little nose-up trim for cruise
  OYUN.kayit = []; OYUN.puan = null; OYUN.tekrar = null;
  RES.screen && (RES.screen.taaReset = 1);
  _SES.lastTouch = null;
  OYUN.kazaT = null;
  OYUN.t = 0;
  OYUN.arac = 'ucak';
  LD.ucakModu();
  LD.hudEtiketSifirla();
  OTONOM.sifirla();
}
const BASLANGIC = [
  { ad: 'Selçuk-Efes pisti (LTFB)', f: () => ucakKoy(pistBasi('LTFB', 0)) },
  { ad: 'İzmir Adnan Menderes pisti (LTBJ)', f: () => ucakKoy(pistBasi('LTBJ', 0)) },
  { ad: 'Körfez üstünde, 2500 ft', f: () => { const [x, z] = ll2oyun(38.43, 26.95); ucakKoy({ x: x, z: z, y: 2500 * FDM.FT, hdg: 90 * DEG }, 100, { thr: 0.62 }); } },
  { ad: 'Adnan Menderes finali, 6 deniz mili', f: () => ucakKoy(finalNoktasi('LTBJ', 0, 6, 1500), 85, { flap: 10, thr: 0.42 }) },
  { ad: 'Çeşme kıyısı, 1500 ft', f: () => { const [x, z] = ll2oyun(38.33, 26.33); ucakKoy({ x: x, z: z, y: 1500 * FDM.FT, hdg: 60 * DEG }, 95, { thr: 0.6 }); } },
  { ad: 'Sakız boğazı, 3500 ft', f: () => { const [x, z] = ll2oyun(38.36, 26.2); ucakKoy({ x: x, z: z, y: 3500 * FDM.FT, hdg: 30 * DEG }, 105, { thr: 0.65 }); } },
  { ad: 'Amfibi: İnciraltı açığında, suda', f: () => ucakKoy(suNoktasi(38.425, 27.01, 250), 0, { samandira: 4, teker: 0 }) },
  { ad: 'Amfibi: Çeşme koyunda, suda', f: () => ucakKoy(suNoktasi(38.33, 26.28, 330), 0, { samandira: 4, teker: 0 }) },
  { ad: 'Amfibi: Adnan Menderes pistinde', f: () => ucakKoy(pistBasi('LTBJ', 0), 0, { samandira: 4, teker: 1 }) },
  { ad: 'Amfibi: körfez üstünde, 1500 ft', f: () => { const [x, z] = ll2oyun(38.43, 26.95); ucakKoy({ x: x, z: z, y: 1500 * FDM.FT, hdg: 90 * DEG }, 90, { thr: 0.62, samandira: 4, teker: 0 }); } },
];
function suNoktasi(lat, lon, hdgDeg) { const [x, z] = ll2oyun(lat, lon); return { x: x, z: z, y: 0, hdg: hdgDeg * DEG, su: true }; }

/* ---------- missions ---------- */
function halka(lat, lon, ft, ad) { const [x, z] = ll2oyun(lat, lon); return { x: x, z: z, y: ft * FDM.FT, ad: ad, r: 160 }; }
const GOREVLER = [
  { id: 'patern', ad: 'İlk kalkış ve trafik paterni', yer: 'Selçuk-Efes', hava: 'acik', aciklama: 'Kalk, 1000 ft paterni dön, aynı piste in.',
    kur() { const s = pistBasi('LTFB', 0); ucakKoy(s); const r = s.r, d = (k, a) => [s.x + r.ux * k + r.uz * a, s.z + r.uz * k - r.ux * a];
      const g = (p, ad) => ({ x: p[0], z: p[1], y: r.h1 + 1000 * FDM.FT, ad: ad, r: 220 });
      return { halkalar: [g(d(r.L + 1300, 0), 'kalkış ayağı'), g(d(r.L + 1300, -1100), 'yan ayak'), g(d(r.L * 0.5, -1100), 'rüzgâr altı'), g(d(-1300, -1100), 'üs ayağı'), g(d(-1500, 0), 'final')], inis: { icao: 'LTFB' } }; } },
  { id: 'korfez', ad: 'İzmir Körfezi turu', yer: 'Urla → Adnan Menderes', hava: 'imbat', aciklama: 'Körfezin simgelerinin üstünden geç, Adnan Menderes\'e in.',
    kur() { const [x, z] = ll2oyun(38.33, 26.78); ucakKoy({ x: x, z: z, y: 2000 * FDM.FT, hdg: 55 * DEG }, 100, { thr: 0.6 });
      return { halkalar: [halka(38.40, 26.98, 1800, 'İnciraltı'), halka(38.455, 27.08, 1500, 'Karşıyaka'), halka(38.4189, 27.1287, 1500, 'Saat Kulesi'), halka(38.4136, 27.1407, 1700, 'Kadifekale'), halka(38.35, 27.15, 1500, 'Gaziemir')], inis: { icao: 'LTBJ' } }; } },
  { id: 'lodos', ad: 'Lodosta yan rüzgâr inişi', yer: 'Adnan Menderes', hava: 'lodos', aciklama: 'Sert güneybatı rüzgârında, yağmurda pistin ortasına in.',
    kur() { ucakKoy(finalNoktasi('LTBJ', 0, 5, 1500), 85, { flap: 10, thr: 0.45 }); return { halkalar: [], inis: { icao: 'LTBJ' } }; } },
  { id: 'gece', ad: 'Gece inişi', yer: 'Adnan Menderes', hava: 'gece', aciklama: 'İzmir ışıklarının üstünden, PAPI ile süzülüp in.',
    kur() { ucakKoy(finalNoktasi('LTBJ', 0, 7, 2000), 90, { flap: 0, thr: 0.45 }); OYUN.isiklar.land = true; return { halkalar: [], inis: { icao: 'LTBJ' } }; } },
  { id: 'ariza', ad: 'Motor arızası', yer: 'Selçuk-Efes', hava: 'acik', aciklama: 'Motor duruyor. 68 knotta süzül, Selçuk-Efes\'e in.',
    kur() { const f = finalNoktasi('LTFB', 0, 4.2, 3000); f.y = (f.r.h1 || 0) + 2600 * FDM.FT; ucakKoy(f, 80, { thr: 0, motor: false }); OYUN.A.propOmega = 900 / 60 * TAU; return { halkalar: [], inis: { icao: 'LTFB' }, ariza: true }; } },
  { id: 'suinis', ad: 'Körfeze su inişi', yer: 'İzmir Körfezi', hava: 'acik', aciklama: 'Amfibi Martı 180 ile körfeze in: tekerler kapalı, burun hafif yukarı, 150 ft/dk altında.',
    kur() { const [x, z] = ll2oyun(38.432, 26.94); ucakKoy({ x: x, z: z, y: 900 * FDM.FT, hdg: 95 * DEG }, 80, { flap: 20, thr: 0.35, samandira: 4, teker: 0 }); return { halkalar: [], inis: { icao: 'su', su: true } }; } },
  { id: 'kalyongecis', ad: 'Kalyonların üstünden alçak geçiş', yer: 'İzmir Körfezi', hava: 'imbat', aciklama: 'Yarışan üç kalyonun direklerinin üstünden geç, sonra Adnan Menderes\'e in.',
    kur() { const [x, z] = ll2oyun(38.40, 26.98); ucakKoy({ x: x, z: z, y: 800 * FDM.FT, hdg: 40 * DEG }, 95, { thr: 0.55 }); LD.karmaBaslat(); return { halkalar: LD.gemiHalkalari(), inis: { icao: 'LTBJ' } }; } },
];
function gorevBaslat(g) {
  havaUygula(g.hava);
  OYUN.gorev = Object.assign({ tanim: g, sira: 0, t0: 0, bitti: false }, g.kur());
  OYUN.mod = 'ucus';
  mesaj(g.ad + ' — ' + g.aciklama, 6);
}
function mesaj(m, s) { OYUN.mesaj = m; OYUN.mesajT = OYUN.t + (s || 4); }
function gorevGuncelle(A) {
  const G = OYUN.gorev;
  if (!G || G.bitti) { return; }
  if (G.halkalar && G.sira < G.halkalar.length) {
    const h = G.halkalar[G.sira];
    const d = Math.hypot(A.pos[1] - h.x, A.pos[0] - h.z);
    const dy = Math.abs(-A.pos[2] - h.y);
    if (d < h.r && dy < 120) { G.sira++; sesTek('click', 0.8, SES.n && SES.n.master); mesaj(h.ad + ' geçildi (' + G.sira + '/' + G.halkalar.length + ')', 3); GIRDI.titresim(0.3, 0.4, 160); }
  }
}
/* touchdown: score the landing */
OYUN.temas = function (lt) {
  const A = OYUN.A;
  if (!A || OYUN.mod !== 'ucus' || OYUN.tekrar) { return; }
  const x = A.pos[1], z = A.pos[0];
  const r = DUNYA.pistler.length ? PIST.list.find((p) => { const dx = x - p.cx, dz = z - p.cz; return Math.abs(dx * p.ux + dz * p.uz) < p.L / 2 + 30 && Math.abs(-dx * p.uz + dz * p.ux) < p.W / 2 + 15; }) : null;
  const fpm = lt.vs / FDM.FT * 60;
  const e = FDM.euler(A);
  let msg, sc = 0;
  if (!r && lt.su) { const s = LD.suInisPuani(A, lt); sc = s.sc; msg = s.msg; }
  else if (!r) { msg = 'pist dışına temas'; sc = 10; }
  else {
    const along = (x - r.x1) * r.ux + (z - r.z1) * r.uz;
    const fromThr = Math.min(along, r.L - along);
    const cross = Math.abs(-(x - r.x1) * r.uz + (z - r.z1) * r.ux);
    const pv = clamp(1 - Math.max(fpm - 120, 0) / 500, 0, 1);
    const pc = clamp(1 - cross / (r.W * 0.45), 0, 1);
    const pz = fromThr > 120 && fromThr < 520 ? 1 : clamp(1 - Math.min(Math.abs(fromThr - 320), 1200) / 700, 0, 1);
    const pr = clamp(1 - Math.abs(e.roll) / (8 * DEG), 0, 1);
    sc = Math.round(100 * (0.4 * pv + 0.25 * pc + 0.2 * pz + 0.15 * pr));
    msg = Math.round(fpm) + ' ft/dk · merkezden ' + cross.toFixed(1) + ' m · eşikten ' + Math.round(fromThr) + ' m';
  }
  const rank = sc >= 90 ? 'Altın' : (sc >= 75 ? 'Gümüş' : (sc >= 55 ? 'Bronz' : ''));
  OYUN.puan = { sc: sc, rank: rank, msg: msg, t: OYUN.t };
  GIRDI.titresim(clamp(fpm / 500, 0.2, 1), 0.5, 220);
  const G = OYUN.gorev;
  if (G && !G.bitti && (r || (lt.su && G.inis && G.inis.su))) {
    const done = !G.halkalar || G.sira >= G.halkalar.length;
    if (done) {
      G.bitti = true;
      const key = G.tanim.id;
      const best = OYUN.rekor[key] || 0;
      if (sc > best) { OYUN.rekor[key] = sc; ayarKaydet(); }
      mesaj('Görev tamam: ' + G.tanim.ad + ' · ' + sc + ' puan' + (rank ? ' · ' + rank : '') + (sc > best ? ' · YENİ REKOR' : ''), 9);
    } else {
      mesaj('Önce bütün halkalardan geç (' + G.sira + '/' + G.halkalar.length + ')', 4);
    }
  }
};
OYUN.inisFari = function () {
  const A = OYUN.A;
  if (!A || !OYUN.isiklar.land) { return { on: false, p: [0, 0, 0], d: [0, 0, 1] }; }
  const m = ucakMatris(A, M4.create());
  const p = M4.transformPoint([0, 0, 0], m, UCAK.isikPos ? UCAK.isikPos.land : [1, -2, 0.6]);
  const d = [m[0] * 0.99 + m[8] * 0, m[1], m[2]];
  // forward axis of the body (fwd = body x): column 0
  const f = [m[0], m[1] - 0.06, m[2]], l = Math.hypot(f[0], f[1], f[2]);
  return { on: true, p: p, d: [f[0] / l, f[1] / l, f[2] / l] };
};

/* ---------- camera ---------- */
// pilot's eye in the body frame (fwd, right, down): FlightGear c172p default view (0.36 m aft, 0.208 m up of the
// model origin, left seat) converted with body = (X0 - x, y, Z0 - z)
const GOZ = [-0.293, -0.21, -0.514];
function kameraGuncelle(A, dt, w, h, jx, jy) {
  if (OYUN.arac === 'kalyon' && !OYUN.tekrar) { LD.kalyonKamera(dt, w, h); return; }
  const m = ucakMatris(A, M4.create());
  const ap = [A.pos[1], -A.pos[2], A.pos[0]];
  let eye, fwd, up;
  const mode = OYUN.tekrar ? OYUN.tekrar.kam : OYUN.kamera;
  if (mode === 0) {
    // head moves a little with g and turbulence
    const gk = OYUN.ayar.sarsinti ? 1 : 0;
    OYUN.kafa = OYUN.kafa || [0, 0, 0];
    const tgt = [clamp(-A.accB[0] * 0.004, -0.04, 0.04) * gk, clamp(-A.accB[1] * 0.006, -0.05, 0.05) * gk, clamp((A.nz - 1) * 0.02, -0.04, 0.06) * gk];
    for (let i = 0; i < 3; i++) { OYUN.kafa[i] += (tgt[i] - OYUN.kafa[i]) * Math.min(1, dt * 6); }
    const vib = gk * (A.running ? 0.0006 * clamp(A.rpm / 2400, 0, 1) : 0) + (A.onGround ? 0.0015 * clamp(Math.hypot(A.vel[0], A.vel[1]) / 25, 0, 1) : 0);
    const ep = [GOZ[0] + OYUN.kafa[0] + (Math.random() - 0.5) * vib, GOZ[1] + OYUN.kafa[1] + (Math.random() - 0.5) * vib, GOZ[2] + OYUN.kafa[2] + (Math.random() - 0.5) * vib];
    const er = M4.transformPoint([0, 0, 0], m, ep);
    eye = [er[0] + cam.pos[0], er[1] + cam.pos[1], er[2] + cam.pos[2]];
    const y = OYUN.bakis.yaw, p = OYUN.bakis.pitch;
    const bd = [Math.cos(p) * Math.cos(y), Math.cos(p) * Math.sin(y), -Math.sin(p)];
    const wd = [m[0] * bd[0] + m[4] * bd[1] + m[8] * bd[2], m[1] * bd[0] + m[5] * bd[1] + m[9] * bd[2], m[2] * bd[0] + m[6] * bd[1] + m[10] * bd[2]];
    fwd = wd;
    up = [-m[8], -m[9], -m[10]];
    cam.near = 0.05;
  } else if (mode === 1) {
    // chase: behind the aircraft along the flight path, with lag
    const v = [A.vel[1], -A.vel[2], A.vel[0]];
    const sp = Math.hypot(v[0], v[1], v[2]);
    const hf = [m[0], m[1], m[2]];
    let dir = sp > 15 ? [v[0] / sp, v[1] / sp, v[2] / sp] : hf;
    OYUN.takipYon = OYUN.takipYon || dir.slice();
    for (let i = 0; i < 3; i++) { OYUN.takipYon[i] += (dir[i] - OYUN.takipYon[i]) * Math.min(1, dt * 2.5); }
    const d = OYUN.takipYon, dl = Math.hypot(d[0], d[1], d[2]) || 1;
    const back = 19 * OYUN.bakis.zoom, upk = 4.5 * OYUN.bakis.zoom;
    const yaw = OYUN.bakis.yaw, cy = Math.cos(yaw), sy = Math.sin(yaw);
    const bx = d[0] / dl * cy - d[2] / dl * sy, bz = d[0] / dl * sy + d[2] / dl * cy;
    eye = [ap[0] - bx * back, ap[1] - d[1] / dl * back + upk + OYUN.bakis.pitch * 20, ap[2] - bz * back];
    const g = yerY(eye[0], eye[2]);
    eye[1] = Math.max(eye[1], Math.max(g, 0) + 1.2);
    const tgt = [ap[0] + bx * 6, ap[1] + 1.0, ap[2] + bz * 6];
    fwd = [tgt[0] - eye[0], tgt[1] - eye[1], tgt[2] - eye[2]];
    up = [0, 1, 0];
    cam.near = 0.3;
  } else if (mode === 2) {
    const o = OYUN.yorunge;
    const cp = Math.cos(o.pitch), dist = o.dist * OYUN.bakis.zoom;
    eye = [ap[0] + Math.sin(o.yaw) * cp * dist, ap[1] + Math.sin(o.pitch) * dist, ap[2] + Math.cos(o.yaw) * cp * dist];
    const g = yerY(eye[0], eye[2]);
    eye[1] = Math.max(eye[1], Math.max(g, 0) + 1.0);
    fwd = [ap[0] - eye[0], ap[1] + 0.5 - eye[1], ap[2] - eye[2]];
    up = [0, 1, 0];
    cam.near = 0.3;
  } else {
    // fly-by: a fixed point ahead and to the side; jump forward when passed
    const v = [A.vel[1], -A.vel[2], A.vel[0]];
    const sp = Math.max(Math.hypot(v[0], v[2]), 5);
    if (!OYUN.gecis || Math.hypot(OYUN.gecis[0] - ap[0], OYUN.gecis[2] - ap[2]) > 900 || ((OYUN.gecis[0] - ap[0]) * v[0] + (OYUN.gecis[2] - ap[2]) * v[2]) < -sp * 3) {
      const t = 4.5;
      const side = [v[2] / sp, 0, -v[0] / sp];
      const s = Math.random() < 0.5 ? 1 : -1;
      const px = ap[0] + v[0] * t + side[0] * 28 * s, pz = ap[2] + v[2] * t + side[2] * 28 * s;
      OYUN.gecis = [px, Math.max(ap[1] - 6 + Math.random() * 12, Math.max(yerY(px, pz), 0) + 1.6), pz];
    }
    eye = OYUN.gecis.slice();
    fwd = [ap[0] - eye[0], ap[1] - eye[1], ap[2] - eye[2]];
    up = [0, 1, 0];
    cam.near = 0.5;
  }
  if (OYUN.tekrar && OYUN.tekrar.kamPos) { eye = OYUN.tekrar.kamPos(ap, eye); fwd = [ap[0] - eye[0], ap[1] - eye[1], ap[2] - eye[2]]; up = [0, 1, 0]; }
  cam.pos = eye;
  const fl = Math.hypot(fwd[0], fwd[1], fwd[2]) || 1;
  cam.fwd = [fwd[0] / fl, fwd[1] / fl, fwd[2] / fl];
  const zoomFov = mode === 0 ? 62 : (mode === 3 ? 30 : 50);
  cam.fovNow = zoomFov * DEG * (mode === 0 ? OYUN.bakis.zoom : 1);
  cam.aspect = w / h;
  M4.perspective(cam.proj, cam.fovNow, w / h, cam.near, cam.far);
  cam.proj[0] = -cam.proj[0];
  cam.projJ = cam.proj;
  if (jx) { cam.proj[8] += jx; cam.proj[9] += jy; }
  M4.lookAt(cam.view, [0, 0, 0], cam.fwd, up);
  M4.mul(cam.viewProjRel, cam.proj, cam.view);
  M4.invert(cam.invViewProj, cam.viewProjRel);
  cam.invViewProjRot = cam.invViewProj;
  M4.lookAt(cam.viewAbs, cam.pos, [cam.pos[0] + cam.fwd[0], cam.pos[1] + cam.fwd[1], cam.pos[2] + cam.fwd[2]], up);
  cam.fc = 2 / Math.log2(cam.far + 1);
  cam.right = [cam.view[0], cam.view[4], cam.view[8]];
}

/* ---------- replay (last 60 s) ---------- */
function kayitEkle(A, dt) {
  if (OYUN.tekrar) { return; }
  OYUN.kayitT += dt;
  if (OYUN.kayitT < 1 / 30) { return; }
  OYUN.kayitT = 0;
  OYUN.kayit.push({ p: A.pos.slice(), q: A.q.slice(), v: A.vel.slice(), de: A.de, da: A.da, dr: A.dr, fl: A.flap, rpm: A.rpm, gc: A.gearComp.slice(), ws: A.wheelSpin.slice(),
    ctl: { ail: A.ctl.ail, elev: A.ctl.elev, thr: A.ctl.thr, flapCmd: A.ctl.flapCmd, trim: A.ctl.trim, parking: A.ctl.parking, mixture: A.ctl.mixture } });
  if (OYUN.kayit.length > 1800) { OYUN.kayit.shift(); }
}
function tekrarBaslat() {
  if (OYUN.kayit.length < 60) { mesaj('tekrar için kayıt az', 2); return; }
  const A = OYUN.A;
  OYUN.tekrar = { i: 0, f: 0, kayit: OYUN.kayit.slice(), canli: JSON.parse(JSON.stringify({ pos: A.pos, q: A.q, vel: A.vel, w: A.w })), kam: 3, sonKam: 0 };
  mesaj('ANLIK TEKRAR — çıkmak için T', 3);
}
function tekrarBitir() {
  const T = OYUN.tekrar;
  if (!T) { return; }
  const A = OYUN.A;
  A.pos = T.canli.pos; A.q = T.canli.q; A.vel = T.canli.vel; A.w = T.canli.w;
  OYUN.tekrar = null; OYUN.gecis = null;
}
function tekrarAdim(dt) {
  const T = OYUN.tekrar, A = OYUN.A;
  T.f += dt * 30;
  if (T.f >= T.kayit.length - 1) { tekrarBitir(); return; }
  const i = Math.floor(T.f), k = T.f - i, a = T.kayit[i], b = T.kayit[i + 1];
  for (let j = 0; j < 3; j++) { A.pos[j] = a.p[j] + (b.p[j] - a.p[j]) * k; A.vel[j] = a.v[j]; }
  let q = b.q;
  const dq = a.q[0] * q[0] + a.q[1] * q[1] + a.q[2] * q[2] + a.q[3] * q[3];
  const s = dq < 0 ? -1 : 1;
  A.q = [0, 1, 2, 3].map((j) => a.q[j] + (q[j] * s - a.q[j]) * k);
  const ql = Math.hypot(A.q[0], A.q[1], A.q[2], A.q[3]); A.q = A.q.map((v) => v / ql);
  A.de = a.de; A.da = a.da; A.dr = a.dr; A.flap = a.fl; A.rpm = a.rpm; A.propOmega = a.rpm / 60 * TAU; A.gearComp = a.gc; A.wheelSpin = a.ws;
  Object.assign(A.ctl, a.ctl);
  // switch cinematic cameras every few seconds
  if (OYUN.t - T.sonKam > 5) { T.sonKam = OYUN.t; T.kam = [3, 1, 2, 3][Math.floor(Math.random() * 4)]; OYUN.gecis = null; OYUN.yorunge.yaw = Math.random() * TAU; OYUN.yorunge.pitch = 0.05 + Math.random() * 0.3; }
}

/* ---------- HUD ---------- */
function $(id) { return document.getElementById(id); }
function hudGuncelle(A) {
  const g = GOSTERGE, hud = $('hud');
  hud.style.display = (OYUN.mod === 'ucus' && OYUN.hud) ? '' : 'none';
  if (OYUN.mod !== 'ucus') { return; }
  if (OYUN.arac === 'kalyon') { LD.kalyonHud(); return; }
  const kmh = OYUN.ayar.birim === 'kmh';
  $('hIas').textContent = kmh ? Math.round(g.ias * 1.852) : Math.round(g.ias);
  $('hIasU').textContent = kmh ? 'km/sa' : 'kn';
  $('hAlt').textContent = Math.round(g.alt / 10) * 10;
  $('hVs').textContent = (g.vsi >= 0 ? '+' : '') + Math.round(g.vsi / 10) * 10;
  $('hHdg').textContent = String(Math.round(g.hi) % 360).padStart(3, '0') + '°';
  $('hThr').textContent = '%' + Math.round(A.ctl.thr * 100) + ' · ' + Math.round(A.rpm) + ' d/dk';
  $('hFlap').textContent = 'flap ' + Math.round(A.ctl.flapCmd) + '° · trim ' + (A.ctl.trim >= 0 ? '+' : '') + A.ctl.trim.toFixed(2);
  const ap = OYUN.AP && OYUN.AP.on ? 'OTOPİLOT ' + (OYUN.AP.mode.lat === 'hdg' ? 'YÖN ' + Math.round(GOSTERGE.bug) + '° ' : '') + (OYUN.AP.mode.vert === 'alt' ? 'İRT ' + Math.round(OYUN.AP.tgt.alt / FDM.FT / 10) * 10 : '') : '';
  const st = [];
  if (A.ctl.parking) { st.push('PARK FRENİ'); }
  if (A.ctl.brakeL > 0.1 || A.ctl.brakeR > 0.1) { st.push('FREN'); }
  if (A.stallWarn > 0.3) { st.push('STALL'); }
  if (!A.running) { st.push('MOTOR DURDU' + (A.ctl.starter ? ' · MARŞ' : ' · E: marş')); }
  if (A.samandira) {
    st.push(A.tekerAsagi ? (A.tekerKonum > 0.98 ? 'TEKER AÇIK' : 'TEKER İNİYOR') : (A.tekerKonum < 0.02 ? 'TEKER KAPALI' : 'TEKER KALKIYOR'));
    if (A.suda) { st.push('suda ' + Math.round(A.hidro.vkt) + ' kn'); }
  }
  if (ap) { st.push(ap); }
  if (OTONOM.aktif) { st.push('OTONOM · ' + OTONOM.modAd()); }
  if (OYUN.zorluk === 'kolay') { st.push('kolay'); }
  if (OYUN.zorluk === 'ultra') { st.push('ultra kolay'); }
  $('hDurum').textContent = st.join(' · ');
  $('hDurum').className = A.stallWarn > 0.3 || !A.running ? 'uyari' : '';
  const msgOn = OYUN.t < OYUN.mesajT;
  $('hMesaj').textContent = msgOn ? OYUN.mesaj : '';
  $('hMesaj').style.opacity = msgOn ? 1 : 0;
  const P = OYUN.puan;
  if (P && OYUN.t - P.t < 8) { $('hPuan').style.opacity = 1; $('hPuan').innerHTML = '<b>' + P.sc + '</b> iniş puanı' + (P.rank ? ' · ' + P.rank : '') + '<br><small>' + P.msg + '</small>'; }
  else { $('hPuan').style.opacity = 0; }
  // mission arrow to the next ring
  const G = OYUN.gorev;
  let gt = '';
  if (G && G.halkalar && G.sira < G.halkalar.length) {
    const h = G.halkalar[G.sira];
    const dx = h.x - A.pos[1], dz = h.z - A.pos[0];
    const brg = ((Math.atan2(dx, dz) / DEG - SAPMA) + 360) % 360;
    gt = h.ad + ' · ' + (Math.hypot(dx, dz) / 1852).toFixed(1) + ' dm · ' + String(Math.round(brg)).padStart(3, '0') + '° · ' + Math.round(h.y / FDM.FT) + ' ft';
  } else if (G && !G.bitti) { gt = 'iniş: ' + G.inis.icao; }
  $('hGorev').textContent = gt;
}
function haritaCiz(A) {
  const cv = $('harita');
  cv.style.display = OYUN.harita && OYUN.mod === 'ucus' ? 'block' : 'none';
  if (!OYUN.harita) { return; }
  const ctx = cv.getContext('2d'), W = cv.width, H = cv.height;
  if (!OYUN.haritaBg && VT.genelBmp) { OYUN.haritaBg = VT.genelBmp; }
  ctx.fillStyle = '#071019'; ctx.fillRect(0, 0, W, H);
  const span = 2 * DUNYA.HALF, sc = W / span;
  const P = (x, z) => [(x + DUNYA.HALF) * sc, (DUNYA.HALF - z) * sc];
  if (OYUN.haritaBg) { ctx.globalAlpha = 0.95; ctx.drawImage(OYUN.haritaBg, 0, 0, W, H); ctx.globalAlpha = 1; }
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.5;
  PIST.list.forEach((r) => { const a = P(r.x1, r.z1), b = P(r.x2, r.z2); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); });
  ctx.fillStyle = '#e9f1f6'; ctx.font = '600 13px ui-monospace, monospace';
  (PIST.meydanlar || []).forEach((m) => { if (!m.icao) { return; } const p = P(m.x, m.z); ctx.fillText(m.icao, p[0] + 6, p[1] - 6); });
  const G = OYUN.gorev;
  if (G && G.halkalar) { G.halkalar.forEach((h, i) => { const p = P(h.x, h.z); ctx.beginPath(); ctx.arc(p[0], p[1], 6, 0, TAU); ctx.fillStyle = i < G.sira ? 'rgba(233,241,246,.4)' : (i === G.sira ? '#5ee0de' : '#e8825a'); ctx.fill(); }); }
  LD.haritaGemiler(ctx, P);
  OTONOM.haritaCiz(ctx, P);
  const p = P(A.pos[1], A.pos[0]), e = FDM.euler(A);
  ctx.save(); ctx.translate(p[0], p[1]); ctx.rotate(e.heading); if (OYUN.arac === 'kalyon') { ctx.globalAlpha = 0; }
  ctx.fillStyle = '#ffd34d'; ctx.strokeStyle = '#000'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(0, -11); ctx.lineTo(8, 8); ctx.lineTo(0, 4); ctx.lineTo(-8, 8); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
  ctx.fillStyle = 'rgba(233,241,246,.8)'; ctx.fillText('K', W / 2 - 4, 16);
  ctx.fillText('Harita: Sentinel-2 / Copernicus, OSM', 10, H - 10);
}

/* ---------- menus ---------- */
const MENU = { acik: true, ekran: 'ana', odak: 0, ogeler: [], yigin: [], navT: 0, navHeld: false };
function menuTanim(id) {
  const back = { label: 'Geri', act: () => menuGeri() };
  if (id === 'ana' || id === 'duraklat') {
    const it = [];
    if (id === 'duraklat') { it.push({ label: 'Devam et', act: () => menuKapat() }); if (OYUN.arac !== 'kalyon') { it.push({ label: 'Anlık tekrar (son 60 sn)', act: () => { menuKapat(); tekrarBaslat(); } }); } else { it.push({ label: 'Yarışı baştan başlat', act: () => { menuKapat(); LD.yarisBaslat(); } }); } }
    it.push({ label: 'Serbest uçuş', act: () => menuAc2('baslangic') });
    it.push({ label: 'Görevler', act: () => menuAc2('gorevler') });
    it.push({ label: 'Otonom uçuş', act: () => menuAc2('otonom') });
    it.push({ label: 'Kalyon yarışı', act: () => menuAc2('kalyon') });
    it.push({ label: 'Hava', value: () => HAVALAR[HAVA.ad].ad, left: () => havaDongu(-1), right: () => havaDongu(1) });
    it.push({ label: 'Saat', value: () => fmtSaat(state.tod), left: () => saatEkle(-0.5), right: () => saatEkle(0.5) });
    it.push({ label: 'Zorluk', value: () => ({ ultra: 'Ultra kolay', kolay: 'Kolay (yardımlı)', gercekci: 'Gerçekçi' }[OYUN.zorluk] || 'Kolay'), left: () => zorlukDegis(-1), right: () => zorlukDegis(1) });
    it.push({ label: 'Ayarlar', act: () => menuAc2('ayarlar') });
    it.push({ label: 'Kontroller', act: () => menuAc2('kontroller') });
    it.push({ label: 'Tam ekran', value: () => document.fullscreenElement ? 'Açık' : 'Kapalı', act: tamEkran });
    return { baslik: id === 'duraklat' ? 'Duraklatıldı' : 'Ege Göğü ve Denizi', alt: id === 'duraklat' ? '' : 'Gerçek Ege, gerçek fizik · Martı 180, amfibi şamandıra ve Lodos kalyonları', ogeler: it };
  }
  if (id === 'baslangic') {
    return { baslik: 'Serbest uçuş', alt: 'Nereden başlayalım?', ogeler: BASLANGIC.map((b) => ({ label: b.ad, act: () => { OYUN.gorev = null; b.f(); OYUN.mod = 'ucus'; menuKapat(); } })).concat([back]) };
  }
  if (id === 'gorevler') {
    return { baslik: 'Görevler', alt: 'Her görev iniş puanıyla biter. Rekorlar kaydedilir.',
      ogeler: GOREVLER.map((g) => ({ label: g.ad, value: () => (OYUN.rekor[g.id] ? 'en iyi ' + OYUN.rekor[g.id] : g.yer), act: () => { gorevBaslat(g); menuKapat(); } })).concat([back]) };
  }
  if (id === 'ayarlar') {
    const A = OYUN.ayar;
    const tg = (k) => () => { A[k] = !A[k]; ayarUygula(); };
    return { baslik: 'Ayarlar', alt: '', ogeler: [
      { label: 'Görüntü kalitesi', value: () => ['Oto', 'Düşük', 'Orta', 'Yüksek', 'Ultra'][A.kalite + 1], left: () => { A.kalite = (A.kalite + 4) % 5 - 1; ayarUygula(); }, right: () => { A.kalite = (A.kalite + 2) % 5 - 1; ayarUygula(); } },
      { label: 'Hedef kare hızı', value: () => A.hedefFps + ' FPS', left: () => { A.hedefFps = A.hedefFps === 60 ? 30 : 60; ayarUygula(); }, right: () => { A.hedefFps = A.hedefFps === 30 ? 60 : 30; ayarUygula(); } },
      { label: 'Dinamik çözünürlük', value: () => A.drs ? 'Açık' : 'Kapalı', left: tg('drs'), right: tg('drs') },
      { label: 'Ses', value: () => '%' + Math.round(A.hacim * 100), left: () => { A.hacim = clamp(Math.round(A.hacim * 10 - 1) / 10, 0, 1); ayarUygula(); }, right: () => { A.hacim = clamp(Math.round(A.hacim * 10 + 1) / 10, 0, 1); ayarUygula(); } },
      { label: 'Titreşim', value: () => A.titresim ? 'Açık' : 'Kapalı', left: tg('titresim'), right: tg('titresim') },
      { label: 'Ters dikey bakış', value: () => A.tersY ? 'Açık' : 'Kapalı', left: tg('tersY'), right: tg('tersY') },
      { label: 'Kafa sarsıntısı', value: () => A.sarsinti ? 'Açık' : 'Kapalı', left: tg('sarsinti'), right: tg('sarsinti') },
      { label: 'Hız birimi', value: () => A.birim === 'kmh' ? 'km/sa' : 'knot', left: () => { A.birim = A.birim === 'kmh' ? 'kn' : 'kmh'; ayarUygula(); }, right: () => { A.birim = A.birim === 'kmh' ? 'kn' : 'kmh'; ayarUygula(); } },
      back] };
  }
  if (id === 'kontroller') {
    const it = GIRDI.eylemler.map((a) => ({ label: a.ad, value: () => GIRDI.tusAd(GIRDI.bind.key[a.id]) + '   ·   ' + GIRDI.padAd(GIRDI.bind.pad[a.id]), act: () => GIRDI.atamaBaslat(a.id) }));
    it.push({ label: 'Varsayılanlara dön', act: () => { GIRDI.varsayilan(); ayarKaydet(); } });
    it.push(back);
    return { baslik: 'Kontroller', alt: GIRDI.atama ? '«' + GIRDI.eylemler.find((a) => a.id === GIRDI.atama.id).ad + '» için yeni ' + (GIRDI.atama.cihaz === 'pad' ? 'kumanda tuşuna' : 'klavye tuşuna') + ' bas (Esc / B iptal)'
      : 'Kumanda: sol çubuk lövye, LT/RT dümen, LB/RB gaz, sağ çubuk bakış.\nKlavye: oklar lövye, Z/X dümen, W/S gaz. Seçimi kumandayla yaparsan kumanda tuşu değişir.', ogeler: it };
  }
  if (id === 'otonom') { return OTONOM.menu(back); }
  if (id === 'kalyon' || id === 'kalyonSonuc') { return LD.kalyonMenu(back, id === 'kalyonSonuc'); }
  return { baslik: '', alt: '', ogeler: [] };
}
function fmtSaat(v) { const hh = Math.floor(v), mm = Math.floor((v - hh) * 60); return String(hh).padStart(2, '0') + ':' + String(mm).padStart(2, '0'); }
function havaDongu(d) { const k = Object.keys(HAVALAR); havaUygula(k[(k.indexOf(HAVA.ad) + d + k.length) % k.length]); }
function saatEkle(d) { state.tod = ((state.tod + d) % 24 + 24) % 24; GOK.cubeDirty = 6; GOK.cubeFace = 0; }
function zorlukDegis(d) { const Z = ['ultra', 'kolay', 'gercekci']; OYUN.zorluk = Z[(Math.max(Z.indexOf(OYUN.zorluk), 0) + (d || 1) + 3) % 3]; OYUN.ayar.zorluk = OYUN.zorluk; ayarKaydet(); }
function tamEkran() { try { if (!document.fullscreenElement) { document.documentElement.requestFullscreen(); } else { document.exitFullscreen(); } } catch (e) {} }
function menuCiz() {
  const d = menuTanim(MENU.ekran);
  MENU.ogeler = d.ogeler;
  if (MENU.odak >= d.ogeler.length) { MENU.odak = 0; }
  $('mBaslik').textContent = d.baslik; $('mAlt').textContent = d.alt || '';
  const box = $('mOgeler'); box.innerHTML = '';
  d.ogeler.forEach((it, i) => {
    const row = document.createElement('div');
    row.className = 'mrow' + (i === MENU.odak ? ' focus' : '');
    const l = document.createElement('span'); l.textContent = it.label; row.appendChild(l);
    if (it.value) {
      const v = document.createElement('span'); v.className = 'mval';
      if (it.left) { const a = document.createElement('i'); a.textContent = '◀'; a.onclick = (e) => { e.stopPropagation(); MENU.odak = i; it.left(); sesTek('click', 0.6, SES.n && SES.n.master); menuCiz(); }; v.appendChild(a); }
      const t = document.createElement('span'); t.textContent = it.value(); v.appendChild(t);
      if (it.right) { const a = document.createElement('i'); a.textContent = '▶'; a.onclick = (e) => { e.stopPropagation(); MENU.odak = i; it.right(); sesTek('click', 0.6, SES.n && SES.n.master); menuCiz(); }; v.appendChild(a); }
      row.appendChild(v);
    }
    row.onmouseenter = () => { if (MENU.odak !== i) { MENU.odak = i; odakIsaretle(); } };
    row.onclick = () => { MENU.odak = i; menuSec(); };
    box.appendChild(row);
  });
  $('mAyak').textContent = GIRDI.padAktif ? 'A seç · B geri · yön tuşları gez ve değiştir' : 'Enter seç · Esc geri · ok tuşları gez ve değiştir';
}
function odakIsaretle() { const r = $('mOgeler').children; for (let i = 0; i < r.length; i++) { r[i].classList.toggle('focus', i === MENU.odak); } }
function menuAc(ekran) { MENU.acik = true; MENU.ekran = ekran; MENU.odak = 0; MENU.yigin = []; $('menu').classList.add('on'); OYUN.durdu = ekran === 'duraklat'; menuCiz(); }
function menuAc2(ekran) { MENU.yigin.push({ ekran: MENU.ekran, odak: MENU.odak }); MENU.ekran = ekran; MENU.odak = 0; menuCiz(); }
function menuKapat() { MENU.acik = false; $('menu').classList.remove('on'); OYUN.durdu = false; GIRDI.atama = null; GIRDI.temizle(); }
function menuGeri() {
  if (GIRDI.atama) { GIRDI.atama = null; menuCiz(); return; }
  if (MENU.yigin.length) { const s = MENU.yigin.pop(); MENU.ekran = s.ekran; MENU.odak = s.odak; menuCiz(); return; }
  if (MENU.ekran === 'duraklat') { menuKapat(); }
}
function menuHareket(d) { const n = MENU.ogeler.length; if (!n) { return; } MENU.odak = (MENU.odak + d + n) % n; odakIsaretle(); sesTek('click', 0.35, SES.n && SES.n.master); }
function menuAyarla(d) { const it = MENU.ogeler[MENU.odak]; if (!it) { return; } const f = d < 0 ? it.left : it.right; if (f) { f(); menuCiz(); } }
function menuSec() { const it = MENU.ogeler[MENU.odak]; if (!it) { return; } sesTek('click', 0.6, SES.n && SES.n.master); if (it.act) { it.act(); } else if (it.right) { it.right(); } if (MENU.acik) { menuCiz(); } }
function ayarUygula() {
  const A = OYUN.ayar;
  SES.hacim = A.hacim;
  OYUN.zorluk = A.zorluk || OYUN.zorluk;
  kaliteUygula();
  ayarKaydet();
}
