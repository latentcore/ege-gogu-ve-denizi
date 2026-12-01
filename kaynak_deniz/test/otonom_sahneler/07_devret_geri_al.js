(async () => { const E = window.EGE, O = E.OTONOM, bekle = (ms) => new Promise((r) => setTimeout(r, ms)), fps = () => document.getElementById('fps').textContent;
  const rnd = (() => { let a = 20261201; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();
  const bitir = async (maxSn, kosul) => { const t0 = performance.now(); while (performance.now() - t0 < maxSn * 1000) { await bekle(400); const c = O.c; if (!c || !O.aktif || c.mod === 'BITTI' || c.mod === 'DUR' || (kosul && kosul(c))) { break; } } };
  const ozet = (c) => ({ mod: c.mod, sim_dk: +(c.t / 60).toFixed(1), temas_fpm: c.sonuc && c.sonuc.temas !== undefined ? Math.round(c.sonuc.temas) : null, eksen_m: c.sonuc && c.sonuc.xt !== undefined ? +Math.abs(c.sonuc.xt).toFixed(1) : null, park: !!(c.sonuc && c.sonuc.park), su: !!(c.sonuc && c.sonuc.su), pas: c.pas, hasar: E.OYUN.A.damage ? E.OYUN.A.damage.part : null, kaza: !!E.OYUN.kazaT, olaylar: c.olaylar.map((q) => q[1]) });
  E.GIRDI.temizle(); E.menuKapat(); E.HAVA.rnd = rnd; E.havaUygula('acik'); E.state.tod = 10.0;
  E.BASLANGIC[2].f(); E.OYUN.mod = 'ucus'; O.hedef = null; O.hiz = 1;
  await bekle(1500);
  const A = E.OYUN.A; E.eylem('otonom');
  const devraldi = O.aktif; await bekle(4000);
  const modA = O.c && O.c.mod, thr1 = A.ctl.thr;
  E.GIRDI.keys.arrowleft = true; await bekle(600); E.GIRDI.keys.arrowleft = false;
  const birakti = !O.aktif, gazEsit = Math.abs(E.GIRDI.gaz - thr1) < 0.15;
  await bekle(1500);
  E.eylem('otonom'); const yeniden = O.aktif; await bekle(3000);
  const modB = O.c && O.c.mod; E.eylem('otonom'); const kapandi = !O.aktif;
  return fps() + ' | ' + JSON.stringify({ devraldi: devraldi, hedef_kendi: O.hedef && O.hedef.ad, mod_ilk: modA, geri_alindi: birakti, gaz_sicramadi: gazEsit, yeniden_devraldi: yeniden, mod_sonra: modB, o_ile_kapandi: kapandi });
})()
