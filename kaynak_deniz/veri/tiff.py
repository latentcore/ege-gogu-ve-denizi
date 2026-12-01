"""Minimal tiled/striped GeoTIFF reader (local file or HTTP range).
Supports: classic TIFF + BigTIFF, tiles and strips, compression 1/5(LZW)/8(deflate)/7(JPEG)/50000? no,
predictor 1/2/3, uint8/int16/uint16/float32, chunky planar. Written for Ege Gogu data prep.
"""
import struct, zlib, io, urllib.request
import numpy as np

TYPES = {1: ('B', 1), 2: ('s', 1), 3: ('H', 2), 4: ('I', 4), 5: ('II', 8), 6: ('b', 1), 7: ('B', 1),
         8: ('h', 2), 9: ('i', 4), 10: ('ii', 8), 11: ('f', 4), 12: ('d', 8), 16: ('Q', 8), 17: ('q', 8), 18: ('Q', 8)}


class Src:
    def __init__(self, path):
        self.path = path
        self.remote = path.startswith('http')
        self.fh = None if self.remote else open(path, 'rb')
        self.fetched = 0

    def read(self, off, n):
        if n <= 0:
            return b''
        if not self.remote:
            self.fh.seek(off)
            return self.fh.read(n)
        for attempt in range(5):
            try:
                req = urllib.request.Request(self.path, headers={'Range': 'bytes=%d-%d' % (off, off + n - 1)})
                with urllib.request.urlopen(req, timeout=60) as r:
                    b = r.read()
                self.fetched += len(b)
                return b
            except Exception:
                if attempt == 4:
                    raise
        return b''


def lzw_decode(data):
    # TIFF LZW (MSB first, early change)
    out = bytearray()
    tab = [bytes([i]) for i in range(256)] + [b'', b'']
    bitpos = 0
    nbits = 9
    prev = None
    dlen = len(data) * 8
    while bitpos + nbits <= dlen:
        byte = bitpos >> 3
        chunk = int.from_bytes(data[byte:byte + 4].ljust(4, b'\0'), 'big')
        code = (chunk >> (32 - (bitpos & 7) - nbits)) & ((1 << nbits) - 1)
        bitpos += nbits
        if code == 256:
            tab = tab[:258]
            nbits = 9
            prev = None
            continue
        if code == 257:
            break
        if prev is None:
            ent = tab[code]
            out += ent
            prev = ent
            continue
        if code < len(tab):
            ent = tab[code]
            tab.append(prev + ent[:1])
        else:
            ent = prev + prev[:1]
            tab.append(ent)
        out += ent
        prev = ent
        n = len(tab)
        if n + 1 >= 4096:
            nbits = 12
        elif n + 1 >= 2048:
            nbits = 12
        elif n + 1 >= 1024:
            nbits = 11
        elif n + 1 >= 512:
            nbits = 10
    return bytes(out)


class IFD:
    pass


class Tiff:
    def __init__(self, path):
        self.src = Src(path)
        head = self.src.read(0, 65536)
        self.head = head
        bo = head[:2]
        self.e = '<' if bo == b'II' else '>'
        magic = struct.unpack(self.e + 'H', head[2:4])[0]
        self.big = magic == 43
        if self.big:
            first = struct.unpack(self.e + 'Q', head[8:16])[0]
        else:
            first = struct.unpack(self.e + 'I', head[4:8])[0]
        self.ifds = []
        off = first
        while off:
            ifd, off = self._read_ifd(off)
            self.ifds.append(ifd)

    def _bytes(self, off, n):
        if off + n <= len(self.head):
            return self.head[off:off + n]
        return self.src.read(off, n)

    def _read_ifd(self, off):
        e = self.e
        if self.big:
            n = struct.unpack(e + 'Q', self._bytes(off, 8))[0]
            ent = 20
            raw = self._bytes(off + 8, n * ent + 8)
        else:
            n = struct.unpack(e + 'H', self._bytes(off, 2))[0]
            ent = 12
            raw = self._bytes(off + 2, n * ent + 4)
        tags = {}
        for i in range(n):
            r = raw[i * ent:(i + 1) * ent]
            if self.big:
                tag, typ, cnt = struct.unpack(e + 'HHQ', r[:12])
                valraw = r[12:20]
                inline = 8
            else:
                tag, typ, cnt = struct.unpack(e + 'HHI', r[:8])
                valraw = r[8:12]
                inline = 4
            fmt, sz = TYPES.get(typ, ('B', 1))
            total = sz * cnt
            if total <= inline:
                data = valraw[:total]
            else:
                p = struct.unpack(e + ('Q' if self.big else 'I'), valraw)[0]
                data = self._bytes(p, total)
            if typ == 2:
                val = data.rstrip(b'\0').decode('latin1', 'replace')
            elif typ in (5, 10):
                v = struct.unpack(e + fmt[0] * (2 * cnt), data)
                val = [v[2 * k] / max(v[2 * k + 1], 1) for k in range(cnt)]
            else:
                val = list(struct.unpack(e + fmt * cnt, data))
            tags[tag] = val
        nxt = struct.unpack(e + ('Q' if self.big else 'I'), raw[n * ent:n * ent + (8 if self.big else 4)])[0]
        d = IFD()
        d.tags = tags
        d.w = tags[256][0]
        d.h = tags[257][0]
        d.bps = tags.get(258, [8])[0]
        d.comp = tags.get(259, [1])[0]
        d.spp = tags.get(277, [1])[0]
        d.pred = tags.get(317, [1])[0]
        d.fmt = tags.get(339, [1])[0]
        d.tiled = 322 in tags
        if d.tiled:
            d.tw = tags[322][0]
            d.th = tags[323][0]
            d.offs = tags[324]
            d.cnts = tags[325]
        else:
            d.tw = d.w
            d.th = tags.get(278, [d.h])[0]
            d.offs = tags[273]
            d.cnts = tags[279]
        d.jtables = bytes(tags[347]) if 347 in tags else None
        d.photometric = tags.get(262, [1])[0]
        d.nodata = tags.get(42113)
        d.scale = tags.get(33550)
        d.tie = tags.get(33922)
        return d, nxt

    def dtype(self, d):
        if d.fmt == 3:
            return np.dtype(self.e + 'f%d' % (d.bps // 8))
        if d.fmt == 2:
            return np.dtype(self.e + 'i%d' % (d.bps // 8))
        return np.dtype(self.e + 'u%d' % (d.bps // 8)) if d.bps > 8 else np.dtype('u1')

    def decode_tile(self, d, raw):
        tw, th, spp = d.tw, d.th, d.spp
        if d.comp == 7:
            from PIL import Image
            data = raw
            if d.jtables:
                # merge tables: strip SOI of tile, insert tables before it
                t = d.jtables[:-2]  # drop EOI
                data = t + raw[2:]
            im = Image.open(io.BytesIO(data))
            im.draft(None, None)
            if d.photometric == 6:
                im.mode  # YCbCr handled by PIL (Adobe/JFIF)
            a = np.asarray(im.convert('RGB') if spp == 3 else im)
            if a.shape[0] != th or a.shape[1] != tw:
                b = np.zeros((th, tw) + a.shape[2:], a.dtype)
                b[:a.shape[0], :a.shape[1]] = a
                a = b
            return a
        if d.comp == 1:
            buf = raw
        elif d.comp in (8, 32946):
            buf = zlib.decompress(raw)
        elif d.comp == 5:
            buf = lzw_decode(raw)
        else:
            raise ValueError('compression %d' % d.comp)
        dt = self.dtype(d)
        bpe = dt.itemsize
        if d.pred == 3:
            # floating point predictor: bytes are shuffled per row
            rows = np.frombuffer(buf, np.uint8)[:th * tw * spp * bpe].reshape(th, tw * spp * bpe).copy()
            rows = np.cumsum(rows, axis=1, dtype=np.uint8)
            n = tw * spp
            rows = rows.reshape(th, bpe, n).transpose(0, 2, 1)
            a = np.ascontiguousarray(rows).view(np.dtype('>' + dt.str[1:])).reshape(th, tw, spp)
            a = a.astype(dt.newbyteorder('='))
        else:
            a = np.frombuffer(buf, dt)[:th * tw * spp].reshape(th, tw, spp).copy()
            if d.pred == 2:
                a = np.cumsum(a, axis=1, dtype=a.dtype)
        return a if spp > 1 else a[:, :, 0]

    def read_window(self, level, x0, y0, x1, y1, fill=0):
        """Read pixel window [x0,x1) x [y0,y1) of IFD `level`."""
        d = self.ifds[level]
        x0c, y0c, x1c, y1c = max(x0, 0), max(y0, 0), min(x1, d.w), min(y1, d.h)
        shape = (y1 - y0, x1 - x0) + ((d.spp,) if d.spp > 1 else ())
        dt = np.uint8 if d.comp == 7 else self.dtype(d).newbyteorder('=')
        out = np.full(shape, fill, dt)
        if x1c <= x0c or y1c <= y0c:
            return out
        ntx = (d.w + d.tw - 1) // d.tw
        tx0, tx1 = x0c // d.tw, (x1c - 1) // d.tw
        ty0, ty1 = y0c // d.th, (y1c - 1) // d.th
        jobs = []
        for ty in range(ty0, ty1 + 1):
            for tx in range(tx0, tx1 + 1):
                idx = ty * ntx + tx if d.tiled else ty
                jobs.append((tx, ty, d.offs[idx], d.cnts[idx]))
        # fetch (merge contiguous ranges for remote)
        raws = {}
        if self.src.remote:
            jobs.sort(key=lambda j: j[2])
            i = 0
            while i < len(jobs):
                j = i
                start = jobs[i][2]
                end = jobs[i][2] + jobs[i][3]
                while j + 1 < len(jobs) and jobs[j + 1][2] <= end + 65536 and jobs[j + 1][2] + jobs[j + 1][3] - start < 32 << 20:
                    j += 1
                    end = max(end, jobs[j][2] + jobs[j][3])
                blob = self.src.read(start, end - start)
                for k in range(i, j + 1):
                    o = jobs[k][2] - start
                    raws[(jobs[k][0], jobs[k][1])] = blob[o:o + jobs[k][3]]
                i = j + 1
        else:
            for tx, ty, off, cnt in jobs:
                raws[(tx, ty)] = self.src.read(off, cnt)
        for (tx, ty), raw in raws.items():
            if not raw:
                continue
            t = self.decode_tile(d, raw)
            px0, py0 = tx * d.tw, ty * d.th
            sx0, sy0 = max(x0c, px0), max(y0c, py0)
            sx1, sy1 = min(x1c, px0 + d.tw, d.w), min(y1c, py0 + d.th, d.h)
            if sx1 <= sx0 or sy1 <= sy0:
                continue
            out[sy0 - y0:sy1 - y0, sx0 - x0:sx1 - x0] = t[sy0 - py0:sy1 - py0, sx0 - px0:sx1 - px0]
        return out

    def get_tile(self, level, tx, ty, diskdir=None, cache=None, limit=400):
        """Decoded internal tile with optional disk cache (raw bytes) and LRU (decoded)."""
        key = (level, tx, ty)
        if cache is not None and key in cache:
            cache.move_to_end(key)
            return cache[key]
        d = self.ifds[level]
        ntx = (d.w + d.tw - 1) // d.tw
        idx = ty * ntx + tx
        raw = None
        fn = None
        if diskdir:
            fn = '%s/L%d_%d_%d.bin' % (diskdir, level, tx, ty)
            try:
                raw = open(fn, 'rb').read()
            except OSError:
                raw = None
        if raw is None:
            raw = self.src.read(d.offs[idx], d.cnts[idx]) if d.cnts[idx] else b''
            if fn:
                open(fn, 'wb').write(raw)
        t = self.decode_tile(d, raw) if raw else None
        if cache is not None:
            cache[key] = t
            while len(cache) > limit:
                cache.popitem(last=False)
        return t

    def geo(self):
        d = self.ifds[0]
        sx, sy = d.scale[0], d.scale[1]
        tie = d.tie
        return tie[3] - tie[0] * sx, tie[4] + tie[1] * sy, sx, sy  # x0 (left), y0 (top), dx, dy
