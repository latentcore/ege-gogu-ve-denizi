(async () => { const E = window.EGE, L = E.LD, bekle = (ms) => new Promise((r) => setTimeout(r, ms)), fps = () => document.getElementById('fps').textContent, kn = (d) => +(Math.hypot(d.vx, d.vz) * 1.94384).toFixed(1);
  E.GIRDI.temizle(); E.menuKapat(); E.havaUygula('acik'); E.state.tod = 12.0; L.yarisBaslat(); await bekle(4000);
  { const [kx, kz] = E.ll2oyun(38.0, 25.9); const d = L.dyn; d.x = kx; d.z = kz; d.yaw = -Math.PI / 2; d.vx = 0; d.vz = 0; await bekle(500); }   // açık deniz, batıya: harita kenarı 11,8 km
  E.GIRDI.keys.w = true; E.GIRDI.keys[' '] = true; await bekle(12000);
  const d = L.dyn, v = Math.hypot(d.vx, d.vz);
  const r = { hiz_m_s: v.toExponential(2), dunya_disi: L.dunyaDisi(), kayma_km: [(L.WORLD.ox / 1000).toExponential(2), (L.WORLD.oz / 1000).toExponential(2)], calisiyor: E.state.running, nan: !isFinite(d.x + d.z + d.y) };
  E.GIRDI.keys.w = false; E.GIRDI.keys[' '] = false;
  return fps() + ' | ' + JSON.stringify(r);
})()