(async () => { const E = window.EGE, L = E.LD, bekle = (ms) => new Promise((r) => setTimeout(r, ms)), fps = () => document.getElementById('fps').textContent, kn = (d) => +(Math.hypot(d.vx, d.vz) * 1.94384).toFixed(1);
  E.GIRDI.temizle(); E.menuKapat(); E.havaUygula('imbat', false); E.state.tod = 17.2; L.yarisBaslat();
  const [kx, kz] = E.ll2oyun(38.410, 27.007); const d = L.dyn; d.x = kx; d.z = kz; d.yaw = Math.PI; d.vx = 0; d.vz = 0;
  E.cam.dist = 45; E.cam.pitch = 0.2; E.cam.yaw = 0.3; E.cam.lastDrag = E.state.time + 999;
  await bekle(7000);
  let ag = 0; for (const t of L.KIYI.karo.values()) { if (t.mesh) { ag++; } }
  return fps() + ' | ' + JSON.stringify({ kiyi_karo: L.KIYI.karo.size, dalga_agli_karo: ag, derinlik: +E.yerY(d.x, d.z).toFixed(1), kara_200m: +E.yerY(d.x, d.z - 200).toFixed(1) });
})()