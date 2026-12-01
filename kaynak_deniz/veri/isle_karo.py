"""Albedo pyramid tiles (L0 10 m, L1 20 m, L2 40 m: 256 px + 4 px border, WebP) + 2048 overview + land cover pack."""
import os, sys, io, time
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(__file__))
import paket

Image.MAX_IMAGE_PIXELS = None
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
IS = os.path.join(ROOT, '_is')
B = 4
Q = 80
t0 = time.time()


def log(*a):
    print('[%6.1fs]' % (time.time() - t0), *a, flush=True)


mos = np.load(os.path.join(IS, 'uydu16384.npy'))
cls = np.load(os.path.join(IS, 'sinif10.npy'), mmap_mode='r')
# land without imagery (north of the Sentinel rows): colour from the land-cover class
gap = (np.abs(mos[..., 0].astype(np.int16) - 18) < 3) & (np.abs(mos[..., 1].astype(np.int16) - 38) < 3) & (np.abs(mos[..., 2].astype(np.int16) - 58) < 3)
rows = np.where(gap.any(axis=1))[0]
pal = np.zeros((256, 3), np.uint8)
pal[:] = (96, 92, 70)
pal[10] = (52, 66, 40); pal[20] = (110, 100, 74); pal[30] = (120, 118, 80); pal[40] = (138, 124, 90)
pal[50] = (150, 142, 132); pal[60] = (160, 148, 120); pal[80] = (18, 38, 58); pal[90] = (70, 84, 60); pal[0] = (18, 38, 58)
if len(rows):
    r0, r1 = rows.min(), rows.max() + 1
    for a in range(r0, r1, 1024):
        b = min(a + 1024, r1)
        g = gap[a:b]
        c = np.asarray(cls[a:b])
        col = pal[c]
        rng = np.random.default_rng(a)
        nse = (rng.standard_normal(col.shape[:2]) * 6).astype(np.int16)[..., None]
        fill = np.clip(col.astype(np.int16) + nse, 0, 255).astype(np.uint8)
        blk = mos[a:b]
        blk[g] = fill[g]
    log('bosluk dolduruldu', r0, r1)


def tiles(img, level_n, need):
    """yield (tx, ty, webp bytes) for 256 px tiles with a 4 px border"""
    H = img.shape[0]
    pad = np.pad(img, ((B, B), (B, B), (0, 0)), mode='edge')
    out = []
    for ty in range(level_n):
        for tx in range(level_n):
            if not need[ty, tx]:
                continue
            t = pad[ty * 256:ty * 256 + 256 + 2 * B, tx * 256:tx * 256 + 256 + 2 * B]
            bio = io.BytesIO()
            Image.fromarray(t).save(bio, 'WEBP', quality=Q, method=4)
            out.append(('%d_%d' % (tx, ty), bio.getvalue()))
    return out


need0 = np.load(os.path.join(IS, 'uydu_l0_var.npy'))
e0 = tiles(mos, 64, need0)
log('L0', len(e0), sum(len(b) for _, b in e0) / 1e6, 'MB')
paket.pack('uydu0', e0, {'n': 64, 'tile': 256, 'border': B, 'mpp': 10})

l1 = np.asarray(Image.fromarray(mos).resize((8192, 8192), Image.BOX))
need1 = need0.reshape(32, 2, 32, 2).any(axis=(1, 3))
e1 = tiles(l1, 32, need1)
l2 = np.asarray(Image.fromarray(l1).resize((4096, 4096), Image.BOX))
need2 = need1.reshape(16, 2, 16, 2).any(axis=(1, 3))
e2 = tiles(l2, 16, need2)
ov = Image.fromarray(l2).resize((2048, 2048), Image.BOX)
bio = io.BytesIO(); ov.save(bio, 'WEBP', quality=88, method=5)
ov.save(os.path.join(IS, 'genel2048.png'))
ents = [('1_' + k, v) for k, v in e1] + [('2_' + k, v) for k, v in e2] + [('genel', bio.getvalue())]
log('L1', len(e1), 'L2', len(e2), sum(len(b) for _, b in ents) / 1e6, 'MB')
paket.pack('uydu12', ents, {'n1': 32, 'n2': 16, 'tile': 256, 'border': B})

# land cover fractions (lossless webp)
o = np.load(os.path.join(IS, 'ortu40.npy'))
bio = io.BytesIO(); Image.fromarray(o, 'RGBA').save(bio, 'WEBP', lossless=True, exact=True, quality=60, method=4)
paket.pack('ortu', [('ortu', bio.getvalue())], {'n': 4096, 'mpp': 40, 'kanal': 'R agac, G yesil/tarla, B yapi, A cali/ciplak'})
log('ortu', len(bio.getvalue()) / 1e6, 'MB')
log('BITTI')
