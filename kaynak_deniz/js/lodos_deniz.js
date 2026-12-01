/* ============================ LODOS DENİZİ ÇEKİRDEĞİ (üretilmiş dosya, elle düzenlenmez) ============================
   Kaynak: Lodos_Denizi_v10.html  sha16 572aefb0a09d51c4  ·  105 parça, 1923 satır birebir çekildi (araclar/lodos_cek.py).
   Değişen yalnız aşağıdaki 22 yama (sarmal): koordinat, gölge, sis kaynağı, ses bağlamı, parkur başı.
   - function drawGulls: Ege kameraya göre çizer: model matrisi kameraya göre kurulur.
   - function updateSpray: GPU konumu kameraya göre (fizik dünya koordinatında aynen kalır).
   - function drawSpray: Ege matrisi ve log derinlik sabiti.
   - S.sprayVert =: dünya eğriliği + log derinlik
   - S.sprayVert =: eğrilik
   - S.sprayVert =: log derinlik (nokta boyu w ile, önce hesaplanır)
   - S.shipVert =: Ege sarmalı: model matrisi kameraya göre gelir.
   - S.shipVert =: parça gölgelendiricisi dünya konumunu aynen alır
   - S.shipVert =: eğrilik + log derinlik
   - S.shipFrag =: tek gölge haritası yerine Ege CSM
   - S.shipFrag =: tek gölge haritası yerine Ege CSM
   - S.shipFrag =: NOISE_GLSL skyCommonDeniz içinde; ada gölgesi Ege arazi gölgesinden (S.gemiKara)
   - S.shipFrag =: Ege 3 kademeli gölge haritası
   - S.shipFrag =: bulut gölgesi (Ege)
   - S.shipFrag =: sis yerine Ege hava perspektifi (aynı gök LUTları)
   - S.curlVert =: Ege sarmalı
   - S.curlVert =: kameraya göre + eğrilik + log derinlik
   - S.foamUpdFrag =: gövde ölçeği (uShipK.w; kalyon 0 -> 1, sonuç aynı): deniz uçağı şamandırası da iz köpüğü bırakır
   - function startAudio: tek AudioContext: Ege ses motorununki
   - function makeCourse: başlangıç gerçek parkurun başı
   - function startRace: başlangıç gerçek parkurun başı
   - function startRace: Lodos başlangıcı orijindi; aynı anlam: başlangıçtan ilk şamandıraya
*/
const SHIP = { L: 12.0, B: 3.4, draft: 2.9,
  matHULL: 0, matDECK: 1, matSPAR: 2, matSAIL: 3, matROPE: 4, matMETAL: 5, matTRIM: 6, matLAMP: 7, matBIRD: 8,
  matIRON: 9, matLEAF: 10, matSTONE: 11, matROOF: 12, matDOME: 13, matRED: 14 };
function hullStation(t) {
  const at = Math.abs(t);
  let hb = SHIP.B * Math.pow(Math.max(t < 0 ? 0.10 : 0, 1 - Math.pow(at, 3.1)), 0.40);
  if (t > 0.70) { hb *= 1 - smoothstep(0.70, 1.0, t) * 0.80; }
  if (t < -0.80) { hb *= 1 - smoothstep(-0.80, -1.0, t) * 0.30; }
  const keel = -SHIP.draft * (1 - Math.pow(Math.min(at * 1.02, 1), 2.6));
  const sheer = 1.55 + 1.05 * Math.pow(Math.max(0, t), 2.6) + 1.55 * Math.pow(Math.max(0, -t), 2.3);
  return { hb: hb, keel: keel, sheer: sheer };
}
function hullPoint(t, u) {
  const st = hullStation(t);
  const shape = Math.pow(Math.sin(u * Math.PI * 0.5), 0.52);
  const tumble = 1 - 0.20 * smoothstep(0.55, 1.0, u);
  return [st.hb * shape * tumble, lerp(st.keel, st.sheer, Math.pow(u, 0.92)), t * SHIP.L];
}
function buildGalleon() {
  const M = new MeshBuilder();
  const NT = 64, NU = 22;
  const gridIdx = [];
  for (let i = 0; i <= NT; i++) {
    const t = -1 + 2 * i / NT;
    const col = [];
    for (let j = 0; j <= NU; j++) { col.push(hullPoint(t, j / NU)); }
    gridIdx.push(col);
  }
  /* LODOS: the planking is one shared-vertex skin with normals taken from the
     surface itself, so the hull reads as a smooth curved hull, not facets. The
     wale band under the sheer is its own patch, so materials never blend. */
  const hullNormal = (i, j) => {
    const a = gridIdx[Math.max(i - 1, 0)][j], b = gridIdx[Math.min(i + 1, NT)][j];
    const c = gridIdx[i][Math.max(j - 1, 0)], d = gridIdx[i][Math.min(j + 1, NU)];
    const n = V3.cross([0, 0, 0], [b[0] - a[0], b[1] - a[1], b[2] - a[2]], [d[0] - c[0], d[1] - c[1], d[2] - c[2]]);
    const l = Math.hypot(n[0], n[1], n[2]);
    return l > 1e-9 ? [n[0] / l, n[1] / l, n[2] / l] : [-1, 0, 0];
  };
  const skin = (j0, j1, mat) => {
    for (let side = 0; side < 2; side++) {
      const sx = side === 0 ? 1 : -1;
      const ids = [];
      for (let i = 0; i <= NT; i++) {
        const row = [];
        for (let j = j0; j <= j1; j++) {
          const p = gridIdx[i][j], nn = hullNormal(i, j);
          row.push(M.vert(p[0] * sx, p[1], p[2], nn[0] * sx, nn[1], nn[2], i / NT, j / NU, mat));
        }
        ids.push(row);
      }
      for (let i = 0; i < NT; i++) {
        for (let j = 0; j < j1 - j0; j++) {
          const a = ids[i][j], b = ids[i + 1][j], c = ids[i + 1][j + 1], d = ids[i][j + 1];
          if (side === 0) { M.quad(a, b, c, d); } else { M.quad(d, c, b, a); }
        }
      }
    }
  };
  skin(0, NU - 2, SHIP.matHULL);
  skin(NU - 2, NU, SHIP.matTRIM);
  for (let i = 0; i < NT; i++) {
    const a = gridIdx[i][0], b = gridIdx[i + 1][0];
    M.face([a[0], a[1], a[2]], [b[0], b[1], b[2]], [-b[0], b[1], b[2]], [-a[0], a[1], a[2]], SHIP.matHULL);
  }
  const stern = gridIdx[0];
  for (let j = 0; j < NU; j++) {
    const a = stern[j], b = stern[j + 1];
    M.face([-a[0], a[1], a[2]], [-b[0], b[1], b[2]], [b[0], b[1], b[2] - 0.35], [a[0], a[1], a[2] - 0.35],
           j > NU - 4 ? SHIP.matTRIM : SHIP.matHULL);
  }
  for (let i = 0; i < NT; i++) {
    const t0 = -1 + 2 * i / NT, t1 = -1 + 2 * (i + 1) / NT;
    const s0 = hullStation(t0), s1 = hullStation(t1);
    const y0 = s0.sheer - 0.62, y1 = s1.sheer - 0.62;
    const w0 = s0.hb * 0.95, w1 = s1.hb * 0.95;
    M.face([-w0, y0, t0 * SHIP.L], [w0, y0, t0 * SHIP.L], [w1, y1, t1 * SHIP.L], [-w1, y1, t1 * SHIP.L], SHIP.matDECK, 2);
    for (let side = 0; side < 2; side++) {
      const sx = side === 0 ? 1 : -1;
      const A = [w0 * sx, y0, t0 * SHIP.L], B = [w1 * sx, y1, t1 * SHIP.L];
      const C = [w1 * sx, s1.sheer, t1 * SHIP.L], D = [w0 * sx, s0.sheer, t0 * SHIP.L];
      if (side === 0) { M.face(A, B, C, D, SHIP.matTRIM); } else { M.face(D, C, B, A, SHIP.matTRIM); }
    }
  }
  for (let band = 0; band < 2; band++) {
    const u = band === 0 ? 0.60 : 0.78;
    for (let i = 0; i < NT; i++) {
      const t0 = -1 + 2 * i / NT, t1 = -1 + 2 * (i + 1) / NT;
      const a = hullPoint(t0, u), b = hullPoint(t1, u);
      for (let side = 0; side < 2; side++) {
        const sx = side === 0 ? 1 : -1;
        const A = [a[0] * sx * 1.035, a[1] - 0.09, a[2]], B = [b[0] * sx * 1.035, b[1] - 0.09, b[2]];
        const C = [b[0] * sx * 1.035, b[1] + 0.09, b[2]], D = [a[0] * sx * 1.035, a[1] + 0.09, a[2]];
        if (side === 0) { M.face(A, B, C, D, SHIP.matTRIM); } else { M.face(D, C, B, A, SHIP.matTRIM); }
      }
    }
  }
  const sc = hullStation(-0.78);
  /* LODOS: stern castle and forecastle. Walls follow the hull's own width and
     tumblehome; a quarterdeck and a raised poop; planked bulkheads with doors;
     a framed stern gallery with mullioned windows and a balcony; rails on
     balusters; gun ports with open lids and run-out guns; wheel, capstan,
     gratings and a gilded figurehead. */
  const QD = hullStation(-0.80).sheer + 1.45, PD = QD + 1.1;
  const FC = hullStation(0.72).sheer + 1.15;
  const castleW = (t, y) => {
    const st = hullStation(t), f = clamp((y - st.sheer) / 2.6, 0, 1);
    return Math.max(st.hb * (0.97 - 0.10 * f), 0.9);
  };
  const wallRun = (ta, tb, n, top) => {
    for (let k = 0; k < n; k++) {
      const t0 = ta + (tb - ta) * k / n, t1 = ta + (tb - ta) * (k + 1) / n;
      const s0 = hullStation(t0), s1 = hullStation(t1), z0 = t0 * SHIP.L, z1 = t1 * SHIP.L;
      const b0 = castleW(t0, s0.sheer), b1 = castleW(t1, s1.sheer), u0 = castleW(t0, top), u1 = castleW(t1, top);
      for (let side = 0; side < 2; side++) {
        const sx = side ? -1 : 1;
        const A = [b0 * sx, s0.sheer - 0.05, z0], B = [b1 * sx, s1.sheer - 0.05, z1], C = [u1 * sx, top, z1], D = [u0 * sx, top, z0];
        if (side === 0) { M.face(A, B, C, D, SHIP.matHULL); } else { M.face(D, C, B, A, SHIP.matHULL); }
        const E = [u0 * sx * 1.02, top - 0.34, z0], F = [u1 * sx * 1.02, top - 0.34, z1], G = [u1 * sx * 1.02, top - 0.12, z1], H = [u0 * sx * 1.02, top - 0.12, z0];
        if (side === 0) { M.face(E, F, G, H, SHIP.matTRIM); } else { M.face(H, G, F, E, SHIP.matTRIM); }
      }
      M.face([-u0, top, z0], [u0, top, z0], [u1, top, z1], [-u1, top, z1], SHIP.matDECK, 2);
    }
  };
  const railRun = (ta, tb, n, top) => {
    for (let side = 0; side < 2; side++) {
      const sx = side ? -1 : 1;
      let prev = null;
      for (let k = 0; k <= n; k++) {
        const t = ta + (tb - ta) * k / n, z = t * SHIP.L, x = castleW(t, top) * sx * 0.95;
        M.tube([x, top, z], [x, top + 0.72, z], 0.035, 0.028, 4, SHIP.matTRIM);
        const cap = [x, top + 0.78, z];
        if (prev) { M.tube(prev, cap, 0.05, 0.05, 5, SHIP.matTRIM); }
        prev = cap;
      }
    }
  };
  const bulkhead = (t, yb, yt, dir) => {
    const z = t * SHIP.L, w = castleW(t, yt);
    M.face([-w, yb, z], [w, yb, z], [w, yt, z], [-w, yt, z], SHIP.matHULL);
    M.box(0, yt - 0.07, z + 0.05 * dir, w + 0.04, 0.08, 0.07, SHIP.matTRIM);
    M.box(0, yb + 0.95, z + 0.05 * dir, 0.5, 0.95, 0.04, SHIP.matIRON);
    M.box(0, yb + 1.92, z + 0.06 * dir, 0.6, 0.06, 0.05, SHIP.matTRIM);
    for (let s2 = -1; s2 <= 1; s2 += 2) {
      M.box(s2 * w * 0.58, yb + 1.2, z + 0.05 * dir, 0.3, 0.32, 0.035, SHIP.matLAMP);
      M.box(s2 * w * 0.58, yb + 1.2, z + 0.07 * dir, 0.025, 0.32, 0.02, SHIP.matIRON);
    }
  };
  wallRun(-1.0, -0.8, 6, PD);
  wallRun(-0.8, -0.52, 8, QD);
  railRun(-1.0, -0.8, 8, PD);
  railRun(-0.8, -0.52, 10, QD);
  bulkhead(-0.52, hullStation(-0.52).sheer - 0.62, QD, 1);
  bulkhead(-0.80, QD, PD, 1);
  /* stern: transom face, gallery, balcony, taffrail */
  {
    const ss = hullStation(-1.0), zs = -SHIP.L - 0.02, ws = castleW(-1.0, PD);
    M.face([ws, ss.sheer - 0.05, zs], [-ws, ss.sheer - 0.05, zs], [-ws, PD, zs], [ws, PD, zs], SHIP.matHULL);
    const gy = (ss.sheer + PD) * 0.5 + 0.15, gh = (PD - ss.sheer) * 0.3;
    M.box(0, gy, zs - 0.05, ws * 0.88, gh + 0.14, 0.06, SHIP.matTRIM);
    for (let w = -2; w <= 2; w++) {
      const x = w * ws * 0.33;
      M.box(x, gy, zs - 0.1, ws * 0.13, gh, 0.03, SHIP.matLAMP);
      M.box(x, gy, zs - 0.13, 0.025, gh, 0.02, SHIP.matIRON);
      M.box(x, gy, zs - 0.13, ws * 0.13, 0.025, 0.02, SHIP.matIRON);
    }
    M.box(0, PD - 0.22, zs - 0.06, ws * 0.92, 0.12, 0.06, SHIP.matMETAL);
    const by = ss.sheer + 0.02;
    M.box(0, by, zs - 0.55, ws * 0.92, 0.07, 0.55, SHIP.matDECK);
    for (let k = 0; k <= 12; k++) {
      const x = -ws * 0.88 + k * ws * 1.76 / 12;
      M.tube([x, by, zs - 1.05], [x, by + 0.72, zs - 1.05], 0.032, 0.03, 4, SHIP.matTRIM);
    }
    M.tube([-ws * 0.92, by + 0.78, zs - 1.05], [ws * 0.92, by + 0.78, zs - 1.05], 0.05, 0.05, 6, SHIP.matTRIM);
    M.tube([-ws * 0.92, by + 0.78, zs - 1.05], [-ws * 0.92, by + 0.78, zs], 0.05, 0.05, 6, SHIP.matTRIM);
    M.tube([ws * 0.92, by + 0.78, zs - 1.05], [ws * 0.92, by + 0.78, zs], 0.05, 0.05, 6, SHIP.matTRIM);
    M.tube([-ws * 0.95, PD + 0.78, zs + 0.15], [ws * 0.95, PD + 0.78, zs + 0.15], 0.06, 0.06, 6, SHIP.matTRIM);
  }
  /* forecastle */
  wallRun(0.55, 0.90, 8, FC);
  railRun(0.55, 0.90, 8, FC);
  bulkhead(0.55, hullStation(0.55).sheer - 0.62, FC, -1);
  {
    const z = 0.9 * SHIP.L, w = castleW(0.9, FC), sb = hullStation(0.9);
    M.face([-w, sb.sheer - 0.05, z], [w, sb.sheer - 0.05, z], [w, FC, z], [-w, FC, z], SHIP.matHULL);
  }
  /* gun ports: frame, dark opening, lid swung up, gun run out */
  for (let g = -3; g <= 3; g++) {
    const t = g * 0.19 - 0.05;
    const p = hullPoint(t, 0.70);
    for (let side = 0; side < 2; side++) {
      const sx = side ? -1 : 1, x = p[0] * sx * 1.02, y = p[1] + 0.10, z = p[2];
      M.box(x, y, z, 0.05, 0.27, 0.31, SHIP.matTRIM);
      M.box(x + sx * 0.02, y, z, 0.04, 0.2, 0.24, SHIP.matIRON);
      M.face([x + sx * 0.05, y + 0.27, z - 0.3], [x + sx * 0.05, y + 0.27, z + 0.3], [x + sx * 0.42, y + 0.55, z + 0.3], [x + sx * 0.42, y + 0.55, z - 0.3], SHIP.matHULL);
      M.tube([x - sx * 0.6, y - 0.02, z], [x + sx * 0.55, y - 0.02, z], 0.13, 0.09, 8, SHIP.matIRON);
      M.tube([x + sx * 0.5, y - 0.02, z], [x + sx * 0.6, y - 0.02, z], 0.12, 0.12, 8, SHIP.matIRON);
    }
  }
  /* rudder with iron pintles */
  M.box(0, -0.45, -SHIP.L - 0.38, 0.10, 1.05, 0.42, SHIP.matHULL);
  M.box(0, -0.9, -SHIP.L + 0.05, 0.12, 0.6, 0.12, SHIP.matHULL);
  for (let k = 0; k < 3; k++) { M.box(0, 0.25 - k * 0.6, -SHIP.L - 0.05, 0.13, 0.05, 0.22, SHIP.matIRON); }
  /* wheel on the quarterdeck */
  {
    const wz = -0.66 * SHIP.L, wy = QD + 1.0;
    M.box(0, QD + 0.45, wz, 0.12, 0.45, 0.12, SHIP.matSPAR);
    for (let k = 0; k < 12; k++) {
      const a0 = k / 12 * TAU, a1 = (k + 1) / 12 * TAU;
      M.tube([Math.cos(a0) * 0.55, wy + Math.sin(a0) * 0.55, wz + 0.16], [Math.cos(a1) * 0.55, wy + Math.sin(a1) * 0.55, wz + 0.16], 0.04, 0.04, 4, SHIP.matSPAR);
    }
    for (let k = 0; k < 8; k++) {
      const a = k / 8 * TAU;
      M.tube([0, wy, wz + 0.16], [Math.cos(a) * 0.74, wy + Math.sin(a) * 0.74, wz + 0.16], 0.026, 0.02, 4, SHIP.matSPAR);
    }
    M.sphere(0, wy, wz + 0.16, 0.09, 0.09, 0.09, SHIP.matMETAL, 8);
  }
  /* capstan and hatch gratings on the main deck */
  {
    const cz = -0.30 * SHIP.L, cy0 = hullStation(-0.30).sheer - 0.62;
    M.tube([0, cy0, cz], [0, cy0 + 0.9, cz], 0.36, 0.3, 10, SHIP.matSPAR);
    for (let k = 0; k < 6; k++) {
      const a = k / 6 * TAU;
      M.tube([0, cy0 + 0.8, cz], [Math.cos(a) * 1.1, cy0 + 0.8, cz + Math.sin(a) * 1.1], 0.04, 0.04, 4, SHIP.matSPAR);
    }
    const gz = 0.16 * SHIP.L, gy0 = hullStation(0.16).sheer - 0.62;
    M.box(0, gy0 + 0.12, gz, 1.05, 0.12, 1.3, SHIP.matTRIM);
    for (let k = -4; k <= 4; k++) { M.box(k * 0.22, gy0 + 0.25, gz, 0.03, 0.02, 1.25, SHIP.matSPAR); }
    for (let k = -5; k <= 5; k++) { M.box(0, gy0 + 0.25, gz + k * 0.22, 1.0, 0.02, 0.03, SHIP.matSPAR); }
    for (let b = 0; b < 3; b++) { M.tube([1.6, gy0, -0.12 * SHIP.L + b * 0.75], [1.6, gy0 + 0.9, -0.12 * SHIP.L + b * 0.75], 0.32, 0.32, 9, SHIP.matSPAR); }
  }
  /* beakhead running out under the bowsprit, gilded figure at its tip */
  {
    const fb = hullStation(0.97), z0 = 0.95 * SHIP.L, z1 = 1.2 * SHIP.L;
    const y0 = fb.sheer - 1.1, y1 = fb.sheer - 0.25;
    M.tube([0, y0, z0], [0, y1, z1], 0.32, 0.12, 8, SHIP.matTRIM);
    for (let s2 = -1; s2 <= 1; s2 += 2) {
      M.tube([s2 * 0.55, fb.sheer - 0.3, z0 - 0.4], [s2 * 0.12, y1 + 0.35, z1 - 0.2], 0.05, 0.04, 5, SHIP.matTRIM);
    }
    M.tube([0, y1 - 0.05, z1 - 0.15], [0, y1 + 0.55, z1 + 0.25], 0.17, 0.11, 8, SHIP.matMETAL);
    M.sphere(0, y1 + 0.72, z1 + 0.34, 0.15, 0.17, 0.16, SHIP.matMETAL, 10);
    M.tube([0, y1 + 0.35, z1 + 0.12], [0.32, y1 + 0.75, z1 + 0.32], 0.045, 0.035, 5, SHIP.matMETAL);
    M.tube([0, y1 + 0.35, z1 + 0.12], [-0.32, y1 + 0.75, z1 + 0.32], 0.045, 0.035, 5, SHIP.matMETAL);
  }
  const masts = [
    { z:  0.42 * SHIP.L, h: 15.5, r: 0.30, name: 'fore' },
    { z: -0.05 * SHIP.L, h: 19.0, r: 0.36, name: 'main' },
    { z: -0.62 * SHIP.L, h: 12.0, r: 0.24, name: 'mizzen' },
  ];
  const yards = [];
  masts.forEach((m) => {
    const base = hullStation(m.z / SHIP.L).sheer - 0.55;
    M.tube([0, base, m.z], [0, base + m.h * 0.62, m.z], m.r, m.r * 0.72, 8, SHIP.matSPAR);
    M.tube([0, base + m.h * 0.60, m.z], [0, base + m.h, m.z], m.r * 0.66, m.r * 0.42, 7, SHIP.matSPAR);
    M.box(0, base + m.h * 0.60, m.z, m.r * 3.2, 0.09, m.r * 3.2, SHIP.matSPAR);
    for (let k = 0; k < 2; k++) {
      const y = base + m.h * (k === 0 ? 0.40 : 0.72);
      const half = m.r * (k === 0 ? 19.0 : 12.5);
      M.tube([-half, y, m.z], [half, y, m.z], m.r * 0.34, m.r * 0.34, 6, SHIP.matSPAR);
      yards.push({ y: y, half: half, z: m.z, drop: m.h * (k === 0 ? 0.30 : 0.22) });
    }
  });
  /* LODOS: a lantern in the main top */
  {
    const mm = masts[1], base = hullStation(mm.z / SHIP.L).sheer - 0.55;
    M.box(0, base + mm.h * 0.60 + 0.36, mm.z + mm.r * 2.6, 0.14, 0.22, 0.14, SHIP.matLAMP);
  }
  const bowT = hullStation(0.96);
  M.tube([0, bowT.sheer + 0.20, 0.95 * SHIP.L], [0, bowT.sheer + 2.60, 1.55 * SHIP.L], 0.24, 0.11, 7, SHIP.matSPAR);
  masts.forEach((m, mi) => {
    const base = hullStation(m.z / SHIP.L).sheer - 0.55;
    const topY = base + m.h * 0.60;
    const st = hullStation(m.z / SHIP.L);
    for (let side = 0; side < 2; side++) {
      const sx = side === 0 ? 1 : -1;
      for (let s = 0; s < 4; s++) {
        const zf = m.z + (s - 1.5) * 0.55;
        M.tube([0, topY, m.z], [sx * st.hb * 0.98, st.sheer - 0.15, zf], 0.028, 0.028, 3, SHIP.matROPE);
      }
      for (let r = 1; r < 7; r++) {
        const f = r / 8;
        const y = lerp(st.sheer - 0.15, topY, f);
        const x0 = lerp(sx * st.hb * 0.98, 0, f);
        M.tube([x0, y, m.z - 0.8 * (1 - f)], [x0 * 0.35, y, m.z + 0.8 * (1 - f)], 0.016, 0.016, 3, SHIP.matROPE);
      }
    }
    const fwd = mi === 0 ? [0, bowT.sheer + 2.2, 1.45 * SHIP.L]
      : [0, hullStation(masts[mi - 1].z / SHIP.L).sheer + masts[mi - 1].h * 0.55, masts[mi - 1].z];
    M.tube([0, topY, m.z], fwd, 0.03, 0.03, 3, SHIP.matROPE);
  });
  M.tube([0, sc.sheer + 2.6, -0.90 * SHIP.L], [0, sc.sheer + 4.4, -0.98 * SHIP.L], 0.07, 0.05, 6, SHIP.matSPAR);
  /* LODOS: stern lantern, brass cage around lit glass */
  M.box(0, sc.sheer + 2.95, -0.86 * SHIP.L, 0.17, 0.25, 0.17, SHIP.matLAMP);
  M.box(0, sc.sheer + 3.26, -0.86 * SHIP.L, 0.22, 0.05, 0.22, SHIP.matMETAL);
  M.box(0, sc.sheer + 2.66, -0.86 * SHIP.L, 0.22, 0.05, 0.22, SHIP.matMETAL);
  const geo = M.finalize();
  geo.yards = yards; geo.masts = masts;
  return geo;
}
class Sail {
  constructor(yard, cols, rows) {
    this.cols = cols; this.rows = rows; this.n = cols * rows;
    this.pos = new Float32Array(this.n * 3);
    this.prev = new Float32Array(this.n * 3);
    this.pin = new Uint8Array(this.n);
    this.yard = yard;
    const w = yard.half * 0.92, h = yard.drop;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const i = (r * cols + c) * 3;
        const fx = (c / (cols - 1) - 0.5) * 2;
        this.pos[i] = fx * w * (1 - 0.10 * (r / (rows - 1)));
        this.pos[i + 1] = yard.y - (r / (rows - 1)) * h;
        this.pos[i + 2] = yard.z + 0.02 * r;
        this.prev[i] = this.pos[i]; this.prev[i + 1] = this.pos[i + 1]; this.prev[i + 2] = this.pos[i + 2];
      }
    }
    for (let c = 0; c < cols; c++) { this.pin[c] = 1; }
    this.pin[(rows - 1) * cols] = 1; this.pin[rows * cols - 1] = 1;
    this.rest = [];
    const add = (a, b) => {
      const d = Math.hypot(this.pos[a * 3] - this.pos[b * 3], this.pos[a * 3 + 1] - this.pos[b * 3 + 1], this.pos[a * 3 + 2] - this.pos[b * 3 + 2]);
      this.rest.push(a, b, d);
    };
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const i = r * cols + c;
        if (c < cols - 1) { add(i, i + 1); }
        if (r < rows - 1) { add(i, i + cols); }
        if (c < cols - 1 && r < rows - 1) { add(i, i + cols + 1); add(i + 1, i + cols); }
        if (c < cols - 2) { add(i, i + 2); }
      }
    }
    this.tri = [];
    for (let r = 0; r < rows - 1; r++) {
      for (let c = 0; c < cols - 1; c++) {
        const i = r * cols + c;
        this.tri.push(i, i + cols, i + 1, i + 1, i + cols, i + cols + 1);
      }
    }
    this.normals = new Float32Array(this.n * 3);
    this.flutter = 0.05;
  }
  step(dt, wind, windSpeed, time) {
    const p = this.pos, pr = this.prev, n = this.n;
    const damp = 0.985;
    const gy = -9.81 * dt * dt * 0.55;
    const push = clamp(windSpeed * windSpeed * 0.00055, 0, 0.06);
    for (let i = 0; i < n; i++) {
      const k = i * 3;
      if (this.pin[i]) { continue; }
      const gust = 0.55 + 0.45 * Math.sin(time * (1.7 + windSpeed * 0.05) + p[k] * 0.3 + p[k + 2] * 0.21)
        + this.flutter * Math.sin(time * (10.0 + windSpeed * 0.3) + i * 0.83);
      const vx = (p[k] - pr[k]) * damp, vy = (p[k + 1] - pr[k + 1]) * damp, vz = (p[k + 2] - pr[k + 2]) * damp;
      pr[k] = p[k]; pr[k + 1] = p[k + 1]; pr[k + 2] = p[k + 2];
      p[k] += vx + wind[0] * push * gust;
      p[k + 1] += vy + gy;
      p[k + 2] += vz + wind[2] * push * gust;
    }
    const R = this.rest;
    for (let it = 0; it < 6; it++) {
      for (let c = 0; c < R.length; c += 3) {
        const a = R[c] * 3, b = R[c + 1] * 3, rest = R[c + 2];
        const dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], dz = p[b + 2] - p[a + 2];
        const d = Math.hypot(dx, dy, dz) || 1e-5;
        const diff = (d - rest) / d;
        const pa = this.pin[R[c]], pb = this.pin[R[c + 1]];
        if (pa && pb) { continue; }
        const wa = pa ? 0 : (pb ? 1 : 0.5), wb = pb ? 0 : (pa ? 1 : 0.5);
        p[a] += dx * diff * wa; p[a + 1] += dy * diff * wa; p[a + 2] += dz * diff * wa;
        p[b] -= dx * diff * wb; p[b + 1] -= dy * diff * wb; p[b + 2] -= dz * diff * wb;
      }
    }
    this.updateNormals();
  }
  updateNormals() {
    const N = this.normals, p = this.pos, cols = this.cols, rows = this.rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const i = (r * cols + c) * 3;
        const ir = (r * cols + Math.min(c + 1, cols - 1)) * 3, il = (r * cols + Math.max(c - 1, 0)) * 3;
        const id = (Math.min(r + 1, rows - 1) * cols + c) * 3, iu = (Math.max(r - 1, 0) * cols + c) * 3;
        const ax = p[ir] - p[il], ay = p[ir + 1] - p[il + 1], az = p[ir + 2] - p[il + 2];
        const bx = p[id] - p[iu], by = p[id + 1] - p[iu + 1], bz = p[id + 2] - p[iu + 2];
        const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
        const l = Math.hypot(nx, ny, nz) || 1;
        N[i] = nx / l; N[i + 1] = ny / l; N[i + 2] = nz / l;
      }
    }
  }
}
class BuoyancyField {
  /* LODOS: CPU copy of the largest cascade. It carries the height and both
     horizontal (choppy) displacements with the same dispersion as the GPU
     (capillary term, finite depth); heightAt() first inverts the choppy
     displacement, so the hull floats on the surface you actually see. */
  constructor(nSmall) {
    this.n = nSmall;
    const nn = nSmall * nSmall;
    this.re = new Float64Array(nn); this.im = new Float64Array(nn);
    this.re2 = new Float64Array(nn); this.im2 = new Float64Array(nn);
    this.h = new Float32Array(nn); this.dx = new Float32Array(nn); this.dz = new Float32Array(nn);
    this.h0 = null; this.L = 1; this.amp = 1; this.chop = 1;
  }
  adopt(h0Full, NFull, L, amp) {
    const n = this.n, off = (NFull - n) / 2;
    this.h0 = new Float64Array(n * n * 4);
    for (let z = 0; z < n; z++) {
      for (let x = 0; x < n; x++) {
        const src = ((z + off) * NFull + (x + off)) * 4, dst = (z * n + x) * 4;
        this.h0[dst] = h0Full[src]; this.h0[dst + 1] = h0Full[src + 1];
        this.h0[dst + 2] = h0Full[src + 2]; this.h0[dst + 3] = h0Full[src + 3];
      }
    }
    this.L = L; this.amp = amp;
  }
  update(time) {
    if (!this.h0) { return; }
    const n = this.n, dk = TAU / this.L, half = n / 2;
    const re = this.re, im = this.im, re2 = this.re2, im2 = this.im2, h0 = this.h0;
    for (let z = 0; z < n; z++) {
      for (let x = 0; x < n; x++) {
        const i = z * n + x;
        const kx = (x - half) * dk, kz = (z - half) * dk;
        const kl = Math.hypot(kx, kz);
        /* the unpaired Nyquist row and column would leak between the packed fields */
        if (kl < 1e-6 || x === 0 || z === 0) { re[i] = 0; im[i] = 0; re2[i] = 0; im2[i] = 0; continue; }
        const w = Math.sqrt((G * kl + SURF * kl * kl * kl) * Math.tanh(Math.min(kl * 500.0, 20.0)));
        const c = Math.cos(w * time), s = Math.sin(w * time);
        const ar = h0[i * 4], ai = h0[i * 4 + 1], br = h0[i * 4 + 2], bi = h0[i * 4 + 3];
        const hr = ar * c - ai * s + br * c + bi * s;
        const hi = ar * s + ai * c + bi * c - br * s;
        const ux = kx / kl, uz = kz / kl;
        /* Dx = -i (kx/k) H and Dz = -i (kz/k) H are real in space, so H and Dx
           share one transform (H + i Dx) and Dz takes the second */
        const dxr = hi * ux, dxi = -hr * ux;
        re[i] = hr - dxi; im[i] = hi + dxr;
        re2[i] = hi * uz; im2[i] = -hr * uz;
      }
    }
    fft2dInverse(re, im, n);
    fft2dInverse(re2, im2, n);
    const a = this.amp;
    for (let z = 0; z < n; z++) {
      for (let x = 0; x < n; x++) {
        const i = z * n + x, sg = ((x + z) & 1) ? -a : a;
        this.h[i] = re[i] * sg; this.dx[i] = im[i] * sg; this.dz[i] = re2[i] * sg;
      }
    }
  }
  sample(f, x, z) {
    const n = this.n, s = n / this.L;
    let fx = x * s, fz = z * s;
    fx -= Math.floor(fx / n) * n; fz -= Math.floor(fz / n) * n;
    const x0 = Math.floor(fx) % n, z0 = Math.floor(fz) % n;
    const tx = fx - Math.floor(fx), tz = fz - Math.floor(fz);
    const x1 = (x0 + 1) % n, z1 = (z0 + 1) % n;
    const a = f[z0 * n + x0], b = f[z0 * n + x1], c = f[z1 * n + x0], d = f[z1 * n + x1];
    return lerp(lerp(a, b, tx), lerp(c, d, tx), tz);
  }
  heightRaw(x, z) { return this.sample(this.h, x, z); }
  heightAt(x, z) {
    let px = x, pz = z;
    const ch = this.chop;
    if (ch > 0.001) {
      for (let it = 0; it < 3; it++) {
        const ox = this.sample(this.dx, px, pz) * ch, oz = this.sample(this.dz, px, pz) * ch;
        px = x - ox; pz = z - oz;
      }
    }
    return this.sample(this.h, px, pz);
  }
}
class ShipDynamics {
  constructor() {
    this.x = 0; this.z = 0;
    this.y = 0; this.vy = 0; this.pitch = 0; this.vp = 0; this.roll = 0; this.vr = 0;
    this.yaw = 0; this.yawRate = 0;
    this.speed = 0; this.rudder = 0; this.trim = 0.5; this.heel = 0;
    this.awa = Math.PI; this.luffing = 0; this.drive = 0;
    this.vx = 0; this.vz = 0; this.nitro = 1; this.boosting = false; this.drifting = false; this.windAid = 0;
    this.samples = [[0, 11.0], [0, -11.2], [3.0, 2.0], [-3.0, 2.0], [3.0, -5.0], [-3.0, -5.0], [0, 0]];
  }
  get forward() { return [Math.sin(this.yaw), Math.cos(this.yaw)]; }
  sail(dt, windAngle, windSpeed, input) {
    /* LODOS ARCADE: the sails trim themselves. The throttle fills them, the
       wind only adds a bonus off the wind, nitro tops it up for a few seconds
       and a drift lets her slide sideways through a turn. */
    const A = ARCADE, fwd = this.forward;
    const tw = [Math.sin(windAngle) * windSpeed, Math.cos(windAngle) * windSpeed];
    const aw = [tw[0] - this.vx, tw[1] - this.vz];
    const awSpeed = Math.hypot(aw[0], aw[1]);
    const src = awSpeed > 1e-4 ? [-aw[0] / awSpeed, -aw[1] / awSpeed] : fwd;
    const c = clamp(src[0] * fwd[0] + src[1] * fwd[1], -1, 1);
    this.awa = Math.acos(c);
    const windAid = clamp((0.6 - c) / 1.2, 0, 1);
    this.windAid = windAid;
    this.boosting = !!input.boost && this.nitro > 0.02;
    this.drifting = !!input.drift && Math.abs(this.speed) > 3;
    const thr = this.boosting ? 1 : clamp(input.throttle || 0, 0, 1);
    const brake = clamp(input.brake || 0, 0, 1);
    const vmax = A.vmax * (0.82 + 0.18 * windAid) * (this.boosting ? A.boostMul : 1);
    const target = thr * vmax;
    let acc = 0;
    if (brake > 0.02 && !this.boosting) {
      if (this.speed > 0.4) { acc -= A.brake * brake; }
      else { acc += (-A.vrev * brake - this.speed) * 1.6; }
    } else if (this.speed < target) {
      acc += A.accel * (this.boosting ? 1.8 : 1) * clamp((target - this.speed) / 3.0, 0, 1);
    } else {
      acc -= 0.35 + 0.05 * this.speed + 0.004 * this.speed * this.speed;
    }
    if (this.drifting && this.speed > 8) { acc -= 1.2; }
    const capV = A.vmax * A.boostMul * 1.05, hyperOK = this === RES.dyn;
    if (hyperOK && this.boosting && this.speed >= vmax * 0.95) {
      /* LODOS v10: no ceiling. Held nitro climbs exponentially, the longer the faster */
      HYPER.hold += dt;
      this.speed = Math.min(this.speed * Math.exp((0.9 + 0.35 * HYPER.hold) * dt), HYPER.max);
    } else if (hyperOK && this.speed > capV) {
      HYPER.hold = 0;
      this.speed = Math.max(capV * 0.97, this.speed * Math.exp(-(brake > 0.02 ? 2.2 : 0.55) * dt));
    } else {
      if (!this.boosting) { HYPER.hold = 0; }
      this.speed = clamp(this.speed + acc * dt, -A.vrev, capV);
    }
    if (this.boosting) { this.nitro = Math.max(0, this.nitro - dt * (this === RES.dyn ? 0 : A.nitroUse)); }
    else { this.nitro = Math.min(1, this.nitro + dt * A.nitroGain * (0.6 + 0.4 * windAid)); }
    const sp = Math.abs(this.speed);
    const auth = 0.45 + 0.55 * clamp(sp / 6, 0, 1);
    const tame = 1 / (1 + Math.min(sp, 60) * 0.028);
    this.rudder += ((input.rudder || 0) - this.rudder) * Math.min(1, dt * 9);
    const wantRate = this.rudder * A.turn * auth * tame * (this.drifting ? 1.55 : 1) * (this.speed < -0.3 ? -1 : 1);
    this.yawRate += (wantRate - this.yawRate) * Math.min(1, dt * 5);
    this.yaw += this.yawRate * dt;
    const f2 = this.forward;
    const k = 1 - Math.exp(-(this.drifting ? 1.1 : 4.5) * dt);
    this.vx += (f2[0] * this.speed - this.vx) * k;
    this.vz += (f2[1] * this.speed - this.vz) * k;
    let stx = this.vx * dt, stz = this.vz * dt;
    if (this === RES.dyn && (Math.abs(stx) > 1200 || Math.abs(stz) > 1200)) {
      /* the hull advances by the remainder; whole 600 m tiles move the world instead */
      const kx = Math.abs(stx) > 1200 ? stx - (stx % 600) : 0, kz = Math.abs(stz) > 1200 ? stz - (stz % 600) : 0;
      stx -= kx; stz -= kz;
      if (isFinite(kx) && isFinite(kz)) { worldShift(kx, kz); }
    }
    if (!isFinite(stx) || !isFinite(stz)) { stx = 0; stz = 0; }
    this.x += stx; this.z += stz;
    const side = -(src[0] * -fwd[1] + src[1] * fwd[0]) * awSpeed * 0.006;
    const turnHeel = -this.yawRate * Math.min(sp, 40) * 0.03;
    this.heel += (clamp(side + turnHeel, -0.3, 0.3) - this.heel) * Math.min(1, dt * 2.2);
    this.drive = thr > 0 ? 0.55 + 0.45 * windAid : 0;
    this.luffing = 0;
    input.trim = clamp(this.awa / Math.PI, 0, 1);
  }
  update(dt, field, time, windAngle, windSpeed, input) {
    this.sail(dt, windAngle, windSpeed, input);
    const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw);
    let sumH = 0, sxx = 0, szz = 0, sxh = 0, szh = 0;
    const nPts = this.samples.length;
    for (let i = 0; i < nPts; i++) {
      const lx = this.samples[i][0], lz = this.samples[i][1];
      const wx = this.x + lx * cy + lz * sy, wz = this.z - lx * sy + lz * cy;
      const h = field.heightAt(wx, wz);
      sumH += h; sxx += lx * lx; szz += lz * lz; sxh += lx * h; szh += lz * h;
    }
    const meanH = sumH / nPts;
    const targetRoll = Math.atan(sxh / Math.max(sxx, 1e-6)) * 0.82 + this.heel;
    const targetPitch = -Math.atan(szh / Math.max(szz, 1e-6)) * 0.86 - clamp(this.speed * 0.012, 0, 0.06);
    const k = 26.0, c = 2 * Math.sqrt(k) * 0.92;
    const step = (v, x, target) => v + (-k * (x - target) - c * v) * dt;
    this.vy = step(this.vy, this.y, meanH + 0.25 + clamp(Math.abs(this.speed) * 0.035, 0, 0.7)); this.y += this.vy * dt;
    this.vr = step(this.vr, this.roll, targetRoll); this.roll += this.vr * dt;
    this.vp = step(this.vp, this.pitch, targetPitch); this.pitch += this.vp * dt;
  }
}
function buildBuoy() {
  const M = new MeshBuilder();
  M.tube([0, -1.6, 0], [0, 1.9, 0], 0.62, 0.42, 9, SHIP.matTRIM);
  M.tube([0, 1.9, 0], [0, 3.3, 0], 0.16, 0.13, 6, SHIP.matSPAR);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU;
    M.tube([Math.cos(a) * 0.42, 3.3, Math.sin(a) * 0.42], [Math.cos(a) * 0.30, 4.3, Math.sin(a) * 0.30], 0.05, 0.05, 4, SHIP.matSPAR);
  }
  M.box(0, 4.45, 0, 0.30, 0.34, 0.30, SHIP.matLAMP);
  M.tube([0, 4.8, 0], [0, 5.4, 0], 0.07, 0.05, 5, SHIP.matSPAR);
  return M.finalize();
}
function buildGullParts() {
  const B = new MeshBuilder();
  B.sphere(0, 0, 0, 0.075, 0.07, 0.26, SHIP.matBIRD, 10);
  B.sphere(0, 0.045, 0.26, 0.05, 0.05, 0.06, SHIP.matBIRD, 8);
  B.tube([0, 0.04, 0.31], [0, 0.03, 0.39], 0.014, 0.004, 5, SHIP.matMETAL);
  B.face([-0.07, 0.0, -0.2], [0.07, 0.0, -0.2], [0.09, 0.006, -0.38], [-0.09, 0.006, -0.38], SHIP.matBIRD);
  const wing = (sx) => {
    const W = new MeshBuilder();
    const P = (q) => [q[0] * sx, q[1], q[2]];
    const ribs = [[0.0, 0.0, 0.12, -0.10], [0.30, 0.04, 0.10, -0.11], [0.56, 0.02, 0.06, -0.10], [0.78, -0.04, 0.0, -0.08], [0.95, -0.09, -0.06, -0.10]];
    for (let i = 0; i < ribs.length - 1; i++) {
      const r0 = ribs[i], r1 = ribs[i + 1];
      const a = P([r0[0], r0[1], r0[2]]), b = P([r1[0], r1[1], r1[2]]), c = P([r1[0], r1[1], r1[3]]), d = P([r0[0], r0[1], r0[3]]);
      if (sx > 0) { W.face(a, b, c, d, SHIP.matBIRD); } else { W.face(d, c, b, a, SHIP.matBIRD); }
    }
    return W.finalize();
  };
  return { body: B.finalize(), wr: wing(1), wl: wing(-1) };
}
function geoMesh(g) {
  return mesh([{ loc: 0, size: 3, data: g.pos }, { loc: 1, size: 3, data: g.nrm },
    { loc: 2, size: 2, data: g.uv }, { loc: 3, size: 1, data: g.mat }], g.idx);
}
const GULLS = [];
for (let i = 0; i < 6; i++) { GULLS.push({ ph: i * 1.7, r: 12 + (i % 3) * 7, h: 14 + (i % 2) * 7, dir: (i % 2) ? 1 : -1, sp: 0.26 + 0.05 * i }); }
const GULL_TMP = { body: M4.create(), w: M4.create(), l: M4.create(), n: new Float32Array(9) };
function drawGulls(p, night) {
  if (night > 0.6 || (state.sea && state.sea.force >= 8) || !RES.gullBody) { return; }
  const d = RES.dyn, t = state.time;
  gl.disable(gl.CULL_FACE);
  p.f('uLamp', 0).f('uObjA', 1.0);
  GULLS.forEach((g) => {
    const a = t * g.sp * g.dir + g.ph;
    const x = d.x + Math.cos(a) * g.r, z = d.z + Math.sin(a) * g.r;
    const y = d.y + g.h + Math.sin(t * 0.5 + g.ph) * 2.0;
    const yaw = Math.atan2(-Math.sin(a) * g.dir, Math.cos(a) * g.dir);
    const flapOn = smoothstep(-0.2, 0.4, Math.sin(t * 0.55 + g.ph * 2.1));
    const flap = Math.sin(t * 8.5 + g.ph * 5.0) * 0.65 * flapOn + 0.12;
    const body = M4.compose(GULL_TMP.body, [x - cam.pos[0], y - cam.pos[1], z - cam.pos[2]], yaw, -0.05 * flapOn, 0.35 * g.dir, 1.0);
    p.m4('uModel', body).m3('uNormalMat', M4.normalMatrix(GULL_TMP.n, body));
    drawMesh(RES.gullBody, gl.TRIANGLES);
    [[RES.gullWingR, 0.06, flap], [RES.gullWingL, -0.06, -flap]].forEach((wg) => {
      M4.mul(GULL_TMP.w, body, M4.compose(GULL_TMP.l, [wg[1], 0.02, 0], 0, 0, wg[2], 1));
      p.m4('uModel', GULL_TMP.w).m3('uNormalMat', M4.normalMatrix(GULL_TMP.n, GULL_TMP.w));
      drawMesh(wg[0], gl.TRIANGLES);
    });
  });
}
const SPRAY = { max: 2600, n: 0, acc: 0, acc2: 0, acc3: 0 };
function createSpray() {
  const m = SPRAY.max;
  SPRAY.pos = new Float32Array(m * 3); SPRAY.vel = new Float32Array(m * 3);
  SPRAY.age = new Float32Array(m); SPRAY.life = new Float32Array(m); SPRAY.size = new Float32Array(m);
  SPRAY.gpu = new Float32Array(m * 4); SPRAY.gpuA = new Float32Array(m);
  SPRAY.mesh = mesh([{ loc: 0, size: 4, data: SPRAY.gpu, dynamic: true }, { loc: 1, size: 1, data: SPRAY.gpuA, dynamic: true }]);
  SPRAY.n = 0;
}
function sprayEmit(p, v, size, life) {
  if (SPRAY.n >= SPRAY.max) { return; }
  const i = SPRAY.n++;
  SPRAY.pos[i * 3] = p[0]; SPRAY.pos[i * 3 + 1] = p[1]; SPRAY.pos[i * 3 + 2] = p[2];
  SPRAY.vel[i * 3] = v[0]; SPRAY.vel[i * 3 + 1] = v[1]; SPRAY.vel[i * 3 + 2] = v[2];
  SPRAY.age[i] = 0; SPRAY.life[i] = life; SPRAY.size[i] = size;
}
function updateSpray(dt, model) {
  if (!SPRAY.mesh) { return; }
  const d = RES.dyn;
  const fwd = [model[8], model[9], model[10]], stb = [model[0], model[1], model[2]];
  const rnd = Math.random;
  const bow = M4.transformPoint([0, 0, 0], model, [0, -0.3, 11.4]);
  const sub = RES.buoy.heightAt(bow[0], bow[2]) - bow[1] + 1.0;
  const plunge = Math.max(0, d.vp);
  const force = state.sea ? state.sea.force : 4;
  const spdC = Math.min(Math.max(d.speed, 0), 40), over = Math.max(spdC - 8, 0);
  SPRAY.acc += (spdC * 7 + over * over * 1.6 + plunge * 160) * smoothstep(-0.6, 0.8, sub) * dt;
  if (SPRAY.acc > 120) { SPRAY.acc = 120; }
  while (SPRAY.acc >= 1) {
    SPRAY.acc -= 1;
    const side = rnd() < 0.5 ? -1 : 1, out = 1.4 + rnd() * 3.2;
    const up = 1.6 + rnd() * 3.0 + plunge * 9 + spdC * 0.35;
    const p = [bow[0] + stb[0] * side * rnd() * 0.8, bow[1] + rnd() * 0.6, bow[2] + stb[2] * side * rnd() * 0.8];
    sprayEmit(p, [fwd[0] * spdC * 0.55 + stb[0] * side * out, up, fwd[2] * spdC * 0.55 + stb[2] * side * out],
      0.25 + rnd() * 0.45, 0.9 + rnd() * 0.9);
  }
  if (force >= 6) {
    SPRAY.acc2 += (force - 5) * 9 * dt;
    const wind = [Math.sin(state.bearing * DEG), Math.cos(state.bearing * DEG)];
    const weather = (stb[0] * wind[0] + stb[2] * wind[1]) > 0 ? -1 : 1;
    while (SPRAY.acc2 >= 1) {
      SPRAY.acc2 -= 1;
      const lz = -9 + rnd() * 18;
      const p = M4.transformPoint([0, 0, 0], model, [weather * 3.3, 0.2, lz]);
      sprayEmit(p, [stb[0] * weather * (1 + rnd() * 2) + wind[0] * 2, 2 + rnd() * 4, stb[2] * weather * (1 + rnd() * 2) + wind[1] * 2],
        0.3 + rnd() * 0.6, 0.8 + rnd() * 0.8);
    }
  }
  /* spindrift: in a gale the wind tears spray off the wave crests around you */
  if (force >= 6 && state.sea) {
    SPRAY.acc3 += (force - 5) * 45 * dt;
    const wx0 = Math.sin(state.bearing * DEG), wz0 = Math.cos(state.bearing * DEG);
    const crest = state.sea.hs * 0.32;
    let tries = 0;
    while (SPRAY.acc3 >= 1 && tries++ < 400) {
      const ang = rnd() * TAU, rr = 12 + rnd() * 150;
      const x = cam.pos[0] + Math.cos(ang) * rr, z = cam.pos[2] + Math.sin(ang) * rr;
      const hh = RES.buoy.heightRaw(x, z);
      if (hh < crest) { continue; }
      SPRAY.acc3 -= 1;
      const gust = 3 + rnd() * 5 + (force - 6) * 1.2;
      sprayEmit([x, hh + 0.3, z], [wx0 * gust, 1.0 + rnd() * 2.2, wz0 * gust], 0.5 + rnd() * 0.9, 0.9 + rnd() * 1.1);
    }
    if (SPRAY.acc3 > 60) { SPRAY.acc3 = 60; }
  }
  /* shore break: spray thrown up where waves plunge on the beaches */
  if (nearIslands(cam.pos[0], cam.pos[2], 320)) {
    SPRAY.acc4 = (SPRAY.acc4 || 0) + 110 * SHORE.A * dt;
    let tries = 0;
    while (SPRAY.acc4 >= 1 && tries++ < 260) {
      const ang = rnd() * TAU, rr = 15 + rnd() * 280;
      const x = cam.pos[0] + Math.cos(ang) * rr, z = cam.pos[2] + Math.sin(ang) * rr;
      const depth = -islandH(x, z);
      if (depth < 0.05 || depth > SHORE.db * 1.4) { continue; }
      const sv = surfJS(depth, state.time);
      if (sv[3] < 0.86) { continue; }
      SPRAY.acc4 -= 1;
      const e = 2.0, gx = islandH(x + e, z) - islandH(x - e, z), gz = islandH(x, z + e) - islandH(x, z - e), gl2 = Math.hypot(gx, gz) || 1;
      const up = 2.0 + rnd() * 3.5 * SHORE.A;
      sprayEmit([x, sv[0] + 0.2, z], [gx / gl2 * (2 + rnd() * 3), up, gz / gl2 * (2 + rnd() * 3)], 0.5 + rnd() * 0.9, 0.9 + rnd() * 0.9);
    }
    if (SPRAY.acc4 > 40) { SPRAY.acc4 = 40; }
  }
  const P = SPRAY.pos, V = SPRAY.vel, drag = Math.exp(-dt * 0.7);
  const wx = Math.sin(state.bearing * DEG) * state.windSpeed * 0.06, wz = Math.cos(state.bearing * DEG) * state.windSpeed * 0.06;
  for (let i = 0; i < SPRAY.n; i++) {
    SPRAY.age[i] += dt;
    const k = i * 3;
    V[k] = V[k] * drag + wx * dt * 6; V[k + 1] = V[k + 1] * drag - 9.81 * dt; V[k + 2] = V[k + 2] * drag + wz * dt * 6;
    P[k] += V[k] * dt; P[k + 1] += V[k + 1] * dt; P[k + 2] += V[k + 2] * dt;
    SPRAY.size[i] *= 1 + dt * 0.9;
    const dead = SPRAY.age[i] > SPRAY.life[i]
      || (SPRAY.age[i] > 0.25 && V[k + 1] < 0 && P[k + 1] < RES.buoy.heightRaw(P[k], P[k + 2]) - 0.2);
    if (dead) {
      const j = --SPRAY.n;
      P[k] = P[j * 3]; P[k + 1] = P[j * 3 + 1]; P[k + 2] = P[j * 3 + 2];
      V[k] = V[j * 3]; V[k + 1] = V[j * 3 + 1]; V[k + 2] = V[j * 3 + 2];
      SPRAY.age[i] = SPRAY.age[j]; SPRAY.life[i] = SPRAY.life[j]; SPRAY.size[i] = SPRAY.size[j];
      i--;
    }
  }
  for (let i = 0; i < SPRAY.n; i++) {
    SPRAY.gpu[i * 4] = P[i * 3] - cam.pos[0]; SPRAY.gpu[i * 4 + 1] = P[i * 3 + 1] - cam.pos[1]; SPRAY.gpu[i * 4 + 2] = P[i * 3 + 2] - cam.pos[2];
    SPRAY.gpu[i * 4 + 3] = SPRAY.size[i];
    const f = SPRAY.age[i] / SPRAY.life[i];
    SPRAY.gpuA[i] = 0.55 * Math.pow(1 - f, 1.5) * smoothstep(0.0, 0.08, SPRAY.age[i]);
  }
}
function drawSpray(sunCol, sun) {
  if (!SPRAY.mesh || SPRAY.n === 0) { return; }
  gl.bindBuffer(gl.ARRAY_BUFFER, SPRAY.mesh.buffers[0]);
  gl.bufferSubData(gl.ARRAY_BUFFER, 0, SPRAY.gpu.subarray(0, SPRAY.n * 4));
  gl.bindBuffer(gl.ARRAY_BUFFER, SPRAY.mesh.buffers[1]);
  gl.bufferSubData(gl.ARRAY_BUFFER, 0, SPRAY.gpuA.subarray(0, SPRAY.n));
  gl.bindBuffer(gl.ARRAY_BUFFER, null);
  gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE); gl.depthMask(false);
  const p = PROG.spray.use();
  p.m4('uViewProj', cam.viewProjRel).f('uFC', cam.fc).f('uPxScale', cam.proj[5] * 0.5 * RES.screen.h)
   .v3a('uSunColor', sunCol).v3a('uSunDir', sun).f('uSunIntensity', 20.0).f('uSkyMips', RES.sky.mips)
   .tex('uSky', RES.sky.tex, gl.TEXTURE_CUBE_MAP);
  gl.bindVertexArray(SPRAY.mesh.vao);
  gl.drawArrays(gl.POINTS, 0, SPRAY.n);
  gl.bindVertexArray(null);
  gl.disable(gl.BLEND);
}
const AUDIO = { ctx: null, nodes: null, brown: null };
function startAudio() {
  if (AUDIO.ctx) { if (AUDIO.ctx.state === 'suspended') { AUDIO.ctx.resume(); } return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) { return; }
  let ctx;
  try { ctx = SES.ctx || new AC(); } catch (e) { return; }
  AUDIO.ctx = ctx;
  const master = ctx.createGain(); master.gain.value = 0; master.connect(ctx.destination);
  const loop = (buf) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.start(); return s; };
  const pink = noiseBuffer(ctx, 'pink'), white = noiseBuffer(ctx, 'white');
  AUDIO.brown = noiseBuffer(ctx, 'brown');
  const chain = (src, type, f, q) => { const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const g = ctx.createGain(); g.gain.value = 0; src.connect(fl); fl.connect(g); g.connect(master); return [fl, g]; };
  const wind = chain(loop(pink), 'bandpass', 500, 0.7);
  const whistle = chain(loop(white), 'bandpass', 1200, 9);
  const sea = chain(loop(AUDIO.brown), 'lowpass', 420, 0.7);
  const wash = chain(loop(white), 'bandpass', 1400, 0.5);
  const rain = chain(loop(white), 'highpass', 2500, 0.7);
  AUDIO.nodes = { master: master, wind: wind, whistle: whistle, sea: sea, wash: wash, rain: rain };
  audioExtras(ctx, master, loop, chain);
}
function updateAudio() {
  const A = AUDIO;
  if (!A.ctx || !A.nodes) { return; }
  const n = A.nodes, t = A.ctx.currentTime;
  const U = state.windSpeed;
  const gust = 0.75 + 0.25 * Math.sin(state.time * 0.7) * Math.sin(state.time * 0.23 + 1.0);
  n.master.gain.setTargetAtTime((state.sound ? SETTINGS.volume : 0) * (GAME.paused ? 0.25 : 1), t, 0.15);
  n.wind[0].frequency.setTargetAtTime(250 + U * 45 * gust, t, 0.3);
  const rush = clamp(Math.abs(RES.dyn.speed) / 25, 0, 1) * 0.5 + (RES.dyn.boosting ? 0.6 : 0);
  n.wind[1].gain.setTargetAtTime(Math.min(clamp(0.004 * U * U * gust, 0, 0.9) * (cam.mode === 1 ? 1.2 : 0.8) + rush, 1.3), t, 0.25);
  n.whistle[0].frequency.setTargetAtTime(900 + U * 60 * gust, t, 0.3);
  n.whistle[1].gain.setTargetAtTime(clamp((U - 11) * 0.012, 0, 0.18) * gust, t, 0.3);
  const hs = state.sea ? state.sea.hs * state.amp : 1, tp = state.sea ? state.sea.tp : 6;
  const swell = 0.6 + 0.4 * Math.sin(state.time * TAU / Math.max(tp, 1));
  n.sea[1].gain.setTargetAtTime(clamp(0.18 + hs * 0.22, 0, 1.1) * swell, t, 0.3);
  n.wash[1].gain.setTargetAtTime(clamp(RES.dyn.speed * 0.045 + Math.max(0, RES.dyn.vp) * 0.6, 0, 0.6), t, 0.1);
  n.rain[1].gain.setTargetAtTime(FX.rain * 0.35, t, 0.5);
  audioUpdateExtras(t);
}
const RACE = { marks: [], next: 0, t: 0, running: false, best: 0, done: false, msg: '' };
const INPUT = { rudder: 0, trim: 0.5, throttle: 0, brake: 0, boost: false, drift: false, keys: Object.create(null) };
const ARCADE = { vmax: 17.0, boostMul: 1.55, vrev: 5.0, accel: 7.5, brake: 10.0, turn: 0.95, nitroUse: 1 / 3.5, nitroGain: 1 / 7 };
const FOAM_SIZE = 256.0;
function createFoamResources(res) {
  if (RES.foamW && RES.foamRes === res) { return; }
  if (RES.foamW) { RES.foamW.forEach((x) => gl.deleteTexture(x)); RES.foamWFbo.forEach((f) => gl.deleteFramebuffer(f)); }
  const o = { filter: gl.LINEAR, wrap: gl.REPEAT, mips: true };
  RES.foamW = [tex2D(res, res, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, o), tex2D(res, res, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, o)];
  RES.foamWFbo = RES.foamW.map((x) => fbo(x));
  RES.foamWFbo.forEach((f) => { bindTarget(f, res, res); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); });
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  RES.foamRes = res; RES.foamCur = 0; RES.foamFirst = true; RES.foamSnap = [0, 0];
}
function updateFoamClip(dt, model) {
  if (!RES.foamW) { return; }
  const res = RES.foamRes, ts = FOAM_SIZE / res;
  const cx = Math.floor(cam.pos[0] / ts), cz = Math.floor(cam.pos[2] / ts);
  const px = RES.foamFirst ? cx + 100000 : RES.foamSnap[0];
  const pz = RES.foamFirst ? cz + 100000 : RES.foamSnap[1];
  RES.foamSnap = [cx, cz]; RES.foamFirst = false;
  const src = RES.foamCur, dst = 1 - src;
  bindTarget(RES.foamWFbo[dst], res, res);
  gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
  const p = PROG.foamUpd.use();
  const c = RES.cascades;
  const L = [0, 1, 2, 3].map((i) => (c[i] ? c[i].L : 1));
  const wa = state.bearing * DEG, drift = 0.03 * state.windSpeed;
  const fl = Math.hypot(model[8], model[10]) || 1;
  p.tex('uPrev', RES.foamW[src]);
  for (let i = 0; i < c.length; i++) { p.tex('uDeriv' + i, c[i].deriv[c[i].cur]); }
  p.v4('uCascadeL', L[0], L[1], L[2], L[3]).i4('uSnap', cx, cz, px, pz)
   .f('uTs', ts).f('uFFTN', tier().fftN).f('uDt', Math.min(dt, 0.1)).f('uDecay', 0.22).f('uThresh', 0.68)
   .f('uGain', 2.0 * (1 + (state.sea ? state.sea.whitecap : 0) * 3)).f('uRes', res).f('uTime', state.time)
   .v2('uDrift', Math.sin(wa) * drift, Math.cos(wa) * drift);
  bindShips(p);
  bindSpills(p);
  drawQuad();
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.bindTexture(gl.TEXTURE_2D, RES.foamW[dst]); gl.generateMipmap(gl.TEXTURE_2D); gl.bindTexture(gl.TEXTURE_2D, null);
  RES.foamCur = dst;
  RES.foamCenter = [(cx + 0.5) * ts, (cz + 0.5) * ts];
}
function createShipResources() {
  disposeMesh(RES.ship); disposeMesh(RES.sailMesh);
  const geo = buildGalleon();
  RES.shipGeo = geo;
  RES.ship = mesh([{ loc: 0, size: 3, data: geo.pos }, { loc: 1, size: 3, data: geo.nrm },
    { loc: 2, size: 2, data: geo.uv }, { loc: 3, size: 1, data: geo.mat }], geo.idx);
  RES.shipTris = geo.tris;
  RES.sails = geo.yards.map((y) => new Sail(y, 15, 12));
  let total = 0, tris = 0;
  RES.sails.forEach((s) => { total += s.n; tris += s.tri.length / 3; });
  const pos = new Float32Array(total * 3), nrm = new Float32Array(total * 3);
  const uv = new Float32Array(total * 2), mat = new Float32Array(total).fill(SHIP.matSAIL);
  const idx = new Uint32Array(tris * 3);
  let vo = 0, io = 0;
  RES.sails.forEach((s) => {
    for (let r = 0; r < s.rows; r++) {
      for (let c = 0; c < s.cols; c++) {
        const i = vo + r * s.cols + c;
        uv[i * 2] = c / (s.cols - 1); uv[i * 2 + 1] = r / (s.rows - 1);
      }
    }
    for (let k = 0; k < s.tri.length; k++) { idx[io + k] = s.tri[k] + vo; }
    io += s.tri.length; vo += s.n;
  });
  RES.sailMesh = mesh([{ loc: 0, size: 3, data: pos, dynamic: true }, { loc: 1, size: 3, data: nrm, dynamic: true },
    { loc: 2, size: 2, data: uv }, { loc: 3, size: 1, data: mat }], idx);
  RES.sailScratch = { pos: pos, nrm: nrm, total: total };
  RES.dyn = new ShipDynamics();
  const bg = buildBuoy();
  RES.buoyMesh = mesh([{ loc: 0, size: 3, data: bg.pos }, { loc: 1, size: 3, data: bg.nrm },
    { loc: 2, size: 2, data: bg.uv }, { loc: 3, size: 1, data: bg.mat }], bg.idx);
  RES.buoyTris = bg.tris;
  const gp = buildGullParts();
  disposeMesh(RES.gullBody); disposeMesh(RES.gullWingR); disposeMesh(RES.gullWingL);
  RES.gullBody = geoMesh(gp.body); RES.gullWingR = geoMesh(gp.wr); RES.gullWingL = geoMesh(gp.wl);
  createSpray();
  makeCourse();
}
function updateSails(dt, windVec, windSpeed) {
  if (!state.sails) { return; }
  const cy = Math.cos(-RES.dyn.yaw), sy = Math.sin(-RES.dyn.yaw);
  const local = [windVec[0] * cy + windVec[2] * sy, 0, -windVec[0] * sy + windVec[2] * cy];
  const sc = RES.sailScratch;
  let o = 0;
  for (let i = 0; i < RES.sails.length; i++) {
    const s = RES.sails[i];
    s.step(Math.min(dt, 0.033), local, windSpeed, state.time);
    sc.pos.set(s.pos, o * 3); sc.nrm.set(s.normals, o * 3);
    o += s.n;
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, RES.sailMesh.buffers[0]);
  gl.bufferSubData(gl.ARRAY_BUFFER, 0, sc.pos);
  gl.bindBuffer(gl.ARRAY_BUFFER, RES.sailMesh.buffers[1]);
  gl.bufferSubData(gl.ARRAY_BUFFER, 0, sc.nrm);
  gl.bindBuffer(gl.ARRAY_BUFFER, null);
}
const RIVALS = [];
const SAIL_WIND = [0, 0, 1];
const SHIP_U = { pos: new Float32Array(16), k: new Float32Array(16), delta: new Float32Array(64), prev: [], tmp: M4.create(), inv: M4.create() };
const SHIP_MODELS = [null, null, null, null];
function fleet() {
  const a = [RES.dyn];
  for (let i = 0; i < RIVALS.length && a.length < 4; i++) { if (RIVALS[i].active) { a.push(RIVALS[i].dyn); } }
  return a;
}
function bindShips(p) {
  const f = fleet();
  SHIP_U.pos.fill(0); SHIP_U.k.fill(0);
  for (let i = 0; i < f.length; i++) {
    const d = f[i], fw = d.forward, sg = d.speed < 0 ? -1 : 1, sp = Math.min(Math.abs(d.speed), 60);
    SHIP_U.pos[i * 4] = d.x; SHIP_U.pos[i * 4 + 1] = d.z; SHIP_U.pos[i * 4 + 2] = fw[0] * sg; SHIP_U.pos[i * 4 + 3] = fw[1] * sg;
    SHIP_U.k[i * 4] = sp; SHIP_U.k[i * 4 + 1] = lerp(0.3536, 0.20, smoothstep(8, 24, sp)); SHIP_U.k[i * 4 + 2] = clamp(sp / 3.2, 0, 1.15);
  }
  p.v4v('uShips', SHIP_U.pos).v4v('uShipK', SHIP_U.k).i('uShipCount', f.length);
}
function shipModels(m) {
  SHIP_MODELS[0] = m;
  for (let i = 1; i < 4; i++) { const r = RIVALS[i - 1]; SHIP_MODELS[i] = (r && r.active) ? r.model : null; }
  return SHIP_MODELS;
}
function updateShipDeltas(models) {
  for (let i = 0; i < 4; i++) {
    const m = models[i];
    if (!m) { SHIP_U.delta.set(M4.identity(SHIP_U.tmp), i * 16); SHIP_U.prev[i] = null; continue; }
    if (!SHIP_U.prev[i]) { SHIP_U.prev[i] = new Float32Array(m); }
    M4.invert(SHIP_U.inv, m);
    M4.mul(SHIP_U.tmp, SHIP_U.prev[i], SHIP_U.inv);
    SHIP_U.delta.set(SHIP_U.tmp, i * 16);
    SHIP_U.prev[i].set(m);
  }
}
function updateRivals(dt) {
  for (let i = 0; i < RIVALS.length; i++) {
    const r = RIVALS[i];
    if (!r.active) { continue; }
    rivalAI(r);
    r.dyn.update(dt, RES.buoy, state.time, state.bearing * DEG, state.windSpeed, r.input);
    collideIslands(r.dyn); collideBuoys(r.dyn);
    M4.compose(r.model, [r.dyn.x, r.dyn.y, r.dyn.z], r.dyn.yaw, r.dyn.pitch, r.dyn.roll, 1);
  }
}
const CAM_TMP = { inv: M4.create(), lp: [0, 0, 0], w: [0, 0, 0] };
const CAM_SHELLS = [[0, 1.2, 0, 4.4, 4.2, 14.8], [0, 12.0, -1.0, 8.2, 10.5, 7.8]];
function keepCameraClear(model) {
  M4.invert(CAM_TMP.inv, model);
  const lp = M4.transformPoint(CAM_TMP.lp, CAM_TMP.inv, cam.pos);
  let moved = false;
  for (let i = 0; i < CAM_SHELLS.length; i++) {
    const s = CAM_SHELLS[i];
    const qx = (lp[0] - s[0]) / s[3], qy = (lp[1] - s[1]) / s[4], qz = (lp[2] - s[2]) / s[5];
    const r = Math.sqrt(qx * qx + qy * qy + qz * qz);
    if (r < 1 && r > 1e-4) {
      const k = 1 / r;
      lp[0] = s[0] + (lp[0] - s[0]) * k; lp[1] = s[1] + (lp[1] - s[1]) * k; lp[2] = s[2] + (lp[2] - s[2]) * k;
      moved = true;
    }
  }
  if (moved) { const w = M4.transformPoint(CAM_TMP.w, model, lp); cam.pos[0] = w[0]; cam.pos[1] = w[1]; cam.pos[2] = w[2]; }
}
const SHORE = { A: 0.5, W: 1.0, db: 0.8 };
const UNDER = { col: [0, 0, 0], abs: [0.45, 0.06, 0.035] };
const CAMFX = { shake: 0 };
let LIGHTHOUSE = null;
function surfJS(depth, t) {
  if (depth < -1.5 || depth > 16) { return [0, 0, 0, 0]; }
  const dpos = Math.max(depth, 0.03);
  const phase = SHORE.W * 33.3 * Math.sqrt(dpos / 9.81) + SHORE.W * t;
  const db = Math.max(SHORE.A * 1.6, 0.35);
  const shoalF = Math.pow(16 / Math.max(dpos, db), 0.25);
  const grow = 1 - smoothstep(9, 16, depth), broken = 1 - smoothstep(db * 0.35, db, depth);
  const A = SHORE.A * shoalF * grow * (1 - 0.7 * broken) * smoothstep(-1.2, 0.3, depth);
  const c = 0.5 + 0.5 * Math.cos(phase);
  return [A * (c * c * c * 1.6 - 0.4), A * 1.1 * Math.sin(phase) * c * c, broken, c];
}
function propLighthouse(M, x, y, z) {
  M.box(x, y + 0.8, z, 4.2, 1.6, 4.2, SHIP.matSTONE, 0.3);
  const H = 19, bands = 5;
  for (let i = 0; i < bands; i++) {
    const y0 = y + 2.0 + i * H / bands, y1 = y0 + H / bands, r0 = 2.3 - i * 0.14, r1 = 2.3 - (i + 1) * 0.14;
    M.tube([x, y0, z], [x, y1, z], r0, r1, 14, i % 2 ? SHIP.matRED : SHIP.matSTONE);
  }
  const top = y + 2.0 + H;
  M.tube([x, top, z], [x, top + 0.35, z], 2.2, 2.2, 14, SHIP.matIRON);
  M.box(x, top + 1.4, z, 0.95, 1.0, 0.95, SHIP.matLAMP, 0);
  M.sphere(x, top + 2.9, z, 1.25, 0.9, 1.25, SHIP.matRED, 12);
  LIGHTHOUSE = { x: x, y: top + 1.4, z: z };
}
function lighthouseLamp(night) {
  if (!LIGHTHOUSE) { return 0.3; }
  const ang = state.time * TAU / 9.0;
  let d = Math.atan2(cam.pos[0] - LIGHTHOUSE.x, cam.pos[2] - LIGHTHOUSE.z) - ang;
  d = Math.atan2(Math.sin(d), Math.cos(d));
  const beam = Math.pow(Math.max(Math.cos(d), 0), 60);
  return 0.3 + night * (2.5 + 60 * beam) + (1 - night) * 0.6 * beam;
}
const HULL_PTS = [[0, 11.5], [0, -11.5], [2.9, 7], [-2.9, 7], [3.4, 0], [-3.4, 0], [3.0, -7], [-3.0, -7]];
function collideIslands(d) {
  let hit = 0, nx = 0, nz = 0, pen = 0, shallow = false, cx = 0, cz = 0;
  if (!nearIslands(d.x, d.z, 60)) { return 0; }
  const cy = Math.cos(d.yaw), sy = Math.sin(d.yaw);
  for (let i = 0; i < HULL_PTS.length; i++) {
    const pt = HULL_PTS[i];
    const wx = d.x + pt[0] * cy + pt[1] * sy, wz = d.z - pt[0] * sy + pt[1] * cy;
    const h = islandH(wx, wz);
    if (h > -4.5) { shallow = true; }
    if (h > -2.6) {
      const e = 1.5;
      const gx = (islandH(wx + e, wz) - islandH(wx - e, wz)) / (2 * e), gz = (islandH(wx, wz + e) - islandH(wx, wz - e)) / (2 * e);
      const gl2 = Math.hypot(gx, gz) || 1;
      nx -= gx / gl2; nz -= gz / gl2; pen = Math.max(pen, h + 2.6); hit++; cx += wx; cz += wz;
    }
  }
  if (shallow && !hit) { d.speed *= 0.996; }
  if (!hit) { return 0; }
  const nl = Math.hypot(nx, nz) || 1; nx /= nl; nz /= nl;
  const push = Math.min(pen * 0.6, 2.0);
  d.x += nx * push; d.z += nz * push;
  const vn = d.vx * nx + d.vz * nz;
  let impact = 0;
  if (vn < 0) { impact = -vn; d.vx -= 1.35 * vn * nx; d.vz -= 1.35 * vn * nz; }
  const fw = d.forward, head = fw[0] * nx + fw[1] * nz;
  if (head < -0.3) { d.speed = Math.min(d.speed, 1.5); } else { d.speed *= 1 - Math.min(0.5, impact * 0.06); }
  d.yawRate += (fw[0] * nz - fw[1] * nx > 0 ? -1 : 1) * Math.min(0.8, impact * 0.08);
  d.lastHit = [cx / hit, cz / hit];
  return impact;
}
function collideBuoys(d) {
  let impact = 0;
  const cy = Math.cos(d.yaw), sy = Math.sin(d.yaw);
  for (let i = 0; i < RACE.marks.length; i++) {
    const m = RACE.marks[i];
    const dx = m[0] - d.x, dz = m[1] - d.z;
    if (dx * dx + dz * dz > 400) { continue; }
    const lx = dx * cy - dz * sy, lz = dx * sy + dz * cy;
    const a = 4.6, b = 13.0;
    const q = (lx * lx) / (a * a) + (lz * lz) / (b * b);
    if (q >= 1) { continue; }
    let nlx = lx / (a * a), nlz = lz / (b * b);
    const ll = Math.hypot(nlx, nlz) || 1; nlx /= ll; nlz /= ll;
    const wx = nlx * cy + nlz * sy, wz = -nlx * sy + nlz * cy;
    const pen = (1 - Math.sqrt(q)) * 4.0;
    d.x -= wx * pen; d.z -= wz * pen;
    const vn = d.vx * wx + d.vz * wz;
    if (vn > 0) { impact = Math.max(impact, vn); d.vx -= 1.3 * vn * wx; d.vz -= 1.3 * vn * wz; d.speed *= 0.8; }
    d.lastHit = [m[0], m[1]];
  }
  return impact;
}
function handleCollisions(dt) {
  const d = RES.dyn;
  const imp = Math.max(collideIslands(d), collideBuoys(d));
  collideFleet();
  if (imp > 0.6) {
    padBurst(Math.min(1, 0.3 + imp * 0.12), Math.min(1, 0.2 + imp * 0.1), 180 + imp * 30);
    CAMFX.shake = Math.max(CAMFX.shake, Math.min(1.2, imp * 0.09));
    sfxImpact(imp);
    if (d.lastHit) {
      for (let k = 0; k < Math.min(60, imp * 8); k++) {
        sprayEmit([d.lastHit[0], 0.4, d.lastHit[1]], [(Math.random() - 0.5) * 6, 2 + Math.random() * 5, (Math.random() - 0.5) * 6], 0.5 + Math.random() * 0.7, 0.8 + Math.random() * 0.6);
      }
    }
  }
}
function collideFleet() {
  const f = fleet();
  for (let i = 0; i < f.length; i++) {
    for (let j = i + 1; j < f.length; j++) {
      const a = f[i], b = f[j];
      if (Math.hypot(a.x - b.x, a.z - b.z) > 40) { continue; }
      const fa = a.forward, fb = b.forward;
      for (let ka = -1; ka <= 1; ka++) {
        for (let kb = -1; kb <= 1; kb++) {
          const px = a.x + fa[0] * ka * 7.5, pz = a.z + fa[1] * ka * 7.5, qx = b.x + fb[0] * kb * 7.5, qz = b.z + fb[1] * kb * 7.5;
          const dx = qx - px, dz = qz - pz, dd = Math.hypot(dx, dz), R2 = 7.4;
          if (dd >= R2 || dd < 1e-3) { continue; }
          const nx = dx / dd, nz = dz / dd, pen = (R2 - dd) * 0.5;
          a.x -= nx * pen; a.z -= nz * pen; b.x += nx * pen; b.z += nz * pen;
          const rv = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz;
          if (rv < 0) {
            const jm = -rv * 0.75;
            a.vx -= nx * jm; a.vz -= nz * jm; b.vx += nx * jm; b.vz += nz * jm;
            a.speed *= 0.96; b.speed *= 0.96;
            if (i === 0 && -rv > 1) {
              padBurst(Math.min(1, 0.3 + -rv * 0.1), 0.5, 200);
              CAMFX.shake = Math.max(CAMFX.shake, Math.min(1, -rv * 0.07));
              sfxImpact(-rv * 0.8);
            }
          }
        }
      }
    }
  }
}
function audioExtras(ctx, master, loop, chain) {
  const A = AUDIO, x = {};
  master.disconnect();
  x.lp = ctx.createBiquadFilter(); x.lp.type = 'lowpass'; x.lp.frequency.value = 20000; x.lp.Q.value = 0.5;
  x.comp = ctx.createDynamicsCompressor();
  x.comp.threshold.value = -14; x.comp.knee.value = 12; x.comp.ratio.value = 4; x.comp.attack.value = 0.005; x.comp.release.value = 0.25;
  master.connect(x.lp); x.lp.connect(x.comp); x.comp.connect(ctx.destination);
  x.sfx = ctx.createGain(); x.sfx.gain.value = 0; x.sfx.connect(x.lp);
  x.white = noiseBuffer(ctx, 'white');
  x.jet = chain(loop(x.white), 'highpass', 900, 0.6);
  x.surf = chain(loop(A.brown), 'lowpass', 520, 0.8);
  x.flap = chain(loop(noiseBuffer(ctx, 'pink')), 'bandpass', 420, 1.2);
  x.nextCreak = 0; x.nextSlap = 0; x.nextGull = ctx.currentTime + 3; x.wasBoost = false;
  A.x = x;
}
function sfxOk() { return !!(AUDIO.ctx && AUDIO.x && state.sound && AUDIO.ctx.state === 'running'); }
function sfxEnv(t0, a, peak, d) {
  const g = AUDIO.ctx.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t0 + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
  return g;
}
function sfxTone(freq, t0, dur, peak, type, bend, dest) {
  const ctx = AUDIO.ctx, o = ctx.createOscillator();
  o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t0);
  if (bend) { o.frequency.exponentialRampToValueAtTime(freq * bend, t0 + dur); }
  const g = sfxEnv(t0, 0.006, peak, dur);
  o.connect(g); g.connect(dest || AUDIO.x.sfx); o.start(t0); o.stop(t0 + dur + 0.05);
  return o;
}
function sfxNoise(t0, dur, peak, type, freq, q, buf, freqEnd, dest) {
  const ctx = AUDIO.ctx, s = ctx.createBufferSource();
  s.buffer = buf || AUDIO.x.white;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t0); f.Q.value = q;
  if (freqEnd) { f.frequency.exponentialRampToValueAtTime(freqEnd, t0 + dur); }
  const g = sfxEnv(t0, 0.004, peak, dur);
  s.connect(f); f.connect(g); g.connect(dest || AUDIO.x.sfx);
  s.start(t0, Math.random() * 1.5); s.stop(t0 + dur + 0.05);
}
function sfxEvent(name) {
  if (!sfxOk()) { return; }
  const t = AUDIO.ctx.currentTime;
  if (name === 'ui') { sfxTone(880, t, 0.07, 0.10, 'triangle'); sfxTone(1320, t + 0.035, 0.07, 0.07, 'triangle'); }
  else if (name === 'tick') { sfxTone(1500, t, 0.035, 0.05, 'triangle'); }
  else if (name === 'count') { sfxTone(660, t, 0.22, 0.22, 'triangle'); }
  else if (name === 'start') { sfxTone(1320, t, 0.7, 0.26, 'triangle'); sfxTone(990, t, 0.7, 0.18, 'sine'); }
  else if (name === 'mark') { [1, 2.76, 5.4, 8.9].forEach((m, i) => sfxTone(660 * m, t, 1.8 / (i + 1), 0.2 / (i + 1))); }
  else if (name === 'finish' || name === 'record') {
    const notes = name === 'record' ? [523, 659, 784, 1047, 1319, 1568] : [523, 659, 784, 1047];
    notes.forEach((f, i) => { sfxTone(f, t + i * 0.12, 0.9, 0.16, 'triangle'); sfxTone(f * 2, t + i * 0.12, 0.6, 0.05); });
  }
}
function sfxImpact(strength) {
  if (!sfxOk()) { return; }
  const t = AUDIO.ctx.currentTime, s = Math.min(strength, 12);
  sfxTone(72, t, 0.6, Math.min(0.9, 0.2 + s * 0.08), 'sine', 0.5);
  sfxNoise(t, 0.45, Math.min(0.8, 0.12 + s * 0.07), 'lowpass', 420, 0.7, AUDIO.brown);
  sfxNoise(t, 0.16, Math.min(0.5, s * 0.05), 'bandpass', 1100, 3.5);
  sfxNoise(t + 0.04, 0.9, Math.min(0.35, s * 0.03), 'bandpass', 1800, 0.8, null, 700);
}
function sfxGull(pan, vol) {
  const ctx = AUDIO.ctx, t = ctx.currentTime;
  const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
  const out = ctx.createGain(); out.gain.value = vol;
  if (p) { p.pan.value = clamp(pan, -1, 1); out.connect(p); p.connect(AUDIO.x.sfx); } else { out.connect(AUDIO.x.sfx); }
  const calls = 1 + Math.floor(Math.random() * 3);
  for (let k = 0; k < calls; k++) {
    const t0 = t + k * (0.32 + Math.random() * 0.1);
    const o = ctx.createOscillator(); o.type = 'sawtooth';
    o.frequency.setValueAtTime(1500 + Math.random() * 400, t0);
    o.frequency.exponentialRampToValueAtTime(2300, t0 + 0.06);
    o.frequency.exponentialRampToValueAtTime(1000, t0 + 0.28);
    const lfo = ctx.createOscillator(), lg = ctx.createGain();
    lfo.frequency.value = 26 + Math.random() * 8; lg.gain.value = 70; lfo.connect(lg); lg.connect(o.frequency);
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2100; bp.Q.value = 2.5;
    const g = sfxEnv(t0, 0.02, 0.22, 0.3);
    o.connect(bp); bp.connect(g); g.connect(out);
    o.start(t0); o.stop(t0 + 0.35); lfo.start(t0); lfo.stop(t0 + 0.35);
  }
}
function audioUpdateExtras(t) {
  const A = AUDIO, x = A.x;
  if (!x) { return; }
  const live = !GAME.paused, d = RES.dyn;
  x.lp.frequency.setTargetAtTime(cam.under ? 600 : 20000, t, 0.08);
  x.sfx.gain.setTargetAtTime(state.sound ? SETTINGS.volume * SETTINGS.sfx : 0, t, 0.05);
  x.jet[1].gain.setTargetAtTime(live && d.boosting ? 0.32 : 0, t, d.boosting ? 0.08 : 0.4);
  x.jet[0].frequency.setTargetAtTime(900 + Math.min(Math.abs(d.speed), 200) * 40, t, 0.2);
  const sh = shoreLevel();
  x.surf[1].gain.setTargetAtTime(live ? sh * 0.7 * SHORE.A * (0.55 + 0.45 * Math.sin(state.time * SHORE.W)) : 0, t, 0.15);
  const flog = (RES.sails && RES.sails[0]) ? RES.sails[0].flutter : 0;
  const flap = live && flog > 0.2 && state.sails ? 0.14 * (0.5 + 0.5 * Math.sin(state.time * TAU * 7.3)) : 0;
  x.flap[1].gain.setTargetAtTime(flap, t, 0.03);
  if (!live || !sfxOk()) { return; }
  if (d.boosting && !x.wasBoost) { sfxNoise(t, 0.9, 0.3, 'bandpass', 300, 1.2, null, 2400); sfxTone(48, t, 0.9, 0.25, 'sine', 0.8); }
  x.wasBoost = d.boosting;
  const rate = Math.abs(d.vr) + Math.abs(d.vp);
  if (rate > 0.12 && t > x.nextCreak) {
    x.nextCreak = t + 0.8 + Math.random() * 2.2;
    sfxNoise(t, 0.55, Math.min(0.16, rate * 0.5), 'bandpass', 320 + Math.random() * 120, 18, null, 170);
  }
  if (d.vp > 0.22 && t > x.nextSlap) {
    x.nextSlap = t + 0.5;
    sfxNoise(t, 0.45, Math.min(0.6, d.vp * 0.9), 'lowpass', 260, 0.8, A.brown);
    sfxNoise(t + 0.03, 0.35, Math.min(0.35, d.vp * 0.5), 'bandpass', 1600, 0.9);
  }
  const night = smoothstep(0.10, -0.08, sky.sun[1]);
  if (t > x.nextGull && night < 0.6 && !(state.sea && state.sea.force >= 8) && !cam.under) {
    x.nextGull = t + 4 + Math.random() * 9;
    const g = GULLS[Math.floor(Math.random() * GULLS.length)], a = state.time * g.sp * g.dir + g.ph;
    const gx = d.x + Math.cos(a) * g.r, gz = d.z + Math.sin(a) * g.r;
    const v = cam.view, rx = -v[0], rz = -v[8], dx = gx - cam.pos[0], dz = gz - cam.pos[2], dl = Math.hypot(dx, dz) || 1;
    sfxGull((dx * rx + dz * rz) / dl, clamp(1.4 - dl / 60, 0.15, 1));
  }
}
const CURL_DEPTH = 1.2, CURL_M = 14;
function resampleLine(pts, closed, step) {
  const out = [];
  const N = pts.length, segs = closed ? N : N - 1;
  let carry = 0;
  for (let k = 0; k < segs; k++) {
    const a = pts[k], b = pts[(k + 1) % N], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    let s = carry;
    while (s < L) { const f = s / L; out.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]); s += step; }
    carry = s - L;
  }
  if (!closed) { out.push(pts[N - 1].slice()); }
  for (let pass = 0; pass < 3; pass++) {
    const cp = out.map((q) => q.slice());
    for (let k = 0; k < out.length; k++) {
      if (!closed && (k === 0 || k === out.length - 1)) { continue; }
      const A = cp[(k + out.length - 1) % out.length], B = cp[k], C = cp[(k + 1) % out.length];
      out[k] = [(A[0] + 2 * B[0] + C[0]) / 4, (A[1] + 2 * B[1] + C[1]) / 4];
    }
  }
  return out;
}
function buildCurlStrip() {
  const K = 18, pos = [], nrm = [], uv = [], seed = [], idx = [];
  for (let k = 0; k <= K; k++) {
    for (let j = 0; j <= CURL_M; j++) { pos.push(0, 0); nrm.push(0, 0); uv.push(j / CURL_M, k / K - 0.5); seed.push(0); }
  }
  for (let k = 0; k < K; k++) {
    for (let j = 0; j < CURL_M; j++) {
      const a = k * (CURL_M + 1) + j, b = a + CURL_M + 1;
      idx.push(a, b, b + 1, a, b + 1, a + 1);
    }
  }
  return mesh([{ loc: 0, size: 2, data: new Float32Array(pos) }, { loc: 1, size: 2, data: new Float32Array(nrm) },
    { loc: 2, size: 2, data: new Float32Array(uv) }, { loc: 3, size: 1, data: new Float32Array(seed) },
    { loc: 4, size: 1, data: new Float32Array(seed.length).fill(1) }], new Uint16Array(idx));
}
const SPILL = { list: [], t: 0 };
function updateSpills(dt) {
  if (!RES.buoy) { return; }
  for (let i = SPILL.list.length - 1; i >= 0; i--) {
    const s = SPILL.list[i];
    s.life += dt / s.dur;
    if (s.life >= 1) { SPILL.list.splice(i, 1); continue; }
    s.x += s.dx * s.c * dt; s.z += s.dz * s.c * dt;
    s.y += (RES.buoy.heightAt(s.x, s.z) - s.H * 0.55 - s.y) * Math.min(1, dt * 6);
    if (!s.sprayed && s.life > 0.45) {
      s.sprayed = true;
      for (let k = 0; k < 44; k++) {
        const o = (Math.random() - 0.5) * s.len * 0.8, px = s.x - s.dz * o, pz = s.z + s.dx * o;
        sprayEmit([px + s.dx * s.H, s.y + s.H, pz + s.dz * s.H], [s.dx * (2 + Math.random() * 3), 1.5 + Math.random() * 3, s.dz * (2 + Math.random() * 3)],
          0.8 + Math.random() * 1.2, 1.0 + Math.random() * 1.0);
      }
    }
  }
  const sea = state.sea, force = sea ? sea.force : 4;
  if (!sea || force < 7 || cam.under || dt <= 0) { return; }
  SPILL.t -= dt;
  if (SPILL.t > 0 || SPILL.list.length >= 14) { return; }
  SPILL.t = 0.22 * Math.max(1, 11 - force) / 3;
  const hs = sea.hs * state.amp, wa = state.bearing * DEG, wx = Math.sin(wa), wz = Math.cos(wa);
  const cv = cam.view, cfy = Math.atan2(-cv[2], -cv[10]);
  for (let k = 0; k < 32; k++) {
    const ang0 = cfy + (Math.random() - 0.5) * 2.2, rr = 25 + Math.random() * 190;
    const ang = Math.PI / 2 - ang0;
    const x = cam.pos[0] + Math.cos(ang) * rr, z = cam.pos[2] + Math.sin(ang) * rr;
    const h = RES.buoy.heightAt(x, z);
    if (h < hs * 0.35 || islandH(x, z) > -8) { continue; }
    if (RES.buoy.heightAt(x - wx * 4, z - wz * 4) > h || RES.buoy.heightAt(x + wx * 4, z + wz * 4) > h) { continue; }
    const H = 0.6 + hs * 0.42;
    SPILL.list.push({ x: x, z: z, y: h - H * 0.55, dx: wx, dz: wz, c: 9.81 * (sea.tp || 6) / TAU * 0.8, life: 0, dur: 2.4 + Math.random() * 1.0,
      len: 14 + Math.random() * 16, H: H, sprayed: false });
    break;
  }
}
const SPILL_U = { a: new Float32Array(32), b: new Float32Array(32) };
function bindSpills(p) {
  let n = 0;
  SPILL_U.a.fill(0); SPILL_U.b.fill(0);
  for (let i = 0; i < SPILL.list.length && n < 8; i++) {
    const s = SPILL.list[i];
    if (s.life < 0.3) { continue; }
    SPILL_U.a.set([s.x, s.z, s.dx, s.dz], n * 4); SPILL_U.b.set([s.len, s.life, s.H, 0], n * 4); n++;
  }
  p.v4v('uSpill', SPILL_U.a).v4v('uSpillP', SPILL_U.b).i('uSpillN', n);
}
const HYPER = { hold: 0, max: 1e300 };
const WORLD = { ox: 0, oz: 0, orig: null };
function resetWorld() {
  if (!WORLD.ox && !WORLD.oz) { return; }
  worldShift(-WORLD.ox, -WORLD.oz);
  WORLD.ox = 0; WORLD.oz = 0;
  HYPER.hold = 0;
}
function fmtBig(n, dec) {
  if (!isFinite(n)) { return '∞'; }
  const a = Math.abs(n);
  if (a < 10000) { return n.toFixed(dec); }
  if (a >= 1e33) { return n.toExponential(2).replace('e+', '×10^'); }
  const U = [[1e30, 'nonilyon'], [1e27, 'oktilyon'], [1e24, 'septilyon'], [1e21, 'seksilyon'], [1e18, 'kentilyon'],
    [1e15, 'katrilyon'], [1e12, 'trilyon'], [1e9, 'milyar'], [1e6, 'milyon'], [1e3, 'bin']];
  for (let i = 0; i < U.length; i++) { if (a >= U[i][0]) { const v = n / U[i][0]; return v.toFixed(v < 10 ? 2 : 1) + ' ' + U[i][1]; } }
  return n.toFixed(dec);
}
function lightText(v) {
  if (v < 1e4) { return ''; }
  const f = v / 299792458;
  if (f < 1) { return ' · ışığın %' + (f * 100).toPrecision(2); }
  return ' · ' + fmtBig(f, 1) + ' × ışık';
}
function warpAmount() { const v = Math.abs(RES.dyn.speed); return v < 100 ? 0 : clamp((Math.log10(v) - 2) / 6, 0, 1) * 0.9; }
const GAME = { mode: 'title', course: 0, countdown: 0, paused: false, rivals: true, ghostOn: true, results: null };
function courseLength(marks) { let L = 0, px = 0, pz = 0; marks.forEach((m) => { L += Math.hypot(m[0] - px, m[1] - pz); px = m[0]; pz = m[1]; }); return L; }
function medalTimes(marks) { const L = courseLength(marks); return [L / 15.5 + marks.length * 2.0, L / 13.5 + marks.length * 2.5, L / 11.5 + marks.length * 3.0]; }
function bestText(c) { const b = SAVE.best[c.id]; return b ? 'en iyi ' + fmtClockT(b.time) + (b.medal ? ' ' + b.medal.toLowerCase() : '') : 'kayıt yok'; }
function selectCourse(dir) { GAME.course = (GAME.course + dir + COURSES.length) % COURSES.length; makeCourse(); }
function makeCourse(idx) {
  if (idx !== undefined) { GAME.course = idx; }
  if (WORLD.ox || WORLD.oz) { resetWorld(); kursBasinaKoy(RES.dyn); RES.dyn.speed = Math.min(RES.dyn.speed, 20); RES.dyn.vx = 0; RES.dyn.vz = 0; }
  const c = COURSES[GAME.course];
  RACE.marks = courseMarks(c);
  RACE.next = 0; RACE.t = 0; RACE.running = false; RACE.done = false; RACE.ghostRec = []; RACE.recT = 0;
  RACE.medals = medalTimes(RACE.marks);
  const b = SAVE.best && SAVE.best[c.id];
  RACE.best = b ? b.time : 0; RACE.ghost = b ? b.ghost : null;
  if (typeof MINIMAP !== 'undefined') { MINIMAP.dirty = true; }
}
const buoyMats = [];
function buoyModel(m, i) {
  const mat = buoyMats[i] || (buoyMats[i] = M4.create());
  const y = RES.buoy.heightAt(m[0], m[1]);
  const sx = (RES.buoy.heightAt(m[0] + 2.5, m[1]) - RES.buoy.heightAt(m[0] - 2.5, m[1])) / 5;
  const sz = (RES.buoy.heightAt(m[0], m[1] + 2.5) - RES.buoy.heightAt(m[0], m[1] - 2.5)) / 5;
  return M4.compose(mat, [m[0], y - 0.5, m[1]], 0, -Math.atan(sz) * 0.9, Math.atan(sx) * 0.9, 1);
}
function startRace() {
  makeCourse();
  const d = RES.dyn, m0 = RACE.marks[0];
  kursBasinaKoy(d); d.speed = 0; d.vx = 0; d.vz = 0; d.yawRate = 0; d.nitro = 1; d.lastHit = null;
  d.yaw = Math.atan2(m0[0] - d.x, m0[1] - d.z);
  setupRivals(GAME.rivals);
  GAME.mode = 'countdown'; GAME.countdown = 3.2; GAME.results = null;
  cam.yaw = d.yaw + Math.PI; cam.lastDrag = -99; cam.pitch = Math.max(cam.pitch, 0.08);
  if (RES.screen) { RES.screen.taaReset = 1; }
  SHIP_U.prev = [];
  sfxEvent('count');
}
function restartRace() { if (GAME.mode !== 'title') { startRace(); } }
function freeRoam() { GAME.mode = 'free'; setupRivals(false); makeCourse(); toast('serbest dolaşma · ' + COURSES[GAME.course].name); }
function updateRace(dt) {
  if (!RACE.marks.length) { return; }
  const d = RES.dyn;
  const m = RACE.marks[Math.min(RACE.next, RACE.marks.length - 1)];
  RACE.dist = Math.hypot(d.x - m[0], d.z - m[1]);
  if (GAME.mode === 'countdown') {
    const before = Math.ceil(GAME.countdown);
    GAME.countdown -= dt;
    if (Math.ceil(GAME.countdown) !== before && GAME.countdown > 0) { sfxEvent('count'); padBurst(0.2, 0.3, 90); }
    if (GAME.countdown <= 0) { GAME.mode = 'race'; RACE.running = true; RACE.t = 0; sfxEvent('start'); padBurst(0.5, 0.8, 300); }
    return;
  }
  if (GAME.mode !== 'race' || RACE.done) { return; }
  RACE.t += dt;
  RACE.recT += dt;
  while (RACE.recT >= 0.1) {
    RACE.recT -= 0.1;
    RACE.ghostRec.push(Math.round((d.x + WORLD.ox) * 10) / 10, Math.round((d.z + WORLD.oz) * 10) / 10, Math.round(d.yaw * 1000) / 1000);
  }
  if (RACE.dist < 48) {
    padBurst(0.7, 0.9, 260); sfxEvent('mark');
    RACE.next++;
    if (RACE.next >= RACE.marks.length) { finishRace(); }
    else { toast('şamandıra ' + RACE.next + '/' + RACE.marks.length); }
  }
}
function finishRace() {
  RACE.done = true; RACE.running = false;
  const c = COURSES[GAME.course], t = RACE.t;
  const medal = t <= RACE.medals[0] ? 'Altın' : t <= RACE.medals[1] ? 'Gümüş' : t <= RACE.medals[2] ? 'Bronz' : '';
  const prev = SAVE.best[c.id];
  const record = !prev || t < prev.time;
  if (record) {
    SAVE.best[c.id] = { time: t, ghost: RACE.ghostRec.slice(0, 36000), medal: medal };
    RACE.best = t; RACE.ghost = SAVE.best[c.id].ghost;
    saveAll();
  }
  const act = RIVALS.filter((r) => r.active);
  GAME.results = { time: t, medal: medal, record: record, pos: 1 + act.filter((r) => r.finishT > 0 && r.finishT < t).length, total: 1 + act.length };
  GAME.mode = 'results';
  sfxEvent(record ? 'record' : 'finish');
  padBurst(0.6, 1.0, 500);
  setTimeout(() => { if (GAME.mode === 'results' && !MENU.open) { openMenu('results'); } }, 1100);
}
function fmtClockT(sec) {
  const m = Math.floor(sec / 60), s = sec - m * 60;
  return String(m).padStart(2, '0') + ':' + (s < 10 ? '0' : '') + s.toFixed(1);
}
const RIVAL_DEF = [
  { name: 'Poyraz', sail: [1.0, 0.62, 0.48], trim: [1.6, 0.9, 0.5] },
  { name: 'Karayel', sail: [0.62, 0.7, 0.95], trim: [0.55, 0.9, 2.2] },
  { name: 'Kıble', sail: [0.42, 0.4, 0.38], trim: [0.5, 0.5, 0.5] },
];
function setupRivals(on) {
  RIVALS.length = 0;
  SHIP_U.prev = [];
  if (!on) { return; }
  const d0 = RES.dyn, fw = d0.forward, diff = COURSES[GAME.course].diff;
  RIVAL_DEF.forEach((def, i) => {
    const dyn = new d0.constructor();
    const side = (i % 2 ? -1 : 1) * (36 + Math.floor(i / 2) * 30), back = 26 + i * 16;
    dyn.x = d0.x - fw[0] * back + fw[1] * side; dyn.z = d0.z - fw[1] * back - fw[0] * side;
    dyn.yaw = d0.yaw; dyn.nitro = 1;
    RIVALS.push({ name: def.name, def: def, dyn: dyn, input: { rudder: 0, throttle: 0, brake: 0, boost: false, drift: false, trim: 0.5 },
      next: 0, finishT: 0, active: true, model: M4.create(), skill: [0.86, 0.92, 0.975][diff] - i * 0.012 });
  });
}
function rivalAI(r) {
  const d = r.dyn, inp = r.input;
  if (GAME.mode === 'countdown') { inp.throttle = 0; inp.brake = 0; inp.rudder = 0; inp.boost = false; inp.drift = false; return; }
  if (r.finishT > 0 || (GAME.mode !== 'race' && GAME.mode !== 'results')) { inp.throttle = 0.25; inp.brake = 0; inp.boost = false; inp.drift = false; inp.rudder *= 0.95; return; }
  const m = RACE.marks[Math.min(r.next, RACE.marks.length - 1)];
  const dist = Math.hypot(m[0] - d.x, m[1] - d.z);
  if (dist < 48) { r.next++; if (r.next >= RACE.marks.length) { r.finishT = RACE.t; return; } }
  let want = Math.atan2(m[0] - d.x, m[1] - d.z);
  const probe = (a, s) => islandH(d.x + Math.sin(a) * s, d.z + Math.cos(a) * s);
  if (probe(d.yaw, 90) > -6 || probe(d.yaw, 170) > -6 || (dist > 140 && probe(want, 120) > -6)) {
    const l = Math.max(probe(d.yaw - 0.6, 110), probe(d.yaw - 0.6, 200)), rr = Math.max(probe(d.yaw + 0.6, 110), probe(d.yaw + 0.6, 200));
    want = d.yaw + (rr < l ? 0.9 : -0.9);
  }
  let err = want - d.yaw; err = Math.atan2(Math.sin(err), Math.cos(err));
  inp.rudder = clamp(err * 2.4, -1, 1);
  inp.throttle = r.skill * (Math.abs(err) > 1.3 ? 0.65 : 1);
  inp.brake = 0;
  inp.drift = Math.abs(err) > 0.8 && Math.abs(d.speed) > 9;
  inp.boost = (d.boosting && d.nitro > 0.05 && Math.abs(err) < 0.3) || (d.nitro > 0.55 && Math.abs(err) < 0.2 && dist > 160 && Math.random() < 0.01 + r.skill * 0.03);
}
function racePosition() {
  const prog = (next, d, fin) => {
    if (fin > 0) { return 1e7 - fin; }
    const m = RACE.marks[Math.min(next, RACE.marks.length - 1)];
    return next * 1e4 - Math.hypot(m[0] - d.x, m[1] - d.z);
  };
  const me = prog(RACE.next, RES.dyn, RACE.done ? RACE.t : 0);
  let pos = 1;
  RIVALS.forEach((r) => { if (r.active && prog(r.next, r.dyn, r.finishT) > me) { pos++; } });
  return pos;
}
function ghostPose(t) {
  const g = RACE.ghost;
  if (!g || g.length < 6) { return null; }
  const n = g.length / 3, f = t * 10, i = Math.min(Math.floor(f), n - 2), k = clamp(f - i, 0, 1);
  if (i < 0) { return null; }
  let dy = g[i * 3 + 5] - g[i * 3 + 2]; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
  return [lerp(g[i * 3], g[i * 3 + 3], k), lerp(g[i * 3 + 1], g[i * 3 + 4], k), g[i * 3 + 2] + dy * k];
}
const GHOST_M = M4.create(), GHOST_N = new Float32Array(9);
const SAVE = { best: {} };
S.matDefs = `
#define MAT_HULL   0.0
#define MAT_DECK   1.0
#define MAT_SPAR   2.0
#define MAT_SAIL   3.0
#define MAT_ROPE   4.0
#define MAT_METAL  5.0
#define MAT_TRIM   6.0
#define MAT_LAMP   7.0
#define MAT_BIRD   8.0
#define MAT_IRON   9.0
#define MAT_LEAF  10.0
#define MAT_STONE 11.0
#define MAT_ROOF  12.0
#define MAT_DOME  13.0
#define MAT_RED   14.0
`;
S.shipVert = `#version 300 es
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aUV;
layout(location = 3) in float aMat;
uniform mat4 uModel, uViewProj;
uniform mat3 uNormalMat;
out vec3 vWorld, vNormal;
out vec2 vUV;
out float vMat;
out vec3 vLocal;
uniform vec3 uCamPos;
` + S.egrilik + S.logDepth + `
void main(){
  vec4 w = uModel * vec4(aPos, 1.0);
  vWorld = w.xyz + uCamPos;
  vLocal = aPos;
  vNormal = normalize(uNormalMat * aNormal);
  vUV = aUV; vMat = aMat;
  gl_Position = uViewProj * vec4(egri(w.xyz), 1.0);
  logDepthOut(gl_Position);
}`;
S.shipFrag = `#version 300 es
uniform vec3 uCamPos, uSunDir, uSunColor, uMoonDir, uMoonColor;
uniform float uMoonIntensity, uLamp, uFlash, uRain, uObjA, uDeckCam, uFrame, uTime, uWet, uGhost, uGhostI;
uniform vec3 uSailTint, uTrimTint;
uniform samplerCube uSky;
uniform sampler2D uDispW0, uDispW1;
uniform vec2 uWaterL;
uniform float uSkyMips, uShadowTexel, uSunIntensity;
in vec3 vWorld, vNormal, vLocal;
in vec2 vUV;
in float vMat;
out vec4 fragColor;
` + S.matDefs + S.skyCommonDeniz + S.havaPerspektifi + S.bulutOrtak + YAKIN_GOLGE_GLSL + S.gemiKara + S.causticGLSL + `
vec3 envBRDFApprox(vec3 F0, float rough, float NoV){
  const vec4 c0 = vec4(-1.0, -0.0275, -0.572, 0.022);
  const vec4 c1 = vec4(1.0, 0.0425, 1.04, -0.04);
  vec4 r = rough * c0 + c1;
  float a004 = min(r.x * r.x, exp2(-9.28 * NoV)) * r.x + r.y;
  vec2 AB = vec2(-1.04, 1.04) * a004 + r.zw;
  return F0 * AB.x + AB.y;
}
float D_GGX(float NoH, float a){ float a2 = a * a; float d = NoH * NoH * (a2 - 1.0) + 1.0; return a2 / (PI * d * d); }
float V_Smith(float NoV, float NoL, float a){
  float a2 = a * a;
  return 0.5 / max(NoL * sqrt(NoV * NoV * (1.0 - a2) + a2) + NoV * sqrt(NoL * NoL * (1.0 - a2) + a2), 1e-5);
}
float shadowAt(vec3 world, float NoL){ return csm(world - uCamPos, NoL); }
void wood(vec3 p, vec2 uv, float plankAxis, out vec3 albedo, out float rough, out vec3 nPerturb){
  vec2 gp = (plankAxis > 0.5) ? vec2(p.z * 2.2, p.x * 26.0) : vec2(p.x * 2.2, p.z * 26.0);
  float grain = fbm(gp, 4);
  float fine = fbm(gp * vec2(3.0, 1.4) + 7.3, 3);
  float rings = fract((plankAxis > 0.5 ? p.x : p.z) * 3.1 + grain * 2.2);
  vec3 dark = vec3(0.108, 0.070, 0.043);
  vec3 light = vec3(0.246, 0.170, 0.104);
  albedo = mix(dark, light, sat(rings * 0.55 + grain * 0.65));
  albedo = mix(albedo, vec3(0.30, 0.27, 0.235), sat(fine - 0.45) * 0.5);
  rough = clamp(0.62 + (grain - 0.5) * 0.34 + fine * 0.12, 0.30, 0.96);
  float seamCoord = (plankAxis > 0.5) ? p.y * 3.4 : p.y * 3.0;
  float seam = smoothstep(0.055, 0.0, abs(fract(seamCoord) - 0.5) - 0.44);
  albedo *= 1.0 - seam * 0.55;
  rough = mix(rough, 0.95, seam);
  nPerturb = vec3((grain - 0.5) * 0.35, 0.0, (fine - 0.5) * 0.35);
}
void main(){
  vec3 N = normalize(vNormal);
  vec3 V = normalize(uCamPos - vWorld);
  bool sail = vMat > MAT_SAIL - 0.5 && vMat < MAT_SAIL + 0.5;
  if (uGhost > 0.5){
    float gf = 1.0 - abs(dot(N, V));
    fragColor = vec4(vec3(0.25, 0.85, 1.0) * (0.05 + 0.6 * gf * gf) * uGhostI, 1.0);
    return;
  }
  if (sail && uDeckCam > 0.5){
    float dc = distance(vWorld, uCamPos);
    float fade = (1.0 - smoothstep(5.0, 15.0, dc)) * 0.8;
    if (ign(gl_FragCoord.xy + vec2(uFrame * 5.588238, uFrame * 1.31)) < fade) discard;
  }
  if (!gl_FrontFacing) { N = -N; }
  vec3 albedo = vec3(0.5); float rough = 0.6, metal = 0.0, ao = 1.0;
  vec3 pert = vec3(0.0);
  vec3 emissive = vec3(0.0);
  float translucency = 0.0;
  if (vMat < MAT_DECK - 0.5) {
    wood(vLocal, vUV, 0.0, albedo, rough, pert); albedo *= 0.92;
  } else if (vMat < MAT_SPAR - 0.5) {
    wood(vLocal, vUV, 1.0, albedo, rough, pert);
    albedo = mix(albedo, vec3(0.33, 0.28, 0.21), 0.35);
    rough = clamp(rough + 0.08, 0.0, 1.0);
  } else if (vMat < MAT_SAIL - 0.5) {
    wood(vLocal * 1.6, vUV, 1.0, albedo, rough, pert); albedo *= 0.86;
  } else if (sail) {
    float weave = fbm(vUV * vec2(140.0, 96.0), 3);
    float panel = smoothstep(0.03, 0.0, abs(fract(vUV.x * 5.0) - 0.5) - 0.47);
    albedo = mix(vec3(0.66, 0.615, 0.545), vec3(0.50, 0.46, 0.40), weave * 0.7);
    albedo *= 1.0 - panel * 0.18;
    albedo = mix(albedo, vec3(0.42, 0.37, 0.31), sat(fbm(vUV * 6.0, 3) - 0.42) * 0.8);
    rough = 0.86; translucency = 0.55;
    albedo *= uSailTint;
  } else if (vMat < MAT_ROPE + 0.5) {
    float twist = fract(vUV.y * 60.0 + vUV.x * 3.0);
    albedo = mix(vec3(0.16, 0.13, 0.095), vec3(0.26, 0.21, 0.15), twist);
    rough = 0.92;
  } else if (vMat < MAT_METAL + 0.5) {
    albedo = vec3(0.72, 0.55, 0.26); metal = 1.0;
    rough = 0.32 + fbm(vLocal.xz * 40.0, 3) * 0.25;
  } else if (vMat < MAT_TRIM + 0.5) {
    albedo = vec3(0.115, 0.052, 0.042) * uTrimTint;
    rough = 0.44 + fbm(vLocal.xz * 18.0, 3) * 0.2;
  } else if (vMat < MAT_LAMP + 0.5) {
    /* LODOS: lantern glass, much brighter at night. */
    albedo = vec3(0.05, 0.04, 0.03); rough = 0.15;
    float flick = 0.86 + 0.14 * sin(vLocal.y * 3.0 + fbm(vec2(vLocal.x * 3.0, uSunIntensity), 2) * 6.0);
    emissive = vec3(1.0, 0.62, 0.26) * uLamp * flick;
  } else if (vMat < MAT_BIRD + 0.5) {
    /* LODOS: herring gull, white with black wingtips */
    albedo = abs(vLocal.x) > 0.72 ? vec3(0.06, 0.06, 0.065) : (abs(vLocal.x) > 0.2 ? vec3(0.52, 0.56, 0.60) : vec3(0.82, 0.84, 0.86));
    rough = 0.82; translucency = 0.25;
  } else if (vMat < MAT_IRON + 0.5) {
    albedo = vec3(0.045, 0.045, 0.05) + fbm(vLocal.xz * 30.0, 2) * 0.03; metal = 0.8; rough = 0.45;
  } else if (vMat < MAT_LEAF + 0.5) {
    float n = fbm(vLocal.xz * 2.3 + vLocal.y * 1.7, 3);
    albedo = mix(vec3(0.028, 0.048, 0.020), vec3(0.080, 0.092, 0.042), n);
    rough = 0.85; translucency = 0.35; ao = 0.65 + 0.35 * n;
  } else if (vMat < MAT_STONE + 0.5) {
    albedo = vec3(0.80, 0.79, 0.75) * (0.88 + 0.12 * fbm(vLocal.xy * 1.3 + vLocal.z, 3)); rough = 0.9;
  } else if (vMat < MAT_ROOF + 0.5) {
    albedo = vec3(0.42, 0.15, 0.075) * (0.8 + 0.25 * fbm(vLocal.xz * 3.0 + vLocal.y, 3)); rough = 0.8;
  } else if (vMat < MAT_DOME + 0.5) {
    albedo = vec3(0.04, 0.15, 0.42); rough = 0.45;
  } else {
    albedo = vec3(0.55, 0.06, 0.05); rough = 0.6;
  }
  N = normalize(N + pert * 0.28);
  float puddle = 0.0;
  if (vMat > MAT_DECK - 0.5 && vMat < MAT_DECK + 0.5 && N.y > 0.85 && uWet > 0.05){
    puddle = smoothstep(0.62, 0.72, fbm(vLocal.xz * 0.85, 3) + uWet * 0.42 - 0.18);
    if (puddle > 0.0 && uRain > 0.01){
      vec2 rp = vLocal.xz * 3.0;
      vec2 cell = floor(rp); vec2 f = fract(rp) - 0.5;
      float hh = hash12(cell);
      float ph = fract(uTime * 1.6 + hh);
      vec2 dv = f - (hash22(cell) - 0.5) * 0.2;
      float rl = length(dv);
      float ring = cos((rl - ph * 0.5) * 40.0) * (1.0 - ph) * step(0.3, hh) * (1.0 - smoothstep(0.26, 0.39, rl));
      N = normalize(N + vec3(dv.x, 0.0, dv.y) / max(rl, 1e-3) * ring * 0.12 * uRain * puddle);
    }
  }
  float waterY = texture(uDispW0, vWorld.xz / uWaterL.x).y + texture(uDispW1, vWorld.xz / uWaterL.y).y;
  float wet = smoothstep(waterY + 0.62, waterY - 0.18, vWorld.y);
  wet = max(wet, max(uRain * 0.7, uWet * 0.75) * (sail ? 0.0 : 1.0));
  if (!sail) {
    float weed = sat(fbm(vLocal.xz * 6.0 + vLocal.y * 3.0, 3) - 0.34) * smoothstep(waterY + 0.62, waterY - 0.18, vWorld.y);
    albedo = mix(albedo, albedo * 0.34, wet);
    albedo = mix(albedo, vec3(0.055, 0.075, 0.052), weed * 0.55);
    rough = mix(rough, 0.085, wet * 0.92);
    ao *= 1.0 - wet * 0.15;
  }
  rough = mix(rough, 0.04, puddle);
  albedo *= 1.0 - 0.55 * puddle;
  float NoV = max(dot(N, V), 1e-3);
  float NoL = max(dot(N, uSunDir), 0.0);
  float shadow = shadowAt(vWorld, NoL) * terrainShadow(vWorld + N * 0.3, uSunDir) * bulutGolge(vWorld - uCamPos, vWorld.y, uSunDir);
  vec3 F0 = mix(vec3(0.04), albedo, metal);
  F0 = mix(F0, vec3(0.021), wet * (sail ? 0.0 : 0.85));
  float a = max(rough * rough, 1e-3);
  vec3 H = normalize(uSunDir + V);
  vec3 F = F0 + (vec3(1.0) - F0) * pow(1.0 - max(dot(H, V), 0.0), 5.0);
  vec3 spec = F * D_GGX(max(dot(N, H), 0.0), a) * V_Smith(NoV, max(NoL, 1e-3), a);
  vec3 kd = (vec3(1.0) - F) * (1.0 - metal);
  vec3 sun = uSunColor * uSunIntensity * NoL * shadow;
  vec3 color = (kd * albedo * INV_PI + spec) * sun;
  if (uMoonIntensity > 1e-6){
    float NoLm = max(dot(N, uMoonDir), 0.0);
    vec3 Hm = normalize(uMoonDir + V);
    vec3 Fm = F0 + (vec3(1.0) - F0) * pow(1.0 - max(dot(Hm, V), 0.0), 5.0);
    vec3 specM = Fm * D_GGX(max(dot(N, Hm), 0.0), a) * V_Smith(NoV, max(NoLm, 1e-3), a);
    color += (kd * albedo * INV_PI + specM) * uMoonColor * uMoonIntensity * NoLm;
  }
  vec3 irr = textureLod(uSky, N, uSkyMips).rgb * 2.1;
  vec3 R = reflect(-V, N);
  vec3 pref = textureLod(uSky, R, rough * uSkyMips * 1.15).rgb;
  color += kd * albedo * irr * ao;
  color += pref * envBRDFApprox(F0, rough, NoV) * ao;
  if (translucency > 0.0){
    float bt = pow(sat(dot(V, -uSunDir)), 3.0);
    color += albedo * uSunColor * uSunIntensity * translucency * bt * sat(dot(-N, uSunDir)) * shadow * 1.4;
  }
  if (!sail && vWorld.y < waterY){
    color += albedo * uSunColor * uSunIntensity * max(uSunDir.y, 0.0) * caustic(vWorld.xz + vWorld.y * 0.3, uTime)
           * exp(-(waterY - vWorld.y) * 0.2) * 0.3 * shadow;
  }
  color += kd * albedo * vec3(0.70, 0.78, 1.0) * uFlash * 2.0;
  color = aerial(color, vWorld - uCamPos, vWorld.y);
  color += emissive;
  fragColor = vec4(color, uObjA);
}`;
S.sprayVert = `#version 300 es
layout(location = 0) in vec4 aP;
layout(location = 1) in float aA;
uniform mat4 uViewProj;
uniform float uPxScale;
out float vA;
out float vSeed;
` + S.egrilik + S.logDepth + `
void main(){
  gl_Position = uViewProj * vec4(egri(aP.xyz), 1.0);
  gl_PointSize = clamp(aP.w * uPxScale / max(gl_Position.w, 0.1), 1.0, 256.0);
  vA = aA;
  logDepthOut(gl_Position);
  vSeed = float(gl_VertexID);
}`;
S.sprayFrag = `#version 300 es
uniform vec3 uSunColor, uSunDir;
uniform float uSunIntensity, uSkyMips;
uniform samplerCube uSky;
in float vA;
in float vSeed;
out vec4 fragColor;
void main(){
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(q, q);
  if (r2 > 1.0) discard;
  float grain = 0.45 + 0.55 * hash12(floor(gl_PointCoord * 7.0) + vSeed * 1.37);
  float a = vA * (1.0 - r2) * grain;
  vec3 sky = textureLod(uSky, vec3(0.0, 1.0, 0.0), uSkyMips).rgb;
  vec3 col = vec3(0.92, 0.95, 0.97) * (uSunColor * uSunIntensity * (0.10 + 0.25 * max(uSunDir.y, 0.0)) + sky * 1.6);
  fragColor = vec4(col * a, a);
}`;
S.foamUpdFrag = `#version 300 es
uniform sampler2D uPrev;
uniform sampler2D uDeriv0, uDeriv1;
#if CASCADES > 2
uniform sampler2D uDeriv2;
#endif
#if CASCADES > 3
uniform sampler2D uDeriv3;
#endif
uniform vec4 uCascadeL;
uniform ivec4 uSnap;
uniform float uTs, uDt, uDecay, uThresh, uGain, uRes, uTime, uShipSpeed, uFFTN;
uniform vec2 uDrift;
uniform vec4 uShips[4];
uniform vec4 uShipK[4];
uniform int uShipCount;
uniform vec4 uSpill[8];
uniform vec4 uSpillP[8];
uniform int uSpillN;
out vec4 fragColor;
float jac(sampler2D t, float L, vec2 p){
  float lod = log2(max(uTs / (L / uFFTN), 1.0));
  return lod < 7.5 ? textureLod(t, p / L, lod).z - 1.0 : 0.0;
}
int wrapIdx(int i, int lo, int res){ int d = i - lo; return lo + d - res * int(floor(float(d) / float(res))); }
void main(){
  int RES = int(uRes + 0.5);
  ivec2 id = ivec2(gl_FragCoord.xy);
  ivec2 lo = uSnap.xy - ivec2(RES / 2);
  ivec2 g = ivec2(wrapIdx(id.x, lo.x, RES), wrapIdx(id.y, lo.y, RES));
  ivec2 plo = uSnap.zw - ivec2(RES / 2);
  bool inPrev = all(greaterThanEqual(g, plo)) && all(lessThan(g, plo + ivec2(RES)));
  vec2 p = (vec2(g) + 0.5) * uTs;
  float J = 1.0 + jac(uDeriv0, uCascadeL.x, p) + jac(uDeriv1, uCascadeL.y, p);
#if CASCADES > 2
  J += jac(uDeriv2, uCascadeL.z, p);
#endif
#if CASCADES > 3
  J += jac(uDeriv3, uCascadeL.w, p);
#endif
  vec4 prev = vec4(0.0);
  if (inPrev){
    vec2 back = (vec2(id) + 0.5 - uDrift * uDt / uTs) / uRes;
    prev = textureLod(uPrev, back, 0.0);
  }
  float inject = clamp((uThresh - J) * uGain, 0.0, 1.0);
  float grain = 0.45 + 0.55 * hash12(floor(p * 2.5) + floor(uTime * 6.0));
  for (int i = 0; i < 4; i++){
    if (i >= uShipCount) break;
    vec2 sf = uShips[i].zw;
    vec2 rel = (p - uShips[i].xy) / (uShipK[i].w > 0.0 ? uShipK[i].w : 1.0);
    float along = dot(rel, sf);
    float across = dot(rel, vec2(-sf.y, sf.x));
    float spd = uShipK[i].x;
    float astern = -along - 10.5;
    float trail = step(0.0, astern) * (1.0 - smoothstep(0.8, 2.6 + astern * 0.09, abs(across))) * (1.0 - smoothstep(2.0, 22.0 + spd * 1.5, astern));
    float hullW = (1.0 - smoothstep(2.9, 4.4, abs(across))) * (1.0 - smoothstep(8.5, 12.8, abs(along)));
    float sw = clamp(spd / 4.0, 0.0, 1.0);
    inject = max(inject, (trail * 0.32 + hullW * 0.3) * sw * grain);
  }
  /* a toppling storm crest leaves a raft of foam that drifts and ages */
  for (int i = 0; i < 8; i++){
    if (i >= uSpillN) break;
    vec2 dir = uSpill[i].zw;
    vec2 rel = p - uSpill[i].xy;
    float along = dot(rel, dir), across = dot(rel, vec2(-dir.y, dir.x));
    float len = uSpillP[i].x, life = uSpillP[i].y, Hs = uSpillP[i].z;
    float band = (1.0 - smoothstep(0.32 * len, 0.5 * len, abs(across))) * (1.0 - smoothstep(0.0, 1.5 + Hs * 1.6, abs(along - Hs * (0.4 + life))));
    inject = max(inject, band * smoothstep(0.3, 0.55, life) * (0.55 + 0.45 * grain));
  }
  float f = prev.r * exp(-uDt * uDecay);
  f = max(f, inject);
  f = min(f + inject * uDt, 1.6);
  float fresh = max(prev.g * exp(-uDt * 1.6), inject);
  fragColor = vec4(f, fresh, J, 1.0);
}`;
S.curlVert = `#version 300 es
layout(location = 0) in vec2 aBase;
layout(location = 1) in vec2 aN;
layout(location = 2) in vec2 aUV;
layout(location = 3) in float aSeed;
layout(location = 4) in float aEnd;
uniform mat4 uViewProj;
uniform float uMode, uTime, uShoreH, uShoreW, uContourD;
uniform vec2 uOff;
uniform vec4 uInst;
uniform vec4 uInstP;
uniform sampler2D uDispW0, uDispW1;
uniform vec2 uWaterL;
uniform vec3 uCamPos;
` + S.egrilik + S.logDepth + `
out vec3 vWorld;
out vec3 vN;
out float vU;
out float vLife;
out float vFade;
out vec2 vFoamUV;
out float vMode;
/* cross-section of a plunging breaker in (shoreward metres, height) at life t */
vec2 profile(float u, float H, float t, float tl){
  float lip = H * 1.15 * clamp(tl * 1.7, 0.0, 1.0);
  float k = smoothstep(0.32, 0.95, tl);
  H *= 1.0 - 0.85 * smoothstep(0.62, 1.0, t);
  vec2 P[7];
  P[0] = vec2(-7.0, -0.35);
  P[1] = vec2(-3.6, 0.30 * H);
  P[2] = vec2(-1.3, 0.82 * H);
  P[3] = vec2(0.0, H);
  P[4] = vec2(lip * 0.55, H * (1.04 - 0.2 * k));
  P[5] = vec2(lip * 0.98, H * (0.86 - 0.62 * k));
  P[6] = vec2(lip * 0.92, H * (0.50 - 0.62 * k));
  float f = clamp(u, 0.0, 1.0) * 6.0;
  int i = int(min(floor(f), 5.0));
  float w = f - float(i);
  vec2 a = P[max(i - 1, 0)], b = P[i], c = P[i + 1], d = P[min(i + 2, 6)];
  float w2 = w * w, w3 = w2 * w;
  return 0.5 * ((2.0 * b) + (-a + c) * w + (2.0 * a - 5.0 * b + 4.0 * c - d) * w2 + (-a + 3.0 * b - 3.0 * c + d) * w3);
}
void main(){
  float u = aUV.x, v = aUV.y;
  vec2 sdir, base;
  float H, t, baseY, fade, travel, peel = 0.0;
  if (uMode < 0.5){
    sdir = -aN; base = aBase - uOff;
    float ph = uShoreW * 33.3 * sqrt(uContourD / 9.81) + uShoreW * uTime;
    float tr = fract(ph / 6.2831853 + 0.12);
    t = tr / 0.6;
    /* the face is one line; the lip peels along it */
    peel = 0.5 + 0.35 * sin(v * 0.045 + aSeed * 6.0) + 0.15 * sin(v * 0.13 + aSeed * 3.0);
    H = uShoreH * (0.8 + 0.35 * (0.5 + 0.5 * sin(v * 0.021 + aSeed * 11.0)));
    baseY = 0.0;
    fade = t < 1.0 ? smoothstep(0.0, 0.08, t) * (1.0 - smoothstep(0.85, 1.0, t)) : 0.0;
    t = min(t, 1.0);
    /* the curl rides shoreward at the shallow-water celerity sqrt(g d) */
    travel = t * 0.6 * (6.2831853 / max(uShoreW, 0.2)) * sqrt(9.81 * uContourD) * 0.7 - 4.0;
  } else {
    sdir = uInstP.xy;
    /* a crescent crest line, not a ruler-straight one */
    base = uInst.xy + vec2(-sdir.y, sdir.x) * v * uInst.w - sdir * (1.0 - cos(v * 3.14159)) * uInst.w * 0.09;
    H = uInstP.z; t = uInstP.w;
    /* every column sits on the simulated swell under it */
    baseY = textureLod(uDispW0, base / uWaterL.x, 0.0).y + textureLod(uDispW1, base / uWaterL.y, 0.0).y - H * 0.5;
    fade = smoothstep(0.0, 0.08, t) * (1.0 - smoothstep(0.8, 1.0, t)) * (1.0 - smoothstep(0.32, 0.5, abs(v)));
    travel = 0.0;
  }
  fade *= aEnd;
  H *= mix(0.4, 1.0, aEnd);
  float tl = clamp(t * 1.3 - 0.3 * peel, 0.0, 1.0);
  vec2 p = profile(u, H, t, tl);
  vec2 tg = normalize(profile(u + 0.02, H, t, tl) - profile(u - 0.02, H, t, tl) + vec2(1e-5, 0.0));
  vec2 nP = vec2(-tg.y, tg.x);
  vec3 w = vec3(base.x + sdir.x * (p.x + travel), baseY + p.y, base.y + sdir.y * (p.x + travel));
  vWorld = w;
  vN = normalize(vec3(sdir.x * nP.x, nP.y, sdir.y * nP.x));
  vU = u; vLife = tl; vFade = fade; vMode = uMode;
  vFoamUV = vec2(v, u * 4.0);
  gl_Position = fade > 0.001 ? uViewProj * vec4(egri(w - uCamPos), 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
  if (fade > 0.001) { logDepthOut(gl_Position); }
}`;
S.curlFrag = `#version 300 es
uniform vec3 uCamPos, uSunDir, uSunColor;
uniform float uSunIntensity, uSkyMips, uTime;
uniform samplerCube uSky;
uniform sampler2D uFoamTex;
in vec3 vWorld;
in vec3 vN;
in float vU;
in float vLife;
in float vFade;
in vec2 vFoamUV;
in float vMode;
out vec4 fragColor;
float fresnelW(float c){ float x = 1.0 - clamp(c, 0.0, 1.0); float x2 = x * x; return 0.02 + 0.98 * x2 * x2 * x; }
void main(){
  if (vFade <= 0.003) discard;
  vec3 V = normalize(uCamPos - vWorld);
  vec3 N = normalize(vN);
  if (dot(N, V) < 0.0) { N = -N; }
  float F = fresnelW(dot(N, V));
  vec3 sunE = uSunColor * uSunIntensity;
  vec3 skyUp = textureLod(uSky, vec3(0.0, 1.0, 0.0), uSkyMips).rgb;
  vec3 R = reflect(-V, N);
  vec3 refl = textureLod(uSky, normalize(vec3(R.x, abs(R.y), R.z)), 2.0).rgb;
  /* thin water: turquoise body, the lip glows when the sun is behind it */
  vec3 body = vec3(0.012, 0.11, 0.095) * (skyUp * 1.8 + sunE * max(uSunDir.y, 0.0) * 0.6);
  float thin = smoothstep(0.35, 0.9, vU);
  body += vec3(0.04, 0.2, 0.15) * sunE * pow(max(dot(-V, uSunDir), 0.0), 3.0) * 0.12 * thin;
  vec3 col = body * (1.0 - F) + refl * F + sunE * pow(max(dot(R, uSunDir), 0.0), 300.0) * 2.0 * F;
  float fn = texture(uFoamTex, vFoamUV * vec2(0.09, 0.35) + vec2(0.0, -uTime * 0.25)).r;
  float foam = smoothstep(0.45, 0.85, vU) * smoothstep(0.15, 0.6, vLife) + smoothstep(0.55, 1.0, vLife);
  foam = clamp(foam * (0.55 + 0.6 * fn), 0.0, 1.0);
  /* open-sea spilling breaker: whitewater tumbling down the front face */
  if (vMode > 0.5) { float fn2 = texture(uFoamTex, vFoamUV * vec2(0.21, 0.6) + vec2(uTime * 0.05, -uTime * 0.6)).g;
    foam = max(foam, smoothstep(0.28, 0.62, vU) * smoothstep(0.05, 0.3, vLife) * (0.55 + 0.7 * fn2)); foam = clamp(foam, 0.0, 1.0); }
  vec3 foamCol = vec3(0.85, 0.9, 0.93) * (skyUp * (vMode > 0.5 ? 1.75 : 1.4) + sunE * max(dot(N, uSunDir), 0.0) * (vMode > 0.5 ? 0.16 : 0.25)
               + sunE * max(uSunDir.y, 0.0) * (vMode > 0.5 ? 0.06 : 0.0));
  col = mix(col, foamCol, foam);
  float a = vFade * mix(vMode > 0.5 ? 0.35 : 0.82, 0.96, smoothstep(0.35, 0.6, vU)) * smoothstep(0.0, 0.1, vU);
  a = max(a, foam * vFade);
  fragColor = vec4(col * a, a);
}`;
