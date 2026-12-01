/* ---- Lodos Denizi v10 motorundan alınan çekirdek (aynı yazar: Claude). Uyarlamalar diğer dosyalarda. ---- */

const APP = { version: '5.0.0-sinirsiz', log: [] };
function fatal(msg, detail) {
  const el = document.getElementById('fatal');
  document.getElementById('fatalMsg').textContent = msg;
  document.getElementById('fatalLog').textContent =
    (detail || '') + (APP.log.length ? '\n\n--- günlük ---\n' + APP.log.join('\n') : '');
  el.classList.add('on');
  document.getElementById('boot').classList.add('gone');
  console.error(msg, detail);
}
function note(s) { APP.log.push(s); }

const CAPS = { webgpu: !!(navigator.gpu), webgl2: false, colorFloat: false, colorHalfFloat: false,
  floatLinear: false, aniso: 0, maxTexSize: 0, renderer: 'unknown', debugInfo: null };


/* ============================ §1 MATH ============================ */
const V3 = {
  set: (o, x, y, z) => { o[0] = x; o[1] = y; o[2] = z; return o; },
  add: (o, a, b) => V3.set(o, a[0] + b[0], a[1] + b[1], a[2] + b[2]),
  sub: (o, a, b) => V3.set(o, a[0] - b[0], a[1] - b[1], a[2] - b[2]),
  scale: (o, a, s) => V3.set(o, a[0] * s, a[1] * s, a[2] * s),
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  len: (a) => Math.hypot(a[0], a[1], a[2]),
  cross: (o, a, b) => V3.set(o, a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]),
  norm: (o, a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return V3.scale(o, a, 1 / l); },
};
const M4 = {
  create: () => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]),
  identity(o) { o.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); return o; },
  mul(o, a, b) {
    const t = M4._t;
    for (let c = 0; c < 4; c++) {
      const b0 = b[c * 4], b1 = b[c * 4 + 1], b2 = b[c * 4 + 2], b3 = b[c * 4 + 3];
      t[c * 4]     = a[0] * b0 + a[4] * b1 + a[8]  * b2 + a[12] * b3;
      t[c * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9]  * b2 + a[13] * b3;
      t[c * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
      t[c * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
    }
    o.set(t); return o;
  },
  _t: new Float32Array(16),
  _b: new Float32Array(16),
  _n: new Float32Array(16),
  perspective(o, fovy, aspect, near, far) {
    const f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
    o.set([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0]);
    return o;
  },
  ortho(o, l, r, b, t, n, f) {
    o.set([2 / (r - l), 0, 0, 0, 0, 2 / (t - b), 0, 0, 0, 0, -2 / (f - n), 0,
           -(r + l) / (r - l), -(t + b) / (t - b), -(f + n) / (f - n), 1]);
    return o;
  },
  lookAt(o, eye, center, up) {
    const z = V3.norm([0, 0, 0], V3.sub([0, 0, 0], eye, center));
    let x = V3.cross([0, 0, 0], up, z);
    if (V3.len(x) < 1e-6) { x = V3.cross([0, 0, 0], [0, 0, 1], z); }
    V3.norm(x, x);
    const y = V3.cross([0, 0, 0], z, x);
    o.set([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0,
           -V3.dot(x, eye), -V3.dot(y, eye), -V3.dot(z, eye), 1]);
    return o;
  },
  compose(o, pos, yaw, pitch, roll, scale) {
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch),
          cr = Math.cos(roll), sr = Math.sin(roll), s = scale === undefined ? 1 : scale;
    const m00 = cy * cr + sy * sp * sr, m01 = cp * sr, m02 = -sy * cr + cy * sp * sr;
    const m10 = -cy * sr + sy * sp * cr, m11 = cp * cr, m12 = sy * sr + cy * sp * cr;
    const m20 = sy * cp, m21 = -sp, m22 = cy * cp;
    o.set([m00 * s, m01 * s, m02 * s, 0, m10 * s, m11 * s, m12 * s, 0,
           m20 * s, m21 * s, m22 * s, 0, pos[0], pos[1], pos[2], 1]);
    return o;
  },
  invert(o, m) {
    const a = m, b = M4._b;
    const a00 = a[0], a01 = a[1], a02 = a[2], a03 = a[3], a10 = a[4], a11 = a[5], a12 = a[6], a13 = a[7],
          a20 = a[8], a21 = a[9], a22 = a[10], a23 = a[11], a30 = a[12], a31 = a[13], a32 = a[14], a33 = a[15];
    const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10,
          b03 = a01 * a12 - a02 * a11, b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12,
          b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30, b08 = a20 * a33 - a23 * a30,
          b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
    let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
    if (!det) { return M4.identity(o); }
    det = 1 / det;
    b[0] = (a11 * b11 - a12 * b10 + a13 * b09) * det;  b[1] = (a02 * b10 - a01 * b11 - a03 * b09) * det;
    b[2] = (a31 * b05 - a32 * b04 + a33 * b03) * det;  b[3] = (a22 * b04 - a21 * b05 - a23 * b03) * det;
    b[4] = (a12 * b08 - a10 * b11 - a13 * b07) * det;  b[5] = (a00 * b11 - a02 * b08 + a03 * b07) * det;
    b[6] = (a32 * b02 - a30 * b05 - a33 * b01) * det;  b[7] = (a20 * b05 - a22 * b02 + a23 * b01) * det;
    b[8] = (a10 * b10 - a11 * b08 + a13 * b06) * det;  b[9] = (a01 * b08 - a00 * b10 - a03 * b06) * det;
    b[10] = (a30 * b04 - a31 * b02 + a33 * b00) * det; b[11] = (a21 * b02 - a20 * b04 - a23 * b00) * det;
    b[12] = (a11 * b07 - a10 * b09 - a12 * b06) * det; b[13] = (a00 * b09 - a01 * b07 + a02 * b06) * det;
    b[14] = (a31 * b01 - a30 * b03 - a32 * b00) * det; b[15] = (a20 * b03 - a21 * b01 + a22 * b00) * det;
    o.set(b); return o;
  },
  normalMatrix(o3, m) {
    const t = M4.invert(M4._n, m);
    o3[0] = t[0]; o3[1] = t[4]; o3[2] = t[8];
    o3[3] = t[1]; o3[4] = t[5]; o3[5] = t[9];
    o3[6] = t[2]; o3[7] = t[6]; o3[8] = t[10];
    return o3;
  },
  transformPoint(o, m, p) {
    const x = p[0], y = p[1], z = p[2];
    const w = m[3] * x + m[7] * y + m[11] * z + m[15] || 1;
    return V3.set(o, (m[0] * x + m[4] * y + m[8] * z + m[12]) / w,
                     (m[1] * x + m[5] * y + m[9] * z + m[13]) / w,
                     (m[2] * x + m[6] * y + m[10] * z + m[14]) / w);
  },
};
const clamp = (v, a, b) => v < a ? a : (v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
const TAU = Math.PI * 2, DEG = Math.PI / 180;
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function gauss2(rnd) {
  let u = rnd(); if (u < 1e-9) { u = 1e-9; }
  const r = Math.sqrt(-2 * Math.log(u)), th = TAU * rnd();
  return [r * Math.cos(th), r * Math.sin(th)];
}

/* ============================ §2 GL ============================ */
let gl = null;
const GLSL_COMMON = `
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp samplerCube;
precision highp sampler2DShadow;
#define PI 3.14159265359
#define TAU 6.28318530718
#define INV_PI 0.31830988618
vec2 cmul(vec2 a, vec2 b){ return vec2(a.x*b.x - a.y*b.y, a.x*b.y + a.y*b.x); }
float sat(float x){ return clamp(x, 0.0, 1.0); }
vec3  sat3(vec3 x){ return clamp(x, vec3(0.0), vec3(1.0)); }
float maxc(vec3 c){ return max(c.x, max(c.y, c.z)); }
float luma(vec3 c){ return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
float sq(float x){ return x*x; }
float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec2 hash22(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33); return fract((p3.xx + p3.yz) * p3.zy); }
float vnoise(vec2 p){
  vec2 i = floor(p), f = fract(p); vec2 u = f*f*(3.0-2.0*f);
  float a = hash12(i), b = hash12(i+vec2(1,0)), c = hash12(i+vec2(0,1)), d = hash12(i+vec2(1,1));
  return mix(mix(a,b,u.x), mix(c,d,u.x), u.y);
}
float fbm(vec2 p, int oct){
  float s = 0.0, a = 0.5; mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 8; i++){ if (i >= oct) break; s += a * vnoise(p); p = rot * p * 2.03; a *= 0.5; }
  return s;
}
`;
const S = {};

function compileShader(type, src, name) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh) || '';
    const lines = src.split('\n').map((l, i) => String(i + 1).padStart(4) + ' | ' + l);
    const m = /:(\d+):/.exec(log) || /ERROR: \d+:(\d+)/.exec(log);
    let ctx = '';
    if (m) { const n = parseInt(m[1], 10); ctx = '\n' + lines.slice(Math.max(0, n - 8), n + 4).join('\n'); }
    gl.deleteShader(sh);
    throw new Error('[shader:' + name + '] ' + log + ctx);
  }
  return sh;
}
function preprocess(src, defines) {
  const nl = src.indexOf('\n');
  return src.slice(0, nl + 1) + (defines || '') + '\n' + GLSL_COMMON + '\n' + src.slice(nl + 1);
}
class Program {
  constructor(vsSrc, fsSrc, defines, name) {
    this.name = name || 'prog';
    this.vsSrc = preprocess(vsSrc, defines);
    this.fsSrc = preprocess(fsSrc, defines);
    this.loc = new Map(); this.missing = new Set(); this.unit = 0;
    this.build();
  }
  build() {
    const vs = compileShader(gl.VERTEX_SHADER, this.vsSrc, this.name + '.vert');
    const fs = compileShader(gl.FRAGMENT_SHADER, this.fsSrc, this.name + '.frag');
    const p = gl.createProgram();
    gl.attachShader(p, vs); gl.attachShader(p, fs); gl.linkProgram(p);
    gl.deleteShader(vs); gl.deleteShader(fs);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(p); gl.deleteProgram(p);
      throw new Error('[link:' + this.name + '] ' + log);
    }
    this.id = p; this.loc.clear();
  }
  use() { gl.useProgram(this.id); this.unit = 0; return this; }
  u(n) {
    if (this.loc.has(n)) { return this.loc.get(n); }
    const l = gl.getUniformLocation(this.id, n);
    this.loc.set(n, l);
    if (l === null && !this.missing.has(n)) { this.missing.add(n); }
    return l;
  }
  f(n, v)        { const l = this.u(n); if (l) gl.uniform1f(l, v); return this; }
  i(n, v)        { const l = this.u(n); if (l) gl.uniform1i(l, v); return this; }
  v2(n, x, y)    { const l = this.u(n); if (l) gl.uniform2f(l, x, y); return this; }
  v3(n, x, y, z) { const l = this.u(n); if (l) gl.uniform3f(l, x, y, z); return this; }
  v3a(n, a)      { const l = this.u(n); if (l) gl.uniform3f(l, a[0], a[1], a[2]); return this; }
  v4(n, x, y, z, w) { const l = this.u(n); if (l) gl.uniform4f(l, x, y, z, w); return this; }
  fv(n, a)       { const l = this.u(n); if (l) gl.uniform1fv(l, a); return this; }
  v2v(n, a)      { const l = this.u(n); if (l) gl.uniform2fv(l, a); return this; }
  v4v(n, a)      { const l = this.u(n); if (l) gl.uniform4fv(l, a); return this; }
  m4(n, m)       { const l = this.u(n); if (l) gl.uniformMatrix4fv(l, false, m); return this; }
  m3(n, m)       { const l = this.u(n); if (l) gl.uniformMatrix3fv(l, false, m); return this; }
  i4(n, x, y, z, w) { const l = this.u(n); if (l) gl.uniform4i(l, x, y, z, w); return this; }
  tex(n, t, target) {
    const l = this.u(n);
    if (!l) { return this; }
    const unit = this.unit++;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(target || gl.TEXTURE_2D, t);
    gl.uniform1i(l, unit);
    return this;
  }
  dispose() { if (this.id) { gl.deleteProgram(this.id); this.id = null; } }
}
function tex2D(w, h, internal, format, type, opts) {
  const o = opts || {};
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, type, o.data || null);
  const filt = o.filter || gl.NEAREST;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, o.mips ? gl.LINEAR_MIPMAP_LINEAR : filt);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filt);
  const wrap = o.wrap || gl.CLAMP_TO_EDGE;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
  if (o.compare) {
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
  }
  if (o.mips) { gl.generateMipmap(gl.TEXTURE_2D); }
  gl.bindTexture(gl.TEXTURE_2D, null);
  t._w = w; t._h = h; t._mips = !!o.mips;
  return t;
}
function fbo(attachments, depthTex) {
  const f = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, f);
  const list = Array.isArray(attachments) ? attachments : [attachments];
  const bufs = [];
  list.forEach((t, i) => {
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0);
    bufs.push(gl.COLOR_ATTACHMENT0 + i);
  });
  gl.drawBuffers(bufs);
  if (depthTex) { gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depthTex, 0); }
  const st = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
  if (st !== gl.FRAMEBUFFER_COMPLETE) { throw new Error('framebuffer incomplete: 0x' + st.toString(16)); }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  f._w = list[0]._w; f._h = list[0]._h;
  return f;
}
function bindTarget(f, w, h) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, f);
  gl.viewport(0, 0, w !== undefined ? w : (f ? f._w : 0), h !== undefined ? h : (f ? f._h : 0));
}
let quadVAO = null;
function drawQuad() {
  if (!quadVAO) { quadVAO = gl.createVertexArray(); }
  gl.bindVertexArray(quadVAO);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.bindVertexArray(null);
}
function mesh(attrs, indices, mode) {
  const m = { vao: gl.createVertexArray(), count: 0, mode: mode || 0, buffers: [] };
  gl.bindVertexArray(m.vao);
  attrs.forEach((a) => {
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, a.data, a.dynamic ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW);
    gl.enableVertexAttribArray(a.loc);
    gl.vertexAttribPointer(a.loc, a.size, a.type || gl.FLOAT, false, 0, 0);
    m.buffers.push(b); a.buffer = b;
  });
  if (indices) {
    const ib = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
    m.index = ib; m.count = indices.length;
    m.indexType = indices.BYTES_PER_ELEMENT === 4 ? 0x1405 : 0x1403;
  } else {
    m.count = attrs[0].data.length / attrs[0].size;
  }
  gl.bindVertexArray(null);
  return m;
}
function disposeMesh(m) {
  if (!m) { return; }
  gl.deleteVertexArray(m.vao);
  (m.buffers || []).forEach((b) => gl.deleteBuffer(b));
  if (m.index) { gl.deleteBuffer(m.index); }
}
function drawMesh(m, modeOverride) {
  gl.bindVertexArray(m.vao);
  const mode = modeOverride !== undefined ? modeOverride : (m.mode || gl.TRIANGLES);
  if (m.index) { gl.drawElements(mode, m.count, m.indexType, 0); }
  else { gl.drawArrays(mode, 0, m.count); }
  gl.bindVertexArray(null);
}


/* ============================ §3 SPECTRUM ============================ */
/* Wind sea: fetch-limited JONSWAP with Donelan-Banner directional spreading.
   Swell: a narrow, long-crested JONSWAP (gamma 6, cos^2s spread) arriving from
   its own direction. Dispersion includes the capillary term, so the shortest
   ripples travel at the right speed. */
const G = 9.81;
const H0_GAIN = 0.5;
const SURF = 7.4e-5;
function sq2(x) { return x * x; }
function omegaOf(k) { return Math.sqrt(G * k + SURF * k * k * k); }
function dOmegaOf(k) { return (G + 3 * SURF * k * k) / (2 * omegaOf(k)); }
function jonswapG(w, wp, alpha, gamma) {
  if (w <= 1e-4) { return 0; }
  const sigma = w <= wp ? 0.07 : 0.09;
  const d = (w - wp) / (sigma * wp);
  const q = wp / w, q2 = q * q;
  return alpha * G * G / Math.pow(w, 5) * Math.exp(-1.25 * q2 * q2) * Math.pow(gamma, Math.exp(-0.5 * d * d));
}
function peakOmega(U10, fetchM) { return 22 * Math.pow(G * G / (U10 * fetchM), 1 / 3); }
function jonswap(omega, U10, fetchM) {
  const alpha = 0.076 * Math.pow(Math.max(G * fetchM / (U10 * U10), 1e-3), -0.22);
  return jonswapG(omega, peakOmega(U10, fetchM), alpha, 3.3);
}
function donelanBanner(theta, w, wp) {
  const r = w / wp;
  let beta;
  if (r < 0.95) { beta = 2.61 * Math.pow(r, 1.3); }
  else if (r < 1.6) { beta = 2.28 * Math.pow(r, -1.3); }
  else { beta = Math.pow(10, -0.4 + 0.8393 * Math.exp(-0.567 * Math.log(r * r))); }
  const sh = 1 / Math.cosh(clamp(beta * theta, -20, 20));
  return beta / (2 * Math.tanh(beta * Math.PI)) * sh * sh;
}
function cosSpread(theta, s) {
  return Math.sqrt(s + 0.25) / (2 * Math.sqrt(Math.PI)) * Math.pow(Math.abs(Math.cos(theta * 0.5)), 2 * s);
}
function swellOmega() { return Math.sqrt(G * TAU / Math.max(state.swellLength, 10)); }
function swellSpec(w) {
  if (!(state.swellHs > 0.001)) { return 0; }
  const ws = swellOmega(), gs = 6, hs4 = state.swellHs * 0.25;
  const alphaS = hs4 * hs4 * 5 * ws * ws * ws * ws / (G * G) * (1 - 0.287 * Math.log(gs));
  return jonswapG(w, ws, alphaS, gs);
}
const BEAUFORT_TR = ['Sakin', 'Esinti', 'Hafif rüzgâr', 'Tatlı rüzgâr', 'Mutedil rüzgâr',
  'Sert rüzgâr', 'Kuvvetli rüzgâr', 'Fırtınamsı rüzgâr', 'Fırtına', 'Kuvvetli fırtına', 'Tam fırtına',
  'Şiddetli fırtına', 'Kasırga'];
function seaState(U10, fetchM) {
  let m0 = 0;
  const wp = peakOmega(U10, fetchM);
  const wMax = Math.max(12, wp * 14), steps = 900, dw = wMax / steps;
  for (let i = 1; i <= steps; i++) { m0 += jonswap(i * dw, U10, fetchM) * dw; }
  const bands = [0.3, 1.6, 3.4, 5.5, 8.0, 10.8, 13.9, 17.2, 20.8, 24.5, 28.5, 32.7];
  let force = 0;
  while (force < bands.length && U10 > bands[force]) { force++; }
  const hsWind = 4 * Math.sqrt(m0);
  return { m0: m0, hs: Math.hypot(hsWind, state.swellHs || 0), hsWind: hsWind, tp: TAU / wp, wp: wp, force: force,
    name: BEAUFORT_TR[force], whitecap: clamp(3.84e-6 * Math.pow(U10, 3.41), 0, 0.55) };
}
function buildH0(N, L, kMin, kMax, U10, fetchM, windDir, swellDir, seed) {
  const data = new Float32Array(N * N * 4);
  const rnd = mulberry32(seed);
  const dk = TAU / L;
  const wp = peakOmega(U10, fetchM);
  const half = N / 2;
  let variance = 0, slopeVariance = 0;
  const amp = new Float32Array(N * N);
  for (let z = 0; z < N; z++) {
    for (let x = 0; x < N; x++) {
      const kx = (x - half) * dk, kz = (z - half) * dk;
      const k = Math.hypot(kx, kz);
      const idx = z * N + x;
      if (k < 1e-6 || k < kMin || k >= kMax) { amp[idx] = 0; continue; }
      const omega = omegaOf(k);
      const ang = Math.atan2(kz, kx);
      let tw = ang - windDir; tw = Math.atan2(Math.sin(tw), Math.cos(tw));
      let tsw = ang - swellDir; tsw = Math.atan2(Math.sin(tsw), Math.cos(tsw));
      const Sw = jonswap(omega, U10, fetchM) * donelanBanner(tw, omega, wp)
               + swellSpec(omega) * cosSpread(tsw, state.swellSpread);
      const cell = Sw * dOmegaOf(k) / k * dk * dk;
      if (!(cell > 0)) { amp[idx] = 0; continue; }
      amp[idx] = H0_GAIN * Math.sqrt(2.0 * cell);
      variance += cell;
      slopeVariance += cell * k * k;
    }
  }
  for (let z = 0; z < N; z++) {
    for (let x = 0; x < N; x++) {
      const idx = z * N + x;
      const g = gauss2(rnd);
      const a = amp[idx] * 0.7071067811865476;
      data[idx * 4 + 0] = g[0] * a;
      data[idx * 4 + 1] = g[1] * a;
    }
  }
  for (let z = 0; z < N; z++) {
    for (let x = 0; x < N; x++) {
      const mx = (N - x) % N, mz = (N - z) % N;
      const src = mz * N + mx, dst = z * N + x;
      data[dst * 4 + 2] =  data[src * 4 + 0];
      data[dst * 4 + 3] = -data[src * 4 + 1];
    }
  }
  let realised = 0;
  for (let i = 0; i < N * N; i++) {
    realised += data[i * 4] * data[i * 4] + data[i * 4 + 1] * data[i * 4 + 1]
              + data[i * 4 + 2] * data[i * 4 + 2] + data[i * 4 + 3] * data[i * 4 + 3];
  }
  if (realised > 1e-20 && variance > 1e-20) {
    const s = Math.sqrt(variance / realised);
    for (let i = 0; i < N * N * 4; i++) { data[i] *= s; }
  }
  return { data: data, variance: variance, slopeVariance: slopeVariance };
}
function makeButterfly(N) {
  const log2N = Math.round(Math.log2(N));
  const out = new Float32Array(log2N * N * 4);
  const rev = new Int32Array(N);
  for (let i = 0; i < N; i++) {
    let r = 0;
    for (let b = 0; b < log2N; b++) { r |= ((i >> b) & 1) << (log2N - 1 - b); }
    rev[i] = r;
  }
  for (let stage = 0; stage < log2N; stage++) {
    for (let y = 0; y < N; y++) {
      const k = (y * (N >> (stage + 1))) % N;
      const tw = [Math.cos(TAU * k / N), Math.sin(TAU * k / N)];
      const span = 1 << stage;
      const upper = (y % (1 << (stage + 1))) < span;
      let top, bot;
      if (stage === 0) { top = upper ? rev[y] : rev[y - 1]; bot = upper ? rev[y + 1] : rev[y]; }
      else { top = upper ? y : y - span; bot = upper ? y + span : y; }
      const o = (y * log2N + stage) * 4;
      out[o] = tw[0]; out[o + 1] = tw[1]; out[o + 2] = top; out[o + 3] = bot;
    }
  }
  return out;
}
function fft1dInverse(re, im, n, stride, offset) {
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) { j ^= bit; }
    j ^= bit;
    if (i < j) {
      const a = offset + i * stride, b = offset + j * stride;
      let t = re[a]; re[a] = re[b]; re[b] = t;
      t = im[a]; im[a] = im[b]; im[b] = t;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = TAU / len;
    const wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let j = 0; j < (len >> 1); j++) {
        const a = offset + (i + j) * stride, b = offset + (i + j + (len >> 1)) * stride;
        const xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - xr; im[b] = im[a] - xi;
        re[a] += xr;        im[a] += xi;
        const ncr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr; cr = ncr;
      }
    }
  }
}
function fft2dInverse(re, im, n) {
  for (let y = 0; y < n; y++) { fft1dInverse(re, im, n, 1, y * n); }
  for (let x = 0; x < n; x++) { fft1dInverse(re, im, n, n, x); }
}

/* ============================ §4 FFT SHADERS ============================ */
S.quadVert = `#version 300 es
out vec2 vUV;
void main(){
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUV = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;
S.spectrumFrag = `#version 300 es
uniform sampler2D uH0;
uniform float uTime, uN, uL, uDepth;
uniform int uMode;
out vec4 fragColor;
void main(){
  ivec2 id = ivec2(gl_FragCoord.xy);
  vec2 k = TAU * (vec2(id) - uN * 0.5) / uL;
  float kl = max(length(k), 1e-5);
  float w = sqrt((9.81 * kl + 7.4e-5 * kl * kl * kl) * tanh(min(kl * uDepth, 20.0)));
  vec4 h0 = texelFetch(uH0, id, 0);
  float c = cos(w * uTime), s = sin(w * uTime);
  vec2 e = vec2(c, s);
  vec2 h = cmul(h0.xy, e) + cmul(h0.zw, vec2(c, -s));
  vec2 ih = vec2(-h.y, h.x);
  vec2 kn = k / kl;
  vec4 outv;
  if (uMode == 0) {
    vec2 Dy = h;
    vec2 Dx = -ih * kn.x;
    vec2 Dz = -ih * kn.y;
    vec2 dYdx = ih * k.x;
    outv = vec4(Dy.x - Dx.y, Dy.y + Dx.x, Dz.x - dYdx.y, Dz.y + dYdx.x);
  } else {
    vec2 dYdz = ih * k.y;
    vec2 dXdx = h * (k.x * k.x / kl);
    vec2 dZdz = h * (k.y * k.y / kl);
    vec2 dXdz = h * (k.x * k.y / kl);
    outv = vec4(dYdz.x - dXdx.y, dYdz.y + dXdx.x, dZdz.x - dXdz.y, dZdz.y + dXdz.x);
  }
  fragColor = outv;
}`;
S.fftFrag = `#version 300 es
uniform sampler2D uButterfly;
uniform sampler2D uSrc;
uniform int uStage;
uniform int uHorizontal;
out vec4 fragColor;
void main(){
  ivec2 id = ivec2(gl_FragCoord.xy);
  int lane = (uHorizontal == 1) ? id.x : id.y;
  vec4 bf = texelFetch(uButterfly, ivec2(uStage, lane), 0);
  ivec2 pa = (uHorizontal == 1) ? ivec2(int(bf.z), id.y) : ivec2(id.x, int(bf.z));
  ivec2 pb = (uHorizontal == 1) ? ivec2(int(bf.w), id.y) : ivec2(id.x, int(bf.w));
  vec4 a = texelFetch(uSrc, pa, 0);
  vec4 b = texelFetch(uSrc, pb, 0);
  vec2 w = bf.xy;
  fragColor = vec4(a.rg + cmul(w, b.rg), a.ba + cmul(w, b.ba));
}`;
S.unpackFrag = `#version 300 es
uniform sampler2D uChainA, uChainB, uPrevDeriv;
uniform float uChop, uFoamInject, uFoamDecay, uFoamThreshold, uDt, uAmp;
layout(location = 0) out vec4 outDisp;
layout(location = 1) out vec4 outDeriv;
layout(location = 2) out vec4 outMom;
void main(){
  ivec2 id = ivec2(gl_FragCoord.xy);
  float sgn = ((id.x + id.y) % 2 == 0) ? 1.0 : -1.0;
  vec4 A = texelFetch(uChainA, id, 0) * sgn * uAmp;
  vec4 B = texelFetch(uChainB, id, 0) * sgn * uAmp;
  float Dy = A.x, Dx = A.y, Dz = A.z, dYdx = A.w;
  float dYdz = B.x, dXdx = B.y, dZdz = B.z, dXdz = B.w;
  float Jxx = 1.0 + uChop * dXdx;
  float Jzz = 1.0 + uChop * dZdz;
  float Jxz = uChop * dXdz;
  float J = Jxx * Jzz - Jxz * Jxz;
  float inject = sat((uFoamThreshold - J) * uFoamInject);
  float prev = texelFetch(uPrevDeriv, id, 0).w;
  float foam = max(inject, prev * exp(-uFoamDecay * uDt) - 0.03 * uDt);
  outDisp  = vec4(Dx * uChop, Dy, Dz * uChop, J);
  outDeriv = vec4(dYdx, dYdz, J, foam);
  /* LODOS: first and second slope moments (LEAN mapping). Mip-mapped, they
     turn waves too small for a pixel into the right anisotropic roughness. */
  outMom   = vec4(dYdx * dYdx, dYdz * dYdz, dYdx * dYdz, 0.0);
}`;


/* ============================ §5 SKY + CLOUDS ============================ */
/* Gradient noise on a PCG hash: identical bit for bit to the JavaScript copy
   used for sun visibility, so the CPU and GPU see the same clouds. */
const NOISE_GLSL = `
uint pcgHash(uint v){ uint s = v * 747796405u + 2891336453u; uint w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w; }
vec2 hashGrad(ivec2 i){
  uint h = pcgHash(uint(i.x) * 1664525u + pcgHash(uint(i.y) + 1013904223u));
  float a = float(h) * (6.28318530718 / 4294967296.0);
  return vec2(cos(a), sin(a));
}
float gnoise(vec2 p){
  ivec2 i = ivec2(floor(p));
  vec2 f = p - floor(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = dot(hashGrad(i), f);
  float b = dot(hashGrad(i + ivec2(1, 0)), f - vec2(1.0, 0.0));
  float c = dot(hashGrad(i + ivec2(0, 1)), f - vec2(0.0, 1.0));
  float d = dot(hashGrad(i + ivec2(1, 1)), f - vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
`;
/* LODOS: physically based atmosphere after Hillaire (2020): a transmittance
   LUT, a multiple-scattering LUT and a per-frame sky-view LUT, with Rayleigh,
   Mie, a dense marine aerosol layer and ozone absorption (the deep blue of
   twilight). Units are kilometres. */
S.atmoCore = `
const float RG = 6360.0;
const float RT = 6460.0;
const vec3 RAY_S = vec3(5.802e-3, 13.558e-3, 33.1e-3);
const float MIE_S = 3.996e-3;
const float MIE_E = 4.40e-3;
const vec3 OZO_A = vec3(0.650e-3, 1.881e-3, 0.085e-3);
const vec2 TRANS_RES = vec2(256.0, 64.0);
const float MS_RES = 32.0;
const vec2 SKY_RES = vec2(192.0, 108.0);
struct Medium { vec3 ext; vec3 rayS; float mieS; };
Medium medium(float h, float haze){
  float hh = max(h, 0.0);
  float dR = exp(-hh / 8.0);
  float dM = exp(-hh / 1.2);
  float dO = max(0.0, 1.0 - abs(hh - 25.0) / 15.0);
  Medium m;
  m.rayS = RAY_S * dR;
  m.mieS = MIE_S * dM * haze;
  m.ext = m.rayS + vec3(MIE_E * dM * haze) + OZO_A * dO;
  return m;
}
vec2 raySphereK(vec3 ro, vec3 rd, float R){
  float l = length(ro);
  float b = dot(ro, rd);
  float c = (l - R) * (l + R);
  float d = b * b - c;
  if (d < 0.0) return vec2(-1.0);
  float s = sqrt(d);
  return vec2(-b - s, -b + s);
}
float rhoOf(float r){ return sqrt(max(0.0, (r - RG) * (r + RG))); }
vec2 transRMuToUV(float r, float mu){
  float H = sqrt(RT * RT - RG * RG);
  float rho = rhoOf(r);
  float disc = r * r * (mu * mu - 1.0) + RT * RT;
  float d = max(0.0, -r * mu + sqrt(max(disc, 0.0)));
  float dMin = RT - r;
  float dMax = rho + H;
  return vec2((d - dMin) / (dMax - dMin), rho / H);
}
vec2 transUVToRMu(vec2 uv){
  float H = sqrt(RT * RT - RG * RG);
  float rho = H * uv.y;
  float r = sqrt(rho * rho + RG * RG);
  float dMin = RT - r;
  float dMax = rho + H;
  float d = dMin + uv.x * (dMax - dMin);
  float mu = 1.0;
  if (d > 0.0) { mu = (H * H - rho * rho - d * d) / (2.0 * r * d); }
  return vec2(r, clamp(mu, -1.0, 1.0));
}
float toSub(float u, float res){ return (u + 0.5 / res) * (res / (res + 1.0)); }
float fromSub(float u, float res){ return (u - 0.5 / res) * (res / (res - 1.0)); }
float phaseR(float c){ return 3.0 / (16.0 * PI) * (1.0 + c * c); }
float phaseM(float c, float g){
  float g2 = g * g;
  return 3.0 / (8.0 * PI) * ((1.0 - g2) * (1.0 + c * c)) / ((2.0 + g2) * pow(max(1.0 + g2 - 2.0 * g * c, 1e-4), 1.5));
}
float phaseHG(float c, float g){
  float g2 = g * g;
  return (1.0 - g2) / (4.0 * PI * pow(max(1.0 + g2 - 2.0 * g * c, 1e-4), 1.5));
}
bool sunBelow(float r, float mu){ return mu < -rhoOf(r) / r; }
`;
S.transFrag = `#version 300 es
uniform float uHaze;
out vec4 fragColor;
` + S.atmoCore + `
void main(){
  vec2 uv = gl_FragCoord.xy / TRANS_RES;
  vec2 rm = transUVToRMu(uv);
  vec3 ro = vec3(0.0, rm.x, 0.0);
  vec3 rd = vec3(sqrt(max(0.0, 1.0 - rm.y * rm.y)), rm.y, 0.0);
  float tMax = raySphereK(ro, rd, RT).y;
  vec3 od = vec3(0.0);
  float dt = tMax / 64.0;
  for (int i = 0; i < 64; i++){
    vec3 p = ro + rd * ((float(i) + 0.5) * dt);
    od += medium(length(p) - RG, uHaze).ext * dt;
  }
  fragColor = vec4(exp(-od), 1.0);
}`;
S.msFrag = `#version 300 es
uniform float uHaze;
uniform sampler2D uTrans;
out vec4 fragColor;
` + S.atmoCore + `
vec3 sampleTransL(float r, float mu){ return textureLod(uTrans, transRMuToUV(r, mu), 0.0).rgb; }
void main(){
  vec2 uv = gl_FragCoord.xy / MS_RES;
  uv = vec2(fromSub(uv.x, MS_RES), fromSub(uv.y, MS_RES));
  float cosSun = uv.x * 2.0 - 1.0;
  float h = max(uv.y * (RT - RG), 0.01);
  float r = RG + h;
  vec3 ro = vec3(0.0, r, 0.0);
  vec3 sun = vec3(sqrt(max(0.0, 1.0 - cosSun * cosSun)), cosSun, 0.0);
  vec3 Lsum = vec3(0.0), Fsum = vec3(0.0);
  for (int a = 0; a < 8; a++){
    for (int b = 0; b < 8; b++){
      float th = acos(1.0 - 2.0 * (float(b) + 0.5) / 8.0);
      float ph = 2.0 * PI * (float(a) + 0.5) / 8.0;
      vec3 rd = vec3(sin(th) * cos(ph), cos(th), sin(th) * sin(ph));
      vec2 tTop = raySphereK(ro, rd, RT);
      vec2 tGr = raySphereK(ro, rd, RG);
      float tMax = tTop.y;
      bool hitG = tGr.x > 0.0;
      if (hitG) { tMax = tGr.x; }
      float dt = tMax / 20.0;
      vec3 T = vec3(1.0), L = vec3(0.0), Fms = vec3(0.0);
      for (int s = 0; s < 20; s++){
        vec3 p = ro + rd * ((float(s) + 0.5) * dt);
        float pr = length(p);
        Medium m = medium(pr - RG, uHaze);
        vec3 scat = m.rayS + vec3(m.mieS);
        vec3 Ts = exp(-m.ext * dt);
        float smu = dot(p, sun) / pr;
        vec3 sunT = sampleTransL(pr, smu);
        if (sunBelow(pr, smu)) { sunT = vec3(0.0); }
        vec3 ext = max(m.ext, vec3(1e-9));
        vec3 Sv = scat * sunT / (4.0 * PI);
        L += T * (Sv - Sv * Ts) / ext;
        Fms += T * (scat - scat * Ts) / ext;
        T *= Ts;
      }
      if (hitG){
        vec3 pg = ro + rd * tMax;
        float smu = dot(normalize(pg), sun);
        L += T * sampleTransL(RG, smu) * max(smu, 0.0) * 0.06 / PI;
      }
      Lsum += L; Fsum += Fms;
    }
  }
  vec3 L2 = Lsum / 64.0;
  vec3 fms = Fsum / 64.0;
  fragColor = vec4(L2 / (1.0 - fms), 1.0);
}`;
S.skyViewFrag = `#version 300 es
uniform float uHaze, uAltKm;
uniform vec3 uLight;
uniform sampler2D uTrans, uMS;
out vec4 fragColor;
` + S.atmoCore + `
vec3 sampleTransL(float r, float mu){ return textureLod(uTrans, transRMuToUV(r, mu), 0.0).rgb; }
void main(){
  vec2 uv = gl_FragCoord.xy / SKY_RES;
  uv = vec2(fromSub(uv.x, SKY_RES.x), fromSub(uv.y, SKY_RES.y));
  float r = RG + uAltKm;
  float vHorizon = rhoOf(r);
  float cosBeta = vHorizon / r;
  float beta = acos(clamp(cosBeta, -1.0, 1.0));
  float zha = PI - beta;
  float vza;
  if (uv.y < 0.5) { float coord = 1.0 - 2.0 * uv.y; coord = 1.0 - coord * coord; vza = zha * coord; }
  else { float coord = uv.y * 2.0 - 1.0; vza = zha + beta * coord * coord; }
  float vzc = cos(vza), vzs = sin(vza);
  float cx = uv.x * uv.x;
  float lvc = -(cx * 2.0 - 1.0);
  float lvs = sqrt(max(0.0, 1.0 - lvc * lvc));
  vec3 rd = vec3(vzs * lvc, vzc, vzs * lvs);
  float smu = uLight.y;
  vec3 sun = vec3(sqrt(max(0.0, 1.0 - smu * smu)), smu, 0.0);
  vec3 ro = vec3(0.0, r, 0.0);
  vec2 tTop = raySphereK(ro, rd, RT);
  vec2 tGr = raySphereK(ro, rd, RG);
  float tMax = tTop.y;
  if (tGr.x > 0.0) { tMax = tGr.x; }
  float cosT = dot(rd, sun);
  float pR = phaseR(cosT), pM = phaseM(cosT, 0.84);
  vec3 L = vec3(0.0), T = vec3(1.0);
  float tPrev = 0.0;
  for (int i = 0; i < 40; i++){
    float fa = (float(i) + 1.0) / 40.0;
    float tn = tMax * fa * fa;
    float dt = tn - tPrev;
    float t = tPrev + dt * 0.3;
    tPrev = tn;
    vec3 p = ro + rd * t;
    float pr = length(p);
    float h = pr - RG;
    Medium m = medium(h, uHaze);
    float pmu = dot(p, sun) / pr;
    vec3 sunT = sampleTransL(pr, pmu);
    if (sunBelow(pr, pmu)) { sunT = vec3(0.0); }
    vec2 msuv = vec2(toSub(pmu * 0.5 + 0.5, MS_RES), toSub(clamp(h / (RT - RG), 0.0, 1.0), MS_RES));
    vec3 ms = textureLod(uMS, msuv, 0.0).rgb;
    vec3 Sv = sunT * (m.rayS * pR + vec3(m.mieS * pM)) + ms * (m.rayS + vec3(m.mieS));
    vec3 Ts = exp(-m.ext * dt);
    vec3 ext = max(m.ext, vec3(1e-9));
    L += T * (Sv - Sv * Ts) / ext;
    T *= Ts;
  }
  fragColor = vec4(L, 1.0);
}`;
/* Everything that renders the sky (background, environment cube): LUT lookups,
   two cloud layers, the Aegean coast and its harbour lights. */

S.foamGenFrag = `#version 300 es
out vec4 fragColor;
` + NOISE_GLSL + `
int imod(int a, int b){ return a - b * int(floor(float(a) / float(b))); }
ivec2 imod2(ivec2 a, int b){ return ivec2(imod(a.x, b), imod(a.y, b)); }
float pnoise(vec2 p, int period){
  ivec2 i = ivec2(floor(p));
  vec2 f = p - floor(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = dot(hashGrad(imod2(i, period)), f);
  float b = dot(hashGrad(imod2(i + ivec2(1, 0), period)), f - vec2(1.0, 0.0));
  float c = dot(hashGrad(imod2(i + ivec2(0, 1), period)), f - vec2(0.0, 1.0));
  float d = dot(hashGrad(imod2(i + ivec2(1, 1), period)), f - vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float pfbm(vec2 p, int period, int oct){
  float s = 0.0, a = 0.5;
  vec2 q = p;
  int per = period;
  for (int o = 0; o < 6; o++){
    if (o >= oct) break;
    s += a * pnoise(q, per);
    q *= 2.0; per *= 2; a *= 0.5;
  }
  return s;
}
vec2 h2(ivec2 i, uint salt){
  uint h = pcgHash((uint(i.x) * 73856093u) ^ pcgHash(uint(i.y) * 19349663u + salt));
  uint hv = pcgHash(h + 0x9e3779b9u);
  return vec2(float(h >> 8u), float(hv >> 8u)) / 16777216.0;
}
float bubbles(vec2 uv, int period, uint salt, float rmin, float rmax){
  vec2 w = vec2(pfbm(uv * float(period) * 0.5, period / 2, 3), pfbm(uv * float(period) * 0.5 + 17.0, period / 2, 3));
  vec2 p = uv * float(period) + w * 0.9;
  ivec2 ip = ivec2(floor(p));
  vec2 fp = p - floor(p);
  float v = 9.0;
  for (int j = -1; j <= 1; j++){
    for (int i = -1; i <= 1; i++){
      ivec2 o = ivec2(i, j);
      ivec2 cell = imod2(ip + o, period);
      vec2 hh = h2(cell, salt);
      vec2 r = vec2(o) + hh * 0.9 + 0.05 - fp;
      float rad = mix(rmin, rmax, h2(cell, salt + 7u).x);
      v = min(v, length(r) / rad);
    }
  }
  return smoothstep(0.8, 1.25, v);
}
void main(){
  vec2 uv = gl_FragCoord.xy / 512.0;
  vec2 w1 = vec2(pfbm(uv * 5.0, 5, 3), pfbm(uv * 5.0 + vec2(3.7, 9.1), 5, 3));
  float m1 = smoothstep(-0.14, 0.06, pfbm(uv * 10.0 + w1 * 1.4, 10, 5));
  vec2 w2 = vec2(pfbm(uv * 12.0 + 1.3, 12, 2), pfbm(uv * 12.0 + 7.9, 12, 2));
  float m2 = smoothstep(-0.16, 0.04, pfbm(uv * 27.0 + w2 * 0.9, 27, 4));
  float b3 = bubbles(uv, 29, 37u, 0.06, 0.45);
  float b4 = bubbles(uv, 61, 53u, 0.05, 0.42);
  float dens = pfbm(uv * 4.0, 4, 5) * 0.5 + 0.5;
  float fineD = pfbm(uv * 16.0, 16, 3) * 0.5 + 0.5;
  float big = m1 * (0.55 + 0.45 * m2) * (0.75 + 0.25 * b3);
  float fine = 0.45 + 0.55 * b3 * (0.7 + 0.3 * b4);
  float streak = pfbm(uv * vec2(4.0, 16.0), 4, 5) * 0.5 + 0.5;
  fragColor = vec4(clamp(big * 0.6 + dens * 0.4, 0.0, 1.0), clamp(fine * 0.8 + fineD * 0.2, 0.0, 1.0), dens, streak);
}`;
/* LODOS: world-space foam clipmap, toroidally addressed around the camera.
   Foam is injected where the summed Jacobian of all cascades folds (a breaking
   crest) and along the hull and wake, then decays over seconds and drifts
   downwind (semi-Lagrangian). R = foam, G = freshness, B = Jacobian. */

S.surfGLSL = `
uniform float uSurfA, uSurfW, uSurfT;
vec3 surfWave(float depth){
  if (depth < -1.5 || depth > 16.0) return vec3(0.0);
  float dpos = max(depth, 0.03);
  float phase = uSurfW * 33.3 * sqrt(dpos / 9.81) + uSurfW * uSurfT;
  float db = max(uSurfA * 1.6, 0.35);
  float shoalF = pow(16.0 / max(dpos, db), 0.25);
  float grow = 1.0 - smoothstep(9.0, 16.0, depth);
  float broken = 1.0 - smoothstep(db * 0.35, db, depth);
  float A = uSurfA * shoalF * grow * (1.0 - 0.7 * broken) * smoothstep(-1.2, 0.3, depth);
  float c = 0.5 + 0.5 * cos(phase);
  float h = A * (c * c * c * 1.6 - 0.4);
  float push = A * 1.1 * sin(phase) * c * c * (1.0 - smoothstep(db, db * 2.5, depth));
  float foam = broken * smoothstep(0.55, 0.95, c) * smoothstep(-0.5, 0.2, depth)
             + (1.0 - smoothstep(0.0, 0.7, depth)) * (0.35 + 0.65 * c) * smoothstep(-1.0, -0.2, depth);
  return vec3(h, push, foam);
}
`;
/* moving caustic net for sunlit sand and hulls under water */
S.causticGLSL = `
float caustic(vec2 p, float t){
  vec2 q = p * 0.42;
  float c = 0.0;
  for (int i = 0; i < 2; i++){
    vec2 w = vec2(gnoise(q * 0.7 + vec2(t * 0.21, 0.0)), gnoise(q.yx * 0.7 - vec2(0.0, t * 0.19)));
    float n = gnoise(q + w * 1.3 + vec2(t * 0.11, t * 0.07));
    c += pow(max(1.0 - abs(n) * 3.2, 0.0), 5.0);
    q = q * 1.9 + vec2(3.7, 1.3);
  }
  return c * 1.6;
}
`;

/* ============================ §6 OCEAN ============================ */
S.oceanCommon = `
uniform sampler2D uDisp0, uDisp1, uDeriv0, uDeriv1, uMom0, uMom1;
#if CASCADES > 2
uniform sampler2D uDisp2, uDeriv2, uMom2;
#endif
#if CASCADES > 3
uniform sampler2D uDisp3, uDeriv3, uMom3;
#endif
uniform vec4 uCascadeL;
uniform vec4 uCascadeFade;
uniform vec2 uWindDir;
uniform float uBreak, uFFTN;
uniform vec4 uShips[4];
uniform vec4 uShipK[4];
uniform int uShipCount;
float cascadeWeight(float dist, float fadeEnd){ return 1.0 - smoothstep(fadeEnd * 0.55, fadeEnd, dist); }
/* Each vertex reads the displacement mip that matches its own spacing, so the
   radial mesh can slide with the camera without the far waves shimmering. */
vec4 dispC(sampler2D t, float L, vec2 xz, float eff){
  float lod = log2(max(eff / (L / uFFTN), 1.0)) + 0.5;
  return textureLod(t, xz / L, lod);
}
vec4 sampleDisplacement(vec2 xz, float dist, float eff){
  vec4 a = dispC(uDisp0, uCascadeL.x, xz, eff);
  vec4 b = dispC(uDisp1, uCascadeL.y, xz, eff);
  float w = cascadeWeight(dist, uCascadeFade.y);
  vec3 d = a.xyz + b.xyz * w;
  float J = 1.0 + (a.w - 1.0) + (b.w - 1.0) * w;
#if CASCADES > 2
  vec4 c = dispC(uDisp2, uCascadeL.z, xz, eff);
  w = cascadeWeight(dist, uCascadeFade.z);
  d += c.xyz * w; J += (c.w - 1.0) * w;
#endif
#if CASCADES > 3
  vec4 e = dispC(uDisp3, uCascadeL.w, xz, eff);
  w = cascadeWeight(dist, uCascadeFade.w);
  d += e.xyz * w; J += (e.w - 1.0) * w;
#endif
  return vec4(d, J);
}
/* The ship's own wave field, in metres of surface height: water piled against
   the hull and highest at the stem, a trough amidships, the stern wave, and
   astern a Kelvin pattern of transverse waves (wavelength 2 pi U^2 / g) inside
   divergent arms at 19.47 degrees. Grows with the square of hull speed. */
/* One hull's wave field: water piled at the stem, the shoulder trough, the
   stern wave and astern a Kelvin pattern. Amplitude grows with speed squared
   up to hull speed and gently after it; above that the transverse waves fade
   and the divergent arms close in (the wake narrows at high Froude number). */
float shipWaveOne(vec2 p, vec2 sp, vec2 sf, float spd, float wtan, float sc){
  if (spd < 0.15) return 0.0;
  vec2 rel = (p - sp) / sc;
  float along = dot(rel, sf);
  float across = dot(rel, vec2(-sf.y, sf.x));
  float ax = abs(across);
  if (along > 30.0 || along < -340.0 || ax > 200.0) return 0.0;
  /* hull-speed waves saturate: past ~7 m/s the hull rides up instead of
     digging a deeper hole, so the amplitude only creeps up from there */
  float U = min(spd, 7.0);
  float U2 = U * U * (1.0 + 0.15 * smoothstep(7.0, 26.0, spd));
  float t = clamp(along / 12.0, -1.0, 1.0);
  float hb = 3.4 * sqrt(max(1.0 - pow(abs(t), 3.0), 0.0)) + 0.4;
  float onHull = 1.0 - smoothstep(11.0, 13.5, abs(along));
  float side = exp(-pow((ax - hb) / 1.7, 2.0)) * onHull;
  float bow = exp(-pow((along - 10.8) / 2.4, 2.0)) * exp(-pow(ax / 4.2, 2.0));
  float stern = exp(-pow((along + 14.0 + spd * 0.25) / 3.2, 2.0)) * exp(-pow(ax / 5.0, 2.0));
  float h = 0.045 * U2 * bow
          + 0.020 * U2 * side * smoothstep(-2.0, 9.0, along)
          - 0.016 * U2 * side * (1.0 - smoothstep(0.0, 8.0, abs(along + 1.0)))
          + 0.026 * U2 * stern;
  float astern = -along - 12.0;
  if (astern > 0.0){
    float kt = 9.81 / min(spd * spd, 100.0);
    float env = exp(-astern * 0.022 * 9.0 / max(spd, 9.0)) * smoothstep(0.0, 6.0, astern);
    float trans = cos(kt * astern) * exp(-pow(ax / (astern * 0.30 + 3.0), 2.0)) * (1.0 - 0.7 * smoothstep(10.0, 20.0, spd));
    float dd = (ax - astern * wtan) / (1.5 + astern * 0.06);
    float arm = exp(-dd * dd) * sin(kt * 1.8 * (astern * 0.94 + ax * 0.34));
    h += (0.016 * trans + 0.028 * arm) * U2 * env;
  }
  return h * sc * smoothstep(0.6, 2.5, spd);
}
float shipWave(vec2 p){
  float h = 0.0;
  for (int i = 0; i < 4; i++){
    if (i >= uShipCount) break;
    h += shipWaveOne(p, uShips[i].xy, uShips[i].zw, uShipK[i].x, uShipK[i].y, uShipK[i].w > 0.0 ? uShipK[i].w : 1.0);
  }
  return h;
}
`;
S.oceanVert = `#version 300 es
layout(location = 0) in vec2 aXZ;
layout(location = 1) in vec2 aGrid;
uniform mat4 uViewProj;
uniform vec3 uCamPos;
uniform vec2 uCamXZ;
uniform float uRingK, uSegs;
out vec3 vWorld;
out vec2 vXZ;
out vec2 vGrid;
out float vDist;
out float vHeight;
out float vDepth;
out float vSurfFoam;
` + S.oceanCommon + S.seabedSample + S.surfGLSL + `
void main(){
  vec2 base = uCamXZ + aXZ;
  float dist = length(vec3(base.x - uCamPos.x, uCamPos.y, base.y - uCamPos.z));
  float r = length(aXZ);
  float eff = max(max(6.2832 * r / uSegs, r * uRingK), 0.02);
  vec4 d = sampleDisplacement(base, dist, eff);
  vec3 sb = seabedAt(base);
  float depth = -sb.x;
  /* the open-sea spectrum calms down over the shelf */
  float shoal = mix(0.12, 1.0, smoothstep(0.5, 18.0, depth));
  d.xyz *= shoal;
  vec3 world = vec3(base.x + d.x, d.y, base.y + d.z);
  /* storm crests that fold over lean downwind and lift: a breaking lip */
  float lean = sat((0.55 - d.w) * 2.2) * uBreak * shoal;
  world.xz += uWindDir * lean * (1.1 + 1.3 * uBreak);
  world.y += lean * (0.35 + 0.35 * uBreak);
  world.y += shipWave(base) * smoothstep(1.0, 6.0, depth);
  /* shore break. Near the beach the crests shorten (phase ~ sqrt(depth));
     where the mesh can no longer carry them they fade instead of aliasing
     into spikes, and in the breaking band the curl geometry takes over */
  vec3 sw = surfWave(depth);
  float slopeB = max(length(sb.yz), 0.02);
  float kLoc = uSurfW * 33.3 / (2.0 * sqrt(9.81 * max(depth, 0.05))) * slopeB * 16.0;
  float alias = 1.0 - smoothstep(0.18, 0.38, kLoc * eff / 6.2831853);
  float curlBand = smoothstep(0.3, 0.8, depth) * (1.0 - smoothstep(2.2, 3.6, depth));
  vec2 shoreDir = sb.yz / slopeB;
  world.y += sw.x * alias * (1.0 - 0.8 * curlBand);
  world.xz += shoreDir * sw.y * alias * (1.0 - 0.8 * curlBand);
  vDepth = depth; vSurfFoam = sw.z;
  vWorld = world; vXZ = base; vGrid = aGrid; vDist = dist; vHeight = world.y;
  gl_Position = uViewProj * vec4(world, 1.0);
}`;
/* LODOS water shading, after web-ocean:
   - slope statistics from mip-mapped first and second moments (LEAN mapping),
     so distant waves turn into the right anisotropic roughness, not aliasing;
   - sun and moon glitter from an anisotropic Gaussian slope distribution with
     Smith masking, widened by screen-space slope derivatives (specular AA);
   - at grazing angles the reflection uses the facets the eye can actually see;
   - foam from a world-space clipmap (persistent, drifting, aging into streaks)
     shaped by a procedural bubble texture; wind gusts modulate the ripples.
   Lodos keeps its refraction, Beer-Lambert water body, SSR, shadows and wake. */
S.oceanFrag = `#version 300 es
uniform vec3 uCamPos, uSunDir, uSunColor, uMoonDir, uMoonColor;
uniform float uMoonIntensity, uSunIntensity;
uniform vec2 uFoamCenter;
uniform float uWake, uFoamSize, uFoamGain, uFoamBias, uUnres, uEnvTexPerRad;
uniform samplerCube uSky;
uniform sampler2D uSceneColor, uSceneDepth, uFoamTex, uFoamW;
uniform sampler2DShadow uShadow;
uniform mat4 uView, uProj, uShadowMat;
uniform vec2 uResolution;
uniform vec3 uAbsorb, uScatterTint;
uniform vec4 uSSSCol;
uniform float uNear, uFar, uTime, uShadowTexel, uSkyMips, uWire, uRain, uFlash, uCamUnder;
uniform int uSSRSteps;
uniform float uSSRStride;
in vec3 vWorld;
in vec2 vXZ;
in vec2 vGrid;
in float vDist;
in float vHeight;
in float vDepth;
in float vSurfFoam;
out vec4 fragColor;
` + S.oceanCommon + S.seabedSample + S.surfGLSL + `
float linearDepth(float d){ float z = d * 2.0 - 1.0; return 2.0 * uNear * uFar / (uFar + uNear - z * (uFar - uNear)); }
float fresnelWater(float c){ float x = 1.0 - clamp(c, 0.0, 1.0); float x2 = x * x; return 0.02 + 0.98 * x2 * x2 * x; }
float lambdaSmith(vec3 w, vec3 cov){
  float xz2 = max(dot(w.xz, w.xz), 1e-8);
  float il = inversesqrt(xz2);
  vec2 az = w.xz * il;
  float sig2 = az.x * az.x * cov.x + az.y * az.y * cov.y + 2.0 * az.x * az.y * cov.z;
  float cotT = w.y * il;
  float a = max(cotT, 1e-3) / sqrt(2.0 * max(sig2, 1e-7));
  if (a >= 1.6) return 0.0;
  return (1.0 - 1.259 * a + 0.396 * a * a) / (3.535 * a + 2.181 * a * a);
}
float glitter(vec3 V, vec3 L, vec2 sl, vec3 cov){
  vec3 Hv = normalize(V + L);
  vec2 hs = -Hv.xz / max(Hv.y, 1e-3);
  vec2 dsl = hs - sl;
  float det = max(cov.x * cov.y - cov.z * cov.z, 1e-10);
  float e = (dsl.x * dsl.x * cov.y + dsl.y * dsl.y * cov.x - 2.0 * dsl.x * dsl.y * cov.z) / det;
  float pdf = exp(-0.5 * e) / (2.0 * PI * sqrt(det));
  float hy2 = Hv.y * Hv.y;
  float Dm = pdf / max(hy2 * hy2, 1e-6);
  float Gs = 1.0 / (1.0 + lambdaSmith(V, cov) + lambdaSmith(L, cov));
  return fresnelWater(dot(V, Hv)) * Dm * Gs / (4.0 * max(V.y, 0.02));
}
float shadowAt(vec3 world, float NoL){
  vec4 sc = uShadowMat * vec4(world, 1.0);
  vec3 p = sc.xyz / sc.w * 0.5 + 0.5;
  if (p.x < 0.001 || p.x > 0.999 || p.y < 0.001 || p.y > 0.999 || p.z > 1.0) return 1.0;
  float bias = clamp(0.0016 * tan(acos(clamp(NoL, 0.02, 1.0))), 0.0005, 0.006);
  float s = 0.0;
  for (int y = -1; y <= 1; y++){ for (int x = -1; x <= 1; x++){
    s += texture(uShadow, vec3(p.xy + vec2(float(x), float(y)) * uShadowTexel, p.z - bias)); } }
  return s / 9.0;
}
void accum(sampler2D dT, sampler2D mT, float L, float gk, inout vec2 s, inout vec3 cov, inout float jac, inout float foam){
  vec2 uv = vXZ / L;
  vec4 dv = texture(dT, uv);
  vec4 mv = texture(mT, uv) * (gk * gk);
  vec2 sl = dv.xy * gk;
  s += sl;
  cov += vec3(max(mv.x - sl.x * sl.x, 0.0), max(mv.y - sl.y * sl.y, 0.0), mv.z - sl.x * sl.y);
  jac += dv.z - 1.0;
  foam = max(foam, dv.w);
}
void main(){
  vec3 toCam = uCamPos - vWorld;
  float dist = max(length(toCam), 1e-3);
  vec3 V = toCam / dist;
  vec2 xz = vXZ;
  float gustN = texture(uFoamTex, xz * 0.011 + uWindDir * (uTime * 0.0004)).b;
  float gust = mix(0.35, 1.2, smoothstep(0.3, 0.72, gustN));
  vec2 s = vec2(0.0);
  vec3 cov = vec3(0.0);
  float jac = 1.0, cfoam = 0.0;
  accum(uDeriv0, uMom0, uCascadeL.x, 1.0, s, cov, jac, cfoam);
#if CASCADES > 3
  accum(uDeriv1, uMom1, uCascadeL.y, 1.0, s, cov, jac, cfoam);
  accum(uDeriv2, uMom2, uCascadeL.z, mix(1.0, gust, 0.5), s, cov, jac, cfoam);
  accum(uDeriv3, uMom3, uCascadeL.w, gust, s, cov, jac, cfoam);
#elif CASCADES > 2
  accum(uDeriv1, uMom1, uCascadeL.y, mix(1.0, gust, 0.5), s, cov, jac, cfoam);
  accum(uDeriv2, uMom2, uCascadeL.z, gust, s, cov, jac, cfoam);
#else
  accum(uDeriv1, uMom1, uCascadeL.y, gust, s, cov, jac, cfoam);
#endif
  if (uRain > 0.001 && dist < 120.0){
    /* each raindrop is a radial wave, so its slope points along the radius;
       two offset grids overlap like real rain, rings fade before the cell edge */
    vec2 rs = vec2(0.0);
    for (int li = 0; li < 2; li++){
      float fl = float(li);
      vec2 rp = xz * (1.6 + fl * 0.9) + fl * vec2(0.37, 0.71);
      vec2 cell = floor(rp); vec2 f = fract(rp) - 0.5;
      float h = hash12(cell + fl * 17.0);
      float ph = fract(uTime * (1.3 + fl * 0.4) + h);
      vec2 dv = f - (hash22(cell + fl * 17.0) - 0.5) * 0.2;
      float rl = length(dv);
      float ring = cos((rl - ph * 0.5) * 40.0) * (1.0 - ph) * step(0.35, h) * (1.0 - smoothstep(0.26, 0.39, rl));
      rs += dv / max(rl, 1e-3) * ring;
    }
    s += rs * 0.06 * uRain * (1.0 - dist / 120.0);
  }
  /* slope of the ship's wave field, so the bow wave and the Kelvin pattern
     catch the light like the rest of the sea */
  if (uShipCount > 0){
    const float e = 0.4;
    s += vec2(shipWave(xz + vec2(e, 0.0)) - shipWave(xz - vec2(e, 0.0)),
              shipWave(xz + vec2(0.0, e)) - shipWave(xz - vec2(0.0, e))) / (2.0 * e);
  }
  float unres = uUnres + 0.0035 * smoothstep(30.0, 500.0, dist) + uRain * 0.01;
  cov.xy += vec2(unres + 2.2e-5);
  vec2 sl = s;
  vec3 N = normalize(vec3(-sl.x, 1.0, -sl.y));
  vec2 dsx = dFdx(sl), dsy = dFdy(sl);
  vec3 aaC = vec3(dsx.x * dsx.x + dsy.x * dsy.x, dsx.y * dsx.y + dsy.y * dsy.y, dsx.x * dsx.y + dsy.x * dsy.y) * 0.5;
  cov += aaC * min(1.0, 0.03 / max(max(aaC.x, aaC.y), 1e-8));
  float NoL = max(dot(N, uSunDir), 0.0);
  float shadow = shadowAt(vWorld, NoL) * islandShadowAt(vWorld.xz);
  vec3 sunE = uSunColor * uSunIntensity;
  vec3 skyUp = textureLod(uSky, vec3(0.0, 1.0, 0.0), uSkyMips).rgb;
  vec3 skyHemi = skyUp * 0.4 + 0.15 * (
      textureLod(uSky, vec3(0.94, 0.34, 0.0), uSkyMips - 1.0).rgb + textureLod(uSky, vec3(-0.94, 0.34, 0.0), uSkyMips - 1.0).rgb +
      textureLod(uSky, vec3(0.0, 0.34, 0.94), uSkyMips - 1.0).rgb + textureLod(uSky, vec3(0.0, 0.34, -0.94), uSkyMips - 1.0).rgb);
  vec3 skyN = textureLod(uSky, N, uSkyMips - 1.0).rgb;

  /* seen from below: Snell's window, total internal reflection outside it */
  if (uCamUnder > 0.5){
    vec3 Nd = -N;
    vec3 tr = refract(-V, Nd, 1.333);
    vec3 deepC = uScatterTint * (skyHemi * 1.6 + sunE * max(uSunDir.y, 0.0) * 0.8);
    vec3 cu = deepC;
    if (dot(tr, tr) > 1e-6){
      vec3 trn = normalize(tr);
      float Fu = fresnelWater(max(dot(trn, N), 0.0));
      cu = mix(textureLod(uSky, trn, 1.0).rgb, deepC, Fu);
      cu += sunE * pow(max(dot(trn, uSunDir), 0.0), 900.0) * 4.0 * (1.0 - Fu);
    }
    float uf = sat(max(cfoam, vSurfFoam) * 0.8);
    cu = mix(cu, skyHemi * 1.2 + sunE * max(uSunDir.y, 0.0) * 0.05, uf * 0.6);
    fragColor = vec4(cu, 1.0);
    return;
  }

  /* sun and moon glitter */
  vec3 spec = sunE * shadow * glitter(V, uSunDir, sl, cov) * step(0.0, uSunDir.y);
  if (uMoonIntensity > 1e-6){ spec += uMoonColor * uMoonIntensity * glitter(V, uMoonDir, sl, cov) * step(0.0, uMoonDir.y); }

  /* sky reflection from the facets the viewer can see */
  float sig = sqrt(max(cov.x + cov.y, 1e-6) * 0.5);
  vec3 vh = normalize(vec3(V.x, 0.0, V.z) + vec3(1e-5, 0.0, 0.0));
  float sigV = sqrt(max(vh.x * vh.x * cov.x + vh.z * vh.z * cov.y + 2.0 * vh.x * vh.z * cov.z, 1e-6));
  float aV = max(V.y, 1e-3) / max(sqrt(1.0 - V.y * V.y), 1e-3) / (1.4142 * sigV);
  float tilt = 0.32 * sigV * (1.0 - smoothstep(0.0, 2.5, aV));
  vec3 nV = normalize(N + vh * tilt);
  vec3 R = reflect(-V, nV);
  R.y = abs(R.y) * 0.4 + max(R.y, 0.0) * 0.6;
  R = normalize(R);
  float envLod = clamp(log2(max(2.0 * sig * uEnvTexPerRad, 1.0)), 0.0, uSkyMips);
  vec3 reflColor = textureLod(uSky, R, envLod).rgb;
  float rough = clamp(sig * 2.0, 0.02, 0.5);
#if SSR_ON
  {
    vec3 vsP = (uView * vec4(vWorld, 1.0)).xyz;
    vec3 vsR = normalize(mat3(uView) * R);
    if (vsR.z < -0.02){
      float stride = uSSRStride * (1.0 + dist * 0.01);
      float t = stride * (0.6 + 0.8 * ign(gl_FragCoord.xy + uTime));
      vec3 hitUV = vec3(0.0);
      float hit = 0.0;
      for (int i = 0; i < 64; i++){
        if (i >= uSSRSteps) break;
        vec3 p = vsP + vsR * t;
        vec4 cp = uProj * vec4(p, 1.0);
        vec2 uv = (cp.xy / cp.w) * 0.5 + 0.5;
        if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) break;
        float sceneZ = -linearDepth(texture(uSceneDepth, uv).r);
        float dz = sceneZ - p.z;
        if (dz < 0.0 && dz > -max(2.0, stride * 3.0)){
          float lo = t - stride, hi = t;
          for (int j = 0; j < 5; j++){
            float mid = (lo + hi) * 0.5;
            vec3 pm = vsP + vsR * mid;
            vec4 cm = uProj * vec4(pm, 1.0);
            vec2 um = (cm.xy / cm.w) * 0.5 + 0.5;
            float sz = -linearDepth(texture(uSceneDepth, um).r);
            if (sz - pm.z < 0.0) { hi = mid; } else { lo = mid; }
          }
          vec3 pf = vsP + vsR * hi;
          vec4 cf = uProj * vec4(pf, 1.0);
          uv = (cf.xy / cf.w) * 0.5 + 0.5;
          hitUV = vec3(uv, 1.0); hit = 1.0;
          break;
        }
        t += stride;
        stride *= 1.14;
      }
      if (hit > 0.5){
        vec2 e = smoothstep(vec2(0.0), vec2(0.14), hitUV.xy) * (1.0 - smoothstep(vec2(0.86), vec2(1.0), hitUV.xy));
        float fade = e.x * e.y * sat(1.0 - rough * 3.0);
        vec3 ssrCol = textureLod(uSceneColor, hitUV.xy, rough * 4.0).rgb;
        reflColor = mix(reflColor, ssrCol, fade);
      }
    }
  }
#endif
  vec3 nF = normalize(mix(N, vec3(0.0, 1.0, 0.0), 0.45));
  float Fr = fresnelWater(max(dot(nF, V), 0.0));

  /* water body: refraction of what is under the surface, Beer-Lambert, and
     upwelling light from the whole sky hemisphere; backlit crests glow */
  vec2 uv = gl_FragCoord.xy / uResolution;
  float surfZ = linearDepth(gl_FragCoord.z);
  vec2 offs = N.xz * (0.055 / (1.0 + dist * 0.06));
  vec2 ruv = clamp(uv + offs, vec2(0.001), vec2(0.999));
  float behindZ = linearDepth(texture(uSceneDepth, ruv).r);
  if (behindZ < surfZ){ ruv = uv; behindZ = linearDepth(texture(uSceneDepth, uv).r); }
  float waterPath = clamp(behindZ - surfZ, 0.0, 60.0);
  vec3 T = exp(-uAbsorb * waterPath);
  vec3 behind = texture(uSceneColor, ruv).rgb;
  vec3 waterLight = skyHemi * 1.6 + sunE * shadow * max(uSunDir.y, 0.0) * 0.8;
  vec3 body = behind * T + uScatterTint * waterLight * (1.0 - T);
  float crest = clamp((vHeight - 0.05) / 0.9, 0.0, 1.0);
  float toSun = max(dot(uSunDir, -V), 0.0);
  float thin = pow(clamp(0.5 - 0.5 * dot(uSunDir, N), 0.0, 1.0), 3.0);
  body += uSSSCol.rgb * sunE * (uSSSCol.w * crest * crest * pow(toSun, 4.0) * thin * exp(-dist / 600.0));

  /* wake: turbulent trail astern, Kelvin arms at 19.47 degrees, bow lip */
  float wake = 0.0;
  for (int i = 0; i < 4; i++){
    if (i >= uShipCount) break;
    float wk = uShipK[i].z;
    if (wk < 0.01) continue;
    vec2 sf = uShips[i].zw;
    vec2 rel = (vWorld.xz - uShips[i].xy) / (uShipK[i].w > 0.0 ? uShipK[i].w : 1.0);
    float along = dot(rel, sf);
    float across = dot(rel, vec2(-sf.y, sf.x));
    float spd = uShipK[i].x;
    if (along > 16.0 || along < -420.0 || abs(across) > 12.0 + max(-along, 0.0) * 0.45) continue;
    /* only astern of the transom: the old field also drew a line ahead of the bow */
    float behind = 1.0 - smoothstep(-12.5, -9.5, along);
    float astern = max(-along - 11.0, 0.0);
    float decay = exp(-astern * 0.017 * 8.0 / max(spd, 8.0)) * wk * behind;
    float trailW = 3.1 + astern * 0.10;
    float trail = (1.0 - smoothstep(trailW * 0.3, trailW, abs(across))) * decay * 0.5;
    float armD = (abs(across) - astern * uShipK[i].y) / (1.5 + astern * 0.035);
    float arm = exp(-armD * armD) * decay * 0.6;
    float bow = (1.0 - smoothstep(0.0, 3.0, abs(along - 11.5))) * (1.0 - smoothstep(1.2, 5.5, abs(across))) * wk;
    float churn = 0.2 + 1.05 * smoothstep(0.3, 0.8, fbm(vWorld.xz * vec2(1.4, 1.4) - sf * uTime * 1.2, 4));
    wake = max(wake, sat((trail + arm + bow) * churn));
  }

  /* shore break foam, per pixel from the seabed map so the lines stay crisp */
  vec3 sbF = seabedAt(xz);
  float surfF = max(surfWave(-sbF.x).z, vSurfFoam * 0.6);

  /* foam: persistent world-space clipmap near, per-cascade crest foam far */
  vec2 dc = abs(xz - uFoamCenter);
  float cheb = max(dc.x, dc.y);
  float w0 = 1.0 - smoothstep(0.30 * uFoamSize, 0.45 * uFoamSize, cheb);
  vec4 fwl = texture(uFoamW, xz / uFoamSize) * w0;
  float fresh = clamp((0.5 - jac) * 2.5, 0.0, 1.0);
  float farF = cfoam * (1.0 - w0);
  float cover = clamp((max(fwl.r, max(fresh * (1.0 - w0 * 0.7), farF)) + fwl.g * 0.6) * uFoamGain + uFoamBias + wake * 0.6 + surfF * 1.1, 0.0, 1.6);
  vec2 ws = vec2(dot(xz, uWindDir), dot(xz, vec2(-uWindDir.y, uWindDir.x)));
  float streak = texture(uFoamTex, ws * vec2(0.035, 0.11)).a;
  float freshK = clamp(fwl.g * 2.0 + fresh + wake + surfF, 0.0, 1.0);
  cover *= mix(smoothstep(0.25, 0.75, streak) * 1.5, 1.0, freshK);
  float pat = texture(uFoamTex, xz * 0.23 + vec2(0.013, 0.0) * uTime).r * 0.78 + texture(uFoamTex, xz * 0.71 + vec2(0.37, 0.71)).g * 0.22;
  float fwp = fwidth(pat) + 0.03;
  float soft = 0.04 + 0.14 * (1.0 - clamp(cover, 0.0, 1.0));
  float fm = smoothstep(1.0 - cover - fwp - soft, 1.0 - cover + fwp + soft, pat);
  float foamMask = clamp(fm * smoothstep(0.0, 0.5, cover), 0.0, 1.0) * (0.68 + 0.32 * smoothstep(0.3, 0.9, cover));
  foamMask = max(foamMask, smoothstep(0.35, 0.9, fwl.g) * smoothstep(0.25, 0.6, pat + 0.25) * 0.95);
  vec3 ambient = skyUp * 1.3 + skyN * 0.5;
  body += uSSSCol.rgb * (sunE * shadow * 0.05 + ambient * 0.35) * clamp(cover, 0.0, 1.0);
  body += vec3(0.10, 0.32, 0.30) * skyUp * fwl.g * 0.35;
  float bub = texture(uFoamTex, xz * 1.9 + vec2(0.21, 0.53)).g;
  vec3 foamAlb = vec3(0.82, 0.87, 0.92) * (0.78 + 0.3 * bub);
  vec3 foamAmb = skyHemi + skyN * 0.3;
  vec3 foamAmbN = mix(foamAmb, vec3(luma(foamAmb)), 0.85);
  vec3 foamLit = foamAlb * (sunE * shadow * max(dot(N, uSunDir), 0.0) * 0.318 * 0.5 + foamAmbN * 1.55);

  vec3 color = body * (1.0 - Fr) + reflColor * Fr + spec;
  color = mix(color, foamLit, foamMask * 0.95);
  color += vec3(0.70, 0.78, 1.0) * uFlash * 0.9 * Fr;
  float fog = 1.0 - exp(-dist * (0.000105 + uRain * 0.0035) * (0.6 + 0.4 * (1.0 - sat(uCamPos.y * 0.02))));
  vec3 fogCol = textureLod(uSky, normalize(vec3(-V.x, max(-V.y, 0.002), -V.z)), uSkyMips * 0.45).rgb;
  color = mix(color, fogCol, sat(fog));
  if (uWire > 0.5){
    vec2 gg = abs(fract(vGrid - 0.5) - 0.5) / max(fwidth(vGrid), vec2(1e-4));
    float line = 1.0 - min(min(gg.x, gg.y), 1.0);
    color = mix(color, vec3(0.10, 0.85, 0.75) * (0.4 + uSunIntensity * 0.02), line * 0.85);
  }
  fragColor = vec4(color, 1.0);
}`;


S.exposureFn = `
float exposureOf(float adapted, float autoOn, float ev, float manual){
  float autoE = clamp(0.45 / max(adapted, 1e-6), 0.25, 260.0);
  return mix(manual, autoE * ev, autoOn);
}
`;

S.depthVert = `#version 300 es
layout(location = 0) in vec3 aPos;
uniform mat4 uModel, uViewProj;
void main(){ gl_Position = uViewProj * uModel * vec4(aPos, 1.0); }`;
S.depthFrag = `#version 300 es
void main(){}`;
S.bloomDownFrag = `#version 300 es
uniform sampler2D uSrc, uAdapt;
uniform vec2 uTexel;
uniform float uFirst, uAuto, uEV, uExposure;
in vec2 vUV;
out vec4 fragColor;
` + S.exposureFn + `
vec3 fetch(vec2 o){ return texture(uSrc, vUV + o * uTexel).rgb; }
void main(){
  vec3 a = fetch(vec2(-2, 2)), b = fetch(vec2(0, 2)), c = fetch(vec2(2, 2));
  vec3 d = fetch(vec2(-2, 0)), e = fetch(vec2(0, 0)), f = fetch(vec2(2, 0));
  vec3 g = fetch(vec2(-2, -2)), h = fetch(vec2(0, -2)), i = fetch(vec2(2, -2));
  vec3 j = fetch(vec2(-1, 1)), k = fetch(vec2(1, 1)), l = fetch(vec2(-1, -1)), m = fetch(vec2(1, -1));
  vec3 col;
  if (uFirst > 0.5){
    vec3 g0 = (j + k + l + m) * 0.25, g1 = (a + b + d + e) * 0.25, g2 = (b + c + e + f) * 0.25;
    vec3 g3 = (d + e + g + h) * 0.25, g4 = (e + f + h + i) * 0.25;
    col = g0 * (0.5 / (1.0 + luma(g0))) + g1 * (0.125 / (1.0 + luma(g1))) + g2 * (0.125 / (1.0 + luma(g2)))
        + g3 * (0.125 / (1.0 + luma(g3))) + g4 * (0.125 / (1.0 + luma(g4)));
    col *= (1.0 + luma(col));
    col *= exposureOf(texture(uAdapt, vec2(0.5)).r, uAuto, uEV, uExposure);
    float lum = luma(col);
    col *= sat((lum - 1.0) / max(lum, 1e-4));
  } else {
    col = e * 0.125 + (a + c + g + i) * 0.03125 + (b + d + f + h) * 0.0625 + (j + k + l + m) * 0.125;
  }
  fragColor = vec4(col, 1.0);
}`;
S.bloomUpFrag = `#version 300 es
uniform sampler2D uSrc;
uniform vec2 uTexel;
uniform float uRadius;
in vec2 vUV;
out vec4 fragColor;
vec3 fetch(vec2 o){ return texture(uSrc, vUV + o * uTexel * uRadius).rgb; }
void main(){
  vec3 c = fetch(vec2(-1, 1)) + fetch(vec2(0, 1)) * 2.0 + fetch(vec2(1, 1))
         + fetch(vec2(-1, 0)) * 2.0 + fetch(vec2(0, 0)) * 4.0 + fetch(vec2(1, 0)) * 2.0
         + fetch(vec2(-1, -1)) + fetch(vec2(0, -1)) * 2.0 + fetch(vec2(1, -1));
  fragColor = vec4(c / 16.0, 1.0);
}`;
S.taaFrag = `#version 300 es
uniform sampler2D uCurrent, uHistory, uDepth;
uniform mat4 uInvViewProj, uPrevViewProj;
uniform vec2 uResolution, uJitter;
uniform float uBlend, uReset;
uniform mat4 uShipDelta[4];
in vec2 vUV;
out vec4 fragColor;
vec3 rgb2ycocg(vec3 c){ return vec3(0.25*c.r+0.5*c.g+0.25*c.b, 0.5*c.r-0.5*c.b, -0.25*c.r+0.5*c.g-0.25*c.b); }
vec3 ycocg2rgb(vec3 c){ return vec3(c.x+c.y-c.z, c.x+c.z, c.x-c.y-c.z); }
void main(){
  vec2 texel = 1.0 / uResolution;
  vec4 cur4 = texture(uCurrent, vUV);
  vec3 curr = cur4.rgb;
  float depth = texture(uDepth, vUV).r;
  vec2 uvUnjit = vUV - uJitter * 0.5;
  vec4 ndc = vec4(uvUnjit * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
  vec4 wp = uInvViewProj * ndc; wp /= wp.w;
  /* ship pixels carry their hull id in alpha: reproject them with that hull's own motion */
  if (cur4.a < 0.9) { wp = uShipDelta[clamp(int(cur4.a * 8.0 + 0.5), 0, 3)] * wp; wp /= wp.w; }
  vec4 pp = uPrevViewProj * wp;
  vec2 puv = (pp.xy / pp.w) * 0.5 + 0.5;
  vec3 mn = rgb2ycocg(curr), mx = mn, sum = mn;
  for (int y = -1; y <= 1; y++){ for (int x = -1; x <= 1; x++){
    if (x == 0 && y == 0) continue;
    vec3 s = rgb2ycocg(texture(uCurrent, vUV + vec2(float(x), float(y)) * texel).rgb);
    mn = min(mn, s); mx = max(mx, s); sum += s; } }
  vec3 avg = sum / 9.0;
  mn = mix(mn, avg, 0.04); mx = mix(mx, avg, 0.04);
  vec3 hist = texture(uHistory, puv).rgb;
  vec3 hy = clamp(rgb2ycocg(hist), mn, mx);
  hist = ycocg2rgb(hy);
  float off = float(puv.x < 0.0 || puv.x > 1.0 || puv.y < 0.0 || puv.y > 1.0 || uReset > 0.5);
  float blend = mix(uBlend, 0.0, off);
  float wc = 1.0 / (1.0 + luma(curr));
  float wh = 1.0 / (1.0 + luma(hist));
  vec3 outc = (curr * wc * (1.0 - blend) + hist * wh * blend) / max(wc * (1.0 - blend) + wh * blend, 1e-5);
  fragColor = vec4(outc, 1.0);
}`;
S.shaftFrag = `#version 300 es
uniform sampler2D uSrc, uDepth;
uniform vec2 uSunUV;
uniform float uDensity, uDecay, uWeight, uVisible;
in vec2 vUV;
out vec4 fragColor;
void main(){
  const int SAMPLES = 24;
  vec2 uv = vUV;
  vec2 delta = (uv - uSunUV) * (uDensity / float(SAMPLES));
  float illum = 1.0;
  vec3 acc = vec3(0.0);
  uv -= delta * ign(gl_FragCoord.xy);
  for (int i = 0; i < SAMPLES; i++){
    uv -= delta;
    float sky = step(0.9999, texture(uDepth, uv).r);
    acc += texture(uSrc, uv).rgb * sky * illum * uWeight;
    illum *= uDecay;
  }
  fragColor = vec4(acc / float(SAMPLES) * uVisible, 1.0);
}`;
S.adaptFrag = `#version 300 es
uniform sampler2D uHDR, uPrev;
uniform float uDt, uReset;
in vec2 vUV;
out vec4 fragColor;
void main(){
  float avg = clamp(luma(textureLod(uHDR, vec2(0.5), 24.0).rgb), 2e-6, 80.0);
  float prev = texture(uPrev, vec2(0.5)).r;
  if (uReset > 0.5 || prev <= 0.0) { prev = avg; }
  float rate = (avg > prev) ? 2.6 : 0.42;
  float v = prev + (avg - prev) * (1.0 - exp(-uDt * rate));
  fragColor = vec4(v, v, v, 1.0);
}`;
/* LODOS: AgX tone mapping (Troy Sobotka's base with the usual polynomial fit),
   film-like highlight desaturation so sun glints and the disc go to white,
   bloom, light shafts, bounded eye adaptation, Purkinje shift at night, rain. */
S.compositeFrag = `#version 300 es
uniform sampler2D uHDR, uBloom, uShafts, uAdapt;
uniform float uAuto, uEV, uExposure, uBloomAmount, uShaftAmount, uTime, uVignette, uAberration, uRain, uFlash, uWarp;
uniform sampler2D uDepthT;
uniform vec2 uSrcTexel;
uniform float uSharp;
uniform mat4 uInvVPc;
uniform vec3 uCamPosC;
uniform float uUnder, uNear, uFar, uFarLog, uBikubik;
uniform vec3 uUnderCol, uUnderAbs;
in vec2 vUV;
out vec4 fragColor;
` + S.exposureFn + `
vec3 agxContrast(vec3 x){
  vec3 x2 = x * x;
  vec3 x4 = x2 * x2;
  return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232;
}
vec3 agx(vec3 v){
  const mat3 m = mat3(0.842479062253094, 0.0423282422610123, 0.0423756549057051,
                      0.0784335999999992, 0.878468636469772, 0.0784336,
                      0.0792237451477643, 0.0791661274605434, 0.879142973793104);
  const float minEv = -12.47393;
  const float maxEv = 4.026069;
  vec3 x = m * max(v, vec3(1e-10));
  x = clamp(log2(x), vec3(minEv), vec3(maxEv));
  x = (x - minEv) / (maxEv - minEv);
  return agxContrast(x);
}
vec3 agxEotf(vec3 v){
  const mat3 mi = mat3(1.19687900512017, -0.0528968517574562, -0.0529716355144438,
                       -0.0980208811401368, 1.15190312990417, -0.0980434501171241,
                       -0.0990297440797205, -0.0989611768448433, 1.15107367264116);
  return mi * v;
}
vec3 agxLook(vec3 v, float satv, float power){
  float l = dot(v, vec3(0.2126, 0.7152, 0.0722));
  vec3 p = pow(max(v, vec3(0.0)), vec3(power));
  return l + satv * (p - l);
}
vec3 bikubik(sampler2D t, vec2 uv, vec2 texel){
  vec2 res = 1.0 / texel, sp = uv * res, c = floor(sp - 0.5) + 0.5, f = sp - c;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f), w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f);
  vec2 w12 = w1 + w2, o12 = w2 / w12, t0 = (c - 1.0) * texel, t3 = (c + 2.0) * texel, t12 = (c + o12) * texel;
  vec3 r = (texture(t, vec2(t0.x, t0.y)).rgb * w0.x + texture(t, vec2(t12.x, t0.y)).rgb * w12.x + texture(t, vec2(t3.x, t0.y)).rgb * w3.x) * w0.y
         + (texture(t, vec2(t0.x, t12.y)).rgb * w0.x + texture(t, vec2(t12.x, t12.y)).rgb * w12.x + texture(t, vec2(t3.x, t12.y)).rgb * w3.x) * w12.y
         + (texture(t, vec2(t0.x, t3.y)).rgb * w0.x + texture(t, vec2(t12.x, t3.y)).rgb * w12.x + texture(t, vec2(t3.x, t3.y)).rgb * w3.x) * w3.y;
  return max(r, vec3(0.0));
}
float rainLayer(vec2 uv, float sc, float sp, float t, float seed){
  vec2 p = vec2(uv.x * sc + uv.y * sc * 0.14, uv.y * sc * 0.09 + t * sp);
  vec2 id = floor(p); vec2 f = fract(p);
  float h = hash12(id + seed);
  float x = abs(f.x - 0.5 - (h - 0.5) * 0.7);
  return step(0.88, h) * (1.0 - smoothstep(0.0, 0.045, x)) * smoothstep(0.0, 0.35, f.y) * (1.0 - smoothstep(0.55, 1.0, f.y));
}
void main(){
  vec2 uv = vUV;
  if (uUnder > 0.5) { uv += vec2(sin(vUV.y * 40.0 + uTime * 2.0), cos(vUV.x * 35.0 + uTime * 1.7)) * 0.0018; }
  vec2 fromCenter = uv - 0.5;
  vec3 hdr;
  if (uAberration > 0.0001){
    vec2 ca = fromCenter * dot(fromCenter, fromCenter) * uAberration;
    hdr.r = texture(uHDR, uv + ca).r; hdr.g = texture(uHDR, uv).g; hdr.b = texture(uHDR, uv - ca).b;
  } else { hdr = uBikubik > 0.5 ? bikubik(uHDR, uv, uSrcTexel) : texture(uHDR, uv).rgb; }
  if (uSharp > 0.0){
    vec3 a1 = texture(uHDR, uv + vec2(uSrcTexel.x, 0.0)).rgb, a2 = texture(uHDR, uv - vec2(uSrcTexel.x, 0.0)).rgb;
    vec3 a3 = texture(uHDR, uv + vec2(0.0, uSrcTexel.y)).rgb, a4 = texture(uHDR, uv - vec2(0.0, uSrcTexel.y)).rgb;
    vec3 mn = min(min(a1, a2), min(min(a3, a4), hdr)), mx = max(max(a1, a2), max(max(a3, a4), hdr));
    hdr = clamp(hdr + (hdr * 4.0 - a1 - a2 - a3 - a4) * uSharp, mn, mx);
  }
  if (uUnder > 0.5){
    float lz = exp2(texture(uDepthT, uv).r * uFarLog) - 1.0;
    vec4 wq = uInvVPc * vec4(vUV * 2.0 - 1.0, 1.0, 1.0);
    vec3 rd = normalize(wq.xyz / wq.w - uCamPosC);
    vec3 fogc = uUnderCol * (0.04 + 1.3 * smoothstep(-0.6, 0.95, rd.y));
    vec3 Tw = exp(-uUnderAbs * min(lz, 220.0));
    hdr = hdr * Tw + fogc * (1.0 - Tw);
  }
  if (uWarp > 0.001){
    /* radial motion blur that grows with the logarithm of speed */
    vec2 dcw = uv - 0.5;
    vec3 accw = hdr;
    for (int i = 1; i < 12; i++){ accw += texture(uHDR, uv - dcw * (float(i) / 12.0) * 0.16 * uWarp).rgb; }
    hdr = accw / 12.0;
  }
#if SHAFTS_ON
  hdr += texture(uShafts, uv).rgb * uShaftAmount;
#endif
  float adapted = texture(uAdapt, vec2(0.5)).r;
  hdr *= exposureOf(adapted, uAuto, uEV, uExposure);
#if BLOOM_ON
  hdr += texture(uBloom, uv).rgb * uBloomAmount;
#endif
  hdr += vec3(0.75, 0.82, 1.0) * uFlash * 0.35;
  float sco = 1.0 - smoothstep(0.0016, 0.030, adapted);
  if (sco > 0.001){
    float rod = dot(hdr, vec3(0.14, 0.52, 0.34));
    hdr = mix(hdr, vec3(rod) * vec3(0.56, 0.80, 1.34), sco * 0.84);
  }
  float vig = 1.0 - (uVignette + uRain * 0.25) * dot(fromCenter, fromCenter) * 1.9;
  hdr *= clamp(vig, 0.0, 1.0);
  float lumH = luma(hdr);
  hdr = mix(hdr, vec3(lumH), smoothstep(0.7, 6.0, lumH) * 0.55);
  vec3 col = clamp(agxEotf(agxLook(agx(hdr), 1.05, 1.06)), 0.0, 1.0);
  if (uRain > 0.001){
    float r = rainLayer(uv, 90.0, 2.6, uTime, 0.0) * 0.6 + rainLayer(uv, 170.0, 3.6, uTime, 7.0) * 0.4;
    col = mix(col, vec3(luma(col)) * vec3(0.93, 0.97, 1.02), uRain * 0.35);
    col = col * (1.0 - 0.12 * uRain) + vec3(0.66, 0.72, 0.78) * r * uRain * 0.14;
  }
  col += (ign(gl_FragCoord.xy + fract(uTime) * 137.0) + ign(gl_FragCoord.xy * 1.37 + 17.0 + fract(uTime) * 91.0) - 1.0) / 255.0;
  fragColor = vec4(col, 1.0);
}`;
S.fxaaFrag = `#version 300 es
uniform sampler2D uSrc;
uniform vec2 uTexel;
in vec2 vUV;
out vec4 fragColor;
void main(){
  vec3 rgbNW = texture(uSrc, vUV + vec2(-1.0, -1.0) * uTexel).rgb;
  vec3 rgbNE = texture(uSrc, vUV + vec2( 1.0, -1.0) * uTexel).rgb;
  vec3 rgbSW = texture(uSrc, vUV + vec2(-1.0,  1.0) * uTexel).rgb;
  vec3 rgbSE = texture(uSrc, vUV + vec2( 1.0,  1.0) * uTexel).rgb;
  vec3 rgbM  = texture(uSrc, vUV).rgb;
  const vec3 L = vec3(0.299, 0.587, 0.114);
  float lNW = dot(rgbNW, L), lNE = dot(rgbNE, L), lSW = dot(rgbSW, L), lSE = dot(rgbSE, L), lM = dot(rgbM, L);
  float lMin = min(lM, min(min(lNW, lNE), min(lSW, lSE)));
  float lMax = max(lM, max(max(lNW, lNE), max(lSW, lSE)));
  vec2 dir = vec2(-((lNW + lNE) - (lSW + lSE)), ((lNW + lSW) - (lNE + lSE)));
  float dirReduce = max((lNW + lNE + lSW + lSE) * 0.25 * 0.0312, 0.0078);
  float rcpDirMin = 1.0 / (min(abs(dir.x), abs(dir.y)) + dirReduce);
  dir = clamp(dir * rcpDirMin, vec2(-8.0), vec2(8.0)) * uTexel;
  vec3 rgbA = 0.5 * (texture(uSrc, vUV + dir * (1.0 / 3.0 - 0.5)).rgb + texture(uSrc, vUV + dir * (2.0 / 3.0 - 0.5)).rgb);
  vec3 rgbB = rgbA * 0.5 + 0.25 * (texture(uSrc, vUV - dir * 0.5).rgb + texture(uSrc, vUV + dir * 0.5).rgb);
  float lB = dot(rgbB, L);
  fragColor = vec4((lB < lMin || lB > lMax) ? rgbA : rgbB, 1.0);
}`;

/* LODOS: bow spray. Point sprites with a grainy droplet disc, lit by the sun
   and the sky, premultiplied over the sea. */

function buildOceanDisc(rings, segs, rMin, rMax) {
  const vcount = (rings + 1) * (segs + 1);
  const pos = new Float32Array(vcount * 2);
  const grid = new Float32Array(vcount * 2);
  let v = 0;
  for (let r = 0; r <= rings; r++) {
    const radius = r === 0 ? 0 : rMin * Math.pow(rMax / rMin, (r - 1) / (rings - 1));
    for (let s = 0; s <= segs; s++) {
      const a = (s / segs) * TAU;
      pos[v * 2] = Math.cos(a) * radius; pos[v * 2 + 1] = Math.sin(a) * radius;
      grid[v * 2] = r; grid[v * 2 + 1] = s;
      v++;
    }
  }
  const idx = new Uint32Array(rings * segs * 6);
  let i = 0;
  for (let r = 0; r < rings; r++) {
    for (let s = 0; s < segs; s++) {
      const a = r * (segs + 1) + s, b = a + 1, c = a + segs + 1, d = c + 1;
      idx[i++] = a; idx[i++] = c; idx[i++] = b;
      idx[i++] = b; idx[i++] = c; idx[i++] = d;
    }
  }
  return { pos: pos, grid: grid, idx: idx, tris: idx.length / 3 };
}
class MeshBuilder {
  constructor() { this.p = []; this.n = []; this.t = []; this.m = []; this.i = []; }
  get count() { return this.p.length / 3; }
  vert(x, y, z, nx, ny, nz, u, vv, mat) {
    this.p.push(x, y, z); this.n.push(nx, ny, nz); this.t.push(u, vv); this.m.push(mat);
    return this.count - 1;
  }
  tri(a, b, c) { this.i.push(a, b, c); }
  quad(a, b, c, d) { this.i.push(a, b, c, a, c, d); }
  face(p0, p1, p2, p3, mat, uvScale) {
    const e1 = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]];
    const e2 = [p3[0] - p0[0], p3[1] - p0[1], p3[2] - p0[2]];
    const n = V3.norm([0, 0, 0], V3.cross([0, 0, 0], e1, e2));
    const s = uvScale === undefined ? 1 : uvScale;
    const a = this.vert(p0[0], p0[1], p0[2], n[0], n[1], n[2], 0, 0, mat);
    const b = this.vert(p1[0], p1[1], p1[2], n[0], n[1], n[2], s, 0, mat);
    const c = this.vert(p2[0], p2[1], p2[2], n[0], n[1], n[2], s, s, mat);
    const d = this.vert(p3[0], p3[1], p3[2], n[0], n[1], n[2], 0, s, mat);
    this.quad(a, b, c, d);
  }
  box(cx, cy, cz, hx, hy, hz, mat, rotY) {
    const c = Math.cos(rotY || 0), s = Math.sin(rotY || 0);
    const P = (x, y, z) => [cx + x * c + z * s, cy + y, cz - x * s + z * c];
    const v = [P(-hx, -hy, -hz), P(hx, -hy, -hz), P(hx, -hy, hz), P(-hx, -hy, hz),
               P(-hx, hy, -hz), P(hx, hy, -hz), P(hx, hy, hz), P(-hx, hy, hz)];
    this.face(v[4], v[5], v[6], v[7], mat);
    this.face(v[3], v[2], v[1], v[0], mat);
    this.face(v[0], v[1], v[5], v[4], mat);
    this.face(v[2], v[3], v[7], v[6], mat);
    this.face(v[1], v[2], v[6], v[5], mat);
    this.face(v[3], v[0], v[4], v[7], mat);
  }
  tube(a, b, r0, r1, sides, mat) {
    const dir = V3.norm([0, 0, 0], V3.sub([0, 0, 0], b, a));
    const up = Math.abs(dir[1]) > 0.94 ? [1, 0, 0] : [0, 1, 0];
    const rt = V3.norm([0, 0, 0], V3.cross([0, 0, 0], up, dir));
    const fw = V3.cross([0, 0, 0], dir, rt);
    const ring = [];
    for (let s = 0; s < sides; s++) {
      const ang = (s / sides) * TAU, ca = Math.cos(ang), sa = Math.sin(ang);
      const nx = rt[0] * ca + fw[0] * sa, ny = rt[1] * ca + fw[1] * sa, nz = rt[2] * ca + fw[2] * sa;
      const u = s / sides;
      const i0 = this.vert(a[0] + nx * r0, a[1] + ny * r0, a[2] + nz * r0, nx, ny, nz, u, 0, mat);
      const i1 = this.vert(b[0] + nx * r1, b[1] + ny * r1, b[2] + nz * r1, nx, ny, nz, u, 1, mat);
      ring.push([i0, i1]);
    }
    for (let s = 0; s < sides; s++) {
      const c0 = ring[s], c1 = ring[(s + 1) % sides];
      this.quad(c0[0], c1[0], c1[1], c0[1]);
    }
  }
  sphere(cx, cy, cz, rx, ry, rz, mat, seg) {
    const S_ = seg || 8, Rn = Math.max(3, S_ >> 1), base = this.count;
    for (let i = 0; i <= Rn; i++) {
      const th = Math.PI * i / Rn, st = Math.sin(th), ct = Math.cos(th);
      for (let j = 0; j <= S_; j++) {
        const ph = TAU * j / S_, sp = Math.sin(ph), cp = Math.cos(ph);
        const nx = st * cp / rx, ny = ct / ry, nz = st * sp / rz, nl = Math.hypot(nx, ny, nz) || 1;
        this.vert(cx + rx * st * cp, cy + ry * ct, cz + rz * st * sp, nx / nl, ny / nl, nz / nl, j / S_, i / Rn, mat);
      }
    }
    for (let i = 0; i < Rn; i++) {
      for (let j = 0; j < S_; j++) {
        const a = base + i * (S_ + 1) + j, b = a + 1, d = a + S_ + 1, c = d + 1;
        this.quad(a, b, c, d);
      }
    }
  }
  finalize() {
    return {
      pos: new Float32Array(this.p), nrm: new Float32Array(this.n),
      uv: new Float32Array(this.t), mat: new Float32Array(this.m),
      idx: (this.count > 65535 ? new Uint32Array(this.i) : new Uint16Array(this.i)),
      tris: this.i.length / 3,
    };
  }
}

function noiseBuffer(ctx, type) {
  const len = ctx.sampleRate * 3;
  const b = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = b.getChannelData(0);
  let last = 0, b0 = 0, b1 = 0, b2 = 0;
  for (let i = 0; i < len; i++) {
    const w = Math.random() * 2 - 1;
    if (type === 'brown') { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; }
    else if (type === 'pink') { b0 = 0.99765 * b0 + w * 0.0990460; b1 = 0.96300 * b1 + w * 0.2965164; b2 = 0.57000 * b2 + w * 1.0526913; d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.18; }
    else { d[i] = w * 0.5; }
  }
  return b;
}

function cascadeLayout(count) {
  if (count >= 4) { return [600.0, 120.0, 24.0, 4.8]; }
  return count >= 3 ? [384.0, 64.0, 9.0] : [384.0, 28.0];
}
function cascadeFades(count) {
  if (count >= 4) { return [1e9, 1800.0, 320.0, 60.0]; }
  return count >= 3 ? [1e9, 900.0, 140.0, 1.0] : [1e9, 420.0, 1.0, 1.0];
}


function setAniso(tex, amount) {
  const ext = gl.getExtension('EXT_texture_filter_anisotropic');
  if (!ext) { return; }
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameterf(gl.TEXTURE_2D, ext.TEXTURE_MAX_ANISOTROPY_EXT, amount);
  gl.bindTexture(gl.TEXTURE_2D, null);
}

function createSkyCube(size) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_CUBE_MAP, tex);
  for (let f = 0; f < 6; f++) {
    gl.texImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X + f, 0, gl.RGBA16F, size, size, 0, gl.RGBA, gl.HALF_FLOAT, null);
  }
  gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.generateMipmap(gl.TEXTURE_CUBE_MAP);
  gl.bindTexture(gl.TEXTURE_CUBE_MAP, null);
  return { tex: tex, fbo: gl.createFramebuffer(), size: size, mips: Math.floor(Math.log2(size)) };
}
function createShadowMap(size) {
  const tex = tex2D(size, size, gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, { filter: gl.LINEAR, compare: true });
  const f = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, f);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0);
  gl.drawBuffers([gl.NONE]);
  gl.readBuffer(gl.NONE);
  const st = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  if (st !== gl.FRAMEBUFFER_COMPLETE) { throw new Error('shadow fbo incomplete 0x' + st.toString(16)); }
  return { tex: tex, fbo: f, size: size, mat: M4.create() };
}

function unresolvedSlope() {
  const U = Math.max(0.6, state.windSpeed);
  const cm = (0.003 + 0.00512 * U) * 0.5;
  const resolved = (RES.slopeResolved || 0) * state.amp * state.amp * 0.5;
  return clamp(cm - resolved, 0.0008, cm);
}
function julianDay(y, mo, d, hoursUT) {
  let yy = y, mm = mo;
  if (mm <= 2) { yy -= 1; mm += 12; }
  const A = Math.floor(yy / 100), B = 2 - A + Math.floor(A / 4);
  return Math.floor(365.25 * (yy + 4716)) + Math.floor(30.6001 * (mm + 1)) + d + B - 1524.5 + hoursUT / 24;
}
function sunEquatorial(jd) {
  const n = jd - 2451545.0;
  const L = (280.460 + 0.9856474 * n) * DEG;
  const g = (357.528 + 0.9856003 * n) * DEG;
  const lam = L + (1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * DEG;
  const eps = (23.439 - 3.6e-7 * n) * DEG;
  return { ra: Math.atan2(Math.cos(eps) * Math.sin(lam), Math.cos(lam)), dec: Math.asin(Math.sin(eps) * Math.sin(lam)),
    dist: (1.00014 - 0.01671 * Math.cos(g) - 0.00014 * Math.cos(2 * g)) * 1.495979e8, radius: 696000 };
}
function moonEquatorial(jd) {
  const T = (jd - 2451545.0) / 36525.0;
  const Lp = (218.3164477 + 481267.88123421 * T) * DEG;
  const D = (297.8501921 + 445267.1114034 * T) * DEG;
  const M = (357.5291092 + 35999.0502909 * T) * DEG;
  const Mp = (134.9633964 + 477198.8675055 * T) * DEG;
  const F = (93.2720950 + 483202.0175233 * T) * DEG;
  const lon = Lp + (6.289 * Math.sin(Mp) + 1.274 * Math.sin(2 * D - Mp) + 0.658 * Math.sin(2 * D)
    + 0.214 * Math.sin(2 * Mp) - 0.186 * Math.sin(M) - 0.114 * Math.sin(2 * F)
    + 0.059 * Math.sin(2 * D - 2 * Mp) + 0.057 * Math.sin(2 * D - M - Mp)
    + 0.053 * Math.sin(2 * D + Mp) - 0.046 * Math.sin(2 * D - M)
    - 0.041 * Math.sin(M - Mp) - 0.035 * Math.sin(D)) * DEG;
  const lat = (5.128 * Math.sin(F) + 0.281 * Math.sin(Mp + F) - 0.278 * Math.sin(F - Mp)
    - 0.173 * Math.sin(2 * D - F) + 0.055 * Math.sin(2 * D - Mp + F)
    - 0.046 * Math.sin(2 * D - Mp - F) + 0.033 * Math.sin(2 * D + F)) * DEG;
  const dist = 385000.56 - 20905.355 * Math.cos(Mp) - 3699.111 * Math.cos(2 * D - Mp)
    - 2955.968 * Math.cos(2 * D) - 569.925 * Math.cos(2 * Mp)
    + 246.158 * Math.cos(2 * D - 2 * Mp) - 152.138 * Math.cos(2 * D - M - Mp);
  const eps = (23.439 - 3.6e-7 * (jd - 2451545.0)) * DEG;
  const sl = Math.sin(lon), cl = Math.cos(lon), sb = Math.sin(lat), cb = Math.cos(lat);
  return { ra: Math.atan2(sl * Math.cos(eps) - (sb / cb) * Math.sin(eps), cl),
    dec: Math.asin(sb * Math.cos(eps) + cb * Math.sin(eps) * sl), dist: dist, radius: 1737.4 };
}
function gmstRad(jd) { const d = jd - 2451545.0; return (((280.46061837 + 360.98564736629 * d) % 360) + 360) % 360 * DEG; }
function toHorizon(ra, dec, latRad, lonRad, jd, refract) {
  const H = gmstRad(jd) + lonRad - ra;
  const sinAlt = Math.sin(dec) * Math.sin(latRad) + Math.cos(dec) * Math.cos(latRad) * Math.cos(H);
  let alt = Math.asin(clamp(sinAlt, -1, 1));
  const az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(latRad) - Math.tan(dec) * Math.cos(latRad)) + Math.PI;
  if (refract) {
    const a = alt / DEG;
    if (a > -1.5) { alt += (1.02 / Math.tan((a + 10.3 / (a + 5.11)) * DEG)) / 60 * DEG; }
  }
  return [Math.cos(alt) * Math.sin(az), Math.sin(alt), Math.cos(alt) * Math.cos(az)];
}
function skyRotation(latRad, lonRad, jd) {
  const cols = [toHorizon(0, 0, latRad, lonRad, jd, false), toHorizon(Math.PI / 2, 0, latRad, lonRad, jd, false),
    toHorizon(0, Math.PI / 2, latRad, lonRad, jd, false)];
  return new Float32Array([cols[0][0], cols[1][0], cols[2][0], cols[0][1], cols[1][1], cols[2][1], cols[0][2], cols[1][2], cols[2][2]]);
}
const sky = { sun: [0, 1, 0], moon: [0, -1, 0], sunAng: 0.004654, moonAng: 0.004524,
  moonIllum: 0, moonBright: 0, rot: new Float32Array(9), jd: 0, sunAlt: 0, moonAlt: 0 };
function updateAstronomy() {
  const latR = state.lat * DEG, lonR = state.lon * DEG;
  sky.jd = julianDay(state.year, state.month, state.day, state.tod - state.tz);
  const Sq = sunEquatorial(sky.jd), Mn = moonEquatorial(sky.jd);
  sky.sun = toHorizon(Sq.ra, Sq.dec, latR, lonR, sky.jd, true);
  sky.moon = toHorizon(Mn.ra, Mn.dec, latR, lonR, sky.jd, true);
  sky.sunAng = Math.asin(Sq.radius / Sq.dist);
  sky.moonAng = Math.asin(Mn.radius / Mn.dist);
  sky.sunAlt = Math.asin(clamp(sky.sun[1], -1, 1));
  sky.moonAlt = Math.asin(clamp(sky.moon[1], -1, 1));
  const cosEl = Math.cos(Sq.dec) * Math.cos(Mn.dec) * Math.cos(Sq.ra - Mn.ra) + Math.sin(Sq.dec) * Math.sin(Mn.dec);
  sky.moonIllum = (1 - clamp(cosEl, -1, 1)) * 0.5;
  const dLon = ((Mn.ra - Sq.ra) % TAU + TAU) % TAU;
  sky.waxing = dLon < Math.PI;
  sky.rot = skyRotation(latR, lonR, sky.jd);
  sky.moonBright = Math.pow(sky.moonIllum, 1.6) * (1 / 150) * smoothstep(-0.06, 0.05, sky.moon[1]);
}
/* Direct sun (or moon) colour after the atmosphere: the same Rayleigh, Mie,
   marine aerosol and ozone medium as the sky LUTs, so the disc, the light on
   the ship and the sky agree at sunset. */
function bodyColorFor(dir, turbidity) {
  const haze = turbidity * 1.5;
  const RGk = 6360, RTk = 6460, r0 = RGk + 0.03;
  const d = [dir[0], Math.max(dir[1], -0.02), dir[2]];
  const dl = Math.hypot(d[0], d[1], d[2]); d[0] /= dl; d[1] /= dl; d[2] /= dl;
  const b = r0 * d[1], c = r0 * r0 - RTk * RTk;
  const disc = b * b - c;
  if (disc < 0) { return [0, 0, 0]; }
  const len = -b + Math.sqrt(disc);
  const steps = 24;
  let o0 = 0, o1 = 0, o2 = 0;
  for (let i = 0; i < steps; i++) {
    const x0 = i / steps, x1 = (i + 1) / steps;
    const t0 = len * x0 * x0 * x0, t1 = len * x1 * x1 * x1, ds = t1 - t0;
    const s = (t0 + t1) * 0.5;
    const h = Math.max(Math.hypot(d[0] * s, r0 + d[1] * s, d[2] * s) - RGk, 0);
    const dR = Math.exp(-h / 8), dM = Math.exp(-h / 1.2) * haze, dO = Math.max(0, 1 - Math.abs(h - 25) / 15);
    o0 += (5.802e-3 * dR + 4.4e-3 * dM + 0.650e-3 * dO) * ds;
    o1 += (13.558e-3 * dR + 4.4e-3 * dM + 1.881e-3 * dO) * ds;
    o2 += (33.1e-3 * dR + 4.4e-3 * dM + 0.085e-3 * dO) * ds;
  }
  const below = smoothstep(-0.06, 0.02, dir[1]);
  return [Math.exp(-o0) * below, Math.exp(-o1) * below, Math.exp(-o2) * below];
}

function pcgJS(v) {
  v = v >>> 0;
  const s = (Math.imul(v, 747796405) + 2891336453) >>> 0;
  const w = Math.imul(((s >>> ((s >>> 28) + 4)) ^ s) >>> 0, 277803737) >>> 0;
  return ((w >>> 22) ^ w) >>> 0;
}
function gradJS(ix, iy) {
  const h = pcgJS((Math.imul(ix >>> 0, 1664525) + pcgJS(((iy >>> 0) + 1013904223) >>> 0)) >>> 0);
  const a = h * (6.28318530718 / 4294967296.0);
  return [Math.cos(a), Math.sin(a)];
}
function gnoiseJS(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10), uy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const g00 = gradJS(ix, iy), g10 = gradJS(ix + 1, iy), g01 = gradJS(ix, iy + 1), g11 = gradJS(ix + 1, iy + 1);
  const a = g00[0] * fx + g00[1] * fy, b = g10[0] * (fx - 1) + g10[1] * fy;
  const c = g01[0] * fx + g01[1] * (fy - 1), d = g11[0] * (fx - 1) + g11[1] * (fy - 1);
  return lerp(lerp(a, b, ux), lerp(c, d, ux), uy);
}
function cloudFbmJS(x, y, oct, billow) {
  let s = 0, a = 0.5, qx = x, qy = y;
  for (let i = 0; i < oct; i++) {
    let n = gnoiseJS(qx, qy);
    if (i >= 2) { n = n + (Math.abs(n) * 2 - 0.38 - n) * billow; }
    s += a * n;
    const nx = (0.8 * qx - 0.6 * qy) * 2.03 + 13.1, ny = (0.6 * qx + 0.8 * qy) * 2.03 + 7.7;
    qx = nx; qy = ny; a *= 0.5;
  }
  return s;
}

const CUBE_BASIS = [
  { f: [1, 0, 0], r: [0, 0, -1], u: [0, -1, 0] },
  { f: [-1, 0, 0], r: [0, 0, 1], u: [0, -1, 0] },
  { f: [0, 1, 0], r: [1, 0, 0], u: [0, 0, 1] },
  { f: [0, -1, 0], r: [1, 0, 0], u: [0, 0, -1] },
  { f: [0, 0, 1], r: [1, 0, 0], u: [0, -1, 0] },
  { f: [0, 0, -1], r: [-1, 0, 0], u: [0, -1, 0] },
];

function simulateOcean(dt) {
  const t = tier(), N = t.fftN, log2N = Math.round(Math.log2(N));
  gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
  for (let ci = 0; ci < RES.cascades.length; ci++) {
    const c = RES.cascades[ci];
    const sp = PROG.spectrum.use();
    sp.f('uTime', state.time).f('uN', N).f('uL', c.L).f('uDepth', 500.0);
    for (let mode = 0; mode < 2; mode++) {
      bindTarget(mode === 0 ? c.fboA : c.fboB, N, N);
      sp.i('uMode', mode).tex('uH0', c.h0);
      drawQuad();
      sp.unit = 0;
    }
    const fp = PROG.fft.use();
    for (let chain = 0; chain < 2; chain++) {
      let src = chain === 0 ? c.chainA : c.chainB;
      let srcFBO = chain === 0 ? c.fboA : c.fboB;
      let dstTex = RES.scratch, dstFBO = RES.scratchFBO;
      for (let dir = 0; dir < 2; dir++) {
        for (let stage = 0; stage < log2N; stage++) {
          bindTarget(dstFBO, N, N);
          fp.unit = 0;
          fp.i('uStage', stage).i('uHorizontal', dir === 0 ? 1 : 0).tex('uButterfly', RES.butterfly).tex('uSrc', src);
          drawQuad();
          const ts = src, tf = srcFBO;
          src = dstTex; srcFBO = dstFBO; dstTex = ts; dstFBO = tf;
        }
      }
    }
    const prev = c.cur; c.cur = 1 - c.cur;
    bindTarget(c.out[c.cur], N, N);
    const up = PROG.unpack.use();
    up.f('uChop', state.chop).f('uAmp', state.amp)
      .f('uFoamInject', 1.8).f('uFoamDecay', 0.42).f('uFoamThreshold', 0.62).f('uDt', dt)
      .tex('uChainA', c.chainA).tex('uChainB', c.chainB).tex('uPrevDeriv', c.deriv[prev]);
    drawQuad();
    gl.bindTexture(gl.TEXTURE_2D, c.disp); gl.generateMipmap(gl.TEXTURE_2D);
    gl.bindTexture(gl.TEXTURE_2D, c.deriv[c.cur]); gl.generateMipmap(gl.TEXTURE_2D);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }
}
function bindCascades(p) {
  const c = RES.cascades;
  const L = [0, 1, 2, 3].map((i) => (c[i] ? c[i].L : 1));
  const f = cascadeFades(tier().cascades);
  p.v4('uCascadeL', L[0], L[1], L[2], L[3]);
  p.v4('uCascadeFade', f[0], f[1] || 1, f[2] || 1, f[3] || 1);
  for (let i = 0; i < c.length; i++) {
    p.tex('uDisp' + i, c[i].disp);
    p.tex('uDeriv' + i, c[i].deriv[c[i].cur]);
    p.tex('uMom' + i, c[i].mom);
  }
}

const GPUPROF = {
  ext: null, on: false, cur: null, frameSecs: [], pending: [], ms: Object.create(null), total: 0,
  init() { this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2'); this.on = !!this.ext; this.cur = null; this.frameSecs = []; this.pending = []; },
  begin(name) {
    if (!this.on) { return; }
    if (this.cur) { this.end(); }
    const q = gl.createQuery();
    gl.beginQuery(this.ext.TIME_ELAPSED_EXT, q);
    this.cur = { name: name, q: q };
  },
  end() {
    if (!this.on || !this.cur) { return; }
    gl.endQuery(this.ext.TIME_ELAPSED_EXT);
    this.frameSecs.push(this.cur); this.cur = null;
  },
  frame() {
    if (!this.on) { return; }
    if (this.cur) { this.end(); }
    this.pending.push(this.frameSecs); this.frameSecs = [];
    while (this.pending.length) {
      const f = this.pending[0], last = f[f.length - 1];
      if (last && !gl.getQueryParameter(last.q, gl.QUERY_RESULT_AVAILABLE)) { break; }
      const disjoint = gl.getParameter(this.ext.GPU_DISJOINT_EXT);
      let tot = 0;
      for (let i = 0; i < f.length; i++) {
        const s = f[i], ms = gl.getQueryParameter(s.q, gl.QUERY_RESULT) / 1e6;
        gl.deleteQuery(s.q);
        if (!disjoint) { this.ms[s.name] = this.ms[s.name] === undefined ? ms : this.ms[s.name] * 0.9 + ms * 0.1; tot += ms; }
      }
      if (!disjoint && f.length) { this.total = this.total ? this.total * 0.9 + tot * 0.1 : tot; }
      this.pending.shift();
    }
    while (this.pending.length > 8) { this.pending.shift().forEach((s) => gl.deleteQuery(s.q)); }
  },
  text() {
    if (!this.on) { return 'ölçer yok'; }
    const top = Object.keys(this.ms).sort((a, b) => this.ms[b] - this.ms[a]).slice(0, 3);
    return this.total.toFixed(1) + ' ms · ' + top.map((k) => k + ' ' + this.ms[k].toFixed(1)).join(' · ');
  },
};
/* ---- LODOS: self test (open the page with ?test, or call LODOS.selfTest()) ---- */

function rawPads() { try { return navigator.getGamepads ? Array.from(navigator.getGamepads() || []) : []; } catch (e) { return []; } }
function padPressedAny(g) { return g.buttons.some((b) => (typeof b === 'object' ? b.pressed : b > 0.5)); }
function readPad() {
  const list = rawPads();
  let gp = PAD.index >= 0 ? list[PAD.index] : null;
  if (!gp || !gp.connected) { gp = null; PAD.index = -1; }
  for (let i = 0; i < list.length; i++) {
    const g = list[i];
    if (!g || !g.connected || g === gp || !g.buttons || g.buttons.length < 10) { continue; }
    if (!gp || padPressedAny(g)) { gp = g; PAD.index = g.index; PAD.prev = []; break; }
  }
  return gp;
}
function normPad(gp) {
  const out = PAD.norm || (PAD.norm = { b: new Array(17).fill(false), v: new Array(17).fill(0), ax: [0, 0, 0, 0] });
  const B = gp.buttons, A = gp.axes || [];
  const bv = (i) => { const b = B[i]; return b ? (typeof b === 'object' ? b.value : +b) : 0; };
  const bp = (i) => { const b = B[i]; return !!(b && (typeof b === 'object' ? (b.pressed || b.value > 0.5) : b > 0.5)); };
  if (gp.mapping === 'standard' || B.length >= 17) {
    for (let i = 0; i < 17; i++) { out.b[i] = bp(i); out.v[i] = bv(i); }
    out.ax[0] = A[0] || 0; out.ax[1] = A[1] || 0; out.ax[2] = A[2] || 0; out.ax[3] = A[3] || 0;
  } else {
    const map = [0, 1, 2, 3, 4, 5, -1, -1, 6, 7, 9, 10, -1, -1, -1, -1, 8];
    for (let i = 0; i < 17; i++) { const j = map[i]; out.b[i] = j >= 0 ? bp(j) : false; out.v[i] = j >= 0 ? bv(j) : 0; }
    const trig = (v, k) => { if (v === undefined) { return 0; } if (v < -0.5) { PAD.trigSeen[k] = true; } return PAD.trigSeen[k] ? (v + 1) / 2 : Math.max(v, 0); };
    out.v[6] = trig(A[2], 0); out.v[7] = trig(A[5], 1); out.b[6] = out.v[6] > 0.5; out.b[7] = out.v[7] > 0.5;
    const hx = A[6] || 0, hy = A[7] || 0;
    out.b[12] = hy < -0.5; out.b[13] = hy > 0.5; out.b[14] = hx < -0.5; out.b[15] = hx > 0.5;
    out.ax[0] = A[0] || 0; out.ax[1] = A[1] || 0; out.ax[2] = A[3] || 0; out.ax[3] = A[4] || 0;
  }
  return out;
}
function padDz(v, d) { const a = Math.abs(v); return a <= d ? 0 : Math.sign(v) * Math.pow(Math.min((a - d) / (1 - d), 1), 1.35); }
