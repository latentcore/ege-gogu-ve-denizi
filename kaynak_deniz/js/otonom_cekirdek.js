/* ============================ OTONOM ÇEKİRDEK ============================
   İHA tarzı otonom uçuş: park → motor → taksi → kalkış → tırmanış → seyir → alçalma → yaklaşma → düzleşme →
   pist koşusu → pistten çıkış → park; amfibide sudan kalkış ve suya iniş. Algoritmalar açık kaynak sabit kanat
   otopilotlarının (ArduPilot Plane, PX4) yayımlanmış yöntemleridir; onların kodu kullanılmadı:
   - L1 yanal güdüm (Park, Deyst, How 2004): yol üstünde L1 uzaklıktaki noktaya a = 2V²/L1·sin(η) yanal ivme.
   - TECS (toplam enerji kontrolü, Lambregts): gaz toplam enerji hızını, yunuslama enerji dengesini yönetir.
   - A* ile OSM taksi ağında en kısa yol; burun tekeri ve ayrık frenle yol izleme.
   Durum ölçümü simülasyonun gerçek durumundan alınır (sensör gürültüsü ve EKF yok). Dünya arayüzü D:
   { yer(x,z), zemin(x,z), su(x,z), metar() -> [wx, wz] (havanın gittiği yön, m/s), pistler, graf, apron }.
   Oyun koordinatı: x doğu, y yukarı, z kuzey; FDM NED: n = z, e = x, d = −y. */
const OTONOM_CEK = (function () {
  'use strict';
  const KT = 0.514444, DEG = Math.PI / 180, G = 9.80665;
  const clamp = (v, a, b) => (v < a ? a : (v > b ? b : v));
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const hyp = Math.hypot;
  function pid(kp, ki, kd, lo, hi) {
    return { kp: kp, ki: ki, kd: kd, lo: lo, hi: hi, i: 0,
      run(e, dt, rate) { this.i = clamp(this.i + e * dt * this.ki, this.lo, this.hi); return clamp(this.kp * e + this.i - this.kd * (rate || 0), this.lo, this.hi); },
      reset() { this.i = 0; } };
  }
  /* hızlar knot, açılar radyan */
  const AYAR = { vr: 55, vy: 74, seyir: 100, yaklasma: 85, faf: 72, son: 64, suzulus: 68, egim: 3 * DEG, yanSinir: 17,
    taksi: 7, donusTaksi: 3, finalUzak: 12000, finalFaf: 7000, seyirMin: 900, seyirMax: 3000, arazPay: 300 };
  const MOD_AD = { MOTOR: 'motor çalıştırma', TAKSI: 'taksi', HIZALAN: 'piste hizalanma', KALKIS: 'kalkış koşusu', TIRMANIS: 'tırmanış',
    BEKLE: 'güvenli irtifaya döner tırmanış', SEYIR: 'seyir', YAKLASMA: 'yaklaşma', SON: 'son yaklaşma', DUZLESME: 'düzleşme',
    KOSU: 'pist koşusu', CIKIS: 'pistten çıkış', PARK: 'park', SU_DON: 'suda dönüş', SU_KALKIS: 'sudan kalkış', SU_TEMAS: 'suda yavaşlama',
    TOPARLA: 'toparlanma', PAS: 'pas geçme', ACIL: 'motor arızası: süzülme', BITTI: 'tamamlandı', DUR: 'durdu' };

  /* ---------------- pist geometrisi ---------------- */
  function pistUcu(r, uc) {
    const s = uc === 0 ? 1 : -1;
    return { r: r, uc: uc, tx: uc === 0 ? r.x1 : r.x2, tz: uc === 0 ? r.z1 : r.z2, dx: r.ux * s, dz: r.uz * s, L: r.L, W: r.W,
      th: (uc === 0 ? r.h1 : r.h2) + 0.12, te: (uc === 0 ? r.h2 : r.h1) + 0.12, ad: (r.meydan || 'pist') + ' ' + ((uc === 0 ? r.d1 : r.d2) || '') };
  }
  function pistUstunde(D, x, z, pay) {
    for (const r of D.pistler) {
      const rx = x - r.x1, rz = z - r.z1, a = rx * r.ux + rz * r.uz, b = rx * r.uz - rz * r.ux;
      if (a > -pay && a < r.L + pay && Math.abs(b) < r.W / 2 + pay) { return r; }
    }
    return null;
  }
  function ruzgarBileseni(w, dx, dz) { return { bas: -(w[0] * dx + w[1] * dz), yan: Math.abs(w[0] * dz - w[1] * dx) }; }

  /* ---------------- taksi ağı ve A* ---------------- */
  function grafKur(cizgiler, pistler) {
    const N = [], idx = new Map();
    const dugum = (x, z) => {
      const k = Math.round(x) + ',' + Math.round(z);
      let i = idx.get(k);
      if (i === undefined) { i = N.length; N.push({ x: x, z: z, k: [], p: null }); idx.set(k, i); }
      return i;
    };
    const bagla = (a, b) => { if (a === b || N[a].k.some((e) => e[0] === b)) { return; } const d = hyp(N[a].x - N[b].x, N[a].z - N[b].z); N[a].k.push([b, d]); N[b].k.push([a, d]); };
    const uclar = [];
    for (const c of cizgiler) {
      let onceki = -1;
      for (const p of c.p) { const i = dugum(p[0], p[1]); if (onceki >= 0) { bagla(onceki, i); } onceki = i; }
      if (c.p.length) { uclar.push(dugum(c.p[0][0], c.p[0][1]), onceki); }
    }
    // uç noktaları yakındaki başka çizgiye kaynak (OSM'de ortak düğüm olmayan kavşaklar): en yakın kesimin
    // üstündeki izdüşüme yeni düğüm konur, kesim ikiye bölünür
    const kopar = (a, b) => { N[a].k = N[a].k.filter((e) => e[0] !== b); N[b].k = N[b].k.filter((e) => e[0] !== a); };
    for (const u of uclar) {
      let en = null, ed = 35;
      for (let a = 0; a < N.length; a++) {
        for (const [b] of N[a].k) {
          if (b < a || a === u || b === u) { continue; }
          const sx = N[b].x - N[a].x, sz = N[b].z - N[a].z, L2 = sx * sx + sz * sz || 1;
          const t = clamp(((N[u].x - N[a].x) * sx + (N[u].z - N[a].z) * sz) / L2, 0, 1);
          const px = N[a].x + sx * t, pz = N[a].z + sz * t, d = hyp(N[u].x - px, N[u].z - pz);
          if (d < ed && !N[u].k.some((e) => e[0] === a || e[0] === b)) { ed = d; en = { a: a, b: b, t: t, px: px, pz: pz }; }
        }
      }
      if (!en) { continue; }
      let p;
      if (en.t < 0.02) { p = en.a; } else if (en.t > 0.98) { p = en.b; } else { p = dugum(en.px, en.pz); kopar(en.a, en.b); bagla(en.a, p); bagla(p, en.b); }
      bagla(u, p);
    }
    // pist ekseni düğümleri: pist yakınındaki taksi düğümleri eksendeki izdüşümlerine bağlanır
    const taksiSayi = N.length;
    pistler.forEach((r, ri) => {
      const liste = [];
      for (let j = 0; j < taksiSayi; j++) {
        const rx = N[j].x - r.x1, rz = N[j].z - r.z1, a = rx * r.ux + rz * r.uz, b = rx * r.uz - rz * r.ux;
        if (a > -40 && a < r.L + 40 && Math.abs(b) < r.W / 2 + 60) {
          const aa = clamp(a, 0, r.L), p = dugum(r.x1 + r.ux * aa, r.z1 + r.uz * aa);
          N[p].p = { ri: ri, a: aa }; bagla(j, p); liste.push(p);
        }
      }
      for (const aa of [0, r.L]) { const p = dugum(r.x1 + r.ux * aa, r.z1 + r.uz * aa); N[p].p = { ri: ri, a: aa }; liste.push(p); }
      const tek = [...new Set(liste)].sort((p, q) => N[p].p.a - N[q].p.a);
      for (let i = 1; i < tek.length; i++) { bagla(tek[i - 1], tek[i]); }
    });
    return { N: N };
  }
  function enYakin(Gf, x, z, sart) {
    let en = -1, ed = 1e18;
    for (let i = 0; i < Gf.N.length; i++) { if (sart && !sart(Gf.N[i], i)) { continue; } const d = hyp(Gf.N[i].x - x, Gf.N[i].z - z); if (d < ed) { ed = d; en = i; } }
    return { i: en, d: ed };
  }
  function aYildiz(Gf, a, b) {
    const N = Gf.N, g = new Map([[a, 0]]), geldi = new Map(), kapali = new Set();
    const h = (i) => hyp(N[i].x - N[b].x, N[i].z - N[b].z);
    const acik = [[h(a), a]];
    while (acik.length) {
      let m = 0;
      for (let i = 1; i < acik.length; i++) { if (acik[i][0] < acik[m][0]) { m = i; } }
      const [, u] = acik.splice(m, 1)[0];
      if (u === b) { const yol = [b]; let v = b; while (geldi.has(v)) { v = geldi.get(v); yol.push(v); } return yol.reverse().map((i) => [N[i].x, N[i].z]); }
      if (kapali.has(u)) { continue; }
      kapali.add(u);
      for (const [v, d] of N[u].k) {
        const ng = g.get(u) + d;
        if (ng < (g.has(v) ? g.get(v) : Infinity)) { g.set(v, ng); geldi.set(v, u); acik.push([ng + h(v), v]); }
      }
    }
    return null;
  }

  /* ---------------- bağlam ---------------- */
  function yeni(A, D, gorev) {
    const c = { A: A, D: D, gorev: gorev || null, mod: 'DUR', modT: 0, t: 0, olay: '', olayT: 0, olaylar: [],
      s: { vPrev: 0, vdot: 0 }, ruzgar: D.metar ? D.metar() : [0, 0], rota: [], ri: 0, yol: null, ti: 0, pas: 0, sapma: 0,
      pRoll: pid(1.6, 0.25, 0.25, -1, 1), pPitch: pid(2.6, 1.4, 0.55, -1, 1), tk: { ithr: 0, ip: 0, sat: false },
      taksiI: 0, fin: null, bekle: null, sonuc: null, cikisYolu: null, acilT: 0, seyirH: AYAR.seyirMin };
    oku(c, 0.016);
    return c;
  }
  function olay(c, m) { c.olay = m; c.olayT = c.t; c.olaylar.push([+c.t.toFixed(1), m]); if (c.olaylar.length > 40) { c.olaylar.shift(); } }
  function gec(c, mod, neden) { if (c.mod !== mod) { c.mod = mod; c.modT = 0; olay(c, MOD_AD[mod] + (neden ? ' · ' + neden : '')); } }
  function teker(A) { return A.samandira ? (A.tekerKonum > 0.5 ? 1.95 : 1.35) : 1.0; }
  function oku(c, dt) {
    const A = c.A, s = c.s, e = FDM.euler(A);
    s.x = A.pos[1]; s.z = A.pos[0]; s.h = -A.pos[2]; s.vx = A.vel[1]; s.vz = A.vel[0]; s.vy = -A.vel[2];
    s.gs = hyp(s.vx, s.vz); s.psi = e.heading; s.th = e.pitch; s.phi = e.roll;
    s.crs = s.gs > 3 ? Math.atan2(s.vx, s.vz) : s.psi;
    s.V = A.ias; s.kt = A.ias / KT;
    const vd = dt > 0 ? (s.V - s.vPrev) / dt : 0; s.vPrev = s.V; s.vdot += (clamp(vd, -5, 5) - s.vdot) * clamp(dt / 0.6, 0, 1);
    s.zemin = c.D.zemin(s.x, s.z); s.agl = s.h - s.zemin - teker(A);
    s.havada = !A.onGround && !A.suda && s.agl > 1.0;
    // yan rüzgâr (sağdan pozitif, m/s): havanın sola doğru hızı
    s.yanR = c.ruzgar[0] * -Math.cos(s.psi) + c.ruzgar[1] * Math.sin(s.psi);
    if (s.havada && A.tas > 15) {
      const ad = s.psi + A.beta, ah = A.tas * Math.cos(s.th - A.alpha);
      const wx = s.vx - ah * Math.sin(ad), wz = s.vz - ah * Math.cos(ad), k = clamp(dt / 8, 0, 1);
      c.ruzgar[0] += (wx - c.ruzgar[0]) * k; c.ruzgar[1] += (wz - c.ruzgar[1]) * k;
    } else if (c.D.metar && c.t % 2 < dt) { c.ruzgar = c.D.metar(); }
  }

  /* ---------------- temel kontrolcüler ---------------- */
  function yatis(c, phiD, dt) { c.A.ctl.ail = c.pRoll.run(phiD - c.s.phi, dt, c.A.w[0]); }
  function yunus(c, thD, dt) { c.A.ctl.elev = -c.pPitch.run(thD - c.s.th, dt, c.A.w[1]); }
  function koord(c) { c.A.ctl.rud = clamp(-c.A.slip * 6, -1, 1); }
  /* L1: (ax,az) -> (bx,bz) doğrusunu izle; T periyot (s) */
  function l1(c, ax, az, bx, bz, T) {
    const s = c.s; let ux = bx - ax, uz = bz - az; const L = hyp(ux, uz) || 1; ux /= L; uz /= L;
    const rx = s.x - ax, rz = s.z - az, along = rx * ux + rz * uz, xt = rx * uz - rz * ux;
    const V = Math.max(s.gs, 15), L1 = 0.3183 * 0.75 * T * V;
    const ileri = Math.sqrt(Math.max(L1 * L1 - xt * xt, 0));
    const px = ax + ux * (along + ileri), pz = az + uz * (along + ileri);
    const eta = wrap(Math.atan2(px - s.x, pz - s.z) - s.crs);
    return { phi: Math.atan(2 * V * V / L1 * Math.sin(eta) / G), along: along, xt: xt, L: L, kalan: L - along, ux: ux, uz: uz };
  }
  /* TECS: o = { w (hız ağırlığı 0..2), kh, hdotFF, tirman, inis, thrMin, thrMax, thMin, thMax, motorYok } */
  function tecs(c, hD, vDkt, dt, o) {
    const s = c.s, T = c.tk, vD = vDkt * KT;
    const hdotD = clamp((o.hdotFF || 0) + (o.kh === undefined ? 0.12 : o.kh) * (hD - s.h), -(o.inis || 3.5), o.tirman || 4.5);
    const vdotD = clamp(0.2 * (vD - s.V), -0.8, 0.8);
    let w = o.w === undefined ? 1 : o.w;
    if (o.w === undefined && ((T.sat && hdotD > s.vy - 0.3) || o.motorYok)) { w = 2; }   // düzleşmede (w = 0) hiç devreye girmez
    const steE = (G * (hdotD - s.vy) + s.V * (vdotD - s.vdot)) / (G * 3.5);
    const thrMax = o.thrMax === undefined ? 1 : o.thrMax, thrMin = o.thrMin || 0;
    let thr = 0.5 + 0.5 * steE + T.ithr;
    if (!((thr >= thrMax && steE > 0) || (thr <= thrMin && steE < 0))) { T.ithr = clamp(T.ithr + 0.12 * steE * dt, -0.55, 0.55); }
    thr = clamp(thr, thrMin, thrMax);
    T.sat = thr >= thrMax - 0.01;
    const seb = ((2 - w) * G * (hdotD - s.vy) - w * s.V * (vdotD - s.vdot)) / (Math.max(s.V, 20) * G);
    const thMin = o.thMin === undefined ? -10 * DEG : o.thMin, thMax = o.thMax === undefined ? 14 * DEG : o.thMax;
    let thD = 0.035 + 1.6 * seb + T.ip;
    if (!((thD >= thMax && seb > 0) || (thD <= thMin && seb < 0))) { T.ip = clamp(T.ip + 0.35 * seb * dt, -0.2, 0.2); }
    thD = clamp(thD, thMin, thMax);
    if (!o.motorYok) { c.A.ctl.thr = thr; }
    yunus(c, thD, dt);
    return hdotD;
  }
  function yerDumeni(c, hdgD) { const e = wrap(hdgD - c.s.psi); c.A.ctl.rud = clamp(e * 4 - c.A.w[2] * 1.5, -1, 1); return e; }

  /* ---------------- planlama ---------------- */
  function arazMaks(D, ax, az, bx, bz, gen) {
    const L = hyp(bx - ax, bz - az), n = Math.max(2, Math.ceil(L / 200)), ux = (bx - ax) / (L || 1), uz = (bz - az) / (L || 1);
    let m = -50;
    for (let i = 0; i <= n; i++) {
      const f = i / n, x = ax + (bx - ax) * f, z = az + (bz - az) * f;
      for (const y of [-gen, 0, gen]) { m = Math.max(m, D.yer(x + uz * y, z - ux * y)); }
    }
    return m;
  }
  function serbestSu(D, x, z, dx, dz, geri, ileri) {
    for (let d = -geri; d <= ileri; d += 40) { if (D.yer(x + dx * d, z + dz * d) > -2.5) { return false; } }
    return true;
  }
  /* inişin son yaklaşma geometrisi: nişan noktası, yön, yükseklik */
  function finalKur(c, hedef) {
    const D = c.D, w = c.ruzgar;
    if (hedef.tip === 'su') {
      const wl = hyp(w[0], w[1]);
      let b0 = wl > 2 ? Math.atan2(-w[0], -w[1]) : Math.atan2(hedef.x - c.s.x, hedef.z - c.s.z);
      for (const da of [0, 30, -30, 60, -60, 90, -90, 120, -120, 150, -150, 180]) {
        const b = b0 + da * DEG, dx = Math.sin(b), dz = Math.cos(b);
        if (serbestSu(D, hedef.x, hedef.z, dx, dz, 900, 600)) { return { su: true, ax: hedef.x, az: hedef.z, dx: dx, dz: dz, ah: 0, ad: 'su', yan: ruzgarBileseni(w, dx, dz).yan }; }
      }
      return null;
    }
    const adaylar = [];
    for (const r of (hedef.pistler || (hedef.r ? [hedef.r] : D.pistler))) {
      for (const uc of [0, 1]) {
        const u = pistUcu(r, uc), rb = ruzgarBileseni(w, u.dx, u.dz), nis = Math.min(250, 0.2 * u.L);
        const ax = u.tx + u.dx * nis, az = u.tz + u.dz * nis, ah = u.th + (u.te - u.th) * nis / u.L;
        // son yaklaşma üstünde arazi: 3° hattın 60 m altına girmemeli
        let engel = 0;
        for (let d = 400; d <= AYAR.finalUzak; d += 300) { const hy = ah + d * Math.tan(AYAR.egim); engel = Math.max(engel, D.yer(ax - u.dx * d, az - u.dz * d) + 60 - hy); }
        adaylar.push({ su: false, u: u, ax: ax, az: az, dx: u.dx, dz: u.dz, ah: ah, ad: u.ad, yan: rb.yan, bas: rb.bas, engel: engel, uzun: u.L });
      }
    }
    const uygun = adaylar.filter((a) => a.yan <= AYAR.yanSinir * KT && a.uzun >= 450);
    const liste = (uygun.length ? uygun : adaylar).slice().sort((a, b) => (a.engel > 0) - (b.engel > 0) || b.bas - a.bas);
    return liste[0] || null;
  }
  function rotaKur(c, hedef, neden) {
    const s = c.s, f = finalKur(c, hedef);
    if (!f) { olay(c, 'uygun iniş yeri bulunamadı'); c.fin = null; return false; }
    c.fin = f; c.hedef = hedef;
    const tan = Math.tan(AYAR.egim);
    const iaf = { x: f.ax - f.dx * AYAR.finalUzak, z: f.az - f.dz * AYAR.finalUzak, ad: 'IAF' };
    const faf = { x: f.ax - f.dx * AYAR.finalFaf, z: f.az - f.dz * AYAR.finalFaf, ad: 'FAF' };
    iaf.h = f.ah + AYAR.finalUzak * tan; faf.h = f.ah + AYAR.finalFaf * tan;
    const wps = [];
    if (c.cikis) { wps.push({ x: c.cikis.x, z: c.cikis.z, ad: 'kalkış çıkışı' }); }
    // IAF'a yan taraftan değil, hattın gerisinden gir: uçak IAF'ın önündeyse (final hattının içinde) önce dışarı açıl
    const rx = s.x - f.ax, rz = s.z - f.az, a = rx * f.dx + rz * f.dz, yan = rx * f.dz - rz * f.dx;
    if (a > -AYAR.finalUzak + 2000 && Math.abs(yan) < 4000) {
      const yon = yan >= 0 ? 1 : -1;
      wps.push({ x: f.ax - f.dx * (AYAR.finalUzak * 0.5) + f.dz * 5000 * yon, z: f.az - f.dz * (AYAR.finalUzak * 0.5) - f.dx * 5000 * yon, ad: 'yan ayak' });
    }
    wps.push(iaf, faf, { x: f.ax, z: f.az, h: f.ah, ad: f.su ? 'su nişan' : 'nişan noktası' });
    c.rota = wps; c.ri = 0; c.rotaBas = { x: s.x, z: s.z };
    // seyir irtifası: güzergâh üstünde arazi + pay
    let m = -50, px = s.x, pz = s.z;
    for (const w of wps) { m = Math.max(m, arazMaks(c.D, px, pz, w.x, w.z, 800)); px = w.x; pz = w.z; }
    c.seyirH = clamp(Math.max(m + AYAR.arazPay, AYAR.seyirMin, iaf.h + 150), AYAR.seyirMin, AYAR.seyirMax + Math.max(0, m + AYAR.arazPay - AYAR.seyirMax));
    c.arazMaks = m;
    olay(c, 'rota: ' + f.ad + (neden ? ' (' + neden + ')' : '') + ', seyir ' + Math.round(c.seyirH / 0.3048 / 100) * 100 + ' ft');
    return true;
  }
  /* yakıtla menzil (C172: ≈ 9 gal/sa, 105 kn), %80 pay */
  function menzilKm(A) { return A.fuel / 54 * 105 * 1.852 * 0.8; }

  /* ---------------- devralma: o anki duruma göre ilk mod ---------------- */
  function basla(c, hedef) {
    const A = c.A, s = c.s; oku(c, 0.016);
    c.hedef = hedef; c.pas = 0; c.cikis = null; c.yol = null; c.kalkis = null; c.suYon = null; c.bekle = null; c.acil = null; c.cikisDenendi = false; c.sonuc = null;
    if (hedef) {
      const hr = hedef.r || (hedef.pistler && hedef.pistler[0]);
      const d = hyp((hedef.x !== undefined ? hedef.x : (hr.x1 + hr.x2) / 2) - s.x, (hedef.z !== undefined ? hedef.z : (hr.z1 + hr.z2) / 2) - s.z) / 1000;
      if (d > menzilKm(A)) { olay(c, 'hedef yakıt menzili dışında (' + d.toFixed(0) + ' km > ' + menzilKm(A).toFixed(0) + ' km)'); c.mod = 'DUR'; return false; }
    }
    c.pRoll.reset(); c.pPitch.reset(); c.tk.ithr = 0; c.tk.ip = 0;
    if (s.havada) {
      if (!hedef) { olay(c, 'hedef yok'); return false; }
      if (!rotaKur(c, hedef, 'devralındı')) { return false; }
      gec(c, Math.abs(s.phi) > 45 * DEG || s.th < -20 * DEG || s.th > 25 * DEG || s.kt < 50 ? 'TOPARLA' : 'SEYIR');
      return true;
    }
    if (!hedef) { olay(c, 'hedef yok'); return false; }
    gec(c, A.running ? (sudaMi(c) ? 'SU_DON' : 'HIZALAN') : 'MOTOR');
    return true;
  }

  /* ---------------- ana adım ---------------- */
  function adim(c, dt) {
    const A = c.A, s = c.s, ctl = A.ctl;
    c.t += dt; c.modT += dt;
    oku(c, dt);
    ctl.starter = false; ctl.parking = false;
    if (A.running) { ctl.mixture = 1; ctl.mags = 3; }
    // motor arızası: havadaysa süzülme moduna
    if (!A.running && s.havada && c.mod !== 'ACIL' && c.mod !== 'DUZLESME') { gec(c, 'ACIL', 'motor durdu'); c.acilT = 0; }
    if (s.havada && c.mod !== 'TOPARLA' && c.mod !== 'DUZLESME' && (Math.abs(s.phi) > 60 * DEG || s.th < -25 * DEG)) { gec(c, 'TOPARLA', 'aşırı duruş'); }
    switch (c.mod) {
      case 'MOTOR': return modMotor(c, dt);
      case 'TAKSI': case 'CIKIS': return modTaksi(c, dt);
      case 'HIZALAN': return modHizalan(c, dt);
      case 'KALKIS': return modKalkis(c, dt);
      case 'TIRMANIS': case 'BEKLE': case 'SEYIR': case 'YAKLASMA': case 'SON': return modUcus(c, dt);
      case 'DUZLESME': return modDuzlesme(c, dt);
      case 'KOSU': return modKosu(c, dt);
      case 'SU_DON': return modSuDon(c, dt);
      case 'SU_KALKIS': return modSuKalkis(c, dt);
      case 'SU_TEMAS': return modSuTemas(c, dt);
      case 'TOPARLA': return modToparla(c, dt);
      case 'PAS': return modPas(c, dt);
      case 'ACIL': return modAcil(c, dt);
      default: ctl.thr = 0; ctl.brakeL = ctl.brakeR = 1; ctl.parking = true; ctl.ail = 0; ctl.elev = 0; ctl.rud = 0; return;
    }
  }
  function frenYok(ctl) { ctl.brakeL = 0; ctl.brakeR = 0; }
  function modMotor(c, dt) {
    const A = c.A, ctl = A.ctl;
    ctl.mixture = 1; ctl.mags = 3; ctl.thr = 0.12; ctl.parking = true; ctl.brakeL = ctl.brakeR = 1;
    if (!A.running) { ctl.starter = true; return; }
    if (c.modT > 1.5) { gec(c, sudaMi(c) ? 'SU_DON' : 'HIZALAN', 'motor çalıştı'); }
  }
  function sudaMi(c) { return !!(c.A.suda || (c.A.samandira && c.D.su(c.s.x, c.s.z))); }
  /* yerdeyken kalkış pistini ve gerekirse taksi yolunu bul */
  function modHizalan(c, dt) {
    const A = c.A, s = c.s, D = c.D, ctl = A.ctl;
    if (!c.kalkis) {
      const r = pistUstunde(D, s.x, s.z, 5);
      if (r) {
        const u0 = pistUcu(r, 0), u1 = pistUcu(r, 1);
        const e0 = Math.abs(wrap(Math.atan2(u0.dx, u0.dz) - s.psi)), e1 = Math.abs(wrap(Math.atan2(u1.dx, u1.dz) - s.psi));
        const u = e0 < e1 ? u0 : u1, kalan = u.L - ((s.x - u.tx) * u.dx + (s.z - u.tz) * u.dz);
        if (kalan > 400) { c.kalkis = u; } else { c.kalkis = u === u0 ? u1 : u0; }
      } else {
        // pistte değil: en yakın pistin rüzgâra göre ucuna taksi
        if (!D.graf) { olay(c, 'taksi ağı yok'); gec(c, 'DUR'); return; }
        let en = null, ed = 1e18;
        for (const rr of D.pistler) { const d = hyp((rr.x1 + rr.x2) / 2 - s.x, (rr.z1 + rr.z2) / 2 - s.z); if (d < ed && rr.L >= 450) { ed = d; en = rr; } }
        const w = c.ruzgar, uu = [pistUcu(en, 0), pistUcu(en, 1)].sort((a, b) => ruzgarBileseni(w, b.dx, b.dz).bas - ruzgarBileseni(w, a.dx, a.dz).bas)[0];
        const ri = D.pistler.indexOf(en);
        const bas = enYakin(D.graf, s.x, s.z);
        const hedefD = enYakin(D.graf, uu.tx, uu.tz, (n) => n.p && n.p.ri === ri);
        const yol = bas.i >= 0 && hedefD.i >= 0 ? aYildiz(D.graf, bas.i, hedefD.i) : null;
        if (!yol) { olay(c, 'taksi yolu bulunamadı'); gec(c, 'DUR'); return; }
        yol.unshift([s.x, s.z]);
        yol.push([uu.tx + uu.dx * 60, uu.tz + uu.dz * 60]);
        c.yol = yol; c.ti = 0; c.kalkis = uu; c.sonraki = 'HIZALAN';
        gec(c, 'TAKSI', uu.ad + ' pist başına');
        return;
      }
    }
    const u = c.kalkis, hd = Math.atan2(u.dx, u.dz), e = wrap(hd - s.psi);
    if (Math.abs(e) < 6 * DEG && s.gs < 3) { c.yol = null; gec(c, 'KALKIS', u.ad); return; }
    // yerinde dön: düşük gaz, tam dümen, iç tekere fren
    ctl.thr = clamp(0.3 + 0.1 * (2 - s.gs), 0.15, 0.45); ctl.rud = clamp(e * 3 - A.w[2], -1, 1);
    ctl.brakeL = e < -0.3 ? 0.7 : 0; ctl.brakeR = e > 0.3 ? 0.7 : 0; ctl.ail = 0; ctl.elev = 0;
    if (Math.abs(e) < 15 * DEG) { ctl.brakeL = ctl.brakeR = s.gs > 2 ? 0.5 : 0; ctl.thr = 0.18; }
  }
  /* yol izleme (pure pursuit), hız: düzde 7 m/s, dönüşte 3 m/s */
  function modTaksi(c, dt) {
    const A = c.A, s = c.s, ctl = A.ctl, y = c.yol;
    ctl.ail = 0; ctl.elev = 0; ctl.flapCmd = 0;
    while (c.ti < y.length - 1 && hyp(y[c.ti][0] - s.x, y[c.ti][1] - s.z) < 10) { c.ti++; }
    // 12 m ileri bakış noktası
    let lx = y[c.ti][0], lz = y[c.ti][1], kalanBak = 12 - hyp(lx - s.x, lz - s.z);
    for (let i = c.ti; i < y.length - 1 && kalanBak > 0; i++) {
      const sl = hyp(y[i + 1][0] - y[i][0], y[i + 1][1] - y[i][1]) || 1, k = Math.min(1, kalanBak / sl);
      lx = y[i][0] + (y[i + 1][0] - y[i][0]) * k; lz = y[i][1] + (y[i + 1][1] - y[i][1]) * k; kalanBak -= sl;
    }
    const e = wrap(Math.atan2(lx - s.x, lz - s.z) - s.psi);
    // önümüzdeki 30 m'de dönüş açısı
    let don = 0, top = 0;
    for (let i = c.ti; i < y.length - 2 && top < 30; i++) {
      const a1 = Math.atan2(y[i + 1][0] - y[i][0], y[i + 1][1] - y[i][1]), a2 = Math.atan2(y[i + 2][0] - y[i + 1][0], y[i + 2][1] - y[i + 1][1]);
      don = Math.max(don, Math.abs(wrap(a2 - a1))); top += hyp(y[i + 1][0] - y[i][0], y[i + 1][1] - y[i][1]);
    }
    const son = y[y.length - 1], dSon = hyp(son[0] - s.x, son[1] - s.z);
    let vT = don > 35 * DEG || Math.abs(e) > 30 * DEG ? AYAR.donusTaksi : AYAR.taksi;
    vT = Math.min(vT, 0.4 + dSon * 0.25);
    ctl.rud = clamp(e * 2.5 - A.w[2] * 0.8, -1, 1);
    c.tk.ithr = clamp(c.tk.ithr + 0.04 * (vT - s.gs) * dt, -0.1, 0.25);
    ctl.thr = clamp(0.22 + 0.1 * (vT - s.gs) + c.tk.ithr, 0, 0.6);
    const fren = s.gs > vT + 1.2 ? clamp((s.gs - vT) * 0.25, 0, 0.8) : 0;
    ctl.brakeL = fren + (e < -0.5 && s.gs < 4 ? 0.6 : 0); ctl.brakeR = fren + (e > 0.5 && s.gs < 4 ? 0.6 : 0);
    if (dSon < 5 && c.ti >= y.length - 2) {
      ctl.thr = 0; ctl.brakeL = ctl.brakeR = 0.8;
      if (s.gs < 0.8) {
        c.tk.ithr = 0;
        if (c.sonraki === 'PARK') { ctl.mixture = 0; olay(c, 'apronda durdu, motor kapatıldı'); gec(c, 'BITTI'); c.sonuc = c.sonuc || {}; c.sonuc.park = true; } else { gec(c, c.sonraki || 'DUR'); }
      }
    }
  }
  function modKalkis(c, dt) {
    const A = c.A, s = c.s, ctl = A.ctl, u = c.kalkis;
    if (A.samandira) { A.tekerAsagi = 1; }
    frenYok(ctl); ctl.thr = 1; ctl.flapCmd = 10;
    const rx = s.x - u.tx, rz = s.z - u.tz, along = rx * u.dx + rz * u.dz, xt = rx * u.dz - rz * u.dx;
    const hd = Math.atan2(u.dx, u.dz) - clamp(xt * 0.03, -0.15, 0.15);   // xt > 0: eksenin sağında → sola dön
    if (A.onGround) { yerDumeni(c, hd); ctl.ail = clamp(s.yanR * 0.08 - s.phi * 3, -1, 1); } else { koord(c); yatis(c, 0, dt); }
    if (s.kt < AYAR.vr) { ctl.elev = 0; } else { yunus(c, 8 * DEG, dt); }
    if (A.onGround && u.L - along < 250 && s.kt < AYAR.vr - 10) { ctl.thr = 0; ctl.brakeL = ctl.brakeR = 1; olay(c, 'kalkış iptal: pist yetmedi'); gec(c, 'DUR'); return; }
    if (!A.onGround && s.agl > 4) {
      c.cikis = { x: u.tx + u.dx * (u.L + 3500), z: u.tz + u.dz * (u.L + 3500) };
      c.tk.ithr = 0.4; c.tk.ip = 0.05; c.pPitch.i = 0;
      if (c.hedef) { rotaKur(c, c.hedef); }
      c.kalkisAgl = s.agl;
      gec(c, 'TIRMANIS', 'kalkış ' + Math.round(along) + ' m');
    }
  }
  /* havada: rota izleme + irtifa/hız profili */
  function modUcus(c, dt) {
    const A = c.A, s = c.s, ctl = A.ctl, f = c.fin;
    if (!f) { gec(c, 'TOPARLA', 'rota yok'); return; }
    const w = c.rota[c.ri], onceki = c.ri === 0 ? (c.rotaBas || { x: s.x, z: s.z }) : c.rota[c.ri - 1];
    let T = 18, bankMax = 25 * DEG, vD = AYAR.seyir, hD = c.seyirH, o = {};
    const sonAyak = c.ri === c.rota.length - 1;
    // final hattına göre konum
    const da = -((s.x - f.ax) * f.dx + (s.z - f.az) * f.dz), fxt = (s.x - f.ax) * f.dz - (s.z - f.az) * f.dx;
    const tan = Math.tan(AYAR.egim), glideH = f.ah + Math.max(da, 0) * tan;
    if (c.mod === 'TIRMANIS') {
      vD = AYAR.vy; ctl.flapCmd = s.agl > 120 ? 0 : 10;
      if (s.agl < 150) { bankMax = 15 * DEG; }
      if (s.agl > 300) { gec(c, 'SEYIR'); }
    }
    // güvenli irtifaya ulaşmadan dağa doğru gitme: kalkış meydanı üstünde dönerek tırman
    if ((c.mod === 'TIRMANIS' || c.mod === 'SEYIR') && c.ri <= 1 && c.t % 1 < dt) {
      const ileri = arazMaks(c.D, s.x, s.z, s.x + Math.sin(s.crs) * 5000, s.z + Math.cos(s.crs) * 5000, 300);
      if (ileri + 150 > s.h + 5000 * 0.06 && s.h < c.seyirH - 100 && !c.bekle) { c.bekle = { x: s.x, z: s.z }; gec(c, 'BEKLE', 'önde yüksek arazi'); }
    }
    if (c.mod === 'BEKLE') {
      vD = AYAR.vy; hD = c.seyirH;
      const b = c.bekle, R = 1500, ang = Math.atan2(s.x - b.x, s.z - b.z), dist = hyp(s.x - b.x, s.z - b.z);
      const crsD = ang + Math.PI / 2 + clamp((dist - R) / R, -1, 1) * 0.9;
      yatis(c, clamp(2.2 * wrap(crsD - s.crs), -25 * DEG, 25 * DEG), dt); koord(c);
      tecs(c, hD, vD, dt, {});
      if (s.h > c.seyirH - 80) { c.bekle = null; gec(c, 'SEYIR', 'güvenli irtifa'); }
      return;
    }
    if (c.mod === 'SEYIR' && w && w.ad === 'FAF') { gec(c, 'YAKLASMA'); }
    if (c.mod === 'SEYIR') { ctl.flapCmd = 0; }
    if (c.mod === 'YAKLASMA') {
      vD = AYAR.yaklasma; ctl.flapCmd = 10;
      if (A.samandira) { A.tekerAsagi = f.su ? 0 : 1; }
    }
    if (c.mod === 'SEYIR' || c.mod === 'YAKLASMA' || c.mod === 'TIRMANIS') {
      // sürekli alçalma: IAF irtifasına 3,2° profil
      let kalan = 0, px = s.x, pz = s.z, iafH = c.seyirH;
      for (let i = c.ri; i < c.rota.length; i++) { const q = c.rota[i]; kalan += hyp(q.x - px, q.z - pz); px = q.x; pz = q.z; if (q.ad === 'IAF') { iafH = q.h; break; } if (q.ad === 'FAF') { iafH = q.h; break; } }
      const prof = iafH + kalan * Math.tan(3.2 * DEG);
      hD = Math.max(Math.min(c.seyirH, prof), Math.min(c.seyirH, c.arazMaks + AYAR.arazPay));
      if (w && w.ad === 'FAF') { hD = Math.max(w.h, Math.min(hD, glideH)); }
    }
    if (sonAyak) {
      if (c.mod !== 'SON') { gec(c, 'SON', f.ad); }
      T = 14; vD = AYAR.son; ctl.flapCmd = da < 4500 ? 30 : 20; hD = glideH; o.hdotFF = -s.gs * tan; o.kh = 0.25; o.inis = 5;
      if (s.agl < 150) { bankMax = 15 * DEG; }
      if (A.samandira) { A.tekerAsagi = f.su ? 0 : 1; }
      // dengesiz yaklaşma → pas geç
      if (s.agl < 120 && s.agl > 8 && (Math.abs(fxt) > (f.su ? 60 : 40) || s.kt < AYAR.son - 9 || s.kt > AYAR.son + 18 || s.h < glideH - 25 || Math.abs(wrap(Math.atan2(f.dx, f.dz) - s.crs)) > 25 * DEG)) {
        gec(c, 'PAS', 'dengesiz yaklaşma'); c.pas++; return;
      }
      const gearH = s.agl;
      if (gearH < Math.max(9, -s.vy * 3.2) && da < 1500) { gec(c, 'DUZLESME'); return; }
    }
    let g;
    if (sonAyak) { g = l1(c, f.ax - f.dx * AYAR.finalFaf, f.az - f.dz * AYAR.finalFaf, f.ax + f.dx * 2000, f.az + f.dz * 2000, T); } else { g = l1(c, onceki.x, onceki.z, w.x, w.z, T); }
    yatis(c, clamp(g.phi, -bankMax, bankMax), dt); koord(c);
    tecs(c, hD, vD, dt, o);
    // ara nokta geçişi
    if (!sonAyak && (g.kalan < Math.max(250, s.gs * 4) || g.along > g.L)) { c.ri++; }
  }
  function modDuzlesme(c, dt) {
    const A = c.A, s = c.s, ctl = A.ctl, f = c.fin;
    const g = l1(c, f.ax - f.dx * 4000, f.az - f.dz * 4000, f.ax + f.dx * 3000, f.az + f.dz * 3000, 10);
    const hd = Math.atan2(f.dx, f.dz);
    yatis(c, clamp(g.phi, -6 * DEG, 6 * DEG), dt);
    // burnu pist eksenine çevir (yan rüzgârda yengeç açısını kaldır)
    ctl.rud = s.agl < 3 ? clamp(wrap(hd - s.psi) * 3 - A.w[2], -1, 1) : clamp(-A.slip * 6, -1, 1);
    const hdotD = -(0.2 + 0.1 * Math.max(s.agl, 0));
    // şamandırada kuyruk suya değmesin: burun en çok 6°
    c.sonVy = s.vy;
    tecs(c, s.h + hdotD, AYAR.son - 5, dt, { w: 0, hdotFF: hdotD, kh: 0, thMin: -2 * DEG, thMax: (f.su ? 6 : 11) * DEG, thrMax: s.agl < 1.5 ? 0 : 0.3 });
    if (s.agl < 1.5) { ctl.thr = 0; }
    if (A.onGround || A.suda) {
      c.sonuc = { temas: Math.max(-c.sonVy, 0) / 0.3048 * 60, xt: g.xt, da: -((s.x - f.ax) * f.dx + (s.z - f.az) * f.dz), su: !!A.suda };
      gec(c, A.suda ? 'SU_TEMAS' : 'KOSU', 'temas');
    }
    if (s.agl > 25) { gec(c, 'PAS', 'düzleşmede yükseldi'); c.pas++; }
  }
  function modKosu(c, dt) {
    const A = c.A, s = c.s, ctl = A.ctl, f = c.fin, D = c.D;
    ctl.thr = 0; ctl.flapCmd = 0;
    ctl.ail = clamp(s.yanR * 0.08 * Math.min(1, s.kt / 30) - s.phi * 3, -1, 1);   // kanadı rüzgâra ver
    const xt = (s.x - f.ax) * f.dz - (s.z - f.az) * f.dx;
    yerDumeni(c, Math.atan2(f.dx, f.dz) - clamp(xt * 0.03, -0.2, 0.2));
    ctl.elev = s.kt > 45 ? -0.2 : 0;
    const fren = c.modT > 1.5 && s.kt < 50 ? 0.7 : 0; ctl.brakeL = ctl.brakeR = fren;
    if (s.gs < 5) {
      // pistten çıkış ve apron yolu (bir kez aranır)
      const yol = D.graf && !c.cikisDenendi && A.running ? cikisYolu(c) : null;
      c.cikisDenendi = true;
      if (yol) { c.yol = yol; c.ti = 0; c.sonraki = 'PARK'; ctl.brakeL = ctl.brakeR = 0; gec(c, 'CIKIS', 'apron'); }
      else { ctl.brakeL = ctl.brakeR = 1; if (s.gs < 0.5) { olay(c, 'pistte durdu (taksi yolu yok)'); gec(c, 'BITTI'); } }
    }
  }
  function cikisYolu(c) {
    const D = c.D, s = c.s, f = c.fin;
    if (!f.u || !D.apron || !D.apron.length) { return null; }
    const ri = D.pistler.indexOf(f.u.r);
    const ap = D.apron.slice().sort((a, b) => hyp(a[0] - s.x, a[1] - s.z) - hyp(b[0] - s.x, b[1] - s.z))[0];
    if (hyp(ap[0] - s.x, ap[1] - s.z) > 6000) { return null; }
    const ileriA = (s.x - f.u.tx) * f.dx + (s.z - f.u.tz) * f.dz;
    const bas = enYakin(D.graf, s.x + f.dx * 20, s.z + f.dz * 20, (n) => n.p && n.p.ri === ri && ((n.x - f.u.tx) * f.dx + (n.z - f.u.tz) * f.dz) >= ileriA - 5);
    const son = enYakin(D.graf, ap[0], ap[1], (n) => !n.p);
    if (bas.i < 0 || son.i < 0) { return null; }
    const yol = aYildiz(D.graf, bas.i, son.i);
    if (!yol) { return null; }
    yol.unshift([s.x, s.z]);
    return yol;
  }
  /* suda: önce önü açık suya dön, sonra kalkış */
  function modSuDon(c, dt) {
    const A = c.A, s = c.s, ctl = A.ctl, D = c.D;
    A.tekerAsagi = 0; frenYok(ctl);
    if (!c.suYon) {
      const w = c.ruzgar, wl = hyp(w[0], w[1]), b0 = wl > 2 ? Math.atan2(-w[0], -w[1]) : s.psi;
      for (const da of [0, 30, -30, 60, -60, 90, -90, 120, -120, 150, -150, 180]) {
        const b = b0 + da * DEG;
        if (serbestSu(D, s.x, s.z, Math.sin(b), Math.cos(b), 0, 1300)) { c.suYon = b; break; }
      }
      if (c.suYon === undefined || c.suYon === null) { olay(c, 'kalkış için açık su yok'); gec(c, 'DUR'); return; }
    }
    const e = wrap(c.suYon - s.psi);
    ctl.rud = clamp(e * 3, -1, 1); ctl.thr = Math.abs(e) > 10 * DEG ? 0.35 : 0.2; ctl.elev = -0.3; ctl.ail = 0;
    if (Math.abs(e) < 8 * DEG && A.tekerKonum < 0.05) { gec(c, 'SU_KALKIS', 'açık su'); c.suBas = { x: s.x, z: s.z }; }
  }
  function modSuKalkis(c, dt) {
    const A = c.A, s = c.s, ctl = A.ctl;
    A.tekerAsagi = 0; frenYok(ctl); ctl.thr = 1; ctl.flapCmd = 20;
    const e = wrap(c.suYon - s.psi);
    if (A.suda) { ctl.rud = clamp(e * 4 - A.w[2] * 1.5, -1, 1); ctl.ail = 0; } else { koord(c); yatis(c, 0, dt); }
    if (s.kt < 25) { ctl.elev = -0.6; } else if (s.kt < 50) { ctl.elev = -0.05; } else { yunus(c, 7 * DEG, dt); }
    if (!A.suda && s.agl > 3) {
      c.kalkis = null; c.cikis = { x: s.x + Math.sin(c.suYon) * 3500, z: s.z + Math.cos(c.suYon) * 3500 };
      c.tk.ithr = 0.4; c.tk.ip = 0.05; c.suYon = null;
      if (c.hedef) { rotaKur(c, c.hedef); }
      gec(c, 'TIRMANIS', 'sudan kalkış ' + Math.round(hyp(s.x - c.suBas.x, s.z - c.suBas.z)) + ' m');
    }
  }
  function modSuTemas(c, dt) {
    const A = c.A, s = c.s, ctl = A.ctl;
    ctl.thr = 0; ctl.elev = -0.3; ctl.ail = 0; ctl.flapCmd = 0;
    yerDumeni(c, Math.atan2(c.fin.dx, c.fin.dz));
    // rölantide pervane hâlâ ≈10 kn iter: yavaşlayınca motor kapatılır (gerçek deniz uçağı usulü)
    if (s.gs < 6) { ctl.mixture = 0; }
    if (s.gs < 1.5) { olay(c, 'suda durdu, motor kapatıldı'); gec(c, 'BITTI'); }
  }
  function modToparla(c, dt) {
    const A = c.A, s = c.s, ctl = A.ctl;
    yatis(c, 0, dt); koord(c);
    yunus(c, s.kt < 55 ? -3 * DEG : 3 * DEG, dt);
    if (A.running) { ctl.thr = s.kt < 75 ? 1 : (s.kt > 110 ? 0 : 0.6); }
    ctl.flapCmd = s.kt > 85 ? 0 : ctl.flapCmd;
    if (Math.abs(s.phi) < 10 * DEG && Math.abs(s.th) < 12 * DEG && s.kt > 60 && c.modT > 1) {
      if (c.hedef && rotaKur(c, c.hedef, 'toparlandı')) { gec(c, 'SEYIR'); } else { gec(c, 'SEYIR'); }
    }
  }
  function modPas(c, dt) {
    const A = c.A, s = c.s, ctl = A.ctl, f = c.fin;
    ctl.thr = 1; ctl.flapCmd = s.agl > 150 ? 0 : (s.agl > 60 ? 10 : 20);
    const g = l1(c, f.ax - f.dx * 3000, f.az - f.dz * 3000, f.ax + f.dx * 6000, f.az + f.dz * 6000, 18);
    yatis(c, clamp(g.phi, -15 * DEG, 15 * DEG), dt); koord(c);
    yunus(c, s.kt < 60 ? 3 * DEG : 7 * DEG, dt);
    if (s.agl > 250) {
      if (c.pas > 2) {
        // başka meydana yönel
        const eski = f.u ? f.u.r : null, liste = c.D.pistler.filter((r) => r !== eski && r.L >= 600 && (!eski || r.meydan !== eski.meydan));
        liste.sort((a, b) => hyp((a.x1 + a.x2) / 2 - s.x, (a.z1 + a.z2) / 2 - s.z) - hyp((b.x1 + b.x2) / 2 - s.x, (b.z1 + b.z2) / 2 - s.z));
        if (liste.length) { c.hedef = { tip: 'pist', r: liste[0] }; c.pas = 0; }
      }
      c.cikis = null;
      if (rotaKur(c, c.hedef, c.pas ? 'pas geçme ' + c.pas : 'başka meydan')) { c.tk.ithr = 0.3; gec(c, 'SEYIR'); }
    }
  }
  /* motor arızası: süzülme menzilindeki en yakın pist (amfibide su), yoksa düz tarlaya */
  function modAcil(c, dt) {
    const A = c.A, s = c.s, ctl = A.ctl, D = c.D;
    ctl.thr = 0;
    // seçilmiş bir pist hedefi, süzülme oranı 9'la bile ulaşılamaz olmadıkça bırakılmaz
    const dA = c.acil ? hyp(c.acil.ax - s.x, c.acil.az - s.z) : 1e9;
    const tut = c.acil && !c.acil.tarla && (dA < 3000 || dA < Math.max(s.agl, 0) * 12);
    if (!tut && (!c.acil || c.acilT <= 0)) {
      c.acilT = 2;
      const menzil = Math.max(s.agl, 0) * 7;
      let en = null;
      for (const r of D.pistler) {
        if (r.L < 350) { continue; }
        for (const uc of [0, 1]) {
          const u = pistUcu(r, uc), ax = u.tx + u.dx * Math.min(200, u.L * 0.2), az = u.tz + u.dz * Math.min(200, u.L * 0.2);
          const d = hyp(ax - s.x, az - s.z) + 600;
          if (d < menzil && (!en || d < en.d)) { en = { d: d, ax: ax, az: az, dx: u.dx, dz: u.dz, ah: u.th, ad: u.ad, u: u }; }
        }
      }
      if (!en && A.samandira) {
        for (let r = 400; r < menzil && !en; r += 400) {
          for (let k = 0; k < 16; k++) {
            const a = s.crs + k / 16 * 2 * Math.PI, x = s.x + Math.sin(a) * r, z = s.z + Math.cos(a) * r;
            if (serbestSu(D, x, z, Math.sin(a), Math.cos(a), 400, 400)) { en = { d: r, ax: x, az: z, dx: Math.sin(a), dz: Math.cos(a), ah: 0, ad: 'su (acil)', su: true }; break; }
          }
        }
      }
      if (!en) { en = { d: 0, ax: s.x + Math.sin(s.crs) * 5000, az: s.z + Math.cos(s.crs) * 5000, dx: Math.sin(s.crs), dz: Math.cos(s.crs), ah: D.yer(s.x, s.z), ad: 'tarla (acil)', tarla: true }; }
      if (!c.acil || c.acil.ad !== en.ad) { olay(c, 'acil iniş hedefi: ' + en.ad); }
      c.acil = en; c.fin = { su: !!en.su, ax: en.ax, az: en.az, dx: en.dx, dz: en.dz, ah: en.ah, ad: en.ad, u: en.u };
    }
    c.acilT -= dt;
    const f = c.fin, d = hyp(f.ax - s.x, f.az - s.z);
    // fazla yüksekse son yaklaşmanın başında 700 m'lik dairede irtifa erit (süzülme ≈7°)
    if (!c.acil.tarla) {
      const fx = f.ax - f.dx * 2500, fz = f.az - f.dz * 2500, dF = hyp(fx - s.x, fz - s.z);
      const fazla = (s.h - f.ah) - (dF + 2500) * Math.tan(7 * DEG);
      if (fazla > 120 && dF < 3000) { c.acilDon = true; } else if (fazla < 30) { c.acilDon = false; }
      if (c.acilDon) {
        const R = 700, ang = Math.atan2(s.x - fx, s.z - fz), dist = hyp(s.x - fx, s.z - fz);
        const crsD = ang + Math.PI / 2 + clamp((dist - R) / R, -1, 1) * 0.9;
        yatis(c, clamp(2.2 * wrap(crsD - s.crs), -25 * DEG, 25 * DEG), dt); koord(c);
        ctl.flapCmd = 0; tecs(c, s.h, AYAR.suzulus, dt, { motorYok: true });
        return;
      }
    }
    let g;
    const hizali = Math.abs(wrap(Math.atan2(f.dx, f.dz) - s.crs)) < 35 * DEG && Math.abs((s.x - f.ax) * f.dz - (s.z - f.az) * f.dx) < 250;
    if (d > 2700 && !hizali && !c.acil.tarla) { g = l1(c, s.x, s.z, f.ax - f.dx * 2500, f.az - f.dz * 2500, 18); if (g.kalan < 500) { g = l1(c, f.ax - f.dx * 2500, f.az - f.dz * 2500, f.ax, f.az, 17); } }
    else { g = l1(c, f.ax - f.dx * 3000, f.az - f.dz * 3000, f.ax + f.dx * 2000, f.az + f.dz * 2000, 17); }
    yatis(c, clamp(g.phi, -20 * DEG, 20 * DEG), dt); koord(c);
    const yuksek = s.h - f.ah > Math.max(d, 1) * Math.tan(5 * DEG);
    ctl.flapCmd = d < 2500 && yuksek ? 30 : (d < 1200 ? 20 : 0);
    tecs(c, s.h, AYAR.suzulus, dt, { motorYok: true });
    if (A.samandira) { A.tekerAsagi = f.su ? 0 : 1; }
    if (s.agl < Math.max(9, -s.vy * 3.2)) { gec(c, 'DUZLESME', 'acil'); }
  }

  return { AYAR: AYAR, MOD_AD: MOD_AD, yeni: yeni, basla: basla, adim: adim, rotaKur: rotaKur, grafKur: grafKur, aYildiz: aYildiz, enYakin: enYakin,
    pistUcu: pistUcu, finalKur: finalKur, menzilKm: menzilKm, olay: olay };
})();
if (typeof module !== 'undefined') { module.exports = OTONOM_CEK; }
