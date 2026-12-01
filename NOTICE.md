# Notices and attributions

This repository combines original code with third-party models, sounds, flight-model data and geodata. Each part keeps its own license.

## Code

All JavaScript, GLSL and Python in this repository was written with Claude (Anthropic).

The repository as a whole is distributed under the **GNU General Public License, version 2** (see `LICENSE`), because it contains and is derived from the GPL-2.0 components below.

## Aircraft, cockpit, sounds and flight-model data: GPL-2.0

- **FlightGear Cessna 172P** (c172p-team), GNU GPL v2:
  - exterior model, 3D cockpit, instruments and animations;
  - textures;
  - sounds;
  - amphibian floats model (`c172p-pontoon.ac`, `floats.png`);
  - bushkit definitions.
- **JSBSim c172p flight-model data**, GNU GPL v2: aerodynamic coefficient tables, engine and propeller tables, ground-reaction and external-reaction definitions.
- **c172p hydrodynamics system** (`c172p-hydrodynamics.xml`) and the **FlightGear generic JSBSim hydrodynamics system**, by Anders Gidenstam and contributors, GNU GPL v2: buoyancy, pitch- and roll-moment tables computed with the Gerris flow solver, plus drag, planing and water-rudder terms. Ported to JavaScript in `kaynak_deniz/js/fdm_hidro_ek.js`.
- **Registration:** the livery text was changed to the fictional registration TC-EGE.

## Geodata

| Data | Attribution / license |
|---|---|
| Terrain | Copernicus WorldDEM-30 © DLR e.V. 2010–2014 and © Airbus Defence and Space GmbH 2014–2018, provided under COPERNICUS by the European Union and ESA; all rights reserved |
| Satellite imagery | Contains modified Copernicus Sentinel data (2025) |
| Land cover | © ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium, CC BY 4.0 |
| Buildings, roads, runways, taxiways, aprons, street lamps, lighthouses | © OpenStreetMap contributors. The derived data packages (`veri/dunya_*.js`, `veri/yukseklik_*.js` for the flattened runways, `kaynak_deniz/veri/fenerler.json`) are made available under the Open Database License (ODbL) 1.0 |

## Textures

ambientCG (ambientcg.com), CC0 1.0: Asphalt025C, Asphalt026C, Concrete034, Grass001, Grass004, Ground027, Ground033, Ground037, Ground054, Plaster001, Rock030, RoofingTiles012A.

## Ocean, galleons and sea effects

The FFT ocean, buoyancy field, galleon, sails, spray, shore break, races and lighthouse tower come from *Lodos Denizi*, the companion project. It was also written with Claude, and here it is distributed under the same GPL-2.0 terms as the rest of the repository.

The rendering techniques follow published work:
- J. Tessendorf, *Simulating Ocean Water*;
- S. Hillaire, *A Scalable and Production Ready Sky and Atmosphere Rendering Technique* (2020);
- F. Strugar, *Continuous Distance-Dependent Level of Detail* (2009);
- the AgX tone-mapping curve by T. Sobotka.

## Algorithms referenced by the planned autonomous flight

L1 guidance and TECS as used in the open-source autopilots ArduPilot and PX4. These are referenced as published algorithms; no code from those projects is included.
