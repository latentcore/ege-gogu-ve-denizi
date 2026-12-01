"""Pack binary entries into file://-friendly JS data files.
Each pack 'name' -> veri/<name>_k.js (k = 0..parts-1). Index (key -> [offset, length]) lives in part 0.
Runtime: EGE_VERI_P(name, k, parts, indexOrNull, base64)."""
import base64, json, os

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
VERI = os.path.join(ROOT, 'veri')
os.makedirs(VERI, exist_ok=True)
PART = 6 * 1024 * 1024  # raw bytes per part (~8 MB base64)


def pack(name, entries, meta=None):
    blob = bytearray()
    index = {}
    for k, b in entries:
        index[k] = [len(blob), len(b)]
        blob += b
    parts = max(1, (len(blob) + PART - 1) // PART)
    # remove old parts of this pack
    for f in os.listdir(VERI):
        if f.startswith(name + '_') and f.endswith('.js') and f[len(name) + 1:-3].isdigit():
            os.remove(os.path.join(VERI, f))
    files = []
    for p in range(parts):
        chunk = bytes(blob[p * PART:(p + 1) * PART])
        idx = json.dumps({'index': index, 'meta': meta or {}, 'size': len(blob)}, separators=(',', ':')) if p == 0 else 'null'
        s = 'EGE_VERI_P(%s,%d,%d,%s,"%s");\n' % (json.dumps(name), p, parts, idx, base64.b64encode(chunk).decode('ascii'))
        fn = os.path.join(VERI, '%s_%d.js' % (name, p))
        open(fn + '.tmp', 'w', encoding='ascii', newline='\n').write(s)
        os.replace(fn + '.tmp', fn)
        files.append('%s_%d.js' % (name, p))
    return files, len(blob)
