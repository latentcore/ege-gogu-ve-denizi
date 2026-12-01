/* ============================ GİRDİ ============================
   Xbox kumandası (standart eşleme ya da ham XInput düzeni; Lodos'taki normalleştirme): sol çubuk
   lövye (üstel eğri + ölü bölge), LT/RT dümen pedalları, LB/RB gaz, A fren (pedalla ayrık),
   B/Y flap, yön tuşları trim / otopilot / ışık, sağ çubuk bakış. Çift motorlu ve tetik
   titreşimi: stall öncesi silkelenme, teker değmesi, motor. Klavye ve fare tam karşılık.
   «Kolay» zorlukta: dümen koordinasyonu, otomatik trim, stall koruması. */
const GIRDI = {
  keys: Object.create(null), gaz: 0, trim: 0, ail: 0, elev: 0, rud: 0, padAktif: false, atama: null,
  fare: { surukle: false, x: 0, y: 0 }, burst: [0, 0], burstSon: 0,
  eylemler: [
    { id: 'fren', ad: 'Fren (basılı tut)', key: ' ', pad: 0 },
    { id: 'flapAsagi', ad: 'Flap indir', key: 'f', pad: 1 },
    { id: 'flapYukari', ad: 'Flap kaldır', key: 'r', pad: 3 },
    { id: 'kamera', ad: 'Kamera', key: 'c', pad: 2 },
    { id: 'park', ad: 'Park freni', key: 'p', pad: 10 },
    { id: 'merkez', ad: 'Bakışı ortala', key: 'home', pad: 11 },
    { id: 'trimAsagi', ad: 'Trim burun aşağı', key: 'pageup', pad: 12 },
    { id: 'trimYukari', ad: 'Trim burun yukarı', key: 'pagedown', pad: 13 },
    { id: 'otopilot', ad: 'Otopilot', key: 'a', pad: 14 },
    { id: 'isik', ad: 'İniş farı', key: 'l', pad: 15 },
    { id: 'harita', ad: 'Harita', key: 'm', pad: 8 },
    { id: 'tekrar', ad: 'Anlık tekrar', key: 't', pad: -1 },
    { id: 'mars', ad: 'Marş (basılı tut)', key: 'e', pad: -1 },
    { id: 'duraklat', ad: 'Menü / duraklat', key: 'escape', pad: 9 },
    { id: 'hud', ad: 'Gösterge şeridi', key: 'h', pad: -1 },
    { id: 'ses', ad: 'Ses aç / kapa', key: 'k', pad: -1 },
    { id: 'teker', ad: 'Amfibi teker aç / kapa', key: 'g', pad: -1 },
    { id: 'sudumeni', ad: 'Su dümeni indir / kaldır', key: 'u', pad: -1 },
    { id: 'otonom', ad: 'Otonom pilot devret / geri al', key: 'o', pad: -1 },
  ],
  bind: { key: {}, pad: {} }, prev: [],
};
GIRDI.varsayilan = function () { GIRDI.eylemler.forEach((a) => { GIRDI.bind.key[a.id] = a.key; GIRDI.bind.pad[a.id] = a.pad; }); };
GIRDI.varsayilan();
const PAD_AD = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'Görünüm', 'Menü', 'Sol çubuk tık', 'Sağ çubuk tık', 'Yön yukarı', 'Yön aşağı', 'Yön sol', 'Yön sağ', 'Xbox'];
GIRDI.padAd = (i) => (i < 0 || i === undefined ? '—' : (PAD_AD[i] || ('tuş ' + i)));
GIRDI.tusAd = (k) => ({ ' ': 'Boşluk', escape: 'Esc', arrowup: 'Yukarı ok', arrowdown: 'Aşağı ok', arrowleft: 'Sol ok', arrowright: 'Sağ ok', pageup: 'PgUp', pagedown: 'PgDn', home: 'Home', end: 'End', enter: 'Enter' }[k] || (k && k.length === 1 ? k.toLocaleUpperCase('tr') : (k || '—')));
GIRDI.temizle = function () { GIRDI.keys = Object.create(null); };
GIRDI.atamaBaslat = function (id) { GIRDI.atama = { id: id, cihaz: GIRDI.padAktif ? 'pad' : 'key' }; menuCiz(); };
GIRDI.titresim = function (s, w, ms) {
  GIRDI.burst = [s, w]; GIRDI.burstSon = performance.now() + ms;
};
const PAD = { index: -1, trigSeen: [false, false], norm: null };
function eylemTus(id, k) { return GIRDI.bind.key[id] === k; }
function girdiKur() {
  window.addEventListener('keydown', (e) => {
    if (e.target && e.target.tagName === 'INPUT') { return; }
    const k = e.key.toLowerCase();
    sesBaslat();
    GIRDI.padAktif = false;
    if (GIRDI.atama) {
      e.preventDefault();
      if (k === 'escape') { GIRDI.atama = null; menuCiz(); return; }
      if (GIRDI.atama.cihaz === 'key') {
        const id = GIRDI.atama.id, old = GIRDI.bind.key[id];
        Object.keys(GIRDI.bind.key).forEach((o) => { if (o !== id && GIRDI.bind.key[o] === k) { GIRDI.bind.key[o] = old; } });
        GIRDI.bind.key[id] = k; GIRDI.atama = null; ayarKaydet(); menuCiz();
      }
      return;
    }
    if (MENU.acik) {
      const used = { arrowup: () => menuHareket(-1), arrowdown: () => menuHareket(1), arrowleft: () => menuAyarla(-1), arrowright: () => menuAyarla(1), enter: menuSec, ' ': menuSec, escape: menuGeri, backspace: menuGeri }[k];
      if (used) { e.preventDefault(); used(); }
      return;
    }
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' ', 'pageup', 'pagedown', 'home', 'end'].indexOf(k) >= 0) { e.preventDefault(); }
    GIRDI.keys[k] = true;
    if (e.repeat) { return; }
    eylem(Object.keys(GIRDI.bind.key).find((id) => GIRDI.bind.key[id] === k));
    if (k === 'f1') { GIRDI.gaz = 0; e.preventDefault(); }
    if (k === 'f4') { GIRDI.gaz = 1; e.preventDefault(); }
  });
  window.addEventListener('keyup', (e) => { GIRDI.keys[e.key.toLowerCase()] = false; });
  window.addEventListener('blur', () => { GIRDI.temizle(); if (OYUN.mod === 'ucus' && !MENU.acik) { menuAc('duraklat'); } });
  const cv = $('gl');
  cv.addEventListener('pointerdown', (e) => { sesBaslat(); GIRDI.fare = { surukle: true, x: e.clientX, y: e.clientY }; cv.setPointerCapture(e.pointerId); });
  cv.addEventListener('pointermove', (e) => {
    if (!GIRDI.fare.surukle) { return; }
    const dx = e.clientX - GIRDI.fare.x, dy = e.clientY - GIRDI.fare.y;
    GIRDI.fare.x = e.clientX; GIRDI.fare.y = e.clientY;
    bakisDondur(dx * 0.005, dy * 0.004);
  });
  cv.addEventListener('pointerup', () => { GIRDI.fare.surukle = false; });
  cv.addEventListener('wheel', (e) => { e.preventDefault(); if (OYUN.arac === 'kalyon') { cam.dist = clamp(cam.dist * Math.exp(e.deltaY * 0.0011), 9, 260); return; } OYUN.bakis.zoom = clamp(OYUN.bakis.zoom * Math.exp(e.deltaY * 0.001), OYUN.kamera === 0 ? 0.45 : 0.4, OYUN.kamera === 0 ? 1.25 : 6); }, { passive: false });
  window.addEventListener('gamepadconnected', (e) => { if (PAD.index < 0) { PAD.index = e.gamepad.index; } mesaj('kumanda bağlandı', 2); });
  window.addEventListener('gamepaddisconnected', (e) => { if (e.gamepad.index === PAD.index) { PAD.index = -1; mesaj('kumanda ayrıldı', 3); if (OYUN.mod === 'ucus' && !MENU.acik) { menuAc('duraklat'); } } });
}
function bakisDondur(dx, dy) {
  if (OYUN.arac === 'kalyon') { LD.kalyonBakis(dx, dy); return; }
  const inv = OYUN.ayar.tersY ? -1 : 1;
  if (OYUN.kamera === 2) { OYUN.yorunge.yaw -= dx; OYUN.yorunge.pitch = clamp(OYUN.yorunge.pitch + dy * inv, -0.3, 1.4); }
  else { OYUN.bakis.yaw = clamp(OYUN.bakis.yaw + dx, -2.6, 2.6); OYUN.bakis.pitch = clamp(OYUN.bakis.pitch - dy * inv, -0.9, 0.9); }
}
function eylem(id) {
  const A = OYUN.A;
  if (!id || !A) { return; }
  if (id === 'duraklat') { if (OYUN.tekrar) { tekrarBitir(); return; } if (OYUN.mod === 'ucus') { menuAc('duraklat'); } return; }
  if (OYUN.mod !== 'ucus') { return; }
  if (OYUN.arac === 'kalyon') { LD.kalyonEylem(id); return; }
  if (id === 'flapAsagi') { A.ctl.flapCmd = Math.min(30, A.ctl.flapCmd + 10); sesTek('lever', 0.5); }
  if (id === 'flapYukari') { A.ctl.flapCmd = Math.max(0, A.ctl.flapCmd - 10); sesTek('lever', 0.5); }
  if (id === 'kamera') { OYUN.kamera = (OYUN.kamera + 1) % 4; OYUN.bakis = { yaw: 0, pitch: OYUN.kamera === 0 ? -0.08 : 0, zoom: 1 }; OYUN.gecis = null; RES.screen.taaReset = 1; mesaj(OYUN.kamAd[OYUN.kamera] + ' kamerası', 1.5); }
  if (id === 'park') { A.ctl.parking = !A.ctl.parking; sesTek('lever', 0.5); }
  if (id === 'merkez') { OYUN.bakis.yaw = 0; OYUN.bakis.pitch = OYUN.kamera === 0 ? -0.08 : 0; OYUN.bakis.zoom = 1; }
  if (id === 'otopilot') {
    const AP = OYUN.AP;
    AP.on = !AP.on;
    if (AP.on) {
      const e = FDM.euler(A);
      AP.mode = { lat: 'hdg', vert: 'alt' }; AP.tgt.hdg = e.heading; AP.tgt.alt = -A.pos[2];
      GOSTERGE.bug = ((e.heading / DEG - SAPMA) + 360) % 360;
      AP.cPitch.reset(); AP.cRoll.reset(); AP.cVs.reset();
      mesaj('otopilot: yön ' + Math.round(GOSTERGE.bug) + '°, irtifa ' + Math.round(-A.pos[2] / FDM.FT / 10) * 10 + ' ft', 2.5);
    } else { mesaj('otopilot kapalı', 2); }
    sesTek('click', 0.6);
  }
  if (id === 'isik') { OYUN.isiklar.land = !OYUN.isiklar.land; sesTek('click', 0.5); }
  if (id === 'harita') { OYUN.harita = !OYUN.harita; }
  if (id === 'tekrar') { if (OYUN.tekrar) { tekrarBitir(); } else { tekrarBaslat(); } }
  if (id === 'teker' && A.samandira) { A.tekerAsagi = A.tekerAsagi ? 0 : 1; sesTek('lever', 0.5); mesaj(A.tekerAsagi ? 'amfibi tekerler iniyor (pist için)' : 'amfibi tekerler kalkıyor (su için)', 2.5); }
  if (id === 'sudumeni' && A.samandira) { A.suDumeni = A.suDumeni ? 0 : 1; sesTek('lever', 0.4); mesaj(A.suDumeni ? 'su dümeni indirildi' : 'su dümeni kaldırıldı', 2); }
  if (id === 'otonom') { OTONOM.degistir(); }
  if (id === 'hud') { OYUN.hud = !OYUN.hud; }
  if (id === 'ses') { SES.on = !SES.on; mesaj(SES.on ? 'ses açık' : 'ses kapalı', 1.5); }
}
function padOku() {
  let list = [];
  try { list = navigator.getGamepads ? Array.from(navigator.getGamepads() || []) : []; } catch (e) { list = []; }
  let gp = PAD.index >= 0 ? list[PAD.index] : null;
  if (!gp || !gp.connected) { gp = null; PAD.index = -1; }
  for (const g of list) {
    if (!g || !g.connected || g === gp || !g.buttons || g.buttons.length < 10) { continue; }
    if (!gp || g.buttons.some((b) => b.pressed)) { gp = g; PAD.index = g.index; GIRDI.prev = []; break; }
  }
  return gp;
}
function girdiGuncelle(dt) {
  const A = OYUN.A, K = GIRDI.keys;
  const gp = padOku();
  let ail = 0, elev = 0, rud = 0, brake = 0, analog = false;
  if (gp) {
    const n = normPad(gp), cur = n.b, prev = GIRDI.prev;
    const edge = (i) => i >= 0 && !!cur[i] && !prev[i];
    const dz = (v, d) => { const a = Math.abs(v); return a <= d ? 0 : Math.sign(v) * Math.min((a - d) / (1 - d), 1); };
    const expo = (v, e) => v * (1 - e) + v * v * v * e;
    const lx = expo(dz(n.ax[0], 0.1), 0.45), ly = expo(dz(n.ax[1], 0.1), 0.45), rx = dz(n.ax[2], 0.14), ry = dz(n.ax[3], 0.14);
    const any = cur.some(Boolean) || lx || ly || rx || ry || n.v[6] > 0.05 || n.v[7] > 0.05;
    if (any) { GIRDI.padAktif = true; sesBaslat(); }
    if (GIRDI.atama && GIRDI.atama.cihaz === 'pad') {
      for (let i = 0; i < 17; i++) {
        if (edge(i)) {
          if (i === 1) { GIRDI.atama = null; menuCiz(); break; }
          const id = GIRDI.atama.id, old = GIRDI.bind.pad[id];
          Object.keys(GIRDI.bind.pad).forEach((o) => { if (o !== id && GIRDI.bind.pad[o] === i) { GIRDI.bind.pad[o] = old; } });
          GIRDI.bind.pad[id] = i; GIRDI.atama = null; ayarKaydet(); menuCiz(); break;
        }
      }
    } else if (MENU.acik) {
      if (edge(12)) { menuHareket(-1); } if (edge(13)) { menuHareket(1); } if (edge(14)) { menuAyarla(-1); } if (edge(15)) { menuAyarla(1); }
      if (edge(0)) { menuSec(); } if (edge(1)) { menuGeri(); } if (edge(9)) { if (MENU.ekran === 'duraklat' && !MENU.yigin.length) { menuKapat(); } else { menuGeri(); } }
      if (Math.abs(ly) > 0.5) { MENU.navT -= dt; if (MENU.navT <= 0) { menuHareket(ly > 0 ? 1 : -1); MENU.navT = MENU.navHeld ? 0.12 : 0.35; MENU.navHeld = true; } } else { MENU.navT = 0; MENU.navHeld = false; }
    } else {
      const P = GIRDI.bind.pad;
      for (const a of GIRDI.eylemler) { if (a.id !== 'fren' && a.id !== 'mars' && edge(P[a.id])) { eylem(a.id); } }
      ail = lx; elev = -ly; analog = true;   // stick back (axis +) = yoke back = nose up (command < 0)
      rud = clamp((n.v[7] || 0) - (n.v[6] || 0), -1, 1);
      brake = cur[P.fren] ? 1 : 0;
      if (cur[5]) { GIRDI.gaz = clamp(GIRDI.gaz + dt * 0.5, 0, 1); }
      if (cur[4]) { GIRDI.gaz = clamp(GIRDI.gaz - dt * 0.5, 0, 1); }
      if (cur[P.trimAsagi] && P.trimAsagi >= 12) { GIRDI.trim = clamp(GIRDI.trim + dt * 0.18, -1, 1); }
      if (cur[P.trimYukari] && P.trimYukari >= 12) { GIRDI.trim = clamp(GIRDI.trim - dt * 0.18, -1, 1); }
      if ((rx || ry) && OYUN.arac !== 'kalyon') { bakisDondur(rx * dt * 2.4, ry * dt * 1.8); }
    }
    GIRDI.prev = cur.slice();
  }
  if (!A || MENU.acik || OYUN.mod !== 'ucus') { return; }
  if (OYUN.arac === 'kalyon') { LD.kalyonGirdi(dt, gp ? normPad(gp) : null); return; }
  // keyboard (rates feel like a yoke being moved)
  const kx = (K.arrowright ? 1 : 0) - (K.arrowleft ? 1 : 0), ky = (K.arrowdown ? 1 : 0) - (K.arrowup ? 1 : 0);
  GIRDI.ail += ((kx * 0.75) - GIRDI.ail) * Math.min(1, dt * (kx ? 4 : 6));
  // sign convention (FDM, JSBSim/FlightGear): elevator command < 0 = yoke back = nose up; trim > 0 = nose down
  GIRDI.elev += ((-ky * 0.7) - GIRDI.elev) * Math.min(1, dt * (ky ? 3 : 5));
  if (kx || !analog) { ail = GIRDI.ail; }
  if (ky || !analog) { elev = GIRDI.elev; }
  const kr = (K.x ? 1 : 0) - (K.z ? 1 : 0);
  GIRDI.rud += (kr - GIRDI.rud) * Math.min(1, dt * (kr ? 4 : 6));
  if (kr || !analog) { rud = GIRDI.rud; }
  if (K.w) { GIRDI.gaz = clamp(GIRDI.gaz + dt * 0.45, 0, 1); }
  if (K.s) { GIRDI.gaz = clamp(GIRDI.gaz - dt * 0.45, 0, 1); }
  if (K[GIRDI.bind.key.trimAsagi]) { GIRDI.trim = clamp(GIRDI.trim + dt * 0.18, -1, 1); }
  if (K[GIRDI.bind.key.trimYukari]) { GIRDI.trim = clamp(GIRDI.trim - dt * 0.18, -1, 1); }
  if (K[GIRDI.bind.key.fren]) { brake = 1; }
  // differential braking with pedals
  const c = A.ctl;
  c.brakeL = brake * (rud > 0.3 ? 0.25 : 1); c.brakeR = brake * (rud < -0.3 ? 0.25 : 1);
  c.starter = !!(K[GIRDI.bind.key.mars] || (gp && GIRDI.prev[6] && GIRDI.prev[7] && GIRDI.prev[0]));
  if (c.starter && !A.running) { c.mags = 3; c.mixture = Math.max(c.mixture, 0.9); }
  if (OTONOM.aktif) {
    if (Math.abs(ail) > 0.3 || Math.abs(elev) > 0.3 || Math.abs(rud) > 0.4 || brake) { OTONOM.birak('kumanda sende'); }
    else { OTONOM.adim(A, dt); return; }
  }
  c.thr = GIRDI.gaz;
  c.trim = GIRDI.trim;
  const AP = OYUN.AP;
  if (AP && AP.on) {
    // pilot input disengages it
    if (Math.abs(ail) > 0.35 || Math.abs(elev) > 0.35) { AP.on = false; mesaj('otopilot kapandı (pilot müdahalesi)', 2.5); }
  }
  if (AP && AP.on) { OTOPILOT.step(AP, A, dt); return; }
  c.ail = ail; c.elev = elev; c.rud = rud;
  if (OYUN.zorluk === 'ultra') {
    // ULTRA EASY: attitude limits (no tail strike, no over-bank), runway heading hold, stall-proof pull
    const e = FDM.euler(A);
    const pMax = (A.onGround ? 7 : 10) * DEG, rMax = 30 * DEG;
    if (c.elev < 0) { c.elev *= clamp((pMax - e.pitch) / (3 * DEG), 0, 1); }
    if (e.pitch > pMax) { c.elev = Math.max(c.elev, (e.pitch - pMax) * 4); }
    if (e.pitch < -10 * DEG && c.elev > 0) { c.elev = 0; }
    if (Math.abs(e.roll) > rMax - 5 * DEG && Math.sign(c.ail) === Math.sign(e.roll)) { c.ail *= clamp((rMax - Math.abs(e.roll)) / (5 * DEG), 0, 1); }
    if (Math.abs(e.roll) > rMax) { c.ail = clamp(c.ail - (e.roll - Math.sign(e.roll) * rMax) * 3, -1, 1); }
    if (A.alpha > 0.17 && c.elev < 0) { c.elev *= clamp(1 - (A.alpha - 0.17) / 0.04, 0, 1); }
    if (A.onGround) {
      if (Math.abs(rud) > 0.1 || OYUN.ultraHdg === undefined || Math.hypot(A.vel[0], A.vel[1]) < 2) { OYUN.ultraHdg = e.heading; }
      else { const err = Math.atan2(Math.sin(OYUN.ultraHdg - e.heading), Math.cos(OYUN.ultraHdg - e.heading)); c.rud = clamp(err * 4 - A.w[2] * 1.5, -1, 1); }
    } else { OYUN.ultraHdg = undefined; }
  }
  if (OYUN.zorluk !== 'gercekci' && !A.onGround) {
    // coordinated rudder, auto trim, stall protection
    c.rud = clamp(c.rud - A.slip * 5.0, -1, 1);
    if (Math.abs(elev) < 0.12) { GIRDI.trim = clamp(GIRDI.trim + A.w[1] * 0.15 * dt, -1, 1); }   // nose rising -> trim nose down
    if (A.alpha > 0.22 && c.elev < 0) { c.elev = c.elev * clamp(1 - (A.alpha - 0.22) / 0.06, 0, 1); }
  }
}
function titresimGuncelle(A) {
  if (!OYUN.ayar.titresim) { return; }
  const gp = PAD.index >= 0 ? padOku() : null;
  if (!gp || !gp.vibrationActuator) { return; }
  let strong = 0, weak = 0;
  if (A && OYUN.mod === 'ucus' && !OYUN.durdu) {
    weak = A.running ? 0.04 + 0.05 * clamp(A.rpm / 2700, 0, 1) : 0;
    strong = A.stallWarn > 0.5 ? 0.35 * (0.5 + 0.5 * Math.sin(OYUN.t * 40)) : 0;
    if (A.onGround) { weak += clamp(Math.hypot(A.vel[0], A.vel[1]) / 30, 0, 1) * (A.surface === 'asfalt' ? 0.06 : 0.25); }
  }
  if (performance.now() < GIRDI.burstSon) { strong = Math.max(strong, GIRDI.burst[0]); weak = Math.max(weak, GIRDI.burst[1]); }
  if (strong + weak < 0.01) { return; }
  try {
    const p = gp.vibrationActuator.playEffect('dual-rumble', { startDelay: 0, duration: 120, strongMagnitude: clamp(strong, 0, 1), weakMagnitude: clamp(weak, 0, 1) });
    if (p && p.catch) { p.catch(() => {}); }
  } catch (e) {}
}
