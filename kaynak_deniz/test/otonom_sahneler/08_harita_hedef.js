(async () => { const E = window.EGE, O = E.OTONOM, bekle = (ms) => new Promise((r) => setTimeout(r, ms)), fps = () => document.getElementById('fps').textContent;
  const rnd = (() => { let a = 20261201; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();
  const bitir = async (maxSn, kosul) => { const t0 = performance.now(); while (performance.now() - t0 < maxSn * 1000) { await bekle(400); const c = O.c; if (!c || !O.aktif || c.mod === 'BITTI' || c.mod === 'DUR' || (kosul && kosul(c))) { break; } } };
  const ozet = (c) => ({ mod: c.mod, sim_dk: +(c.t / 60).toFixed(1), temas_fpm: c.sonuc && c.sonuc.temas !== undefined ? Math.round(c.sonuc.temas) : null, eksen_m: c.sonuc && c.sonuc.xt !== undefined ? +Math.abs(c.sonuc.xt).toFixed(1) : null, park: !!(c.sonuc && c.sonuc.park), su: !!(c.sonuc && c.sonuc.su), pas: c.pas, hasar: E.OYUN.A.damage ? E.OYUN.A.damage.part : null, kaza: !!E.OYUN.kazaT, olaylar: c.olaylar.map((q) => q[1]) });
  E.GIRDI.temizle(); E.menuKapat();
  E.BASLANGIC.find((b) => /Amfibi: Adnan Menderes/.test(b.ad)).f(); E.OYUN.mod = 'ucus'; O.hedef = null;
  const r = O.meydanPistleri('LGHI')[0];
  O.hedefSec((r.x1 + r.x2) / 2 + 500, (r.z1 + r.z2) / 2); const h1 = O.hedef.ad;
  const [sx, sz] = E.ll2oyun(38.44, 26.88); O.hedefSec(sx, sz); const h2 = O.hedef.ad, t2 = O.hedef.tip;
  const [kx, kz] = E.ll2oyun(38.40, 27.25); O.hedefSec(kx, kz); const h3 = O.hedef.ad;
  E.OYUN.harita = true; await bekle(800);
  return fps() + ' | ' + JSON.stringify({ meydan: h1, su: h2 + ' / ' + t2, kara_noktasi: h3 });
})()
