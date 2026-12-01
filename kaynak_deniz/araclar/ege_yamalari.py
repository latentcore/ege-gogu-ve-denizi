"""Ege Göğü kaynak modüllerini (kaynak/js, DEĞİŞMEZ) okuyup birleşik oyun için yamalı kopyalarını
kaynak_deniz/js altına yazar. Her yama tam beklenen sayıda eşleşmek zorundadır; biri tutmazsa hiçbir şey yazılmaz.
Yamanın türü: (a) Lodos parçalarını Ege kare döngüsüne bağlayan çağrılar, (b) amfibi/hidrodinamik kancaları,
(c) piksel kalitesi (uydu dokusu mip + anizotropi + gradyanla örnekleme, yerel çözünürlük, bikübik büyütme).
python -I kaynak_deniz/araclar/ege_yamalari.py"""
import os, sys, shutil

K = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASIL = os.path.join(os.path.dirname(K), 'kaynak')
YAMA = {}


def y(dosya, eski, yeni, say=1):
    YAMA.setdefault(dosya, []).append((eski, yeni, say))


# ------------------------------------------------------------------ fdm.js
y('js/fdm.js', "      t: 0,\n    };\n    A.mass0 = A.mass;",
  "      t: 0,\n      samandira: o.samandira || 0, tekerAsagi: o.tekerAsagi === undefined ? 1 : o.tekerAsagi, tekerKonum: o.tekerAsagi === 0 ? 0 : 1,\n"
  "      suDumeni: 1, hidro: null, suda: false,\n    };\n    if (A.samandira) { samandiraKur(A); }\n    A.mass0 = A.mass;")
y('js/fdm.js', "const CD = 0.029 + CDDf(flapDeg) * kd", "const CD = 0.029 * cdKatsayi(A) + CDDf(flapDeg) * kd")
y('js/fdm.js', "    ground(A, m, F, env, dt, (mom) => { Mx += mom[0]; My += mom[1]; Mz += mom[2]; });",
  "    ground(A, m, F, env, dt, (mom) => { Mx += mom[0]; My += mom[1]; Mz += mom[2]; });\n"
  "    if (A.samandira) {\n"
  "      A.tekerKonum += clamp(A.tekerAsagi - A.tekerKonum, -dt / 8, dt / 8);   // amfibi teker iniş/kalkış 8 sn (TAHMİN)\n"
  "      hidro(A, m, F, env, dt, (mom) => { Mx += mom[0]; My += mom[1]; Mz += mom[2]; });\n"
  "    }")
y('js/fdm.js', "    for (let i = 0; i < GEAR.length; i++) {\n      const g = GEAR[i];",
  "    const GL = A.samandira ? amfibiTakim(A) : GEAR;\n    for (let i = 0; i < GL.length; i++) {\n      const g = GL[i];\n"
  "      if (!g) { A.gearLoad[i] = 0; A.gearComp[i] = 0; continue; }")
y('js/fdm.js', "      const gh = env.groundH(pn, pe);\n",
  "      const gh = env.groundH(pn, pe);\n      if (A.samandira && env.surface(pn, pe) === 'su') { A.gearLoad[i] = 0; A.gearComp[i] = 0; continue; }\n")
y('js/fdm.js', "      A.surface = env.surface(pn, pe);\n",
  "      A.surface = env.surface(pn, pe);\n"
  "      if (!A.samandira && A.surface === 'su' && !A.damage && Math.hypot(A.vel[0], A.vel[1]) > 10) { A.damage = { part: 'tekerlek suya değdi', speed: Math.hypot(A.vel[0], A.vel[1]), t: A.t }; }\n")
y('js/fdm.js', "      const muLong = surf.roll + brake * surf.brake;\n      const Flong = -muLong * Fn * Math.tanh(vLong / 0.25);\n      const Flat = -surf.mu * Fn * Math.tanh(vLat / 0.35);",
  "      const muLong = g.kizak ? g.kizak[0] : (g.roll !== undefined ? Math.max(g.roll, surf.roll) : surf.roll) + brake * surf.brake;\n"
  "      const Flong = -muLong * Fn * Math.tanh(vLong / 0.25);\n"
  "      const Flat = -(g.kizak ? g.kizak[1] : (g.yanMu !== undefined ? g.yanMu : surf.mu)) * Fn * Math.tanh(vLat / 0.35);")
y('js/fdm.js', "      const Fn = 60000 * Math.min(pen, 0.5) + 9000 * Math.max(-vp[2], 0);",
  "      const suH = env.surface(pn, pe) === 'su';   // su yüzeyi kaya değil: yapı noktası suda yumuşak karşılık görür\n"
  "      const Fn = (suH ? 0.1 : 1) * (60000 * Math.min(pen, 0.5) + 9000 * Math.max(-vp[2], 0));")
y('js/fdm.js', "  function trimPitch(A) { return 0; }", "/*HIDRO*/\n  function trimPitch(A) { return 0; }")
y('js/fdm.js', "  return { create: create, step: step,", "  return { AMF_TEKER: AMF_TEKER, AMF_KIZAK: AMF_KIZAK, cdKatsayi: cdKatsayi, create: create, step: step,")

# ------------------------------------------------------------------ dunya.js
y('js/dunya.js', "function yerY(x, z) {\n  if (!DUNYA.h) { return 0; }",
  "function yerY(x, z) {\n  if (!DUNYA.h) { return 0; }\n"
  "  if (x < -DUNYA.HALF || x > DUNYA.HALF || z < -DUNYA.HALF || z > DUNYA.HALF) { return -50; }   // harita dışı: açık Ege denizi")
y('js/dunya.js', "const DUNYA_ENV = {", "const DENIZ_SU = { f: (x, z, y) => 0 };   // gerçek dalga yüksekliği (deniz_dunya.js kurar)\nconst DUNYA_ENV = {")
y('js/dunya.js', "  groundH: (n, e) => Math.max(yerY(e, n), 0) + (pistIcinde(e, n, -2) ? 0.12 : 0),",
  "  groundH: (n, e) => { const yy = yerY(e, n); if (pistIcinde(e, n, -2)) { return Math.max(yy, 0) + 0.12; } return yy < 0.15 ? Math.max(yy, DENIZ_SU.f(e, n, yy)) : yy; },\n"
  "  suY: (n, e) => DENIZ_SU.f(e, n, yerY(e, n)),")

# ------------------------------------------------------------------ hava.js
y('js/hava.js', "HAVA.kiyiDalga = function () {\n  const hs = state.sea ? state.sea.hs : 1;\n  return { A: clamp(0.2 + hs * 0.3, 0.15, 1.6), W: TAU / clamp((state.sea ? state.sea.tp : 6) * 0.9, 5, 12) };\n};",
  "HAVA.kiyiDalga = function () { return { A: LD.SHORE.A, W: LD.SHORE.W }; };   // Lodos SHORE (aynı formül, her karede güncellenir)")

# ------------------------------------------------------------------ lodos_kutuphane.js (Ege'nin Lodos kopyası)
y('js/lodos_kutuphane.js', "float shipWaveOne(vec2 p, vec2 sp, vec2 sf, float spd, float wtan){\n  if (spd < 0.15) return 0.0;\n  vec2 rel = p - sp;",
  "float shipWaveOne(vec2 p, vec2 sp, vec2 sf, float spd, float wtan, float sc){\n  if (spd < 0.15) return 0.0;\n  vec2 rel = (p - sp) / sc;")
y('js/lodos_kutuphane.js', "  return h * smoothstep(0.6, 2.5, spd);\n}", "  return h * sc * smoothstep(0.6, 2.5, spd);\n}")
y('js/lodos_kutuphane.js', "h += shipWaveOne(p, uShips[i].xy, uShips[i].zw, uShipK[i].x, uShipK[i].y);",
  "h += shipWaveOne(p, uShips[i].xy, uShips[i].zw, uShipK[i].x, uShipK[i].y, uShipK[i].w > 0.0 ? uShipK[i].w : 1.0);")
y('js/lodos_kutuphane.js', "    vec2 rel = vWorld.xz - uShips[i].xy;", "    vec2 rel = (vWorld.xz - uShips[i].xy) / (uShipK[i].w > 0.0 ? uShipK[i].w : 1.0);")
# su altı sisi log derinlikle (Ege tek derinlik tamponu logaritmik)
y('js/lodos_kutuphane.js', "uniform float uUnder, uNear, uFar;", "uniform float uUnder, uNear, uFar, uFarLog, uBikubik;")
y('js/lodos_kutuphane.js', "    float zr = texture(uDepthT, uv).r * 2.0 - 1.0;\n    float lz = 2.0 * uNear * uFar / (uFar + uNear - zr * (uFar - uNear));",
  "    float lz = exp2(texture(uDepthT, uv).r * uFarLog) - 1.0;")
# bikübik (Catmull-Rom, 9 dokunuş) büyütme: işlenen çözünürlük ekrandan küçükken piksel basamaklarını yumuşatmadan giderir
y('js/lodos_kutuphane.js', "float rainLayer(vec2 uv, float sc, float sp, float t, float seed){",
  "vec3 bikubik(sampler2D t, vec2 uv, vec2 texel){\n"
  "  vec2 res = 1.0 / texel, sp = uv * res, c = floor(sp - 0.5) + 0.5, f = sp - c;\n"
  "  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f), w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f);\n"
  "  vec2 w12 = w1 + w2, o12 = w2 / w12, t0 = (c - 1.0) * texel, t3 = (c + 2.0) * texel, t12 = (c + o12) * texel;\n"
  "  vec3 r = (texture(t, vec2(t0.x, t0.y)).rgb * w0.x + texture(t, vec2(t12.x, t0.y)).rgb * w12.x + texture(t, vec2(t3.x, t0.y)).rgb * w3.x) * w0.y\n"
  "         + (texture(t, vec2(t0.x, t12.y)).rgb * w0.x + texture(t, vec2(t12.x, t12.y)).rgb * w12.x + texture(t, vec2(t3.x, t12.y)).rgb * w3.x) * w12.y\n"
  "         + (texture(t, vec2(t0.x, t3.y)).rgb * w0.x + texture(t, vec2(t12.x, t3.y)).rgb * w12.x + texture(t, vec2(t3.x, t3.y)).rgb * w3.x) * w3.y;\n"
  "  return max(r, vec3(0.0));\n"
  "}\n"
  "float rainLayer(vec2 uv, float sc, float sp, float t, float seed){")
y('js/lodos_kutuphane.js', "  } else { hdr = texture(uHDR, uv).rgb; }", "  } else { hdr = uBikubik > 0.5 ? bikubik(uHDR, uv, uSrcTexel) : texture(uHDR, uv).rgb; }")

# ------------------------------------------------------------------ deniz.js (Ege'nin okyanus uyarlaması)
y('js/deniz.js', "  // no ship wake / foam clipmap in Ege Gogu: drop the sampler\n  f = rep(f, 'vec4 fwl = texture(uFoamW, xz / uFoamSize) * w0;', 'vec4 fwl = vec4(0.0) * w0;');\n",
  "  // birleşik oyunda gemi izi ve dünya köpük haritası geri geldi (doku birimi bütçesi ölçülerek, 15/16)\n")
y('js/deniz.js', "  v = rep(v, 'out float vSurfFoam;', 'out float vSurfFoam;\\nout vec3 vSb;\\nout float vIsle;\\n' + S.egrilik + S.logDepth);",
  "  v = rep(v, 'out float vSurfFoam;', 'out float vSurfFoam;\\nout vec3 vSb;\\nout float vIsle;\\nuniform float uDunyaDisi;\\n' + S.egrilik + S.logDepth);")
y('js/deniz.js', "  v = rep(v, '  vec3 sb = seabedAt(base);', '  vec3 sb = seabedAt(base);\\n  vSb = sb; vIsle = islandShadowAt(base);');",
  "  v = rep(v, '  vec3 sb = seabedAt(base);', '  vec3 sb = uDunyaDisi > 0.5 ? vec3(-50.0, 0.0, 0.0) : seabedAt(base);\\n  vSb = sb; vIsle = uDunyaDisi > 0.5 ? 1.0 : islandShadowAt(base);');")
y('js/deniz.js', "   .v2('uFoamCenter', 1e9, 1e9).f('uFoamSize', 256.0)",
  "   .v2('uFoamCenter', LD.kopukMerkez()[0], LD.kopukMerkez()[1]).f('uFoamSize', LD.FOAM_SIZE)")
y('js/deniz.js', "   .v3('uAbsorb', 0.42, 0.078, 0.041).v3('uScatterTint', 0.0011, 0.0078, 0.0155)",
  "   .v3('uAbsorb', 0.42, 0.078, 0.041).v3a('uScatterTint', LD.sacilmaRengi())")
y('js/deniz.js', "   .tex('uFoamTex', RES.foamTex);", "   .tex('uFoamTex', RES.foamTex).tex('uFoamW', LD.kopukDoku());")
y('js/deniz.js', "  p.v4v('uShips', new Float32Array(16)).v4v('uShipK', new Float32Array(16)).i('uShipCount', 0);", "  LD.gemileriBagla(p);")
y('js/deniz.js', "  p.f('uSurfA', sh.A).f('uSurfW', sh.W).f('uSurfT', state.time).f('uCamUnder', 0);",
  "  p.f('uSurfA', sh.A).f('uSurfW', sh.W).f('uSurfT', state.time).f('uCamUnder', cam.under ? 1 : 0).f('uDunyaDisi', LD.dunyaDisi() ? 1 : 0);")

# ------------------------------------------------------------------ arazi.js
y('js/arazi.js', "vec3 yer(vec2 xz){\n", "vec3 yer(vec2 xz){\n  if (abs(xz.x) > uHALF || abs(xz.y) > uHALF) return vec3(-50.0, 0.0, 0.0);   // harita dışı: açık deniz\n")
y('js/arazi.js', "uniform float uSkyMips, uTime, uAlbedoK, uWet, uFlash, uGeceIsik, uDbg;",
  "uniform float uSkyMips, uTime, uAlbedoK, uWet, uFlash, uGeceIsik, uDbg;\nuniform sampler2D uDispW0, uDispW1;\nuniform vec2 uWaterL;\nuniform float uSuKiyi;")
y('js/arazi.js', "` + S.skyCommon + S.havaPerspektifi + S.bulutOrtak + YAKIN_GOLGE_GLSL + `\nuniform float uHALF;",
  "` + S.skyCommon + S.havaPerspektifi + S.bulutOrtak + YAKIN_GOLGE_GLSL + S.causticGLSL + `\nuniform float uHALF;")
y('js/arazi.js', "  vec3 L = uSunDir;\n  float NoL = max(dot(Nd, L), 0.0);",
  "  // LODOS terrainFrag: su çizgisinde ıslak bant, güneşli sığ tabanda kostik\n"
  "  float waterY = 0.0, wetK = 0.0;\n"
  "  if (uSuKiyi > 0.5 && vWorld.y < 3.0 && vWorld.y > -25.0){\n"
  "    waterY = texture(uDispW0, xz / uWaterL.x).y + texture(uDispW1, xz / uWaterL.y).y;\n"
  "    wetK = 1.0 - smoothstep(waterY + 0.1, waterY + 1.4, vWorld.y);\n"
  "    alb = mix(alb, alb * 0.5, wetK);\n"
  "  }\n"
  "  vec3 L = uSunDir;\n  float NoL = max(dot(Nd, L), 0.0);")
y('js/arazi.js', "  col += sunE * sh * pow(max(dot(Nd, H), 0.0), 60.0) * (0.01 + 0.06 * uWet);",
  "  col += sunE * sh * pow(max(dot(Nd, H), 0.0), 60.0) * (0.01 + 0.06 * uWet);\n"
  "  col += sunE * sh * pow(max(dot(Nd, H), 0.0), 120.0) * 0.08 * wetK;\n"
  "  if (uSuKiyi > 0.5 && vWorld.y < waterY && vWorld.y > -25.0){\n"
  "    col += alb * sunE * max(L.y, 0.0) * caustic(xz, uTime) * exp(-(waterY - vWorld.y) * 0.18) * 0.35 * sh;\n"
  "  }")
y('js/arazi.js', "   .f('uAlbedoK', 0.3).f('uDbg', window.EGE_DBG || 0)",
  "   .f('uAlbedoK', 0.3).f('uDbg', window.EGE_DBG || 0)\n"
  "   .tex('uDispW0', RES.cascades[0].disp).tex('uDispW1', (RES.cascades[1] || RES.cascades[0]).disp)\n"
  "   .v2('uWaterL', RES.cascades[0].L, (RES.cascades[1] || RES.cascades[0]).L).f('uSuKiyi', 1)")
y('js/arazi.js', "function araziCiz(vpRel, golge) {\n  araziSec(cam.pos, vpRel);", "function araziCiz(vpRel, golge) {\n  if (LD.dunyaDisi()) { return; }\n  araziSec(cam.pos, vpRel);")
# uydu dokusu: 3 mip düzeyi + anizotropi + kesintisiz gradyanla örnekleme (uzakta pırıltı/piksellenme biter)
y('js/arazi.js', "    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGBA8, this.TS, this.TS, this.SLOT);\n"
  "    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR);",
  "    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 3, gl.RGBA8, this.TS, this.TS, this.SLOT);\n"
  "    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);\n"
  "    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAX_LEVEL, 2);\n"
  "    { const ext = gl.getExtension('EXT_texture_filter_anisotropic'); if (ext) { gl.texParameterf(gl.TEXTURE_2D_ARRAY, ext.TEXTURE_MAX_ANISOTROPY_EXT, 8); } }")
y('js/arazi.js', "      resimCoz(b).then((bmp) => { this.uploads.push([k, w, bmp]); }).catch(() => { this.pending.delete(k); });",
  "      resimCoz(b).then(async (bmp) => {\n"
  "        const o = { premultiplyAlpha: 'none', colorSpaceConversion: 'none', resizeQuality: 'high' };\n"
  "        const b1 = await createImageBitmap(bmp, Object.assign({ resizeWidth: this.TS >> 1, resizeHeight: this.TS >> 1 }, o));\n"
  "        const b2 = await createImageBitmap(bmp, Object.assign({ resizeWidth: this.TS >> 2, resizeHeight: this.TS >> 2 }, o));\n"
  "        this.uploads.push([k, w, bmp, b1, b2]);\n"
  "      }).catch(() => { this.pending.delete(k); });")
y('js/arazi.js', "      const [k, w, bmp] = this.uploads.shift();", "      const [k, w, bmp, b1, b2] = this.uploads.shift();")
y('js/arazi.js', "        if (!worst) { bmp.close(); continue; }", "        if (!worst) { bmp.close(); b1.close(); b2.close(); continue; }")
y('js/arazi.js', "      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, slot, this.TS, this.TS, 1, gl.RGBA, gl.UNSIGNED_BYTE, bmp);\n"
  "      gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);\n      bmp.close();",
  "      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, slot, this.TS, this.TS, 1, gl.RGBA, gl.UNSIGNED_BYTE, bmp);\n"
  "      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 1, 0, 0, slot, this.TS >> 1, this.TS >> 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, b1);\n"
  "      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 2, 0, 0, slot, this.TS >> 2, this.TS >> 2, 1, gl.RGBA, gl.UNSIGNED_BYTE, b2);\n"
  "      gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);\n      bmp.close(); b1.close(); b2.close();")
y('js/arazi.js', "vec3 vtLevel(vec2 xz, int lv, out float ok){", "vec2 gDX, gDY;   // dünya xz'nin ekran türevleri (main'de, düzgün akışta alınır)\nvec3 vtLevel(vec2 xz, int lv, out float ok){")
y('js/arazi.js', "  return texture(uVT, vec3(f / (256.0 + 2.0 * BRD), float(s - 1u))).rgb;",
  "  float gk = 256.0 / span / (256.0 + 2.0 * BRD);\n"
  "  return textureGrad(uVT, vec3(f / (256.0 + 2.0 * BRD), float(s - 1u)), gDX * gk, gDY * gk).rgb;")
y('js/arazi.js', "  vec2 dd = fwidth(xz);", "  gDX = dFdx(xz); gDY = dFdy(xz);\n  vec2 dd = fwidth(xz);")

# ------------------------------------------------------------------ nesne.js
y('js/nesne.js', "function nesneGuncelle() {\n", "function nesneGuncelle() {\n  if (LD.dunyaDisi()) { return; }\n")
y('js/nesne.js', "function nesneCiz() {\n", "function nesneCiz() {\n  if (LD.dunyaDisi()) { return; }\n")
y('js/nesne.js', "  PIST.isiklar(gece, gun);", "  if (LD.dunyaDisi()) { return; }\n  PIST.isiklar(gece, gun);\n  LD.fenerIsiklari(gece);")

# ------------------------------------------------------------------ pist.js
y('js/pist.js', "function pistCiz() {\n  if (!PIST.mesh) { return; }", "function pistCiz() {\n  if (!PIST.mesh || LD.dunyaDisi()) { return; }")

# ------------------------------------------------------------------ ucak.js
y('js/ucak.js', "S.ucakVert = `", "const UCAK_TEKER_RE = /^(Axle|LeftWheel|LeftWheelBrake|LeftWheelStrut|NoseWheel|NoseWheelStrut|RightWheel|RightWheelBrake|RightWheelStrut|fairing[123])$/;\nS.ucakVert = `")
y('js/ucak.js', "      if (o.hidden && !(o.name === 'Propeller.Fast')) { continue; }",
  "      if (o.hidden && !(o.name === 'Propeller.Fast')) { continue; }\n      if (A.samandira && UCAK_TEKER_RE.test(o.name)) { continue; }")
y('js/ucak.js', "      gl.drawArrays(gl.TRIANGLES, o.v0, o.n);\n    }\n  }\n  gl.bindVertexArray(null);\n  gl.disable(gl.BLEND); gl.depthMask(true);\n}",
  "      gl.drawArrays(gl.TRIANGLES, o.v0, o.n);\n    }\n    if (pass === 0 && A.samandira) { LD.samandiraCiz(A, base, p, texUnit, dt); gl.bindVertexArray(UCAK.vao); }\n  }\n"
  "  gl.bindVertexArray(null);\n  gl.disable(gl.BLEND); gl.depthMask(true);\n}")
y('js/ucak.js', "    if (o.part === 'ic' || o.glass || o.hidden || o.name === 'Propeller.Fast') { continue; }",
  "    if (o.part === 'ic' || o.glass || o.hidden || o.name === 'Propeller.Fast') { continue; }\n    if (A.samandira && UCAK_TEKER_RE.test(o.name)) { continue; }")
y('js/ucak.js', "    gl.drawArrays(gl.TRIANGLES, o.v0, o.n);\n  }\n  gl.bindVertexArray(null);\n}",
  "    gl.drawArrays(gl.TRIANGLES, o.v0, o.n);\n  }\n  gl.bindVertexArray(null);\n  if (A.samandira) { LD.samandiraGolge(A, base, mvp); }\n}")

# ------------------------------------------------------------------ oyun.js
y('js/oyun.js', "  Object.assign(A, FDM.create({ massLb: c.lb || 2250, fuelLb: c.yakit || 180, running: c.motor !== false, env: DUNYA_ENV }));",
  "  Object.assign(A, FDM.create({ massLb: c.lb || 2250, fuelLb: c.yakit || 180, running: c.motor !== false, env: DUNYA_ENV, samandira: c.samandira || 0, tekerAsagi: c.teker === undefined ? 1 : c.teker }));")
y('js/oyun.js', "  const y = ground ? p.y + 1.08 : p.y;", "  const y = ground ? p.y + (c.samandira ? (p.su ? 1.55 : 2.06) : 1.08) : p.y;")
y('js/oyun.js', "  else { A.ctl.thr = 0; A.propOmega = A.running ? 800 / 60 * TAU : 0; A.ctl.parking = true; }",
  "  else { A.ctl.thr = 0; A.propOmega = A.running ? 800 / 60 * TAU : 0; A.ctl.parking = !p.su; }")
y('js/oyun.js', "  OYUN.kazaT = null;\n  OYUN.t = 0;\n}", "  OYUN.kazaT = null;\n  OYUN.t = 0;\n  OYUN.arac = 'ucak';\n  LD.ucakModu();\n  LD.hudEtiketSifirla();\n}")
y('js/oyun.js', "  { ad: 'Sakız boğazı, 3500 ft', f: () => { const [x, z] = ll2oyun(38.36, 26.2); ucakKoy({ x: x, z: z, y: 3500 * FDM.FT, hdg: 30 * DEG }, 105, { thr: 0.65 }); } },\n];",
  "  { ad: 'Sakız boğazı, 3500 ft', f: () => { const [x, z] = ll2oyun(38.36, 26.2); ucakKoy({ x: x, z: z, y: 3500 * FDM.FT, hdg: 30 * DEG }, 105, { thr: 0.65 }); } },\n"
  "  { ad: 'Amfibi: İnciraltı açığında, suda', f: () => ucakKoy(suNoktasi(38.425, 27.01, 250), 0, { samandira: 4, teker: 0 }) },\n"
  "  { ad: 'Amfibi: Çeşme koyunda, suda', f: () => ucakKoy(suNoktasi(38.33, 26.28, 330), 0, { samandira: 4, teker: 0 }) },\n"
  "  { ad: 'Amfibi: Adnan Menderes pistinde', f: () => ucakKoy(pistBasi('LTBJ', 0), 0, { samandira: 4, teker: 1 }) },\n"
  "  { ad: 'Amfibi: körfez üstünde, 1500 ft', f: () => { const [x, z] = ll2oyun(38.43, 26.95); ucakKoy({ x: x, z: z, y: 1500 * FDM.FT, hdg: 90 * DEG }, 90, { thr: 0.62, samandira: 4, teker: 0 }); } },\n"
  "];\nfunction suNoktasi(lat, lon, hdgDeg) { const [x, z] = ll2oyun(lat, lon); return { x: x, z: z, y: 0, hdg: hdgDeg * DEG, su: true }; }")
y('js/oyun.js', "    kur() { const f = finalNoktasi('LTFB', 0, 4.2, 3000); f.y = (f.r.h1 || 0) + 2600 * FDM.FT; ucakKoy(f, 80, { thr: 0, motor: false }); OYUN.A.propOmega = 900 / 60 * TAU; return { halkalar: [], inis: { icao: 'LTFB' }, ariza: true }; } },\n];",
  "    kur() { const f = finalNoktasi('LTFB', 0, 4.2, 3000); f.y = (f.r.h1 || 0) + 2600 * FDM.FT; ucakKoy(f, 80, { thr: 0, motor: false }); OYUN.A.propOmega = 900 / 60 * TAU; return { halkalar: [], inis: { icao: 'LTFB' }, ariza: true }; } },\n"
  "  { id: 'suinis', ad: 'Körfeze su inişi', yer: 'İzmir Körfezi', hava: 'acik', aciklama: 'Amfibi Martı 180 ile körfeze in: tekerler kapalı, burun hafif yukarı, 150 ft/dk altında.',\n"
  "    kur() { const [x, z] = ll2oyun(38.432, 26.94); ucakKoy({ x: x, z: z, y: 900 * FDM.FT, hdg: 95 * DEG }, 80, { flap: 20, thr: 0.35, samandira: 4, teker: 0 }); return { halkalar: [], inis: { icao: 'su', su: true } }; } },\n"
  "  { id: 'kalyongecis', ad: 'Kalyonların üstünden alçak geçiş', yer: 'İzmir Körfezi', hava: 'imbat', aciklama: 'Yarışan üç kalyonun direklerinin üstünden geç, sonra Adnan Menderes\\'e in.',\n"
  "    kur() { const [x, z] = ll2oyun(38.40, 26.98); ucakKoy({ x: x, z: z, y: 800 * FDM.FT, hdg: 40 * DEG }, 95, { thr: 0.55 }); LD.karmaBaslat(); return { halkalar: LD.gemiHalkalari(), inis: { icao: 'LTBJ' } }; } },\n"
  "];")
y('js/oyun.js', "    it.push({ label: 'Görevler', act: () => menuAc2('gorevler') });",
  "    it.push({ label: 'Görevler', act: () => menuAc2('gorevler') });\n    it.push({ label: 'Kalyon yarışı', act: () => menuAc2('kalyon') });")
y('js/oyun.js', "it.push({ label: 'Anlık tekrar (son 60 sn)', act: () => { menuKapat(); tekrarBaslat(); } }); }",
  "if (OYUN.arac !== 'kalyon') { it.push({ label: 'Anlık tekrar (son 60 sn)', act: () => { menuKapat(); tekrarBaslat(); } }); } else { it.push({ label: 'Yarışı baştan başlat', act: () => { menuKapat(); LD.yarisBaslat(); } }); } }")
y('js/oyun.js', "  return { baslik: '', alt: '', ogeler: [] };\n}",
  "  if (id === 'kalyon' || id === 'kalyonSonuc') { return LD.kalyonMenu(back, id === 'kalyonSonuc'); }\n  return { baslik: '', alt: '', ogeler: [] };\n}")
y('js/oyun.js', "function kameraGuncelle(A, dt, w, h, jx, jy) {\n",
  "function kameraGuncelle(A, dt, w, h, jx, jy) {\n  if (OYUN.arac === 'kalyon' && !OYUN.tekrar) { LD.kalyonKamera(dt, w, h); return; }\n")
y('js/oyun.js', "  if (OYUN.mod !== 'ucus') { return; }\n  const kmh = OYUN.ayar.birim === 'kmh';",
  "  if (OYUN.mod !== 'ucus') { return; }\n  if (OYUN.arac === 'kalyon') { LD.kalyonHud(); return; }\n  const kmh = OYUN.ayar.birim === 'kmh';")
y('js/oyun.js', "  if (ap) { st.push(ap); }",
  "  if (A.samandira) {\n"
  "    st.push(A.tekerAsagi ? (A.tekerKonum > 0.98 ? 'TEKER AÇIK' : 'TEKER İNİYOR') : (A.tekerKonum < 0.02 ? 'TEKER KAPALI' : 'TEKER KALKIYOR'));\n"
  "    if (A.suda) { st.push('suda ' + Math.round(A.hidro.vkt) + ' kn'); }\n"
  "  }\n  if (ap) { st.push(ap); }")
y('js/oyun.js', "  ctx.save(); ctx.translate(p[0], p[1]); ctx.rotate(e.heading);",
  "  ctx.save(); ctx.translate(p[0], p[1]); ctx.rotate(e.heading); if (OYUN.arac === 'kalyon') { ctx.globalAlpha = 0; }")
y('js/oyun.js', "  const p = P(A.pos[1], A.pos[0]), e = FDM.euler(A);", "  LD.haritaGemiler(ctx, P);\n  const p = P(A.pos[1], A.pos[0]), e = FDM.euler(A);")
y('js/oyun.js', "  if (!r) { msg = 'pist dışına temas'; sc = 10; }",
  "  if (!r && lt.su) { const s = LD.suInisPuani(A, lt); sc = s.sc; msg = s.msg; }\n  else if (!r) { msg = 'pist dışına temas'; sc = 10; }")
y('js/oyun.js', "  if (G && !G.bitti && r) {", "  if (G && !G.bitti && (r || (lt.su && G.inis && G.inis.su))) {")

# ------------------------------------------------------------------ girdi.js
y('js/girdi.js', "    { id: 'ses', ad: 'Ses aç / kapa', key: 'k', pad: -1 },",
  "    { id: 'ses', ad: 'Ses aç / kapa', key: 'k', pad: -1 },\n"
  "    { id: 'teker', ad: 'Amfibi teker aç / kapa', key: 'g', pad: -1 },\n"
  "    { id: 'sudumeni', ad: 'Su dümeni indir / kaldır', key: 'u', pad: -1 },")
y('js/girdi.js', "  if (OYUN.mod !== 'ucus') { return; }\n  if (id === 'flapAsagi')",
  "  if (OYUN.mod !== 'ucus') { return; }\n  if (OYUN.arac === 'kalyon') { LD.kalyonEylem(id); return; }\n  if (id === 'flapAsagi')")
y('js/girdi.js', "  if (id === 'hud') { OYUN.hud = !OYUN.hud; }",
  "  if (id === 'teker' && A.samandira) { A.tekerAsagi = A.tekerAsagi ? 0 : 1; sesTek('lever', 0.5); mesaj(A.tekerAsagi ? 'amfibi tekerler iniyor (pist için)' : 'amfibi tekerler kalkıyor (su için)', 2.5); }\n"
  "  if (id === 'sudumeni' && A.samandira) { A.suDumeni = A.suDumeni ? 0 : 1; sesTek('lever', 0.4); mesaj(A.suDumeni ? 'su dümeni indirildi' : 'su dümeni kaldırıldı', 2); }\n"
  "  if (id === 'hud') { OYUN.hud = !OYUN.hud; }")
y('js/girdi.js', "function bakisDondur(dx, dy) {\n", "function bakisDondur(dx, dy) {\n  if (OYUN.arac === 'kalyon') { LD.kalyonBakis(dx, dy); return; }\n")
y('js/girdi.js', "  cv.addEventListener('wheel', (e) => { e.preventDefault(); ",
  "  cv.addEventListener('wheel', (e) => { e.preventDefault(); if (OYUN.arac === 'kalyon') { cam.dist = clamp(cam.dist * Math.exp(e.deltaY * 0.0011), 9, 260); return; } ")
y('js/girdi.js', "      if (rx || ry) { bakisDondur(rx * dt * 2.4, ry * dt * 1.8); }", "      if ((rx || ry) && OYUN.arac !== 'kalyon') { bakisDondur(rx * dt * 2.4, ry * dt * 1.8); }")
y('js/girdi.js', "  if (!A || MENU.acik || OYUN.mod !== 'ucus') { return; }\n",
  "  if (!A || MENU.acik || OYUN.mod !== 'ucus') { return; }\n  if (OYUN.arac === 'kalyon') { LD.kalyonGirdi(dt, gp ? normPad(gp) : null); return; }\n")

# ------------------------------------------------------------------ cizim.js
y('js/cizim.js', "const state = {\n", "TIERS.forEach((t, i) => { t.foamRes = i >= 3 ? 1024 : 512; });\nconst state = {\n")
y('js/cizim.js', "  tier: 2, autoTier: false, time: 0, sea: null, running: false, timeScale: 0,\n};",
  "  tier: 2, autoTier: false, time: 0, sea: null, running: false, timeScale: 0,\n  sound: true, sails: true, weather: true, foamBias: 0,\n};")
y('js/cizim.js', "  vpNJ: M4.create(), prevVpNJ: M4.create(), prevPos: [0, 0, 0], invVpNJ: M4.create(),\n};",
  "  vpNJ: M4.create(), prevVpNJ: M4.create(), prevPos: [0, 0, 0], invVpNJ: M4.create(),\n"
  "  mode: 0, under: false, yaw: 2.35, pitch: 0.11, dist: 34, target: [0, 3.2, 0], motion: 0, lastDrag: -99, deckYaw: 0, deckPitch: -0.04, speedK: 0,\n};")
# piksel kalitesi: yüksek kademede ekranın kendi çözünürlüğü (DPR 1,5'e kadar), ultrada 2'ye kadar; DRS yine 60 FPS'yi korur
y('js/cizim.js', "dpr: 1.0, ssr: 24,", "dpr: 1.5, ssr: 24,")
y('js/cizim.js', "dpr: 1.25, ssr: 40,", "dpr: 2.0, ssr: 40,")
y('js/cizim.js', "const DRS = { scale: 1.0, min: 0.5, t: 0, hold: 0 };", "const DRS = { scale: 1.0, min: 0.6, t: 0, hold: 0 };")
y('js/cizim.js', "uniform mat4 uInvVP, uPrevVP, uUcakDelta;", "uniform mat4 uInvVP, uPrevVP;\nuniform mat4 uDelta[5];")
y('js/cizim.js', "  if (cur4.a < 0.5) { p = (uUcakDelta * vec4(p, 1.0)).xyz; } else { p += uCamDelta; }",
  "  if (cur4.a < 0.95) { p = (uDelta[clamp(int(cur4.a * 8.0 + 0.5), 0, 4)] * vec4(p, 1.0)).xyz; } else { p += uCamDelta; }   // 0 uçak, 1-4 gemiler")
y('js/cizim.js', "    ['camYagmur', q, S.camYagmurFrag], ['yagmur', S.yagmurVert, S.yagmurFrag],\n  ];",
  "    ['camYagmur', q, S.camYagmurFrag], ['yagmur', S.yagmurVert, S.yagmurFrag],\n"
  "    ['ship', S.shipVert, S.shipFrag], ['spray', S.sprayVert, S.sprayFrag], ['foamUpd', q, S.foamUpdFrag], ['curl', S.curlVert, S.curlFrag],\n  ];")
y('js/cizim.js', "    slope += h0.slopeVariance;\n  }\n  RES.slopeResolved = slope;",
  "    slope += h0.slopeVariance;\n    if (i === 0 && RES.buoy) { RES.buoy.adopt(h0.data, N, Ls[i], state.amp); }\n  }\n  RES.slopeResolved = slope;\n  if (RES.buoy) { RES.buoy.amp = state.amp; }")
y('js/cizim.js', "  denizKaynak();\n", "  RES.buoy = new LD.BuoyancyField(Math.min(128, N));\n  LD.createFoamResources(t.foamRes);\n  denizKaynak();\n")
y('js/cizim.js', "  cam.proj[8] += jx; cam.proj[9] += jy;\n  M4.mul(cam.viewProjRel, cam.proj, cam.view);\n  M4.invert(cam.invViewProj, cam.viewProjRel);\n",
  "  cam.proj[8] += jx; cam.proj[9] += jy;\n  M4.mul(cam.viewProjRel, cam.proj, cam.view);\n  M4.invert(cam.invViewProj, cam.viewProjRel);\n  LD.kareOnce(dt);\n")
y('js/cizim.js', "  simulateOcean(dt);\n  VT.update(cam.pos);", "  simulateOcean(dt);\n  LD.kopukGuncelle(dt);\n  if (!LD.dunyaDisi()) { VT.update(cam.pos); }")
y('js/cizim.js', "  ucakCiz(A, dt, kokpit);\n", "  if (OYUN.arac !== 'kalyon') { ucakCiz(A, dt, kokpit); }\n  LD.gemileriCiz();\n")
y('js/cizim.js', "  denizCiz(scr, GOLGE);\n", "  denizCiz(scr, GOLGE);\n  LD.denizUstuCiz();\n")
y('js/cizim.js', "  ucakIsiklar(A);\n", "  if (OYUN.arac !== 'kalyon') { ucakIsiklar(A); }\n")
y('js/cizim.js', ".m4('uUcakDelta', _CZ.delta)", ".m4('uDelta', LD.taaDelta(_CZ.delta))")
y('js/cizim.js', "    .f('uSharp', useFxaa ? 0 : clamp((RES.out.w / w - 1) * 0.6, 0, 0.35)).f('uUnder', 0).f('uNear', cam.near).f('uFar', cam.far)\n"
  "    .v3('uUnderCol', 0, 0, 0).v3('uUnderAbs', 0, 0, 0).m4('uInvVPc', cam.invViewProj).v3('uCamPosC', 0, 0, 0).f('uWarp', 0)",
  "    .f('uSharp', useFxaa ? 0 : clamp((RES.out.w / w - 1) * 0.6, 0, 0.35)).f('uUnder', cam.under ? 1 : 0).f('uNear', cam.near).f('uFar', cam.far)\n"
  "    .f('uFarLog', Math.log2(cam.far + 1)).f('uBikubik', !useFxaa && RES.out.w > w * 1.05 ? 1 : 0)\n"
  "    .v3a('uUnderCol', LD.UNDER.col).v3a('uUnderAbs', LD.UNDER.abs).m4('uInvVPc', cam.invViewProj).v3('uCamPosC', 0, 0, 0).f('uWarp', OYUN.arac === 'kalyon' ? LD.warpAmount() : 0)")

# ------------------------------------------------------------------ ana.js
y('js/ana.js', "  OYUN.t += dtRaw;\n  girdiGuncelle(dtRaw);\n",
  "  OYUN.t += dtRaw;\n  girdiGuncelle(dtRaw);\n  LD.onAdim(dt || (OYUN.mod === 'menu' ? dtRaw : 0), state.time + (dt || (OYUN.mod === 'menu' ? dtRaw : 0)));\n")
y('js/ana.js', "  sesGuncelle(A, dtRaw, OYUN.kamera === 0 && OYUN.mod === 'ucus' && !OYUN.tekrar, paused);",
  "  sesGuncelle(A, dtRaw, OYUN.kamera === 0 && OYUN.mod === 'ucus' && !OYUN.tekrar && OYUN.arac !== 'kalyon', paused);\n  LD.sesGuncelle(paused);")
y('js/ana.js', "    isikKaynak();\n", "    isikKaynak();\n    setBoot(0.86, 'kalyonlar denize iniyor'); await nextFrame();\n    LD.kur();\n")
y('js/ana.js', "    GOLGE.casters = [(mvp) => ucakGolge(OYUN.A, mvp), (mvp, c) => nesneGolge(mvp, c)];",
  "    GOLGE.casters = [(mvp) => { if (OYUN.arac !== 'kalyon') { ucakGolge(OYUN.A, mvp); } }, (mvp, c) => nesneGolge(mvp, c), (mvp, c) => LD.gemiGolge(mvp, c)];")
y('js/ana.js', "    OYUN.A = FDM.create({ env: DUNYA_ENV });\n    BASLANGIC[0].f();\n    OYUN.mod = 'menu';",
  "    OYUN.A = FDM.create({ env: DUNYA_ENV });\n    BASLANGIC[0].f();\n    OYUN.mod = 'menu';\n    LD.onAdim(0, state.time);")
y('js/ana.js', "  res.ok = fail.length === 0; res.fail = fail;\n  return res;\n}", "  LD.ozTest(ck);\n  res.ok = fail.length === 0; res.fail = fail;\n  return res;\n}")
y('js/ana.js', "window.EGE = { OYUN: OYUN,", "window.EGE = { LD: LD, OYUN: OYUN,")

y('js/ana.js', "  const [bx, bz] = ll2oyun(38.32, 27.85);  // Bozdağ foothills / inland",
  "  const [bx, bz] = ll2oyun(38.38, 27.38);  // Nif Dağı (eski nokta 27,85 D harita dışındaydı; kenar kopyalandığı için geçiyordu)")
y('js/oyun.js', "return { baslik: id === 'duraklat' ? 'Duraklatıldı' : 'Ege Göğü', alt: id === 'duraklat' ? '' : 'Gerçek Ege, gerçek fizik · Martı 180 (C172S sınıfı)', ogeler: it };",
  "return { baslik: id === 'duraklat' ? 'Duraklatıldı' : 'Ege Göğü ve Denizi', alt: id === 'duraklat' ? '' : 'Gerçek Ege, gerçek fizik · Martı 180, amfibi şamandıra ve Lodos kalyonları', ogeler: it };")

# Piksel kalitesi: gölge haritası en-yakın örnekleme + ikili 3x3 PCF yapıyordu; kenarlar doku pikseli boyunda
# basamaklanıyordu (yakın kademe ≈7 cm, orta kademe ≈0,7 m: suda ve gövdede «pixellik»). Donanım karşılaştırmalı
# bilineer örnekleme (sampler2DShadow + LINEAR) ile aynı 9 dokunuş 4x4 çadır süzgecine döner; kademe, sapma,
# kapsam aynı. Doku birimi sayısı değişmez.
y('js/golge.js', "uniform sampler2D uCsm;", "uniform highp sampler2DShadow uCsm;")
y('js/golge.js', "    float z = textureLod(uCsm, uv + vec2(float(x) / 3.0, float(y)) * uCsmTexel, 0.0).r;\n    s += (p.z - bias <= z) ? 1.0 : 0.0;",
  "    s += textureLod(uCsm, vec3(uv + vec2(float(x) / 3.0, float(y)) * uCsmTexel, p.z - bias), 0.0);")
y('js/golge.js', "    this.tex = tex2D(S * 3, S, gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, {});",
  "    this.tex = tex2D(S * 3, S, gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, { filter: gl.LINEAR, compare: true });")

# ---- OTONOM PİLOT (js/otonom_cekirdek.js + js/otonom.js) bağlantıları ----
# girdi: O tuşu devret / geri al; otonom pilot aktifken kumandaları o sürer. Lövye, pedal ya da frene dokunmak
# (eşik üstü) kumandayı pilota geri verir; gaz ve trim otonom pilotun bıraktığı değerden devam eder (sıçrama yok).
y('js/girdi.js', "    { id: 'sudumeni', ad: 'Su dümeni indir / kaldır', key: 'u', pad: -1 },",
  "    { id: 'sudumeni', ad: 'Su dümeni indir / kaldır', key: 'u', pad: -1 },\n    { id: 'otonom', ad: 'Otonom pilot devret / geri al', key: 'o', pad: -1 },")
y('js/girdi.js', "  if (id === 'hud') { OYUN.hud = !OYUN.hud; }", "  if (id === 'otonom') { OTONOM.degistir(); }\n  if (id === 'hud') { OYUN.hud = !OYUN.hud; }")
y('js/girdi.js', "  c.thr = GIRDI.gaz;\n  c.trim = GIRDI.trim;",
  "  if (OTONOM.aktif) {\n    if (Math.abs(ail) > 0.3 || Math.abs(elev) > 0.3 || Math.abs(rud) > 0.4 || brake) { OTONOM.birak('kumanda sende'); }\n    else { OTONOM.adim(A, dt); return; }\n  }\n  c.thr = GIRDI.gaz;\n  c.trim = GIRDI.trim;")
# ana: zaman hızlandırma (yalnız otonom pilot uçarken; her tekrar tam bir kontrol + fizik adımıdır), panel, kurulum, öz test
y('js/ana.js', "      for (let i = 0; i < n; i++) { FDM.step(A, h); }",
  "      for (let r = 0, R = OTONOM.tekrar(); r < R; r++) {\n        if (r > 0) { OTONOM.adimDis(A, dt); }\n        for (let i = 0; i < n; i++) { FDM.step(A, h); }\n      }")
y('js/ana.js', "    hudGuncelle(A);\n", "    hudGuncelle(A);\n    OTONOM.panel(A);\n")
y('js/ana.js', "    LD.kur();\n", "    LD.kur();\n    OTONOM.kur();\n")
y('js/ana.js', "  LD.ozTest(ck);", "  LD.ozTest(ck);\n  OTONOM.ozTest(ck);")
y('js/ana.js', "window.EGE = { LD: LD,", "window.EGE = { LD: LD, OTONOM: OTONOM, OTONOM_CEK: OTONOM_CEK,")
# oyun: menü, ucakKoy'da otonom bağlamı sıfırlanır, durum satırı, haritada rota
y('js/oyun.js', "    it.push({ label: 'Kalyon yarışı', act: () => menuAc2('kalyon') });",
  "    it.push({ label: 'Otonom uçuş', act: () => menuAc2('otonom') });\n    it.push({ label: 'Kalyon yarışı', act: () => menuAc2('kalyon') });")
y('js/oyun.js', "  if (id === 'kalyon' || id === 'kalyonSonuc') {", "  if (id === 'otonom') { return OTONOM.menu(back); }\n  if (id === 'kalyon' || id === 'kalyonSonuc') {")
y('js/oyun.js', "  LD.hudEtiketSifirla();\n}", "  LD.hudEtiketSifirla();\n  OTONOM.sifirla();\n}")
y('js/oyun.js', "  if (ap) { st.push(ap); }", "  if (ap) { st.push(ap); }\n  if (OTONOM.aktif) { st.push('OTONOM · ' + OTONOM.modAd()); }")
y('js/oyun.js', "  LD.haritaGemiler(ctx, P);", "  LD.haritaGemiler(ctx, P);\n  OTONOM.haritaCiz(ctx, P);")
# nesne: 3B rota ışıkları
y('js/nesne.js', "  LD.fenerIsiklari(gece);", "  LD.fenerIsiklari(gece);\n  OTONOM.isiklar(gece);")
# hava: türbülans ve hamle rastgeleliği değiştirilebilir kaynak (test kipinde tohumlu; oyunda Math.random, davranış aynı)
y('js/hava.js', "  _u: [0, 0, 0], _t: -1, _g: 0, nextFlash: 6, flicker: 0,", "  _u: [0, 0, 0], _t: -1, _g: 0, nextFlash: 6, flicker: 0, rnd: Math.random,")
y('js/hava.js', "for (let i = 0; i < 4; i++) { s += Math.random() - 0.5; }", "for (let i = 0; i < 4; i++) { s += HAVA.rnd() - 0.5; }")
y('js/hava.js', "  HAVA._g += (Math.random() - 0.5) * dt * 0.8;", "  HAVA._g += (HAVA.rnd() - 0.5) * dt * 0.8;")

# ------------------------------------------------------------------ sablon.html, stil.css


def main():
    out = {}
    for dosya, liste in YAMA.items():
        src = open(os.path.join(ASIL, dosya), encoding='utf-8').read()
        for (eski, yeni, say) in liste:
            n = src.count(eski)
            if say and n != say:
                raise SystemExit('YAMA tutmadı: %s  (%d kez, beklenen %d)\n  %r' % (dosya, n, say, eski[:120]))
            src = src.replace(eski, yeni)
        if dosya == 'js/fdm.js':
            ek = open(os.path.join(K, 'js', 'fdm_hidro_ek.js'), encoding='utf-8').read()
            if src.count('/*HIDRO*/') != 1:
                raise SystemExit('HIDRO yeri yok')
            src = src.replace('/*HIDRO*/', ek.rstrip('\n'))
        out[dosya] = src
    # şablon: başlık, gösterge etiketleri, geri sayım
    tpl = open(os.path.join(ASIL, 'sablon.html'), encoding='utf-8').read()
    rep = [
        ('<title>Ege Göğü · Martı 180</title>', '<title>Ege Göğü ve Denizi · Martı 180 ve Lodos kalyonu</title>'),
        ('<div class="mark">EGE GÖĞÜ</div>', '<div class="mark">EGE GÖĞÜ · DENİZİ</div>'),
        ('<div class="hs">hız</div>', '<div class="hs" id="hsHiz">hız</div>'),
        ('<div class="hs">irtifa</div>', '<div class="hs" id="hsAlt">irtifa</div>'),
        ('<div class="hs">dikey hız</div>', '<div class="hs" id="hsVs">dikey hız</div>'),
        ('<div class="hs">yön</div>', '<div class="hs" id="hsYon">yön</div>'),
        ('<span id="hAlt">0</span><em>ft</em>', '<span id="hAlt">0</span><em id="hAltU">ft</em>'),
        ('<span id="hVs">0</span><em>ft/dk</em>', '<span id="hVs">0</span><em id="hVsU">ft/dk</em>'),
        ('<canvas id="harita"', '<div id="count" aria-live="polite"></div>\n<canvas id="harita"'),
        ('FlightGear c172p (GPL-2.0) · ambientCG CC0</div>', 'FlightGear c172p ve amfibi şamandıra (GPL-2.0) · JSBSim hidrodinamiği (A. Gidenstam, GPL-2.0) · ambientCG CC0 · Lodos Denizi kalyonu</div>'),
        ("Okyanus, atmosfer, son işlem: Lodos Denizi motoru.", "Okyanus, atmosfer, son işlem, kalyon, serpinti, kıyı dalgası, yarış: Lodos Denizi motoru (v10)."),
    ]
    for a, b in rep:
        if tpl.count(a) != 1:
            raise SystemExit('ŞABLON tutmadı: %r (%d)' % (a, tpl.count(a)))
        tpl = tpl.replace(a, b)
    out['sablon.html'] = tpl
    css = open(os.path.join(ASIL, 'stil.css'), encoding='utf-8').read()
    css += ("\n/* Lodos: geri sayım */\n#count{position:fixed;left:50%;top:36%;transform:translate(-50%,-50%) scale(.8);z-index:9;font:700 120px/1 var(--mono);color:var(--foam);opacity:0;\n"
            "  pointer-events:none;text-shadow:0 6px 40px rgba(0,0,0,.7);transition:opacity .15s,transform .15s}\n#count.on{opacity:1;transform:translate(-50%,-50%) scale(1)}\n#count.go{color:var(--signal)}\n")
    out['stil.css'] = css
    for dosya, src in out.items():
        hedef = os.path.join(K, dosya)
        with open(hedef + '.tmp', 'w', encoding='utf-8', newline='\n') as f:
            f.write(src)
        os.replace(hedef + '.tmp', hedef)
    say = sum(len(v) for v in YAMA.values())
    print('YAMALANDI', len(out), 'dosya,', say, 'yama +', len(rep), 'şablon değişikliği')


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')
    main()
