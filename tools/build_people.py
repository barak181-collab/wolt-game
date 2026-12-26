"""Builds the pedestrians in public/people from the CC0 MakeHuman data in the npm package ara3d-data.

    npm pack ara3d-data@1.4.0 && tar xzf ara3d-data-1.4.0.tgz      # data only, nothing in it is run
    python3 tools/build_people.py package/assets [name ...]

Each person: morph the anatomical base body, fit clothes, hair and shoes to it, bring the arms down from the A-pose,
bake ambient occlusion, pack every texture into one atlas, reduce the rig to 22 bones and write three levels of detail.
"""
import gzip, json, math, struct, subprocess, sys, os, tempfile
import numpy as np
from PIL import Image, ImageFilter
SRC, OUT = sys.argv[1], "public/people"
os.makedirs(OUT, exist_ok=True)

def pack(f):
    b = gzip.decompress(open(f"{SRC}/{f}.pack", "rb").read()); n = struct.unpack_from("<I", b, 4)[0]; h = json.loads(b[8:8 + n]); d = b[8 + n:]
    T = {"Float32Array": "<f4", "Uint32Array": "<u4", "Uint16Array": "<u2", "Uint8Array": "u1"}
    return h["meta"], {a["name"]: np.frombuffer(d, T[a["type"]], a["length"], a["offset"]) for a in h["arrays"]}
META, BASE = pack("base"); TM, TA = pack("targets")
BONES = META["bones"]; BI = {b["name"]: i for i, b in enumerate(BONES)}; PAR = [BI.get(b["parent"], -1) for b in BONES]
ORDER = []; seen = set()
def visit(i):
    if i in seen: return
    if PAR[i] >= 0: visit(PAR[i])
    seen.add(i); ORDER.append(i)
for i in range(len(BONES)): visit(i)
W = np.zeros((META["vertexCount"], len(BONES)), np.float32)
for v in range(len(W)):
    a, b = BASE["wOff"][v:v + 2]; W[v, BASE["wBone"][a:b]] = BASE["wVal"][a:b]
W /= np.maximum(W.sum(1, keepdims=True), 1e-6)

def target(name):
    if name not in TM["targets"]: raise KeyError(name)
    o, n, s = TM["targets"][name]; sl = slice(o, o + n)
    d = np.stack([(TA[k + "lo"][sl].astype(np.int32) | TA[k + "hi"][sl].astype(np.int32) << 8).astype(np.uint16).view(np.int16) for k in "xyz"], 1); d = np.cumsum(d, 0, dtype=np.int64).astype(np.int16) * s   # both streams are stored as differences
    return np.cumsum(TA["idx"][sl].astype(np.int64)), d
# ---------------------------------------------------------------- the final 22 bones
NAMES = ["pelvis", "spine", "chest", "neck", "head"] + [f"{b}.{s}" for s in "LR" for b in ("clav", "uarm", "farm", "hand", "thigh", "shin", "foot", "toe")] + ["prop"]
NI = {n: i for i, n in enumerate(NAMES)}
def reduce_name(n):
    s = n[-2:] if n[-2:] in (".L", ".R") else ""; b = n[:-2] if s else n
    for p, t in (("finger", "hand"), ("metacarpal", "hand"), ("wrist", "hand"), ("lowerarm", "farm"), ("upperarm", "uarm"), ("shoulder", "clav"), ("clavicle", "clav"), ("upperleg", "thigh"), ("lowerleg", "shin"), ("foot", "foot"), ("toe", "toe")):
        if b.startswith(p): return t + s
    if b in ("root", "pelvis"): return "pelvis"
    if b in ("spine05", "spine04"): return "spine"
    if b in ("spine03", "spine02", "spine01", "breast"): return "chest"
    if b in ("neck01", "neck02"): return "neck"
    return "head"
RED = np.array([NI[reduce_name(b["name"])] for b in BONES])
HEAD_OF = {"pelvis": "root____head", "spine": "spine04____head", "chest": "spine02____head", "neck": "neck01____head", "head": "neck03____head"}
for s in "LR": HEAD_OF.update({f"clav.{s}": f"clavicle.{s}____head", f"uarm.{s}": f"upperarm01.{s}____head", f"farm.{s}": f"lowerarm01.{s}____head", f"hand.{s}": f"wrist.{s}____head", f"thigh.{s}": f"upperleg01.{s}____head", f"shin.{s}": f"lowerleg01.{s}____head", f"foot.{s}": f"foot.{s}____head", f"toe.{s}": f"toe2-1.{s}____head"})

def rot_to(a, b):
    a, b = a / np.linalg.norm(a), b / np.linalg.norm(b); v = np.cross(a, b); c = a @ b; K = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]]); return np.eye(3) + K + K @ K / (1 + c)
def axis(u, a):
    u = u / np.linalg.norm(u); K = np.array([[0, -u[2], u[1]], [u[2], 0, -u[0]], [-u[1], u[0], 0]]); return np.eye(3) + math.sin(a) * K + (1 - math.cos(a)) * K @ K

# ---------------------------------------------------------------- the cast
L = lambda **k: k
CAST = [
    L(id="noam", sex="male", race="caucasian", age=.12, muscle=.55, weight=.45, skin="young_caucasian_male2", outfit="male_casualsuit04", shoes="shoes05", hair="short01", brow="eyebrow001", eye="brown", tall=1.80, tone=(.97, .90, .82), face={"nose/nose-hump-incr": .5, "chin/chin-width-incr": .3, "head/head-rectangular": .3}),
    L(id="maya", sex="female", race="caucasian", age=.08, muscle=.45, weight=.40, skin="young_caucasian_female", outfit="female_casualsuit01", shoes="shoes05", hair="ponytail01", brow="eyebrow006", eye="green", tall=1.68, tone=(.98, .86, .76), face={"head/head-oval": .5, "nose/nose-width1-decr": .3}),
    L(id="avi", sex="male", race="caucasian", age=.45, muscle=.5, weight=.72, skin="middleage_caucasian_male", outfit="male_casualsuit03", shoes="shoes01", hair="short04", brow="eyebrow003", eye="brown", tall=1.75, tone=(.94, .87, .80), face={"nose/nose-hump-incr": .6, "head/head-fat-incr": .4, "stomach/stomach-pregnant-incr": .18}),
    L(id="tigist", sex="female", race="african", age=.10, muscle=.5, weight=.42, skin="young_african_female", outfit="female_casualsuit02", shoes="shoes06", hair="afro01", brow="eyebrow004", eye="brown", tall=1.70, tone=(1.1, 1.06, 1.04), face={"head/head-oval": .4}),
    L(id="dawit", sex="male", race="african", age=.2, muscle=.62, weight=.45, skin="young_african_male", outfit="male_casualsuit05", shoes="shoes04", hair=None, brow="eyebrow002", eye="brown", tall=1.83, tone=(1.1, 1.05, 1.02), face={"chin/chin-width-incr": .3}),
    L(id="rina", sex="female", race="caucasian", age=.60, muscle=.42, weight=.62, skin="old_caucasian_female", outfit="female_elegantsuit01", shoes="shoes04", hair="toigo_curled_under_bob", brow="eyebrow007", eye="brown", tall=1.61, skirt=True, tone=(.98, .86, .76), dyehair=(.30, .20, .14), face={"head/head-round": .4}),
    L(id="yosef", sex="male", race="caucasian", age=.70, muscle=.42, weight=.58, skin="old_caucasian_male", outfit="male_casualsuit06", shoes="shoes01", hair="short02", brow="eyebrow003", eye="brownlight", tall=1.72, tone=(.95, .90, .85), dyehair=(.62, .61, .60), face={"nose/nose-hump-incr": .7, "ears/l-ear-scale-incr": .4, "ears/r-ear-scale-incr": .4, "stomach/stomach-pregnant-incr": .25}),
    L(id="lin", sex="female", race="asian", age=.10, muscle=.46, weight=.36, skin="young_asian_female", outfit="toigo_dress_with_tiered_skirt", shoes="shoes05", hair="long01", brow="eyebrow006", eye="brown", tall=1.65, skirt=True, tone=(.98, .90, .82), dyehair=(.10, .08, .07), face={}),
    L(id="noga", sex="female", race="caucasian", age=.22, muscle=.62, weight=.38, skin="middleage_caucasian_female", outfit="female_sportsuit01", shoes="shoes06", hair="rehmanpolanski_hair_bun_brown", brow="eyebrow004", eye="brown", tall=1.71, tone=(.93, .85, .77), face={"head/head-diamond": .4, "nose/nose-hump-incr": .35}),
    L(id="eli", sex="male", race="caucasian", age=.40, muscle=.45, weight=.85, skin="middleage_caucasian_male", outfit="male_casualsuit02", shoes="shoes02", hair=None, brow="eyebrow003", eye="brown", tall=1.77, tone=(.93, .86, .80), face={"head/head-round": .6, "head/head-fat-incr": .6, "nose/nose-scale-horiz-incr": .4, "stomach/stomach-pregnant-incr": .35}),
]
AW, AH = 2048, 2048
RECT = dict(outfit=(0, 0, 1024, 1024), head=(1024, 0, 816, 1424), body=(0, 1024, 512, 512), hair=(512, 1024, 512, 1024), shoes=(1024, 1424, 512, 512), brow=(1536, 1424, 256, 256), lash=(1792, 1424, 256, 256), eye=(1536, 1680, 256, 256), solid=(1792, 1680, 64, 64))
HEADUV = (.60, .16, .40, .70)                               # the part of the skin map that holds the head, top-left origin
_w = dict(shirt=[(0, 0, 1, .402), (.735, .57, 1, .87)], print=[(.70, .15, .88, .31)])
SHIRT = dict(male_casualsuit02=dict(shirt=[(0, 0, 1, .402), (.79, 0, 1, 1)], print=[(.49, .09, .63, .24), (.785, .06, .86, .42), (.85, .60, .90, .97)]), male_casualsuit04=dict(shirt=[(0, 0, 1, .405)], print=[(.49, .09, .63, .24)]), female_casualsuit01=_w, female_casualsuit02=_w, female_sportsuit01=dict(shirt=_w["shirt"], print=[]), male_casualsuit06=dict(shirt=[(0, 0, 1, .43)], print=[(.18, .10, .33, .19), (.43, .10, .66, .22)]))
PART = dict(skin=0, tint=1, cloth=2, hair=3, eye=4, shoe=5, screen=6)

def morph(o, blink=0):
    p = BASE["positions"].reshape(-1, 3).astype(np.float64).copy(); add = {}
    young, old = 1 - o["age"], o["age"]
    def mid(x): return (max(0, 1 - 2 * x), 1 - abs(2 * x - 1), max(0, 2 * x - 1))
    for ag, wa in (("young", young), ("old", old)):
        add[f"macrodetails/{o['race']}-{o['sex']}-{ag}"] = wa
        for mu, wm in zip(("minmuscle", "averagemuscle", "maxmuscle"), mid(o["muscle"])):
            for we, ww in zip(("minweight", "averageweight", "maxweight"), mid(o["weight"])): add[f"macrodetails/universal-{o['sex']}-{ag}-{mu}-{we}"] = wa * wm * ww
    add.update(o["face"]); add.update({f"expression/units/{o['race']}/{k}": v for k, v in {"eye-left-closure": .10 + blink * .90, "eye-right-closure": .10 + blink * .90, "eyebrows-left-inner-up": .25, "eyebrows-right-inner-up": .25, "mouth-corner-puller": .22, "mouth-compression": .12}.items()})
    for k, w in add.items():
        if w > 1e-4:
            try: i, d = target(k)
            except KeyError: print("  no target", k); continue
            p[i] += d * w
    return p

def fit(a, meta, p):
    r = a["refs"].reshape(-1, 3); w = a["weights"].reshape(-1, 3, 1); s = np.array([abs(p[e[0]][k] - p[e[1]][k]) / e[2] if e else 1.0 for k, e in enumerate(meta["scale"] or [None] * 3)])
    return (p[r] * w).sum(1) + a["offsets"].reshape(-1, 3) * s, r, w[:, :, 0]

def tris(a, sizes=None):
    """fan triangulation; returns (n, 3) corner indices into faceVerts"""
    s = a["faceSizes"] if sizes is None else sizes; o = np.concatenate([[0], np.cumsum(s)[:-1]]).astype(np.int64); f = []
    for n in range(3, int(s.max()) + 1):
        q = o[s >= n]; f.append(np.stack([q, q + n - 2, q + n - 1], 1))
    return np.concatenate(f), np.concatenate([np.flatnonzero(s >= n) for n in range(3, int(s.max()) + 1)])

def unbrand(im, name):
    """the scanned trainers carry real makers' marks: paint them out"""
    a = np.asarray(im).astype(np.float32).copy(); n = a.shape[0]; box = lambda x0, y0, x1, y1: (slice(int(y0 * n), int(y1 * n)), slice(int(x0 * n), int(x1 * n)))
    if name == "shoes05":
        for b in (box(.20, .525, .385, .725), box(.585, .545, .785, .705)):
            q = a[b]; lit_ = np.asarray(Image.fromarray(((q[..., :3].mean(2) > 150) * 255).astype(np.uint8)).filter(ImageFilter.MinFilter(9))) > 0; w = lit_[..., None].astype(np.float32); c = blur(q[..., :3] * w, 14) / np.maximum(blur(w, 14), .02); a[b][..., :3] = np.where(w > 0, q[..., :3], np.where(blur(w, 14) > .02, c, 196) + np.random.default_rng(2).normal(0, 5, q.shape[:2])[..., None])
        b = box(.255, .14, .325, .24); a[b] = np.array([38, 38, 44, 255])
        g = a[..., 1] > a[..., [0, 2]].max(2) * 1.18; a[g, :3] = a[g, :3].mean(1, keepdims=True) * .8
    if name == "shoes06":
        for (x, y), (u, v), (w, h) in (((.45, .785), (.55, .80), (.07, .05)), ((.45, .38), (.60, .30), (.13, .09))):
            x, y, u, v, w, h = [int(k * n) for k in (x, y, u, v, w, h)]; a[y:y + h, x:x + w] = a[v:v + h, u:u + w]
    return Image.fromarray(a.clip(0, 255).astype(np.uint8), "RGBA")

def plain(im, dye, box):
    """a printed shirt becomes plain cloth: the grey dye map with the print painted over by the cloth beside it"""
    a = np.asarray(im).copy(); g = np.asarray(dye.convert("L").resize(im.size, Image.LANCZOS)).astype(np.float32); n = a.shape[0]; rng = np.random.default_rng(3)
    x0, y0, x1, y1 = [int(v * n) for v in box["shirt"][0]]; q = g[y0:y1, x0:x1]; box = dict(box, mid=float(np.median(q[q < 240])))
    for x0, y0, x1, y1 in box["print"]:
        x0, y0, x1, y1 = [int(v * n) for v in (x0, y0, x1, y1)]; yy, xx = np.mgrid[y0:y1, x0:x1]; t = ((xx - x0) / (x1 - x0)); l, r_ = g[y0:y1, x0 - 24:x0 - 4].mean(1, keepdims=True), g[y0:y1, x1 + 4:x1 + 24].mean(1, keepdims=True); g[y0:y1, x0:x1] = l * (1 - t) + r_ * t + rng.normal(0, 3, (y1 - y0, x1 - x0))
    for x0, y0, x1, y1 in box["shirt"]:
        x0, y0, x1, y1 = [int(v * n) for v in (x0, y0, x1, y1)]; q = g[y0:y1, x0:x1]; q = q * 178 / box['mid']; q = np.where(q > 200, 182 + (q - 200) * .2, q); a[y0:y1, x0:x1, :3] = (q * 1.22).clip(0, 255)[..., None]
    return Image.fromarray(a, "RGBA")

def img(kind, name):
    for e in ("jpg", "png"):
        f = f"{SRC}/textures/{kind}_{name}.{e}"
        if os.path.exists(f): return Image.open(f).convert("RGBA")
    raise FileNotFoundError(name)

def blur(x, r):
    for ax in (0, 1):
        n = x.shape[ax]; c = np.concatenate([np.zeros_like(x.take([0], ax)), np.cumsum(x, ax, dtype=np.float64)], ax); i = np.arange(n); a, b = np.maximum(i - r, 0), np.minimum(i + r + 1, n); x = (c.take(b, ax) - c.take(a, ax)) / (2 * r + 1)
    return x.astype(np.float32)

def bleed(im):
    """spread colour under the transparent texels so that mip levels keep the right edge colour"""
    a = np.asarray(im).astype(np.float32); al = a[..., 3:] / 255; c = a[..., :3] * al; w = al.copy(); out, ow = c.copy(), w.copy()
    for r in (2, 6, 20, 60):
            c2, w2 = blur(c, r), blur(w, r); m = ow < .004; out = np.where(m, c2, out); ow = np.where(m, w2, ow)
    rgb = np.where(ow > 1e-4, out / np.maximum(ow, 1e-4), a[..., :3]); rgb = np.where(al > .5, a[..., :3], rgb)
    return Image.fromarray(np.concatenate([rgb.clip(0, 255), a[..., 3:]], 2).astype(np.uint8), "RGBA")

def occlusion(P, N, T, ref, rays=56, reach=.45):
    """ambient occlusion per vertex by marching rays through a 12 mm voxel shell of the body"""
    h = .012; lo = ref.min(0) - .5; dim = np.ceil((ref.max(0) + .5 - lo) / h).astype(int); g = np.zeros(dim, bool)
    A, B, C = ref[T[:, 0]], ref[T[:, 1]], ref[T[:, 2]]
    m = 6
    for i in range(m + 1):
        for j in range(m + 1 - i): q = ((A + (B - A) * i / m + (C - A) * j / m - lo) / h).astype(int); g[q[:, 0], q[:, 1], q[:, 2]] = True
    k = np.arange(rays) + .5; ph = np.arccos(1 - 2 * k / rays); th = np.pi * (1 + 5 ** .5) * k; D = np.stack([np.cos(th) * np.sin(ph), np.cos(ph), np.sin(th) * np.sin(ph)], 1)
    vis = np.zeros(len(P)); tot = np.zeros(len(P)); st = np.arange(2.6 * h, reach, h * .9)
    for d in D:
        c = N @ d; on = c > .08; q = P[on] + N[on] * h * 1.1; hit = np.zeros(on.sum())
        for s in st:
            x = ((q + d * s - lo) / h).astype(int); np.clip(x, 0, np.array(dim) - 1, out=x); hit = np.maximum(hit, g[x[:, 0], x[:, 1], x[:, 2]] * (1 - s / reach) ** .7)
        vis[on] += c[on] * (1 - hit); tot[on] += c[on]
    # the pavement below
    return (vis / np.maximum(tot, 1e-6)).clip(0, 1) * (.72 + .28 * np.clip(P[:, 1] / .5, 0, 1))

def build(o):
    print(o["id"]); p = morph(o); shut = morph(o, 1); J = lambda k, q: q[META["joints"][k]].mean(0)
    faces, fid = tris(BASE, np.full(len(BASE["faceVerts"]) // 4, 4, np.uint8)); reg = BASE["regions"]; fv = BASE["faceVerts"].astype(np.int64); fu = BASE["faceUVs"]; uv = BASE["uvs"].reshape(-1, 2)
    pieces = []; gone = np.zeros(len(p), bool)
    def proxy(f, kind):
        meta, a = pack(f"proxies/{f}"); q, r, w = fit(a, meta, p); t, ti = tris(a); wt = (W[r] * w[:, :, None]).sum(1); wt = np.maximum(wt, 0); wt /= np.maximum(wt.sum(1, keepdims=True), 1e-6)
        gone[a["deleteVerts"].astype(np.int64)] = True; pieces.append(dict(kind=kind, P=q, S=fit(a, meta, shut)[0] if kind == "lash" else q, W=wt, v=a["faceVerts"].astype(np.int64)[t], u=a["uvs"].reshape(-1, 2)[a["faceUVs"].astype(np.int64)[t]], meta=meta)); return pieces[-1]
    proxy(f"outfit_{o['outfit']}", "outfit"); proxy(f"shoes_{o['shoes']}", "shoes"); o["hair"] and proxy(f"hair_{o['hair']}", "hair"); proxy(f"eyebrows_{o['brow']}", "brow"); proxy("eyelashes_eyelashes01", "lash"); proxy("eyes_low-poly", "eye")
    t = fv[faces]; ok = (reg[t] != 255).all(1) & ~gone[t].all(1); u = uv[fu.astype(np.int64)[faces]]
    if ok.sum() < 200: raise SystemExit("body went missing")
    pieces.insert(0, dict(kind="skin", P=p, S=shut, W=W, v=t[ok], u=u[ok]))
    # ---- out of the A-pose: arms down, forearms a little forward, fingers curled
    R = {i: np.eye(3) for i in range(len(BONES))}; head = [J(b["head"], p) for b in BONES]
    G = [None] * len(BONES); M = [None] * len(BONES)
    for i in ORDER:
        n = BONES[i]["name"]; par = PAR[i]; Gp, Mp = (G[par], M[par]) if par >= 0 else (np.eye(3), np.zeros(3)); side = 1 if n.endswith(".L") else -1; l = np.eye(3); s = n[-2:]
        want = None
        if n.startswith("clavicle"): l = axis(np.array([0, 0, 1.0]), -side * .10)
        if n.startswith("shoulder01"): l = axis(np.array([0, 0, 1.0]), -side * .16)
        if n.startswith("upperleg01"): want = (Gp @ (J(f"foot{s}____head", p) - head[i]), np.array([side * -.015, -1, (J(f"foot{s}____head", p) - head[i])[2] / 8]))
        if n.startswith("foot"): l = axis(np.array([0, 1.0, 0]), side * .06) @ Gp.T
        if n.startswith("upperarm01"): want = (Gp @ (J(f"lowerarm01{s}____head", p) - head[i]), np.array([side * .17, -1, -.03]))
        if n.startswith("lowerarm01"): want = (Gp @ (J(f"wrist{s}____head", p) - head[i]), np.array([side * .02, -1, .24]))
        if want: l = rot_to(*want)
        if n.startswith("wrist"):
            f = Gp @ (J(f"finger3-1{s}____head", p) - head[i]); l = rot_to(f, np.array([-side * .03, -1, .16])); a_, b_ = [Gp @ J(f"finger{k}-1{s}____head", p) for k in (2, 5)]; k_ = l @ (a_ - b_); ax = l @ (f / np.linalg.norm(f)); k_ = k_ - ax * (k_ @ ax); w_ = np.array([-side * .25, 0, 1.0]); w_ = w_ - ax * (w_ @ ax); k_, w_ = k_ / np.linalg.norm(k_), w_ / np.linalg.norm(w_); l = axis(ax, math.atan2(np.cross(k_, w_) @ ax, k_ @ w_)) @ l
        g = l @ Gp
        if n.startswith("finger") and n[6] != "1":
            k = int(n[6]); j = int(n[8]); wr = BI[f"wrist{s}"]; across = G[wr] @ (J(f"finger2-1{s}____head", p) - J(f"finger5-1{s}____head", p)); g = axis(across, -side * (.10 + .045 * k) * (1 if j < 3 else .7)) @ Gp
        if n.startswith("finger1-1"): d = Gp @ (J(f"finger1-3{s}____head", p) - head[i]); d /= np.linalg.norm(d); g = rot_to(d, d * .55 + np.array([side * -.10, -.45, .12])) @ Gp
        G[i] = g; M[i] = Mp + Gp @ (head[i] - (head[par] if par >= 0 else np.zeros(3))) if par >= 0 else head[i]
    G = np.array(G); M = np.array(M); H = np.array(head); off = M - np.einsum("nij,nj->ni", G, H)
    pose = lambda P, w: np.einsum("vb,bij,vj->vi", w, G, P, optimize=True) + w @ off
    posed = {k: M[BI[HEAD_OF[k].split("____")[0]]] for k in HEAD_OF}
    ends = {f"tip.{s}": (pose(p, W)[META["joints"][f"finger3-1.{s}____tail"]]).mean(0) for s in "LR"}
    out = next(q for q in pieces if q["kind"] == "outfit"); oq = pose(out["P"], out["W"])[np.unique(out["v"])]; shoe = next(q for q in pieces if q["kind"] == "shoes"); hem = oq[:, 1].min(); sole = pose(shoe["P"], shoe["W"])[np.unique(shoe["v"])][:, 1].min()
    for q in pieces:
        y = pose(q["P"], q["W"])[q["v"]]
        if hem - sole < 2 and q["kind"] in ("skin", "shoes"): keep = (y[:, :, 1] < hem + .35).any(1) | (np.abs(y[:, :, 0]) > 1.6 * (1 if q["kind"] == "skin" else 9)).any(1) | (y[:, :, 1] > posed["pelvis"][1] - 1).any(1)   # socks and shins inside the trouser legs
        elif o.get("skirt") and q["kind"] == "skin": w = q["W"][q["v"]][:, :, [i for i, b in enumerate(BONES) if b["name"].startswith(("upperleg", "pelvis", "root"))]].sum((1, 2)) / 3; keep = ~((w > .5) & (y[:, :, 1] > hem + (-.04 if o["outfit"].startswith("f") else 2.2)).all(1))
        else: continue
        q["v"], q["u"] = q["v"][keep], q["u"][keep]
    allP = []
    for q in pieces: q["Q"] = pose(q["P"], q["W"]); q["B"] = pose(q["S"], q["W"]) - q["Q"]; allP.append(q["Q"][np.unique(q["v"])])
    allP = np.concatenate(allP); floor = allP[:, 1].min(); top = np.concatenate([q["Q"][np.unique(q["v"])] for q in pieces if q["kind"] == "skin"])[:, 1].max(); K = o["tall"] / (top - floor); fix = lambda x: (x - np.array([0, floor, posed["pelvis"][2]])) * K
    joints = {k: fix(v) for k, v in posed.items()}; joints.update({k: fix(v) for k, v in ends.items()})
    # ---- textures and corner data
    atlas = Image.new("RGBA", (AW, AH), (128, 128, 128, 255)); nrm = Image.new("RGB", (AW // 2, AH // 2), (128, 128, 255))
    def lay(im, key, size=None): x, y, w, h = RECT[key]; atlas.paste(im.resize((w, h), Image.LANCZOS), (x, y))
    skin = img("skin", o["skin"]); skin = Image.fromarray((np.asarray(skin) * np.array([*o["tone"], 1.0])).clip(0, 255).astype(np.uint8), "RGBA"); s = skin.size[0]; hx, hy, hw, hh = HEADUV
    lay(skin.crop((int(hx * s), int(hy * s), int((hx + hw) * s), int((hy + hh) * s))), "head"); lay(skin, "body")
    fit_im = img("outfit", o["outfit"]); fit_im = plain(fit_im, img("outfit", o["outfit"] + ("" if o["outfit"].endswith("06") else "_dye")), SHIRT[o["outfit"]]) if o["outfit"] in SHIRT else fit_im; fit_im.putalpha(Image.fromarray(np.asarray(fit_im)[..., 3])); lay(bleed(fit_im) if np.asarray(fit_im)[..., 3].min() < 250 else fit_im, "outfit")
    lay(unbrand(img("outfit", o["shoes"]), o["shoes"]), "shoes"); o["hair"] and lay(bleed(img("hair", o["hair"])), "hair"); b = np.asarray(img("eyebrows", o["brow"])).astype(np.float32).copy(); b[..., 3] = 255 * (b[..., 3] / 255) ** .62; b[..., :3] = np.array(o.get("browcolor", (34, 24, 18))); lay(bleed(Image.fromarray(b.astype(np.uint8), "RGBA")), "brow"); lay(bleed(img("eyelashes", "eyelashes01")), "lash"); e = np.asarray(img("eyes", o["eye"])).astype(np.float32); e[..., :3] = (e[..., :3] * 1.06).clip(0, 255); lay(Image.fromarray(e.astype(np.uint8), "RGBA"), "eye")
    x, y, w, h = RECT["solid"]; atlas.paste((255, 255, 255, 255), (x, y, x + w, y + h))
    for kind, key, name in (("outfit", "outfit", o["outfit"]), ("outfit", "shoes", o["shoes"])):
        f = f"{SRC}/textures/{kind}_{name}_normal.jpg"; x, y, w, h = [v // 2 for v in RECT[key]]
        if os.path.exists(f): nrm.paste(Image.open(f).convert("RGB").resize((w, h), Image.LANCZOS), (x, y))
    def corner(u, key, box=(0, 0, 1, 1)):
        x, y, w, h = RECT[key]; a = np.stack([(u[..., 0] - box[0]) / box[2], ((1 - u[..., 1]) - box[1]) / box[3]], -1); pad = .002; a = a.clip(pad, 1 - pad); return np.stack([(x + a[..., 0] * w) / AW, (y + a[..., 1] * h) / AH], -1)
    VP, VN, VU, VW, VK, TT, VB = [], [], [], [], [], [], []; base = 0
    for q in pieces:
        Q = fix(q["Q"]); v, u = q["v"], q["u"]; n = np.zeros_like(Q); fn = np.cross(Q[v[:, 1]] - Q[v[:, 0]], Q[v[:, 2]] - Q[v[:, 0]])
        # vertices that share a place share a normal
        key = np.unique(np.round(Q * 2e4).astype(np.int64), axis=0, return_inverse=True)[1].reshape(-1); acc = np.zeros((key.max() + 1, 3))
        for k in range(3): np.add.at(acc, key[v[:, k]], fn)
        n = acc[key]; n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9); kind = q["kind"]
        if kind == "skin":
            inh = ((u[..., 0] > HEADUV[0] + .002) & ((1 - u[..., 1]) > HEADUV[1] + .004) & ((1 - u[..., 1]) < HEADUV[1] + HEADUV[3] - .004)).all(1); U = np.where(inh[:, None, None], corner(u, "head", HEADUV), corner(u, "body")); part = np.zeros(len(v), int)
        elif kind == "outfit":
            U = corner(u, "outfit"); c = u.mean(1) % 1; part = np.full(len(v), PART["cloth"])
            for x0, y0, x1, y1 in SHIRT.get(o["outfit"], {}).get("shirt", []): part[(c[:, 0] >= x0) & (c[:, 0] <= x1) & (1 - c[:, 1] >= y0) & (1 - c[:, 1] <= y1)] = PART["tint"]
        else: U = corner(u, dict(shoes="shoes").get(kind, kind)); part = np.full(len(v), PART[dict(hair="hair", brow="hair", lash="hair", eye="eye", shoes="shoe")[kind]])
        w22 = np.zeros((len(Q), 22), np.float32)
        for b in range(len(BONES)): w22[:, RED[b]] += q["W"][:, b]
        if kind == "outfit" and o.get("skirt"):            # a skirt hangs from both thighs instead of being torn between them
            hip = joints["thigh.L"][1]; k = np.clip((hip + .02 - Q[:, 1]) / .10, 0, 1); side = np.clip(Q[:, 0] / (.10 if o['outfit'].startswith('f') else .26) + .5, 0, 1); sk = np.zeros_like(w22); d = np.clip((hip - Q[:, 1]) / (.16 if o['outfit'].startswith('f') else .45), 0, 1) * (.99 if o["outfit"].startswith("f") else .62); sk[:, NI["thigh.L"]] = side * d; sk[:, NI["thigh.R"]] = (1 - side) * d; sk[:, NI["pelvis"]] = 1 - d; w22 = w22 * (1 - k[:, None]) + sk * k[:, None]
        if kind in ("hair",):
            low = np.clip((joints["head"][1] + .02 - Q[:, 1]) / .12, 0, 1)[:, None]; hd = np.zeros_like(w22); hd[:, NI["head"]] = 1; ch = np.zeros_like(w22); ch[:, NI["chest"]] = 1; w22 = hd * (1 - low * .75) + ch * low * .75
        if kind in ("brow", "lash", "eye"): w22[:] = 0; w22[:, NI["head"]] = 1
        flat = v.reshape(-1); fk = np.repeat(part, 3); dat = np.concatenate([flat[:, None], np.round(U.reshape(-1, 2) * 65535).astype(np.int64), fk[:, None]], 1); un, inv = np.unique(dat, axis=0, return_inverse=True); inv = inv.reshape(-1)
        VP.append(Q[un[:, 0]]); VB.append(q["B"][un[:, 0]] * K); VN.append(n[un[:, 0]]); VU.append(un[:, 1:3]); VW.append(w22[un[:, 0]]); VK.append(un[:, 3]); TT.append(inv.reshape(-1, 3) + base); base += len(un)
    # a phone in the right hand; it is scaled away unless somebody is reading it
    hand, tip = joints["hand.R"], joints["tip.R"]; c = hand + (tip - hand) * .80 + np.array([.016, 0, .012]); joints["prop"] = c; box = np.array([[a, b, d] for a in (-.5, .5) for b in (-.5, .5) for d in (-.5, .5)]) * [.009, .148, .072]
    for f, nn, pt in (((0, 1, 3, 2), (-1, 0, 0), "shoe"), ((4, 6, 7, 5), (1, 0, 0), "screen"), ((0, 4, 5, 1), (0, -1, 0), "shoe"), ((2, 3, 7, 6), (0, 1, 0), "shoe"), ((0, 2, 6, 4), (0, 0, -1), "shoe"), ((1, 5, 7, 3), (0, 0, 1), "shoe")):
        VP.append(c + box[list(f)]); VB.append(np.zeros((4, 3))); VN.append(np.tile(np.array(nn, float), (4, 1))); x, y, w, h = RECT["solid"]; VU.append(np.tile(np.round(np.array([(x + w / 2) / AW, (y + h / 2) / AH]) * 65535).astype(np.int64), (4, 1)) + (np.array([[0, 0], [0, 1], [1, 1], [1, 0]]) * 200 if pt == "screen" else 0)); ww = np.zeros((4, 22), np.float32); ww[:, 21] = 1; VW.append(ww); VK.append(np.full(4, PART["screen"] if pt == "screen" else 7)); TT.append(np.array([[0, 1, 2], [0, 2, 3]]) + base); base += 4
    P, N, U, Wt, K_, T, Bl = [np.concatenate(z) for z in (VP, VN, VU, VW, VK, TT, VB)]
    solid = K_ != PART["hair"]; body = np.isin(K_, [0, 1, 2, 5]); arm = Wt[:, [i for i, n in enumerate(NAMES) if n[:4] in ("farm", "hand")]].sum(1) > .5; ao = np.ones(len(P))
    for grp, by in ((~arm, ~arm), (arm, Wt[:, [i for i, n in enumerate(NAMES) if n[:4] in ("uarm", "farm", "hand")]].sum(1) > .3)): ao[grp] = occlusion(P[grp], N[grp], T[(body & by)[T].all(1)], ref=P)   # arms swing, so they and the trunk leave no shade on each other
    e = K_ == 4; ao = .10 + .90 * ao ** .85; ao[K_ >= 6] = 1; ao[e] = .90 - .45 * np.clip(N[e, 1] + .15, 0, 1)
    print(f"  {len(P)} vertices {len(T)} triangles, ao {ao.min():.2f}..{ao.mean():.2f}")
    order = np.argsort(-Wt, 1)[:, :4]; w4 = np.take_along_axis(Wt, order, 1); w4 /= w4.sum(1, keepdims=True); w8 = np.floor(w4 * 255 + .5).astype(int); w8[:, 0] += 255 - w8.sum(1)
    # ---- hand over to meshoptimizer for the levels of detail, then write
    with tempfile.TemporaryDirectory() as d:
        P.astype("<f4").tofile(f"{d}/p"); N.astype("<f4").tofile(f"{d}/n"); (U / 65535).astype("<f4").tofile(f"{d}/u"); K_.astype("u1").tofile(f"{d}/k"); T.astype("<u4").tofile(f"{d}/i")
        subprocess.run(["node", "tools/decimate.mjs", d, "99999", "7500", "1500"], check=True); lods = [np.fromfile(f"{d}/o{k}", "<u4") for k in range(3)]
    q = np.concatenate([np.round(P / 2.4 * 32767).astype("<i2"), np.zeros((len(P), 1), "<i2")], 1); head = dict(joints={k: [round(float(x), 5) for x in v] for k, v in joints.items()}, scale=2.4, lods=[]); blob = b""
    for li, ix in enumerate(lods):
        used, inv = np.unique(ix, return_inverse=True); rec = dict(v=len(used), i=len(ix), at=len(blob))
        for arr in (q[used], np.concatenate([np.round(N[used] * 127).astype("i1"), np.round(ao[used, None] * 127).astype("i1")], 1), U[used].astype("<u2"), order[used].astype("u1"), w8[used].astype("u1"), np.concatenate([K_[used, None], np.zeros((len(used), 3), int)], 1).astype("u1"), inv.reshape(-1).astype("<u2")) + ((np.concatenate([np.round(Bl[used] / .03 * 127).clip(-127, 127), np.zeros((len(used), 1))], 1).astype("i1"),) if li == 0 else ()):
            b = arr.tobytes(); blob += b + b"\0" * (-len(b) % 4)
        head["lods"].append(rec)
    h = json.dumps(head, separators=(",", ":")).encode(); h += b" " * (-len(h) % 4)
    open(f"{OUT}/{o['id']}.bin", "wb").write(struct.pack("<I", len(h)) + h + blob)
    if o.get("dyehair"):
        x, y, w, h_ = RECT["hair"]; c = atlas.crop((x, y, x + w, y + h_)); a = np.asarray(c).astype(np.float32); lum = (a[..., :3] @ [.3, .6, .1])[..., None]; a[..., :3] = (lum / max(1, lum[a[..., 3] > 128].mean()) * np.array(o["dyehair"]) * 255).clip(0, 255); atlas.paste(Image.fromarray(a.astype(np.uint8), "RGBA"), (x, y))
    atlas.save(f"{OUT}/{o['id']}.webp", quality=86, method=6, exact=True); nrm.save(f"{OUT}/{o['id']}_n.webp", quality=84, method=6)
    print("  lods", [len(l) // 3 for l in lods], os.path.getsize(f"{OUT}/{o['id']}.bin") // 1024, "KB +", os.path.getsize(f"{OUT}/{o['id']}.webp") // 1024, "KB +", os.path.getsize(f"{OUT}/{o['id']}_n.webp") // 1024, "KB")

if __name__ == "__main__":
    want = [a for a in sys.argv[2:] if "=" not in a]; change = dict(a.split("=") for a in sys.argv[2:] if "=" in a)   # e.g. tigist hair=afro01 id=trial
    for o in CAST:
        if not want or o["id"] in want: build({**o, **change})
