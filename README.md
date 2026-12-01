# Ege Göğü ve Denizi — Aegean Sky and Sea

A browser-based general-aviation flight simulator and sailing game set over the real Aegean coast of Türkiye (İzmir Bay, Çeşme–Karaburun, Chios, Selçuk–Kuşadası). It runs on WebGL2 with no install, no server and no build step for players: open one HTML file.

You fly the **Martı 180**, a Cessna 172-class aircraft, from real runways or from the water as an amphibian. Below you, galleons race in the bay on a spectral FFT ocean. You can also take a galleon yourself.

> **Status:** finished hobby project. It is complete as published and is not actively maintained. Issues and pull requests may not get a response.

[Türkçe README](README.tr.md)

---

## Quick start

1. Download or clone the repository.
2. Open `Ege_Gogu_Deniz.html` in a current Chromium-based browser (Edge or Chrome). Keep the `veri/` folder next to it (≈150 MB of data packages).
   - Or download `Ege_Gogu_Deniz_TEK.html` from the Releases page. It has every data package embedded (≈153 MB), so it runs from anywhere on its own.
3. Startup takes a few seconds (data decoding, shader compilation).
4. Audio starts after the first click or key press (browser policy).

Tested on Windows 11, Edge, RTX 4060 Laptop GPU. Weak GPUs start at a lower quality tier automatically; change it under Menu → Settings.

| Resolution | Frame rate (measured, HIGH tier) |
|---|---|
| 1566×803 | 120 FPS (GPU 3.6–6.9 ms) |
| 2846×1703 | 70–120 FPS, dynamic resolution 85–100 % |

---

## What is in it

**World**
- 163.84 × 163.84 km of real terrain: Copernicus DEM (30 m) and Sentinel-2 imagery (10 m, spring 2025).
- Land cover from ESA WorldCover.
- Buildings, roads, runways, taxiways and aprons from OpenStreetMap.
- 11 runways, including İzmir Adnan Menderes (LTBJ) and Selçuk-Efes (LTFB).
- Real sun and moon positions for the date and time.
- 7 weather presets: clear summer day, imbat (sea breeze), poyraz (north-easter), lodos storm with rain and lightning, sunset, night over İzmir, morning fog.
- Volumetric clouds you can fly through, 3D rain, cloud shadows, aerial perspective.

**Ocean** (from the companion project *Lodos Denizi*)
- 4-cascade Tessendorf FFT ocean.
- JONSWAP spectrum with directional spreading and swell.
- Foam that persists and drifts, a curling shore break along the real coastline, storm crests that topple, spray.
- Underwater view, wet sand and caustics.

**Aircraft**
- 6-DOF flight model built on the JSBSim c172p coefficient tables: engine, propeller, ground effect, stall hysteresis.
- FlightGear c172p exterior, 3D cockpit, instruments and sounds.
- **Amphibian version** (c172p bushkit 4): retractable wheels, float contacts, and the c172p JSBSim hydrodynamics system (Gerris buoyancy and moment tables).
  - The water surface under the floats is the same FFT ocean you see, so the aircraft rocks on real waves.

**Galleons**
- Arcade galleon physics on the FFT surface, cloth sails, Kelvin wake.
- 3 race courses placed in real deep water:
  - İzmir Bay Cup, 10.1 km
  - Urla Islands Slalom, 12.5 km
  - Çeşme Lighthouse Run, 14.0 km
- Rival AI, ghost boat, medals.
- 46 lighthouses from OpenStreetMap.
- Hold nitro long enough and the speed has no ceiling; a floating origin keeps the ocean stable far beyond the map edge.

**Autonomous flight** ([docs/AUTOPILOT.md](docs/AUTOPILOT.md))
- Parking to parking with no human input:
  - engine start;
  - taxi on the real OpenStreetMap taxiways (A* path);
  - take-off;
  - L1 route guidance and TECS energy control over the terrain;
  - 3° approach;
  - flare;
  - landing roll;
  - taxi to the apron;
  - shutdown.
- The amphibian also takes off from water and lands on water.
- **Hand over and take back at any time:**
  - press **O** in free flight to hand over;
  - press **O** again, or touch the yoke, pedals or brakes, to take back.
- Click on the map to choose where it lands.
- Recovery behaviour: go-around, divert, engine-failure glide to the nearest runway, unusual-attitude recovery.
- Everything is drawn live:
  - route, glide path and taxi path in 3D;
  - route on the map;
  - a ground-station panel.

**Game**
- Free flight with 10 start points (4 for the amphibian), plus preset autonomous flights.
- 7 missions with landing scores: traffic pattern, bay tour, crosswind landing in a storm, night landing, engine failure, water landing, low pass over the racing galleons.
- Galleon racing mode.
- Instant replay (last 60 s), map, four cameras (cockpit, chase, orbit, fly-by).
- Three difficulty levels: ultra easy (default), easy, realistic.
- Full Xbox controller support and rebindable keys.

---

## Controls

**Aircraft**

| Action | Xbox controller | Keyboard / mouse |
|---|---|---|
| Yoke (roll / pitch) | Left stick | Arrow keys |
| Rudder pedals | LT / RT | Z / X |
| Throttle | LB down / RB up | S / W (F1 idle, F4 full) |
| Brakes (hold) | A | Space |
| Parking brake | Left stick click | P |
| Flaps down / up | B / Y | F / R |
| Trim nose down / up | D-pad up / down | PgUp / PgDn |
| Autopilot (heading + altitude hold) | D-pad left | A |
| Landing light | D-pad right | L |
| Camera | X | C |
| Look / center | Right stick / right stick click | Mouse drag / Home, wheel: zoom |
| Map | View | M |
| Menu / pause | Menu | Esc |
| Starter (hold) | LT + RT + A | E |
| Instant replay | from the menu | T |
| HUD strip / sound | — | H / K |
| Amphibian gear up / down | — | G |
| Water rudder up / down | — | U |
| Autonomous flight: hand over / take back | — | O (touching the yoke, pedals or brakes also takes back) |
| Choose the autonomous destination | — | open the map (M) and click |

Keys can be rebound under Menu → Controls.

**Galleon**

| Action | Keyboard | Controller |
|---|---|---|
| Throttle / brake | W / S | RT / LT |
| Rudder | A / D | Left stick |
| Nitro | Space or Shift | A or RB |
| Drift | Q | B or LB |
| Camera (chase / deck) | C | X |
| Look | Mouse drag | Right stick |
| Restart race | R | — |
| Map / HUD / sound | M / H / K | — |

**First take-off (ultra easy):**
1. Release the parking brake (P).
2. Full throttle (W or RB).
3. At 50–55 knots pull the yoke back (down arrow or left stick back) and hold.

**First water take-off:** flaps 20, full throttle, yoke back. Once the floats are up on the step, ease off. The aircraft lifts off at about 55 KIAS.

---

## What is real and what is approximate

**Real data:** terrain heights, satellite colors, land cover, buildings, roads, runways, lighthouse positions, sun and moon positions.

**Measured against the C172S handbook** (`fdm_test.js`, all pass):

| Quantity | Simulator | Handbook target |
|---|---|---|
| Stall, flaps 0 / 30 | 54.8 / 48.9 KCAS | 53 ± 3 / 47 ± 3 |
| Best-rate climb | 677 ft/min | 730 ± 73 |
| Cruise, 8000 ft, 75 % | 123.4 KTAS | 122 ± 6 |
| Take-off ground roll, flaps 10 | 258 m | 293 ± 44 |
| Landing ground roll | 152 m | 175 ± 30 |
| Glide ratio | 8.4 : 1 | 9 ± 1 |

**Approximate:**
- Sea depth is derived from distance to the coast; it is not real bathymetry.
- Building heights are estimated where OpenStreetMap has none.
- Trees are placed from land cover.
- The propeller uses coefficient tables, not blade-element theory.
- Damage thresholds for the floats are estimates.

**Limits:**
- The play area is the Aegean only.
- 10 m imagery looks soft at very low altitude.
- Radio and navigation instruments in the cockpit are blank.
- Tested only with an emulated Xbox controller, not a physical one.

---

## How it was built

The game is plain JavaScript and GLSL, assembled by a small Python build script into one HTML file plus data packages. There is no framework and no runtime dependency.

- **Aircraft side:** the Ege Göğü sources in `kaynak/`.
- **Ocean side:** taken verbatim from the *Lodos Denizi* game by a statement-aware extractor. Of its 105 code pieces, only 22 were patched, and every patch is documented; the patches change wrapping only (coordinates, shadow source, fog source, audio context).
- **Twin test:** runs the original and the extracted pieces side by side with identical inputs. They must produce bit-identical output for the ocean, buoyancy, galleon physics, sails, geometry and shore-break maths.

Details: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · [docs/BUILD.md](docs/BUILD.md) · [docs/TESTING.md](docs/TESTING.md)

All code in this repository was written with Claude (Anthropic).

---

## License

GPL-2.0, because the aircraft model, instruments, sounds, flight-model coefficients and hydrodynamics come from the GPL-2.0 FlightGear/JSBSim c172p project.

Data packages derived from OpenStreetMap are under ODbL. Satellite, terrain and land-cover data carry their own attribution requirements.

See [LICENSE](LICENSE) and [NOTICE.md](NOTICE.md) for the full list.
