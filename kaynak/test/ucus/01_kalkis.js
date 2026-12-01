(async () => {
  const E = window.EGE, bekle = (ms) => new Promise((r) => setTimeout(r, ms)), A0 = () => E.OYUN.A;
  E.menuKapat(); E.havaUygula('acik'); E.BASLANGIC[0].f(); E.OYUN.mod = 'ucus'; E.OYUN.kamera = 1;
  const r = E.PIST.list.filter((p) => p.meydan === 'LTFB').sort((a, b) => b.L - a.L)[0], hdg = Math.atan2(r.ux, r.uz);
  const A = A0(), AP = E.OYUN.AP;
  A.ctl.parking = false; E.GIRDI.gaz = 1; A.ctl.flapCmd = 10;
  AP.on = true; AP.mode = { lat: 'hdg', vert: 'pitch' }; AP.tgt.hdg = hdg; AP.tgt.pitch = 0.0;
  const orig = E.OTOPILOT.step, log = [];
  E.OTOPILOT.step = function (ap, a, dt) {
    orig(ap, a, dt);
    const lat = (a.pos[1] - r.x1) * r.uz - (a.pos[0] - r.z1) * r.ux;
    if (a.onGround) { const e = E.FDM.euler(a); a.ctl.rud = Math.max(-1, Math.min(1, (((hdg - lat * 0.004 - e.heading + 9.42) % 6.283) - 3.14) * 4 - a.w[2] * 1.5)); }
  };
  let t = 0, kalkti = null, maxAgl = 0, gs = 0;
  while (t < 75) {
    await bekle(250); t += 0.25;
    const a = A0(), agl = -a.pos[2] - Math.max(E.yerY(a.pos[1], a.pos[0]), 0);
    maxAgl = Math.max(maxAgl, agl);
    if (a.ias / E.FDM.KT > 55 && AP.mode.vert === 'pitch' && AP.tgt.pitch === 0) { AP.tgt.pitch = 0.13; }
    if (!a.onGround && kalkti === null) { kalkti = Math.hypot(a.pos[0] - (r.z1 + r.uz * 40), a.pos[1] - (r.x1 + r.ux * 40)); }
    if (agl > 120 && AP.mode.vert === 'pitch') { AP.mode.vert = 'ias'; AP.tgt.ias = 75 * E.FDM.KT; a.ctl.flapCmd = 0; }
    if (t > 45 && AP.mode.lat === 'hdg' && Math.abs(AP.tgt.hdg - hdg) < 0.1) { AP.tgt.hdg = hdg + Math.PI; }
    if (a.damage) { break; }
  }
  E.OTOPILOT.step = orig;
  const a = A0(), e = E.FDM.euler(a);
  return JSON.stringify({ kalkis_kosusu_m: kalkti && +kalkti.toFixed(0), max_agl_m: +maxAgl.toFixed(0), ias_kt: +(a.ias / E.FDM.KT).toFixed(1),
    yon_farki_derece: +((((e.heading - hdg - Math.PI) * 57.3 % 360) + 540) % 360 - 180).toFixed(1), hasar: a.damage, fps: document.getElementById('fps').textContent });
})()
