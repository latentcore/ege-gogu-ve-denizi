/* ============================ OTONOM PİLOT (oyun katmanı) ============================
   OTONOM_CEK çekirdeğini oyuna bağlar: O tuşuyla devret / geri al, kumandaya dokununca geri alma, haritada (M)
   tıklayarak hedef seçme, menüde hazır otonom uçuşlar, yer istasyonu paneli, 3B dünyada ve haritada canlı rota
   çizimi, zaman hızlandırma. Her şey her karede, oyunun içinde hesaplanır. */
const OTONOM = {
  aktif: false, c: null, hedef: null, hiz: 1, D: null, graf: null, el: null, bitisBildirildi: false,
  /* açılışta bir kez (pistKaynak ve veri yüklendikten sonra) */
  kur() {
    // Sakız (Chios) pistinin OSM'de ICAO kodu yok: 38,343 K, 26,141 D çevresindeki pist LGHI olarak etiketlenir
    const [cx, cz] = ll2oyun(38.343, 26.141);
    PIST.list.forEach((r) => { if (!r.meydan && Math.hypot((r.x1 + r.x2) / 2 - cx, (r.z1 + r.z2) / 2 - cz) < 3000) { r.meydan = 'LGHI'; } });
    const meta = veriMeta('dunya');
    this.cizgiler = meta ? meta.taksi.map((tw) => ({ p: tw.p })) : [];
    this.apron = meta ? meta.apron.map((poly) => { let x = 0, z = 0; poly.forEach((q) => { x += q[0]; z += q[1]; }); return [x / poly.length, z / poly.length]; }) : [];
    const self = this;
    this.D = {
      yer: yerY, zemin: (x, z) => DUNYA_ENV.groundH(z, x), su: (x, z) => yerY(x, z) < 0.15 && !pistIcinde(x, z, 0),
      metar: () => { const w = HAVA.ruzgarYukseklikte(10); return [w[0], w[2]]; },
      get pistler() { return PIST.list; }, get graf() { return self.agiAl(); }, apron: this.apron,
    };
    const el = document.createElement('div');
    el.id = 'otonomPanel';
    el.style.cssText = 'position:fixed;left:14px;top:calc(env(safe-area-inset-top,0px) + 14px);z-index:6;display:none;min-width:290px;max-width:min(380px,calc(100vw - 28px));' +
      'padding:10px 12px;background:var(--panel);-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px);border:1px solid var(--hair);border-radius:6px;' +
      'font:500 11.5px/1.55 var(--mono);color:var(--foam);pointer-events:none;white-space:pre-line;font-variant-numeric:tabular-nums';
    document.body.appendChild(el);
    this.el = el;
    $('harita').addEventListener('pointerdown', (e) => {
      if (!OYUN.harita || OYUN.arac === 'kalyon' || OYUN.mod !== 'ucus') { return; }
      const cv = $('harita'), r = cv.getBoundingClientRect();
      const px = (e.clientX - r.left) * cv.width / r.width, py = (e.clientY - r.top) * cv.height / r.height;
      const sc = cv.width / (2 * DUNYA.HALF);
      this.hedefSec(px / sc - DUNYA.HALF, DUNYA.HALF - py / sc);
      e.stopPropagation();
    });
  },
  /* taksi ağı ilk kullanımda kurulur (açılışı yavaşlatmasın) */
  agiAl() {
    if (!this.graf) { this.graf = OTONOM_CEK.grafKur(this.cizgiler, PIST.list); }
    return this.graf;
  },
  meydanPistleri(icao) { return PIST.list.filter((r) => r.meydan === icao); },
  /* tıklanan yerden hedef: meydan (3 km içinde) → o meydanın pistleri; amfibide su → su inişi; aksi hâlde en yakın meydan */
  hedefCoz(x, z) {
    const A = OYUN.A;
    let en = null, ed = 1e18;
    for (const r of PIST.list) {
      if (r.L < 450) { continue; }
      const sx = r.x2 - r.x1, sz = r.z2 - r.z1, t = clamp(((x - r.x1) * sx + (z - r.z1) * sz) / (sx * sx + sz * sz), 0, 1);
      const d = Math.hypot(r.x1 + sx * t - x, r.z1 + sz * t - z);
      if (d < ed) { ed = d; en = r; }
    }
    const grup = (r) => (r.meydan ? this.meydanPistleri(r.meydan) : [r]);
    if (en && ed < 3000) { return { tip: 'pist', pistler: grup(en), ad: en.meydan || 'pist' }; }
    if (A && A.samandira && yerY(x, z) < -3) { return { tip: 'su', x: x, z: z, ad: 'su (' + oyun2ll(x, z).map((v) => v.toFixed(3)).join(', ') + ')' }; }
    return en ? { tip: 'pist', pistler: grup(en), ad: (en.meydan || 'pist') + ' (en yakın meydan)' } : null;
  },
  hedefSec(x, z) {
    const h = this.hedefCoz(x, z);
    if (!h) { mesaj('bu noktaya uygun iniş yeri yok', 3); return; }
    this.hedef = h;
    if (this.aktif && this.c) {
      if (this.c.s.havada) { OTONOM_CEK.rotaKur(this.c, h, 'yeni hedef'); if (['TIRMANIS', 'BEKLE', 'YAKLASMA', 'SON'].indexOf(this.c.mod) >= 0) { this.c.mod = 'SEYIR'; } }
      else { this.c.hedef = h; }
      mesaj('yeni hedef: ' + h.ad + ' · rota yeniden kuruldu', 3);
    } else {
      mesaj('hedef: ' + h.ad + ' · otonom pilota devretmek için O', 4);
    }
  },
  degistir() { if (this.aktif) { this.birak('kumanda sende'); } else { this.devret(); } },
  devret() {
    const A = OYUN.A;
    if (!A || OYUN.arac === 'kalyon' || OYUN.tekrar) { return; }
    if (!this.hedef) {
      const havada = !A.onGround && !A.suda;
      if (!havada) { mesaj('önce hedef seç: haritayı aç (M) ve iniş yerine tıkla', 4); return; }
      this.hedef = this.hedefCoz(A.pos[1], A.pos[0]);
    }
    const c = OTONOM_CEK.yeni(A, this.D, null);
    if (!OTONOM_CEK.basla(c, this.hedef)) { mesaj('otonom pilot devralamadı: ' + c.olay, 4); return; }
    this.c = c; this.aktif = true; this.bitisBildirildi = false;
    if (OYUN.AP) { OYUN.AP.on = false; }
    GIRDI.ail = 0; GIRDI.elev = 0; GIRDI.rud = 0;
    mesaj('OTONOM PİLOT devraldı · ' + (this.hedef.ad || '') + ' · geri almak için O ya da kumandaya dokun', 4);
  },
  birak(neden) {
    const A = OYUN.A;
    this.aktif = false;
    if (A) { GIRDI.gaz = clamp(A.ctl.thr, 0, 1); GIRDI.trim = A.ctl.trim; A.ctl.starter = false; }
    if (neden) { mesaj(neden, 3); }
  },
  /* girdiGuncelle her karede çağırır (aktifken) */
  adim(A, dt) {
    const c = this.c;
    if (!c || c.A !== A) { this.birak(); return; }
    OTONOM_CEK.adim(c, dt);
    if ((c.mod === 'BITTI' || c.mod === 'DUR') && !this.bitisBildirildi) {
      this.bitisBildirildi = true;
      const s = c.sonuc;
      this.birak((c.mod === 'BITTI' ? 'Otonom uçuş tamamlandı' : 'Otonom pilot durdu') + ' · ' + c.olay +
        (s && s.temas !== undefined ? ' · temas ' + Math.round(s.temas) + ' ft/dk, eksenden ' + Math.abs(s.xt).toFixed(1) + ' m' : ''));
    }
  },
  /* hızlandırmada fazladan fizik tekrarları için */
  adimDis(A, dt) { if (this.aktif) { this.adim(A, dt); } },
  tekrar() { return this.aktif ? this.hiz : 1; },
  sifirla() { if (this.aktif) { this.aktif = false; } this.c = null; },
  modAd() { return this.c ? OTONOM_CEK.MOD_AD[this.c.mod] || this.c.mod : ''; },
  /* yer istasyonu paneli (HUD ile 10 Hz) */
  panel(A) {
    const el = this.el;
    if (!el) { return; }
    const goster = OYUN.mod === 'ucus' && OYUN.arac !== 'kalyon' && OYUN.hud && (this.aktif || this.hedef);
    el.style.display = goster ? 'block' : 'none';
    if (!goster) { return; }
    const c = this.c;
    if (!this.aktif || !c) { el.textContent = 'OTONOM PİLOT · beklemede\nhedef: ' + (this.hedef ? this.hedef.ad : '—') + '\nO: devret · M: haritada hedef seç'; return; }
    const s = c.s, f = c.fin, KTm = FDM.KT;
    let kalan = 0, px = s.x, pz = s.z;
    if (c.rota.length && c.ri < c.rota.length) { for (let i = c.ri; i < c.rota.length; i++) { kalan += Math.hypot(c.rota[i].x - px, c.rota[i].z - pz); px = c.rota[i].x; pz = c.rota[i].z; } }
    else if (f) { kalan = Math.hypot(f.ax - s.x, f.az - s.z); }
    const eta = s.gs > 5 ? kalan / s.gs : 0, mm = Math.floor(eta / 60), ss = Math.floor(eta % 60);
    const w = c.ruzgar, wk = Math.hypot(w[0], w[1]) / KTm, wy = ((Math.atan2(-w[0], -w[1]) / DEG) + 360) % 360;
    const wp = c.rota[c.ri];
    el.textContent = 'OTONOM PİLOT · ' + this.modAd().toLocaleUpperCase('tr') + (this.hiz > 1 ? '   ×' + this.hiz : '') + '\n' +
      'hedef: ' + (f ? f.ad : (this.hedef ? this.hedef.ad : '—')) + ' · ' + (kalan / 1000).toFixed(1) + ' km · varış ' + (eta ? String(mm).padStart(2, '0') + ':' + String(ss).padStart(2, '0') : '--:--') + '\n' +
      'hız ' + Math.round(s.kt) + ' kn · irtifa ' + Math.round(s.h / FDM.FT) + ' ft (yerden ' + Math.round(Math.max(s.agl, 0) / FDM.FT) + ') · ' + Math.round(s.vy / FDM.FT * 60) + ' ft/dk\n' +
      'seyir ' + Math.round(c.seyirH / FDM.FT / 100) * 100 + ' ft · rüzgâr ' + Math.round(wy) + '°/' + Math.round(wk) + ' kn (kestirim)\n' +
      (wp && ['SEYIR', 'TIRMANIS', 'YAKLASMA', 'BEKLE'].indexOf(c.mod) >= 0 ? 'ara nokta: ' + wp.ad + ' · ' + (Math.hypot(wp.x - s.x, wp.z - s.z) / 1000).toFixed(1) + ' km\n' : '') +
      'son olay: ' + c.olay + '\n' +
      'kumanda: OTONOM · geri almak için O ya da kumandaya dokun';
  },
  /* 3B dünyada canlı rota: ara noktalar ve güzergâh (mavi), süzülüş hattı (mor), taksi yolu (yeşil), nişan (kırmızı) */
  isiklar(gece) {
    const c = this.c;
    if (!this.aktif || !c) { return; }
    const I = 2.5 + 6 * (1 - gece), s = c.s;
    const nokta = (x, y, z, b, r, g, bl) => isikEkle(x, y, z, b, r, g, bl, I);
    if (c.rota.length && c.ri < c.rota.length && ['TIRMANIS', 'SEYIR', 'YAKLASMA', 'BEKLE'].indexOf(c.mod) >= 0) {
      let px = s.x, pz = s.z, ph = s.h, n = 0;
      for (let i = c.ri; i < c.rota.length - 1 && n < 900; i++) {
        const q = c.rota[i], qh = q.h !== undefined ? q.h : c.seyirH, L = Math.hypot(q.x - px, q.z - pz), k = Math.max(1, Math.floor(L / 180));
        for (let j = 1; j <= k; j++, n++) { const t = j / k; nokta(px + (q.x - px) * t, ph + (qh - ph) * t, pz + (q.z - pz) * t, 7, 0.25, 0.85, 1.0); }
        nokta(q.x, qh, q.z, 22, 0.3, 0.95, 1.0);
        px = q.x; pz = q.z; ph = qh;
      }
    }
    const f = c.fin;
    if (f && ['YAKLASMA', 'SON', 'DUZLESME', 'PAS', 'ACIL', 'SEYIR'].indexOf(c.mod) >= 0) {
      const tan = Math.tan(OTONOM_CEK.AYAR.egim);
      for (let d = 100; d <= 8000; d += 100) { nokta(f.ax - f.dx * d, f.ah + d * tan, f.az - f.dz * d, d % 1000 === 0 ? 14 : 6, 1.0, 0.3, 0.9); }
      const yan = (Math.sin(state.time * 6) > 0) ? 1 : 0.35;
      isikEkle(f.ax, f.ah + 2, f.az, 10, 1.0, 0.15, 0.1, I * 1.5 * yan);
    }
    if (c.yol && (c.mod === 'TAKSI' || c.mod === 'CIKIS')) {
      const y = c.yol;
      for (let i = Math.max(c.ti - 1, 0); i < y.length - 1; i++) {
        const a = y[i], b = y[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]), k = Math.max(1, Math.floor(L / 12));
        for (let j = 0; j < k; j++) { const t = j / k, x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t; nokta(x, yerY(x, z) + 0.6, z, 1.4, 0.45, 1.0, 0.3); }
      }
    }
  },
  /* haritada rota, hedef ve tıklama ipucu */
  haritaCiz(ctx, P) {
    const c = this.c;
    ctx.save();
    if (this.aktif && c && c.rota.length) {
      ctx.strokeStyle = 'rgba(94,224,222,0.9)'; ctx.lineWidth = 2; ctx.setLineDash([6, 4]);
      ctx.beginPath(); let p = P(c.s.x, c.s.z); ctx.moveTo(p[0], p[1]);
      for (let i = c.ri; i < c.rota.length; i++) { p = P(c.rota[i].x, c.rota[i].z); ctx.lineTo(p[0], p[1]); }
      ctx.stroke(); ctx.setLineDash([]);
      c.rota.forEach((q, i) => { const pp = P(q.x, q.z); ctx.fillStyle = i < c.ri ? 'rgba(233,241,246,.35)' : '#5ee0de'; ctx.beginPath(); ctx.arc(pp[0], pp[1], 3, 0, TAU); ctx.fill(); });
    }
    const f = c && this.aktif ? c.fin : null;
    if (f) {
      const a = P(f.ax - f.dx * 8000, f.az - f.dz * 8000), b = P(f.ax, f.az);
      ctx.strokeStyle = '#ff5ad2'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
    }
    if (this.hedef) {
      const hx = this.hedef.x !== undefined ? this.hedef.x : (this.hedef.pistler[0].x1 + this.hedef.pistler[0].x2) / 2;
      const hz = this.hedef.z !== undefined ? this.hedef.z : (this.hedef.pistler[0].z1 + this.hedef.pistler[0].z2) / 2;
      const p = P(hx, hz);
      ctx.strokeStyle = '#ff6a4a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(p[0], p[1], 9, 0, TAU); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(p[0] - 13, p[1]); ctx.lineTo(p[0] + 13, p[1]); ctx.moveTo(p[0], p[1] - 13); ctx.lineTo(p[0], p[1] + 13); ctx.stroke();
      ctx.fillStyle = '#ffd0c2'; ctx.font = '600 12px ui-monospace, monospace'; ctx.fillText(this.hedef.ad || '', p[0] + 12, p[1] + 16);
    }
    const lg = this.meydanPistleri('LGHI')[0];
    if (lg) { const p = P(lg.x1, lg.z1); ctx.fillStyle = '#e9f1f6'; ctx.font = '600 13px ui-monospace, monospace'; ctx.fillText('LGHI', p[0] + 6, p[1] - 6); }
    ctx.fillStyle = 'rgba(233,241,246,.85)'; ctx.font = '500 12px ui-monospace, monospace';
    ctx.fillText('Otonom pilot hedefi: haritada tıkla · O: devret / geri al', 10, 22);
    ctx.restore();
  },
  /* menü: hazır otonom uçuşlar ve zaman hızı */
  menu(back) {
    const ucus = (bas, hedef) => () => { OYUN.gorev = null; bas(); OYUN.mod = 'ucus'; this.hedef = hedef(); menuKapat(); this.devret(); };
    const [sx, sz] = ll2oyun(38.425, 27.01);
    const it = [
      { label: 'Selçuk-Efes → Adnan Menderes', value: () => 'LTFB → LTBJ', act: ucus(() => ucakKoy(pistBasi('LTFB', 0)), () => ({ tip: 'pist', pistler: this.meydanPistleri('LTBJ'), ad: 'LTBJ' })) },
      { label: 'Adnan Menderes → Sakız', value: () => 'LTBJ → LGHI', act: ucus(() => ucakKoy(pistBasi('LTBJ', 0)), () => ({ tip: 'pist', pistler: this.meydanPistleri('LGHI'), ad: 'LGHI (Sakız)' })) },
      { label: 'Adnan Menderes → körfeze su inişi', value: () => 'amfibi', act: ucus(() => ucakKoy(pistBasi('LTBJ', 0), 0, { samandira: 4, teker: 1 }), () => ({ tip: 'su', x: sx, z: sz, ad: 'İnciraltı açığı (su)' })) },
      { label: 'Zaman hızı', value: () => '×' + this.hiz, left: () => { this.hiz = [1, 2, 4, 8][([1, 2, 4, 8].indexOf(this.hiz) + 3) % 4]; }, right: () => { this.hiz = [1, 2, 4, 8][([1, 2, 4, 8].indexOf(this.hiz) + 1) % 4]; } },
      back,
    ];
    return { baslik: 'Otonom uçuş', alt: 'Uçak kendi kalkar, rotayı uçar, iner ve apronda durur.\nUçarken O ile devret, O ya da kumandaya dokunarak geri al. Haritada (M) tıklayarak hedef seç.\nZaman hızı yalnız otonom pilot uçarken geçerlidir.', ogeler: it };
  },
  ozTest(ck) {
    const G = this.agiAl();
    ck('otonom_taksi_agi', G.N.length > 200, G.N.length + ' düğüm');
    ck('otonom_lghi', this.meydanPistleri('LGHI').length === 1);
    const ltbj = this.meydanPistleri('LTBJ'), fake = { s: { x: 0, z: 0 }, ruzgar: [0, 0], D: this.D };
    const f = OTONOM_CEK.finalKur(fake, { tip: 'pist', pistler: ltbj });
    ck('otonom_final_ltbj', !!f, f ? f.ad : 'yok');
  },
};
