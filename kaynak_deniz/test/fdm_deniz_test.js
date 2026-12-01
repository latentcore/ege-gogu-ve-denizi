/* Amfibi Martı 180 (c172p bushkit 4 + c172p hidrodinamiği) fizik testleri. node fdm_deniz_test.js
   Hedefler: c172p ya da el kitabı bu ölçüler için bir sayı vermez; aralıklar TAHMİN'dir (C172 amfibi/şamandıralı
   yayımlanmış kalkış koşuları ≈ 1300-2000 ft) ve testin işi, modelin makul bölgede çalıştığını göstermektir. */
global.FDM = require('../js/fdm.js');
global.OTOPILOT = require('../js/otopilot.js');
const KT = FDM.KT, FT = FDM.FT, DT = 1 / 240;
function ortam(dalga) {
  return {
    groundH: (n, e) => (dalga ? dalga(n, e) : 0),
    groundN: (n, e, out) => { out[0] = 0; out[1] = 0; out[2] = -1; return out; },
    wind: (n, e, h, t, out) => { out[0] = 0; out[1] = 0; out[2] = 0; return out; },
    surface: () => 'su', suY: (n, e) => (dalga ? dalga(n, e) : 0), dT: 0, qnh: 101325,
  };
}
const pist = {
  groundH: () => 0, groundN: (n, e, out) => { out[0] = 0; out[1] = 0; out[2] = -1; return out; },
  wind: (n, e, h, t, out) => { out[0] = 0; out[1] = 0; out[2] = 0; return out; }, surface: () => 'asfalt', dT: 0, qnh: 101325,
};
function run(A, secs, cb) {
  const n = Math.round(secs / DT);
  for (let i = 0; i < n; i++) { if (cb && cb(A, i * DT) === false) { return i * DT; } FDM.step(A, DT); }
  return secs;
}
const res = [];
function check(name, val, lo, hi, unit) { res.push({ name, val: typeof val === 'number' ? +val.toFixed(2) : val, aralik: lo + '..' + hi, unit, ok: val >= lo && val <= hi }); }
const deg = (r) => r * 57.29578;
const clamp1 = (v) => Math.max(-1, Math.min(1, v));
const yonTut = (a) => { a.ctl.rud = -FDM.euler(a).heading * 4 - a.w[2] * 1.5; };

// 1) suda duruş: 2250 lb, tekerler kapalı, motor rölantide değil (kapalı)
{
  const A = FDM.create({ massLb: 2250, fuelLb: 150, running: false, env: ortam(), samandira: 4, tekerAsagi: 0 });
  FDM.setPose(A, 0, 0, 1.55, 0, 0.03, 0, 0);
  run(A, 30);
  const e = FDM.euler(A);
  check('suda duruş: dikey hız (m/s)', Math.abs(A.vel[2]), 0, 0.03, 'm/s');
  check('suda duruş: burun (°)', deg(e.pitch), -3, 6, '°');
  check('suda duruş: yatış (°)', Math.abs(deg(e.roll)), 0, 1, '°');
  check('suda duruş: HRP yüksekliği (ft)', A.hidro.heightF, 4.5, 7.0, 'ft');
  check('suda duruş: kaldırma / ağırlık', A.hidro.buoy / (A.mass / FDM.LB), 0.95, 1.05, '');
  check('suda duruş: hasar yok', A.damage ? 0 : 1, 1, 1, '');
  res.push({ name: '  (CG yüksekliği su üstünde)', val: +(-A.pos[2]).toFixed(2), unit: 'm', ok: true });
}
// 2) sudan kalkış: flap 20, tam gaz, lövye geride basamağa çıkana kadar, sonra 50 KIAS'ta dönüş
let kalkis = null;
{
  const A = FDM.create({ massLb: 2250, fuelLb: 150, running: true, env: ortam(), samandira: 4, tekerAsagi: 0 });
  FDM.setPose(A, 0, 0, 1.45, 0, 0.04, 0, 0);
  A.propOmega = 900 / 60 * 2 * Math.PI;
  run(A, 10);
  A.ctl.thr = 1; A.ctl.flapCmd = 20; A.flap = 20;
  const x0 = A.pos[0]; let havada = 0, tAyril = null;
  run(A, 120, (a, t) => {
    const ias = a.ias / KT;
    a.ctl.elev = ias < 25 ? -0.6 : (ias < 50 ? -0.05 : -0.35);
    yonTut(a);
    if (!a.suda) { havada++; if (havada > 240 && tAyril === null) { tAyril = t; kalkis = a.pos[0] - x0; return false; } } else { havada = 0; }
  });
  check('sudan kalkış koşusu, flap 20 (m)', kalkis || 9999, 250, 750, 'm');
  check('sudan kalkış: hasar yok', A.damage ? 0 : 1, 1, 1, '');
  res.push({ name: '  (kalkış süresi / hızı)', val: (tAyril || 0).toFixed(1) + ' sn / ' + (A.ias / KT).toFixed(1) + ' KIAS', ok: true });
}
// 3) suya iniş: şamandıralı uçakların güçlü yaklaşması (flap 20, ~200 ft/dk, burun hafif yukarı), temasta rölanti
{
  const A = FDM.create({ massLb: 2250, fuelLb: 150, running: true, env: ortam(), samandira: 4, tekerAsagi: 0 });
  FDM.setPose(A, 0, 0, 40, 0, 0.05, 0, 62 * KT);
  A.ctl.flapCmd = 20; A.flap = 20; A.ctl.thr = 0.42; A.propOmega = 2100 / 60 * 2 * Math.PI;
  const AP = OTOPILOT.create(); AP.mode = { lat: 'wings', vert: 'vs' }; AP.tgt.vs = -1.0;
  let temasVs = null, x0 = null, dur = null;
  run(A, 180, (a, t) => {
    if (!a.suda && temasVs === null) { OTOPILOT.step(AP, a, DT); a.ctl.rud = clamp1(-a.slip * 6); }
    else { a.ctl.thr = 0; a.ctl.elev = -0.3; yonTut(a); }
    if (a.lastTouch && temasVs === null) { temasVs = a.lastTouch.vs; x0 = a.pos[0]; }
    if (x0 !== null && Math.hypot(a.vel[0], a.vel[1]) < 6.0 && dur === null) { dur = a.pos[0] - x0; }   // rölanti seyri hızına inince (pervane rölantide de iter)
  });
  check('suya iniş: temas dikey hızı (ft/dk)', (temasVs || 0) / FT * 60, 0, 450, 'ft/dk');
  check('suya iniş: hasar yok', A.damage ? 0 : 1, 1, 1, '');
  check('suya iniş: rölanti seyrine yavaşlama (m)', dur || 9999, 60, 700, 'm');
  res.push({ name: '  (rölanti seyri hızı, 180 sn sonra; pervane rölantide de iter)', val: +(Math.hypot(A.vel[0], A.vel[1]) / KT).toFixed(1), unit: 'kn', ok: true });
}
// 4) dalgada (Hs ≈ 0,8 m, 40 m dalga boyu, ilerleyen) 60 sn rölantide: devrilmez
{
  let T = 0;
  const dalga = (n, e) => 0.4 * Math.sin(2 * Math.PI * (n / 40 + e / 70) - 1.2 * T);
  const A = FDM.create({ massLb: 2250, fuelLb: 150, running: false, env: ortam(dalga), samandira: 4, tekerAsagi: 0 });
  FDM.setPose(A, 0, 0, 1.55, 0.4, 0.03, 0, 0);
  let maxRoll = 0, maxPitch = 0;
  run(A, 60, (a, t) => { T = t; const e = FDM.euler(a); maxRoll = Math.max(maxRoll, Math.abs(deg(e.roll))); maxPitch = Math.max(maxPitch, Math.abs(deg(e.pitch))); });
  check('dalgada en büyük yatış (°)', maxRoll, 0, 20, '°');
  check('dalgada en büyük yunuslama (°)', maxPitch, 0, 20, '°');
  check('dalgada: hasar yok', A.damage ? 0 : 1, 1, 1, '');
}
// 5) amfibi tekerlerle pistte duruş
{
  const A = FDM.create({ massLb: 2250, fuelLb: 150, running: true, env: pist, samandira: 4, tekerAsagi: 1 });
  FDM.setPose(A, 0, 0, 2.06, 0, 0, 0, 0); A.ctl.thr = 0; A.ctl.parking = true;
  run(A, 20);
  const e = FDM.euler(A);
  check('pistte amfibi: yunuslama (°)', deg(e.pitch), -4, 4, '°');
  check('pistte amfibi: kayma hızı', Math.hypot(A.vel[0], A.vel[1], A.vel[2]), 0, 0.05, 'm/s');
  check('pistte amfibi: hasar yok', A.damage ? 0 : 1, 1, 1, '');
  check('pistte amfibi: dört teker yükte', A.gearLoad.slice(0, 4).filter((x) => x > 100).length, 4, 4, '');
}
// 6) amfibi: tekerler açıkken suya inmek kazadır
{
  const A = FDM.create({ massLb: 2250, fuelLb: 150, running: true, env: ortam(), samandira: 4, tekerAsagi: 1 });
  FDM.setPose(A, 0, 0, 3, 0, 0.06, 0, 55 * KT); A.ctl.flapCmd = 30; A.flap = 30; A.ctl.thr = 0; A.vel[2] = 1;
  run(A, 15, (a) => { yonTut(a); a.ctl.elev = -0.2; });
  check('tekerler açıkken su inişi kaza sayılır', A.damage && /teker/.test(A.damage.part) ? 1 : 0, 1, 1, '');
}
console.log(JSON.stringify(res, null, 0).replace(/\},\{/g, '},\n{'));
console.log(res.every((r) => r.ok) ? 'HEPSI GECTI' : 'KALANLAR: ' + res.filter((r) => !r.ok).map((r) => r.name).join(' | '));
