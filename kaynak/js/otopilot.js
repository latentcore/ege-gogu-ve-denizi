/* ============================ OTOPİLOT ============================
   Basit ama gerçek uçak otopilotu gibi çalışan kademeli kontrol: kanat yatıklığı -> eleron,
   yunuslama -> irtifa dümeni (trim yavaşça yükü alır), yön tutma -> yatış hedefi,
   irtifa / hız / dikey hız -> yunuslama hedefi, koordinasyon -> dümen. Oyunda (AP tuşu),
   görev betiklerinde ve fizik doğrulama testlerinde aynı kod kullanılır. */
const OTOPILOT = (function () {
  'use strict';
  const clamp = (v, a, b) => (v < a ? a : (v > b ? b : v));
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  function pid(kp, ki, kd, lo, hi) {
    return { kp: kp, ki: ki, kd: kd, lo: lo, hi: hi, i: 0, prev: null,
      run(err, dt, rate) {
        this.i = clamp(this.i + err * dt * this.ki, this.lo, this.hi);
        const d = rate !== undefined ? rate : (this.prev === null ? 0 : (err - this.prev) / Math.max(dt, 1e-4));
        this.prev = err;
        return clamp(this.kp * err + this.i - this.kd * (rate !== undefined ? rate : -d), this.lo, this.hi);
      }, reset() { this.i = 0; this.prev = null; } };
  }
  function create() {
    return {
      on: false,
      mode: { lat: 'wings', vert: 'pitch' },  // lat: wings|hdg|roll ; vert: pitch|alt|ias|vs
      tgt: { hdg: 0, alt: 0, ias: 0, vs: 0, pitch: 0, roll: 0 },
      autoThrottle: false, tgtIas: 0,
      cRoll: pid(1.6, 0.25, 0.25, -1, 1),
      cPitch: pid(2.6, 1.4, 0.55, -1, 1),
      cYaw: pid(3.0, 0.0, 0.0, -1, 1),
      cThr: pid(0.12, 0.03, 0, 0, 1),
      cIas: pid(0.012, 0.0015, 0, -0.25, 0.25),
      cAlt: pid(0.0022, 0.0, 0, -0.3, 0.3),
      cVs: pid(0.05, 0.01, 0, -0.25, 0.25),
    };
  }
  /* writes A.ctl.{ail, elev, rud, thr}; returns nothing */
  function step(AP, A, dt) {
    const e = FDM.euler(A);
    // ---- vertical ----
    let pitchT = AP.tgt.pitch;
    if (AP.mode.vert === 'alt') {
      const h = -A.pos[2];
      const vsT = clamp((AP.tgt.alt - h) * 0.12, -4.0, 4.0);
      pitchT = clamp(0.03 + AP.cVs.run(vsT - (-A.vel[2]), dt), -0.25, 0.25);
    } else if (AP.mode.vert === 'vs') {
      pitchT = clamp(0.03 + AP.cVs.run(AP.tgt.vs - (-A.vel[2]), dt), -0.25, 0.3);
    } else if (AP.mode.vert === 'ias') {
      // speed on pitch: too fast -> nose up
      pitchT = clamp(-AP.cIas.run(AP.tgt.ias - A.ias, dt) * 1.0 + 0.05, -0.3, 0.35);
    }
    AP.pitchT = pitchT;
    A.ctl.elev = -AP.cPitch.run(pitchT - e.pitch, dt, A.w[1]);
    // ---- lateral ----
    let rollT = AP.tgt.roll;
    if (AP.mode.lat === 'wings') { rollT = 0; }
    if (AP.mode.lat === 'hdg') { rollT = clamp(wrap(AP.tgt.hdg - e.heading) * 1.4, -0.42, 0.42); }
    A.ctl.ail = AP.cRoll.run(rollT - e.roll, dt, A.w[0]);
    // coordinated rudder (null the slip ball)
    A.ctl.rud = clamp(-A.slip * 6.0 + (A.onGround ? 0 : 0), -1, 1);
    // ---- auto throttle ----
    if (AP.autoThrottle) { A.ctl.thr = AP.cThr.run(AP.tgtIas - A.ias, dt); }
  }
  return { create: create, step: step, pid: pid };
})();
if (typeof module !== 'undefined') { module.exports = OTOPILOT; }
