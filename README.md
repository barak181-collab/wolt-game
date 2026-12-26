# ינשוף · משמרת לילה

A night-shift delivery rider on a scooter in the real Tel Aviv, in the browser. Three.js on WebGPU, with a WebGL2 fallback.
This stage is the world and a rideable scooter: no orders, traffic or pedestrians yet.

```
npm install
npm run dev        # http://localhost:5173
npm test           # physics and map checks
```

| Key | |
|---|---|
| W / ↑ | throttle |
| S / ↓ / Space | brake, then reverse |
| A D / ← → | steer |
| C | camera |
| R | back to the road |

URL switches: `?q=low|medium|high`, `?gl` forces WebGL2.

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
```

## How the night works

`tools/build_map.py` bakes every lamp and shop window into one top-down light map, with building occlusion. Materials read it
through `irradiance()` in `src/env.js`, so thousands of lights cost one texture read. The wet ground samples a real mirrored render of
the street, smeared by roughness. Haze is ray-marched through the same light map.
