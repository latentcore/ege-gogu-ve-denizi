(async () => { const E = window.EGE, L = E.LD, bekle = (ms) => new Promise((r) => setTimeout(r, ms)), fps = () => document.getElementById('fps').textContent, kn = (d) => +(Math.hypot(d.vx, d.vz) * 1.94384).toFixed(1);
  const A = E.OYUN.A; A.ctl.flapCmd = 20; E.GIRDI.gaz = 1; E.GIRDI.keys.arrowdown = true; E.OYUN.kamera = 3; E.OYUN.gecis = null;
  await bekle(11000);
  return fps() + ' | ' + JSON.stringify({ suda: A.suda, su_hizi_kn: +A.hidro.vkt.toFixed(1), ias: +(A.ias / E.FDM.KT).toFixed(1), burun: +(E.FDM.euler(A).pitch * 57.3).toFixed(1), serpinti: L.SPRAY.n, hasar: A.damage });
})()