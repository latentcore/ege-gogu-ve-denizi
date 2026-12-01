/* ======================= LODOS ÇEKİRDEĞİNİN EGE BAĞLANTILARI (çekirdekten önce) =======================
   Lodos kodu kendi adlarıyla (SETTINGS, MENU, FX, islandH, COURSES...) çalışır; bu dosya o adları Ege'deki
   karşılıklarına bağlar. Kurgu adaların yerini gerçek Ege alır: islandH(x, z) = yerY(x, z) (Copernicus DEM ve
   kıyıdan türetilmiş deniz tabanı). Parkurlar gerçek koordinatlardadır; araclar/kurs_sec.py ile şamandıraların
   derin suda (<= -7 m) ve rotaların karaya değmediği (rota boyunca <= -3 m) sınandı. */
const LD_AYAR = { efekt: 1.0, yakinlik: 1.0 };
const SETTINGS = {
  get volume() { return (SES.on ? SES.hacim : 0) * LD_AYAR.yakinlik; },
  get sfx() { return LD_AYAR.efekt; },
  rumble: true, shake: true, units: 'kn', invertY: false,
};
const MENU = { open: false };
const FX = { get rain() { return HAVA.yagmur; }, get wet() { return HAVA.islak; }, get flash() { return HAVA.flash; } };
function toast(m) { mesaj(m, 3); }
function padBurst(s, w, ms) { GIRDI.titresim(s, w, ms); }
function saveAll() {
  try { localStorage.setItem('egegogu.deniz.v1', JSON.stringify({ best: SAVE.best, course: GAME.course, rivals: GAME.rivals, ghostOn: GAME.ghostOn })); } catch (e) {}
}
function saveLoad() {
  try {
    const s = JSON.parse(localStorage.getItem('egegogu.deniz.v1') || 'null');
    if (!s) { return; }
    SAVE.best = s.best || {};
    GAME.course = clamp(s.course | 0, 0, COURSES.length - 1); GAME.rivals = s.rivals !== false; GAME.ghostOn = s.ghostOn !== false;
  } catch (e) {}
}
function openMenu() { kalyonSonuc(); }
function islandH(x, z) { return (WORLD.ox || WORLD.oz) ? -50 : yerY(x, z); }   // köken kaymışsa açık denizdeyiz (harita dışı)
/* «bir adaya yakın mı»: Lodos ada merkezine uzaklığa bakıyordu; burada arazinin min/max piramidinde, yarıçap
   ölçeğindeki düğümde ve komşularında -6 m'den sığ nokta var mı diye bakılır (gerçek kıyı). */
function nearIslands(x, z, margin) {
  const mm = ARAZI.minmax;
  if (!mm || WORLD.ox || WORLD.oz) { return false; }
  const H = DUNYA.HALF;
  if (x < -H - margin || x > H + margin || z < -H - margin || z > H + margin) { return false; }
  let lod = 0;
  while (lod < mm.length - 1 && 80 * Math.pow(2, lod) < margin) { lod++; }
  const s = 80 * Math.pow(2, lod), L = mm[lod], n = L[2];
  const ix = Math.floor((x + H) / s), iz = Math.floor((H - z) / s);
  for (let j = iz - 1; j <= iz + 1; j++) {
    for (let i = ix - 1; i <= ix + 1; i++) {
      if (i < 0 || j < 0 || i >= n || j >= n) { continue; }
      if (L[1][j * n + i] > -6) { return true; }
    }
  }
  return false;
}
/* Lodos shoreLevel: kameranın kıyıya yakınlığı (kıyı sesi). Ada listesi yerine çevrede sığ su aranır. */
function shoreLevel() {
  if (!nearIslands(cam.pos[0], cam.pos[2], 420) || cam.pos[1] > 300) { return 0; }
  let f = 0;
  for (let k = 0; k < 12; k++) {
    const a = k / 12 * TAU;
    for (const r of [40, 140, 300]) {
      const h = yerY(cam.pos[0] + Math.cos(a) * r, cam.pos[2] + Math.sin(a) * r);
      if (h > -1.5) { f = Math.max(f, 1 - smoothstep(30, 420, r)); }
    }
  }
  return f * (1 - smoothstep(40, 300, cam.pos[1]));
}
const COURSES = [
  { id: 'korfez', name: 'İzmir Körfezi Kupası', diff: 0, basLL: [38.432, 27.070],
    ll: [[38.445, 27.085], [38.450, 27.060], [38.440, 27.040], [38.428, 27.050], [38.432, 27.075]], marks: [], bas: [0, 0] },
  { id: 'urla', name: 'Urla Adaları Slalomu', diff: 1, basLL: [38.425, 26.800],
    ll: [[38.440, 26.790], [38.460, 26.775], [38.455, 26.745], [38.438, 26.748], [38.428, 26.785]], marks: [], bas: [0, 0] },
  { id: 'cesme', name: 'Çeşme Fener Koşusu', diff: 2, basLL: [38.380, 26.290],
    ll: [[38.400, 26.320], [38.395, 26.345], [38.372, 26.352], [38.365, 26.335], [38.378, 26.318], [38.385, 26.298]], marks: [], bas: [0, 0] },
];
function courseMarks(c) { return c.marks.map((m) => [m[0] - WORLD.ox, m[1] - WORLD.oz]); }
function kursBasinaKoy(d) {
  const c = COURSES[GAME.course];
  d.x = c.bas[0] - WORLD.ox; d.z = c.bas[1] - WORLD.oz; d.vx = 0; d.vz = 0; d.yawRate = 0;
  d.y = (RES.buoy ? RES.buoy.heightAt(d.x, d.z) : 0) + 0.25; d.vy = 0;
}
/* Lodos'ta dünya her 600 m'de kayıyordu (yüzen köken). Ege kameraya göre çizdiği için harita içinde kayma
   gerekmez; köken yalnız sınırsız hızda harita dışına çıkınca kayar. Kaydırma Lodos'unkiyle aynı nesneleri taşır. */
function worldShift(dx, dz) {
  if (!dx && !dz) { return; }
  WORLD.ox += dx; WORLD.oz += dz;
  RACE.marks.forEach((m) => { m[0] -= dx; m[1] -= dz; });
  RIVALS.forEach((r) => { r.dyn.x -= dx; r.dyn.z -= dz; });
  for (let i = 0; i < SPRAY.n; i++) { SPRAY.pos[i * 3] -= dx; SPRAY.pos[i * 3 + 2] -= dz; }
  SPILL.list.forEach((s) => { s.x -= dx; s.z -= dz; });
  RES.foamFirst = true;
  SHIP_U.prev = [];
  if (RES.screen) { RES.screen.taaReset = 1; }
}
/* kara gölgesi: Lodos adaların yükseklik haritasında ışın yürütüyordu; Ege'de aynı iş arazi gölgesi olarak
   pişirilmiş durumda (ARAZI.golge), gemi gölgelendiricisi oradan okur. */
S.gemiKara = `
uniform sampler2D uGolgeA;
uniform float uHALF;
float terrainShadow(vec3 p, vec3 L){
  vec2 uv = vec2(p.x + uHALF, uHALF - p.z) / (2.0 * uHALF);
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return 1.0;
  return texture(uGolgeA, uv).r;
}
`;
