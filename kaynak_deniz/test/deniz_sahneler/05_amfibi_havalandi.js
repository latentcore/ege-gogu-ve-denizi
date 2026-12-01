(async () => { const E = window.EGE, L = E.LD, bekle = (ms) => new Promise((r) => setTimeout(r, ms)), fps = () => document.getElementById('fps').textContent, kn = (d) => +(Math.hypot(d.vx, d.vz) * 1.94384).toFixed(1);
  const A = E.OYUN.A; let t = 11, ayrildi = null;
  while (t < 60) { await bekle(250); t += 0.25; if (!A.suda && ayrildi === null) { ayrildi = t; E.GIRDI.keys.arrowdown = false; } if (ayrildi !== null && t - ayrildi > 6) { break; } }
  E.GIRDI.keys.arrowdown = false; E.OYUN.kamera = 1; await bekle(1500);
  return fps() + ' | ' + JSON.stringify({ havalandi_sn: ayrildi, irtifa_m: +(-A.pos[2]).toFixed(1), ias: +(A.ias / E.FDM.KT).toFixed(1), yatis: +(E.FDM.euler(A).roll * 57.3).toFixed(1), hasar: A.damage });
})()