/* ============================ SES ============================
   Gerçek C172 kayıtları (c172p, GPL-2.0): motor rölanti ve tam güç döngüleri devire göre çapraz
   geçişle ve perde kaydırarak, marş, stall uyarısı, flap motoru, lastik yuvarlanma ve ciyaklama,
   trim, cayro. Sentez: rüzgâr hışırtısı (hıza göre), yağmur, gök gürültüsü. Kokpitte dış sesler
   kabinden geçmiş gibi alçak geçiren süzgeçle boğulur; dış kamerada motor sesi uçağın konumuna göre
   sağa sola kayar ve uzaklıkla azalır. Tarayıcılar sesi yalnız bir tıklama ya da tuştan sonra açar. */
const SES = { ctx: null, buf: Object.create(null), n: null, on: true, hacim: 0.85, kokpit: false, hazir: false };
function sesBaslat() {
  if (SES.ctx) { if (SES.ctx.state === 'suspended') { SES.ctx.resume(); } return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) { return; }
  try { SES.ctx = new AC(); } catch (e) { return; }
  const ctx = SES.ctx;
  const master = ctx.createGain(); master.gain.value = 0;
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -12; comp.ratio.value = 3.5; comp.knee.value = 10;
  master.connect(comp); comp.connect(ctx.destination);
  const cabin = ctx.createBiquadFilter(); cabin.type = 'lowpass'; cabin.frequency.value = 20000; cabin.Q.value = 0.4;
  cabin.connect(master);
  const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain();
  const ext = ctx.createGain(); ext.connect(pan); pan.connect(cabin);
  SES.n = { master: master, cabin: cabin, pan: pan, ext: ext };
  const p = veriHazir('ses');
  const jobs = [];
  if (p) {
    for (const k of Object.keys(p.index)) {
      const b = veriParca('ses', k);
      const copy = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
      jobs.push(ctx.decodeAudioData(copy).then((ab) => { SES.buf[k] = ab; }).catch(() => {}));
    }
  }
  SES.noise = { white: noiseBuffer(ctx, 'white'), pink: noiseBuffer(ctx, 'pink'), brown: noiseBuffer(ctx, 'brown') };
  Promise.all(jobs).then(() => { sesDongulerKur(); SES.hazir = true; });
}
function sesDongu(name, dest, rate) {
  const ctx = SES.ctx, b = SES.buf[name];
  if (!b) { return null; }
  const s = ctx.createBufferSource(); s.buffer = b; s.loop = true;
  const g = ctx.createGain(); g.gain.value = 0;
  s.connect(g); g.connect(dest || SES.n.ext);
  s.playbackRate.value = rate || 1;
  s.start(0, Math.random() * b.duration * 0.9);
  return { s: s, g: g };
}
function sesGurultu(type, filt, f, q, dest) {
  const ctx = SES.ctx;
  const s = ctx.createBufferSource(); s.buffer = SES.noise[type]; s.loop = true;
  const fl = ctx.createBiquadFilter(); fl.type = filt; fl.frequency.value = f; fl.Q.value = q;
  const g = ctx.createGain(); g.gain.value = 0;
  s.connect(fl); fl.connect(g); g.connect(dest || SES.n.cabin);
  s.start(0, Math.random() * 2);
  return { s: s, f: fl, g: g };
}
function sesDongulerKur() {
  const n = SES.n;
  n.idle = sesDongu('engine-idle'); n.full = sesDongu('engine');
  n.stall = sesDongu('stall2', n.master); n.flap = sesDongu('flaps-motor'); n.gyro = sesDongu('gyro', n.master);
  n.tAsf = sesDongu('tires-rolling-asphalt'); n.tGra = sesDongu('tires-rolling-gravel');
  n.wind = sesGurultu('pink', 'bandpass', 600, 0.6); n.windHi = sesGurultu('white', 'bandpass', 2400, 1.2);
  n.rain = sesGurultu('white', 'highpass', 3000, 0.7);
  n.prop = sesGurultu('brown', 'lowpass', 180, 0.9, n.ext);
}
function sesTek(name, vol, dest) {
  if (!SES.hazir || !SES.buf[name]) { return; }
  const ctx = SES.ctx, s = ctx.createBufferSource(); s.buffer = SES.buf[name];
  const g = ctx.createGain(); g.gain.value = vol === undefined ? 1 : vol;
  s.connect(g); g.connect(dest || SES.n.ext);
  s.start();
}
SES.gokGurultusu = function (delay, strength) {
  if (!SES.ctx || !SES.n) { return; }
  const ctx = SES.ctx, s = ctx.createBufferSource();
  s.buffer = SES.noise.brown;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 160 + strength * 140;
  const g = ctx.createGain(), t0 = ctx.currentTime + delay;
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.linearRampToValueAtTime(1.6 * strength, t0 + 0.08);
  g.gain.exponentialRampToValueAtTime(0.4 * strength, t0 + 0.9);
  g.gain.exponentialRampToValueAtTime(0.001, t0 + 5.0);
  s.connect(lp); lp.connect(g); g.connect(SES.n.cabin);
  s.start(t0, Math.random() * 1.5); s.stop(t0 + 5.1);
};
const _SES = { lastTouch: null, flapPrev: 0, wasRunning: true, started: false };
function sesGuncelle(A, dt, kokpit, paused) {
  if (!SES.hazir) { return; }
  const n = SES.n, t = SES.ctx.currentTime;
  const tc = 0.06;
  n.master.gain.setTargetAtTime(SES.on && !paused ? SES.hacim : 0, t, 0.12);
  n.cabin.frequency.setTargetAtTime(kokpit ? 2300 : 18000, t, 0.1);
  // engine: crossfade idle <-> full by rpm, pitch follows rpm, loudness follows power
  const rpm = A.rpm;
  const x = clamp((rpm - 900) / 1300, 0, 1);
  const pw = clamp(A.power / (180 * 745.7), 0, 1);
  const loud = rpm < 60 ? 0 : (0.35 + 0.65 * Math.sqrt(pw)) * clamp(rpm / 500, 0, 1);
  if (n.idle) { n.idle.g.gain.setTargetAtTime((1 - x) * loud * 0.9, t, tc); n.idle.s.playbackRate.setTargetAtTime(clamp(rpm / 700, 0.3, 2.2), t, tc); }
  if (n.full) { n.full.g.gain.setTargetAtTime(x * loud * 1.0, t, tc); n.full.s.playbackRate.setTargetAtTime(clamp(rpm / 2350, 0.5, 1.6), t, tc); }
  if (n.prop) { n.prop.g.gain.setTargetAtTime(loud * 0.35, t, tc); n.prop.f.frequency.setTargetAtTime(80 + rpm / 60 * 2 * 1.2, t, tc); }
  // external view: pan and distance
  if (n.pan.pan) {
    let panv = 0, dist = 0;
    if (!kokpit) {
      const v = cam.view, rx = v[0], rz = v[8];
      const dx = A.pos[1] - cam.pos[0], dz = A.pos[0] - cam.pos[2], dy = -A.pos[2] - cam.pos[1];
      dist = Math.hypot(dx, dy, dz);
      panv = clamp((dx * rx + dz * rz) / Math.max(dist, 1) * -1, -1, 1) * 0.8;
    }
    n.pan.pan.setTargetAtTime(panv, t, 0.05);
    n.ext.gain.setTargetAtTime(kokpit ? 1.0 : clamp(18 / Math.max(dist, 12), 0.05, 1.0) * 1.3, t, 0.1);
  }
  // wind over the airframe
  const q = A.tas;
  n.wind.g.gain.setTargetAtTime(clamp(q * q * 0.00012, 0, 0.9) * (kokpit ? 0.8 : 1.2), t, 0.15);
  n.wind.f.frequency.setTargetAtTime(300 + q * 12, t, 0.2);
  n.windHi.g.gain.setTargetAtTime(clamp((q - 30) * 0.004, 0, 0.18) + clamp(Math.abs(A.beta) * 0.6, 0, 0.15), t, 0.15);
  n.rain.g.gain.setTargetAtTime(HAVA.yagmur * (kokpit ? 0.55 : 0.3), t, 0.4);
  // stall horn (cockpit only, loud and unmistakable)
  if (n.stall) { n.stall.g.gain.setTargetAtTime(A.stallWarn * (kokpit ? 0.55 : 0.12), t, 0.04); }
  if (n.gyro) { n.gyro.g.gain.setTargetAtTime(kokpit ? 0.05 : 0, t, 0.3); }
  // flaps motor while moving
  const fm = Math.abs(A.flap - A.ctl.flapCmd) > 0.3;
  if (n.flap) { n.flap.g.gain.setTargetAtTime(fm ? 0.35 : 0, t, 0.05); }
  // tyres
  const gs = Math.hypot(A.vel[0], A.vel[1]);
  const roll = A.onGround ? clamp(gs / 25, 0, 1) : 0;
  const grav = A.surface !== 'asfalt' && A.surface !== 'beton';
  if (n.tAsf) { n.tAsf.g.gain.setTargetAtTime(grav ? 0 : roll * 0.4, t, 0.08); n.tAsf.s.playbackRate.setTargetAtTime(0.7 + roll * 0.6, t, 0.1); }
  if (n.tGra) { n.tGra.g.gain.setTargetAtTime(grav ? roll * 0.5 : 0, t, 0.08); }
  if (A.lastTouch && A.lastTouch !== _SES.lastTouch) {
    _SES.lastTouch = A.lastTouch;
    if (!grav && gs > 15) { sesTek('tires-screech-asphalt', clamp(A.lastTouch.vs * 0.5, 0.15, 0.9)); }
  }
  if (_SES.wasRunning && !A.running && rpm > 300) { sesTek('engine-cut', 0.6); }
  _SES.wasRunning = A.running;
}
