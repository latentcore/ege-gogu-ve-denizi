"""Ege_Gogu_Deniz.html -> Ege_Gogu_Deniz_TEK.html: her <script src="veri/X"></script> satırı, veri\\X içeriğiyle
gömülü <script> olur; başka bayta dokunulmaz. .tmp yazılıp os.replace ile yerine konur.
python -I tek_uret.py"""
import hashlib, os, re, sys
sys.stdout.reconfigure(encoding='utf-8', errors='replace')
KOK = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
GIRDI = os.path.join(KOK, 'Ege_Gogu_Deniz.html')
CIKTI = os.path.join(KOK, 'Ege_Gogu_Deniz_TEK.html')
html = open(GIRDI, encoding='utf-8').read()
RE = re.compile(r'<script src="veri/([^"]+)"></script>')
adlar = RE.findall(html)


def gom(m):
    veri = open(os.path.join(KOK, 'veri', m.group(1)), encoding='utf-8').read()
    if '</script' in veri.lower():
        raise SystemExit('veri içinde </script> var: ' + m.group(1))
    return '<script>' + veri + '</script>'


out = RE.sub(gom, html)
if RE.search(out):
    raise SystemExit('gömülmemiş veri satırı kaldı')
tmp = CIKTI + '.tmp'
with open(tmp, 'w', encoding='utf-8', newline='') as f:
    f.write(out)
os.replace(tmp, CIKTI)
b = open(CIKTI, 'rb').read()
print('YAZILDI %s %d bayt | sha16 %s | gömülen veri %d' % (CIKTI, len(b), hashlib.sha256(b).hexdigest()[:16], len(adlar)))
