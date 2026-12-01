(async () => { const E = window.EGE, L = E.LD, bekle = (ms) => new Promise((r) => setTimeout(r, ms)), fps = () => document.getElementById('fps').textContent, kn = (d) => +(Math.hypot(d.vx, d.vz) * 1.94384).toFixed(1);
  E.GIRDI.temizle(); E.eylem('kamera');
  E.menuKapat(); E.havaUygula('acik'); E.state.tod = 11.0; E.BASLANGIC.find((b) => /İnciraltı/.test(b.ad)).f(); E.OYUN.mod = 'ucus';
  E.OYUN.kamera = 2; E.OYUN.yorunge.yaw = 2.2; E.OYUN.yorunge.pitch = 0.12; E.OYUN.bakis.zoom = 0.75;
  await bekle(7000);
  const A = E.OYUN.A, e = E.FDM.euler(A);
  return fps() + ' | ' + JSON.stringify({ arac: E.OYUN.arac, suda: A.suda, cg_m: +(-A.pos[2]).toFixed(2), burun: +(e.pitch * 57.3).toFixed(1), yatis: +(e.roll * 57.3).toFixed(1), hrp_ft: +A.hidro.heightF.toFixed(2), teker: A.tekerKonum, hasar: A.damage });
})()