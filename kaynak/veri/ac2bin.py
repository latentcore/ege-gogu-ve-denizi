"""AC3D (FlightGear c172p, GPL-2.0) -> Ege Gogu binary model pack.
Converts to the FDM body frame (fwd, right, down; metres about the CG), smooth normals by crease angle,
flips v, extracts rotate/spin/translate animations (with param aliases), writes textures as WebP."""
import os, sys, re, io, json, math, struct
import numpy as np
import xml.etree.ElementTree as ET
from PIL import Image, ImageDraw, ImageFont, ImageFilter
sys.path.insert(0, os.path.dirname(__file__))
import paket

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
U = os.path.join(ROOT, '_ham', 'ucak')
X0, Z0 = 0.067, -0.306   # CG in FlightGear model coords (x aft, z up)


def fg_to_body(p):
    """FlightGear model coords (x aft, y right, z up) -> body (fwd, right, down)"""
    p = np.asarray(p, np.float64)
    return np.stack([X0 - p[..., 0], p[..., 1], Z0 - p[..., 2]], -1)


def ac_to_fg(v):
    """AC3D file coords (x aft, y up, z left) -> FlightGear (x aft, y right, z up)"""
    return np.stack([v[..., 0], -v[..., 2], v[..., 1]], -1)


def parse_ac(path):
    txt = open(path, encoding='latin1').read().split('\n')
    mats = []
    objs = []
    i = 0

    def read_obj(i, parent_m, parent_t):
        o = {'name': '', 'tex': None, 'texrep': (1, 1), 'texoff': (0, 0), 'crease': 61.0, 'rot': np.eye(3), 'loc': np.zeros(3), 'verts': None, 'surfs': []}
        kids = 0
        while i < len(txt):
            l = txt[i].strip()
            if l.startswith('name'):
                o['name'] = l[5:].strip().strip('"')
            elif l.startswith('texture'):
                o['tex'] = l.split('"')[1]
            elif l.startswith('texrep'):
                a = l.split(); o['texrep'] = (float(a[1]), float(a[2]))
            elif l.startswith('texoff'):
                a = l.split(); o['texoff'] = (float(a[1]), float(a[2]))
            elif l.startswith('crease'):
                o['crease'] = float(l.split()[1])
            elif l.startswith('rot '):
                o['rot'] = np.array(list(map(float, l.split()[1:10]))).reshape(3, 3)
            elif l.startswith('loc '):
                o['loc'] = np.array(list(map(float, l.split()[1:4])))
            elif l.startswith('numvert'):
                n = int(l.split()[1])
                o['verts'] = np.array([list(map(float, txt[i + 1 + k].split()[:3])) for k in range(n)], np.float64)
                i += n
            elif l.startswith('numsurf'):
                ns = int(l.split()[1])
                i += 1
                for s in range(ns):
                    flags = int(txt[i].split()[1], 0); i += 1
                    mat = 0
                    if txt[i].strip().startswith('mat'):
                        mat = int(txt[i].split()[1]); i += 1
                    nr = int(txt[i].split()[1]); i += 1
                    refs = []
                    for r in range(nr):
                        a = txt[i].split(); i += 1
                        refs.append((int(a[0]), float(a[1]) if len(a) > 1 else 0.0, float(a[2]) if len(a) > 2 else 0.0))
                    o['surfs'].append((flags, mat, refs))
                continue
            elif l.startswith('kids'):
                kids = int(l.split()[1])
                i += 1
                break
            i += 1
        # world transform: AC applies rot then loc, relative to parent
        m = parent_m @ o['rot'].T if True else parent_m
        t = parent_t + parent_m @ o['loc']
        o['m'], o['t'] = m, t
        objs.append(o)
        for k in range(kids):
            while not txt[i].startswith('OBJECT'):
                i += 1
            i = read_obj(i + 1, m, t)
        return i

    while i < len(txt):
        l = txt[i]
        if l.startswith('MATERIAL'):
            name = l.split('"')[1] if '"' in l else ''
            def g(key, n):
                mm = re.search(key + r'\s+' + r'\s+'.join([r'([-\d.eE]+)'] * n), l)
                return [float(x) for x in mm.groups()] if mm else [0.0] * n
            mats.append({'name': name, 'rgb': g('rgb', 3), 'amb': g('amb', 3), 'emis': g('emis', 3), 'spec': g('spec', 3), 'shi': g('shi', 1)[0], 'trans': g('trans', 1)[0]})
            i += 1
        elif l.startswith('OBJECT world'):
            i += 1
            while i < len(txt) and not txt[i].startswith('kids'):
                i += 1
            nk = int(txt[i].split()[1]); i += 1
            for k in range(nk):
                while not txt[i].startswith('OBJECT'):
                    i += 1
                i = read_obj(i + 1, np.eye(3), np.zeros(3))
        else:
            i += 1
    return mats, objs


def build_object(o, mats, offset_fg, rot_fg):
    """triangulate + smooth normals; returns dict of arrays in body frame"""
    if o['verts'] is None or not o['surfs']:
        return None
    V = (o['m'] @ o['verts'].T).T + o['t']          # AC coords
    P = ac_to_fg(V)
    if rot_fg is not None:
        P = (rot_fg @ P.T).T
    P = P + offset_fg
    B = fg_to_body(P)
    tri_p, tri_uv, tri_mat, two = [], [], [], False
    for flags, mat, refs in o['surfs']:
        typ = flags & 0xF
        if typ != 0 or len(refs) < 3:
            continue
        if flags & 0x20:
            two = True
        for k in range(1, len(refs) - 1):
            tri = (refs[0], refs[k], refs[k + 1])
            tri_p.append([r[0] for r in tri])
            tri_uv.append([(r[1] * o['texrep'][0] + o['texoff'][0], r[2] * o['texrep'][1] + o['texoff'][1]) for r in tri])
            tri_mat.append(mat)
    if not tri_p:
        return None
    tri_p = np.array(tri_p)
    pos = B[tri_p]                                   # (T,3,3)
    fn = np.cross(pos[:, 1] - pos[:, 0], pos[:, 2] - pos[:, 0])
    # body frame is right-handed with z down; AC winding is CCW (front) in a y-up frame -> keep winding, flip normal sign later
    fl = np.linalg.norm(fn, axis=1, keepdims=True)
    fnn = fn / np.maximum(fl, 1e-12)
    # smooth: accumulate face normals per original vertex index, only between faces within crease angle
    cosc = math.cos(math.radians(min(o['crease'], 179.0)))
    nv = len(B)
    acc = np.zeros((nv, 3))
    for t in range(len(tri_p)):
        for j in range(3):
            acc[tri_p[t, j]] += fn[t]
    vn = acc / np.maximum(np.linalg.norm(acc, axis=1, keepdims=True), 1e-12)
    N = np.zeros_like(pos)
    for t in range(len(tri_p)):
        for j in range(3):
            n = vn[tri_p[t, j]]
            N[t, j] = n if np.dot(n, fnn[t]) >= cosc else fnn[t]
    uv = np.array(tri_uv, np.float64)
    uv[..., 1] = 1.0 - uv[..., 1]
    return {'pos': pos.reshape(-1, 3), 'nrm': N.reshape(-1, 3), 'uv': uv.reshape(-1, 2), 'mat': np.repeat(np.array(tri_mat), 3), 'two': two}


def parse_anims(xml_path, offset_fg):
    r = ET.parse(xml_path).getroot()
    params = {}
    pp = r.find('params')
    if pp is not None:
        def walk(e, pre):
            for c in e:
                if len(c):
                    walk(c, pre + c.tag + '/')
                else:
                    params['/params/' + pre + c.tag] = (c.text or '').strip()
        walk(pp, '')
    out = []
    for a in r.findall('animation'):
        t = a.findtext('type')
        if t not in ('rotate', 'spin', 'translate'):
            continue
        names = [n.text.strip() for n in a.findall('object-name') if n.text]
        prop = None
        pe = a.find('property')
        expr = a.find('expression')
        if pe is None and expr is not None:
            pe = expr.find('.//property')
        if pe is not None:
            prop = (pe.text or '').strip() or pe.get('alias', '')
            if prop in params:
                prop = params[prop]
            elif pe.get('alias') in params:
                prop = params[pe.get('alias')]
        if not prop:
            continue
        an = {'type': t, 'objs': names, 'prop': prop.lstrip('/')}
        f = a.findtext('factor')
        if f is None and expr is not None:
            v = expr.find('.//value')
            f = v.text if v is not None else None
        an['factor'] = float(f) if f else 1.0
        for k in ('offset-deg', 'offset-m', 'min-deg', 'max-deg', 'min-m', 'max-m', 'min', 'max'):
            v = a.findtext(k)
            if v is not None:
                an[k] = float(v)
        it = a.find('interpolation')
        if it is not None:
            if it.get('include'):
                inc = os.path.join(os.path.dirname(xml_path), it.get('include'))
                if os.path.exists(inc):
                    it = ET.parse(inc).getroot()
            def fnum(x):
                m = re.match(r'\s*([-+]?\d*\.?\d+(?:[eE][-+]?\d+)?)', x or '0')
                return float(m.group(1)) if m else 0.0
            ent = [(fnum(e.findtext('ind')), fnum(e.findtext('dep'))) for e in it.iter('entry')]
            if ent:
                an['interp'] = ent
        c = a.find('center')
        ax = a.find('axis')
        center = np.zeros(3)
        axis = np.array([0.0, 0.0, 1.0])
        if c is not None:
            center = np.array([float(c.findtext('x-m') or 0), float(c.findtext('y-m') or 0), float(c.findtext('z-m') or 0)])
        if ax is not None:
            if ax.find('x1-m') is not None:
                p1 = np.array([float(ax.findtext(k) or 0) for k in ('x1-m', 'y1-m', 'z1-m')])
                p2 = np.array([float(ax.findtext(k) or 0) for k in ('x2-m', 'y2-m', 'z2-m')])
                axis = p2 - p1
                center = (p1 + p2) / 2
            else:
                axis = np.array([float(ax.findtext(k) or 0) for k in ('x', 'y', 'z')])
        center = center + offset_fg
        cb = fg_to_body(center)
        # axis direction: FG (x aft, y right, z up) -> body (fwd, right, down): x,z flip
        ab = np.array([-axis[0], axis[1], -axis[2]])
        ab = ab / max(np.linalg.norm(ab), 1e-9)
        an['center'] = [round(float(x), 5) for x in cb]
        an['axis'] = [round(float(x), 5) for x in ab]
        out.append(an)
    return out


PARTS = [
    # (xml, ac, offset_fg, part)
    ('Models/c172p.xml', 'Models/c172-common.ac', (0, 0, 0), 'dis'),
    ('Models/Interior/Panel/c172p-panel/c172p.xml', 'Models/Interior/Panel/c172p-panel/c172p-interior.ac', (0, 0, 0), 'ic'),
    ('Models/Interior/Panel/Instruments/asi/asi.xml', 'Models/Interior/Panel/Instruments/asi/asi.ac', (0, 0, 0), 'ic'),
    ('Models/Interior/Panel/Instruments/AI/AI.xml', 'Models/Interior/Panel/Instruments/AI/AI.ac', (0, 0, 0), 'ic'),
    ('Models/Interior/Panel/Instruments/alt/alt.xml', 'Models/Interior/Panel/Instruments/alt/alt.ac', (0, 0, 0), 'ic'),
    ('Models/Interior/Panel/Instruments/tc/tc.xml', 'Models/Interior/Panel/Instruments/tc/tc.ac', (0, 0, 0), 'ic'),
    ('Models/Interior/Panel/Instruments/hi/hi.xml', 'Models/Interior/Panel/Instruments/hi/hi.ac', (0, 0, 0), 'ic'),
    ('Models/Interior/Panel/Instruments/VSI/VSI.xml', 'Models/Interior/Panel/Instruments/VSI/VSI.ac', (0, 0, 0), 'ic'),
    ('Models/Interior/Panel/Instruments/RPM/RPM.xml', 'Models/Interior/Panel/Instruments/RPM/RPM.ac', (0, 0, 0), 'ic'),
    ('Models/Interior/Panel/Instruments/FuelOilAmps/c172fuel.xml', 'Models/Interior/Panel/Instruments/FuelOilAmps/c172fuel.ac', (0, 0, 0), 'ic'),
    ('Models/Interior/Panel/Instruments/FuelOilAmps/c172oil.xml', 'Models/Interior/Panel/Instruments/FuelOilAmps/c172oil.ac', (0, 0, 0), 'ic'),
    ('Models/Interior/Panel/Instruments/mag-compass/mag-compass.xml', 'Models/Interior/Panel/Instruments/mag-compass/mag-compass.ac', (0, 0, 0), 'ic'),
    ('Models/Interior/Panel/Flaps/flaps.xml', 'Models/Interior/Panel/Flaps/flaps.ac', (0, 0, 0), 'ic'),
    ('Models/Interior/Yoke/yoke.xml', 'Models/Interior/Yoke/yoke.ac', (0, 0, 0), 'ic'),
    (None, 'Models/Interior/Pedals/pedals.ac', (-0.56, -0.24, -0.61), 'ic'),
]
SKIP = re.compile(r'HotSpot|Hotspot|blocker|sun_and_view|CowlPlugs|TieDown|courtesyon|_D$|BK|Ski|Pontoon|pontoon|damage', re.I)


def main():
    verts = []
    meta = {'objects': [], 'anims': [], 'textures': [], 'materials': []}
    texmap = {}
    vcount = 0
    for xml, ac, off, part in PARTS:
        acp = os.path.join(U, ac)
        mats, objs = parse_ac(acp)
        mbase = len(meta['materials'])
        for m in mats:
            meta['materials'].append({k: (v if not isinstance(v, float) else round(v, 4)) for k, v in m.items()})
        off = np.array(off, np.float64)
        for o in objs:
            if SKIP.search(o['name'] or ''):
                continue
            g = build_object(o, mats, off, None)
            if g is None:
                continue
            tex = None
            if o['tex']:
                tp = os.path.normpath(os.path.join(os.path.dirname(acp), o['tex']))
                if not os.path.exists(tp):
                    alt = os.path.join(U, 'Models', os.path.basename(o['tex']))
                    tp = alt if os.path.exists(alt) else None
                if tp:
                    key = os.path.relpath(tp, U).replace('\\', '/')
                    if key not in texmap:
                        texmap[key] = len(meta['textures'])
                        meta['textures'].append(key)
                    tex = texmap[key]
            n = len(g['pos'])
            mats_used = g['mat']
            mat = int(np.bincount(mats_used).argmax()) + mbase
            arr = np.concatenate([g['pos'], g['nrm'], g['uv']], 1).astype(np.float32)
            verts.append(arr)
            c = g['pos'].mean(0)
            meta['objects'].append({'name': o['name'], 'part': part, 'v0': vcount, 'n': n, 'tex': tex, 'mat': mat, 'two': g['two'],
                                    'c': [round(float(x), 4) for x in c],
                                    'min': [round(float(x), 4) for x in g['pos'].min(0)], 'max': [round(float(x), 4) for x in g['pos'].max(0)]})
            vcount += n
        if xml:
            for an in parse_anims(os.path.join(U, xml), off):
                an['part'] = part
                meta['anims'].append(an)
    V = np.concatenate(verts)
    print('nesne', len(meta['objects']), 'kose', len(V), 'anim', len(meta['anims']), 'doku', len(meta['textures']))
    entries = [('verts', V.tobytes())]
    # textures (registration repaint on the fuselage)
    for i, key in enumerate(meta['textures']):
        im = Image.open(os.path.join(U, key)).convert('RGBA')
        if key.endswith('Models/fuselage.png'):
            im = repaint(im)
        mx = 2048
        if max(im.size) > mx:
            im = im.resize((mx, mx * im.size[1] // im.size[0]), Image.LANCZOS)
        bio = io.BytesIO()
        has_alpha = im.getextrema()[3][0] < 255
        (im if has_alpha else im.convert('RGB')).save(bio, 'WEBP', quality=90, method=5)
        entries.append(('t%d' % i, bio.getvalue()))
    meta['vstride'] = 8
    files, size = paket.pack('ucak', entries, meta)
    print('paket', files, size / 1e6, 'MB')


def repaint(im):
    """Replace the 4X-CHV registration with TC-EGE (Turkish civil register prefix)."""
    a = np.asarray(im).astype(np.int32)
    W = im.size[0]
    s = W / 2048
    d = ImageDraw.Draw(im)
    for (x0, y0, x1, y1) in [(1300, 280, 1690, 380), (130, 1380, 560, 1480)]:
        x0, y0, x1, y1 = [int(v * s) for v in (x0, y0, x1, y1)]
        reg = a[y0:y1, x0:x1, :3]
        # fill with the bright paint around the text (median of light pixels)
        light = reg[reg.sum(-1) > 600]
        col = tuple(int(v) for v in (np.median(light, 0) if len(light) else (235, 235, 235))) + (255,)
        mask = (reg.sum(-1) < 735) & (np.abs(reg[..., 0] - reg[..., 2]) < 40)
        sub = np.asarray(im)[y0:y1, x0:x1].copy()
        sub[mask] = col
        im.paste(Image.fromarray(sub), (x0, y0))
    try:
        font = ImageFont.truetype('C:/Windows/Fonts/arialbi.ttf', int(64 * s))
    except OSError:
        font = ImageFont.load_default()
    d = ImageDraw.Draw(im)
    d.text((int(1335 * s), int(296 * s)), 'TC-EGE', font=font, fill=(118, 122, 130, 255))
    d.text((int(165 * s), int(1396 * s)), 'TC-EGE', font=font, fill=(118, 122, 130, 255))
    return im


if __name__ == '__main__':
    main()
