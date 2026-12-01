(async () => { const E = window.EGE; const bekle = (ms) => new Promise((r) => setTimeout(r, ms)); const fps = () => document.getElementById("fps").textContent;
  E.OYUN.durdu = false; E.havaUygula('gece'); E.BASLANGIC[3].f(); E.OYUN.mod = 'ucus'; E.OYUN.kamera = 0; E.OYUN.bakis.yaw = -0.35; E.OYUN.bakis.pitch = -0.05;
  await bekle(1500); E.OYUN.durdu = true; await bekle(8000); return fps(); })()
