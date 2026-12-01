/* Otonom pilot çekirdeği, tarayıcısız: düz bir dünyada iki pist, taksi yolu, apron ve deniz.
   Uçuşlar: (1) A pistinden kalkış → B'ye iniş → apronda park, rüzgârsız; (2) aynısı 7 m/s yan rüzgârla;
   (3) amfibi: denizde kalkış → başka bir noktaya su inişi; (4) motor arızası: 900 m'de motor durur, en yakın piste süzülür;
   (5) pistte değilken devralma: apron → taksi → kalkış. node otonom_test.js */
global.FDM = require('../js/fdm.js');
const OC = require('../js/otonom_cekirdek.js');
const KT = FDM.KT, DT = 1 / 60, ALT = 4;
const PA = { x1: 0, z1: 0, x2: 0, z2: 1600, L: 1600, W: 30, ux: 0, uz: 1, h1: 0, h2: 0, meydan: 'AAA', d1: '36', d2: '18' };
const PB = { x1: 40000, z1: 10000, x2: 41800, z2: 10000, L: 1800, W: 30, ux: 1, uz: 0, h1: 0, h2: 0, meydan: 'BBB', d1: '09', d2: '27' };
const pistler = [PA, PB];
const taksi = [
  { p: [[39950, 9880], [40500, 9880], [41000, 9880], [41850, 9880]] },
  { p: [[40050, 9880], [40050, 9960]] }, { p: [[41000, 9880], [41000, 9960]] }, { p: [[41750, 9880], [41750, 9960]] },
  { p: [[41000, 9880], [41000, 9760]] },
  { p: [[-120, -40], [-120, 1650]] }, { p: [[-120, 60], [-40, 60]] }, { p: [[-120, 800], [-200, 800]] },
];
const apron = [[41000, 9740], [-220, 800]];
function pistte(x, z) { for (const r of pistler) { const a = (x - r.x1) * r.ux + (z - r.z1) * r.uz, b = (x - r.x1) * r.uz - (z - r.z1) * r.ux; if (a >= 0 && a <= r.L && Math.abs(b) <= r.W / 2) { return true; } } return false; }
function dunya(denizX, ruzgar) {
  const yer = (x, z) => (denizX !== null && x > denizX && x < denizX + 30000 ? -20 : 0);
  const su = (x, z) => yer(x, z) < 0;
  const zemin = (x, z) => (su(x, z) ? 0 : (pistte(x, z) ? 0.12 : 0));
  const env = {
    groundH: (n, e) => zemin(e, n), suY: (n, e) => 0,
    groundN: (n, e, out) => { out[0] = 0; out[1] = 0; out[2] = -1; return out; },
    wind: (n, e, h, t, out) => { out[0] = ruzgar[1]; out[1] = ruzgar[0]; out[2] = 0; return out; },
    surface: (n, e) => (su(e, n) ? 'su' : (pistte(e, n) ? 'asfalt' : 'cim')), dT: 0, qnh: 101325,
  };
  const D = { yer: yer, zemin: zemin, su: su, metar: () => [ruzgar[0], ruzgar[1]], pistler: pistler, graf: OC.grafKur(taksi, pistler), apron: apron };
  return { env: env, D: D };
}
function ucus(ad, o) {
  const W = dunya(o.denizX === undefined ? null : o.denizX, o.ruzgar || [0, 0]);
  const A = FDM.create({ massLb: 2250, fuelLb: 180, running: o.motor !== false, env: W.env, samandira: o.samandira || 0, tekerAsagi: o.teker === undefined ? 1 : o.teker });
  const p = o.bas;
  FDM.setPose(A, p.z, p.x, p.h, p.hdg, 0.03, 0, (p.kt || 0) * KT);
  if (p.kt) { A.propOmega = 2300 / 60 * 2 * Math.PI; A.ctl.thr = 0.6; A.tekerKonum = A.tekerAsagi; }
  const c = OC.yeni(A, W.D, null);
  const ok = OC.basla(c, o.hedef);
  const modlar = []; let enAz = 1e9, maxT = o.sn || 2400, t = 0, son = '';
  for (let i = 0; i < maxT / DT; i++) {
    t = i * DT;
    if (o.ariza && t > o.ariza && A.running) { A.ctl.mags = 0; A.running = false; A.propOmega = 0; }
    OC.adim(c, DT);
    if (o.ariza && t > o.ariza) { A.ctl.mags = 0; A.ctl.thr = 0; }
    for (let k = 0; k < ALT; k++) { FDM.step(A, DT / ALT); }
    if (c.mod !== son) { modlar.push(c.mod + '@' + t.toFixed(0)); son = c.mod; }
    if (c.s.havada && c.mod !== 'KALKIS' && c.mod !== 'DUZLESME') { enAz = Math.min(enAz, c.s.agl); }
    if (A.damage || c.mod === 'BITTI' || c.mod === 'DUR') { break; }
  }
  const r = { ad: ad, basladi: ok, son: c.mod, sure_dk: +(t / 60).toFixed(1), hasar: A.damage ? A.damage.part : null, sonuc: c.sonuc,
    konum: [Math.round(c.s.x), Math.round(c.s.z)], olaylar: o.ariza ? c.olaylar.map((q) => q[1]).join(" | ") : undefined, pas: c.pas, en_az_agl: Math.round(enAz), modlar: modlar.join(' '), olay: c.olay };
  return r;
}
const sonuclar = [
  ucus('A→B rüzgârsız', { bas: { x: 0, z: 40, h: 1.2, hdg: 0 }, hedef: { tip: 'pist', r: PB } }),
  ucus('A→B yan rüzgâr 7 m/s', { bas: { x: 0, z: 40, h: 1.2, hdg: 0 }, hedef: { tip: 'pist', r: PB }, ruzgar: [0, 7] }),
  ucus('amfibi su→su', { bas: { x: 25000, z: 0, h: 1.5, hdg: Math.PI / 2 }, hedef: { tip: 'su', x: 45000, z: 20000 }, denizX: 20000, samandira: 4, teker: 0, ruzgar: [-3, 0] }),
  ucus('motor arızası 1300 m', { bas: { x: 3000, z: -6000, h: 1300, hdg: 0, kt: 95 }, hedef: { tip: 'pist', r: PB }, ariza: 5, sn: 600 }),
  ucus('apron→taksi→kalkış→B', { bas: { x: -200, z: 800, h: 1.1, hdg: Math.PI / 2 }, hedef: { tip: 'pist', r: PB } }),
];
let gecti = 0;
for (const r of sonuclar) {
  console.log(JSON.stringify(r));
  const s = r.sonuc || {};
  // pist inişi: merkezden ≤12 m ve uçak pistte ya da apronda durmalı; su inişi: suda, hattan ≤40 m
  const yer = s.su ? true : (s.park || pistte(r.konum[0], r.konum[1]));
  const iyi = !r.hasar && (r.son === 'BITTI') && s.temas !== null && s.temas !== undefined && Math.abs(s.temas) < 450 && Math.abs(s.xt) < (s.su ? 40 : 12) && yer;
  r.yer_ok = yer;
  console.log('  → ' + (iyi ? 'GECTI' : 'KALDI'));
  if (iyi) { gecti++; }
}
console.log(gecti === sonuclar.length ? 'HEPSI GECTI' : 'GECEN ' + gecti + '/' + sonuclar.length);
process.exitCode = gecti === sonuclar.length ? 0 : 1;
