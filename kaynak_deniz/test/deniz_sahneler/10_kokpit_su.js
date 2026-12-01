(async () => { const E = window.EGE, L = E.LD, bekle = (ms) => new Promise((r) => setTimeout(r, ms)), fps = () => document.getElementById('fps').textContent, kn = (d) => +(Math.hypot(d.vx, d.vz) * 1.94384).toFixed(1);
  E.GIRDI.temizle(); E.menuKapat(); E.havaUygula('acik'); E.state.tod = 9.5; E.BASLANGIC.find((b) => /Çeşme koyunda/.test(b.ad)).f(); E.OYUN.mod = 'ucus';
  E.OYUN.kamera = 0; E.OYUN.bakis.yaw = 0.35; E.OYUN.bakis.pitch = -0.12;
  await bekle(6000);
  const A = E.OYUN.A;
  return fps() + ' | ' + JSON.stringify({ arac: E.OYUN.arac, dunya_disi: L.dunyaDisi(), suda: A.suda, cg_m: +(-A.pos[2]).toFixed(2), hasar: A.damage });
})()