"""OpenStreetMap: buildings, roads, aeroways, water for the Ege Gogu area via Overpass.
Two worker threads (one per public endpoint), adaptive cell splitting on timeout, 1 GB cap."""
import json, os, sys, time, threading, queue, urllib.request, urllib.parse

OUT = os.path.join(os.path.dirname(__file__), '..', '..', '_ham', 'osm')
os.makedirs(OUT, exist_ok=True)
S, W, N, E = 37.6, 25.8, 38.85, 27.6
STEP = 0.25
CAP = 1_000_000_000
EPS = ['https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://overpass.kumi.systems/api/interpreter']

Q = """[out:json][timeout:240][maxsize:536870912];
(
  way["building"]({b});
  way["highway"~"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|motorway_link|trunk_link|primary_link|secondary_link|tertiary_link|living_street|service)$"]({b});
  way["aeroway"]({b});
  node["aeroway"]({b});
  way["natural"="water"]({b});
  way["leisure"~"^(pitch|stadium)$"]({b});
  way["man_made"~"^(pier|breakwater)$"]({b});
  node["man_made"="lighthouse"]({b});
);
out geom qt;"""
lock = threading.Lock()


def total():
    return sum(os.path.getsize(os.path.join(OUT, f)) for f in os.listdir(OUT) if f.endswith('.json'))


def fname(c):
    return os.path.join(OUT, 'c_%.4f_%.4f_%.4f.json' % (c[0], c[1], c[2] - c[0]))


def covered(c):
    """cell already downloaded (exact, or by the old 0.25 deg file naming)"""
    if os.path.exists(fname(c)):
        return True
    old = os.path.join(OUT, 'c_%.3f_%.3f.json' % (c[0], c[1]))
    return abs(c[2] - c[0] - STEP) < 1e-6 and os.path.exists(old) and os.path.getsize(old) > 100


def worker(ep, q):
    while True:
        try:
            c = q.get(timeout=5)
        except queue.Empty:
            return
        if covered(c):
            q.task_done(); continue
        if total() > CAP:
            print('SINIR', flush=True); q.task_done(); continue
        s, w, n, e = c
        data = urllib.parse.urlencode({'data': Q.replace('{b}', '%.5f,%.5f,%.5f,%.5f' % (s, w, n, e))}).encode()
        ok = False
        for attempt in range(2):
            try:
                req = urllib.request.Request(ep, data=data, headers={'User-Agent': 'EgeGogu-flightsim-dataprep/1.0'})
                with urllib.request.urlopen(req, timeout=300) as r:
                    b = r.read()
                d = json.loads(b)
                if d.get('remark') and 'runtime error' in d['remark']:
                    raise RuntimeError(d['remark'][:80])
                fn = fname(c)
                open(fn + '.tmp', 'wb').write(b); os.replace(fn + '.tmp', fn)
                ok = True
                break
            except Exception as ex:
                print('  ', ep[8:20], c, str(ex)[:90], flush=True)
                time.sleep(10)
        if not ok:
            if n - s > 0.07:   # split into 4
                hs, hw = (s + n) / 2, (w + e) / 2
                for sub in ((s, w, hs, hw), (s, hw, hs, e), (hs, w, n, hw), (hs, hw, n, e)):
                    q.put(tuple(round(v, 5) for v in sub))
            else:
                q.put(c)
        with lock:
            print('%s %s %.1f MB' % ('ok ' if ok else 'boz', c, total() / 1e6), flush=True)
        q.task_done()
        time.sleep(1)


def main():
    q = queue.Queue()
    lat = S
    while lat < N - 1e-9:
        lon = W
        while lon < E - 1e-9:
            q.put((round(lat, 4), round(lon, 4), round(min(lat + STEP, N), 4), round(min(lon + STEP, E), 4)))
            lon += STEP
        lat += STEP
    ts = [threading.Thread(target=worker, args=(ep, q)) for ep in EPS]
    for t in ts:
        t.start()
    q.join()
    print('BITTI', total() / 1e6, 'MB', flush=True)


if __name__ == '__main__':
    main()
