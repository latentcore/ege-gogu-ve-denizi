/* İKİZ TESTİ: Lodos v10'dan yamasız çekilen asıllar (lodos_asil.js) ile birleşik oyundaki kopyalar (js/lodos_deniz.js)
   ayrı iki ortamda, aynı girdilerle çalıştırılır; çıktılar bit bit (JSON metni) karşılaştırılır.
   Kapsam: kaldırma alanı (BuoyancyField), kalyon fiziği (ShipDynamics, nitro ve sınırsız hız dahil), Verlet yelken,
   kalyon geometrisi, şamandıra ve martı geometrisi, kıyı kırılması (surfJS), madalya süreleri, sayı biçimi.
   node ikiz_test.js */
const fs = require('fs'), vm = require('vm'), path = require('path');
const K = path.join(__dirname, '..');
const kutuphane = fs.readFileSync(path.join(K, '..', 'kaynak', 'js', 'lodos_kutuphane.js'), 'utf8');
function ortam(dosya) {
  const ctx = { navigator: {}, console: console, Math: Math, Float32Array, Float64Array, Int32Array, Uint32Array, Uint16Array, Uint8Array, Array, Object, JSON, isFinite, Number };
  vm.createContext(ctx);
  const ek = `
const state = { windSpeed: 9, bearing: 45, fetchKm: 120, swellHs: 1, swellLength: 110, swellBearing: 70, swellSpread: 48, amp: 1, chop: 1.2, time: 0, sails: true, sound: false, sea: { force: 5, hs: 1.4, tp: 6, whitecap: 0.05 } };
const cam = { pos: [0, 8, 30], view: new Float32Array(16), mode: 0, under: false, yaw: 0, pitch: 0.1, lastDrag: 0 };
const RES = {}; const SETTINGS = { volume: 1, sfx: 1, rumble: true, shake: true }; const MENU = { open: false };
const FX = { rain: 0, wet: 0, flash: 0 }; let frameIndex = 0;
function toast() {} function padBurst() {} function saveAll() {} function openMenu() {} function worldShift(dx, dz) { WORLD.ox += dx; WORLD.oz += dz; }
function islandH() { return -46; } function nearIslands() { return false; } function shoreLevel() { return 0; } function kursBasinaKoy(d) { d.x = 0; d.z = 0; }
const COURSES = [{ id: 'k', name: 'k', diff: 0, marks: [[620, 760], [1320, 300], [1250, -520]] }]; function courseMarks(c) { return c.marks.map((m) => m.slice()); }
S.egrilik = ''; S.logDepth = ''; S.skyCommonDeniz = ''; S.havaPerspektifi = ''; S.bulutOrtak = ''; S.gemiKara = ''; const YAKIN_GOLGE_GLSL = '';
`;
  vm.runInContext(kutuphane + '\n' + ek + '\n' + fs.readFileSync(dosya, 'utf8') + '\n' + SURUCU, ctx, { filename: dosya });
  return ctx.SONUC;
}
const SURUCU = `
var SONUC = (function () {
  const out = {};
  // kaldırma alanı
  const rnd = mulberry32(42), N = 64, h0 = new Float32Array(N * N * 4);
  for (let i = 0; i < h0.length; i++) { h0[i] = (rnd() - 0.5) * 0.08; }
  const bf = new BuoyancyField(64);
  bf.adopt(h0, N, 600, 1.0); bf.chop = 1.2;
  out.buoy = [];
  for (const t of [0, 3.3, 17.25]) { bf.update(t); for (let k = 0; k < 40; k++) { out.buoy.push(bf.heightAt(k * 37.1 - 600, k * 13.7 + 50), bf.heightRaw(k * 11.3, -k * 7.9)); } }
  // kalyon fiziği (RES.dyn = gemi: nitroda sınırsız hız ve dünya kayması da çalışır)
  const d = new ShipDynamics(); RES.dyn = d;
  const inp = { rudder: 0, throttle: 1, brake: 0, boost: false, drift: false, trim: 0.5 };
  out.gemi = [];
  for (let i = 0; i < 2400; i++) {
    inp.rudder = Math.sin(i * 0.01); inp.drift = (i % 700) > 500; inp.boost = (i > 1800 && i < 2100); inp.brake = (i > 2200) ? 1 : 0;
    d.update(1 / 60, bf, i / 60, 0.7, 9, inp);
    if (i % 100 === 0) { out.gemi.push([d.x, d.z, d.y, d.yaw, d.roll, d.pitch, d.speed, d.nitro, d.heel]); }
  }
  out.dunya = [WORLD.ox, WORLD.oz, HYPER.hold];
  // yelken bezi
  const yard = { y: 12, half: 6, z: 0, drop: 5 };
  const s = new Sail(yard, 15, 12);
  for (let i = 0; i < 300; i++) { s.step(1 / 60, [0.6, 0, 0.8], 9, i / 60); }
  out.yelken = Array.from(s.pos).concat(Array.from(s.normals));
  // geometri
  const g = buildGalleon();
  out.kalyon = [g.tris, Array.from(g.pos).reduce((a, b) => a + b, 0), Array.from(g.idx).reduce((a, b) => a + b, 0), Array.from(g.mat).reduce((a, b) => a + b, 0), g.yards.length];
  const b = buildBuoy(); out.samandira = [b.tris, Array.from(b.pos).reduce((a, x) => a + x, 0)];
  const gp = buildGullParts(); out.marti = [gp.body.tris, gp.wr.tris, Array.from(gp.wl.pos).reduce((a, x) => a + x, 0)];
  // kıyı kırılması, madalya, biçim
  out.surf = []; for (let k = 0; k < 60; k++) { out.surf.push(surfJS(-1.5 + k * 0.3, k * 0.7)); }
  const mk = [[620, 760], [1320, 300], [1250, -520], [700, -820]];
  out.madalya = medalTimes(mk); out.uzunluk = courseLength(mk);
  out.bicim = [fmtBig(1234.5, 1), fmtBig(5.5e12, 1), fmtBig(3e40, 0), lightText(1e9), fmtClockT(83.4)];
  return JSON.stringify(out);
})();
`;
const a = ortam(path.join(K, 'test', 'lodos_asil.js'));
const b = ortam(path.join(K, 'js', 'lodos_deniz.js'));
const ja = JSON.parse(a), jb = JSON.parse(b);
let ok = true;
for (const k of Object.keys(ja)) {
  const esit = JSON.stringify(ja[k]) === JSON.stringify(jb[k]);
  ok = ok && esit;
  console.log((esit ? 'AYNI  ' : 'FARKLI') + '  ' + k + '  (' + JSON.stringify(ja[k]).length + ' karakter)');
}
console.log('gemi son durum: x ' + ja.gemi[ja.gemi.length - 1][0].toExponential(3) + ' m, hız ' + ja.gemi[ja.gemi.length - 1][6].toExponential(3) + ' m/s, dünya kayması ' + ja.dunya.map((v) => v.toExponential(2)).join(', '));
console.log(ok ? 'IKIZ TESTI GECTI: Lodos asılları ile birleşik kopyalar bit bit aynı' : 'IKIZ TESTI KALDI');
process.exitCode = ok ? 0 : 1;
