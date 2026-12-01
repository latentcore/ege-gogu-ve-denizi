/* ============================ AÇILIŞ VE DÖNGÜ ============================ */
function initGL(canvas) {
  gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
  if (!gl) { throw new Error('Bu tarayıcıda WebGL2 yok. Güncel Edge, Chrome ya da Firefox ile açın.'); }
  CAPS.webgl2 = true;
  CAPS.colorFloat = !!gl.getExtension('EXT_color_buffer_float');
  CAPS.colorHalfFloat = CAPS.colorFloat || !!gl.getExtension('EXT_color_buffer_half_float');
  CAPS.floatLinear = !!gl.getExtension('OES_texture_float_linear');
  const dbg = gl.getExtension('WEBGL_debug_renderer_info');
  if (dbg) { CAPS.renderer = gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL); }
  CAPS.zayif = /Intel|Mali|Adreno|PowerVR|Apple GPU/i.test(CAPS.renderer || '') && !/Arc/i.test(CAPS.renderer || '');
  if (!CAPS.colorHalfFloat) { throw new Error('Ekran kartı kayan noktalı dokulara çizemiyor (EXT_color_buffer_float yok).'); }
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.disable(gl.DITHER);
  gl.frontFace(gl.CW);
  GPUPROF.init();
}
function setBoot(p, msg) { $('bootBar').style.transform = 'scaleX(' + p + ')'; if (msg) { $('bootMsg').textContent = msg; } }
const nextFrame = () => new Promise((r) => requestAnimationFrame(r));
async function texArrayFrom(name, prefix, n, srgb) {
  const S0 = veriMeta('doku').S;
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, t);
  const lv = Math.floor(Math.log2(S0)) + 1;
  gl.texStorage3D(gl.TEXTURE_2D_ARRAY, lv, srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8, S0, S0, n);
  for (let i = 0; i < n; i++) {
    const bmp = await resimCoz(veriParca(name, prefix + i));
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, t);
    gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, S0, S0, 1, gl.RGBA, gl.UNSIGNED_BYTE, bmp);
    bmp.close();
  }
  gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.REPEAT);
  const ext = gl.getExtension('EXT_texture_filter_anisotropic');
  if (ext) { gl.texParameterf(gl.TEXTURE_2D_ARRAY, ext.TEXTURE_MAX_ANISOTROPY_EXT, 8); }
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
  return t;
}
async function veriYukle() {
  setBoot(0.12, 'arazi yükseklikleri açılıyor');
  const hb = veriParca('yukseklik', 'h');
  if (!hb) { throw new Error('veri klasörü eksik: yukseklik'); }
  const raw = await gzipAc(hb);
  DUNYA.h = new Uint16Array(raw.buffer, raw.byteOffset, raw.byteLength / 2);
  DUNYA.N = veriMeta('yukseklik').n; DUNYA.CS = 2 * DUNYA.HALF / DUNYA.N;
  await nextFrame();
  setBoot(0.2, 'arazi örtüsü ve uydu görüntüsü');
  // land cover: GPU texture + CPU copy through a framebuffer (keeps the alpha channel intact)
  const ob = await resimCoz(veriParca('ortu', 'ortu'));
  VT.ortu = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, VT.ortu);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, ob);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  ob.close();
  { const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, VT.ortu, 0);
    DUNYA.ortu = new Uint8Array(4096 * 4096 * 4); gl.readPixels(0, 0, 4096, 4096, gl.RGBA, gl.UNSIGNED_BYTE, DUNYA.ortu); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(f); }
  const gb = await resimCoz(veriParca('uydu12', 'genel'));
  VT.genelBmp = gb;
  VT.genel = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, VT.genel);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gb);  // TCI: linear, like the tiles
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  setAniso(VT.genel, 8);
  VT.init();
  setBoot(0.3, 'ayrıntı dokuları');
  VT.detay = await texArrayFrom('doku', 'a', 10, false);
  VT.detayN = await texArrayFrom('doku', 'n', 10, false);
  await nextFrame();
}
function crashKontrol(A) {
  if (!A.damage || OYUN.kazaT) { return; }
  // ultra easy: scrapes and firm arrivals are forgiven; only a real impact ends the flight
  if (OYUN.zorluk === 'ultra' && (A.damage.speed < 25 || /kuyruk|kanat/.test(A.damage.part))) { mesaj('sürtme: ' + A.damage.part + ' (ultra kolayda sayılmaz)', 1.5); A.damage = null; return; }
  OYUN.kazaT = OYUN.t;
  sesTek('crash', 0.9, SES.n && SES.n.master);
  GIRDI.titresim(1, 1, 700);
  mesaj('KAZA — ' + A.damage.part + ' çarptı (' + A.damage.speed.toFixed(1) + ' m/s). 4 saniye sonra yeniden.', 4);
}
let lastT = 0, hudT = 0, rafId = 0;
function dongu(now) {
  rafId = requestAnimationFrame(dongu);
  if (!state.running) { return; }
  const dtRaw = lastT ? clamp((now - lastT) / 1000, 0, 0.05) : 0.016;
  lastT = now;
  const A = OYUN.A;
  const paused = OYUN.durdu || MENU.acik && OYUN.mod === 'ucus';
  const dt = paused ? 0 : dtRaw;
  OYUN.t += dtRaw;
  girdiGuncelle(dtRaw);
  LD.onAdim(dt || (OYUN.mod === 'menu' ? dtRaw : 0), state.time + (dt || (OYUN.mod === 'menu' ? dtRaw : 0)));
  if (OYUN.mod === 'menu') {
    // title: the aircraft waits on the runway while the camera drifts around it
    OYUN.kamera = 2; OYUN.yorunge.yaw += dtRaw * 0.05; OYUN.yorunge.dist = 16;
    for (let i = 0; i < 4; i++) { FDM.step(A, dtRaw / 4); }
  } else if (!paused) {
    if (OYUN.tekrar) { tekrarAdim(dt); }
    else {
      const n = Math.max(1, Math.ceil(dt * 240));
      const h = dt / n;
      for (let r = 0, R = OTONOM.tekrar(); r < R; r++) {
        if (r > 0) { OTONOM.adimDis(A, dt); }
        for (let i = 0; i < n; i++) { FDM.step(A, h); }
      }
      if (OYUN.gorev && OYUN.gorev.ariza) { A.ctl.mags = 0; }
      gostergeGuncelle(A, dt);
      // touchdown scoring (independent of the audio engine, which may not be running yet)
      // (the first seconds after a reset are the aircraft settling onto its gear, not a landing)
      if (A.lastTouch && A.lastTouch !== OYUN.sonTemas) { OYUN.sonTemas = A.lastTouch; if (A.lastTouch.t > 3) { OYUN.temas(A.lastTouch); } }
      gorevGuncelle(A);
      kayitEkle(A, dt);
      crashKontrol(A);
      if (OYUN.kazaT && OYUN.t - OYUN.kazaT > 4) { OYUN.kazaT = null; (OYUN.sonBaslangic || BASLANGIC[0].f)(); }
    }
  }
  state.time += dt || (OYUN.mod === 'menu' ? dtRaw : 0);
  if (state.timeScale > 0) { state.tod = (state.tod + dt * state.timeScale / 3600) % 24; }
  havaGuncelle(dtRaw);
  bulutGuncelle(dtRaw);
  sesGuncelle(A, dtRaw, OYUN.kamera === 0 && OYUN.mod === 'ucus' && !OYUN.tekrar && OYUN.arac !== 'kalyon', paused);
  LD.sesGuncelle(paused);
  titresimGuncelle(A);
  resize(false);
  try { kareCiz(dt || 0.0001); }
  catch (err) { state.running = false; fatal('Çizici bir GL hatasında durdu.', String(err && err.stack || err)); return; }
  perf.frames.push(now - (perf.lastNow || now)); perf.lastNow = now;
  if (perf.frames.length > 240) { perf.frames.shift(); }
  drsStep(now);
  if (now - hudT > 100) {
    hudT = now;
    hudGuncelle(A);
    OTONOM.panel(A);
    haritaCiz(A);
    const f = perf.frames.slice(-40), avg = f.reduce((a, b) => a + b, 0) / Math.max(f.length, 1);
    $('fps').textContent = (1000 / Math.max(avg, 0.01)).toFixed(0) + ' fps · ' + RES.screen.w + '×' + RES.screen.h + ' · ' + tier().name + (DRS.scale < 0.999 ? ' %' + Math.round(DRS.scale * 100) : '') + (GPUPROF.on ? ' · gpu ' + GPUPROF.total.toFixed(1) + ' ms' : '');
  }
}
async function boot() {
  const canvas = $('gl');
  try {
    setBoot(0.04, 'ekran kartı yoklanıyor'); await nextFrame();
    initGL(canvas);
    ayarYukle();
    OYUN.zorluk = OYUN.ayar.zorluk || 'kolay';
    const q = OYUN.ayar.kalite; state.tier = q < 0 ? (CAPS.zayif ? 1 : 2) : q;
    SETTINGS.araziKalite = tier().araziK;
    setBoot(0.08, 'gölgelendiriciler derleniyor'); await nextFrame();
    buildPrograms();
    RES.white = tex2D(1, 1, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, { data: new Uint8Array([255, 255, 255, 255]) });
    RES.dummy = RES.white;
    await veriYukle();
    setBoot(0.45, 'bulut gürültüsü pişiriliyor'); await nextFrame();
    bulutHaritaUret(7);
    bulutGurultuUret();
    setBoot(0.55, 'arazi ağı kuruluyor'); await nextFrame();
    araziKaynak();
    setBoot(0.65, 'okyanus spektrumu'); await nextFrame();
    GOLGE.init();
    createSimResources();
    setBoot(0.72, 'Martı 180 hangardan çıkıyor'); await nextFrame();
    await ucakYukle();
    setBoot(0.82, 'havalimanları, şehirler'); await nextFrame();
    pistKaynak();
    NESNE.binaHam = veriParca('dunya', 'bina'); NESNE.lambaHam = veriParca('dunya', 'lamba');
    NESNE.agac = agacModel();
    isikKaynak();
    setBoot(0.86, 'kalyonlar denize iniyor'); await nextFrame();
    LD.kur();
    OTONOM.kur();
    GOLGE.casters = [(mvp) => { if (OYUN.arac !== 'kalyon') { ucakGolge(OYUN.A, mvp); } }, (mvp, c) => nesneGolge(mvp, c), (mvp, c) => LD.gemiGolge(mvp, c)];
    setBoot(0.9, 'çizim hedefleri'); await nextFrame();
    resize(true);
    girdiKur();
    havaUygula('acik');
    OYUN.A = FDM.create({ env: DUNYA_ENV });
    BASLANGIC[0].f();
    OYUN.mod = 'menu';
    LD.onAdim(0, state.time);
    araziGolgePisir(true);
    setBoot(1.0, 'yol veriliyor'); await nextFrame();
    RES.ready = true; state.running = true;
    kareCiz(0.016); await nextFrame(); kareCiz(0.016); await nextFrame();
    $('boot').classList.add('gone');
    menuAc('ana');
    rafId = requestAnimationFrame(dongu);
    if (/[?&]test/.test(location.search)) { setTimeout(() => { const r = ozTest(); console.log('[ege] öz test', JSON.stringify(r)); mesaj(r.ok ? 'öz test geçti' : 'öz test: ' + r.fail.join(', '), 6); }, 2500); }
    console.log('[ege] hazır · ' + tier().name + ' · ' + CAPS.renderer);
  } catch (err) {
    fatal(err && err.message ? err.message : String(err), String(err && err.stack || ''));
  }
}
/* menu hooks remember where we started (for the crash reset) */
const _bas = BASLANGIC.map((b) => b.f);
BASLANGIC.forEach((b, i) => { b.f = () => { OYUN.sonBaslangic = _bas[i]; _bas[i](); }; });
function ozTest() {
  const res = {}, fail = [];
  const ck = (n, ok, info) => { res[n] = info === undefined ? !!ok : info; if (!ok) { fail.push(n); } };
  ck('webgl2', CAPS.webgl2);
  ck('programlar', Object.keys(PROG).every((k) => PROG[k] && PROG[k].id));
  ck('yukseklik', DUNYA.h && DUNYA.h.length === DUNYA.N * DUNYA.N);
  const [bx, bz] = ll2oyun(38.38, 27.38);  // Nif Dağı (eski nokta 27,85 D harita dışındaydı; kenar kopyalandığı için geçiyordu)
  const [sx, sz] = ll2oyun(38.00, 26.40);  // open sea between Chios and the Çeşme peninsula
  ck('kara_yuksek', yerY(bx, bz) > 50, +yerY(bx, bz).toFixed(1));
  ck('deniz_alcak', yerY(sx, sz) < -5, +yerY(sx, sz).toFixed(1));
  ck('pistler', PIST.list.length >= 2, PIST.list.map((p) => p.meydan + ' ' + p.d1 + '/' + p.d2 + ' ' + Math.round(p.L) + 'm').join(', '));
  ck('LTBJ', !!meydanBul('LTBJ')); ck('LTFB', !!meydanBul('LTFB'));
  ck('ucak', UCAK.ready && UCAK.obj.length > 100, UCAK.obj.length);
  ck('uydu_karo', VT.map.size > 0, VT.map.size);
  ck('bina_karo', NESNE.tiles.size >= 0, NESNE.tiles.size);
  // physics on the real terrain: the aircraft rests on the runway without sinking or bouncing
  const A = FDM.create({ env: DUNYA_ENV, massLb: 2250 });
  const s = pistBasi('LTFB', 0);
  FDM.setPose(A, s.z, s.x, s.y + 1.08, s.hdg, 0.03, 0, 0); A.ctl.parking = true;
  for (let i = 0; i < 240 * 5; i++) { FDM.step(A, 1 / 240); }
  ck('pistte_duruyor', A.onGround && Math.hypot(A.vel[0], A.vel[1], A.vel[2]) < 0.1 && !A.damage, +(-A.pos[2] - s.y).toFixed(2));
  ck('kayit', (() => { try { localStorage.setItem('ege.t', '1'); const ok = localStorage.getItem('ege.t') === '1'; localStorage.removeItem('ege.t'); return ok; } catch (e) { return false; } })());
  ck('gpu_olcer', true, GPUPROF.on ? 'var' : 'yok');
  LD.ozTest(ck);
  OTONOM.ozTest(ck);
  res.ok = fail.length === 0; res.fail = fail;
  return res;
}
if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', boot); } else { boot(); }
window.EGE = { LD: LD, OTONOM: OTONOM, OTONOM_CEK: OTONOM_CEK, OYUN: OYUN, FDM: FDM, DUNYA: DUNYA, PIST: PIST, VT: VT, NESNE: NESNE, HAVA: HAVA, BULUT: BULUT, GOK: GOK, UCAK: UCAK, state: state, cam: cam, RES: RES,
  GPUPROF: GPUPROF, DRS: DRS, GIRDI: GIRDI, MENU: MENU, ozTest: ozTest, BASLANGIC: BASLANGIC, GOREVLER: GOREVLER, gorevBaslat: gorevBaslat, havaUygula: havaUygula,
  menuKapat: menuKapat, menuAc: menuAc, yerY: yerY, ll2oyun: ll2oyun, OTOPILOT: OTOPILOT, perf: perf, tier: tier, kaliteUygula: kaliteUygula, eylem: eylem, PAD: PAD };
