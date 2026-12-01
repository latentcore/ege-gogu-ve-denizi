(async () => { const E = window.EGE; const bekle = (ms) => new Promise((r) => setTimeout(r, ms)); const fps = () => document.getElementById("fps").textContent;
  E.menuKapat(); E.havaUygula('acik'); E.BASLANGIC[0].f(); E.OYUN.mod = 'ucus'; E.OYUN.kamera = 1; E.OYUN.bakis.yaw = 0.5;
  await bekle(8000);
  const A = E.OYUN.A, r = E.PIST.list.filter((p) => p.meydan === 'LTFB').sort((a, b) => b.L - a.L)[0];
  const x = A.pos[1], z = A.pos[0];
  const yan = -(x - r.x1) * r.uz + (z - r.z1) * r.ux, boy = (x - r.x1) * r.ux + (z - r.z1) * r.uz;
  return fps() + ' | pist merkezinden ' + yan.toFixed(2) + ' m, esikten ' + boy.toFixed(1) + ' m, W ' + r.W + ' hdg ' + (Math.atan2(r.ux, r.uz) * 57.3).toFixed(1); })()
