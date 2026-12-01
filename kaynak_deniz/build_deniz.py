"""Ege Göğü ve Denizi derleyicisi.
Sıra: (1) araclar/lodos_cek.py  Lodos v10 çekirdeğini birebir çeker, (2) araclar/ege_yamalari.py  Ege modüllerinin yamalı
kopyalarını üretir, (3) bu betik hepsini tek HTML'e dizer: ../Ege_Gogu_Deniz.html (aynı veri/ klasörünü kullanır).
Bellekte kurulur, sözdizimi node --check ile denetlenir, .tmp + os.replace ile yazılır. Ege_Gogu.html'e dokunulmaz.
python -I kaynak_deniz/build_deniz.py"""
import os, re, sys, subprocess, tempfile, hashlib, json

K = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(K)
MODS_ON = ['lodos_kutuphane', 'ortak_glsl', 'dunya', 'fdm', 'otopilot', 'gok', 'bulut', 'golge', 'arazi', 'deniz', 'ucak', 'nesne', 'pist',
           'hava', 'ses']
MODS_SON = ['oyun', 'girdi', 'otonom_cekirdek', 'otonom', 'cizim', 'ana']


def read(p):
    with open(p, encoding='utf-8') as f:
        return f.read()


def calistir(betik):
    r = subprocess.run([sys.executable, '-I', os.path.join(K, 'araclar', betik)], capture_output=True, text=True, encoding='utf-8', errors='replace')
    if r.returncode != 0:
        print(r.stdout, r.stderr)
        sys.exit(1)
    print(r.stdout.strip())


def main():
    calistir('lodos_cek.py')
    calistir('ege_yamalari.py')
    J = lambda m: read(os.path.join(K, 'js', m + '.js'))
    fener = read(os.path.join(K, 'veri', 'fenerler.json'))
    dunya = J('deniz_dunya')
    if dunya.count('/*FENER_VERI*/[]') != 1:
        raise SystemExit('FENER_VERI yeri yok')
    dunya = dunya.replace('/*FENER_VERI*/[]', fener)
    ld = ('/* ---------- lodos_deniz (kapalı kapsam: Lodos adları Ege adlarını gölgeler) ---------- */\n'
          'const LD = (function () {\n' + J('ld_on') + '\n' + J('lodos_deniz') + '\n' + dunya + '\n' + J('ld_son') + '\n})();\n')
    code = '\n'.join('/* ---------- %s.js ---------- */\n' % m + J(m) for m in MODS_ON) + '\n' + ld + '\n' + \
           '\n'.join('/* ---------- %s.js ---------- */\n' % m + J(m) for m in MODS_SON)
    tpl = read(os.path.join(K, 'sablon.html'))
    css = read(os.path.join(K, 'stil.css'))
    veri = J('veri')
    order = ['yukseklik', 'ortu', 'doku', 'ucak', 'samandira', 'ses', 'dunya', 'uydu12', 'uydu0']
    files = sorted(os.listdir(os.path.join(ROOT, 'veri')))
    tags = []
    for name in order:
        parts = sorted([f for f in files if re.match(re.escape(name) + r'_\d+\.js$', f)], key=lambda f: int(f[len(name) + 1:-3]))
        if not parts:
            raise SystemExit('veri paketi yok: ' + name)
        tags += ['<script src="veri/%s"></script>' % f for f in parts]
    html = tpl.replace('/*CSS*/', css).replace('/*VERIJS*/', veri).replace('<!--VERI-->', '\n'.join(tags)).replace('/*KOD*/', code)
    with tempfile.NamedTemporaryFile('w', suffix='.js', delete=False, encoding='utf-8') as f:
        f.write('"use strict";\n(() => {\n' + code + '\n})();\n')
        tmp = f.name
    r = subprocess.run(['node', '--check', tmp], capture_output=True, text=True)
    os.remove(tmp)
    if r.returncode != 0:
        print('SOZDIZIMI HATASI\n', r.stderr[:3000])
        sys.exit(1)
    out = os.path.join(ROOT, 'Ege_Gogu_Deniz.html')
    with open(out + '.tmp', 'w', encoding='utf-8', newline='\n') as f:
        f.write(html)
    os.replace(out + '.tmp', out)
    data = open(out, 'rb').read()
    print('YAZILDI', out, len(data), 'bayt | sha16', hashlib.sha256(data).hexdigest()[:16], '| kod satiri', code.count('\n'), '| veri dosyasi', len(tags))


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')
    main()
