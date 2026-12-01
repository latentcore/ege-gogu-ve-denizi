# Autonomous flight

The aircraft can fly itself from parking to parking with no human input:

1. engine start;
2. taxi;
3. take-off;
4. climb and route;
5. descent;
6. approach and landing;
7. runway exit;
8. taxi to the apron;
9. shutdown.

With the amphibian it can also take off from water and land on water.

Everything runs live inside the game, computed every frame and drawn so you can watch each step. You can hand control to the autopilot at any moment in free flight, and take it back at any moment.

The algorithms follow the published methods used by open-source fixed-wing autopilots (ArduPilot Plane, PX4). No code from those projects is included. This is classic guidance, navigation and control, the way real unmanned aircraft take off and land on their own; no neural network is involved. Only flight autonomy is in scope.

Code:
- `kaynak_deniz/js/otonom_cekirdek.js`: the core. No browser dependencies; runs in Node for tests.
- `kaynak_deniz/js/otonom.js`: the game layer: hand-over, map targets, panel, drawing, menu.

## Using it

**Hand over and take back**
- Press **O** in free flight. The autopilot takes over from whatever state the aircraft is in:
  - **Parked:** it starts the engine.
  - **Off the runway:** it taxis out.
  - **Lined up on a runway:** it takes off.
  - **In the air:** it joins the route, after recovering from an unusual attitude first if needed.
  - **On the water:** it turns to open water and takes off.
- **Taking back:** press **O** again, or move the yoke, pedals or brakes past a small threshold. Throttle and trim continue from the values the autopilot left, so nothing jumps.

**Destination**
- Open the map (**M**) and click.
  - **On an airport:** it chooses the runway and the runway end from the wind.
  - **On water with the amphibian:** it checks depth and free length first.
  - **Anywhere else:** it picks the nearest airport.
- Without a destination it refuses to start on the ground. In the air it goes to the nearest airport.

**Preset flights** (Menu → Autonomous flight)

| Route | What it exercises |
|---|---|
| Selçuk-Efes (LTFB) → İzmir Adnan Menderes (LTBJ) | the full chain over the hills |
| LTBJ → Chios (LGHI) | over the Çeşme peninsula and open sea; landing on a short island runway |
| LTBJ → water landing off İnciraltı | amphibian; runway take-off, wheels retracted in flight, water landing |

**Time speed:** ×1, ×2, ×4 or ×8 in the same menu. Each step is a full control and physics step; the speed-up applies only while the autopilot flies.

**What you see**
- **In 3D:**
  - remaining route as a line of cyan beads, with larger beads at waypoints;
  - the 3° glide path in magenta;
  - the taxi path in green;
  - a flashing red aim point.
- **On the map:** route, waypoints, final approach line, the chosen destination.
- **Ground-station panel** (top left):
  - mode;
  - destination, distance and time to arrival;
  - speed, altitude, height above ground, vertical speed;
  - cruise altitude and estimated wind;
  - next waypoint;
  - last event;
  - who has control.

## How it works

**Mission state machine**

| Situation | States |
|---|---|
| Normal flight | engine start → taxi → line-up → take-off roll → climb → (climbing orbit) → cruise → approach → final → flare → landing roll → runway exit → taxi → parked |
| Water | turn to open water → water take-off · flare → water run-out |
| Recovery | unusual-attitude recovery · go-around · engine failure glide |

- Every state has explicit entry and exit conditions.
- Every transition is logged with its reason; the log is shown on the panel.

**Route planning**
- **Final approach geometry:**
  - The runway end is chosen from the wind estimate: most headwind, crosswind ≤ 17 kn.
  - The approach must also have terrain clearance: the 3° path stays at least 60 m above terrain for 12 km.
- **Waypoints:**
  - **Initial approach fix (IAF):** 12 km out on the extended centreline.
  - **Final approach fix (FAF):** 7 km out.
  - **Aim point:** 250 m past the threshold, or 20 % of a short runway.
  - **Side leg:** added when the aircraft starts inside the approach area.
- **Cruise altitude:**
  - Highest terrain within ±800 m of every leg, plus 300 m.
  - At least 3,000 ft and above the IAF altitude.
- **Climbing orbit:** if the terrain ahead rises faster than the climb gradient, the aircraft circles until it reaches a safe altitude.
- **Descent:** a continuous 3.2° profile to the IAF, then the 3° glide path.

**Lateral guidance: L1**
- Tracks the line between waypoints, not just a heading:
  - the L1 distance is `0.3183 · ζ · T · V` (ζ = 0.75);
  - the target is the point on the path at that distance;
  - the command is `a = 2V²/L1 · sin η`, converted to a bank angle.
- Bank limits: 25° en route, 15° below 150 m, 6° in the flare.
- An inner PID loop turns bank commands into aileron. Coordinated rudder cancels slip.

**Speed and height: TECS (total energy control)**
- **Throttle** controls total energy rate: `g·ḣ + V·V̇`.
- **Pitch** controls the balance between height and speed, with a speed weight:
  - **1:** normal;
  - **2:** throttle at full during a climb, or engine failed. Pitch then holds speed alone.
  - **0:** flare. Pitch then holds sink rate alone.
- Both integrators have anti-windup.

**Take-off**
- The ground track holds the centreline with nose-wheel steering.
- The upwind aileron is held into a crosswind.
- Rotation at 55 KIAS to 8° pitch; climb at Vy (74 KIAS).
- Flaps 10, retracted at 120 m.
- Rejected take-off if less than 250 m of runway remains before rotation speed.

**Approach and landing**
- **Flaps:** 10 on the approach, 20 on final, 30 inside 4.5 km.
- **Final approach speed:** 64 KIAS.
- **Go-around** below 120 m when the approach is unstable:
  - more than 40 m off the centreline (60 m on water);
  - speed outside −9 / +18 kn;
  - more than 25 m below the glide path;
  - track more than 25° off the runway.
- **Divert** to another airport after three go-arounds.
- **Flare**
  - **When:** below 9 m, or earlier when sinking fast.
  - **Sink rate:** commanded as `0.2 + 0.1·h` m/s.
  - **Crosswind:** the crab is removed with rudder below 3 m.
  - **Pitch limit:** 11°, or 6° on floats so the tail does not touch the water.
- **Landing roll:** brakes below 50 kn, aileron into the wind, centreline hold.

**Taxi**
- **Graph:** built from the OpenStreetMap taxiway lines.
  - Points within 1 m are merged.
  - Line ends near another line are joined at their projection, so T-junctions without a shared OSM node still connect.
  - Taxiway nodes near a runway are linked to the centreline.
- **Path:** A* shortest path.
- **Following:** pure pursuit with a 12 m look-ahead.
- **Speed:** 7 m/s straight, 3 m/s in turns. Differential braking for tight turns.

**Water**
- **Take-off:** turns into the wind toward at least 1.3 km of open water deeper than 2.5 m. Yoke back until 25 kn, then on the step, then rotation at 50 KIAS.
- **Water landing:** needs 900 m of open water behind the aim point and 600 m ahead.
- **After touchdown:** the engine is shut down at 6 m/s. An idling propeller still pushes a floatplane at about 10 kn.

**Engine failure**
- The aircraft glides at best-glide speed (68 KIAS).
- **Target:** the nearest runway within a 7:1 reach, or open water for the amphibian. A chosen runway is kept once within 3 km.
- **Too high:** it orbits at the start of a 2.5 km final until the excess height is gone.
- **Nothing in reach:** it lands straight ahead.

**Wind estimation**
- In the air: ground velocity minus air velocity (TAS along heading plus sideslip), low-pass filtered over 8 s.
- On the ground: the surface wind report.

## Test results

**Node, no browser** (`kaynak_deniz/test/otonom_test.js`, flat world with two runways, taxiways, aprons and a sea):

| Flight | Touchdown | Centreline | Result |
|---|---|---|---|
| Runway → runway, calm | 73 ft/min | 0.5 m | parked on the apron |
| Runway → runway, 7 m/s crosswind | 78 ft/min | 9.6 m | parked on the apron |
| Amphibian, water → water | 125 ft/min | 4.3 m | stopped on the water, engine off |
| Engine failure at 1,300 m | 116 ft/min | 1.6 m | landed on the runway, stopped |
| Apron → taxi → take-off → landing → apron | 73 ft/min | 0.5 m | parked on the apron |

**In the game, on the real map** (headless browser, time-accelerated, seeded turbulence): see [TESTING.md](TESTING.md#autonomous-flight).

The existing tests stay unchanged:
- The flight-model test output is byte-identical to the base simulator.
- The twin test of the ocean code passes.

## Limits

- **True state:** the autopilot flies on the simulator's true state. There are no noisy sensors and no Kalman filter.
- **Thresholds:** the go-around and crosswind limits are tuned for this aircraft, not certified values.
- **Taxi:** taxiing depends on the OpenStreetMap taxiway data. Where the lines are missing or disconnected, the aircraft stops on the runway after landing instead of taxiing to the apron.
- **Water landings:** wave height and swell direction are not used to choose the landing direction; only wind and free length are.
