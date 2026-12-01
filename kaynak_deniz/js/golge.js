/* ============================ YAKIN GÖLGE ============================
   Üç kademeli gölge haritası (0-45 m, 45-450 m, 450-3500 m), tek bir atlas dokuda yan yana.
   Kademe merkezleri ışık uzayında doku pikseline oturtulur (kayarken titremez). Gölge düşürenler:
   uçak, binalar, ağaçlar, hangarlar. Arazi kendi gölgesini ayrı pişmiş haritadan alır. */
const YAKIN_GOLGE_GLSL = `
uniform highp sampler2DShadow uCsm;
uniform mat4 uCsmMat[3];
uniform vec4 uCsmSplit;
uniform float uCsmTexel;
float csm(vec3 rel, float NoL){
  float d = length(rel);
  int ci = d < uCsmSplit.x ? 0 : (d < uCsmSplit.y ? 1 : (d < uCsmSplit.z ? 2 : 3));
  if (ci > 2) return 1.0;
  vec4 sc = uCsmMat[ci] * vec4(rel, 1.0);
  vec3 p = sc.xyz / sc.w * 0.5 + 0.5;
  if (p.x < 0.002 || p.y < 0.002 || p.x > 0.998 || p.y > 0.998 || p.z > 1.0) return 1.0;
  float bias = (0.0004 + 0.0012 * (1.0 - NoL)) * (ci == 0 ? 1.0 : (ci == 1 ? 1.6 : 2.4));
  vec2 uv = vec2((float(ci) + p.x) / 3.0, p.y);
  float s = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++){
    s += textureLod(uCsm, vec3(uv + vec2(float(x) / 3.0, float(y)) * uCsmTexel, p.z - bias), 0.0);
  }
  float fade = smoothstep(uCsmSplit.z * 0.85, uCsmSplit.z, d);
  return mix(s / 9.0, 1.0, fade);
}
`;
const GOLGE = {
  S: 2048, tex: null, fbo: null, mats: [M4.create(), M4.create(), M4.create()], matArr: new Float32Array(48),
  split: [45, 450, 3500], casters: [],
  init() {
    const S = this.S;
    this.tex = tex2D(S * 3, S, gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, { filter: gl.LINEAR, compare: true });
    this.fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.tex, 0);
    gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  },
  /* casters: functions (vpRel) => draws depth with PROG.derinlik */
  ciz() {
    const L = GOK.sun[1] > 0.02 ? GOK.sun : (GOK.moon[1] > 0.05 ? GOK.moon : GOK.sun);
    const Ld = [L[0], Math.max(L[1], 0.08), L[2]];
    const ll = Math.hypot(Ld[0], Ld[1], Ld[2]); Ld[0] /= ll; Ld[1] /= ll; Ld[2] /= ll;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.viewport(0, 0, this.S * 3, this.S);
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LEQUAL);
    gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.CULL_FACE);
    const fwd = cam.fwd;
    let near = 0;
    for (let c = 0; c < 3; c++) {
      const far = this.split[c];
      const mid = (near + far) * 0.5;
      const tanF = Math.tan(cam.fovNow * 0.5) * Math.max(cam.aspect, 1);
      const r = Math.hypot(far - mid, far * tanF * 1.42) * 1.02;
      const ctr = [fwd[0] * mid, fwd[1] * mid, fwd[2] * mid];
      // stable: snap the centre to the light-space texel grid
      const up = Math.abs(Ld[1]) > 0.98 ? [0, 0, 1] : [0, 1, 0];
      const view = M4.lookAt(M4.create(), [Ld[0] * 3000, Ld[1] * 3000, Ld[2] * 3000], [0, 0, 0], up);
      const lc = M4.transformPoint([0, 0, 0], view, ctr);
      const texel = 2 * r / this.S;
      // world offset of the camera folded in, so the grid stays fixed in the world, not the camera
      const wc = M4.transformPoint([0, 0, 0], view, [cam.pos[0] % 4096, cam.pos[1] % 4096, cam.pos[2] % 4096]);
      lc[0] = Math.round((lc[0] + wc[0]) / texel) * texel - wc[0];
      lc[1] = Math.round((lc[1] + wc[1]) / texel) * texel - wc[1];
      const proj = M4.ortho(M4.create(), lc[0] - r, lc[0] + r, lc[1] - r, lc[1] + r, Math.max(1, -lc[2] - r - 2500), -lc[2] + r + 600);
      M4.mul(this.mats[c], proj, view);
      this.matArr.set(this.mats[c], c * 16);
      gl.viewport(c * this.S, 0, this.S, this.S);
      for (const f of this.casters) { f(this.mats[c], c); }
      near = far;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  },
  bagla(p) {
    p.tex('uCsm', this.tex).m4('uCsmMat', this.matArr)
     .v4('uCsmSplit', this.split[0], this.split[1], this.split[2], 0).f('uCsmTexel', 1 / this.S);
    return p;
  },
};
S.derinlikVert = `#version 300 es
layout(location = 0) in vec3 aPos;
uniform mat4 uMVP;
void main(){ gl_Position = uMVP * vec4(aPos, 1.0); }`;
S.derinlikFrag = `#version 300 es
void main(){}`;
