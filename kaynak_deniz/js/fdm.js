/* ============================ FDM: Martı 180 (C172S sınıfı) ============================
   6 serbestlik dereceli katı cisim. Aerodinamik katsayılar JSBSim c172p modelindeki
   tablolardan (GPL-2.0, c172p-team) alınmıştır: CL/CD alfa-flap tabloları, stall histerezisi,
   yer etkisi, kararlılık türevleri (Cm_alpha, Cm_q, Cl_p, Cn_r ...), sapma (adverse yaw),
   pervane rüzgârının dümene ve irtifa dümenine etkisi. Pervane: NACA 640 76" iki pala, 20°
   (CT/CP - J tabloları). Motor: 180 hp IO-360 (manifold basıncı, irtifa, devir).
   İç çerçeve NED (kuzey, doğu, aşağı); gövde: ileri, sağ, aşağı. Oyun dünyası (x doğu, y yukarı,
   z kuzey) ile NED arasında: n = z, e = x, d = -y. Birimler SI. */
const FDM = (function () {
  'use strict';
  const G0 = 9.80665, FT = 0.3048, IN = 0.0254, LB = 0.45359237, SLUGFT2 = 1.35581795, HP = 745.69987, KT = 0.514444;
  const RHO0 = 1.225;

  /* ---- tables ---- */
  function t1(tab) { // [[x,y],...] -> clamp-interpolate
    return function (x) {
      if (x <= tab[0][0]) { return tab[0][1]; }
      for (let i = 1; i < tab.length; i++) {
        if (x <= tab[i][0]) { const a = tab[i - 1], b = tab[i]; return a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]); }
      }
      return tab[tab.length - 1][1];
    };
  }
  function t2(rows, cols, data) { // data[r][c]
    const fr = (v, arr) => {
      if (v <= arr[0]) { return [0, 0]; }
      for (let i = 1; i < arr.length; i++) { if (v <= arr[i]) { return [i - 1, (v - arr[i - 1]) / (arr[i] - arr[i - 1])]; } }
      return [arr.length - 2, 1];
    };
    return function (r, c) {
      const [ri, rt] = fr(r, rows), [ci, ct] = fr(c, cols);
      const r1 = Math.min(ri + 1, rows.length - 1), c1 = Math.min(ci + 1, cols.length - 1);
      const a = data[ri][ci], b = data[ri][c1], d = data[r1][ci], e = data[r1][c1];
      return (a + (b - a) * ct) * (1 - rt) + (d + (e - d) * ct) * rt;
    };
  }
  const kCLge = t1([[0, 1.203], [0.1, 1.127], [0.15, 1.09], [0.2, 1.073], [0.3, 1.046], [0.4, 1.028], [0.5, 1.019], [0.6, 1.013], [0.7, 1.008], [0.8, 1.006], [0.9, 1.003], [1.0, 1.002], [1.1, 1.0]]);
  const kCDge = t1([[0, 0.48], [0.1, 0.515], [0.15, 0.629], [0.2, 0.709], [0.3, 0.815], [0.4, 0.882], [0.5, 0.928], [0.6, 0.962], [0.7, 0.988], [0.8, 1.0]]);
  const CLwbh = t2([-0.09, 0, 0.09, 0.1, 0.12, 0.14, 0.16, 0.17, 0.19, 0.21, 0.24, 0.26, 0.28, 0.3, 0.32, 0.34, 0.36, 0.52, 0.7, 0.87, 1.05, 1.57], [0, 1],
    [[-0.22, -0.22], [0.25, 0.25], [0.73, 0.73], [0.83, 0.78], [0.92, 0.79], [1.02, 0.81], [1.08, 0.82], [1.13, 0.83], [1.19, 0.85], [1.25, 0.86], [1.35, 0.88], [1.44, 0.9], [1.47, 0.92], [1.43, 0.95], [1.38, 0.99], [1.3, 1.05], [1.15, 1.15], [1.47, 1.47], [1.65, 1.65], [1.47, 1.47], [1.17, 1.17], [0.01, 0.01]]);
  const CLDf = t1([[0, 0], [10, 0.2], [20, 0.3], [30, 0.35]]);
  const CDDf = t1([[0, 0], [10, 0.007], [20, 0.012], [30, 0.018]]);
  // CDwbh needs the full table: filled below from the JSBSim c172p data (rows beyond 0.192 extrapolated from the file's continuation).
  const CDW = [[0.0041, 0, 0.0005, 0.0014], [0.0013, 0.0004, 0.0025, 0.0041], [0.0001, 0.0023, 0.0059, 0.0084], [0.0003, 0.0057, 0.0108, 0.0141], [0.002, 0.0105, 0.0172, 0.0212], [0.0052, 0.0168, 0.0251, 0.0299], [0.0099, 0.0248, 0.0346, 0.0402], [0.0162, 0.0342, 0.0457, 0.0521], [0.024, 0.0452, 0.0583, 0.0655], [0.0334, 0.0577, 0.0724, 0.0804], [0.0442, 0.0718, 0.0881, 0.0968], [0.0566, 0.0874, 0.1053, 0.1148], [0.0706, 0.1045, 0.124, 0.1343], [0.086, 0.1232, 0.1442, 0.1554], [0.0962, 0.1353, 0.1573, 0.169], [0.1069, 0.1479, 0.1708, 0.183], [0.118, 0.161, 0.184, 0.198]];
  (function extendCD() { // beyond alpha 0.192 the drag keeps rising roughly with CL*alpha, then flat-plate past the stall
    const al = [0.2094, 0.2269, 0.2443, 0.2618, 0.2793, 0.2967, 0.3142, 0.3316, 0.3491, 0.5236, 0.6981, 0.8727, 1.0472, 1.5708];
    for (let i = 0; i < al.length; i++) {
      const a = al[i];
      const base = a < 0.36 ? 0.118 + (a - 0.192) * 0.72 + Math.max(a - 0.28, 0) * 1.6 : 0.25 + 1.0 * Math.pow(Math.sin(a), 2) * 1.15;
      CDW.push([base, base + 0.043 + 0.01 * i, base + 0.066 + 0.012 * i, base + 0.08 + 0.014 * i]);
    }
  })();
  const CDwbhT = t2([-0.0873, -0.0698, -0.0524, -0.0349, -0.0175, 0, 0.0175, 0.0349, 0.0524, 0.0698, 0.0873, 0.1047, 0.1222, 0.1396, 0.1571, 0.1745, 0.192, 0.2094, 0.2269, 0.2443, 0.2618, 0.2793, 0.2967, 0.3142, 0.3316, 0.3491, 0.5236, 0.6981, 0.8727, 1.0472, 1.5708], [0, 10, 20, 30], CDW);
  const CYbT = t2([-0.349, 0, 0.349], [0, 30], [[0.137, 0.106], [0, 0], [-0.137, -0.106]]);
  const CnbT = t1([[-0.349, -0.0205], [0, 0], [0.349, 0.0205]]);
  const ClbK = t1([[0.279, 1], [0.297, 3.5]]);
  const ClrA = t1([[0, 0.0798], [0.07, 0.2039], [0.09, 0.1869]]);
  const ClDaT = t2([0, 0.279, 0.297, 0.611], [0, 1], [[1, 1], [0.3, 0.3], [0.3, 0.3], [-0.1, -0.1]]);
  const CnpT = t1([[0, -0.0278], [0.07, -0.096], [0.094, -0.0649]]);
  const CndaT = t2([0, 0.07, 0.094], [-0.35, 0, 0.35], [[-0.0216, -0.0216, -0.0216], [-0.039, -0.0786, -0.039], [-0.025, -0.0504, -0.025]]);
  const CmoT = t1([[13.6, 0.09], [21.2, 0.04]]);
  const CmaK = t1([[20, 1], [25, 0.6], [35, 0.4], [45, 0.5], [55, 0.4], [65, 0.2], [90, 0.1]]);
  const CmdeT = t2([-0.49, 0, 0.4], [18, 25, 35, 45, 55, 65, 90], [[1, 0.5, 0.2, 0.1, 0.1, 0.1, 0.1], [1, 0.6, 0.3, 0.15, 0.1, 0.1, 0.1], [1, 0.9, 0.8, 0.7, 0.6, 0.5, 0.4]]);
  const CmdfT = t1([[0, 0], [10, -0.008], [20, -0.016], [30, -0.024]]);
  const CnrfT = t2([-15, -5, -3, -1, 0, 1, 3, 5, 15], [0.279, 0.4], [[0, 0], [0, 0], [0, -0.25], [0, 0], [0, 0], [0, 0], [0, 0.25], [0, 0], [0, 0]]); // yaw drive in a developed spin
  const CT = t1([[0, 0.104], [0.1, 0.104], [0.2, 0.103], [0.3, 0.101], [0.4, 0.093], [0.5, 0.082], [0.6, 0.07], [0.7, 0.055], [0.8, 0.039], [0.9, 0.024], [1, 0.006], [1.1, -0.014], [1.2, -0.033], [1.3, -0.045], [1.5, -0.06], [2, -0.072], [3, -0.08]]);
  const CP = t1([[0, 0.066], [0.1, 0.065], [0.2, 0.064], [0.3, 0.0625], [0.4, 0.06], [0.5, 0.058], [0.6, 0.054], [0.7, 0.0475], [0.8, 0.037], [0.9, 0.026], [1, 0.01], [1.1, 0], [1.2, -0.01], [1.3, -0.02], [1.5, -0.035], [2, -0.05], [3, -0.055]]);

  /* ---- geometry (JSBSim structural inches -> body metres about the CG) ---- */
  const S = 174 * FT * FT, B = 35.8 * FT, C = 4.9 * FT;
  const CG = [39.06, 0, 25];
  function bodyOf(x, y, z) { return [(CG[0] - x) * IN, (y - CG[1]) * IN, (CG[2] - z) * IN]; }
  const AERORP = bodyOf(41.2, 0, 29.3);
  const PROP = bodyOf(-37.7, 0, 29.3);
  const PROP_D = 76 * IN, PROP_A = Math.PI * PROP_D * PROP_D / 4, PROP_I = 1.67 * SLUGFT2 + 1.2;
  const GEAR = [
    { name: 'burun', p: bodyOf(-7.3, 0, -16.8), k: 3600 * LB * G0 / FT, c: 1200 * LB * G0 / FT, steer: true, brake: 0 },
    { name: 'sol', p: bodyOf(57.3, -43, -15.3), k: 5400 * LB * G0 / FT, c: 1800 * LB * G0 / FT, steer: false, brake: -1 },
    { name: 'sag', p: bodyOf(57.3, 43, -15.1), k: 5400 * LB * G0 / FT, c: 1800 * LB * G0 / FT, steer: false, brake: 1 },
  ];
  // structure points: a touch here is damage (tail tie-down, wingtips, prop tip, belly, cowling)
  const HARD = [
    { name: 'kuyruk', p: bodyOf(226.7, 0, 17), soft: true },
    { name: 'sol kanat ucu', p: [0.25, -5.6, -0.85] },
    { name: 'sag kanat ucu', p: [0.25, 5.6, -0.85] },
    { name: 'pervane', p: [PROP[0], 0, PROP[2] + PROP_D / 2 - 0.02] },
    { name: 'gövde', p: [0.6, 0, 0.62] },
    { name: 'motor', p: [1.55, 0, 0.55] },
    { name: 'kuyruk konisi', p: [-3.2, 0, 0.45] },
    { name: 'dikey kuyruk', p: [-5.0, 0, -1.35] },
  ];

  /* ---- atmosphere (ISA + offsets) ---- */
  function atmos(hMSL, dT, qnh) {
    const T = 288.15 - 0.0065 * Math.min(hMSL, 11000) + (dT || 0);
    const Tstd = 288.15 - 0.0065 * Math.min(hMSL, 11000);
    const p = (qnh || 101325) * Math.pow(Tstd / 288.15, 5.25588);
    return { T: T, p: p, rho: p / (287.053 * T), a: Math.sqrt(1.4 * 287.053 * T) };
  }

  /* ---- quaternion helpers (body -> NED) ---- */
  function qmul(a, b) {
    return [a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3], a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
      a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1], a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0]];
  }
  function qnorm(q) { const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1; q[0] /= l; q[1] /= l; q[2] /= l; q[3] /= l; return q; }
  function qFromEuler(phi, theta, psi) {
    const cr = Math.cos(phi / 2), sr = Math.sin(phi / 2), cp = Math.cos(theta / 2), sp = Math.sin(theta / 2), cy = Math.cos(psi / 2), sy = Math.sin(psi / 2);
    return [cr * cp * cy + sr * sp * sy, sr * cp * cy - cr * sp * sy, cr * sp * cy + sr * cp * sy, cr * cp * sy - sr * sp * cy];
  }
  function qToMat(q, m) { // m: row-major 3x3, body -> NED
    const [w, x, y, z] = q;
    m[0] = 1 - 2 * (y * y + z * z); m[1] = 2 * (x * y - w * z); m[2] = 2 * (x * z + w * y);
    m[3] = 2 * (x * y + w * z); m[4] = 1 - 2 * (x * x + z * z); m[5] = 2 * (y * z - w * x);
    m[6] = 2 * (x * z - w * y); m[7] = 2 * (y * z + w * x); m[8] = 1 - 2 * (x * x + y * y);
    return m;
  }
  const b2n = (m, v) => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
  const n2b = (m, v) => [m[0] * v[0] + m[3] * v[1] + m[6] * v[2], m[1] * v[0] + m[4] * v[1] + m[7] * v[2], m[2] * v[0] + m[5] * v[1] + m[8] * v[2]];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const clamp = (v, a, b) => (v < a ? a : (v > b ? b : v));

  function create(opts) {
    const o = opts || {};
    const A = {
      // state (NED)
      pos: [0, 0, 0], vel: [0, 0, 0], q: [1, 0, 0, 0], w: [0, 0, 0],
      // mass
      mass: (o.massLb || 2200) * LB, fuel: o.fuelLb !== undefined ? o.fuelLb : 150,
      Ixx: 948 * SLUGFT2, Iyy: 1285 * SLUGFT2, Izz: 1906 * SLUGFT2, Ixz: 0,
      // controls (pilot)
      ctl: { elev: 0, ail: 0, rud: 0, thr: 0, brakeL: 0, brakeR: 0, flapCmd: 0, trim: 0, mixture: 1, mags: 3, starter: false, parking: false },
      // surfaces
      de: 0, da: 0, dr: 0, flap: 0,
      // engine
      rpm: 0, running: o.running !== false, map: 29.9, egt: 0, oilT: 75, oilP: 0, ff: 0, power: 0, thrust: 0, propOmega: 0,
      // aero outputs
      alpha: 0, beta: 0, tas: 0, ias: 0, qbar: 0, mach: 0, stalled: false, stallWarn: 0, alphaDot: 0, _alphaPrev: 0,
      // ground
      onGround: false, gearLoad: [0, 0, 0], gearComp: [0, 0, 0], wheelSpin: [0, 0, 0], skid: 0, surface: 'asfalt',
      contactEvents: [], damage: null, lastTouch: null,
      // environment hook
      env: o.env || null,
      // instruments
      nz: 1, accB: [0, 0, 0], turnRate: 0, slip: 0, vsi: 0, vsiLag: 0, gyroHeading: 0, crashed: false,
      t: 0,
      samandira: o.samandira || 0, tekerAsagi: o.tekerAsagi === undefined ? 1 : o.tekerAsagi, tekerKonum: o.tekerAsagi === 0 ? 0 : 1,
      suDumeni: 1, hidro: null, suda: false,
    };
    if (A.samandira) { samandiraKur(A); }
    A.mass0 = A.mass;
    if (A.running) { A.rpm = 800; A.propOmega = 800 / 60 * 2 * Math.PI; }
    return A;
  }

  function setPose(A, n, e, hMSL, headingRad, pitchRad, rollRad, speed) {
    A.pos = [n, e, -hMSL];
    A.q = qnorm(qFromEuler(rollRad || 0, pitchRad || 0, headingRad || 0));
    const m = qToMat(A.q, new Float64Array(9));
    A.vel = b2n(m, [speed || 0, 0, 0]);
    A.w = [0, 0, 0];
    A.gyroHeading = headingRad || 0;
    A.tas = speed || 0; A.ias = (speed || 0) * Math.sqrt(atmos(hMSL).rho / RHO0);
    A.crashed = false; A.damage = null;
  }
  function euler(A) {
    const [w, x, y, z] = A.q;
    const phi = Math.atan2(2 * (w * x + y * z), 1 - 2 * (x * x + y * y));
    const theta = Math.asin(clamp(2 * (w * y - z * x), -1, 1));
    const psi = Math.atan2(2 * (w * z + x * y), 1 - 2 * (y * y + z * z));
    return { roll: phi, pitch: theta, heading: psi };
  }

  /* default flat environment (tests). Real game supplies terrain, wind and surface. */
  const flatEnv = {
    groundH: () => 0, groundN: (n, e, out) => { out[0] = 0; out[1] = 0; out[2] = -1; return out; },
    wind: (n, e, h, t, out) => { out[0] = 0; out[1] = 0; out[2] = 0; return out; },
    surface: () => 'asfalt', dT: 0, qnh: 101325,
  };
  const SURF = {
    asfalt: { roll: 0.024, mu: 0.8, brake: 0.4, rough: 0.0 },
    beton: { roll: 0.02, mu: 0.8, brake: 0.4, rough: 0.0 },
    cim: { roll: 0.06, mu: 0.55, brake: 0.35, rough: 0.012 },
    toprak: { roll: 0.08, mu: 0.5, brake: 0.3, rough: 0.02 },
    su: { roll: 0.5, mu: 0.1, brake: 0.0, rough: 0.05 },
  };

  const M3 = new Float64Array(9), GN = [0, 0, -1], WIND = [0, 0, 0];

  function engine(A, dt, atm, vAxial) {
    const c = A.ctl;
    const ambInHg = atm.p / 3386.39;
    // starter / magnetos
    if (!A.running && c.starter && c.mags > 0 && A.fuel > 0 && c.mixture > 0.3) {
      if (A.rpm > 350) { A.running = true; }
    }
    if (A.running && (c.mags === 0 || A.fuel <= 0 || c.mixture < 0.15)) { A.running = false; }
    const omega = Math.max(A.propOmega, 0);
    const rpm = omega * 60 / (2 * Math.PI);
    // manifold pressure: throttle plate between idle vacuum and ambient (minus ram/intake loss)
    const thr = clamp(c.thr, 0, 1);
    const minMP = clamp(8.3 * Math.pow(700 / Math.max(rpm, 300), 0.8), 4.5, 12); // closed throttle: more vacuum at higher rpm
    let map = A.running ? minMP + (ambInHg - 0.4 - minMP) * Math.pow(thr, 0.75) : ambInHg;
    map = Math.min(map, ambInHg - 0.1);
    A.map += (map - A.map) * Math.min(1, dt * 6);
    // indicated power ~ rpm x (MAP - friction MP), temperature correction, mixture and magneto drop
    let P = 0;
    if (A.running) {
      const tempK = Math.sqrt(288.15 / atm.T);
      const magDrop = c.mags === 3 ? 1 : 0.95;
      const mixEff = 1 - 0.6 * Math.pow(clamp((c.mixture - 0.85) / 0.85, -1, 1), 2) * (c.mixture < 0.85 ? 1 : 0.3);
      P = 180 * HP * (rpm / 2700) * Math.max(A.map - 3.8, 0) / (28.5 - 3.8) * tempK * magDrop * mixEff;
      // pumping loss against a closed throttle plate (360 in^3 four-stroke)
      const pump = Math.max(ambInHg - A.map, 0) * 3386.39 * 0.0059 / 2 * (rpm / 60);
      P = Math.max(P - pump, -pump);
    }
    // friction / pumping torque (always), starter torque
    const Qfric = A.running ? 2 + rpm * 0.002 : 30 + rpm * 0.015; // brake hp is net; compression drag when dead
    const Qstart = (!A.running && c.starter) ? (rpm < 600 ? 160 : 0) : 0;
    // propeller
    const n = Math.max(omega / (2 * Math.PI), 0.5);
    const J = Math.max(vAxial, 0) / (n * PROP_D);
    const ct = CT(J) * (0.66 + 0.34 * Math.min(J / 0.42, 1)), cp = CP(J); // static thrust trimmed to flight-test take-off distance
    const thrust = ct * atm.rho * n * n * Math.pow(PROP_D, 4);
    const Pprop = cp * atm.rho * n * n * n * Math.pow(PROP_D, 5);
    const Qe = P / Math.max(omega, 5);
    const Qp = Pprop / Math.max(omega, 5);
    const domega = (Qe + Qstart - Qp - Qfric * Math.sign(omega + 1e-3)) / PROP_I;
    A.propOmega = Math.max(0, omega + domega * dt);
    if (!A.running && A.propOmega < 2 && !c.starter) { A.propOmega = Math.max(0, A.propOmega - dt * 5); }
    A.rpm = A.propOmega * 60 / (2 * Math.PI);
    A.power = P;
    A.thrust = omega > 1 ? thrust : 0;
    A.propQ = Qp;
    // fuel (bsfc 0.42 lb/hp/h), gauges
    A.ff = P / HP * 0.42 / 3600 * LB; // kg/s
    if (A.ff > 0) { A.fuel = Math.max(0, A.fuel - A.ff * dt / LB); A.mass -= A.ff * dt; }
    A.egt += ((A.running ? 650 + P / HP * 2.2 - (c.mixture - 0.8) * 300 : 20) - A.egt) * Math.min(1, dt * 0.4);
    A.oilT += ((A.running ? 80 + P / HP * 0.12 : 20) - A.oilT) * Math.min(1, dt * 0.01);
    A.oilP += ((A.running ? clamp(rpm / 1215, 0, 1) * 70 : 0) - A.oilP) * Math.min(1, dt * 2);
    // propwash induced velocity (actuator disc)
    const Va = Math.max(vAxial, 0);
    A.vi = 0.5 * (-Va + Math.sqrt(Va * Va + 2 * Math.max(A.thrust, 0) / (atm.rho * PROP_A)));
  }

  function step(A, dt) {
    const env = A.env || flatEnv;
    const c = A.ctl;
    A.t += dt;
    const m = qToMat(A.q, M3);
    const hMSL = -A.pos[2];
    const atm = atmos(hMSL, env.dT, env.qnh);
    // wind (NED) and air-relative body velocity
    env.wind(A.pos[0], A.pos[1], hMSL, A.t, WIND);
    const vAirN = [A.vel[0] - WIND[0], A.vel[1] - WIND[1], A.vel[2] - WIND[2]];
    const vb = n2b(m, vAirN);
    const V = Math.max(Math.hypot(vb[0], vb[1], vb[2]), 0.01);
    const alpha = Math.atan2(vb[2], vb[0]);
    const beta = Math.asin(clamp(vb[1] / V, -1, 1));
    A.alphaDot = clamp((alpha - A._alphaPrev) / dt, -3, 3); A._alphaPrev = alpha;
    A.alpha = alpha; A.beta = beta; A.tas = V;
    const qbar = 0.5 * atm.rho * V * V;
    A.qbar = qbar; A.mach = V / atm.a;
    A.ias = Math.sqrt(2 * qbar / RHO0) * (vb[0] > 0 ? 1 : 0.2);
    // surfaces (actuator rates)
    const ec = clamp(c.elev + c.trim * 0.35, -1, 1);
    const deT = ec < 0 ? ec * 0.49 : ec * 0.4;
    A.de += clamp(deT - A.de, -dt * 2.5, dt * 2.5);
    A.da += clamp(clamp(c.ail, -1, 1) * 0.3 - A.da, -dt * 2.5, dt * 2.5);
    A.dr += clamp(-clamp(c.rud, -1, 1) * 0.28 - A.dr, -dt * 2.5, dt * 2.5); // right pedal -> TE right -> yaw right
    A.flap += clamp(c.flapCmd - A.flap, -dt * 4.0, dt * 4.0);
    // engine & prop
    engine(A, dt, atm, vb[0]);
    const vind = vb[0] + (A.vi || 0); // JSBSim: u + prop induced velocity
    const qInd = 0.5 * atm.rho * vind * Math.abs(vind);
    const qWash = 0.5 * atm.rho * (A.vi || 0) * (A.vi || 0);
    // stall hysteresis
    const aw = alpha + 0.026;
    if (aw > 0.297) { A.stalled = true; } else if (aw < 0.22) { A.stalled = false; }
    const hyst = A.stalled ? 1 : 0;
    // ground effect: height of aero ref / span
    const arp = b2n(m, AERORP);
    const gH = env.groundH(A.pos[0] + arp[0], A.pos[1] + arp[1]);
    const hAGL = Math.max(0, (-A.pos[2] - arp[2]) - Math.max(gH, 0));
    const hb = hAGL / B;
    const kl = kCLge(hb), kd = kCDge(hb);
    const ci2v = C / (2 * V), bi2v = B / (2 * V);
    const p = A.w[0], q = A.w[1], r = A.w[2];
    const flapDeg = A.flap;
    // coefficients
    const CL = CLwbh(alpha, hyst) * kl + CLDf(flapDeg) * kl + 0.43 * A.de + 1.7 * ci2v * A.alphaDot + 3.9 * ci2v * q;
    const CD = 0.029 * cdKatsayi(A) + CDDf(flapDeg) * kd + CDwbhT(alpha, flapDeg) * kd + 0.15 * Math.abs(beta) + 0.012 * Math.abs(A.de);
    const CY = CYbT(beta, flapDeg) + 0.15 * A.dr;
    const rSat = clamp(r * bi2v / 0.15, -1, 1);
    const Cl = -0.092 * beta * ClbK(aw) - 0.484 * bi2v * p + ClrA(aw) * bi2v * r * (A.stalled ? 1 + 20 * Math.abs(rSat) : 1) * 1
      + 0.2 * A.da * ClDaT(aw, hyst) + 0.0147 * A.dr;
    const alphaDeg = alpha * 180 / Math.PI;
    let Cm = CmoT(qbar / 47.880259) - alpha * CmaK(Math.abs(alphaDeg)) - 12.4 * ci2v * q - 7.27 * ci2v * A.alphaDot + CmdfT(flapDeg);
    const CmDe = -A.de * CmdeT(A.de, Math.abs(alphaDeg)) * (qInd / Math.max(qbar, 1));
    Cm += CmDe;
    let Cn = CnbT(beta) - 0.0937 * bi2v * r + CnrfT(r, aw) * bi2v
      + 0.6 * A.da * CndaT(aw, beta) + CnpT(aw) * bi2v * p - 0.0645 * A.dr * (qInd / Math.max(qbar, 1));
    Cn += -0.05 * (qWash / Math.max(qbar, 30)); // spiral slipstream on the fin (left yaw at high power, low speed)
    // forces in body axes
    const L = qbar * S * CL, D = qbar * S * CD, Y = qbar * S * CY;
    const ca = Math.cos(alpha), sa = Math.sin(alpha), cb = Math.cos(beta), sb = Math.sin(beta);
    const Fa = [-D * ca * cb - Y * ca * sb + L * sa, -D * sb + Y * cb, -D * sa * cb - Y * sa * sb - L * ca];
    let Mx = qbar * S * B * Cl, My = qbar * S * C * Cm, Mz = qbar * S * B * Cn;
    // aero force acts at the aero reference point
    const ma = cross(AERORP, Fa);
    Mx += ma[0]; My += ma[1]; Mz += ma[2];
    // propeller thrust, torque reaction, P-factor, gyroscopic precession
    const F = [Fa[0] + A.thrust, Fa[1], Fa[2]];
    const mt = cross(PROP, [A.thrust, 0, 0]);
    Mx += mt[0] - (A.propQ || 0) * 0.9; My += mt[1]; Mz += mt[2];
    Mz += -0.22 * A.thrust * clamp(alpha, -0.4, 0.4);
    Mz += PROP_I * A.propOmega * q * 0.6; My += -PROP_I * A.propOmega * r * 0.6;
    // gravity
    const gB = n2b(m, [0, 0, A.mass * G0]);
    F[0] += gB[0]; F[1] += gB[1]; F[2] += gB[2];
    // landing gear and structure
    ground(A, m, F, env, dt, (mom) => { Mx += mom[0]; My += mom[1]; Mz += mom[2]; });
    if (A.samandira) {
      A.tekerKonum += clamp(A.tekerAsagi - A.tekerKonum, -dt / 8, dt / 8);   // amfibi teker iniş/kalkış 8 sn (TAHMİN)
      hidro(A, m, F, env, dt, (mom) => { Mx += mom[0]; My += mom[1]; Mz += mom[2]; });
    }
    // integrate translation (NED)
    const fN = b2n(m, F);
    A.accB = [(F[0] - gB[0]) / A.mass, (F[1] - gB[1]) / A.mass, (F[2] - gB[2]) / A.mass];
    A.nz = -(F[2] - gB[2]) / (A.mass * G0);
    A.vel[0] += fN[0] / A.mass * dt; A.vel[1] += fN[1] / A.mass * dt; A.vel[2] += fN[2] / A.mass * dt;
    A.pos[0] += A.vel[0] * dt; A.pos[1] += A.vel[1] * dt; A.pos[2] += A.vel[2] * dt;
    // rotation (body), diagonal inertia + Ixz
    const I = [A.Ixx * (A.mass / A.mass0) ** 0.5, A.Iyy * (A.mass / A.mass0) ** 0.5, A.Izz * (A.mass / A.mass0) ** 0.5];
    const Iw = [I[0] * p, I[1] * q, I[2] * r];
    const gyr = cross(A.w, Iw);
    A.w[0] += (Mx - gyr[0]) / I[0] * dt;
    A.w[1] += (My - gyr[1]) / I[1] * dt;
    A.w[2] += (Mz - gyr[2]) / I[2] * dt;
    const dq = qmul(A.q, [0, A.w[0], A.w[1], A.w[2]]);
    A.q[0] += 0.5 * dq[0] * dt; A.q[1] += 0.5 * dq[1] * dt; A.q[2] += 0.5 * dq[2] * dt; A.q[3] += 0.5 * dq[3] * dt;
    qnorm(A.q);
    // instruments
    const e = euler(A);
    A.turnRate = (A.w[2] * Math.cos(e.roll) + A.w[1] * Math.sin(e.roll)) / Math.max(Math.cos(e.pitch), 0.2);
    A.slip = clamp(A.accB[1] / G0, -1, 1);
    const vs = -A.vel[2];
    A.vsi += (vs - A.vsi) * Math.min(1, dt * 0.9);
    A.gyroHeading = e.heading;
    A.stallWarn = clamp((aw - 0.21) / 0.05, 0, 1) * (A.onGround ? 0 : 1) * (V > 8 ? 1 : 0);
    return A;
  }

  const PTW = [0, 0, 0], GNTMP = [0, 0, -1];
  function ground(A, m, F, env, dt, addM) {
    let anyWheel = false;
    const GL = A.samandira ? amfibiTakim(A) : GEAR;
    for (let i = 0; i < GL.length; i++) {
      const g = GL[i];
      if (!g) { A.gearLoad[i] = 0; A.gearComp[i] = 0; continue; }
      const rN = b2n(m, g.p);
      const pn = A.pos[0] + rN[0], pe = A.pos[1] + rN[1], pd = A.pos[2] + rN[2];
      const gh = env.groundH(pn, pe);
      if (A.samandira && env.surface(pn, pe) === 'su') { A.gearLoad[i] = 0; A.gearComp[i] = 0; continue; }
      const pen = gh - (-pd);
      if (pen <= 0) { A.gearLoad[i] = 0; A.gearComp[i] = 0; continue; }
      anyWheel = true;
      const nrm = env.groundN(pn, pe, GNTMP);  // up normal (NED, z<0)
      const up = [nrm[0], nrm[1], nrm[2]];
      const wb = cross(A.w, g.p);
      const vp = b2n(m, wb); vp[0] += A.vel[0]; vp[1] += A.vel[1]; vp[2] += A.vel[2];
      const penRate = -(vp[0] * up[0] + vp[1] * up[1] + vp[2] * up[2]);
      const surf = SURF[env.surface(pn, pe)] || SURF.asfalt;
      A.surface = env.surface(pn, pe);
      if (!A.samandira && A.surface === 'su' && !A.damage && Math.hypot(A.vel[0], A.vel[1]) > 10) { A.damage = { part: 'tekerlek suya değdi', speed: Math.hypot(A.vel[0], A.vel[1]), t: A.t }; }
      let comp = Math.min(pen, 0.3);
      let Fn = g.k * comp + g.c * penRate;
      if (pen > 0.3) { Fn += (pen - 0.3) * g.k * 8; }
      Fn = Math.max(Fn, 0);
      if (surf.rough > 0) { Fn *= 1 + surf.rough * Math.sin(A.t * 37 + i * 2.1) * Math.min(1, A.tas / 8); }
      A.gearLoad[i] = Fn; A.gearComp[i] = pen;
      // wheel frame: rolling direction = body x (steered for the nose wheel), projected on the ground plane
      let fwd = b2n(m, [1, 0, 0]);
      if (g.steer) {
        const st = -A.dr / 0.28 * 0.17 * clamp(1.4 - A.tas / 25, 0.3, 1);
        const rgt = b2n(m, [0, 1, 0]);
        fwd = [fwd[0] + rgt[0] * Math.tan(st), fwd[1] + rgt[1] * Math.tan(st), fwd[2] + rgt[2] * Math.tan(st)];
      }
      const fd = dot(fwd, up); fwd = [fwd[0] - up[0] * fd, fwd[1] - up[1] * fd, fwd[2] - up[2] * fd];
      const fl = Math.hypot(fwd[0], fwd[1], fwd[2]) || 1; fwd = [fwd[0] / fl, fwd[1] / fl, fwd[2] / fl];
      const side = cross(up, fwd);
      const vLong = dot(vp, fwd), vLat = dot(vp, side);
      let brake = 0;
      if (g.brake < 0) { brake = Math.max(A.ctl.brakeL, A.ctl.parking ? 1 : 0); }
      if (g.brake > 0) { brake = Math.max(A.ctl.brakeR, A.ctl.parking ? 1 : 0); }
      const muLong = g.kizak ? g.kizak[0] : (g.roll !== undefined ? Math.max(g.roll, surf.roll) : surf.roll) + brake * surf.brake;
      const Flong = -muLong * Fn * Math.tanh(vLong / 0.25);
      const Flat = -(g.kizak ? g.kizak[1] : (g.yanMu !== undefined ? g.yanMu : surf.mu)) * Fn * Math.tanh(vLat / 0.35);
      A.skid = Math.max(A.skid, Math.abs(vLat) > 1.2 ? Math.min(1, Math.abs(vLat) / 5) : 0);
      A.wheelSpin[i] = vLong / 0.19;
      const fw = [up[0] * Fn + fwd[0] * Flong + side[0] * Flat, up[1] * Fn + fwd[1] * Flong + side[1] * Flat, up[2] * Fn + fwd[2] * Flong + side[2] * Flat];
      const fb = n2b(m, fw);
      F[0] += fb[0]; F[1] += fb[1]; F[2] += fb[2];
      addM(cross(g.p, fb));
      if (penRate > 0.4 && !A.lastTouch) { A.lastTouch = { t: A.t, vs: penRate, wheel: g.name }; }
    }
    // structure (damage, scraping)
    for (let i = 0; i < HARD.length; i++) {
      const h = HARD[i];
      const rN = b2n(m, h.p);
      const pn = A.pos[0] + rN[0], pe = A.pos[1] + rN[1], pd = A.pos[2] + rN[2];
      const pen = env.groundH(pn, pe) - (-pd);
      if (pen <= 0) { continue; }
      const wb = cross(A.w, h.p);
      const vp = b2n(m, wb); vp[0] += A.vel[0]; vp[1] += A.vel[1]; vp[2] += A.vel[2];
      const sp = Math.hypot(vp[0], vp[1], vp[2]);
      const suH = env.surface(pn, pe) === 'su';   // su yüzeyi kaya değil: yapı noktası suda yumuşak karşılık görür
      const Fn = (suH ? 0.1 : 1) * (60000 * Math.min(pen, 0.5) + 9000 * Math.max(-vp[2], 0));
      const fw = [-vp[0] / (sp + 0.1) * Fn * 0.5, -vp[1] / (sp + 0.1) * Fn * 0.5, -Fn];
      const fb = n2b(m, fw);
      F[0] += fb[0]; F[1] += fb[1]; F[2] += fb[2];
      addM(cross(h.p, fb));
      if (!h.soft || sp > 12 || pen > 0.25) {
        if (!A.damage) { A.damage = { part: h.name, speed: sp, t: A.t }; }
      }
    }
    A.skid *= Math.exp(-dt * 6);
    A.onGround = anyWheel;
    // re-arm touchdown scoring after a second fully airborne (touch-and-go, bounce, second landing)
    A.airT = anyWheel ? 0 : (A.airT || 0) + dt;
    if (A.airT > 1 && A.lastTouch) { A.lastTouch = null; }
    // hard landing check
    const vsDown = A.vel[2];
    if (anyWheel && vsDown > 4.5 && !A.damage) { A.damage = { part: 'iniş takımı', speed: vsDown, t: A.t }; }
  }

  /* ======================== AMFİBİ ŞAMANDIRA ve HİDRODİNAMİK ========================
     Kaynak (GPL-2.0, birebir taşındı):
       - c172p-team/c172p Systems/c172p-hydrodynamics.xml (A. Gidenstam 2015; Dany93, wlbragg 2018):
         kaldırma, yunuslama ve yatış momenti tabloları Gerris akışkan çözücüsüyle şamandıranın 3B modelinden
         hesaplanmış; sürükleme, yan kuvvet, kayma (planing), sönüm ve su dümeni terimleri.
       - FlightGear fgdata Aircraft/Generic/JSBSim/Systems/hydrodynamics.xml (A. Gidenstam 2008-2018):
         gövde konumu (HRP yüksekliği), akış açısı (beta), hız bileşenleri, kuvvetlerin dünya eksenine dağıtımı.
       - c172p.xml <external_reactions>: kuvvet noktası ve moment çiftleri; bushkit.xml: amfibi ağırlığı (2 x 138 lb),
         CDo çarpanları (şamandıra 1,22; teker açık 1,3); şamandıra kızak ve amfibi teker temasları.
     JSBSim kanal sırası korunur: bir kanal sonra hesaplanan bir değeri kullanıyorsa bir önceki adımın değeri okunur
     (active-norm, displacement-drag, planing-lift). Su yüzeyi gerçek FFT denizinden (env.suY) okunur; JSBSim'in tek
     sinüs dalgası yerine dalganın gövde boyunca eğimi ölçülür (işaretler fiziksel tanımla: suyun burunda yükselmesi
     gövdeyi suya göre burun aşağı yapar). Tek matematik özdeşliği: (1+sin(2|p|-π/2))/sin(2|p|) = tan|p| (p=0'da 0/0
     yerine 0). Ege modeli sabit CG kullanır; şamandıra kütlesi kütleye ve eylemsizliğe eklenir, CG kayması (≈ -5 in)
     modellenmez. */
  const LBF = 4.4482216152605, LBSFT = 1.3558179483314;
  const RHO_W = 1.9736403;                 // hydro/environment/rho-slug_ft3 (deniz suyu, 20 °C)
  const HRP = [-30, 0, 34];                // metrics/hydro-rp-{x,y,z}-in
  const HYD_BEAM = 9.8, HYD_LEN = 18.3;    // metrics/hydro-beam-ft, metrics/hydro-length-ft
  const FB2 = 7.34, FB3 = 19.90, HULL_L = 18.3;
  const H_LOC = bodyOf(32.6, 0, 38.5);     // hydro-X/Y/Z
  const H_P = [bodyOf(20.6, 0, 38.5), bodyOf(44.6, 0, 38.5)];      // hydro-pitch[0..1]
  const H_YR = [bodyOf(32.6, -12.0, 38.5), bodyOf(32.6, 12.0, 38.5)]; // hydro-yaw[0..1], hydro-roll[0..1]
  function t3(rows, cols, bps, data) {
    const f = data.map((d) => t2(rows, cols, d));
    return function (r, c, h) {
      if (h <= bps[0]) { return f[0](r, c); }
      for (let i = 1; i < bps.length; i++) {
        if (h <= bps[i]) { const a = f[i - 1](r, c), b = f[i](r, c); return a + (b - a) * (h - bps[i - 1]) / (bps[i] - bps[i - 1]); }
      }
      return f[f.length - 1](r, c);
    };
  }
  const HR = [-8, -4, -2, 0, 2, 4, 8, 12], HC = [-8, -4, -2, 0, 2, 4, 8], HB = [4, 5, 6, 7, 8];
  const Z7 = () => [0, 0, 0, 0, 0, 0, 0];
  const Z8 = () => [Z7(), Z7(), Z7(), Z7(), Z7(), Z7(), Z7(), Z7()];
  const T_BUOY = t3(HR, HC, HB, [
    [[70.4697, 71.9988, 72.6889, 73.8903, 72.6889, 71.9985, 70.4697], [77.7445, 82.0522, 78.1528, 78.5465, 78.1528, 82.0522, 77.7445],
     [79.8715, 80.4772, 79.3203, 77.6527, 79.3203, 80.4772, 79.8715], [80.7664, 75.3661, 74.6665, 74.2406, 74.6665, 75.3661, 80.7664],
     [75.1609, 75.7221, 73.7974, 73.713, 73.7974, 75.7221, 75.1609], [75.5398, 74.7205, 74.4984, 73.9648, 74.4984, 74.7205, 75.5398],
     [77.0679, 76.9104, 75.6214, 75.2767, 75.6214, 76.91, 77.0679], [75.4109, 77.2332, 77.7152, 77.314, 77.7152, 77.2332, 75.4109]],
    [[52.3, 53.9739, 54.1208, 54.0187, 54.1208, 53.9739, 52.3], [60.7186, 60.7677, 61.0089, 59.8358, 61.0089, 60.7677, 60.7186],
     [61.0142, 65.455, 64.8822, 63.3651, 64.8822, 65.455, 61.0142], [64.4655, 69.4184, 69.2535, 70.1272, 69.2535, 69.4184, 64.4655],
     [66.1084, 70.8649, 73.2868, 74.539, 73.2868, 70.8649, 66.1084], [67.2642, 71.9501, 71.5609, 70.7939, 71.5609, 71.9501, 67.2642],
     [67.3543, 70.094, 69.5642, 69.6335, 69.5642, 70.094, 67.3543], [63.2775, 64.2165, 64.9451, 63.9354, 64.9451, 64.2165, 63.2775]],
    [[25.4825, 26.9554, 25.9179, 24.5584, 25.9179, 26.9554, 25.4825], [24.0267, 23.3142, 24.1937, 22.4124, 24.1937, 23.3142, 24.0267],
     [24.21, 24.1405, 22.0957, 20.8603, 22.0957, 24.1405, 24.21], [24.4535, 22.0509, 20.8428, 20.7541, 20.8428, 22.0509, 24.4536],
     [28.0905, 22.5761, 21.5485, 21.271, 21.5485, 22.5761, 28.0906], [27.3417, 26.1271, 23.9223, 25.0481, 23.9223, 26.127, 27.3432],
     [32.7235, 33.5893, 33.8572, 33.1867, 33.8572, 33.5893, 32.7234], [37.0016, 38.9945, 39.4426, 38.374, 39.4426, 38.9945, 37.0016]],
    [[6.25045, 2.68815, 1.66639, 1.27294, 1.66639, 2.68652, 6.25045], [3.56943, 1.02463, 0.446949, 0.269098, 0.446957, 1.02463, 3.56947],
     [2.81221, 0.626676, 0.26499, 0.183048, 0.264992, 0.62668, 2.81222], [2.13289, 0.420421, 0.183404, 0.166645, 0.183405, 0.420425, 2.13288],
     [1.98427, 0.350449, 0.155825, 0.171879, 0.155826, 0.350451, 1.98427], [2.17672, 0.384672, 0.199169, 0.16473, 0.199169, 0.384676, 2.17672],
     [5.4849, 1.17043, 0.390792, 0.226396, 0.390796, 1.17044, 5.48479], [11.1033, 7.5258, 6.05007, 5.45615, 6.05007, 7.5258, 11.1033]],
    Z8()]);
  const T_PITCH = t3(HR, HC, HB, [
    [[-49.8934, -52.6368, -53.7658, -56.1033, -53.766, -52.6365, -49.8936], [-80.7443, -102.053, -99.3077, -102.284, -99.3077, -102.052, -80.7444],
     [-92.4784, -105.592, -107.941, -105.992, -107.941, -105.592, -92.4782], [-102.174, -94.6973, -91.698, -91.5532, -91.698, -94.6973, -102.174],
     [-85.781, -86.6013, -83.744, -84.3092, -83.744, -86.6013, -85.781], [-76.4024, -75.1258, -76.4317, -79.8259, -76.4318, -75.1257, -76.4025],
     [-76.0785, -66.8813, -62.4486, -61.0493, -62.4486, -66.8812, -76.0788], [-70.4194, -64.056, -62.4022, -61.8628, -62.4022, -64.0561, -70.4196]],
    [[33.4887, 42.7619, 44.8523, 45.2644, 44.8523, 42.7618, 33.4887], [2.43921, 17.0136, 20.9835, 22.6711, 20.9835, 17.0137, 2.43937],
     [-22.1875, -9.67182, -3.89045, -0.853817, -3.89048, -9.67178, -22.1875], [-48.2256, -44.745, -42.5473, -43.7305, -42.5471, -44.7452, -48.2257],
     [-68.4349, -80.8253, -85.0642, -87.2098, -85.0641, -80.8253, -68.435], [-89.499, -105.483, -109.071, -109.978, -109.071, -105.483, -89.499],
     [-121.571, -127.118, -126.238, -126.398, -126.238, -127.118, -121.571], [-128.174, -131.081, -132.757, -130.413, -132.757, -131.081, -128.174]],
    [[48.9994, 60.7321, 61.0332, 59.1263, 61.0332, 60.732, 48.9993], [30.9213, 38.3046, 41.7565, 39.5816, 41.7565, 38.3046, 30.9214],
     [19.2704, 28.0892, 28.0822, 27.1484, 28.0822, 28.0892, 19.2704], [3.57206, 12.2632, 14.1529, 14.8735, 14.1529, 12.2632, 3.57202],
     [-21.2887, -6.2624, -2.26959, -0.916582, -2.26962, -6.26242, -21.2887], [-44.7696, -37.2403, -30.0576, -29.7852, -30.0576, -37.2399, -44.7787],
     [-95.0674, -116.215, -121.7, -120.712, -121.7, -116.215, -95.0672], [-140.104, -161.546, -166.883, -163.78, -166.883, -161.546, -140.104]],
    [[19.4398, 8.78683, 5.33896, 3.89086, 5.33897, 8.7802, 19.4398], [8.0711, 2.34596, 0.687956, 0.19446, 0.68797, 2.34597, 8.07113],
     [4.75018, 0.970148, 0.0744521, -0.143791, 0.0744605, 0.970156, 4.75019], [1.96616, 0.183646, -0.142763, -0.182171, -0.14276, 0.183652, 1.96635],
     [0.162832, -0.150639, -0.188178, -0.218317, -0.188178, -0.150631, 0.162831], [-1.86948, -0.45569, -0.283048, -0.234038, -0.283047, -0.455692, -1.86949],
     [-23.9856, -4.26476, -1.01733, -0.45322, -1.01735, -4.2648, -23.9848], [-64.3624, -51.9159, -45.7478, -42.8309, -45.7478, -51.9159, -64.3625]],
    Z8()]);
  const T_ROLL = t3(HR, HC, HB, [
    [[8.72367, 3.4119, 1.51942, -3.96596e-05, -1.51953, -3.41223, -8.72358], [-5.83223, -3.93577, -2.91107, -0.000262513, 2.91107, 3.9358, 5.83257],
     [-17.6198, -11.69, -6.55986, -0.000206154, 6.55992, 11.6901, 17.6198], [-28.7458, -14.424, -6.41822, -0.000296678, 6.4183, 14.4241, 28.7458],
     [-34.7317, -13.1807, -2.43002, -0.000283589, 2.4301, 13.1808, 34.7317], [-29.6613, -13.7711, -7.79658, -0.000262128, 7.79648, 13.7712, 29.6618],
     [-22.0225, -12.6664, -6.95697, -1.43722e-05, 6.95702, 12.6664, 22.0223], [-11.6461, -7.07278, -3.19646, -3.8768e-05, 3.19645, 7.07265, 11.6463]],
    [[41.7095, 21.3349, 10.7468, -1.23669e-05, -10.7468, -21.3349, -41.7097], [58.1077, 29.4764, 15.0887, -0.000207035, -15.0888, -29.4765, -58.1078],
     [65.6045, 35.3532, 17.9802, -3.10252e-06, -17.9804, -35.3534, -65.6045], [69.6288, 39.5229, 20.3001, 5.04923e-05, -20.3004, -39.5261, -69.6288],
     [65.0925, 37.8059, 19.1963, 1.20412e-05, -19.1964, -37.806, -65.0925], [56.2429, 31.1272, 16.1416, -6.82378e-06, -16.1415, -31.1273, -56.243],
     [41.3347, 20.6953, 10.6429, -7.48679e-05, -10.6429, -20.6955, -41.3348], [32.9876, 16.7757, 8.8982, -5.18437e-05, -8.89822, -16.7759, -32.9877]],
    [[59.9977, 32.4897, 16.1373, -9.38677e-05, -16.1375, -32.4898, -59.9979], [70.4555, 37.779, 19.3986, -0.000217243, -19.3987, -37.7792, -70.4555],
     [75.9963, 42.6932, 20.4349, -9.6388e-05, -20.435, -42.6933, -75.9964], [80.5515, 43.7846, 21.2748, -0.000103545, -21.2749, -43.7847, -80.5516],
     [94.1445, 47.7392, 23.8101, -0.000197113, -23.8102, -47.7393, -94.1445], [92.4242, 55.9008, 27.5434, -0.000446517, -27.5435, -55.9005, -92.428],
     [92.8873, 49.2672, 24.9231, -0.000181934, -24.9233, -49.2673, -92.8874], [65.3364, 33.9039, 16.95, -0.000132855, -16.9501, -33.9039, -65.3364]],
    [[23.9861, 9.62826, 4.2526, -5.26029e-06, -4.25267, -9.62115, -23.9861], [13.5796, 3.49076, 1.09329, -0.000141604, -1.09332, -3.49078, -13.5797],
     [10.6018, 1.96309, 0.405623, 3.72998e-06, -0.405629, -1.9631, -10.6018], [7.80344, 1.08544, 0.117885, 2.28405e-05, -0.117891, -1.08545, -7.80341],
     [7.23067, 0.884924, 0.0521751, 1.8926e-05, -0.0521773, -0.884932, -7.23069], [8.03733, 0.901537, 0.13761, 2.1666e-05, -0.137612, -0.901544, -8.03735],
     [21.0973, 4.02066, 0.933718, -1.0396e-06, -0.933731, -4.02069, -21.097], [41.9683, 23.6979, 11.763, -2.3787e-05, -11.7631, -23.6979, -41.9684]],
    Z8()]);
  const T_TAMP = t1([[0.0, 1.0], [1.3, 1.0], [2.0, 0.6], [2.5, 0.0]]);       // transverse-wave/wave-amplitude-ft
  const T_TTRIM = t1([[0.0, 0.0], [1.2, 0.0], [1.3, 1.0]]);                 // transverse-wave/pitch-trim-change-deg
  const T_PREG = t1([[5, 0], [25, -5], [35, 0]]);                            // float/pitch-deg (power regime)
  const T_DISP = t1([[10, 1], [15, 8], [20, 4], [30, 3], [36, 1]]);          // displacement-drag (power regime)
  const T_RUDD = t1([[-0.512, 5], [-0.225, 1], [0, 1], [0.225, 1], [0.486, 5]]);
  const T_PLP = t1([[-90, 0], [-45, 0.7], [-8, 1], [0.0, 1], [12, 0.1], [45, 0.07], [90, 0]]);
  const T_PLR = t1([[-90, 0], [-45, 0.7], [-8, 1], [0.0, 1], [8, 1], [45, 0.7], [90, 0]]);
  const CG_IN = CG;
  /* temas noktaları (c172p.xml <ground_reactions> + bushkit.xml): amfibi tekerleri ve şamandıra kızakları */
  const LBFT = LB * G0 / FT;   // lbs/ft -> N/m
  const AMF_TEKER = [
    { name: 'sol ön', p: bodyOf(-44.8, -56.889, -55), k: 5400 * LBFT, c: 1600 * LBFT, steer: false, brake: 0, yanMu: 0.05, roll: 0.02 },
    { name: 'sağ ön', p: bodyOf(-44.8, 56.889, -55), k: 5400 * LBFT, c: 1600 * LBFT, steer: false, brake: 0, yanMu: 0.05, roll: 0.02 },
    { name: 'sol', p: bodyOf(73.1, -56.889, -52.1), k: 5400 * LBFT, c: 1600 * LBFT, steer: false, brake: -1 },
    { name: 'sağ', p: bodyOf(73.1, 56.889, -52.1), k: 5400 * LBFT, c: 1600 * LBFT, steer: false, brake: 1 },
  ];
  const AMF_KIZAK = [[3.230, -51.0], [70.16, -48.0], [160.71, -43.9]].flatMap((q) => [-56.889, 56.889].map((y) => (
    { name: 'şamandıra', p: bodyOf(q[0], y, q[1]), k: 1830.15 * LBFT, c: 366.03 * LBFT, steer: false, brake: 0, kizak: [0.2, 0.5] })));
  const AMF_ACIK = AMF_TEKER.concat(AMF_KIZAK), AMF_KAPALI = AMF_TEKER.map(() => null).concat(AMF_KIZAK);
  function amfibiTakim(A) { return A.tekerKonum > 0.98 ? AMF_ACIK : AMF_KAPALI; }
  function samandiraKur(A) {
    // bushkit 4: 2 x 138 lb at (41, +-43, -25) in; parallel-axis inertia about the (fixed) CG
    const mk = 138 * LB, p = bodyOf(41, 43, -25);
    A.mass += 2 * mk;
    A.Ixx += 2 * mk * (p[1] * p[1] + p[2] * p[2]);
    A.Iyy += 2 * mk * (p[0] * p[0] + p[2] * p[2]);
    A.Izz += 2 * mk * (p[0] * p[0] + p[1] * p[1]);
    A.hidro = { buoy: 0, planLift: 0, dispDrag: 0, rollF: 0, active: 0, aktifOnce: 0, heightF: 99, pitchF: 0, vkt: 0, fbz: 0, fdrag: 0 };
  }
  function cdKatsayi(A) { return A.samandira ? 1.22 * (A.tekerAsagi ? 1.3 : 1.0) : 1.0; }   // gear/drag-coef[4], [6]
  function hidro(A, m, F, env, dt, addM) {
    const H = A.hidro;
    const e = euler(A);
    const phi = e.roll, th = e.pitch, psi = e.heading;
    const hN = b2n(m, bodyOf(HRP[0], HRP[1], HRP[2]));
    const pn = A.pos[0] + hN[0], pe = A.pos[1] + hN[1];
    const suda = !!env.suY && env.surface(pn, pe) === 'su';
    const enabled = suda ? 1 : 0;                                            // floats-enabled-norm
    const g = 32.174049;                                                     // inertia/weight-lbs / inertia/mass-slugs
    const suYf = (n, ee) => env.suY(n, ee) / FT;
    const wl = suda ? suYf(pn, pe) : -1e3;                                   // hydro/environment/water-level-ft
    const hsl = -A.pos[2] / FT;
    const hAgl = hsl - (HRP[0] - CG_IN[0]) / 12 * Math.sin(th) + (HRP[2] - CG_IN[2]) / 12 * Math.cos(th) - (HRP[1] - CG_IN[1]) / 12 * Math.sin(phi) - wl;
    let wavePitch = 0, waveRoll = 0;
    if (suda) {
      const ch = Math.cos(psi), sh = Math.sin(psi), L2 = 0.5 * HYD_LEN * FT, B2 = 0.5 * HYD_BEAM * FT;
      const lf = suYf(pn + ch * L2, pe + sh * L2), la = suYf(pn - ch * L2, pe - sh * L2);
      const ls = suYf(pn - sh * B2, pe + ch * B2), lp = suYf(pn + sh * B2, pe - ch * B2);
      wavePitch = clamp(Math.atan2(lf - la, HYD_LEN) * 57.29578, -30, 30);
      waveRoll = clamp(Math.atan2(ls - lp, HYD_BEAM) * 57.29578, -50, 50);
    }
    const vN = A.vel[0] / FT, vE = A.vel[1] / FT, vD = A.vel[2] / FT;
    const v = Math.hypot(vN, vE);
    const course = Math.atan2(vE, vN);
    let beta = course - psi;
    if (beta < -Math.PI) { beta += 2 * Math.PI; } else if (beta > Math.PI) { beta -= 2 * Math.PI; }
    const vbx = Math.cos(beta) * v, vkt = 0.5924838 * v;
    const qbar = 0.5 * RHO_W * v * v, qbarU = 0.5 * RHO_W * vbx * Math.abs(vbx);
    const pr = A.rpm < 1300 ? 1 : 0;                                         // hydro/power-regime
    // Enable/disable (previous-step buoyancy and float roll, as in JSBSim's channel order)
    const active = clamp(enabled * 0.001 * (H.rollF > -100 ? 1 : 0) * (H.rollF < 100 ? 1 : 0) * H.buoy, 0, 1);
    // Common coefficients, displacement wave making
    const slr = 0.5924838 * vbx / Math.sqrt(HULL_L);
    const lam = 6.2831853 / g * vbx * vbx;
    const amp = T_TAMP(slr) * Math.sqrt(2.0 * H.dispDrag * lam / (3.1415927 * RHO_W * g * Math.max(0.0001, vbx)));
    const transTrim = lam > 1e-9 ? 57.29578 * T_TTRIM(slr) * Math.atan2(amp - amp * Math.sin(6.2831853 * HULL_L / lam), HULL_L) : 0;
    // Effective float position and orientation (squat and the sine-wave level are disabled in c172p; our wave is in wl)
    const heightF = hAgl - 0.2133;
    const pitchF = -3.0 + pr * T_PREG(vkt) + th * 57.29578 - wavePitch - clamp(transTrim, -30, 30);
    const rollF = phi * 57.29578 + waveRoll;
    const pitchFr = pitchF * 0.017453293;
    // Drag
    const weightLbs = A.mass / LB;
    const sb = Math.abs(Math.sin(beta));
    const dispDrag = 0.0150 * qbar * FB2 * Math.max(1.0, pr * T_DISP(vkt)) * Math.min(H.buoy / weightLbs, 1.0) * (1.0 + 10.0 * sb);
    const rudNorm = A.dr / 0.28;
    const rudDrag = 0.00025 * qbar * FB2 * T_RUDD(rudNorm) * A.suDumeni;
    const planDrag = Math.tan(Math.abs(pitchFr)) * H.planLift * (1.0 + 10.0 * sb);
    const fdrag = active * (dispDrag + planDrag + rudDrag);
    const fside = active * (-1.0 * qbarU * FB2 * Math.sin(beta));
    // Lift / body-Z (up)
    const buoy = RHO_W * g * T_BUOY(pitchF, rollF, heightF);
    const planLift = Math.max(0.0, 0.0100 * qbarU * buoy * Math.sin(2.0 * pitchFr));
    const fbz = active * (buoy + planLift + 125.0 * vD);
    // Euler angle rates
    const p = A.w[0], q = A.w[1], r = A.w[2];
    const sp = Math.sin(phi), cp = Math.cos(phi), ct = Math.max(Math.cos(th), 0.05);
    const phidot = p + (q * sp + r * cp) * Math.tan(th), thetadot = q * cp - r * sp, psidot = (q * sp + r * cp) / ct;
    // Yaw, pitch, roll
    const yawM = active * (qbarU * FB3 * Math.sin(beta) * 0.125 + A.suDumeni * qbarU * FB3 * rudNorm * -0.085 - 2000.0 * psidot);
    const buoyP = RHO_W * g * T_PITCH(pitchF, rollF, heightF);
    const pitchM = active * (buoyP + 0.004 * qbarU * buoyP * T_PLP(pitchF) - 12000.0 * thetadot);
    const buoyR = RHO_W * g * T_ROLL(pitchF, rollF, heightF);
    const rollM = active * (buoyR + 0.001 * qbarU * buoyR * T_PLR(rollF) - 8000.0 * phidot);
    // Implementation: forces X (north), Y (east), Z (up) at the HRP force point; moments as force pairs
    const X = -Math.cos(course) * fdrag - Math.sin(course) * fside;
    const Y = -Math.sin(course) * fdrag + Math.cos(course) * fside;
    const put = (fNed, at) => { const fb = n2b(m, fNed); F[0] += fb[0]; F[1] += fb[1]; F[2] += fb[2]; addM(cross(at, fb)); };
    if (active > 0) {
      put([X * LBF, Y * LBF, -fbz * LBF], H_LOC);
      put([0, 0, -0.5 * pitchM * LBF], H_P[0]); put([0, 0, 0.5 * pitchM * LBF], H_P[1]);
      put([0, 0, -0.5 * rollM * LBF], H_YR[0]); put([0, 0, 0.5 * rollM * LBF], H_YR[1]);
      const fy0 = [0.5 * yawM * LBF, 0, 0], fy1 = [-0.5 * yawM * LBF, 0, 0];
      F[0] += fy0[0] + fy1[0];
      addM(cross(H_YR[0], fy0)); addM(cross(H_YR[1], fy1));
    }
    // store for the next step (JSBSim channel order)
    H.buoy = buoy; H.planLift = planLift; H.dispDrag = dispDrag; H.rollF = rollF;
    H.aktifOnce = H.active; H.active = active; H.heightF = heightF; H.pitchF = pitchF; H.vkt = vkt; H.fbz = fbz; H.fdrag = fdrag; H.suda = suda;
    // game-side bookkeeping: on the water, touchdown event, damage (thresholds as for the wheels; TAHMİN for floats)
    if (active > 0.001) {
      A.onGround = true; A.airT = 0; A.suda = true;
      if (H.aktifOnce <= 0.001 && !A.lastTouch) { A.lastTouch = { t: A.t, vs: A.vel[2], wheel: 'şamandıra', su: true }; }
      if (!A.damage) {
        if (A.vel[2] > 4.5) { A.damage = { part: 'şamandıra (sert su inişi)', speed: A.vel[2], t: A.t }; }
        else if (pitchF < -12 && vkt > 20) { A.damage = { part: 'şamandıra burnu suya gömüldü', speed: v * FT, t: A.t }; }
        else if (A.tekerKonum > 0.5 && vkt > 15 && heightF < 6.5) { A.damage = { part: 'tekerler açıkken suya inildi', speed: v * FT, t: A.t }; }
      }
    } else { A.suda = false; }
  }
  function trimPitch(A) { return 0; }

  return { AMF_TEKER: AMF_TEKER, AMF_KIZAK: AMF_KIZAK, cdKatsayi: cdKatsayi, create: create, step: step, setPose: setPose, euler: euler, atmos: atmos, qToMat: qToMat, b2n: b2n, n2b: n2b,
    GEAR: GEAR, HARD: HARD, PROP: PROP, PROP_D: PROP_D, S: S, B: B, C: C, KT: KT, FT: FT, LB: LB, G0: G0, bodyOf: bodyOf, SURF: SURF, trimPitch: trimPitch };
})();
if (typeof module !== 'undefined') { module.exports = FDM; }
