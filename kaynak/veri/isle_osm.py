"""OSM -> airports/runways (flattened into the height grid), buildings, street lights; height pack."""
import os, sys, json, gzip, math, time, struct, glob
import numpy as np
from scipy import ndimage
sys.path.insert(0, os.path.dirname(__file__))
import geo, paket

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
HAM = os.path.join(ROOT, '_ham')
IS = os.path.join(ROOT, '_is')
t0 = time.time()


def log(*a):
    print('[%6.1fs]' % (time.time() - t0), *a, flush=True)


ways, nodes = {}, {}
for fn in sorted(glob.glob(os.path.join(HAM, 'osm', '*.json'))):
    try:
        d = json.load(open(fn, encoding='utf-8'))
    except Exception as ex:
        log('bozuk', fn, ex); continue
    for e in d.get('elements', []):
        if e['type'] == 'way' and 'geometry' in e:
            ways[e['id']] = e
        elif e['type'] == 'node':
            nodes[e['id']] = e
log('yol/bina', len(ways), 'dugum', len(nodes))


def gp(pt):
    x, z = geo.ll_to_game(pt['lat'], pt['lon'])
    return float(x), float(z)


# ---------------- airports and runways ----------------
aerodromes = []
for e in list(ways.values()) + list(nodes.values()):
    t = e.get('tags', {})
    if t.get('aeroway') == 'aerodrome':
        if e['type'] == 'node':
            x, z = gp(e)
        else:
            pts = [gp(p) for p in e['geometry']]
            x = sum(p[0] for p in pts) / len(pts); z = sum(p[1] for p in pts) / len(pts)
        aerodromes.append({'icao': t.get('icao', ''), 'ad': t.get('name:tr') or t.get('name') or t.get('name:en') or '', 'x': x, 'z': z})
runways, taxi, aprons = [], [], []
for e in ways.values():
    t = e.get('tags', {})
    a = t.get('aeroway')
    if a not in ('runway', 'taxiway', 'apron'):
        continue
    pts = [gp(p) for p in e['geometry']]
    if a == 'runway':
        if len(pts) < 2:
            continue
        closed = len(pts) > 3 and pts[0] == pts[-1]
        if closed:
            # area runway: take the longest axis of the polygon
            P = np.array(pts)
            c = P.mean(0)
            u, s, vt = np.linalg.svd(P - c)
            ax = vt[0]
            proj = (P - c) @ ax
            p1, p2 = c + ax * proj.min(), c + ax * proj.max()
            wid = float(np.ptp((P - c) @ vt[1]))
        else:
            p1, p2 = np.array(pts[0]), np.array(pts[-1])
            try:
                wid = float(str(t.get('width', '0')).replace('m', '').split(';')[0])
            except ValueError:
                wid = 0
        L = float(np.hypot(*(p2 - p1)))
        if L < 300:
            continue
        if not wid or wid < 10 or wid > 80:
            wid = 45.0 if L > 2500 else (30.0 if L > 1200 else 20.0)
        surf = t.get('surface', 'asphalt')
        runways.append({'ref': t.get('ref', ''), 'x1': float(p1[0]), 'z1': float(p1[1]), 'x2': float(p2[0]), 'z2': float(p2[1]),
                        'wid': wid, 'len': L, 'yuzey': surf, 'id': e['id']})
    elif a == 'taxiway':
        if len(pts) >= 2:
            try:
                w = float(str(t.get('width', '15')).split(';')[0].replace('m', ''))
            except ValueError:
                w = 15
            taxi.append({'p': [[round(x, 1), round(z, 1)] for x, z in pts], 'w': min(max(w, 8), 30)})
    elif a == 'apron':
        if len(pts) >= 4:
            aprons.append([[round(x, 1), round(z, 1)] for x, z in pts])
# keep runways inside the world and attach to the nearest aerodrome
H = geo.HALF
runways = [r for r in runways if max(abs(r['x1']), abs(r['z1']), abs(r['x2']), abs(r['z2'])) < H - 500]


def _merge_runways(rs):
    """OSM often splits one runway into several ways (or adds an area polygon on top of the line).
    Merge parallel, laterally coincident pieces that touch or overlap along their axis."""
    changed = True
    while changed:
        changed = False
        for i in range(len(rs)):
            for j in range(i + 1, len(rs)):
                a, b = rs[i], rs[j]
                pa, pb = np.array([a['x1'], a['z1']]), np.array([a['x2'], a['z2']])
                u = (pb - pa) / max(1e-6, np.linalg.norm(pb - pa))
                qa, qb = np.array([b['x1'], b['z1']]), np.array([b['x2'], b['z2']])
                v = (qb - qa) / max(1e-6, np.linalg.norm(qb - qa))
                if abs(float(u @ v)) < math.cos(math.radians(3)):
                    continue
                nrm = np.array([-u[1], u[0]])
                lat = max(abs(float((qa - pa) @ nrm)), abs(float((qb - pa) @ nrm)))
                if lat > 0.5 * max(a['wid'], b['wid']):
                    continue
                ta = sorted([0.0, float((pb - pa) @ u)])
                tb = sorted([float((qa - pa) @ u), float((qb - pa) @ u)])
                if tb[0] > ta[1] + 80 or ta[0] > tb[1] + 80:
                    continue
                t0, t1 = min(ta[0], tb[0]), max(ta[1], tb[1])
                keep = a if (a['ref'] and not b['ref']) or (bool(a['ref']) == bool(b['ref']) and a['len'] >= b['len']) else b
                p1, p2 = pa + u * t0, pa + u * t1
                # keep the original direction of the kept runway
                if float((np.array([keep['x2'], keep['z2']]) - np.array([keep['x1'], keep['z1']])) @ u) < 0:
                    p1, p2 = p2, p1
                m = dict(keep)
                m.update({'x1': float(p1[0]), 'z1': float(p1[1]), 'x2': float(p2[0]), 'z2': float(p2[1]), 'len': float(t1 - t0)})
                rs[i] = m
                del rs[j]
                changed = True
                break
            if changed:
                break
    return rs


runways = _merge_runways(runways)
for r in runways:
    cx, cz = (r['x1'] + r['x2']) / 2, (r['z1'] + r['z2']) / 2
    best = None
    for a in aerodromes:
        dd = math.hypot(a['x'] - cx, a['z'] - cz)
        if dd < 5000 and (best is None or dd < best[0]):
            best = (dd, a)
    r['meydan'] = best[1]['icao'] or best[1]['ad'] if best else ''
log('meydan', len(aerodromes), 'pist', len(runways), 'taksi', len(taxi), 'apron', len(aprons))
for r in runways:
    log('  pist', r['ref'], r['meydan'], round(r['len']), 'm x', r['wid'], r['yuzey'])

# ---------------- flatten runways in the height grid ----------------
h = np.load(os.path.join(IS, 'h6144.npy'))
N = h.shape[0]
CS = 2 * H / N
xs = (np.arange(N) + 0.5) * CS - H


def sample_h(x, z):
    i = (x + H) / CS - 0.5; j = (H - z) / CS - 0.5
    return float(ndimage.map_coordinates(h, [[j], [i]], order=1)[0])


for r in runways:
    x1, z1, x2, z2 = r['x1'], r['z1'], r['x2'], r['z2']
    L = r['len']
    ux, uz = (x2 - x1) / L, (z2 - z1) / L
    # end elevations: median along the centreline thirds, clamp the gradient to 1 %
    prof = [sample_h(x1 + ux * s, z1 + uz * s) for s in np.linspace(0, L, 25)]
    e1 = float(np.median(prof[:9])); e2 = float(np.median(prof[-9:]))
    if abs(e2 - e1) > L * 0.01:
        m = (e1 + e2) / 2; e1 = m - np.sign(e2 - e1) * L * 0.005; e2 = m + np.sign(e2 - e1 + 1e-9) * L * 0.005
    e1 = max(e1, 1.5); e2 = max(e2, 1.5)
    r['h1'], r['h2'] = e1, e2
    half = r['wid'] / 2 + 70
    pad = 160
    bx0, bx1 = min(x1, x2) - half - pad, max(x1, x2) + half + pad
    bz0, bz1 = min(z1, z2) - half - pad, max(z1, z2) + half + pad
    i0, i1 = int((bx0 + H) / CS), int((bx1 + H) / CS) + 1
    j0, j1 = int((H - bz1) / CS), int((H - bz0) / CS) + 1
    I, J = np.meshgrid(np.arange(i0, i1), np.arange(j0, j1))
    X = (I + 0.5) * CS - H; Z = H - (J + 0.5) * CS
    a = (X - x1) * ux + (Z - z1) * uz
    b = -(X - x1) * uz + (Z - z1) * ux
    t = np.clip(a / L, 0, 1)
    target = e1 + (e2 - e1) * t
    da = np.maximum(np.maximum(-a, a - L), 0)
    db = np.maximum(np.abs(b) - half, 0)
    dist = np.hypot(da, db)
    w = np.clip(1 - dist / pad, 0, 1)
    w = w * w * (3 - 2 * w)
    h[j0:j1, i0:i1] = h[j0:j1, i0:i1] * (1 - w) + target * w
np.save(os.path.join(IS, 'h6144_pist.npy'), h)
v = np.clip(np.round((h + 50) * 20), 0, 65535).astype(np.uint16)
gz = gzip.compress(v.tobytes(), 6)
log('yukseklik gzip', len(gz) / 1e6, 'MB')
paket.pack('yukseklik', [('h', gz)], {'n': int(N), 'kod': 'uint16 gzip, h = v*0.05-50, satir 0 kuzey'})

# ---------------- buildings ----------------
cls = np.load(os.path.join(IS, 'sinif10.npy'), mmap_mode='r')
NT = 64
TS = 2 * H / NT
bins = [[] for _ in range(NT * NT)]
nb = 0
lv_default = {'house': 2, 'detached': 2, 'residential': 3, 'apartments': 5, 'commercial': 3, 'retail': 2, 'industrial': 2, 'warehouse': 2,
              'school': 3, 'hospital': 5, 'church': 2, 'mosque': 2, 'hangar': 3, 'garage': 1, 'shed': 1, 'roof': 1, 'yes': 0}
rng = np.random.default_rng(3)
for e in ways.values():
    t = e.get('tags', {})
    if 'building' not in t:
        continue
    pts = e['geometry']
    if len(pts) < 4:
        continue
    P = np.array([gp(p) for p in pts[:-1]], np.float64)
    if len(P) < 3 or len(P) > 60:
        continue
    c = P.mean(0)
    if abs(c[0]) > H - 50 or abs(c[1]) > H - 50:
        continue
    rel = P - c
    if np.abs(rel).max() > 300:
        continue
    area = 0.5 * abs(np.dot(rel[:, 0], np.roll(rel[:, 1], 1)) - np.dot(rel[:, 1], np.roll(rel[:, 0], 1)))
    if area < 12:
        continue
    hgt = None
    try:
        if 'height' in t:
            hgt = float(str(t['height']).split()[0].replace('m', '').replace(',', '.'))
        elif 'building:levels' in t:
            hgt = float(str(t['building:levels']).split(';')[0]) * 3.1 + 0.8
    except ValueError:
        hgt = None
    typ = t.get('building', 'yes')
    if hgt is None:
        lv = lv_default.get(typ, 0)
        if lv == 0:
            # urban density decides: count built-up cover around
            i = int((c[0] + H) / 10); j = int((H - c[1]) / 10)
            blk = np.asarray(cls[max(j - 15, 0):j + 15, max(i - 15, 0):i + 15])
            dens = float((blk == 50).mean()) if blk.size else 0
            lv = 1 + int(rng.integers(0, 2)) + int(dens * 5 + rng.random() * dens * 3)
            if area > 1500:
                lv = max(lv, 2)
        hgt = lv * 3.0 + 0.6 + rng.random() * 0.8
    hgt = float(min(max(hgt, 2.5), 120))
    roof = 1 if (typ in ('house', 'detached', 'church', 'mosque') or (hgt < 7.5 and area < 220 and rng.random() < 0.55)) else 0
    ti, tj = int((c[0] + H) / TS), int((H - c[1]) / TS)
    if not (0 <= ti < NT and 0 <= tj < NT):
        continue
    q = np.round(rel * 4).astype(np.int16)
    bins[tj * NT + ti].append((float(c[0]), float(c[1]), hgt, roof, q))
    nb += 1
log('bina', nb)
idx = np.zeros(NT * NT * 2, np.uint32)
buf = bytearray()
for k in range(NT * NT):
    idx[k * 2] = len(buf); idx[k * 2 + 1] = len(bins[k])
    for (cx, cz, hg, rf, q) in bins[k]:
        buf += struct.pack('<ffHBB', cx, cz, int(hg * 10), rf, len(q))
        buf += q.tobytes()
bina = idx.tobytes() + bytes(buf)
log('bina bayt', len(bina) / 1e6, 'MB')

# ---------------- street lights along roads ----------------
kind = {'motorway': (0, 48), 'trunk': (0, 45), 'primary': (1, 38), 'secondary': (1, 38), 'tertiary': (1, 36), 'unclassified': (2, 50),
        'residential': (2, 30), 'living_street': (2, 30), 'motorway_link': (0, 45), 'trunk_link': (0, 45), 'primary_link': (1, 38),
        'secondary_link': (1, 38), 'tertiary_link': (1, 36), 'service': (2, 40)}
lb = [[] for _ in range(NT * NT)]
nl = 0
for e in ways.values():
    t = e.get('tags', {})
    hw = t.get('highway')
    if hw not in kind:
        continue
    k, step = kind[hw]
    pts = [gp(p) for p in e['geometry']]
    acc = rng.random() * step
    for a, b in zip(pts[:-1], pts[1:]):
        L = math.hypot(b[0] - a[0], b[1] - a[1])
        s = acc
        while s < L:
            x = a[0] + (b[0] - a[0]) * s / L; z = a[1] + (b[1] - a[1]) * s / L
            ti, tj = int((x + H) / TS), int((H - z) / TS)
            if 0 <= ti < NT and 0 <= tj < NT:
                # lit only where there is some settlement (rural roads stay dark)
                i = int((x + H) / 10); j = int((H - z) / 10)
                if k == 0 or cls[min(j, 16383), min(i, 16383)] == 50 or rng.random() < 0.08:
                    lb[tj * NT + ti].append((x - (-H + ti * TS), (H - tj * TS) - z, k))
                    nl += 1
            s += step
        acc = s - L
log('lamba', nl)
idx2 = np.zeros(NT * NT * 2, np.uint32)
buf2 = bytearray()
for k in range(NT * NT):
    idx2[k * 2] = len(buf2) // 5; idx2[k * 2 + 1] = len(lb[k])
    for (dx, dz, kk) in lb[k]:
        buf2 += struct.pack('<HHB', int(dx * 25) & 0xFFFF, int(dz * 25) & 0xFFFF, kk)
lamba = idx2.tobytes() + bytes(buf2)
meta = {'meydanlar': aerodromes, 'pistler': runways, 'taksi': taxi, 'apron': aprons, 'NT': NT}
paket.pack('dunya', [('bina', bina), ('lamba', lamba)], meta)
log('BITTI')
