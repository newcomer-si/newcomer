"""Turn an Overpass `out geom` JSON export into the compact world file the 3D city loads.

Usage: python3 scripts/osm_to_world.py raw.json[+more.json] content/world/atlanta.json ["Famous Place, Another Street"]

The optional last argument lists names that always get a tag, even from the sky (Beale Street, the Pyramid).

Map data © OpenStreetMap contributors, available under the Open Database License (ODbL).
The output is a derived database and stays under the ODbL; the game shows the credit on screen.

Coordinates are local meters around the area's center: x east, z south (three.js style), 1 decimal.
"""
import json
import math
import sys

ROAD_WIDTH = {"motorway": 14, "trunk": 12, "primary": 10, "secondary": 8, "tertiary": 7,
              "residential": 5.5, "unclassified": 5, "pedestrian": 4}
NO_WALK = {"motorway", "trunk"}


def main(src, dst, famous=""):
    # Several exports (a city core plus a corridor out to the suburbs) merge into one map.
    seen, els = set(), []
    for f in src.split("+"):
        for e in json.load(open(f))["elements"]:
            if (e["type"], e["id"]) not in seen:
                seen.add((e["type"], e["id"]))
                els.append(e)
    lats = [p["lat"] for e in els for p in e.get("geometry", [])]
    lons = [p["lon"] for e in els for p in e.get("geometry", [])]
    lat0, lon0 = (min(lats) + max(lats)) / 2, (min(lons) + max(lons)) / 2
    kx = math.cos(math.radians(lat0)) * 111320

    def xz(lat, lon):
        return round((lon - lon0) * kx, 1), round((lat0 - lat) * 110540, 1)

    def pts(e):
        out = [xz(p["lat"], p["lon"]) for p in e["geometry"]]
        if len(out) > 2 and out[0] == out[-1]:
            out = out[:-1]
        return simplify(out, 0.8)

    def flat(ps):
        return [c for p in ps for c in p]

    world = {"attribution": "Map data © OpenStreetMap contributors (ODbL)", "origin": [lat0, lon0],
             "buildings": [], "roads": [], "parks": [], "water": [], "rail": [], "stations": [], "campus": []}
    nodes, index, edges = [], {}, set()
    bxs = [xz(p["lat"], p["lon"]) for e in els if "building" in e.get("tags", {}) for p in e.get("geometry", [])]
    box = (min(p[0] for p in bxs) - 600, min(p[1] for p in bxs) - 600, max(p[0] for p in bxs) + 600, max(p[1] for p in bxs) + 600)

    def node(p):
        key = (round(p[0]), round(p[1]))
        if key not in index:
            index[key] = len(nodes)
            nodes.append([key[0], key[1]])
        return index[key]

    for e in els:
        t = e.get("tags", {})
        if e["type"] == "node":
            if t.get("place") in ("city", "town") and t.get("name"):  # Germantown: a name over the whole town
                x, z = xz(e["lat"], e["lon"])
                world.setdefault("towns", []).append({"name": t["name"], "x": x, "z": z})
            if t.get("railway") == "station" and t.get("name"):
                x, z = xz(e["lat"], e["lon"])
                world["stations"].append({"name": t["name"], "x": x, "z": z})
            continue
        if e["type"] == "relation":
            # Multipolygons: the Mississippi in Memphis, campuses drawn in parts. Outer rings only,
            # cut to the area around the buildings so a river doesn't run off the paper for miles.
            key = "water" if t.get("natural") == "water" else "campus" if t.get("amenity") == "university" else None
            if key:
                for ring in rings(e, xz):
                    p = clip(simplify(ring, 0.8), box)
                    if len(p) >= 3:
                        world[key].append(flat(p))
            continue
        if "geometry" not in e:
            continue
        if "building" in t:
            p = pts(e)
            if len(p) >= 3:
                h = height(t, e["id"])
                roof = t.get("roof:shape") == "pyramidal" and number(t.get("roof:height"))
                if roof:  # the Memphis Pyramid: walls (if any) under a real pyramid
                    world.setdefault("pyramids", []).append([round(h - roof, 1), roof] + flat(p))
                    if h - roof < 1:
                        continue
                    h = round(h - roof, 1)
                world["buildings"].append([h] + flat(p))
        elif "highway" in t:
            kind = t["highway"]
            raw = [xz(q["lat"], q["lon"]) for q in e["geometry"]]
            world["roads"].append([ROAD_WIDTH.get(kind, 5)] + flat(simplify(raw, 0.5)))
            if kind not in NO_WALK:
                ids = [node(p) for p in raw]
                for a, b in zip(ids, ids[1:]):
                    if a != b:
                        edges.add((min(a, b), max(a, b)))
        elif t.get("leisure") == "park":
            p = pts(e)
            if len(p) >= 3:
                world["parks"].append(flat(p))
        elif t.get("amenity") == "university":
            p = pts(e)
            if len(p) >= 3:
                world["campus"].append(flat(p))
        elif t.get("natural") == "water":
            p = pts(e)
            if len(p) >= 3:
                world["water"].append(flat(p))
        elif t.get("railway") in ("subway", "tram"):
            world["rail"].append(flat(simplify([xz(q["lat"], q["lon"]) for q in e["geometry"]], 1)))

    world["labels"] = labels(els, xz, [f.strip() for f in famous.split(",") if f.strip()])
    world["labels"] += [{"name": t["name"], "x": t["x"], "z": t["z"], "y": 90, "tier": 0} for t in world.pop("towns", [])]
    world["graph"] = {"nodes": nodes, "edges": sorted(edges)}
    json.dump(world, open(dst, "w"), separators=(",", ":"))
    print(f"{len(world['buildings'])} buildings, {len(world['roads'])} roads, {len(nodes)} graph nodes, "
          f"{len(world['stations'])} stations -> {dst}")


KEY_WORDS = ("stadium", "arena", "aquarium", "theatre", "theater", "museum", "center", "centre", "plaza",
             "tower", "hall", "library", "capitol", "university", "college", "church", "cathedral", "market",
             "station", "hotel", "park", "garden")
# Names that don't help you find your way (or that nobody would call a place).
BORING = ("parking", " deck", "garage", "detention", "jail", "substation", "warehouse", "loading", "utility",
          "chiller", "maintenance", "storage")
ROAD_TIER = {"motorway": 1, "trunk": 1, "primary": 1, "secondary": 1, "tertiary": 2}


def labels(els, xz, famous=()):
    """Names you'd recognize: landmarks always, more as you zoom in, plus main street names.

    tier 0 = always shown, 1 = mid zoom, 2 = close up. y = where the tag floats (just above the roof).
    """
    out, seen = [], set()

    def centroid(geom):
        ps = [xz(p["lat"], p["lon"]) for p in geom]
        return sum(p[0] for p in ps) / len(ps), sum(p[1] for p in ps) / len(ps), ps

    def area(ps):
        return abs(sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(ps, ps[1:] + ps[:1]))) / 2

    # Campuses and stadiums: always shown, by the name people say ("Georgia Tech").
    for e in els:
        t = e.get("tags", {})
        if not t.get("name") or not (t.get("amenity") == "university" or t.get("leisure") == "stadium"):
            continue
        geom = e.get("geometry") or [p for m in e.get("members", []) if m.get("role") in ("outer", "") for p in m.get("geometry", [])]
        if not geom:
            continue
        x, z, ps = centroid(geom)
        uni = t.get("amenity") == "university"
        if area(ps) < (40000 if uni else 9000):  # skip tiny "campuses" and school gyms
            continue
        # "Georgia Tech" yes; "GSU", "CAU" no: a short name must be words people say.
        short = t.get("short_name", "")
        name = short if uni and " " in short else t["name"]
        if name in seen or any(math.hypot(l["x"] - x, l["z"] - z) < 400 and l.get("campus") == uni for l in out):
            continue
        seen.add(name)
        out.append({"name": name, "x": round(x, 1), "z": round(z, 1), "y": 40, "tier": 0, "campus": uni})

    places = []
    for e in els:
        t = e.get("tags", {})
        name = t.get("name")
        if not name or "geometry" not in e or any(b in name.lower() for b in BORING):
            continue
        if "building" in t or t.get("leisure") == "park":
            x, z, ps = centroid(e["geometry"])
            h = height(t, e["id"]) if "building" in t else 0
            a = area(ps)
            score = h * 3 + math.sqrt(a) + (250 if any(k in name.lower() for k in KEY_WORDS) else 0)
            places.append((score, name, round(x, 1), round(z, 1), round(h + 12, 1)))
    places.sort(reverse=True)
    for i, (score, name, x, z, y) in enumerate(places):
        if name in seen:
            continue
        seen.add(name)
        tier = 0 if len([1 for l in out if l["tier"] == 0 and "campus" not in l]) < 18 else 1 if i < 140 else 2
        out.append({"name": name, "x": x, "z": z, "y": y, "tier": tier})
        if len(out) >= 360:
            break

    # One tag per named street, in the middle of its longest stretch.
    best = {}
    for e in els:
        t = e.get("tags", {})
        name, kind = t.get("name"), t.get("highway")
        if not name or kind not in ROAD_TIER or "geometry" not in e:
            continue
        ps = [xz(p["lat"], p["lon"]) for p in e["geometry"]]
        length = sum(math.hypot(b[0] - a[0], b[1] - a[1]) for a, b in zip(ps, ps[1:]))
        if length > best.get(name, (0,))[0]:
            mid = ps[len(ps) // 2]
            best[name] = (length, mid, ROAD_TIER[kind])
    for name, (length, (x, z), tier) in best.items():
        if length > 150 or name in famous:
            out.append({"name": name, "x": x, "z": z, "y": 3, "tier": tier, "street": True})

    # The places everyone knows are always tagged, even if they're small or the list was full.
    for name in famous:
        have = [l for l in out if l["name"] == name]
        if not have:
            e = next((e for e in els if e.get("tags", {}).get("name") == name and "geometry" in e), None)
            if not e:
                print(f"famous name not found: {name}")
                continue
            x, z, _ = centroid(e["geometry"])
            t = e["tags"]
            have = [{"name": name, "x": round(x, 1), "z": round(z, 1), "y": round(height(t, e["id"]) + 12, 1) if "building" in t else 12}]
            out.append(have[0])
        for l in have:
            l["tier"] = 0
    return out


def rings(rel, xz):
    """Join a multipolygon's outer member ways end to end into closed rings."""
    parts = [[xz(p["lat"], p["lon"]) for p in m["geometry"]] for m in rel.get("members", [])
             if m.get("role") == "outer" and m.get("geometry")]
    out = []
    while parts:
        ring = parts.pop(0)
        grown = True
        while ring[0] != ring[-1] and grown:
            grown = False
            for i, q in enumerate(parts):
                if q[0] == ring[-1]:
                    ring += q[1:]
                elif q[-1] == ring[-1]:
                    ring += q[::-1][1:]
                elif q[-1] == ring[0]:
                    ring = q[:-1] + ring
                elif q[0] == ring[0]:
                    ring = q[::-1][:-1] + ring
                else:
                    continue
                parts.pop(i)
                grown = True
                break
        if ring[0] == ring[-1]:
            out.append(ring[:-1])
    return out


def clip(ps, box):
    """Sutherland–Hodgman: cut a polygon to an axis-aligned box (x0, z0, x1, z1)."""
    for axis, lim, keep_above in ((0, box[0], True), (0, box[2], False), (1, box[1], True), (1, box[3], False)):
        if not ps:
            break
        inside = (lambda p: p[axis] >= lim) if keep_above else (lambda p: p[axis] <= lim)
        out = []
        for a, b in zip(ps, ps[1:] + ps[:1]):
            if inside(b):
                if not inside(a):
                    out.append(cross(a, b, axis, lim))
                out.append(b)
            elif inside(a):
                out.append(cross(a, b, axis, lim))
        ps = out
    return ps


def cross(a, b, axis, lim):
    t = (lim - a[axis]) / (b[axis] - a[axis])
    return tuple(round(a[k] + (b[k] - a[k]) * t, 1) for k in (0, 1))


def number(v):
    try:
        return round(float(v.split()[0]), 1)
    except (AttributeError, ValueError):
        return None


def height(t, seed):
    """Real height when OSM has it; otherwise levels × 3.2 m; otherwise a plausible low-rise."""
    try:
        return round(float(t["height"].split()[0]), 1)
    except (KeyError, ValueError):
        pass
    try:
        return round(float(t["building:levels"]) * 3.2, 1)
    except (KeyError, ValueError):
        return 6 + (seed * 2654435761 % 7)  # 6–12 m, stable per building


def simplify(ps, tol):
    """Douglas–Peucker."""
    if len(ps) < 3:
        return ps
    (ax, az), (bx, bz) = ps[0], ps[-1]
    dx, dz = bx - ax, bz - az
    n = math.hypot(dx, dz) or 1
    i, d = max(((k, abs(dz * (px - ax) - dx * (pz - az)) / n) for k, (px, pz) in enumerate(ps[1:-1], 1)),
               key=lambda kv: kv[1])
    if d <= tol:
        return [ps[0], ps[-1]]
    return simplify(ps[: i + 1], tol)[:-1] + simplify(ps[i:], tol)


if __name__ == "__main__":
    main(*sys.argv[1:4])
