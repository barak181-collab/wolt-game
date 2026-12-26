"""Turn raw OSM layers into the game's world description.

Output (all lengths in centimetres, x = east, z = south):
  public/data/map.json      buildings, streets, placements
  public/data/ground.bin    ground triangles, kerbs and lane paint (layout in map.json "bin", read by src/game/mapdata.js)
  public/data/light.webp    baked street light (sqrt-encoded RGB, 0.57 m / texel)
Usage: python3 tools/build_map.py <raw_dir>
"""
import json, math, random, sys, time
from collections import defaultdict
import numpy as np
import shapely
from shapely.geometry import LineString, Point, Polygon, box, shape
from shapely.ops import unary_union
from shapely.strtree import STRtree
from shapely import affinity
from PIL import Image, ImageDraw, ImageFilter

RAW, OUT = sys.argv[1], "public/data"
LON0, LAT0 = 34.7745, 32.0715
KX = 111320 * math.cos(math.radians(LAT0)); KZ = 110900
W, S, E, N = 34.7615, 32.0580, 34.7890, 32.0865
rnd = random.Random(7)
TILE = 96.0

def proj(c): return ((c[0] - LON0) * KX, -(c[1] - LAT0) * KZ)
def pgeom(g): return shapely.transform(shape(g), lambda a: np.column_stack([(a[:, 0] - LON0) * KX, -(a[:, 1] - LAT0) * KZ]))
def load(n): return json.load(open(f"{RAW}/{n}.geojson"))["features"]
def nm(p):                                              # OSM "name" is not always Hebrew here; prefer the Hebrew entry
    n = p.get("names") or {}; c = n.get("common") or {}; c = dict(c) if not isinstance(c, dict) else c
    v = c.get("he") or n.get("primary") or ""
    if any("\u0600" <= ch <= "\u06ff" for ch in v): v = {"هميلخ جورج": "המלך ג׳ורג׳"}.get(v, "")
    return v.replace("ג'", "ג׳").replace("צ'", "צ׳").replace("ה' ", "ה׳ ").replace('"', "״").strip()
def is_osm(p): return all(s["dataset"] == "OpenStreetMap" for s in p["sources"] if not s.get("property"))
def polys(g):
    if g.is_empty: return []
    if g.geom_type == "Polygon": return [g]
    return [p for q in getattr(g, "geoms", []) for p in polys(q)]
def lines(g):
    if g.is_empty: return []
    if g.geom_type in ("LineString", "LinearRing"): return [LineString(g.coords)]
    return [p for q in getattr(g, "geoms", []) for p in lines(q)]
cm = lambda v: int(round(v * 100))

x0, z0 = proj((W, N)); x1, z1 = proj((E, S))
DOMAIN = box(x0, z0, x1, z1)

# ---------------------------------------------------------------- buildings
raw = [f for f in load("building") if is_osm(f["properties"])]
parts = defaultdict(list)
for f in load("building_part"): parts[f["properties"]["building_id"]].append(f)
B = []
def add_building(g, p, floors=None, base=0.0, part=False):
    for q in polys(g):
        q = q.simplify(0.18).buffer(0)
        for q in polys(q):
            if q.area < 14 or not DOMAIN.intersects(q): continue
            q = shapely.geometry.polygon.orient(q, 1.0)
            fl = p.get("num_floors") or floors
            guessed = fl is None
            if guessed:
                a = q.area
                fl = 1 if a < 45 else 2 if a < 85 else rnd.choice([3, 3, 4, 4, 4, 5]) if a < 900 else rnd.choice([4, 5, 6])
            h = p.get("height") or (fl * 3.15 + 0.7)
            b0 = p.get("min_height") or base
            B.append(dict(g=q, fl=int(fl), h=float(h), base=float(b0), cls=p.get("class") or p.get("subtype") or "",
                          name=(p.get("names") or {}).get("primary") or "", guessed=guessed))
for f in raw:
    p = f["properties"]
    if p.get("is_underground"): continue
    g = pgeom(f["geometry"]).buffer(0)
    ps = parts.get(p["id"], [])
    pg = [pgeom(x["geometry"]).buffer(0) for x in ps]
    if ps and unary_union(pg).area > 0.55 * g.area:
        for x, gg in zip(ps, pg): add_building(gg, x["properties"], p.get("num_floors"))
    else:
        add_building(g, p)
btree = STRtree([b["g"] for b in B])
# skybridges and overhangs do not touch the ground: streets, pavements and lamp light pass under them
bunion = unary_union([b["g"] for b in B if b["base"] < 3.5])
bover = unary_union([b["g"] for b in B])

# ---------------------------------------------------------------- streets
WIDTH = {"secondary": 9.5, "tertiary": 7.6, "residential": 7.0, "unclassified": 6.5, "living_street": 5.0, "service": 3.6, "unknown": 0}
SHOPS = ["הירקון", "הרברט סמואל", "ארלוזורוב", "י. ל. גורדון", "שדרות דוד בן גוריון", "יהודה הלוי", "מנחם בגין", "לינקולן", "בלפור", "החשמונאים", "הגדוד העברי", "לוינסקי", "הרצל", "ויצמן", "דיזנגוף", "המלך ג׳ורג׳", "אלנבי", "בוגרשוב", "שינקין", "פרישמן", "אבן גבירול", "בן יהודה", "שדרות רוטשילד", "קינג ג׳ורג׳", "נחלת בנימין", "לבונטין", "קרליבך", "פינסקר", "בן ציון", "כיכר צינה דיזנגוף"]
R, walkways, cycle, jn = [], [], [], defaultdict(int)
for f in load("segment"):
    p = f["properties"]
    if p["subtype"] != "road": continue
    g = pgeom(f["geometry"])
    if not g.intersects(DOMAIN): continue
    flags = [v for r in (p.get("road_flags") or []) for v in (r.get("values") or [])]
    lvl = max([r.get("value") or 0 for r in (p.get("level_rules") or [])] + [0]); neg = min([r.get("value") or 0 for r in (p.get("level_rules") or [])] + [0])
    if neg < 0 or "is_tunnel" in flags: continue
    c = p["class"]
    name = nm(p)
    if c in ("footway", "pedestrian", "path", "steps"): walkways.append((g, c, name)); continue
    if c == "cycleway": cycle.append(g); continue
    if not WIDTH.get(c): continue
    one = any(r["access_type"] == "denied" and (r.get("when") or {}).get("heading") == "backward" and not (r.get("when") or {}).get("mode") for r in (p.get("access_restrictions") or []))
    w = WIDTH[c] + (0 if one or c == "service" else 2.8)
    R.append(dict(g=g, c=c, name=name, one=one, w=w, lvl=lvl))
    for k in p["connectors"]:
        q = g.interpolate(k["at"], normalized=True); jn[(round(q.x, 1), round(q.y, 1))] += 1 if k["at"] in (0.0, 1.0) else 2
junction = [Point(k) for k, v in jn.items() if v >= 3]
jtree = STRtree(junction)
road = unary_union([r["g"].buffer(r["w"] / 2, cap_style="round") for r in R])
road = road.buffer(2.6).buffer(-2.6)
road = road.difference(bunion.buffer(1.7, join_style="mitre")).buffer(-0.8).buffer(0.8).simplify(0.06)
road = unary_union([p for p in polys(road.intersection(DOMAIN)) if p.area > 60])
road = unary_union([Polygon(p.exterior, [h for h in p.interiors if Polygon(h).area > 9]) for p in polys(road)])
rtree = STRtree([r["g"] for r in R])

parks = unary_union([pgeom(f["geometry"]).buffer(0) for f in load("land_use")
    if f["properties"]["class"] in ("park", "garden", "grass", "village_green", "flowerbed") and "Polygon" in f["geometry"]["type"]])
plaza = unary_union([pgeom(f["geometry"]).buffer(0) for f in load("land_use")
    if f["properties"]["class"] in ("plaza", "pedestrian") and "Polygon" in f["geometry"]["type"]])
paths = unary_union([g.buffer(4.0 if c == "pedestrian" else 1.3) for g, c, _ in walkways])
medians = [Polygon(h) for p in polys(road) for h in p.interiors]
medians = [m for m in medians if m.area > 60 and 2 * m.area / m.length < 24 and m.length > 60 and m.intersection(bunion).area < 1]
median_u = unary_union(medians) if medians else Polygon()
sea = unary_union([pgeom(f["geometry"]).buffer(0) for f in load("water") if f["properties"]["class"] in ("ocean", "sea", "water") and "Polygon" in f["geometry"]["type"] and (f["properties"]["class"] != "water" or "מרינה" in ((f["properties"].get("names") or {}).get("primary") or ""))]).intersection(DOMAIN).difference(unary_union([road.buffer(1.5), bunion]))
cyc = unary_union([g.buffer(1.05, cap_style="flat") for g in cycle]).difference(road.buffer(0.35)).difference(bunion)
walk = unary_union([road.buffer(5.2), paths, plaza, median_u]).intersection(DOMAIN).difference(road).difference(sea)
grass = parks.intersection(DOMAIN).difference(unary_union([road.buffer(3.2), paths, cyc.buffer(.3), bunion]))
planters = []
for m in medians:                                    # planted strips along boulevard medians
    if 2 * m.area / m.length > 6: planters.append(m.buffer(-0.9).difference(m.buffer(-2.3)).difference(paths.buffer(.5)))
if planters: grass = grass.union(unary_union(planters).difference(cyc))
grass = grass.buffer(-.3).buffer(.3).difference(sea)
sand = unary_union([pgeom(f["geometry"]).buffer(0) for f in load("land") if f["properties"]["class"] in ("beach", "sand") and "Polygon" in f["geometry"]["type"]]).intersection(DOMAIN).difference(unary_union([sea, road, walk, cyc, grass, bunion]))
walk = walk.difference(cyc).difference(grass)
yard = DOMAIN.difference(unary_union([road, walk, cyc, grass, sea, sand])).difference(bunion.buffer(-0.3))
walk = walk.difference(bunion.buffer(-0.3))

T0 = time.time()
def tick(m): print(f"{time.time() - T0:6.1f}s {m}", flush=True)
road_in = road.buffer(-2); road_out = road.buffer(.5); cyc_out = cyc.buffer(.4)
for g_ in (road, road_in, road_out, cyc_out, bunion, bover, DOMAIN, grass): shapely.prepare(g_)
mtree = STRtree(medians or [Polygon()])
def bdist(p): return B[btree.nearest(p)]["g"].distance(p)
def mdist(p): return medians[mtree.nearest(p)].distance(p) if medians else 1e9

def triangulate(g):
    """-> {tile: [x,z,...]} triangle soup, clipped per tile"""
    out = defaultdict(list)
    for p in polys(g):
        a, b, c, d = p.bounds
        col = {i: p.intersection(box(i * TILE, b - 1, (i + 1) * TILE, d + 1)) for i in range(int(a // TILE), int(c // TILE) + 1)}
        for i in range(int(a // TILE), int(c // TILE) + 1):
            for j in range(int(b // TILE), int(d // TILE) + 1):
                for q in polys(col[i].intersection(box(i * TILE, j * TILE, (i + 1) * TILE, (j + 1) * TILE))):
                    if q.area < 0.05: continue
                    for t in shapely.constrained_delaunay_triangles(q).geoms:
                        if t.area < 0.002: continue
                        cs = list(shapely.geometry.polygon.orient(t, 1.0).exterior.coords)[:3]
                        out[f"{i},{j}"] += [cm(v) for c_ in cs for v in c_]
    return out
ground = {n: triangulate(g) for n, g in dict(road=road, walk=walk, yard=yard, grass=grass, cycle=cyc, sea=sea, sand=sand, surf=sea.intersection(sand.buffer(3.2)), swash=sea.intersection(sand.buffer(9)).difference(sand.buffer(3.2))).items()}

# ---------------------------------------------------------------- curb walk
tick('curb walk')
def near_road(pt):
    i = rtree.nearest(pt); return R[i]
def jdist(pt): return junction[jtree.nearest(pt)].distance(pt)
crossings = []
zones = []
for f in load("infrastructure"):
    p = f["properties"]
    if p["class"] == "crossing" and f["geometry"]["type"] == "Point":
        pt = pgeom(f["geometry"])
        if not road.contains(pt): continue
        r = near_road(pt)
        if r["g"].distance(pt) > 3 or r["c"] == "service": continue
        s = r["g"].project(pt); a, b = r["g"].interpolate(max(0, s - 1)), r["g"].interpolate(min(r["g"].length, s + 1))
        L = math.hypot(b.x - a.x, b.y - a.y) or 1; dx, dz = (b.x - a.x) / L, (b.y - a.y) / L
        cut = LineString([(pt.x - dz * 14, pt.y + dx * 14), (pt.x + dz * 14, pt.y - dx * 14)]).intersection(road)
        cut = min(lines(cut), key=lambda l: l.distance(pt), default=None)
        if cut is None or not 4 < cut.length < 17 or any(c["p"].distance(pt) < 4 for c in crossings): continue
        crossings.append(dict(p=cut.centroid, d=(dx, dz), w=cut.length))
        zones.append(cut.buffer(3.2))
cz = STRtree(zones)
def in_crossing(pt, m=0): return len(cz.query(pt.buffer(m + .01), predicate="intersects")) > 0

curbs, lamps, trees, cars, posts = [], [], [], [], []
TREEY = {"דיזנגוף": 7.5, "שדרות רוטשילד": 9, "שדרות בן ציון": 8, "שדרות ח״ן": 8, "שדרות דוד בן גוריון": 8, "שדרות דוד המלך": 9, "שדרות מסריק": 9, "שדרות תרס״ט": 9}
def free(pt, items, d): return all((pt.x - i[0]) ** 2 + (pt.y - i[1]) ** 2 > d * d for i in items)
grid = defaultdict(list)
def occupied(pt, d):
    gx, gz = int(pt.x // 10), int(pt.y // 10)
    return any(math.hypot(pt.x - x, pt.y - z) < d + r for i in (-1, 0, 1) for j in (-1, 0, 1) for x, z, r in grid[(gx + i, gz + j)])
def occupy(x, z, r): grid[(int(x // 10), int(z // 10))].append((x, z, r))
inner = DOMAIN.buffer(-3); shapely.prepare(inner)
rings = [LineString(r.coords) for p in polys(road) for r in [p.exterior, *p.interiors]]
for ring in rings:
    L = ring.length; n = max(4, int(L / 1.0)); st = L / n
    info = []
    P_ = shapely.get_coordinates(shapely.line_interpolate_point(ring, np.arange(n + 1) * st))
    for i in range(n):
        a, b = Point(P_[i]), Point(P_[(i + 1) % (n + 1)])
        d = math.hypot(b.x - a.x, b.y - a.y) or 1; t = ((b.x - a.x) / d, (b.y - a.y) / d)
        m = Point((a.x + b.x) / 2, (a.y + b.y) / 2)
        nx, nz = -t[1], t[0]
        if not road.contains(Point(m.x + nx * .2, m.y + nz * .2)): nx, nz = -nx, -nz   # n points INTO the road
        r = near_road(m); s = r["g"].project(m)
        p, q = r["g"].interpolate(max(0, s - .8)), r["g"].interpolate(min(r["g"].length, s + .8))
        k = math.hypot(q.x - p.x, q.y - p.y) or 1
        par = abs(((q.x - p.x) * t[0] + (q.y - p.y) * t[1]) / k)
        ok = par > .97 and jdist(m) > 9.5 and not in_crossing(m, 1.5) and inner.contains(m)
        side = (q.x - p.x) * (m.y - p.y) - (q.y - p.y) * (m.x - p.x) > 0
        info.append((m, t, (nx, nz), r, ok, side))
    # curb paint: 0 plain, 1 blue/white (paid parking), 2 red/white (no stopping)
    kinds = []
    for m, t, nn, r, ok, side in info:
        if r["c"] in ("service",) or not inner.contains(m): kinds.append(0)
        elif in_crossing(m, .4): kinds.append(3)      # dropped curb
        elif not ok: kinds.append(2 if jdist(m) < 13 else 0)
        else:
            park = r["c"] in ("residential", "unclassified") or (r["name"] == "דיזנגוף" and side) or (r["c"] == "tertiary" and not side and not mdist(m) < 1)
            kinds.append(1 if park else 0)
    cs = list(ring.coords)
    pts = [Point(q) for q in P_[:n]]
    curbs.append(dict(p=[v for q in pts for v in (cm(q.x), cm(q.y))], k=kinds, n=[v for i in info for v in (round(i[2][0], 3), round(i[2][1], 3))]))
    # street furniture
    lastlamp = rnd.uniform(-20, 0); lasttree = -9; lastcar = -9
    on_median = mdist(info[0][0]) < .3 if medians else False
    for i, (m, t, nn, r, ok, side) in enumerate(info):
        s = i * st
        if not ok or r["c"] == "service": continue
        out = Point(m.x - nn[0] * .75, m.y - nn[1] * .75)
        clear = bdist(out)
        major = r["c"] in ("tertiary", "secondary")
        if s - lastlamp > (27 if major else 31) and s < L - 8 and clear > .9 and not occupied(out, 1.2) and (major or side or rnd.random() < .02) and not on_median:
            warm = 0 if r["name"] in ("דיזנגוף",) or not major else rnd.choice([0, 0, 1])
            lamps.append((out.x, out.y, nn[0], nn[1], warm)); occupy(out.x, out.y, .4); lastlamp = s; continue
        sp = TREEY.get(r["name"], 9 if major else 11)
        tp = Point(m.x - nn[0] * 1.15, m.y - nn[1] * 1.15)
        prob = 1 if r["name"] in TREEY else .75 if major else .5
        if s - lasttree > sp * rnd.uniform(.9, 1.25):
            lasttree = s
            if bdist(tp) > 2.1 and not occupied(tp, 1.6) and rnd.random() < prob:
                trees.append((tp.x, tp.y, rnd.uniform(.75, 1.12) * (1.0 if bdist(tp) > 3.2 else .8), rnd.randrange(3))); occupy(tp.x, tp.y, .6)
        if kinds[i] == 1 and s - lastcar > 5.5:
            lastcar = s
            if s > 3 and s < L - 5 and i + 2 < n and kinds[min(n - 1, i + 2)] == 1 and kinds[i - 2] == 1 and rnd.random() < .82:
                cp = Point(m.x + nn[0] * 1.08, m.y + nn[1] * 1.08)
                if not occupied(cp, 1.4):
                    h = math.atan2(t[0], t[1]); 
                    cars.append((cp.x, cp.y, h + rnd.uniform(-.02, .02) + (math.pi if rnd.random() < .06 else 0), rnd.randrange(3), rnd.randrange(9)))
for m in medians:
    if 2 * m.area / m.length < 5: continue
    for rr in lines(m.buffer(-1.7).boundary):
        s = rnd.uniform(0, 5)
        while s < rr.length:
            q = rr.interpolate(s); s += rnd.uniform(7.5, 9.5)
            if inner.contains(q) and not occupied(q, 2.2) and not cyc_out.contains(q) and not in_crossing(q, 1):
                trees.append((q.x, q.y, rnd.uniform(.95, 1.25), rnd.randrange(3))); occupy(q.x, q.y, .6)
    for rr in lines(m.buffer(-min(4.2, m.area / m.length - .5)).boundary):
        s = 9
        while s < rr.length:
            q = rr.interpolate(s); s += 24
            if inner.contains(q) and not occupied(q, .8): lamps.append((q.x, q.y, 0, 0, 0)); occupy(q.x, q.y, .4)
# the promenade: a row of tall lamps on the land side of the beach, throwing light over the sand
beach = []
wetland = sand.union(sea).buffer(.1); shapely.prepare(wetland); landu = road.union(bover); shapely.prepare(landu)
for rr in lines(sand.buffer(4).simplify(.5).boundary):
    s = 6
    while s < rr.length:
        q = rr.interpolate(s); s += 1
        if not inner.contains(q) or wetland.contains(q) or landu.contains(q) or bdist(q) < 1.2 or occupied(q, 17): continue
        w = shapely.ops.nearest_points(q, sand)[1]; d = math.hypot(w.x - q.x, w.y - q.y) or 1; n = ((w.x - q.x) / d, (w.y - q.y) / d)
        lamps.append((q.x, q.y, n[0], n[1], 1)); beach.append((q.x + n[0] * 9, q.y + n[1] * 9)); occupy(q.x, q.y, .4); s += 23
for f in load("land"):
    if f["properties"]["class"] == "tree" and f["geometry"]["type"] == "Point":
        q = pgeom(f["geometry"])
        if inner.contains(q) and not road.contains(q) and bdist(q) > 1.5 and not occupied(q, 2): trees.append((q.x, q.y, rnd.uniform(.8, 1.1), rnd.randrange(3))); occupy(q.x, q.y, .6)
gb = grass.difference(bover.buffer(2.5)).difference(road.buffer(1.5))
for p in polys(gb):
    for _ in range(int(p.area / 90)):
        a, b, c, d = p.bounds; q = Point(rnd.uniform(a, c), rnd.uniform(b, d))
        if p.contains(q) and inner.contains(q) and not occupied(q, 3): trees.append((q.x, q.y, rnd.uniform(.8, 1.2), rnd.randrange(3))); occupy(q.x, q.y, .6)
props = []
KIND = {"bench": 0, "waste_basket": 1, "bus_stop": 2, "bicycle_rental": 3, "recycling": 4, "fire_hydrant": 5}
for f in load("infrastructure"):
    k = KIND.get(f["properties"]["class"])
    if k is None: continue
    q = pgeom(f["geometry"]).centroid
    if not inner.contains(q) or bover.contains(q): continue
    r = near_road(q); np_ = r["g"].interpolate(r["g"].project(q)); a = math.atan2(np_.x - q.x, np_.y - q.y)
    if road_out.contains(q):                    # OSM node sits on the carriageway: push to the curb
        d = r["w"] / 2 + 1.0; q = Point(np_.x - math.sin(a) * d, np_.y - math.cos(a) * d)
        if road.contains(q) or bover.contains(q): continue
    if occupied(q, .5): continue
    props.append((q.x, q.y, a, k)); occupy(q.x, q.y, .5)

signals = []
for f in load("infrastructure"):
    if f["properties"]["class"] != "traffic_signals" or f["geometry"]["type"] != "Point": continue
    q = pgeom(f["geometry"]); r = near_road(q)
    if not inner.contains(q) or r["g"].distance(q) > 6: continue
    s = r["g"].project(q); a, b = r["g"].interpolate(max(0, s - 1)), r["g"].interpolate(min(r["g"].length, s + 1)); L = math.hypot(b.x - a.x, b.y - a.y) or 1; dx, dz = (b.x - a.x) / L, (b.y - a.y) / L
    c = r["g"].interpolate(s); signals.append((c.x, c.y, math.atan2(dx, dz), 0))

# ---------------------------------------------------------------- lane paint
tick('lane paint')
paint = []   # quads: x,z,dx,dz,len,width,kind (0 white, 1 yellow)
for c in crossings:
    dx, dz = c["d"]; n = int(c["w"] / 1.0)
    for i in range(n):
        o = (i + .5) * c["w"] / n - c["w"] / 2
        paint.append((c["p"].x - dz * o, c["p"].y + dx * o, dx, dz, 3.0, .5, 0))
for r in R:
    if r["one"] or r["c"] in ("service", "living_street") : continue
    g = r["g"]; s = 1.5
    while s < g.length - 1.5:
        q = g.interpolate(s); a, b = g.interpolate(s - 1), g.interpolate(s + 1); s += 4.2
        if jdist(q) < 9 or in_crossing(q, 2) or not road_in.contains(q): continue
        d = math.hypot(b.x - a.x, b.y - a.y) or 1
        paint.append((q.x, q.y, (b.x - a.x) / d, (b.y - a.y) / d, 2.0, .11, 0))
for ring, c in zip(rings, curbs):                       # parking-bay edge line
    n = len(c["k"]); st = ring.length / n
    for i in range(0, n - 3, 3):
        if all(k == 1 for k in c["k"][i:i + 4]):
            q = ring.interpolate((i + 1.5) * st)
            a, b = ring.interpolate(i * st), ring.interpolate((i + 3) * st); d = math.hypot(b.x - a.x, b.y - a.y) or 1
            nx, nz = c["n"][(i + 1) * 2], c["n"][(i + 1) * 2 + 1]
            paint.append((q.x + nx * 2.2, q.y + nz * 2.2, (b.x - a.x) / d, (b.y - a.y) / d, d * .97, .10, 0))
for i, r in enumerate(R):                             # divider between the two carriageways of one street
    if not r["name"] or not r["one"]: continue
    s = 1.0
    while s < r["g"].length - 1:
        q = r["g"].interpolate(s); a, b = r["g"].interpolate(s - 1), r["g"].interpolate(s + 1); s += 1.5
        for j in rtree.query(q.buffer(9.5)):
            o = R[j]
            if j >= i or o["name"] != r["name"]: continue
            e = o["g"].interpolate(o["g"].project(q)); d = e.distance(q)
            if not 5 < d < 9.5 or jdist(q) < 9 or in_crossing(q, 1.5): continue
            m = Point((q.x + e.x) / 2, (q.y + e.y) / 2); L = math.hypot(b.x - a.x, b.y - a.y) or 1; dx, dz = (b.x - a.x) / L, (b.y - a.y) / L
            if abs((e.x - q.x) * dx + (e.y - q.y) * dz) > 1.2 or not road_in.contains(m): continue
            for off in (-.12, .12): paint.append((m.x - dz * off, m.y + dx * off, dx, dz, 1.52, .10, 0))
            break
for c in crossings:                                   # stop lines
    dx, dz = c["d"]; paint.append((c["p"].x - dx * 2.7, c["p"].y - dz * 2.7, -dz, dx, max(1, c["w"] - .8), .3, 0))

# ---------------------------------------------------------------- facades
tick('facades')
names = json.load(open("tools/shops.json"))
shops = []; blds = []
order = list(range(len(names))); rnd.shuffle(order); si = 0
for bi, b in enumerate(B):
    edges = []; ring = list(b["g"].exterior.coords)
    cx = b["g"].centroid
    streets = []
    for (ax, az), (bx, bz) in zip(ring, ring[1:]):
        L = math.hypot(bx - ax, bz - az)
        if L < .05: continue
        nx, nz = (bz - az) / L, -(bx - ax) / L                # outward for this orientation
        mx, mz = (ax + bx) / 2, (az + bz) / 2
        if b["g"].contains(Point(mx + nx * .05, mz + nz * .05)): nx, nz = -nx, -nz
        probe = LineString([(mx + nx * .25, mz + nz * .25), (mx + nx * 3.5, mz + nz * 3.5)])
        hit = [B[k] for k in btree.query(probe, predicate="intersects") if k != bi]
        party = any(h["g"].distance(Point(mx, mz)) < .6 and h["h"] >= b["h"] - 2.5 for h in hit)
        far = Point(mx + nx * 9, mz + nz * 9); ray = LineString([(mx, mz), (far.x, far.y)])
        face = ray.intersects(road) and not hit
        kind = 0 if party else 2 if face else 1               # 0 blind, 1 side/back, 2 street
        sid = -1
        if kind == 2:
            r = near_road(Point(mx + nx * 6, mz + nz * 6)); streets.append((L, r["name"]))
            if r["name"] in SHOPS and L > 4 and b["base"] < 1 and b["cls"] not in ("synagogue", "school") and jdist(Point(mx, mz)) > 0:
                n = max(1, int(L / rnd.uniform(5.2, 7.2))); w = L / n; sid = len(shops)
                for i in range(n):
                    u = (i + .5) * w; hero = r["name"] == "דיזנגוף"
                    k = order[si % len(order)]; si += 1
                    lit = 1 if rnd.random() < (.78 if hero else .5) else 0
                    shops.append((ax + (bx - ax) / L * u, az + (bz - az) / L * u, nx, nz, w, k, lit))
        edges.append((ax, az, bx, bz, nx, nz, kind, sid))
    main = max(streets, default=(0, ""))[1]
    blds.append(dict(e=[v for e in edges for v in (cm(e[0]), cm(e[1]), cm(e[2]), cm(e[3]), round(e[4], 3), round(e[5], 3), e[6], e[7])],
                     h=cm(b["h"]), b=cm(b["base"]), f=b["fl"], c=b["cls"], n=b["name"], s=main, a=round(b["g"].area),
                     r=[cm(v) for t in shapely.constrained_delaunay_triangles(b["g"]).geoms for c in list(shapely.geometry.polygon.orient(t, 1.0).exterior.coords)[:3] for v in c],
                     i=[[cm(v) for c in h.coords for v in c] for h in b["g"].interiors if Polygon(h).area > 4]))

# ---------------------------------------------------------------- light bake
tick('light bake')
RES = 1.75
wpx, hpx = int((x1 - x0) * RES), int((z1 - z0) * RES)
occ = Image.new("L", (wpx, hpx)); dr = ImageDraw.Draw(occ)
px = lambda x, z: ((x - x0) * RES, (z - z0) * RES)
for b in B:
    if b["base"] < 3.5: dr.polygon([px(*c) for c in b["g"].exterior.coords], fill=255)
occ = np.asarray(occ) > 0
light = np.zeros((hpx, wpx, 3), np.float32)
COL = [np.array([1.0, .72, .44]), np.array([.80, .90, 1.0])]
treearr = np.array([(t[0], t[1], t[2]) for t in trees])
def splat(x, z, col, power, rad, fwd=None):
    n = int(rad * RES); cxp, czp = px(x, z); ci, cj = int(cxp), int(czp)
    i0, i1, j0, j1 = max(0, ci - n), min(wpx, ci + n + 1), max(0, cj - n), min(hpx, cj + n + 1)
    if i1 <= i0 or j1 <= j0: return
    jj, ii = np.mgrid[j0:j1, i0:i1]; dx, dz = (ii + .5 - cxp) / RES, (jj + .5 - czp) / RES; d = np.hypot(dx, dz)
    ang = ((np.arctan2(dz, dx) / (2 * np.pi)) % 1.0 * 96).astype(int) % 96
    reach = np.full(96, rad)                           # 2-D visibility fan against buildings
    st = np.arange(.6, rad, .5)
    for a in range(96):
        th = (a + .5) / 96 * 2 * np.pi
        xi, zi = ((x + np.cos(th) * st - x0) * RES).astype(int), ((z + np.sin(th) * st - z0) * RES).astype(int)
        ok = (xi >= 0) & (xi < wpx) & (zi >= 0) & (zi < hpx)
        h = np.zeros(len(st), bool); h[ok] = occ[zi[ok], xi[ok]]
        k = np.flatnonzero(h)
        if len(k): reach[a] = st[k[0]] + 1.2
    fall = np.clip(1 - (d / rad) ** 2, 0, 1) ** 2
    if fwd is None: I = power * fall / (1 + (d / 6.0) ** 2) ** 1.2
    else:
        c = (dx * fwd[0] + dz * fwd[1]); I = power * fall * np.clip((c + .8) / (d + .8), 0, 1) / (1 + (d / 2.6) ** 2)
    I = I * (d < reach[ang])
    light[j0:j1, i0:i1] += I[..., None] * col
for x, z, nx, nz, w in lamps: splat(x + nx * 1.6, z + nz * 1.6, COL[w], 1.0, 24)
for x, z in beach: splat(x, z, COL[1], .55, 46)
for x, z, nx, nz, w, k, lit in shops:
    if lit:
        c = np.array([int(names[k]["color"][i:i + 2], 16) / 255 for i in (1, 3, 5)]) ** 1.6
        c = .55 * c + .45 * np.array([1, .82, .6]); splat(x + nx * .5, z + nz * .5, c, 1.25, 11, (nx, nz))
# foliage dapple + contact shade under cars, so the ground is never evenly lit
shade = Image.new("L", (wpx, hpx), 255); ds_ = ImageDraw.Draw(shade)
for x, z, s, _ in trees:
    for _ in range(int(34 * s)):
        a, d = rnd.uniform(0, 6.283), 3.6 * s * math.sqrt(rnd.random()); r = rnd.uniform(.35, .95)
        u, v = px(x + math.cos(a) * d, z + math.sin(a) * d); ds_.ellipse([u - r * RES, v - r * RES, u + r * RES, v + r * RES], fill=rnd.randint(120, 185))
shade = shade.filter(ImageFilter.GaussianBlur(.9)); ds_ = ImageDraw.Draw(shade)
for x, z, h, *_ in cars:
    fx, fz = math.sin(h), math.cos(h); q = [(x + fx * a * 2.15 + fz * b * .88, z + fz * a * 2.15 - fx * b * .88) for a, b in ((1, 1), (1, -1), (-1, -1), (-1, 1))]
    ds_.polygon([px(*c) for c in q], fill=26)
shade = np.asarray(shade.filter(ImageFilter.GaussianBlur(.8)), np.float32) / 255
light *= shade[..., None]
SCALE = 3.0
img = (np.sqrt(np.clip(light / SCALE, 0, 1)) * 255 + .5).astype(np.uint8)
Image.fromarray(img).save(f"{OUT}/light.webp", quality=92, method=6)

# ---------------------------------------------------------------- write
tick('write')
flat = lambda rows, f: [f[i](v) for r in rows for i, v in enumerate(r)]
r3 = lambda v: round(v, 3)
binary = bytearray()
def blob(a):
    while len(binary) % 4: binary.append(0)
    o = len(binary); binary.extend(a.tobytes()); return [o, len(a)]
def rel(key, v):                                       # tile-relative centimetres fit 16 bits
    i, j = map(int, key.split(",")); a = np.array(v, np.int32).reshape(-1, 2) - np.array([i, j]) * int(TILE * 100); return blob(a.reshape(-1).astype(np.int16))
bins = dict(ground={n: {k: rel(k, v) for k, v in g.items()} for n, g in ground.items()},
    curbs=[[blob(np.array(c["p"], np.int32)), blob(np.array(c["k"], np.uint8)), blob(np.array(np.array(c["n"]) * 10000, np.int16))] for c in curbs],
    paint=blob(np.array([[cm(q[0]), cm(q[1]), round(q[2] * 10000), round(q[3] * 10000), cm(q[4]), cm(q[5]), q[6]] for q in paint], np.int32).reshape(-1)))
open(f"{OUT}/ground.bin", "wb").write(bytes(binary))
json.dump(dict(
    attribution="© OpenStreetMap contributors, ODbL 1.0 (via Overture Maps 2026-12-16.0)",
    bounds=[cm(x0), cm(z0), cm(x1), cm(z1)], tile=int(TILE), lightScale=SCALE, bin=bins,
    buildings=blds, shops=flat(shops, [cm, cm, r3, r3, cm, int, int]),
    lamps=flat(lamps, [cm, cm, r3, r3, int]), trees=flat(trees, [cm, cm, r3, int]),
    signals=flat(signals, [cm, cm, r3, int]), cars=flat(cars, [cm, cm, r3, int, int]), props=flat(props, [cm, cm, r3, int]),
    crossings=[v for c in crossings for v in (cm(c["p"].x), cm(c["p"].y), r3(c["d"][0]), r3(c["d"][1]), cm(c["w"]))],
    streets=[dict(n=r["name"], w=cm(r["w"]), c=r["c"], o=int(r["one"]), p=[cm(v) for c in r["g"].coords for v in c]) for r in R],
), open(f"{OUT}/map.json", "w"), ensure_ascii=False, separators=(",", ":"))
json.dump(names, open(f"{OUT}/shops.json", "w"), ensure_ascii=False)
print("buildings", len(blds), "guessed floors", sum(b["guessed"] for b in B), "shops", len(shops), "lamps", len(lamps), "trees", len(trees),
      "cars", len(cars), "props", len(props), "signals", len(signals), "crossings", len(crossings), "sea m2", round(sea.area), "sand m2", round(sand.area), "bin", len(binary), "paint", len(paint), "medians", len(medians), "light", img.shape)
