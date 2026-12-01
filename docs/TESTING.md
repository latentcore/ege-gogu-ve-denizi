# Testing

All numbers on this page come from the last full run, on Windows 11 with an RTX 4060 Laptop GPU.

## 1. Flight model against the handbook

```
node kaynak_deniz/test/fdm_test.js
```

This test runs the flight model without a browser and compares it with the Cessna 172S handbook. Result: **all pass**.

Its output is byte-identical to the same test run on the base simulator (`kaynak/test/fdm_test.js`). This proves the merge did not change the aircraft's physics.

| Quantity | Result | Target |
|---|---|---|
| Stall, flaps 0 / 30 | 54.84 / 48.86 KCAS | 53 ± 3 / 47 ± 3 |
| Best-rate climb | 676.9 ft/min at 2385 rpm | 730 ± 73 |
| Cruise, 8000 ft, 75 % power | 123.4 KTAS | 122 ± 6 |
| Take-off ground roll, flaps 10 | 258.1 m, lift-off 53.7 KIAS | 293 ± 44 |
| Landing ground roll, full braking | 151.7 m | 175 ± 30 |
| Glide ratio | 8.41 : 1 | 9 ± 1 |
| Pitch at rest on the ground | 1.15° | 0.5 ± 2.5 |
| Drift at rest | 0.01 m/s | 0 ± 0.05 |

## 2. Amphibian

```
node kaynak_deniz/test/fdm_deniz_test.js
```

Result: **all pass**. Neither c172p nor the handbook gives targets for these quantities. The ranges below are estimates, and the test only shows that the model behaves sensibly.

| Case | Result | Accepted range |
|---|---|---|
| At rest on water: vertical speed | 0 m/s | ≤ 0.03 |
| At rest on water: pitch | 3.9° | −3 … 6 |
| At rest on water: hull height | 5.63 ft | 4.5 … 7.0 |
| At rest on water: buoyancy / weight | 1.00 | 0.95 … 1.05 |
| Water take-off, flaps 20 | 357.9 m, 24.1 s, 53.1 KIAS | 250 … 750 m |
| Water landing, powered approach | touchdown 166 ft/min, no damage | ≤ 450 ft/min |
| Deceleration to idle taxi speed (6 m/s) | 490 m | 60 … 700 m |
| 60 s idle in 0.4 m waves | max roll 0.49°, max pitch 8.19° | ≤ 20° |
| Amphibian at rest on a runway | pitch 2.02°, all four wheels loaded | |
| Water landing with wheels down | counted as an accident | |

The idle taxi speed settles at 10.2 kn: an idling propeller still pushes.

## 3. Twin test: the ocean code is unchanged

```
node kaynak_deniz/test/ikiz_test.js
```

**How it works**
- The unpatched originals (`lodos_asil.js`) and the copies used by the game (`js/lodos_deniz.js`) run in two separate Node VM contexts.
- Both get identical inputs.
- The results are compared as JSON text.

**Result:** all 11 items bit-identical:
- buoyancy field;
- galleon dynamics over 2400 steps, including drift, nitro, the unbounded-speed mode and the floating-origin shift;
- Verlet sail cloth;
- galleon, buoy and gull geometry;
- shore-break function;
- medal times;
- number formatting.

**Not covered:** the functions rewritten for the real world (ARCHITECTURE.md §6).

## 4. Browser tests

The runner is a PowerShell script that starts Microsoft Edge headless with a separate profile and drives the page through the Chrome DevTools Protocol.

```
powershell -ExecutionPolicy Bypass -File kaynak_deniz/test/ege_test.ps1 -Html Ege_Gogu_Deniz.html -Query '?test' -Shot deniz_00.png -SceneDir kaynak_deniz/test/deniz_sahneler
```

**Parameters**

| Parameter | Meaning |
|---|---|
| `-Size` | Window size, for example `'2880,1800'` |
| `-ExtraFile <js>` | Run one script in the page |
| `-SceneDir <folder>` | Run every `NN_name.js` in order and save a screenshot of each |
| `-MaxSec` | Timeout |

**Self-test** (`?test` in the URL) checks:
- WebGL2 and all 36 shader programs;
- the height grid: a mountain above 50 m, open sea below −5 m;
- runways and airports;
- the aircraft model and the satellite and building tiles;
- 5 seconds at rest on a runway;
- local storage and the GPU timer;
- ocean programs and the foam map;
- race courses in deep water;
- lighthouses and the float model;
- galleon cruise and nitro speed: 27.1 kn and 42 kn, the same as the original game;
- a galleon sailing into a real coast without climbing onto it;
- the amphibian floating at rest on the real ocean.

**Ocean scenes** (`kaynak_deniz/test/deniz_sahneler`, 11 scenes, no errors):

| Scene | Measured |
|---|---|
| Galleon race | 27.1 kn, 3 rivals |
| Deck camera | 27.1 kn |
| Amphibian at rest | pitch 4°, on the water |
| Amphibian on the step | 26–27 kn on the water |
| Amphibian lift-off | 14.8–20.5 s, 63–68 KIAS, wings level |
| Low pass over the fleet | 3 / 3 rings |
| Underwater | camera below the surface |
| Storm, night, lighthouses | rain 0.7, toppling crests, 46 lighthouses, Beaufort 7 |
| Unbounded speed | 2.7 × 10⁵ m/s, beyond the map edge, no NaN |
| Cockpit on water | on the water |
| Shore break | 5 meshed coast tiles, ship 190 m off the beach |

**Other scene sets:** the base simulator's scenes (`kaynak_deniz/test/sahneler`, 8 scenes) and flight tests (`kaynak_deniz/test/ucus`).

**Flight tests**

| Test | Result |
|---|---|
| Autopilot take-off from Selçuk-Efes | lifted off after 338 m |
| Autopilot landing | touchdown 233 ft/min, stopped 1.5 m from the centreline |
| Ultra-easy worst case | full throttle, yoke fully back for 40 s, no accident |
| Emulated Xbox controller | every action triggered |

**Frame rate** (HIGH tier):
- **1566×803:** 120 FPS, GPU 3.6–6.9 ms.
- **2846×1703:** 70–120 FPS with dynamic resolution at 85–100 %.
  - One transient dip to 49 FPS at 60 % scale over the city coast. The same place a few seconds later ran at 100 FPS.

## 5. Autonomous flight

**Node, no browser**
```
node kaynak_deniz/test/otonom_test.js
```
Result: **all pass**. Flat world with two runways, taxiways, aprons and a sea:

| Flight | Touchdown | Centreline | Result |
|---|---|---|---|
| Runway → runway, calm | 73 ft/min | 0.5 m | parked on the apron, engine off |
| Runway → runway, 7 m/s crosswind | 78 ft/min | 9.6 m | parked on the apron |
| Amphibian, water → water | 125 ft/min | 4.3 m | stopped on the water, engine off |
| Engine failure at 1,300 m | 116 ft/min | 1.6 m | glided to the runway and stopped |
| Apron → taxi → take-off → landing → apron | 73 ft/min | 0.5 m | parked on the apron |

**In the game, on the real map** (`kaynak_deniz/test/otonom_sahneler`)
- Headless Edge, time ×40, seeded turbulence.
- Each flight starts from the menu preset, exactly as a player would.

| Scene | Result |
|---|---|
| Selçuk-Efes → Adnan Menderes, clear | climbing orbit for the hills, landed on 34L, 72 ft/min, 3.6 m off the centreline, taxied to the apron and shut down |
| Same route in the lodos storm | chose runway 17 from the wind, 183 ft/min, 5.3 m off, parked on the apron |
| Adnan Menderes → water off İnciraltı (amphibian) | runway take-off, wheels retracted in flight, water landing at 186 ft/min, engine off |
| Engine failure at 1,300 m near Adnan Menderes | glided to 34R, 183 ft/min, 3.3 m off, stopped on the runway |
| Hand over and take back in free flight | took over toward the nearest airport, gave control back on a yoke input with no throttle jump, took over again with O, released with O |
| Map clicks | an airport click selects LGHI, a sea click with the amphibian selects a water landing, a land click selects the nearest airport |
| Adnan Menderes → Chios, sea breeze | landed on the short island runway at 88 ft/min, 0.9 m off the centreline, taxied to the apron and shut down (45 min simulated) |

**Unchanged:** the flight-model and twin tests stay byte-identical.

## 6. What was not tested

- A physical Xbox controller; only an emulated one.
- Audio: the headless browser plays no sound.
- The amphibian wheel retraction animation, by eye.
- Browsers other than Edge.
