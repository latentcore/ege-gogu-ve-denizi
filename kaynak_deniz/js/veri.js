/* ============================ VERİ ============================
   veri/*.js dosyaları EGE_VERI_P(ad, parça, parçaSayısı, dizin, base64) çağırır. Dosya olarak
   açıldığında (file://) fetch çalışmadığı için veri <script> etiketleriyle gelir. Parçalar burada
   birleşir; her paket bir Uint8Array ve bir dizin (anahtar -> [konum, uzunluk]) olur. */
const VERI = { paket: Object.create(null), bekleyen: Object.create(null) };
function EGE_VERI_P(name, k, parts, idx, b64) {
  let p = VERI.paket[name];
  if (!p) { p = VERI.paket[name] = { parts: new Array(parts), n: parts, got: 0, index: null, meta: null, size: 0, bytes: null }; }
  if (idx) { p.index = idx.index; p.meta = idx.meta; p.size = idx.size; }
  if (!p.parts[k]) { p.parts[k] = b64; p.got++; }
}
window.EGE_VERI_P = EGE_VERI_P;
function veriHazir(name) {
  const p = VERI.paket[name];
  if (!p || p.got < p.n || !p.index) { return null; }
  if (!p.bytes) {
    const out = new Uint8Array(p.size);
    let o = 0;
    for (let k = 0; k < p.n; k++) {
      const s = atob(p.parts[k]);
      for (let i = 0; i < s.length; i++) { out[o + i] = s.charCodeAt(i); }
      o += s.length;
      p.parts[k] = null;
    }
    p.bytes = out;
  }
  return p;
}
function veriParca(name, key) {
  const p = veriHazir(name);
  if (!p) { return null; }
  const e = p.index[key];
  return e ? p.bytes.subarray(e[0], e[0] + e[1]) : null;
}
function veriMeta(name) { const p = veriHazir(name); return p ? p.meta : null; }
async function resimCoz(bytes, mime) {
  const blob = new Blob([bytes], { type: mime || 'image/webp' });
  return createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
}
async function gzipAc(bytes) {
  const ds = new DecompressionStream('gzip');
  const res = new Response(new Blob([bytes]).stream().pipeThrough(ds));
  return new Uint8Array(await res.arrayBuffer());
}
