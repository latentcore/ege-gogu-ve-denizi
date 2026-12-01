(async () => { const E = window.EGE, L = E.LD, bekle = (ms) => new Promise((r) => setTimeout(r, ms)), fps = () => document.getElementById('fps').textContent, kn = (d) => +(Math.hypot(d.vx, d.vz) * 1.94384).toFixed(1);
  E.GIRDI.temizle(); E.menuKapat(); E.havaUygula('acik'); E.state.tod = 13.0; L.yarisBaslat();
  await bekle(1500); E.cam.mode = 0; E.cam.pitch = -0.32; E.cam.dist = 26; E.cam.lastDrag = E.state.time + 999;
  await bekle(2500);
  return fps() + ' | ' + JSON.stringify({ su_alti: E.cam.under, kamera_y: +E.cam.pos[1].toFixed(2) });
})()