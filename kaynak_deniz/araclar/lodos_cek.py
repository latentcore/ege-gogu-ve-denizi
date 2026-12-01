"""Lodos Denizi v10 -> kaynak_deniz/js/lodos_deniz.js

Lodos'un deniz, kalyon, serpinti, köpük, kıyı dalgası, yarış ve ses kodunu HTML'den
deyim deyim (statement) BİREBİR çeker. Her parça kaynakta tam bir kez bulunmalı; bulunamazsa
ya da birden çok kez bulunursa betik durur ve hiçbir şey yazmaz.

Çekilen kodda değişen tek şey aşağıdaki YAMALAR listesindeki sarmallardır (koordinat
dönüşümü, gölge/sis kaynağı, ses bağlamı). Her yama tam olarak beklenen sayıda eşleşmek
zorundadır. Çıktının başına kaynak sha'sı ve yamaların tam listesi yazılır.

Çalıştırma:  python -I kaynak_deniz/araclar/lodos_cek.py
"""
import os, re, sys, hashlib

K = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# depoda <kök>/lodos/Lodos_Denizi_v10.html; geliştirme klasöründe kökün bir üstünde
KAYNAK = os.path.abspath(next((p for p in (os.path.join(K, '..', 'lodos', 'Lodos_Denizi_v10.html'), os.path.join(K, '..', '..', 'Lodos_Denizi_v10.html'))
                               if os.path.exists(p)), os.path.join(K, '..', 'lodos', 'Lodos_Denizi_v10.html')))
BEKLENEN_SHA16 = '572aefb0a09d51c4'
CIKTI = os.path.join(K, 'js', 'lodos_deniz.js')

# Çekilecek deyimler (kaynaktaki sırayla değil, bağımlılık sırasıyla yazılır).
PARCALAR = [
    # gemi geometrisi ve fiziği
    'const SHIP =', 'function hullStation', 'function hullPoint', 'function buildGalleon', 'class Sail',
    'class BuoyancyField', 'class ShipDynamics', 'function buildBuoy',
    # martılar
    'function buildGullParts', 'function geoMesh', 'const GULLS =', 'for (let i = 0; i < 6; i++) { GULLS.push',
    'const GULL_TMP =', 'function drawGulls',
    # serpinti
    'const SPRAY =', 'function createSpray', 'function sprayEmit', 'function updateSpray', 'function drawSpray',
    # ses (sentez)
    'const AUDIO =', 'function startAudio', 'function updateAudio',
    # oyun durumu
    'const RACE =', 'const INPUT =', 'const ARCADE =', 'const FOAM_SIZE =',
    # köpük haritası
    'function createFoamResources', 'function updateFoamClip',
    # gemi kaynakları, yelken, kamera açıklığı, filo
    'function createShipResources', 'function updateSails',
    'const RIVALS =', 'const SAIL_WIND =', 'const SHIP_U =', 'const SHIP_MODELS =', 'function fleet', 'function bindShips',
    'function shipModels', 'function updateShipDeltas', 'function updateRivals', 'const CAM_TMP =', 'const CAM_SHELLS =',
    'function keepCameraClear',
    # kıyı kırılması ve su altı sabitleri
    'const SHORE =', 'const UNDER =', 'const CAMFX =', 'let LIGHTHOUSE =', 'function surfJS',
    'function propLighthouse', 'function lighthouseLamp',
    # çarpışmalar
    'const HULL_PTS =', 'function collideIslands', 'function collideBuoys', 'function handleCollisions', 'function collideFleet',
    # ses tasarımı
    'function audioExtras', 'function sfxOk', 'function sfxEnv', 'function sfxTone', 'function sfxNoise', 'function sfxEvent',
    'function sfxImpact', 'function sfxGull', 'function audioUpdateExtras',
    # kıvrılan dalga ve fırtına devrilmesi
    'const CURL_DEPTH =', 'function resampleLine', 'function buildCurlStrip', 'const SPILL =', 'function updateSpills',
    'const SPILL_U =', 'function bindSpills',
    # sınırsız hız
    'const HYPER =', 'const WORLD =', 'function resetWorld', 'function fmtBig', 'function lightText', 'function warpAmount',
    # yarış
    'const GAME =', 'function courseLength', 'function medalTimes', 'function bestText', 'function selectCourse',
    'function makeCourse', 'const buoyMats =', 'function buoyModel', 'function startRace', 'function restartRace',
    'function freeRoam', 'function updateRace', 'function finishRace', 'function fmtClockT', 'const RIVAL_DEF =',
    'function setupRivals', 'function rivalAI', 'function racePosition', 'function ghostPose', 'const GHOST_M =',
    'const SAVE =',
    # gölgelendiriciler
    'S.matDefs =', 'S.shipVert =', 'S.shipFrag =', 'S.sprayVert =', 'S.sprayFrag =', 'S.foamUpdFrag =', 'S.curlVert =', 'S.curlFrag =',
]

# (parça, eski, yeni, beklenen eşleşme sayısı, gerekçe)
YAMALAR = [
    ('function drawGulls', 'const body = M4.compose(GULL_TMP.body, [x, y, z], yaw,',
     'const body = M4.compose(GULL_TMP.body, [x - cam.pos[0], y - cam.pos[1], z - cam.pos[2]], yaw,', 1,
     'Ege kameraya göre çizer: model matrisi kameraya göre kurulur.'),
    ('function updateSpray',
     'SPRAY.gpu[i * 4] = P[i * 3]; SPRAY.gpu[i * 4 + 1] = P[i * 3 + 1]; SPRAY.gpu[i * 4 + 2] = P[i * 3 + 2];',
     'SPRAY.gpu[i * 4] = P[i * 3] - cam.pos[0]; SPRAY.gpu[i * 4 + 1] = P[i * 3 + 1] - cam.pos[1]; SPRAY.gpu[i * 4 + 2] = P[i * 3 + 2] - cam.pos[2];', 1,
     'GPU konumu kameraya göre (fizik dünya koordinatında aynen kalır).'),
    ('function drawSpray', "p.m4('uViewProj', cam.viewProj).f('uPxScale',", "p.m4('uViewProj', cam.viewProjRel).f('uFC', cam.fc).f('uPxScale',", 1,
     'Ege matrisi ve log derinlik sabiti.'),
    ('S.sprayVert =', 'out float vSeed;\nvoid main(){', 'out float vSeed;\n` + S.egrilik + S.logDepth + `\nvoid main(){', 1, 'dünya eğriliği + log derinlik'),
    ('S.sprayVert =', 'gl_Position = uViewProj * vec4(aP.xyz, 1.0);', 'gl_Position = uViewProj * vec4(egri(aP.xyz), 1.0);', 1, 'eğrilik'),
    ('S.sprayVert =', '  vA = aA;', '  vA = aA;\n  logDepthOut(gl_Position);', 1, 'log derinlik (nokta boyu w ile, önce hesaplanır)'),
    ('S.shipVert =', 'out vec3 vLocal;\nvoid main(){', 'out vec3 vLocal;\nuniform vec3 uCamPos;\n` + S.egrilik + S.logDepth + `\nvoid main(){', 1,
     'Ege sarmalı: model matrisi kameraya göre gelir.'),
    ('S.shipVert =', '  vWorld = w.xyz;', '  vWorld = w.xyz + uCamPos;', 1, 'parça gölgelendiricisi dünya konumunu aynen alır'),
    ('S.shipVert =', '  gl_Position = uViewProj * w;', '  gl_Position = uViewProj * vec4(egri(w.xyz), 1.0);\n  logDepthOut(gl_Position);', 1, 'eğrilik + log derinlik'),
    ('S.shipFrag =', 'uniform sampler2DShadow uShadow;\n', '', 1, 'tek gölge haritası yerine Ege CSM'),
    ('S.shipFrag =', 'uniform mat4 uShadowMat;\n', '', 1, 'tek gölge haritası yerine Ege CSM'),
    ('S.shipFrag =', '` + S.matDefs + NOISE_GLSL + S.seabedSample + S.causticGLSL + `',
     '` + S.matDefs + S.skyCommonDeniz + S.havaPerspektifi + S.bulutOrtak + YAKIN_GOLGE_GLSL + S.gemiKara + S.causticGLSL + `', 1,
     'NOISE_GLSL skyCommonDeniz içinde; ada gölgesi Ege arazi gölgesinden (S.gemiKara)'),
    ('S.shipFrag =',
     'float shadowAt(vec3 world, float NoL){\n'
     '  vec4 sc = uShadowMat * vec4(world, 1.0);\n'
     '  vec3 p = sc.xyz / sc.w * 0.5 + 0.5;\n'
     '  if (p.x < 0.001 || p.x > 0.999 || p.y < 0.001 || p.y > 0.999 || p.z > 1.0) return 1.0;\n'
     '  float bias = clamp(0.0022 * tan(acos(clamp(NoL, 0.02, 1.0))), 0.0006, 0.008);\n'
     '  float s = 0.0;\n'
     '  for (int y = -1; y <= 1; y++){ for (int x = -1; x <= 1; x++){\n'
     '    s += texture(uShadow, vec3(p.xy + vec2(float(x), float(y)) * uShadowTexel, p.z - bias)); } }\n'
     '  return s / 9.0;\n'
     '}',
     'float shadowAt(vec3 world, float NoL){ return csm(world - uCamPos, NoL); }', 1, 'Ege 3 kademeli gölge haritası'),
    ('S.shipFrag =', 'float shadow = shadowAt(vWorld, NoL) * terrainShadow(vWorld + N * 0.3, uSunDir);',
     'float shadow = shadowAt(vWorld, NoL) * terrainShadow(vWorld + N * 0.3, uSunDir) * bulutGolge(vWorld - uCamPos, vWorld.y, uSunDir);', 1,
     'bulut gölgesi (Ege)'),
    ('S.shipFrag =',
     '  {\n'
     '    float fdist = length(uCamPos - vWorld);\n'
     '    float sfog = 1.0 - exp(-fdist * (0.000105 + uRain * 0.0035));\n'
     '    color = mix(color, textureLod(uSky, normalize(vec3(-V.x, max(-V.y, 0.002), -V.z)), uSkyMips * 0.45).rgb, sat(sfog));\n'
     '  }',
     '  color = aerial(color, vWorld - uCamPos, vWorld.y);', 1, 'sis yerine Ege hava perspektifi (aynı gök LUTları)'),
    ('S.curlVert =', 'uniform vec2 uWaterL;\nout vec3 vWorld;', 'uniform vec2 uWaterL;\nuniform vec3 uCamPos;\n` + S.egrilik + S.logDepth + `\nout vec3 vWorld;', 1,
     'Ege sarmalı'),
    ('S.curlVert =', 'gl_Position = fade > 0.001 ? uViewProj * vec4(w, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);',
     'gl_Position = fade > 0.001 ? uViewProj * vec4(egri(w - uCamPos), 1.0) : vec4(2.0, 2.0, 2.0, 1.0);\n  if (fade > 0.001) { logDepthOut(gl_Position); }', 1,
     'kameraya göre + eğrilik + log derinlik'),
    ('S.foamUpdFrag =', '    vec2 rel = p - uShips[i].xy;', '    vec2 rel = (p - uShips[i].xy) / (uShipK[i].w > 0.0 ? uShipK[i].w : 1.0);', 1,
     'gövde ölçeği (uShipK.w; kalyon 0 -> 1, sonuç aynı): deniz uçağı şamandırası da iz köpüğü bırakır'),
    ('function startAudio','try { ctx = new AC(); } catch (e) { return; }', 'try { ctx = SES.ctx || new AC(); } catch (e) { return; }', 1,
     'tek AudioContext: Ege ses motorununki'),
    ('function makeCourse', 'RES.dyn.x = 0; RES.dyn.z = 0;', 'kursBasinaKoy(RES.dyn);', 1, 'başlangıç gerçek parkurun başı'),
    ('function startRace', 'd.x = 0; d.z = 0; d.speed = 0;', 'kursBasinaKoy(d); d.speed = 0;', 1, 'başlangıç gerçek parkurun başı'),
    ('function startRace', 'd.yaw = Math.atan2(m0[0], m0[1]);', 'd.yaw = Math.atan2(m0[0] - d.x, m0[1] - d.z);', 1,
     'Lodos başlangıcı orijindi; aynı anlam: başlangıçtan ilk şamandıraya'),
]


def tara_son(src, i, blok):
    """i: deyimin başı. blok=True ise ilk '{' ile eşleşen '}' sonunda, değilse derinlik 0'daki ';' sonunda biter."""
    n = len(src)
    derin = 0
    acildi = False
    j = i
    onceki = ''
    while j < n:
        c = src[j]
        if c == '/' and j + 1 < n and src[j + 1] == '/':
            j = src.index('\n', j)
            continue
        if c == '/' and j + 1 < n and src[j + 1] == '*':
            j = src.index('*/', j) + 2
            continue
        if c in '"\'':
            k = j + 1
            while src[k] != c:
                k += 2 if src[k] == '\\' else 1
            j = k + 1
            onceki = c
            continue
        if c == '`':
            j = sablon_son(src, j)
            onceki = '`'
            continue
        if c == '/' and onceki in '(,=:[!&|?{};+-*%<>~^' :
            # düzenli ifade
            k = j + 1
            sinif = False
            while True:
                if src[k] == '\\':
                    k += 2
                    continue
                if src[k] == '[':
                    sinif = True
                elif src[k] == ']':
                    sinif = False
                elif src[k] == '/' and not sinif:
                    break
                k += 1
            k += 1
            while k < n and src[k].isalpha():
                k += 1
            j = k
            onceki = '/'
            continue
        if c in '({[':
            derin += 1
            if c == '{':
                acildi = True
        elif c in ')}]':
            derin -= 1
            if blok and c == '}' and derin == 0 and acildi:
                return j + 1
        elif c == ';' and derin == 0 and not blok:
            return j + 1
        if not c.isspace():
            onceki = c
        j += 1
    raise ValueError('deyim sonu bulunamadı @%d' % i)


def sablon_son(src, j):
    """` ... ${ ... } ... ` sonunu bulur (iç içe)."""
    k = j + 1
    while True:
        c = src[k]
        if c == '\\':
            k += 2
            continue
        if c == '`':
            return k + 1
        if c == '$' and src[k + 1] == '{':
            d = 1
            k += 2
            while d:
                cc = src[k]
                if cc == '`':
                    k = sablon_son(src, k)
                    continue
                if cc in '"\'':
                    q = k + 1
                    while src[q] != cc:
                        q += 2 if src[q] == '\\' else 1
                    k = q + 1
                    continue
                if cc == '{':
                    d += 1
                elif cc == '}':
                    d -= 1
                k += 1
            continue
        k += 1


def cek(src, bas):
    desen = re.compile(r'^' + re.escape(bas), re.M)
    bul = [m.start() for m in desen.finditer(src)]
    if len(bul) != 1:
        raise SystemExit('PARÇA %r kaynakta %d kez bulundu (1 olmalı)' % (bas, len(bul)))
    i = bul[0]
    blok = bas.startswith(('function ', 'class ', 'for '))
    j = tara_son(src, i, blok)
    return src[i:j]


def main():
    ham = open(KAYNAK, 'rb').read()
    sha = hashlib.sha256(ham).hexdigest()[:16]
    if sha != BEKLENEN_SHA16:
        raise SystemExit('Lodos v10 sha16 %s, beklenen %s: kaynak değişmiş' % (sha, BEKLENEN_SHA16))
    html = ham.decode('utf-8')
    s0 = html.index('<script>') + len('<script>')
    src = html[s0:html.rindex('</script>')]
    parcalar = {}
    for p in PARCALAR:
        parcalar[p] = cek(src, p)
    asil = dict(parcalar)
    for (p, eski, yeni, say, _neden) in YAMALAR:
        n = parcalar[p].count(eski)
        if n != say:
            raise SystemExit('YAMA eşleşmedi (%s): %d kez, beklenen %d\n  %r' % (p, n, say, eski[:90]))
        parcalar[p] = parcalar[p].replace(eski, yeni)
    satir = sum(v.count('\n') + 1 for v in asil.values())
    bas = ['/* ============================ LODOS DENİZİ ÇEKİRDEĞİ (üretilmiş dosya, elle düzenlenmez) ============================',
           '   Kaynak: Lodos_Denizi_v10.html  sha16 %s  ·  %d parça, %d satır birebir çekildi (araclar/lodos_cek.py).' % (sha, len(PARCALAR), satir),
           '   Değişen yalnız aşağıdaki %d yama (sarmal): koordinat, gölge, sis kaynağı, ses bağlamı, parkur başı.' % len(YAMALAR)]
    for (p, eski, yeni, say, neden) in YAMALAR:
        bas.append('   - %s: %s' % (p, neden))
    bas.append('*/')
    govde = '\n'.join(parcalar[p] for p in PARCALAR)
    out = '\n'.join(bas) + '\n' + govde + '\n'
    with open(CIKTI + '.tmp', 'w', encoding='utf-8', newline='\n') as f:
        f.write(out)
    os.replace(CIKTI + '.tmp', CIKTI)
    # ikiz testi için yamasız asıllar da yazılır
    with open(os.path.join(K, 'test', 'lodos_asil.js'), 'w', encoding='utf-8', newline='\n') as f:
        f.write('/* Lodos v10 asılları (yamasız), sha16 %s. İkiz testi içindir. */\n' % sha + '\n'.join(asil[p] for p in PARCALAR) + '\n')
    print('YAZILDI', CIKTI, len(out), 'bayt |', len(PARCALAR), 'parça |', satir, 'satır |', len(YAMALAR), 'yama')


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')
    main()
