/* ============================ ORTAK GLSL ============================
   Kameraya göre konum (float32 hassasiyeti 300 km'de bile sorun olmasın diye), dünya eğriliği,
   logaritmik derinlik (0,1 m kokpitten 300 km ufka tek derinlik tamponu), hava perspektifi
   (Rayleigh + deniz pusu, yüksekliğe göre üstel yoğunluk; uzaklaşan dağ maviye ve gök rengine döner). */
S.logDepth = `
uniform float uFC;           // 2 / log2(far + 1)
uniform float uFarLog;       // log2(far + 1)
void logDepthOut(inout vec4 p){ p.z = (log2(max(1e-6, 1.0 + p.w)) * uFC - 1.0) * p.w; }
float linFromLog(float d){ return exp2(d * uFarLog) - 1.0; }
`;
S.egrilik = `
const float R_EARTH = 6371000.0;
// rel: position relative to the camera (metres); the planet drops away as d^2 / 2R
vec3 egri(vec3 rel){ rel.y -= dot(rel.xz, rel.xz) / (2.0 * R_EARTH); return rel; }
`;
/* needs skyAll(dir) and sunIllum() from S.skyCommon (atmosphere LUTs) */
S.havaPerspektifi = `
uniform float uCamAlt, uHazeK, uFogK;
uniform vec3 uFogCol;
const vec3 BR = vec3(5.802e-6, 13.558e-6, 33.1e-6);
float densInt(float h0, float h1, float d, float H){
  float dh = h1 - h0;
  if (abs(dh) < 1.0) return d * exp(-0.5 * (h0 + h1) / H);
  return d * H / dh * (exp(-h0 / H) - exp(-h1 / H));
}
// returns transmittance in .rgb of t, inscatter added to col
vec3 aerial(vec3 col, vec3 rel, float pAlt){
  float d = length(rel);
  vec3 dir = rel / max(d, 1e-3);
  float h0 = max(uCamAlt, 0.0), h1 = max(pAlt, 0.0);
  float rR = densInt(h0, h1, d, 8000.0);
  float rM = densInt(h0, h1, d, 1200.0);
  vec3 tau = BR * rR + vec3(1.6e-5 * uHazeK) * rM + vec3(uFogK) * d * exp(-0.5 * (h0 + h1) / 600.0);
  vec3 T = exp(-tau);
  vec3 hz = skyAll(normalize(vec3(dir.x, max(dir.y, 0.015), dir.z)));
  vec3 L = mix(hz, uFogCol, clamp(uFogK * 3000.0, 0.0, 1.0));
  return col * T + L * (1.0 - T);
}
`;
