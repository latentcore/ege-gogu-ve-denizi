# Building

Players do not need to build anything; open `Ege_Gogu_Deniz.html` with the `veri/` folder next to it. This page is for changing the code or regenerating the data.

## Requirements

- Python 3.11 or newer (the build uses only the standard library).
- Node.js 18 or newer: syntax check, flight-model and twin tests.
- Microsoft Edge: the headless browser tests (`ege_test.ps1`, Windows PowerShell).
- For the data pipeline only: `numpy` and `Pillow` (with WebP support), plus the raw downloads listed below.

## Build the game

```
python -I kaynak_deniz/build_deniz.py
```

The build runs three steps:

1. **`lodos_cek.py`.** Reads the original *Lodos Denizi* HTML (`lodos/Lodos_Denizi_v10.html`) and checks its hash; it stops if the file differs. It then extracts the 105 ocean and galleon pieces and applies the 22 documented patches. Output: `kaynak_deniz/js/lodos_deniz.js` and the unpatched originals in `kaynak_deniz/test/lodos_asil.js`.
2. **`ege_yamalari.py`.** Reads the untouched base modules from `kaynak/js/` and applies the exact-match patches. Each patch must match the expected number of times, or the script stops. It also embeds `fdm_hidro_ek.js` into `fdm.js` and patches the HTML template and stylesheet.
3. **Assembly.** Concatenates the modules (order in ARCHITECTURE.md §2), fills in the lighthouse list, runs `node --check` on the result and writes `Ege_Gogu_Deniz.html` atomically. On a syntax error nothing is written.

Expected output, three lines: extracted piece count, patch count, and the final file with its size and short SHA-256.

## Build the single-file version

```
python -I kaynak_deniz/araclar/tek_uret.py
```

Replaces every `<script src="veri/X"></script>` with the content of `veri/X`. Nothing else in the file changes. The result is `Ege_Gogu_Deniz_TEK.html` (≈153 MB). It is too large for a Git repository and is published as a release asset instead.

Rebuild it after every code change, otherwise the two files drift apart.

## Editing rules

- **Base simulator module:** do not edit the copy in `kaynak_deniz/js/`. Add a patch to `kaynak_deniz/araclar/ege_yamalari.py` with a comment explaining why, then rebuild.
- **Ocean or galleon code:** change the piece list or the patch list in `lodos_cek.py`. Any change to the extracted mathematics breaks the twin test on purpose.
- **Hand-written files** (`ld_on.js`, `deniz_dunya.js`, `ld_son.js`, `fdm_hidro_ek.js`, `otonom_cekirdek.js`, `otonom.js`): edit directly.
- **Text encoding:** keep source files UTF-8 with LF line endings.

## Regenerating the data (optional)

`veri/` is prebuilt and included. Regenerating it needs about 1.5 GB of raw downloads, which are not part of this repository:

| Source | What | Notes |
|---|---|---|
| Copernicus DEM GLO-30 | 6 tiles, N37/N38 × E025–E027 | public AWS bucket |
| Sentinel-2 L2A, True Color Image | 6 MGRS tiles, spring 2025, < 0.4 % cloud | read as Cloud-Optimized GeoTIFF byte ranges through the Earth Search STAC catalog |
| ESA WorldCover 2021 | 2 tiles | public bucket |
| OpenStreetMap | buildings, roads, aeroways, water, piers, lighthouses | Overpass API, 0.25° cells |
| ambientCG | 12 CC0 material packs, 2K JPG | |
| FlightGear c172p | aircraft model, cockpit, instruments, sounds, JSBSim files, amphibian floats and hydrodynamics | GPL-2.0 |

**Order of the data scripts:**
1. `osm_indir.py`
2. `isle_arazi.py`
3. `isle_uydu.py`, then `isle_karo.py`
4. `isle_osm.py`. On Windows, run it with `-X utf8`.
5. `ac2bin.py`, `isle_doku.py`, `isle_ses.py`
6. `samandira2bin.py`

`kurs_sec.py` checks race courses against the height grid; it needs the intermediate grid that `isle_osm.py` writes.

**Notes:**
- The GeoTIFF reader (`tiff.py`) is self-contained: classic and BigTIFF, deflate, LZW, JPEG, predictors 1–3.
- Height is stored as `uint16`, `h = v × 0.05 − 50`. Sea deeper than −50 m is clamped.
