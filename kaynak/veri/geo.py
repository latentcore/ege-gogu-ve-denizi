"""Ege Gogu geodesy: game grid <-> lat/lon <-> UTM.  Game: x east, z north (metres)."""
import numpy as np

R = 6371000.0
LAT0, LON0 = 38.225, 26.7
HALF = 81920.0          # square world: x,z in [-HALF, HALF]
D2R = np.pi / 180.0


def game_to_ll(x, z):
    lat = LAT0 + z / (R * D2R)
    lon = LON0 + x / (R * D2R * np.cos(lat * D2R))
    return lat, lon


def ll_to_game(lat, lon):
    z = (lat - LAT0) * R * D2R
    x = (lon - LON0) * R * D2R * np.cos(lat * D2R)
    return x, z


def grid_centres(n, x0=-HALF, x1=HALF):
    """pixel-centre coordinates of an n-wide grid spanning [x0,x1]."""
    s = (x1 - x0) / n
    return x0 + (np.arange(n) + 0.5) * s


# WGS84 transverse Mercator (Krüger series), as used by UTM
_a = 6378137.0
_f = 1 / 298.257223563
_n = _f / (2 - _f)
_A = _a / (1 + _n) * (1 + _n ** 2 / 4 + _n ** 4 / 64)
_al = [_n / 2 - 2 * _n ** 2 / 3 + 5 * _n ** 3 / 16, 13 * _n ** 2 / 48 - 3 * _n ** 3 / 5, 61 * _n ** 3 / 240]
_e = np.sqrt(_f * (2 - _f))


def ll_to_utm(lat, lon, zone):
    lon0 = (zone - 1) * 6 - 180 + 3
    phi = np.asarray(lat, np.float64) * D2R
    lam = (np.asarray(lon, np.float64) - lon0) * D2R
    t = np.sinh(np.arctanh(np.sin(phi)) - 2 * np.sqrt(_n) / (1 + _n) * np.arctanh(2 * np.sqrt(_n) / (1 + _n) * np.sin(phi)))
    xi = np.arctan2(t, np.cos(lam))
    eta = np.arctanh(np.sin(lam) / np.sqrt(1 + t * t))
    E = eta.copy()
    N = xi.copy()
    for j, a in enumerate(_al, 1):
        E = E + a * np.cos(2 * j * xi) * np.sinh(2 * j * eta)
        N = N + a * np.sin(2 * j * xi) * np.cosh(2 * j * eta)
    k0 = 0.9996
    return 500000.0 + k0 * _A * E, k0 * _A * N


def bilinear(img, fx, fy, fill=0.0):
    """Sample img (H,W[,C]) at fractional pixel coords (pixel centres at integer+0.5 -> use fx-0.5)."""
    H, W = img.shape[:2]
    x = fx - 0.5
    y = fy - 0.5
    x0 = np.floor(x).astype(np.int64)
    y0 = np.floor(y).astype(np.int64)
    tx = (x - x0).astype(np.float32)
    ty = (y - y0).astype(np.float32)
    inside = (x0 >= 0) & (y0 >= 0) & (x0 < W - 1) & (y0 < H - 1)
    x0c = np.clip(x0, 0, W - 2)
    y0c = np.clip(y0, 0, H - 2)
    a = img[y0c, x0c].astype(np.float32)
    b = img[y0c, x0c + 1].astype(np.float32)
    c = img[y0c + 1, x0c].astype(np.float32)
    d = img[y0c + 1, x0c + 1].astype(np.float32)
    if img.ndim == 3:
        tx = tx[..., None]
        ty = ty[..., None]
    v = (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty
    if img.ndim == 3:
        v[~inside] = fill
    else:
        v = np.where(inside, v, fill)
    return v, inside
