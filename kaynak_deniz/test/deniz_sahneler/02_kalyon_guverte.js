(async () => { const E = window.EGE, L = E.LD, bekle = (ms) => new Promise((r) => setTimeout(r, ms)), fps = () => document.getElementById('fps').textContent, kn = (d) => +(Math.hypot(d.vx, d.vz) * 1.94384).toFixed(1);
  E.eylem('kamera'); await bekle(2500);
  return fps() + ' | kamera ' + (E.cam.mode === 1 ? 'güverte' : 'takip') + ', hız ' + kn(L.dyn) + ' kn';
})()