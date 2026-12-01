(async () => { const E = window.EGE; const bekle = (ms) => new Promise((r) => setTimeout(r, ms)); const fps = () => document.getElementById("fps").textContent;
  E.OYUN.durdu = false; E.havaUygula('lodos'); E.BASLANGIC[2].f(); E.OYUN.mod = 'ucus'; const A = E.OYUN.A; A.pos[2] = -(E.BULUT.taban + 0.35 * (E.BULUT.tepe - E.BULUT.taban)); E.OYUN.kamera = 1; E.OYUN.bakis.yaw = 0; E.OYUN.bakis.pitch = 0;
  await bekle(1500); E.OYUN.durdu = true; await bekle(8000); return fps() + ' taban ' + E.BULUT.taban + ' tepe ' + E.BULUT.tepe; })()
