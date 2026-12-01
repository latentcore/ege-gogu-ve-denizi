"""Kalyon parkurlarini gercek Ege yukseklik haritasinda sinar: her samandira derin suda mi (<= -7 m),
iki samandira arasindaki duz rota karaya ya da sigliga degiyor mu (rota boyunca en yuksek nokta <= -3 m).
python -I kurs_sec.py kurslar.json"""
import math, json, sys
import os
import numpy as np

H = np.load(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '_is', 'h6144_pist.npy'), mmap_mode='r')  # isle_osm.py ara çıktısı
HALF, N = 81920.0, 6144
CS = 2 * HALF / N
R, LAT0, LON0 = 6371000.0, 38.225, 26.7
D = math.pi / 180


def ll2oyun(lat, lon):
    return ((lon - LON0) * R * D * math.cos(lat * D), (lat - LAT0) * R * D)


def h_at(x, z):
    fx = (x + HALF) / CS - 0.5
    fz = (HALF - z) / CS - 0.5
    i, j = int(math.floor(fx)), int(math.floor(fz))
    tx, tz = fx - i, fz - j
    i = min(max(i, 0), N - 2); j = min(max(j, 0), N - 2)
    a, b, c, d = H[j, i], H[j, i + 1], H[j + 1, i], H[j + 1, i + 1]
    return float(max((a * (1 - tx) + b * tx) * (1 - tz) + (c * (1 - tx) + d * tx) * tz, -50.0))


def rota(p, q, adim=15.0):
    L = math.hypot(q[0] - p[0], q[1] - p[1])
    n = max(2, int(L / adim))
    return max(h_at(p[0] + (q[0] - p[0]) * k / n, p[1] + (q[1] - p[1]) * k / n) for k in range(n + 1)), L


def sina(ad, bas, isaretler):
    pts = [ll2oyun(*bas)] + [ll2oyun(*m) for m in isaretler]
    ok = True
    print('==', ad)
    for k, p in enumerate(pts):
        hh = h_at(*p)
        bad = (hh > -7)
        ok &= not bad
        print('  %s %-2d (%9.1f, %9.1f) derinlik %6.1f %s' % ('BAS' if k == 0 else 'SAM', k, p[0], p[1], hh, 'SIG!' if bad else ''))
    toplam = 0
    for k in range(len(pts) - 1):
        mx, L = rota(pts[k], pts[k + 1])
        toplam += L
        bad = mx > -3
        ok &= not bad
        print('    ayak %d-%d  %6.0f m  rota en yuksek %6.1f %s' % (k, k + 1, L, mx, 'KARA!' if bad else ''))
    print('  toplam %.1f km  %s' % (toplam / 1000, 'TAMAM' if ok else 'SORUNLU'))
    return ok


if __name__ == '__main__':
    for k in json.loads(open(sys.argv[1], encoding='utf-8-sig').read()):
        sina(k['ad'], k['bas'], k['isaret'])
