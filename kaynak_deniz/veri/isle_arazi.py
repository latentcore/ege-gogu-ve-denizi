"""Heights (6144^2, 26.67 m) + land cover (16384^2 classes at 10 m, 4096^2 fractions at 40 m) in game space."""
import os, sys, time
import numpy as np
from scipy import ndimage
sys.path.insert(0, os.path.dirname(__file__))
import geo, tiff

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
HAM = os.path.join(ROOT, '_ham')
IS = os.path.join(ROOT, '_is')
os.makedirs(IS, exist_ok=True)
t0 = time.time()


def log(*a):
    print('[%6.1fs]' % (time.time() - t0), *a, flush=True)


# ---------- DEM mosaic lat 37..39, lon 25..28 ----------
dem = np.zeros((7200, 10800), np.float32)
for la in (37, 38):
    for lo in (25, 26, 27):
        n = 'Copernicus_DSM_COG_10_N%02d_00_E%03d_00_DEM' % (la, lo)
        t = tiff.Tiff(os.path.join(HAM, 'dem', n + '.tif'))
        a = t.read_window(0, 0, 0, 3600, 3600)
        r0 = (39 - (la + 1)) * 3600
        c0 = (lo - 25) * 3600
        dem[r0:r0 + 3600, c0:c0 + 3600] = a
log('dem mozaik', dem.min(), dem.max())
DLAT0, DLON0, DST = 39.0, 25.0, 1.0 / 3600

# ---------- WorldCover window ----------
WLAT1, WLAT0, WLON0, WLON1 = 38.95, 37.5, 25.7, 27.7
WS = 1.0 / 12000
rows = int(round((39.0 - WLAT1) / WS)), int(round((39.0 - WLAT0) / WS))
wc = np.zeros((rows[1] - rows[0], int(round((WLON1 - WLON0) / WS))), np.uint8)
ta = tiff.Tiff(os.path.join(HAM, 'wc', 'ESA_WorldCover_10m_2021_v200_N36E024_Map.tif'))
tb = tiff.Tiff(os.path.join(HAM, 'wc', 'ESA_WorldCover_10m_2021_v200_N36E027_Map.tif'))
ca0 = int(round((WLON0 - 24) / WS))
na = 36000 - ca0
wc[:, :na] = ta.read_window(0, ca0, rows[0], 36000, rows[1])
wc[:, na:] = tb.read_window(0, 0, rows[0], wc.shape[1] - na, rows[1])
log('worldcover', wc.shape, np.bincount(wc.ravel(), minlength=101)[[0, 10, 20, 30, 40, 50, 60, 80, 90]])

# ---------- class map 16384^2 (10 m) in game space ----------
N10 = 16384
cls = np.zeros((N10, N10), np.uint8)
xs = geo.grid_centres(N10)
for r0 in range(0, N10, 512):
    zc = geo.grid_centres(N10)[::-1][r0:r0 + 512]   # row 0 = north
    X, Z = np.meshgrid(xs, zc)
    lat, lon = geo.game_to_ll(X, Z)
    ri = ((39.0 - lat) / WS - rows[0]).astype(np.int64)
    ci = ((lon - WLON0) / WS).astype(np.int64)
    ok = (ri >= 0) & (ri < wc.shape[0]) & (ci >= 0) & (ci < wc.shape[1])
    v = np.zeros(ri.shape, np.uint8)
    v[ok] = wc[ri[ok], ci[ok]]
    cls[r0:r0 + 512] = v
del wc
np.save(os.path.join(IS, 'sinif10.npy'), cls)
log('sinif10', np.bincount(cls.ravel(), minlength=101)[[0, 10, 20, 30, 40, 50, 60, 80, 90]])

# fractions at 40 m (4x4 blocks)
def frac(mask):
    m = mask.reshape(4096, 4, 4096, 4).mean(axis=(1, 3))
    return m


water10 = (cls == 80) | (cls == 0)
fr_tree = frac(cls == 10)
fr_green = frac((cls == 30) | (cls == 40) | (cls == 90))
fr_built = frac(cls == 50)
fr_bare = frac((cls == 20) | (cls == 60) | (cls == 100))
fr_water = frac(water10)
ortu = np.stack([fr_tree, fr_green, fr_built, fr_bare], -1)
ortu8 = np.clip(ortu * 255 + 0.5, 0, 255).astype(np.uint8)
np.save(os.path.join(IS, 'ortu40.npy'), ortu8)
np.save(os.path.join(IS, 'su40.npy'), np.clip(fr_water * 255 + .5, 0, 255).astype(np.uint8))
log('ortu40 tamam')

# ---------- heights 6144^2 ----------
NH = 6144
h = np.zeros((NH, NH), np.float32)
xs = geo.grid_centres(NH)
zs = geo.grid_centres(NH)[::-1]
for r0 in range(0, NH, 512):
    X, Z = np.meshgrid(xs, zs[r0:r0 + 512])
    lat, lon = geo.game_to_ll(X, Z)
    fy = (DLAT0 - lat) / DST
    fx = (lon - DLON0) / DST
    v, ok = geo.bilinear(dem, fx, fy, 0.0)
    h[r0:r0 + 512] = v
del dem
log('yukseklik orneklendi', h.min(), h.max())

# water mask at height res (from 10 m classes, 8/3 ratio -> sample via zoom of 40 m water fraction)
wf = ndimage.zoom(fr_water.astype(np.float32), NH / 4096, order=1)
sea = (wf > 0.5) & (h < 4.0)
# keep only the sea connected to the outer boundary (lakes stay as land/water at own level)
lab, nl = ndimage.label(sea)
edge = np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))
edge = edge[edge > 0]
sea = np.isin(lab, edge)
# big sea components touching boundary + any component larger than 30 km^2 (gulf parts)
sizes = ndimage.sum(np.ones_like(lab, np.float32), lab, index=np.arange(1, nl + 1))
big = np.where(sizes * (26.667 ** 2) > 30e6)[0] + 1
sea |= np.isin(lab, big)
log('deniz orani', sea.mean())

# remove canopy / buildings from the DSM on land
tr = ndimage.zoom(fr_tree.astype(np.float32), NH / 4096, order=1)
bu = ndimage.zoom(fr_built.astype(np.float32), NH / 4096, order=1)
tr = ndimage.gaussian_filter(tr, 2.0)
bu = ndimage.gaussian_filter(bu, 2.0)
opened = ndimage.grey_opening(h, size=(5, 5))
opened = ndimage.gaussian_filter(opened, 1.2)
hl = h - 7.0 * tr
hl = hl * (1 - np.clip(bu * 1.6, 0, 1)) + np.minimum(opened, hl) * np.clip(bu * 1.6, 0, 1)
hl = ndimage.gaussian_filter(hl, 0.6)
land = ~sea
hl[land] = np.maximum(hl[land], 0.4)

# bathymetry from distance to coast
dist = ndimage.distance_transform_edt(sea) * 26.667
rng = np.random.default_rng(7)
noise = ndimage.gaussian_filter(rng.standard_normal((NH // 8, NH // 8)).astype(np.float32), 3)
noise = ndimage.zoom(noise / (noise.std() + 1e-6), 8, order=1)
depth = 0.6 + np.sqrt(dist) * 0.55 + dist * 0.012
depth = depth * (1 + 0.25 * noise)
depth = np.clip(depth, 0.5, 120)
hl[sea] = -depth[sea]
np.save(os.path.join(IS, 'h6144.npy'), hl.astype(np.float32))
np.save(os.path.join(IS, 'deniz6144.npy'), sea)
log('yukseklik tamam', float(hl.min()), float(hl.max()))

# previews
from PIL import Image
p = hl[::6, ::6]
img = np.zeros(p.shape + (3,), np.uint8)
lm = p > 0
img[..., 0] = np.where(lm, np.clip(60 + p * 0.15, 0, 255), 10)
img[..., 1] = np.where(lm, np.clip(90 + p * 0.1, 0, 255), np.clip(80 - (-p) * 1.0, 20, 255))
img[..., 2] = np.where(lm, 50, np.clip(160 - (-p) * 1.0, 60, 255))
Image.fromarray(img).save(os.path.join(IS, 'onizleme_yukseklik.png'))
o = ortu8[::4, ::4].astype(np.float32) / 255
c = np.zeros(o.shape[:2] + (3,), np.float32)
c += o[..., 0:1] * np.array([20, 90, 30]) + o[..., 1:2] * np.array([150, 190, 80]) + o[..., 2:3] * np.array([230, 60, 60]) + o[..., 3:4] * np.array([190, 170, 120])
Image.fromarray(np.clip(c, 0, 255).astype(np.uint8)).save(os.path.join(IS, 'onizleme_ortu.png'))
log('BITTI')
