(async () => { const E = window.EGE, L = E.LD, bekle = (ms) => new Promise((r) => setTimeout(r, ms)), fps = () => document.getElementById('fps').textContent, kn = (d) => +(Math.hypot(d.vx, d.vz) * 1.94384).toFixed(1);
  E.GIRDI.temizle(); E.menuKapat(); E.havaUygula('imbat'); E.state.tod = 15.5;
  E.gorevBaslat(E.GOREVLER.find((g) => g.id === 'kalyongecis')); E.menuKapat();
  await bekle(1500);
  const A = E.OYUN.A, d = L.dyn;
  E.FDM.setPose(A, d.z - Math.cos(d.yaw) * 400, d.x - Math.sin(d.yaw) * 400, d.y + 60, d.yaw, 0.02, 0, 85 * E.FDM.KT);
  A.propOmega = 2300 / 60 * 6.283; E.GIRDI.gaz = 0.6;
  E.OYUN.kamera = 3; E.OYUN.gecis = null;
  await bekle(9000);
  const G = E.OYUN.gorev;
  return fps() + ' | ' + JSON.stringify({ gecilen_halka: G.sira, toplam: G.halkalar.length, ucak_irtifa: +(-A.pos[2]).toFixed(0), kalyon_hiz: kn(d), hasar: A.damage });
})()