(async () => { const E = window.EGE; const bekle = (ms) => new Promise((r) => setTimeout(r, ms)); const fps = () => document.getElementById("fps").textContent;
  E.OYUN.durdu = false; E.havaUygula('lodos'); E.BASLANGIC[5].f(); E.OYUN.mod = 'ucus'; const A = E.OYUN.A; A.pos[2] = -450; E.OYUN.kamera = 1; E.OYUN.bakis.yaw = 2.2; E.OYUN.bakis.pitch = 0;
  await bekle(1500); E.OYUN.durdu = true; await bekle(8000); return fps(); })()
