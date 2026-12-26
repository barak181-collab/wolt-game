"""Download the OpenStreetMap-derived layers for the play area.

Source: Overture Maps public S3 bucket (GeoParquet). Every feature keeps its
`sources` list, so OSM-origin features can be told apart from other datasets.
Usage: python3 tools/fetch_map.py <out_dir>
"""
import json, sys
from concurrent.futures import ThreadPoolExecutor
import pyarrow.compute as pc, pyarrow.dataset as ds, pyarrow.fs as fs, shapely

RELEASE = "2026-12-16.0"
W, S, E, N = 34.7615, 32.0580, 34.7890, 32.0865
LAYERS = {
    "building": "buildings", "building_part": "buildings",
    "segment": "transportation", "infrastructure": "base",
    "land": "base", "land_use": "base", "water": "base",
}

def fetch(layer, out):
    s3 = fs.S3FileSystem(anonymous=True, region="us-west-2")
    d = ds.dataset(f"overturemaps-us-west-2/release/{RELEASE}/theme={LAYERS[layer]}/type={layer}/",
                   filesystem=s3, format="parquet")
    f = pc.field
    flt = ((f("bbox", "xmin") < E) & (f("bbox", "xmax") > W) &
           (f("bbox", "ymin") < N) & (f("bbox", "ymax") > S))
    rows = d.to_table(filter=flt).to_pylist()
    feats = []
    for r in rows:
        g = json.loads(shapely.to_geojson(shapely.from_wkb(r.pop("geometry"))))
        r.pop("bbox", None)
        feats.append({"type": "Feature", "geometry": g, "properties": r})
    with open(f"{out}/{layer}.geojson", "w") as fh:
        json.dump({"type": "FeatureCollection", "features": feats}, fh, ensure_ascii=False, default=str)
    return layer, len(feats)

if __name__ == "__main__":
    out = sys.argv[1]
    with ThreadPoolExecutor(6) as ex:
        for r in ex.map(lambda l: fetch(l, out), LAYERS):
            print(*r, flush=True)
