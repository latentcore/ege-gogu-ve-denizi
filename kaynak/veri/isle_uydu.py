"""Sentinel-2 true colour -> game-space albedo pyramid (L0 10 m tiles, L1 20 m, L2 40 m, overview 80 m).
Reads only the COG internal tiles we need (HTTP range), caches raw bytes in _ham/s2, cap 1.5 GB."""
import os, sys, io, json, time, collections
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(__file__))
import geo, tiff, paket

Image.MAX_IMAGE_PIXELS = None
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
HAM = os.path.join(ROOT, '_ham')
IS = os.path.join(ROOT, '_is')
CAP = 1_500_000_000
t0 = time.time()


def log(*a):
    print('[%6.1fs]' % (time.time() - t0), *a, flush=True)


sel = json.load(open(os.path.join(HAM, 's2sec.json')))
G = []
for k in sorted(sel):
    T = tiff.Tiff(sel[k])
    x0, y0, dx, dy = T.geo()
    dd = os.path.join(HAM, 's2', k)
    os.makedirs(dd, exist_ok=True)
    G.append({'id': k, 't': T, 'x0': x0, 'y0': y0, 'disk': dd, 'cache': collections.OrderedDict()})
    log('granul', k, x0, y0, [d.w for d in T.ifds])


def fetched():
    tot = 0
    for g in G:
        for f in os.listdir(g['disk']):
            tot += os.path.getsize(os.path.join(g['disk'], f))
    return tot


def sample(g, level, E, N):
    """bilinear sample granule g at UTM points -> (rgb float32 [...,3], weight [...])"""
    T = g['t']
    d = T.ifds[level]
    res = 10.0 * T.ifds[0].w / d.w
    fx = (E - g['x0']) / res
    fy = (g['y0'] - N) / res
    W, H = d.w, d.h
    inside = (fx > 1) & (fy > 1) & (fx < W - 2) & (fy < H - 2)
    out = np.zeros(E.shape + (3,), np.float32)
    wgt = np.zeros(E.shape, np.float32)
    if not inside.any():
        return out, wgt
    xi0 = int(np.floor(fx[inside].min() - 1)); xi1 = int(np.ceil(fx[inside].max() + 2))
    yi0 = int(np.floor(fy[inside].min() - 1)); yi1 = int(np.ceil(fy[inside].max() + 2))
    xi0 = max(xi0, 0); yi0 = max(yi0, 0); xi1 = min(xi1, W); yi1 = min(yi1, H)
    win = np.zeros((yi1 - yi0, xi1 - xi0, 3), np.uint8)
    for ty in range(yi0 // d.th, (yi1 - 1) // d.th + 1):
        for tx in range(xi0 // d.tw, (xi1 - 1) // d.tw + 1):
            t = T.get_tile(level, tx, ty, g['disk'], g['cache'], 360)
            if t is None:
                continue
            px0, py0 = tx * d.tw, ty * d.th
            sx0, sy0 = max(xi0, px0), max(yi0, py0)
            sx1, sy1 = min(xi1, px0 + d.tw), min(yi1, py0 + d.th)
            win[sy0 - yi0:sy1 - yi0, sx0 - xi0:sx1 - xi0] = t[sy0 - py0:sy1 - py0, sx0 - px0:sx1 - px0]
    valid = (win.max(axis=2) > 0).astype(np.float32)
    rgb, _ = geo.bilinear(win, fx - xi0, fy - yi0, 0.0)
    vm, _ = geo.bilinear(valid, fx - xi0, fy - yi0, 0.0)
    edge = np.minimum(np.minimum(fx, fy), np.minimum(W - fx, H - fy)) * res
    ramp = np.clip((edge - 200.0) / 2500.0, 0, 1)
    w = np.where(inside & (vm > 0.999), ramp, 0.0).astype(np.float32)
    rgb = np.where(vm[..., None] > 1e-3, rgb / np.maximum(vm[..., None], 1e-3), 0)
    return rgb.astype(np.float32), w


def utm_of(x, z):
    lat, lon = geo.game_to_ll(x, z)
    return geo.ll_to_utm(lat, lon, 35)


# ---------- overview (80 m) and colour gains ----------
NO = 2048
xs = geo.grid_centres(NO)
zs = geo.grid_centres(NO)[::-1]
X, Z = np.meshgrid(xs, zs)
E, Nn = utm_of(X, Z)
cls = np.load(os.path.join(IS, 'sinif10.npy'), mmap_mode='r')
land_o = ~np.isin(np.asarray(cls[4::8, 4::8]), (0, 80))
S = []
for g in G:
    rgb, w = sample(g, 3, E, Nn)
    S.append((rgb, w))
    log('genel bakis', g['id'], float(w.mean()))
n = len(G)
ref = [g['id'] for g in G].index('35SMC')
rows, rhs = [], []
for i in range(n):
    for j in range(i + 1, n):
        m = (S[i][1] > 0.3) & (S[j][1] > 0.3) & land_o
        if m.sum() < 400:
            continue
        mi = S[i][0][m].mean(0) + 1
        mj = S[j][0][m].mean(0) + 1
        r = np.zeros(n); r[i] = 1; r[j] = -1
        rows.append(r); rhs.append(np.log(mj / mi))
        log('ortusme', G[i]['id'], G[j]['id'], int(m.sum()), np.round(mj / mi, 3))
r = np.zeros(n); r[ref] = 1
rows.append(r * 100); rhs.append(np.zeros(3))
A = np.array(rows); B = np.array(rhs)
lg, *_ = np.linalg.lstsq(A, B, rcond=None)
gains = np.clip(np.exp(lg), 0.7, 1.45)
for g, k in zip(G, gains):
    g['gain'] = k.astype(np.float32)
    log('kazanc', g['id'], np.round(k, 3))


def blend(parts):
    acc = 0
    wsum = 0
    for (rgb, w), g in parts:
        acc = acc + rgb * g['gain'] * w[..., None]
        wsum = wsum + w
    out = acc / np.maximum(wsum, 1e-6)[..., None]
    return out, wsum


ov, ovw = blend(list(zip(S, G)))
# fill gaps (no granule) with mean sea colour
ov[ovw < 1e-3] = np.array([18, 38, 58], np.float32)
ov8 = np.clip(ov + 0.5, 0, 255).astype(np.uint8)
Image.fromarray(ov8).save(os.path.join(IS, 'uydu_genel.png'))
log('genel bakis tamam')

# ---------- L0 tiles ----------
NT = 64
land10 = ~np.isin(np.asarray(cls), (0, 80))
lt = land10.reshape(NT, 256, NT, 256).any(axis=(1, 3))
from scipy import ndimage
need = ndimage.binary_dilation(lt, iterations=1)
log('L0 karo', int(need.sum()))
mosaic = np.asarray(Image.fromarray(ov8).resize((16384, 16384), Image.BILINEAR)).copy()
done = 0
capped = False
for ty in range(NT):
    for tx in range(NT):
        if not need[ty, tx] or capped:
            continue
        xs = geo.grid_centres(16384)[tx * 256:(tx + 1) * 256]
        zs = geo.grid_centres(16384)[::-1][ty * 256:(ty + 1) * 256]
        X, Z = np.meshgrid(xs, zs)
        E, Nn = utm_of(X, Z)
        parts = []
        if done % 20 == 0 and fetched() > CAP:
            capped = True
            log('INDIRME SINIRI: kalan karolar genel bakistan')
            break
        try:
            for g in G:
                rgb, w = sample(g, 0, E, Nn)
                if w.max() > 0:
                    parts.append(((rgb, w), g))
        except RuntimeError:
            capped = True
            log('INDIRME SINIRI: kalan karolar genel bakistan')
            break
        if not parts:
            continue
        out, ws = blend(parts)
        base = mosaic[ty * 256:(ty + 1) * 256, tx * 256:(tx + 1) * 256].astype(np.float32)
        a = np.clip(ws, 0, 1)[..., None]
        mosaic[ty * 256:(ty + 1) * 256, tx * 256:(tx + 1) * 256] = np.clip(out * a + base * (1 - a) + 0.5, 0, 255).astype(np.uint8)
        done += 1
        if done % 50 == 0:
            log('L0', done, 'indirilen MB', round(fetched() / 1e6, 1))
log('L0 bitti', done, 'indirilen MB', round(fetched() / 1e6, 1))
np.save(os.path.join(IS, 'uydu16384.npy'), mosaic)
np.save(os.path.join(IS, 'uydu_l0_var.npy'), need)
Image.fromarray(mosaic[::8, ::8]).save(os.path.join(IS, 'onizleme_uydu.png'))
log('BITTI')
