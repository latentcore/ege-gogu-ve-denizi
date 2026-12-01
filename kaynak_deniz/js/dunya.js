/* ============================ DÜNYA ============================
   Gerçek Ege: Copernicus DEM (30 m) oyun ızgarasına (6144², 26,67 m) taşındı, pistler OSM'den
   düzlendi, deniz tabanı kıyıya uzaklıktan türetildi. Oyun koordinatı: x doğu, y yukarı, z kuzey
   (metre). Merkez 38.225 K, 26.7 D. Aynı Catmull-Rom yüzeyi GPU'da da kullanılır, böylece
   tekerlekler görünen yere değer. */
const DUNYA = {
  HALF: 81920, N: 6144, CS: 163840 / 6144, R: 6371000, LAT0: 38.225, LON0: 26.7,
  h: null, pistler: [], meydanlar: [], ortu: null, ortuN: 4096, hazir: false,
};
function ll2oyun(lat, lon) {
  const D = Math.PI / 180;
  return [(lon - DUNYA.LON0) * DUNYA.R * D * Math.cos(lat * D), (lat - DUNYA.LAT0) * DUNYA.R * D];
}
function oyun2ll(x, z) {
  const D = Math.PI / 180;
  const lat = DUNYA.LAT0 + z / (DUNYA.R * D);
  return [lat, DUNYA.LON0 + x / (DUNYA.R * D * Math.cos(lat * D))];
}
function hRaw(i, j) {
  const N = DUNYA.N;
  i = i < 0 ? 0 : (i >= N ? N - 1 : i);
  j = j < 0 ? 0 : (j >= N ? N - 1 : j);
  return DUNYA.h[j * N + i] * 0.05 - 50;
}
function crw(t) { // Catmull-Rom weights
  const t2 = t * t, t3 = t2 * t;
  return [-0.5 * t3 + t2 - 0.5 * t, 1.5 * t3 - 2.5 * t2 + 1, -1.5 * t3 + 2 * t2 + 0.5 * t, 0.5 * t3 - 0.5 * t2];
}
/* terrain height at world (x, z); identical maths in the terrain vertex shader */
function yerY(x, z) {
  if (!DUNYA.h) { return 0; }
  if (x < -DUNYA.HALF || x > DUNYA.HALF || z < -DUNYA.HALF || z > DUNYA.HALF) { return -50; }   // harita dışı: açık Ege denizi
  const fx = (x + DUNYA.HALF) / DUNYA.CS - 0.5, fz = (DUNYA.HALF - z) / DUNYA.CS - 0.5;
  const ix = Math.floor(fx), iz = Math.floor(fz);
  const wx = crw(fx - ix), wz = crw(fz - iz);
  let s = 0;
  for (let b = 0; b < 4; b++) {
    let r = 0;
    for (let a = 0; a < 4; a++) { r += wx[a] * hRaw(ix - 1 + a, iz - 1 + b); }
    s += wz[b] * r;
  }
  return s;
}
function yerNormal(x, z, out) {
  const e = 2.0;
  const dx = (yerY(x + e, z) - yerY(x - e, z)) / (2 * e), dz = (yerY(x, z + e) - yerY(x, z - e)) / (2 * e);
  const l = Math.hypot(dx, 1, dz);
  out[0] = -dx / l; out[1] = 1 / l; out[2] = -dz / l;
  return out;
}
/* land cover at a point: [tree, green, built, bare] 0..1 */
function ortuAt(x, z) {
  const o = DUNYA.ortu;
  if (!o) { return [0, 0.5, 0, 0.5]; }
  const n = DUNYA.ortuN, i = Math.floor((x + DUNYA.HALF) / 40), j = Math.floor((DUNYA.HALF - z) / 40);
  if (i < 0 || j < 0 || i >= n || j >= n) { return [0, 0, 0, 0]; }
  const k = (j * n + i) * 4;
  return [o[k] / 255, o[k + 1] / 255, o[k + 2] / 255, o[k + 3] / 255];
}
/* runway / taxiway hit test (oriented rectangles) */
function pistIcinde(x, z, pad) {
  const L = DUNYA.pistler;
  for (let i = 0; i < L.length; i++) {
    const p = L[i];
    const dx = x - p.cx, dz = z - p.cz;
    const a = dx * p.ux + dz * p.uz, b = -dx * p.uz + dz * p.ux;
    if (Math.abs(a) <= p.len / 2 + (pad || 0) && Math.abs(b) <= p.wid / 2 + (pad || 0)) { return p; }
  }
  return null;
}
function yuzeyAt(x, z) {
  if (pistIcinde(x, z, 0)) { return 'asfalt'; }
  if (yerY(x, z) < 0.15) { return 'su'; }
  const o = ortuAt(x, z);
  if (o[2] > 0.6) { return 'beton'; }
  if (o[3] > 0.5) { return 'toprak'; }
  return 'cim';
}
/* FDM environment (NED <-> game: n = z, e = x, d = -y) */
const DENIZ_SU = { f: (x, z, y) => 0 };   // gerçek dalga yüksekliği (deniz_dunya.js kurar)
const DUNYA_ENV = {
  // the runway surface is drawn 0.12 m above the flattened terrain: the wheels must roll on it, not sink into it
  groundH: (n, e) => { const yy = yerY(e, n); if (pistIcinde(e, n, -2)) { return Math.max(yy, 0) + 0.12; } return yy < 0.15 ? Math.max(yy, DENIZ_SU.f(e, n, yy)) : yy; },
  suY: (n, e) => DENIZ_SU.f(e, n, yerY(e, n)),
  groundN: (n, e, out) => {
    if (yerY(e, n) <= 0) { out[0] = 0; out[1] = 0; out[2] = -1; return out; }
    const g = yerNormal(e, n, [0, 0, 0]); out[0] = g[2]; out[1] = g[0]; out[2] = -g[1]; return out;
  },
  wind: (n, e, h, t, out) => HAVA.ruzgarNED(n, e, h, t, out),
  surface: (n, e) => yuzeyAt(e, n),
  dT: 0, qnh: 101325,
};
