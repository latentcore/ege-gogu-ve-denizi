/* ============================ HAVA ============================
   Rüzgâr: yere yakın logaritmik profil (deniz ve kara pürüzlülüğü farklı), irtifayla dönen ve
   hızlanan rüzgâr, Dryden tipi türbülans (MIL-F-8785C ölçekleri), hamle, güneşli karada termik,
   dağ yamacında rüzgârın kaldırışı/çökmesi. Hazır havalar: Ege'nin gerçek rüzgârları (imbat,
   poyraz, lodos) ve sis, gece, gün batımı. Yağmur, ıslak zemin, şimşek ve gök gürültüsü. */
const HAVA = {
  ad: 'acik', hiz10: 4, yon: 300, hamle: 1.5, turb: 0.3, termik: 0.5, yagmur: 0, yagmurHedef: 0, islak: 0, flash: 0, simsek: false,
  pus: 1.0, sis: 0, sisRenk: [0.6, 0.65, 0.7], qnh: 101325, dT: 0,
  _u: [0, 0, 0], _t: -1, _g: 0, nextFlash: 6, flicker: 0,
};
const HAVALAR = {
  acik: { ad: 'Açık yaz günü', hiz10: 4, yon: 300, hamle: 1.5, turb: 0.25, termik: 0.7, kaplama: 0.18, taban: 1500, tepe: 2700, tip: 0, yagmur: 0, pus: 1.0, sis: 0, simsek: false, saat: 13.5, bulanik: 1.8 },
  imbat: { ad: 'İmbat (öğleden sonra deniz meltemi)', hiz10: 8, yon: 315, hamle: 3, turb: 0.45, termik: 0.8, kaplama: 0.28, taban: 1300, tepe: 2500, tip: 0, yagmur: 0, pus: 1.4, sis: 0, simsek: false, saat: 15.5, bulanik: 2.2 },
  poyraz: { ad: 'Poyraz (sert kuzeydoğu)', hiz10: 12, yon: 40, hamle: 6, turb: 0.8, termik: 0.2, kaplama: 0.12, taban: 1700, tepe: 2300, tip: 0.4, yagmur: 0, pus: 0.7, sis: 0, simsek: false, saat: 11.0, bulanik: 1.4 },
  lodos: { ad: 'Lodos fırtınası', hiz10: 16, yon: 225, hamle: 8, turb: 1.0, termik: 0, kaplama: 0.78, taban: 650, tepe: 3200, tip: 0.6, yagmur: 0.75, pus: 2.4, sis: 0.00004, simsek: true, saat: 14.0, bulanik: 3.5 },
  gunbatimi: { ad: 'Gün batımı', hiz10: 3, yon: 290, hamle: 1, turb: 0.2, termik: 0.1, kaplama: 0.32, taban: 1800, tepe: 2900, tip: 0.2, yagmur: 0, pus: 1.6, sis: 0, simsek: false, saat: -1, bulanik: 2.6 },
  gece: { ad: 'Gece İzmir', hiz10: 2.5, yon: 20, hamle: 0.8, turb: 0.15, termik: 0, kaplama: 0.1, taban: 2000, tepe: 2600, tip: 0.3, yagmur: 0, pus: 1.0, sis: 0, simsek: false, saat: 23.0, bulanik: 1.6 },
  sis: { ad: 'Sisli sabah', hiz10: 1.2, yon: 60, hamle: 0.4, turb: 0.1, termik: 0, kaplama: 0.85, taban: 180, tepe: 520, tip: 1.0, yagmur: 0, pus: 3.0, sis: 0.0011, simsek: false, saat: 7.6, bulanik: 4.0 },
};
function havaUygula(ad, saatDegistir) {
  const h = HAVALAR[ad] || HAVALAR.acik;
  HAVA.ad = ad;
  Object.assign(HAVA, { hiz10: h.hiz10, yon: h.yon, hamle: h.hamle, turb: h.turb, termik: h.termik, yagmurHedef: h.yagmur, pus: h.pus, sis: h.sis, simsek: h.simsek });
  BULUT.kaplama = h.kaplama; BULUT.taban = h.taban; BULUT.tepe = h.tepe; BULUT.tip = h.tip;
  BULUT.yogunluk = ad === 'lodos' ? 1.4 : (ad === 'sis' ? 1.6 : 1.0);
  state.turbidity = h.bulanik;
  if (saatDegistir !== false) {
    if (h.saat >= 0) { state.tod = h.saat; } else { state.tod = gunBatimiSaati() - 0.25; }
  }
  // the sea follows the surface wind (blowing toward = from + 180)
  state.windSpeed = Math.max(0.8, h.hiz10 * 1.05);
  state.bearing = (h.yon + 180) % 360;
  state.fetchKm = ad === 'lodos' ? 300 : (ad === 'poyraz' ? 140 : 60);
  state.swellHs = ad === 'lodos' ? 2.2 : (ad === 'poyraz' ? 0.8 : 0.4);
  state.swellBearing = ad === 'lodos' ? 40 : 160;
  if (RES.cascades && RES.cascades.length) { rebuildSpectra(); }
  if (typeof GOK !== 'undefined') { GOK.cubeDirty = 6; GOK.cubeFace = 0; }
}
function gunBatimiSaati() {
  // search the sun altitude crossing for today's date
  const keep = state.tod;
  let best = 17;
  for (let t = 15; t < 21; t += 0.05) { state.tod = t; updateAstronomy(); if (sky.sun[1] < 0) { best = t; break; } }
  state.tod = keep; updateAstronomy();
  return best;
}
/* mean wind (game axes, m/s, the air's velocity) at height h AGL */
function havaOrtalama(hAgl, kara, out) {
  const z0 = kara ? 0.25 : 0.0004;
  const hh = Math.max(hAgl, 0.5);
  let k = Math.log((hh + z0) / z0) / Math.log((10 + z0) / z0);
  k = Math.min(k, 1.8) * (1 + Math.min(Math.max(hAgl - 600, 0) / 3000, 1) * 0.6);
  const veer = Math.min(Math.max(hAgl, 0) / 1500, 1) * 20 * DEG;
  const to = (HAVA.yon + 180) * DEG + veer;
  const sp = HAVA.hiz10 * k;
  out[0] = Math.sin(to) * sp; out[1] = 0; out[2] = Math.cos(to) * sp;
  return out;
}
HAVA.ruzgarYukseklikte = function (h) { return havaOrtalama(h, false, [0, 0, 0]); };
/* Dryden-like turbulence: three first-order filtered noises with MIL-F-8785C scale lengths */
function havaTurbAdim(t, hAgl, V) {
  if (t === HAVA._t) { return; }
  const dt = HAVA._t < 0 ? 0.01 : Math.min(Math.max(t - HAVA._t, 0), 0.1);
  HAVA._t = t;
  const h = Math.max(hAgl, 3) / FDM.FT;
  const Lw = h, Lu = h < 1000 ? h / Math.pow(0.177 + 0.000823 * h, 1.2) : 1750;
  const W20 = HAVA.turb * 6 + HAVA.hamle * 0.4;
  const su = h < 1000 ? W20 * 0.1 / Math.pow(0.177 + 0.000823 * h, 0.4) : W20 * 0.1 * 1.6;
  const sw = h < 1000 ? 0.1 * W20 : su;
  const Vf = Math.max(V, 15) / FDM.FT;
  const g = () => { let s = 0; for (let i = 0; i < 4; i++) { s += Math.random() - 0.5; } return s * 1.73; };
  const fu = Math.exp(-Vf * dt / Lu), fw = Math.exp(-Vf * dt / Math.max(Lw, 30));
  HAVA._u[0] = HAVA._u[0] * fu + Math.sqrt(1 - fu * fu) * su * g() * FDM.FT * 1.0;
  HAVA._u[2] = HAVA._u[2] * fu + Math.sqrt(1 - fu * fu) * su * g() * FDM.FT * 1.0;
  HAVA._u[1] = HAVA._u[1] * fw + Math.sqrt(1 - fw * fw) * sw * g() * FDM.FT * 1.0;
  // slow gust envelope
  HAVA._g += (Math.random() - 0.5) * dt * 0.8; HAVA._g *= Math.exp(-dt * 0.15);
}
/* FDM hook: wind as NED vector at (n, e, hMSL) */
HAVA.ruzgarNED = function (n, e, h, t, out) {
  const g = yerY(e, n), agl = Math.max(h - Math.max(g, 0), 0), kara = g > 0.5;
  const m = havaOrtalama(agl, kara, [0, 0, 0]);
  havaTurbAdim(t, agl, 50);
  const gust = 1 + clamp(HAVA._g, -0.5, 0.5) * HAVA.hamle / Math.max(HAVA.hiz10, 1);
  let wx = m[0] * gust + HAVA._u[0], wz = m[2] * gust + HAVA._u[2], wy = HAVA._u[1];
  // orographic: the slope under the air deflects it up or down
  if (kara && agl < 1500) {
    const nr = yerNormal(e, n, [0, 0, 0]);
    const slopeX = -nr[0] / Math.max(nr[1], 0.2), slopeZ = -nr[2] / Math.max(nr[1], 0.2);
    wy += (m[0] * slopeX + m[2] * slopeZ) * Math.exp(-agl / 350) * 0.9;
  }
  // thermals over sunlit land
  if (kara && HAVA.termik > 0 && GOK.sun[1] > 0.15 && agl < 2200 && h < BULUT.taban + 100) {
    const s = Math.sin(e * 0.0021 + 1.3) * Math.sin(n * 0.0019 + 0.7) + Math.sin(e * 0.0047 + n * 0.0031 + t * 0.002) * 0.6;
    const th = s > 0.75 ? (s - 0.75) * 6.0 : -0.35 * (0.75 - s) * 0.4;
    wy += th * HAVA.termik * GOK.sun[1] * smoothstep(20, 200, agl) * (1 - smoothstep(1600, 2200, agl));
  }
  out[0] = wz; out[1] = wx; out[2] = -wy;
  return out;
};
HAVA.kiyiDalga = function () {
  const hs = state.sea ? state.sea.hs : 1;
  return { A: clamp(0.2 + hs * 0.3, 0.15, 1.6), W: TAU / clamp((state.sea ? state.sea.tp : 6) * 0.9, 5, 12) };
};
function havaGuncelle(dt) {
  HAVA.yagmur += (HAVA.yagmurHedef - HAVA.yagmur) * (1 - Math.exp(-dt * 0.3));
  HAVA.islak += ((HAVA.yagmur > 0.15 ? 1 : 0) - HAVA.islak) * (1 - Math.exp(-dt * (HAVA.yagmur > 0.15 ? 0.04 : 0.008)));
  HAVA.flash *= Math.exp(-dt * 9.0);
  if (HAVA.simsek) {
    HAVA.nextFlash -= dt;
    if (HAVA.nextFlash <= 0) {
      HAVA.flash = 1.0; HAVA.flicker = 0.12 + Math.random() * 0.15;
      SES.gokGurultusu(0.8 + Math.random() * 3.0, 0.6 + Math.random() * 0.4);
      HAVA.nextFlash = 5 + Math.random() * 12;
    }
    if (HAVA.flicker > 0) { HAVA.flicker -= dt; if (HAVA.flicker <= 0) { HAVA.flash = Math.max(HAVA.flash, 0.7); } }
  }
  HAVA.sisRenk = [0.55 + 0.3 * Math.max(GOK.sun[1], 0), 0.6 + 0.3 * Math.max(GOK.sun[1], 0), 0.68 + 0.25 * Math.max(GOK.sun[1], 0)].map((v) => v * 20 * 0.06 * smoothstep(-0.1, 0.2, GOK.sun[1]) + 0.0004);
}

/* ============================ GÖSTERGELER ============================
   Ibreler gerçekteki gibi gecikmeli ve hatalı: altimetre basınç ayarlı, VSI birkaç saniye geride,
   manyetik pusula dönüşte ve ivmelenmede saşar, yön göstergesi cayro. */
const GOSTERGE = { ias: 0, alt: 0, vsi: 0, aiPitch: 0, aiRoll: 0, hi: 0, mag: 0, magV: 0, turn: 0, ball: 0, bug: 0, qnhInHg: 29.92 };
const SAPMA = 5.6; // magnetic declination, Izmir 2026 (east)
function gostergeGuncelle(A, dt) {
  const g = GOSTERGE, e = FDM.euler(A);
  const k = (tau) => 1 - Math.exp(-dt / tau);
  g.ias += (A.ias / FDM.KT - g.ias) * k(0.15);
  // altimeter: pressure altitude corrected with the set QNH
  const atm = FDM.atmos(-A.pos[2], HAVA.dT, HAVA.qnh);
  const pAlt = 145366.45 * (1 - Math.pow(atm.p / 101325, 0.190284));
  const setAdj = (g.qnhInHg - 29.92) * 1000;
  g.alt += (pAlt + setAdj - g.alt) * k(0.25);
  g.vsi += (-A.vel[2] / FDM.FT * 60 - g.vsi) * k(1.6);
  g.aiPitch += (e.pitch * 57.2958 - g.aiPitch) * k(0.05);
  g.aiRoll += (e.roll * 57.2958 - g.aiRoll) * k(0.05);
  const hdg = ((e.heading * 57.2958 - SAPMA) % 360 + 360) % 360;
  let dh = hdg - g.hi; dh = ((dh + 540) % 360) - 180; g.hi = (g.hi + dh * k(0.08) + 360) % 360;
  // magnetic compass: northerly turning error and lag
  const turnErr = Math.sin(e.roll) * Math.cos(e.heading) * 25;
  let dm = (hdg + turnErr) - g.mag; dm = ((dm + 540) % 360) - 180;
  g.magV += dm * dt * 6 - g.magV * dt * 2.5; g.mag = (g.mag + g.magV * dt + 360) % 360;
  g.turn += (A.turnRate / (3 * DEG) - g.turn) * k(0.3);
  g.ball += (-A.slip * 8 - g.ball) * k(0.2);
}
