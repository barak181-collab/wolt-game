# ינשוף · משמרת לילה

A night-shift delivery rider on a scooter in the real Tel Aviv, in the browser. Three.js on WebGPU, with a WebGL2 fallback.
Take an order, pick it up, find the door, guess which entry code is the real one, get paid. The shift ends with a payslip.

- **Pay**: the fee drains once you are late. Food condition falls on crashes, bumps and hard turns, and sets the tip.
- **Fines**: red lights, speeding and riding on the sidewalk come off the payslip. Speeding is noticed faster near a police car.
- **City**: cars, buses, police, pedestrians and traffic lights on real streets across roughly 3 × 3.8 km, from the beach to Begin Road.
- **Recording**: V gives a clean 9:16 picture with no interface; 1–8 pick a shot, 0 cuts automatically, and the scooter rides itself after 2.5 s without input.

```
npm install
npm run dev        # http://localhost:5173
npm test           # physics, map, traffic and delivery-loop checks
```

| Key | |
|---|---|
| W / ↑ | throttle |
| S / ↓ | brake, then reverse |
| A D / ← → | steer |
| Space | slide |
| E / Q | take / pass on an order |
| 1 2 3 | door code |
| C | camera |
| H | horn |
| M | mute |
| R | back to the road |
| V | 9:16 recording mode |
| Esc / P | pause |

URL switches: `?q=low|medium|high`, `?gl` forces WebGL2. For tools: `?still` (draw on request), `?sparse` (fewer cars and people), `?fixed` (no adaptive resolution).

## Where things come from

- **Map**: streets, names, building footprints, crossings, signals and street furniture are OpenStreetMap data (© OpenStreetMap contributors, ODbL 1.0), read from the Overture Maps public bucket. Non-OSM buildings in that bucket are dropped. OSM has floor counts for about a quarter of the buildings; the rest are estimated from footprint area. Shops, signs, facades, trees along kerbs, lamps and parked cars are generated, not surveyed.
- **Textures and interiors**: CC0, listed in `CREDITS.md`.
- **Models, signs, brand, restaurants**: original and fictional, made by the scripts in `tools/`.
- **Fonts**: Rubik, Heebo, Secular One, Suez One, Karantina (SIL OFL, not CC0).

## Rebuilding the data

```
pip install pyarrow shapely numpy pillow
mkdir raw && python3 tools/fetch_map.py raw && python3 tools/build_map.py raw
npm run models                                   # scooter, rider, cars
node tools/build_interiors.mjs <dir of .hdr/.exr>
npm run dev & npm run shots -- ride facade --gl  # browser screenshots into shots/
node tools/playthrough.mjs 290 1                  # rides real deliveries in a browser and logs them
node tools/closeup.mjs rider-back                 # vehicles and people up close
```

## How the night works

`tools/build_map.py` bakes every lamp and shop window into one top-down light map, with building occlusion. Materials read it
through `irradiance()` in `src/env.js`, so thousands of lights cost one texture read. The wet ground samples a real mirrored render of
the street, smeared by roughness. Haze is ray-marched through the same light map.
