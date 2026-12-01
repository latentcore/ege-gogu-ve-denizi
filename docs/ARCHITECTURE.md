# Architecture

This document explains how the game is put together: the source layout, the build order, the per-frame pipeline, the conventions that must not be broken, and how the ocean code from *Lodos Denizi* was merged without changing its mathematics.

## 1. Source layout

| Path | Contents |
|---|---|
| `kaynak/` | Base sources of the flight simulator: 20 JavaScript modules, HTML template, CSS, data-processing scripts, tests. Never edited by the merged build. |
| `kaynak_deniz/` | The merged game. |
| `kaynak_deniz/js/` | Modules of the merged game. Some are generated, some hand-written (see §5). |
| `kaynak_deniz/araclar/` | Build tools: `lodos_cek.py` (ocean extractor), `ege_yamalari.py` (patches to the base modules), `tek_uret.py` (single-file build), `kurs_sec.py` (race-course depth checker). |
| `kaynak_deniz/veri/` | Data scripts for the merged game: `samandira2bin.py` (amphibian float model), `fenerler.json` (lighthouses). |
| `kaynak_deniz/test/` | Node tests, browser test runner and scene scripts. |
| `veri/` | Prebuilt data packages (23 files, ≈150 MB). |
| `lodos/Lodos_Denizi_v10.html` | The original *Lodos Denizi* game. Source of the extracted ocean code and reference for the twin test. Never edited. |
| `Ege_Gogu_Deniz.html` | The built game. |

Module and identifier names are Turkish. A short glossary: *arazi* terrain, *bulut* cloud, *deniz* sea, *dunya* world, *gok* sky, *golge* shadow, *girdi* input, *hava* weather, *nesne* objects, *oyun* game, *pist* runway, *ses* sound, *ucak* aircraft, *veri* data, *cizim* rendering, *samandira* float, *kalyon* galleon, *otonom* autonomous.

## 2. Build order

`build_deniz.py` concatenates modules into one strict-mode IIFE:

```
lodos_kutuphane, ortak_glsl, dunya, fdm (+ hydrodynamics), otopilot, gok, bulut, golge,
arazi, deniz, ucak, nesne, pist, hava, ses
→ LD = (function () { ld_on + lodos_deniz + deniz_dunya + ld_son })()
→ oyun, girdi, otonom_cekirdek, otonom, cizim, ana
```

**Autonomous flight.**
- `otonom_cekirdek.js` is the autopilot core. It has no browser dependencies and is also loaded by Node tests.
- `otonom.js` connects it to the game.
- `girdi.js` hands the controls to it while it is active.
- `ana.js` repeats the control and physics step for time acceleration.

See AUTOPILOT.md.

- `veri.js` is loaded first in its own `<script>`. Each data package is a `<script>` that calls `EGE_VERI_P(name, part, parts, index, base64)`. This works under `file://`, where `fetch` does not.
- **Data package order:** `yukseklik` (height), `ortu` (land cover), `doku` (detail textures), `ucak` (aircraft), `samandira` (floats), `ses` (sounds), `dunya` (buildings, lamps, airports), `uydu12` and `uydu0` (satellite tiles).

**The `LD` scope.** The ocean and galleon code is placed inside a closed function scope. Its own names (`SETTINGS`, `MENU`, `FX`, `islandH`, `COURSES`, …) shadow the simulator's names of the same spelling. `ld_on.js` binds each of them to the simulator's equivalent before the extracted code runs. The rest of the game only calls what `ld_son.js` exports; at runtime it is exposed as `window.EGE.LD`.

## 3. Per-frame pipeline

**Main loop (`ana.js`)**
1. Input.
2. `LD.onAdim`:
   - shore-wave parameters;
   - CPU buoyancy field update;
   - galleon physics: player or AI leader, collisions, floating-origin rebase, race state;
   - rivals;
   - sail wind and cloth;
   - mission rings that follow ships.
3. Flight dynamics at 240 Hz sub-steps.
4. Weather, clouds, sound.

**Rendering (`cizim.js`, `kareCiz`)**
1. **Camera.** In galleon mode it is the ship camera from *Lodos Denizi*.
2. **`LD.kareOnce`:**
   - ship matrices relative to the camera;
   - per-ship motion deltas for TAA;
   - underwater state;
   - spray and toppling storm crests;
   - shore-wave tiles.
3. **Atmosphere:** transmittance, multi-scattering and sky-view LUTs (Hillaire 2020), plus a sky cube rendered one face per frame.
4. **Ocean FFT** (4 cascades), then the world-space foam clipmap.
5. **Satellite virtual-texture streaming;** building and tree tiles.
6. **Shadow cascades:** 0–45 m, 45–450 m, 450–3500 m, in one atlas.
7. **Scene, in draw order:**
   - sky;
   - terrain (CDLOD);
   - runways;
   - buildings and trees;
   - aircraft;
   - galleons, buoys, lighthouses.
8. **Water and lights:**
   - scene copy;
   - ocean with refraction and SSR;
   - curling shore break, spray, ghost boat;
   - point lights;
   - 3D rain.
9. **Post-processing:**
   - volumetric clouds at half resolution, which stop at scene depth;
   - TAA;
   - eye adaptation;
   - bloom;
   - AgX tone mapping with bicubic upscale and the underwater fog.

## 4. Conventions that must not be broken

**Coordinates**
- **Game world:** x east, y up, z north, in metres.
  - Map centre 38.225° N, 26.7° E. The world is 163,840 m square.
  - The projection is mirrored (`proj[0]` negated, `frontFace(CW)`).
- **Flight dynamics:** NED (north, east, down); body frame forward, right, down.
  - Mapping: `n = z`, `e = x`, `d = −y`.
  - Elevator command < 0 is nose up; trim > 0 is nose down (JSBSim/FlightGear convention).

**Rendering**
- **Camera-relative rendering:** every model matrix is built from `position − camera`.
  - Vertex shaders apply Earth curvature (`egri`) and a logarithmic depth buffer (`logDepthOut`). This gives one depth buffer from 5 cm to 400 km.
  - Absolute coordinates must never reach the GPU through a model matrix (float32 jitter).
- **TAA object id in alpha:**

  | Alpha | Object |
  |---|---|
  | 0 | aircraft |
  | 0.125 | player or leader galleon |
  | 0.25 / 0.375 / 0.5 | rivals |
  | ≥ 0.95 | static |

  Additive passes (lights, spray) keep destination alpha (`blendFuncSeparate(…, ZERO, ONE)`).
- **Texture units:** the ocean fragment shader uses 15 of 16. Count before adding a sampler.

**Ship wave fields**
- `uShipK[i].w` is a hull scale. 0 means 1 (galleon, bit-identical to the original); the amphibian's floats use 0.32 so they leave a wake and a bow wave too.

**Floating origin**
- The world origin moves only when a galleon leaves the map at unbounded speed, in 600 m steps. It moves back to true coordinates when the ship returns.
- While shifted, terrain, runways, objects and the shore break are not drawn, and the sea floor is a flat −50 m.

**Terrain height**
- `yerY` returns −50 m outside the map.
- The CPU (`yerY`) and the shader (`yer()`) use the same Catmull-Rom surface, so wheels touch what you see.

## 5. Generated versus hand-written code

**Generated** (never edit by hand; the next build overwrites them):
- the base-module copies in `kaynak_deniz/js/`;
- `kaynak_deniz/sablon.html` and `kaynak_deniz/stil.css`;
- `kaynak_deniz/js/lodos_deniz.js`;
- `kaynak_deniz/test/lodos_asil.js`.

**Hand-written:**
- `ld_on.js`: binds Lodos names to simulator equivalents, real race courses, `worldShift`, terrain shadow for ships.
- `deniz_dunya.js`: the glue layer.
  - Fleet and frame hooks.
  - Shore-break tiles on the real coastline.
  - Galleon camera, HUD and menus.
  - Amphibian float model and float spray.
  - Lighthouses.
  - Audio blend.
  - Self-test.
- `ld_son.js`: the export list.
- `fdm_hidro_ek.js`: the amphibian hydrodynamics, embedded into `fdm.js` at build time.
- `otonom_cekirdek.js`, `otonom.js`: the autonomous flight core and its game layer.

**How base modules change.** `ege_yamalari.py` holds a list of exact-match patches: file, old text, new text, expected match count. Each one carries a comment explaining why. The script reads the untouched base sources from `kaynak/js/` every time, so the base game is never modified.

## 6. Merging the ocean without changing its mathematics

`lodos_cek.py` reads the original *Lodos Denizi* HTML. Before it does anything it checks the file's hash, then extracts 105 named pieces with a statement-aware scanner. The scanner understands strings, template literals with `${}`, regex literals and comments, and every piece must be found exactly once.

22 of the pieces receive a documented patch:

| Area | Change |
|---|---|
| Rendering | camera-relative model matrices; curvature and log depth in vertex shaders |
| Ship shader | the simulator's cascaded shadows, baked terrain shadow, cloud shadow and aerial perspective replace the original shadow map and fog |
| Foam | the hull-scale factor |
| Audio | a single shared `AudioContext` |
| Races | courses start at a real course start |

Nothing else changes. The unpatched originals are written to `kaynak_deniz/test/lodos_asil.js`. `ikiz_test.js` runs originals and copies in two separate VM contexts with identical inputs and requires bit-identical JSON output (see TESTING.md).

**Rewritten functions.** These were rewritten for the real world instead of extracted, because they depended on the original's fictional islands:
- `islandH` (now the real terrain), `nearIslands` (now the terrain min/max pyramid);
- shore contours (now per 2.56 km tile, 60 rows per frame), course marks;
- the galleon camera, input and HUD.

They reuse the original arithmetic line for line. The twin test does not cover them.

## 7. Amphibian hydrodynamics

`fdm_hidro_ek.js` is a port of the c172p `c172p-hydrodynamics.xml` system and the FlightGear generic hydrodynamics system (A. Gidenstam).

**Sources**
- Gerris-computed buoyancy, pitch-moment and roll-moment tables (pitch × roll × hull height).
- Displacement and planing drag, side force, damping, water rudder.
- The external-reaction force point and moment couples.

**Order of computation**
- JSBSim's channel order is preserved: a channel that reads a value computed later uses the previous step's value.

**Water surface**
- The surface height comes from the CPU buoyancy field of the visible ocean, scaled down over shallow water.
- Wave slope along and across the hull is measured from that surface and applied with physical signs.

**Mass, contacts, drag**
- Mass: 2 × 138 lb of floats, with parallel-axis inertia.
- Contacts on land: four amphibious wheels and six float keel points, taken from c172p.
- Drag: CD0 × 1.22 with floats, × 1.3 more with the wheels down.

**Known simplification:** the centre of gravity stays fixed; the real ≈ −5 in shift is not modelled.

## 8. Data pipeline (summary)

All scripts live in `kaynak/veri/` and `kaynak_deniz/veri/`. They need the raw downloads, which are not in this repository; see BUILD.md.

| Script | Produces |
|---|---|
| `isle_arazi.py` | Height grid 6144² (26.7 m cells, R16UI), land cover, derived bathymetry |
| `isle_uydu.py`, `isle_karo.py` | Sentinel-2 mosaic, color-matched between scenes, cut into 264² WebP tiles at 10 / 20 / 40 m plus an overview |
| `isle_osm.py` | Airports, runways (with split segments merged), taxiways, aprons, runway flattening, buildings, street lamps |
| `ac2bin.py`, `samandira2bin.py` | FlightGear AC3D models converted to the body frame with their animations |
| `isle_doku.py`, `isle_ses.py` | Detail textures and sounds |
| `paket.py` | Base64 `EGE_VERI_P` packages of at most ≈8 MB each |
