(async () => {
  const E = window.EGE, bekle = (ms) => new Promise((r) => setTimeout(r, ms));
  E.menuKapat(); E.havaUygula('acik'); E.BASLANGIC[2].f(); E.OYUN.mod = 'ucus'; E.OYUN.kamera = 1;
  const btn = () => Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }));
  const pad = { id: 'Xbox sahte', index: 0, connected: true, mapping: 'standard', buttons: btn(), axes: [0, 0, 0, 0], timestamp: 0 };
  navigator.getGamepads = () => [pad];
  const bas = async (i, ms) => { pad.buttons[i] = { pressed: true, value: 1 }; await bekle(ms || 150); pad.buttons[i] = { pressed: false, value: 0 }; await bekle(150); };
  const A = () => E.OYUN.A, out = {};
  await bekle(300);
  const f0 = A().ctl.flapCmd; await bas(1); out.B_flap_indir = A().ctl.flapCmd - f0;
  await bas(3); out.Y_flap_kaldir = A().ctl.flapCmd === f0;
  const k0 = E.OYUN.kamera; await bas(2); out.X_kamera = E.OYUN.kamera !== k0;
  const g0 = E.GIRDI.gaz; pad.buttons[5] = { pressed: true, value: 1 }; await bekle(800); pad.buttons[5] = { pressed: false, value: 0 }; out.RB_gaz_artti = +(E.GIRDI.gaz - g0).toFixed(2);
  pad.buttons[4] = { pressed: true, value: 1 }; await bekle(800); pad.buttons[4] = { pressed: false, value: 0 }; out.LB_gaz_azaldi = +(E.GIRDI.gaz - g0).toFixed(2);
  pad.axes[0] = 0.8; await bekle(300); out.sol_cubuk_eleron = +A().ctl.ail.toFixed(2); pad.axes[0] = 0;
  pad.axes[1] = -0.8; await bekle(300); out.sol_cubuk_irtifa = +A().ctl.elev.toFixed(2); pad.axes[1] = 0;
  pad.buttons[7] = { pressed: true, value: 0.9 }; await bekle(300); out.RT_dumen = +A().ctl.rud.toFixed(2); pad.buttons[7] = { pressed: false, value: 0 };
  const t0 = E.GIRDI.trim; pad.buttons[13] = { pressed: true, value: 1 }; await bekle(600); pad.buttons[13] = { pressed: false, value: 0 }; out.yon_asagi_trim = +(E.GIRDI.trim - t0).toFixed(2);
  await bas(14); out.yon_sol_otopilot = E.OYUN.AP.on; await bas(14);
  await bas(15); out.yon_sag_inis_fari = E.OYUN.isiklar.land; await bas(15);
  await bas(8); out.gorunum_harita = E.OYUN.harita; await bas(8);
  await bas(9); out.menu_duraklat = E.MENU.acik; await bas(9); out.menu_kapandi = !E.MENU.acik;
  return JSON.stringify(out);
})()
