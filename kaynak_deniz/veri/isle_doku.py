"""CC0 ambientCG textures -> 512 px detail layers (albedo RGB + mean-luminance alpha, GL normal maps), WebP."""
import os, sys, io
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(__file__))
import paket

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
D = os.path.join(ROOT, '_ham', 'doku')
LAYERS = ['Grass004', 'Ground037', 'Ground054', 'Ground033', 'Rock030', 'Concrete034', 'Ground027', 'RoofingTiles012A', 'Asphalt026C', 'Plaster001']
S = 512
ents = []
for i, n in enumerate(LAYERS):
    c = Image.open(os.path.join(D, n, n + '_2K-JPG_Color.jpg')).convert('RGB').resize((S, S), Image.LANCZOS)
    a = np.asarray(c).astype(np.float32)
    lum = (a @ np.array([0.2126, 0.7152, 0.0722])).mean()
    rgba = np.concatenate([a, np.full((S, S, 1), lum)], -1).clip(0, 255).astype(np.uint8)
    bio = io.BytesIO(); Image.fromarray(rgba, 'RGBA').save(bio, 'WEBP', quality=88, exact=True, method=5)
    ents.append(('a%d' % i, bio.getvalue()))
    nm = Image.open(os.path.join(D, n, n + '_2K-JPG_NormalGL.jpg')).convert('RGB').resize((S, S), Image.LANCZOS)
    bio = io.BytesIO(); nm.save(bio, 'WEBP', quality=90, method=5)
    ents.append(('n%d' % i, bio.getvalue()))
    print(n, round(float(lum), 1))
files, size = paket.pack('doku', ents, {'n': len(LAYERS), 'S': S, 'katman': LAYERS})
print(files, size / 1e6, 'MB')
