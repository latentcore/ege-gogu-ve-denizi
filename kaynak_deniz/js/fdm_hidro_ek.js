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
