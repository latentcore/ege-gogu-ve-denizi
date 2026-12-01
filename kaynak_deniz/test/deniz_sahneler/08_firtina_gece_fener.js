(async () => { const E = window.EGE, L = E.LD, bekle = (ms) => new Promise((r) => setTimeout(r, ms)), fps = () => document.getElementById('fps').textContent, kn = (d) => +(Math.hypot(d.vx, d.vz) * 1.94384).toFixed(1);
  E.GIRDI.temizle(); E.menuKapat(); E.havaUygula('lodos', false); E.state.tod = 21.8; L.yarisBaslat();
  const [fx, fz] = E.ll2oyun(38.334, 26.272); const d = L.dyn; d.x = fx; d.z = fz; d.yaw = 2.6; d.vx = 0; d.vz = 0;
  E.cam.dist = 60; E.cam.pitch = 0.05; E.cam.yaw = 2.6 + 3.14 - 0.5; E.cam.lastDrag = E.state.time + 999;
  await bekle(9000);
  return fps() + ' | ' + JSON.stringify({ yagmur: +E.HAVA.yagmur.toFixed(2), devrilen_tepe: L.SPILL.list.length, serpinti: L.SPRAY.n, fener: L.FENERLER.length, kuvvet: E.state.sea.force, mesaj: [+E.OYUN.t.toFixed(1), +E.OYUN.mesajT.toFixed(1), document.getElementById('hMesaj').textContent] });
})()