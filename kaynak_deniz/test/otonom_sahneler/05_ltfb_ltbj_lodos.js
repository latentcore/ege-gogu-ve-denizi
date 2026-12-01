(async () => { const E = window.EGE, O = E.OTONOM, bekle = (ms) => new Promise((r) => setTimeout(r, ms)), fps = () => document.getElementById('fps').textContent;
  const rnd = (() => { let a = 20261201; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();
  const bitir = async (maxSn, kosul) => { const t0 = performance.now(); while (performance.now() - t0 < maxSn * 1000) { await bekle(400); const c = O.c; if (!c || !O.aktif || c.mod === 'BITTI' || c.mod === 'DUR' || (kosul && kosul(c))) { break; } } };
  const ozet = (c) => ({ mod: c.mod, sim_dk: +(c.t / 60).toFixed(1), temas_fpm: c.sonuc && c.sonuc.temas !== undefined ? Math.round(c.sonuc.temas) : null, eksen_m: c.sonuc && c.sonuc.xt !== undefined ? +Math.abs(c.sonuc.xt).toFixed(1) : null, park: !!(c.sonuc && c.sonuc.park), su: !!(c.sonuc && c.sonuc.su), pas: c.pas, hasar: E.OYUN.A.damage ? E.OYUN.A.damage.part : null, kaza: !!E.OYUN.kazaT, olaylar: c.olaylar.map((q) => q[1]) });
  E.GIRDI.temizle(); E.menuKapat(); E.HAVA.rnd = rnd; E.havaUygula('lodos'); E.state.tod = 14.0;
  O.hiz = 40; O.menu({}).ogeler[0].act(); E.OYUN.kamera = 1;
  await bitir(260);
  return fps() + ' | ' + JSON.stringify(ozet(O.c));
})()
