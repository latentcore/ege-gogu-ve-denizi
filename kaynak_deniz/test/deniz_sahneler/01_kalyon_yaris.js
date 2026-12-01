(async () => { const E = window.EGE, L = E.LD, bekle = (ms) => new Promise((r) => setTimeout(r, ms)), fps = () => document.getElementById('fps').textContent, kn = (d) => +(Math.hypot(d.vx, d.vz) * 1.94384).toFixed(1);
  E.menuKapat(); E.havaUygula('imbat'); E.state.tod = 16.5; L.yarisBaslat(); E.GIRDI.temizle();
  await bekle(2600); E.GIRDI.keys.w = true; await bekle(1600); await bekle(14000);
  const d = L.dyn;
  return fps() + ' | ' + JSON.stringify({ mod: L.GAME.mode, hiz_kn: kn(d), sure: +L.RACE.t.toFixed(1), samandira: L.RACE.next, uzaklik_m: Math.round(L.RACE.dist), rakip: L.RIVALS.filter((r) => r.active).length, rakip_hiz: L.RIVALS.map((r) => kn(r.dyn)), hasar_yok: !E.OYUN.kazaT, hud: [document.getElementById('hAltU').textContent, document.getElementById('hVsU').textContent, document.getElementById('hFlap').textContent] });
})()