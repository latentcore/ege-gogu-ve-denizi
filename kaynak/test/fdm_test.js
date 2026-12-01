/* Fizik doğrulama: C172S el kitabı (POH) değerlerine karşı. node fdm_test.js */
global.FDM = require('../js/fdm.js');
global.OTOPILOT = require('../js/otopilot.js');
const KT = FDM.KT, FT = FDM.FT;
const DT = 1 / 240;
function plane(lb, h, kt, flaps) {
  const A = FDM.create({ massLb: lb, fuelLb: 200, running: true });
  FDM.setPose(A, 0, 0, h, 0, 0.03, 0, kt * KT);
  A.ctl.flapCmd = flaps || 0;
  A.flap = flaps || 0;
  A.propOmega = 2300 / 60 * 2 * Math.PI;
  return A;
}
function run(A, AP, secs, cb) {
  const n = Math.round(secs / DT);
  for (let i = 0; i < n; i++) {
    if (AP) { OTOPILOT.step(AP, A, DT); }
    if (cb && cb(A, i * DT) === false) { return i * DT; }
    FDM.step(A, DT);
  }
  return secs;
}
const res = [];
function check(name, val, target, tol, unit) {
  const ok = Math.abs(val - target) <= tol;
  res.push({ name, val: +val.toFixed(2), target, tol, unit, ok });
}

// 1) stall speed, flaps up / full, idle, 2550 lb (POH: 48 KIAS = 53 KCAS clean, 40 KIAS = 47 KCAS full flap; our ASI shows CAS)
for (const [flaps, tgt] of [[0, 53], [30, 47]]) {
  const A = plane(2550, 1500, 75, flaps);
  A.ctl.thr = 0;
  const AP = OTOPILOT.create(); AP.mode = { lat: 'wings', vert: 'alt' }; AP.tgt.alt = 1500;
  let vs = null, minIas = 99;
  run(A, AP, 120, (a) => { minIas = Math.min(minIas, a.ias / KT); if (a.stalled && vs === null) { vs = a.ias / KT; return false; } });
  check('stall flap ' + flaps + ' (KCAS)', vs || minIas, tgt, 3, 'kn');
}
// 2) best rate of climb: full throttle, 74 KIAS, sea level, 2550 lb (POH ~730 ft/min)
{
  const A = plane(2550, 150, 74, 0); A.ctl.thr = 1; A.ctl.mixture = 1;
  const AP = OTOPILOT.create(); AP.mode = { lat: 'wings', vert: 'ias' }; AP.tgt.ias = 74 * KT;
  run(A, AP, 25);
  const h0 = -A.pos[2]; run(A, AP, 30); const roc = (-A.pos[2] - h0) / 30 / FT * 60;
  check('tırmanma Vy, deniz seviyesi (ft/dk)', roc, 730, 73, 'ft/dk');
  res.push({ name: '  (devir tırmanışta)', val: Math.round(A.rpm), target: '', tol: '', unit: 'rpm', ok: true });
}
// 3) cruise 8000 ft, 75% power, 2550 lb (POH ~122 KTAS)
{
  const A = plane(2550, 8000 * FT, 110, 0); A.ctl.thr = 0.9;
  const AP = OTOPILOT.create(); AP.mode = { lat: 'wings', vert: 'alt' }; AP.tgt.alt = 8000 * FT;
  let thr = 0.9;
  for (let k = 0; k < 40; k++) { // adjust throttle so power = 75 % of 180 hp
    run(A, AP, 4);
    const pw = A.power / 745.7; thr = Math.min(1, Math.max(0.2, thr + (135 - pw) * 0.004)); A.ctl.thr = thr;
  }
  run(A, AP, 40);
  check('seyir 8000 ft %75 güç (KTAS)', A.tas / KT, 122, 6, 'kn');
  res.push({ name: '  (güç / devir seyirde)', val: (A.power / 745.7).toFixed(0) + ' hp / ' + Math.round(A.rpm), target: '', tol: '', unit: '', ok: true });
}
// 4) short-field takeoff ground roll, sea level, 2550 lb, flaps 10, full throttle from standstill, rotate 51 KIAS (POH 960 ft)
{
  const A = FDM.create({ massLb: 2550, fuelLb: 200, running: true });
  FDM.setPose(A, 0, 0, 0, 0, 0, 0, 0);
  // settle on the gear
  A.pos[2] = -1.05; A.ctl.thr = 0; A.ctl.parking = true;
  run(A, null, 6);
  A.ctl.parking = false; A.ctl.thr = 1; A.ctl.flapCmd = 10; A.flap = 10;
  const x0 = A.pos[0]; let lift = null; let stuck = 0;
  run(A, null, 60, (a, t) => {
    if (a.ias / KT > 51) { a.ctl.elev = -0.45; } else { a.ctl.elev = 0; }
    a.ctl.rud = -FDM.euler(a).heading * 4 - a.w[2] * 1.5;
    if (!a.onGround) { stuck++; if (stuck > 30 && lift === null) { lift = a.pos[0] - x0; return false; } } else { stuck = 0; }
  });
  check('kalkış yer koşusu, flap 10 (m)', lift || 9999, 293, 44, 'm');
  res.push({ name: '  (kalkış hızı)', val: +(A.ias / KT).toFixed(1), target: '', tol: '', unit: 'KIAS', ok: true });
}
// 5) landing ground roll: touch down ~ 55 KIAS flaps 30, idle, max braking (POH 575 ft = 175 m)
{
  const A = FDM.create({ massLb: 2550, fuelLb: 200, running: true });
  FDM.setPose(A, 0, 0, 1.3, 0, 0.06, 0, 53 * KT); A.ctl.flapCmd = 30; A.flap = 30; A.ctl.thr = 0;
  A.vel[2] = 0.8;
  let x0 = null, stop = null;
  run(A, null, 60, (a, t) => {
    a.ctl.elev = a.onGround ? 0 : -0.3;
    a.ctl.rud = -FDM.euler(a).heading * 4 - a.w[2] * 1.5;
    if (a.onGround && x0 === null) { x0 = a.pos[0]; }
    if (x0 !== null && t > 0.5) { a.ctl.brakeL = a.ctl.brakeR = 1; a.ctl.elev = -1; }
    if (x0 !== null && Math.hypot(a.vel[0], a.vel[1]) < 0.3) { stop = a.pos[0] - x0; return false; }
  });
  check('iniş yer koşusu, tam fren (m)', stop || 9999, 175, 30, 'm');
}
// 6) glide ratio, idle, flaps 0, 68 KIAS
{
  const A = plane(2550, 2000, 68, 0); A.ctl.thr = 0;
  const AP = OTOPILOT.create(); AP.mode = { lat: 'wings', vert: 'ias' }; AP.tgt.ias = 68 * KT;
  run(A, AP, 30);
  const h0 = -A.pos[2], p0 = [A.pos[0], A.pos[1]]; run(A, AP, 30);
  const ratio = Math.hypot(A.pos[0] - p0[0], A.pos[1] - p0[1]) / (h0 + A.pos[2]);
  check('süzülme oranı (rölanti, 68 KIAS)', ratio, 9, 1.0, ':1');
}
// 7) static: rest on the gear, attitude and stability
{
  const A = FDM.create({ massLb: 2200, fuelLb: 150, running: true });
  FDM.setPose(A, 0, 0, 1.1, 0, 0, 0, 0); A.ctl.thr = 0; A.ctl.parking = true;
  run(A, null, 20);
  const e = FDM.euler(A);
  check('yerde duruş: yunuslama (°)', e.pitch * 57.3, 0.5, 2.5, '°');
  check('yerde duruş: kayma hızı', Math.hypot(A.vel[0], A.vel[1], A.vel[2]), 0, 0.05, 'm/s');
}
console.log(JSON.stringify(res, null, 0).replace(/\},\{/g, '},\n{'));
console.log(res.every((r) => r.ok) ? 'HEPSI GECTI' : 'KALANLAR: ' + res.filter((r) => !r.ok).map((r) => r.name).join(' | '));
