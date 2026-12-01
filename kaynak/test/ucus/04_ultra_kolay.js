(async () => {
  // worst case for a beginner: full throttle and the yoke held fully back from the start, ultra easy mode
  const E = window.EGE, bekle = (ms) => new Promise((r) => setTimeout(r, ms));
  E.menuKapat(); E.havaUygula('acik'); E.BASLANGIC[0].f(); E.OYUN.mod = 'ucus'; E.OYUN.kamera = 1;
  E.OYUN.zorluk = 'ultra';
  const A = () => E.OYUN.A;
  A().ctl.parking = false; E.GIRDI.gaz = 1;
  let ilk = null, sonHasar = null, maxPitch = 0, maxAgl = 0, sifirlama = false, t0 = A().t;
  for (let t = 0; t < 40; t += 0.25) {
    E.GIRDI.keys.arrowdown = true;
    await bekle(250);
    const a = A(), e = E.FDM.euler(a), agl = -a.pos[2] - Math.max(E.yerY(a.pos[1], a.pos[0]), 0);
    maxPitch = Math.max(maxPitch, e.pitch * 57.3); maxAgl = Math.max(maxAgl, agl);
    if (a.t < t0 && !ilk) { ilk = { t: t, hasar: sonHasar, mesaj: E.OYUN.mesaj, mod: E.OYUN.mod, menu: E.MENU.acik, durdu: E.OYUN.durdu }; }
    if (a.damage) { sonHasar = a.damage; }
    if (a.t < t0) { sifirlama = true; }
    t0 = a.t;
  }
  E.GIRDI.keys.arrowdown = false;
  return JSON.stringify({ max_burun_derece: +maxPitch.toFixed(1), max_yukseklik_m: +maxAgl.toFixed(0), kaza_sifirlamasi: sifirlama || !!E.OYUN.kazaT, ias_kt: +(A().ias / E.FDM.KT).toFixed(0), ilk_sifirlama: ilk, mesaj: E.OYUN.mesaj, park: A().ctl.parking, gaz: A().ctl.thr, rpm: Math.round(A().rpm) });
})()
