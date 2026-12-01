"""FlightGear c172p amfibi şamandıra modeli (Models/Effects/pontoon/c172p-pontoon.ac, GPL-2.0, c172p-team)
-> veri/samandira_0.js. ac2bin.py ile aynı dönüşüm (FG -> gövde ekseni, CG etrafında metre, yumuşak normaller).
Animasyonlar Models/c172p.xml'den (aynı çözümleyici); iki ifade elle yazılır çünkü ac2bin yalnız ilk terimi okur:
  - arka teker kolu: (0.07 + sıkışma_ft) * 15 + tablo(konum: 1 -> 0, 0 -> 10)   [c172p.xml «rear-*-compression-ft» ifadesi]
  - adlı gruplar (LeftFrontGear, RightFrontGear) üyelerine açılır.
Mevcut 'ucak' paketine dokunulmaz; dokular anahtar adıyla oradan paylaşılır, yalnız floats.png bu pakette.
python -I samandira2bin.py"""
import os, sys, io, json
import numpy as np
import xml.etree.ElementTree as ET
from PIL import Image
sys.path.insert(0, os.path.dirname(__file__))
import ac2bin, paket

U = ac2bin.U
AC = os.path.join(U, 'samandira', 'Models__Effects__pontoon__c172p-pontoon.ac')
FLOATS_PNG = os.path.join(U, 'samandira', 'Models__floats.png')
XML = os.path.join(U, 'Models', 'c172p.xml')


def gruplar():
    r = ET.parse(XML).getroot()
    g = {}
    for a in r.findall('animation'):
        if a.findtext('type') is None and a.findtext('name'):
            g[a.findtext('name').strip()] = [n.text.strip() for n in a.findall('object-name') if n.text]
    return g


def main():
    mats, objs = ac2bin.parse_ac(AC)
    meta = {'objects': [], 'anims': [], 'textures': [], 'materials': [], 'vstride': 8}
    for m in mats:
        meta['materials'].append({k: (v if not isinstance(v, float) else round(v, 4)) for k, v in m.items()})
    texkey = {'floats.png': 'Models/floats.png', 'fuselage.png': 'Models/fuselage.png', 'panel.png': 'Models/panel.png',
              'panel_parts.png': 'Models/panel_parts.png'}
    verts, vcount = [], 0
    for o in objs:
        g = ac2bin.build_object(o, mats, np.zeros(3), None)
        if g is None:
            continue
        key = texkey.get(o['tex']) if o['tex'] else None
        if key and key not in meta['textures']:
            meta['textures'].append(key)
        tex = meta['textures'].index(key) if key else None
        n = len(g['pos'])
        mat = int(np.bincount(g['mat']).argmax())
        verts.append(np.concatenate([g['pos'], g['nrm'], g['uv']], 1).astype(np.float32))
        meta['objects'].append({'name': o['name'], 'part': 'dis', 'v0': vcount, 'n': n, 'tex': tex, 'mat': mat, 'two': g['two'],
                                'c': [round(float(x), 4) for x in g['pos'].mean(0)],
                                'min': [round(float(x), 4) for x in g['pos'].min(0)], 'max': [round(float(x), 4) for x in g['pos'].max(0)]})
        vcount += n
    names = set(o['name'] for o in meta['objects'])
    grp = gruplar()
    alias = {'engines/engine[5]/n1': 'engines/engine[5]/n2', 'engines/engine[6]/n1': 'engines/engine[6]/n2'}
    for an in ac2bin.parse_anims(XML, np.zeros(3)):
        objs2 = []
        for nm in an['objs']:
            objs2 += grp.get(nm, [nm])
        objs2 = [n for n in objs2 if n in names]
        if not objs2:
            continue
        an['objs'] = objs2
        an['part'] = 'dis'
        if an['type'] == 'rotate' and an['prop'] in alias:
            # rear arm: (0.07 + compression_ft) * 15 + table(position_norm: 1 -> 0, 0 -> 10)
            an['factor'] = 15.0
            an['offset-deg'] = 0.07 * 15.0
            an['ek'] = {'prop': alias[an['prop']], 'interp': [[0.0, 10.0], [1.0, 0.0]]}
        meta['anims'].append(an)
    V = np.concatenate(verts)
    entries = [('verts', V.tobytes())]
    im = Image.open(FLOATS_PNG).convert('RGBA')
    bio = io.BytesIO()
    (im if im.getextrema()[3][0] < 255 else im.convert('RGB')).save(bio, 'WEBP', quality=90, method=5)
    entries.append(('Models/floats.png', bio.getvalue()))
    files, size = paket.pack('samandira', entries, meta)
    print('nesne', len(meta['objects']), 'kose', len(V), 'anim', len(meta['anims']), 'doku', meta['textures'], '| paket', files, round(size / 1e6, 3), 'MB')
    for a in meta['anims']:
        print('  ', a['type'], a['prop'], a.get('factor'), a.get('offset-deg', ''), 'ek' if 'ek' in a else '', a['objs'])


if __name__ == '__main__':
    main()
