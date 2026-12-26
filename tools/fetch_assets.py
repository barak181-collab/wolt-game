"""Download CC0 texture sets and interior HDRIs from Poly Haven.
Usage: python3 tools/fetch_assets.py <cache_dir> [--install]     (--install writes public/textures + CREDITS.md)"""
import json, os, sys, urllib.request as rq
from concurrent.futures import ThreadPoolExecutor
from PIL import Image
CACHE = sys.argv[1]; UA = {"User-Agent": "asset-fetch/1.0"}
# slot -> (asset, resolution, real-world size in metres)
SETS = {"asphalt": ("asphalt_04", "2k", 3), "pavers": ("concrete_pavers", "2k", 1.6), "plaster": ("painted_plaster_wall", "1k", 2.4), "concrete": ("concrete_floor_worn_001", "1k", 3),
        "sand": ("coast_sand_01", "1k", 15), "grass": ("leafy_grass", "1k", 2), "bark": ("bark_platanus", "1k", 1), "shutter": ("painted_metal_shutter", "1k", 2)}
# the first two are apartments, the rest shops, cafes and bars
HDRIS = ["kiara_interior", "hotel_room", "comfy_cafe", "decor_shop", "bush_restaurant", "gear_store", "colorful_studio", "anniversary_lounge", "cowboy_town_saloon"]
def get(url, path=None):
    if path and os.path.exists(path): return path
    b = rq.urlopen(rq.Request(url, headers=UA), timeout=90).read()
    if not path: return json.loads(b)
    os.makedirs(os.path.dirname(path), exist_ok=True); open(path, "wb").write(b); return path
def files(a): return get(f"https://api.polyhaven.com/files/{a}")
def tex(a, res, maps=("Diffuse", "nor_gl", "arm")):
    f = files(a); return [get(f[m][res]["jpg"]["url"], f"{CACHE}/tex/{a}_{res}_{m}.jpg") for m in maps]
def hdri(a): return get(files(a)["hdri"]["1k"]["hdr"]["url"], f"{CACHE}/hdri/{HDRIS.index(a):02d}_{a}.hdr")
if __name__ == "__main__":
    with ThreadPoolExecutor(8) as ex:
        t = dict(zip(SETS, ex.map(lambda s: tex(*s[:2]), SETS.values()))); list(ex.map(hdri, HDRIS))
        info = dict(zip([s[0] for s in SETS.values()] + HDRIS, ex.map(lambda a: get(f"https://api.polyhaven.com/info/{a}"), [s[0] for s in SETS.values()] + HDRIS)))
    if "--install" in sys.argv:
        os.makedirs("public/textures", exist_ok=True)
        for slot, ps in t.items():
            for p, k in zip(ps, ("diff", "nor", "arm")): Image.open(p).convert("RGB").save(f"public/textures/{slot}_{k}.webp", quality=88 if k == "nor" else 82, method=5)
        json.dump({s: {"size": v[2]} for s, v in SETS.items()}, open("public/textures/manifest.json", "w"))
        with open("CREDITS.md", "w") as f:
            f.write("# Credits\n\nMap data © OpenStreetMap contributors, ODbL 1.0, via Overture Maps.\n\nTextures and interior panoramas: [Poly Haven](https://polyhaven.com), CC0.\n\n| Asset | Used for | Author |\n|---|---|---|\n")
            for a, use in [(v[0], s) for s, v in SETS.items()] + [(h, "window interiors") for h in HDRIS]: f.write(f"| [{a}](https://polyhaven.com/a/{a}) | {use} | {', '.join(info[a]['authors'])} |\n")
            f.write("\nFonts (SIL OFL 1.1): Rubik, Heebo, Secular One, Suez One, Karantina, via Fontsource.\n")
