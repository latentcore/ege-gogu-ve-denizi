(async () => {
  const E = window.EGE, bekle = (ms) => new Promise((r) => setTimeout(r, ms)), KT = E.FDM.KT;
  E.menuKapat(); E.havaUygula('acik'); E.BASLANGIC[0].f(); E.OYUN.mod = 'ucus'; E.OYUN.kamera = 3;
  const r = E.PIST.list.filter((p) => p.meydan === 'LTFB').sort((a, b) => b.L - a.L)[0], hdg = Math.atan2(r.ux, r.uz);
  const tx = r.x1 + r.ux * r.ap, tz = r.z1 + r.uz * r.ap, D = 2500, th = r.h1;
  const A = E.OYUN.A, AP = E.OYUN.AP;
  E.FDM.setPose(A, tz - r.uz * D, tx - r.ux * D, th + D * Math.tan(3 * Math.PI / 180), hdg, 0.02, 0, 68 * KT);
  A.ctl.flapCmd = 30; A.flap = 30; A.ctl.parking = false; A.propOmega = 1900 / 60 * 6.283; E.GIRDI.gaz = 0.35; E.GIRDI.trim = 0.2;
  AP.on = true; AP.mode = { lat: 'hdg', vert: 'vs' }; AP.autoThrottle = true; AP.tgtIas = 63 * KT;
  const orig = E.OTOPILOT.step;
  let faz = 'yaklasma';
  E.OTOPILOT.step = function (ap, a, dt) {
    const x = a.pos[1], z = a.pos[0], lat = (x - r.x1) * r.uz - (z - r.z1) * r.ux, along = (x - tx) * r.ux + (z - tz) * r.uz;
    const agl = -a.pos[2] - Math.max(E.yerY(x, z), 0), path = th + Math.max(-along, 0) * Math.tan(3 * Math.PI / 180);
    const gsp = Math.hypot(a.vel[0], a.vel[1]);
    ap.tgt.hdg = hdg - Math.max(-0.35, Math.min(0.35, lat * 0.012));
    if (faz === 'yaklasma') { ap.tgt.vs = -gsp * 0.0524 + (path - (-a.pos[2])) * 0.25; if (agl < 7) { faz = 'duzles'; ap.mode.vert = 'pitch'; ap.tgt.pitch = 0.08; ap.autoThrottle = false; E.GIRDI.gaz = 0; } }
    orig(ap, a, dt);
    if (faz !== 'yaklasma') { a.ctl.thr = 0; }
    if (a.onGround) { faz = 'yer'; const e = E.FDM.euler(a); a.ctl.elev = 0; a.ctl.rud = Math.max(-1, Math.min(1, (((hdg - lat * 0.004 - e.heading + 9.42) % 6.283) - 3.14) * 4 - a.w[2] * 1.5)); a.ctl.brakeL = a.ctl.brakeR = 0.8; }
  };
  let t = 0, dur = null;
  while (t < 90) {
    await bekle(250); t += 0.25;
    if (faz === 'yer' && Math.hypot(A.vel[0], A.vel[1]) < 0.5) { dur = t; break; }
    if (A.damage) { break; }
  }
  E.OTOPILOT.step = orig; AP.on = false;
  const x = A.pos[1], z = A.pos[0], lat = (x - r.x1) * r.uz - (z - r.z1) * r.ux, s = (x - r.x1) * r.ux + (z - r.z1) * r.uz;
  return JSON.stringify({ faz: faz, durdu_sn: dur, pistte: Math.abs(lat) < r.W / 2 && s > 0 && s < r.L, merkezden_m: +lat.toFixed(1), esikten_m: +s.toFixed(0), puan: E.OYUN.puan, hasar: A.damage });
})()
