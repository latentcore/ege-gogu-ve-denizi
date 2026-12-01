"""Ege Gogu builder: sablon.html + stil.css + js modules -> ../Ege_Gogu.html (atomic write, syntax-checked).
Never writes a file it has not fully built in memory first (lesson from build_v8.py)."""
import os, re, sys, subprocess, tempfile, hashlib

K = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(K)
MODS = ['lodos_kutuphane', 'ortak_glsl', 'dunya', 'fdm', 'otopilot', 'gok', 'bulut', 'golge', 'arazi', 'deniz', 'ucak', 'nesne', 'pist',
        'hava', 'ses', 'oyun', 'girdi', 'cizim', 'ana']


def read(p):
    with open(p, encoding='utf-8') as f:
        return f.read()


def main():
    tpl = read(os.path.join(K, 'sablon.html'))
    css = read(os.path.join(K, 'stil.css'))
    veri = read(os.path.join(K, 'js', 'veri.js'))
    code = '\n'.join('/* ---------- %s.js ---------- */\n' % m + read(os.path.join(K, 'js', m + '.js')) for m in MODS)
    # data scripts, ordered: small packs first, the big imagery last
    order = ['yukseklik', 'ortu', 'doku', 'ucak', 'ses', 'dunya', 'uydu12', 'uydu0']
    files = sorted(os.listdir(os.path.join(ROOT, 'veri')))
    tags = []
    for name in order:
        parts = sorted([f for f in files if re.match(re.escape(name) + r'_\d+\.js$', f)], key=lambda f: int(f[len(name) + 1:-3]))
        if not parts:
            print('UYARI: veri paketi yok:', name)
        tags += ['<script src="veri/%s"></script>' % f for f in parts]
    html = tpl.replace('/*CSS*/', css).replace('/*VERIJS*/', veri).replace('<!--VERI-->', '\n'.join(tags)).replace('/*KOD*/', code)
    # syntax check of the main script and the loader
    with tempfile.NamedTemporaryFile('w', suffix='.js', delete=False, encoding='utf-8') as f:
        f.write('"use strict";\n(() => {\n' + code + '\n})();\n')
        tmp = f.name
    with tempfile.NamedTemporaryFile('w', suffix='.js', delete=False, encoding='utf-8') as f:
        f.write(veri)
        tmp2 = f.name
    for t in (tmp, tmp2):
        r = subprocess.run(['node', '--check', t], capture_output=True, text=True)
        if r.returncode != 0:
            print('SOZDIZIMI HATASI\n', r.stderr[:3000])
            sys.exit(1)
    os.remove(tmp); os.remove(tmp2)
    out = os.path.join(ROOT, 'Ege_Gogu.html')
    with open(out + '.tmp', 'w', encoding='utf-8', newline='\n') as f:
        f.write(html)
    os.replace(out + '.tmp', out)
    data = open(out, 'rb').read()
    print('YAZILDI', out, len(data), 'bayt | sha16', hashlib.sha256(data).hexdigest()[:16], '| kod satiri', code.count('\n'), '| veri dosyasi', len(tags))


if __name__ == '__main__':
    main()
