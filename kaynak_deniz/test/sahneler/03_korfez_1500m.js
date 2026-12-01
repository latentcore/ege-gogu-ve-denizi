(async () => { const E = window.EGE; const bekle = (ms) => new Promise((r) => setTimeout(r, ms)); const fps = () => document.getElementById("fps").textContent;
  E.havaUygula('acik'); E.BASLANGIC[2].f(); E.OYUN.mod = 'ucus'; const A = E.OYUN.A; A.pos[2] = -1500; E.OYUN.kamera = 1; E.OYUN.bakis.yaw = 2.6; E.OYUN.bakis.pitch = 0.1;
  await bekle(1500); E.OYUN.durdu = true; await bekle(9000); return fps(); })()
