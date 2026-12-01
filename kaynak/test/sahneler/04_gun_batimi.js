(async () => { const E = window.EGE; const bekle = (ms) => new Promise((r) => setTimeout(r, ms)); const fps = () => document.getElementById("fps").textContent;
  E.OYUN.durdu = false; E.havaUygula('gunbatimi'); E.BASLANGIC[4].f(); E.OYUN.mod = 'ucus'; E.OYUN.kamera = 1; E.OYUN.bakis.yaw = 3.0; E.OYUN.bakis.pitch = 0;
  await bekle(1500); E.OYUN.durdu = true; await bekle(8000); return fps() + ' saat ' + E.state.tod.toFixed(2); })()
