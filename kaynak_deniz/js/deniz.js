/* ============================ DENİZ ============================
   Lodos'un 4 kaskatlı Tessendorf FFT okyanusu (JONSWAP + ölü dalga, LEAN pürüzlülük, Smith
   parıltısı, kırılma, SSR, köpük). Buraya uyarlanan: gerçek Ege deniz tabanı (sığda dalga
   sönümü, kıyı kırılması, turkuaz sığ su), kameraya göre çizim + dünya eğriliği + logaritmik
   derinlik, ufka kadar (250 km) uzanan disk, yakın gölge haritası, hava perspektifi. */
const DENIZ = { disc: null, tris: 0, foamDummy: null };
S.havaPerspektifiDeniz = S.skyCommonDeniz + S.havaPerspektifi + S.bulutOrtak;
(function denizShaderUyarla() {
  const seabed = `
uniform sampler2D uGolgeA;
` + S.araziOrtak + `
float islandShadowAt(vec2 xz){ vec2 uv = vec2(xz.x + uHALF, uHALF - xz.y) / (2.0 * uHALF); return texture(uGolgeA, uv).r; }
vec3 seabedAt(vec2 xz){ return yer(xz); }
`;
  // The fragment stage is at the 16 texture-unit limit (8 cascade maps + scene, sky, foam, CSM, clouds,
  // atmosphere LUTs), so the seabed and the baked island shadow are evaluated per vertex and interpolated.
  const seabedFrag = `
in vec3 vSb;
in float vIsle;
float islandShadowAt(vec2 xz){ return vIsle; }
vec3 seabedAt(vec2 xz){ return vSb; }
`;
  const rep = (s, a, b) => { if (s.indexOf(a) < 0) { throw new Error('deniz uyarlama: ' + a.slice(0, 40)); } return s.split(a).join(b); };
  let v = S.oceanVert;
  v = rep(v, 'undefined', seabed);
  v = rep(v, 'out float vSurfFoam;', 'out float vSurfFoam;\nout vec3 vSb;\nout float vIsle;\nuniform float uDunyaDisi;\n' + S.egrilik + S.logDepth);
  v = rep(v, '  vec3 sb = seabedAt(base);', '  vec3 sb = uDunyaDisi > 0.5 ? vec3(-50.0, 0.0, 0.0) : seabedAt(base);\n  vSb = sb; vIsle = uDunyaDisi > 0.5 ? 1.0 : islandShadowAt(base);');
  v = rep(v, '  gl_Position = uViewProj * vec4(world, 1.0);', '  gl_Position = uViewProj * vec4(egri(world - uCamPos), 1.0);\n  logDepthOut(gl_Position);');
  S.oceanVert = v;
  let f = S.oceanFrag;
  f = rep(f, 'undefined', seabedFrag);
  // birleşik oyunda gemi izi ve dünya köpük haritası geri geldi (doku birimi bütçesi ölçülerek, 15/16)
  f = rep(f, 'float linearDepth(float d){ float z = d * 2.0 - 1.0; return 2.0 * uNear * uFar / (uFar + uNear - z * (uFar - uNear)); }',
    S.logDepth + 'float linearDepth(float d){ return linFromLog(d); }\n' + YAKIN_GOLGE_GLSL);
  f = rep(f, 'uniform sampler2DShadow uShadow;', '');
  f = rep(f, 'float shadowAt(vec3 world, float NoL){', 'float shadowAt(vec3 world, float NoL){ return csm(world - uCamPos, NoL); }\nfloat shadowAtEski(vec3 world, float NoL){ return 1.0;');
  f = rep(f, '    s += texture(uShadow, vec3(p.xy + vec2(float(x), float(y)) * uShadowTexel, p.z - bias)); } }', '    } }');
  f = rep(f, '  float fog = 1.0 - exp(-dist * (0.000105 + uRain * 0.0035) * (0.6 + 0.4 * (1.0 - sat(uCamPos.y * 0.02))));\n  vec3 fogCol = textureLod(uSky, normalize(vec3(-V.x, max(-V.y, 0.002), -V.z)), uSkyMips * 0.45).rgb;\n  color = mix(color, fogCol, sat(fog));',
    '  color = aerial(color, vWorld - uCamPos, vWorld.y);');
  f = rep(f, 'float shadow = shadowAt(vWorld, NoL) * islandShadowAt(vWorld.xz);', 'float shadow = shadowAt(vWorld, NoL) * islandShadowAt(vWorld.xz) * bulutGolge(vWorld - uCamPos, vWorld.y, uSunDir);');
  // aerial perspective + clouds need the sky helpers; prepend after the oceanCommon block
  // aerial-perspective horizon colour from the already bound sky cube instead of the sky-view LUTs
  const hp = rep(S.havaPerspektifiDeniz, 'vec3 hz = skyAll(normalize(vec3(dir.x, max(dir.y, 0.015), dir.z)));',
    'vec3 hz = textureLod(uSky, normalize(vec3(dir.x, max(dir.y, 0.015), dir.z)), uSkyMips * 0.45).rgb;');
  f = rep(f, 'float fresnelWater(float c)', hp + 'float fresnelWater(float c)');
  // rare NaN from the glint covariance in strong wind: kill it at the source (bit test, fast-math safe)
  f = rep(f, '  fragColor = vec4(color, 1.0);',
    '  uvec3 eb = floatBitsToUint(color) & uvec3(0x7f800000u);\n' +
    '  if (any(equal(eb, uvec3(0x7f800000u))) || any(greaterThan(abs(color), vec3(1e5)))) color = vec3(0.0);\n  fragColor = vec4(color, 1.0);');
  S.oceanFrag = f;
})();
function denizKaynak() {
  const t = tier();
  disposeMesh(DENIZ.disc);
  const disc = buildOceanDisc(t.ringsR, t.ringsA, 0.32, 250000);
  DENIZ.disc = mesh([{ loc: 0, size: 2, data: disc.pos }, { loc: 1, size: 2, data: disc.grid }], disc.idx);
  DENIZ.tris = disc.tris;
  DENIZ.ringK = Math.pow(250000 / 0.32, 1 / (t.ringsR - 1)) - 1;
  if (!DENIZ.foamDummy) { DENIZ.foamDummy = tex2D(4, 4, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, { filter: gl.LINEAR }); }
}
function denizCiz(scr, golge) {
  const t = tier();
  const p = PROG.ocean.use();
  const sea = state.sea;
  p.m4('uViewProj', cam.viewProjRel).m4('uView', cam.viewAbs).m4('uProj', cam.proj)
   .v3a('uCamPos', cam.pos).v2('uCamXZ', cam.pos[0], cam.pos[2])
   .v3a('uSunDir', GOK.sun).v3a('uSunColor', GOK.sunCol).f('uSunIntensity', 20.0)
   .v3a('uMoonDir', GOK.moon).v3a('uMoonColor', GOK.moonCol).f('uMoonIntensity', GOK.moonI)
   .v2('uResolution', scr.w, scr.h).f('uNear', cam.near).f('uFar', cam.far).f('uFC', cam.fc).f('uFarLog', Math.log2(cam.far + 1))
   .f('uTime', state.time).f('uFoamBias', 0.0)
   .f('uFoamGain', 1.0 + sea.whitecap * 3.0).v2('uWindDir', Math.sin(state.bearing * DEG), Math.cos(state.bearing * DEG))
   .v2('uFoamCenter', LD.kopukMerkez()[0], LD.kopukMerkez()[1]).f('uFoamSize', LD.FOAM_SIZE)
   .f('uRain', HAVA.yagmur).f('uFlash', HAVA.flash)
   .f('uUnres', unresolvedSlope()).f('uBreak', smoothstep(5, 9, sea.force)).f('uFFTN', t.fftN).f('uSegs', t.ringsA).f('uRingK', DENIZ.ringK)
   .f('uEnvTexPerRad', RES.sky.size / 1.5708)
   // upwelling light seen from above: clear Aegean water leaves ~2-4 % in blue, far below land (Lodos' tint was
   // tuned for grazing views at sea level and made the sea as bright as land from altitude)
   .v3('uAbsorb', 0.42, 0.078, 0.041).v3a('uScatterTint', LD.sacilmaRengi()).v4('uSSSCol', 0.035, 0.12, 0.085, 2.6)
   .f('uSkyMips', RES.sky.mips).f('uWire', 0)
   .i('uSSRSteps', t.ssr).f('uSSRStride', t.ssrStride || 1)
   .tex('uSky', RES.sky.tex, gl.TEXTURE_CUBE_MAP)
   .tex('uSceneColor', scr.colorA).tex('uSceneDepth', scr.depthRead)
   .tex('uFoamTex', RES.foamTex).tex('uFoamW', LD.kopukDoku());
  bindCascades(p);
  LD.gemileriBagla(p);
  araziHBagla(p);
  p.tex('uGolgeA', ARAZI.golge);
  gokUniforms(p);
  bulutBagla(p);
  havaPerspektifBagla(p);
  golge.bagla(p);
  const sh = HAVA.kiyiDalga();
  p.f('uSurfA', sh.A).f('uSurfW', sh.W).f('uSurfT', state.time).f('uCamUnder', cam.under ? 1 : 0).f('uDunyaDisi', LD.dunyaDisi() ? 1 : 0);
  drawMesh(DENIZ.disc, gl.TRIANGLES);
}
