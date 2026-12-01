(async () => { const E = window.EGE; const bekle = (ms) => new Promise((r) => setTimeout(r, ms)); const fps = () => document.getElementById("fps").textContent;
  E.OYUN.kamera = 0; E.OYUN.bakis.yaw = 0; E.OYUN.bakis.pitch = -0.12; await bekle(3000); return fps(); })()
