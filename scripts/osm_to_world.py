"""Turn an Overpass `out geom` JSON export into the compact world file the 3D city loads.

Usage: python3 scripts/osm_to_world.py raw.json content/world/atlanta.json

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


def main(src, dst):
    els = json.load(open(src))["elements"]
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

    def node(p):
        key = (round(p[0]), round(p[1]))
        if key not in index:
            index[key] = len(nodes)
            nodes.append([key[0], key[1]])
        return index[key]

    for e in els:
        t = e.get("tags", {})
        if e["type"] == "node":
            if t.get("railway") == "station" and t.get("name"):
                x, z = xz(e["lat"], e["lon"])
                world["stations"].append({"name": t["name"], "x": x, "z": z})
            continue
        if "geometry" not in e:
            continue
        if "building" in t:
            p = pts(e)
            if len(p) >= 3:
                world["buildings"].append([height(t, e["id"])] + flat(p))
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
        elif t.get("railway") == "subway":
            world["rail"].append(flat(simplify([xz(q["lat"], q["lon"]) for q in e["geometry"]], 1)))

    world["labels"] = labels(els, xz)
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


def labels(els, xz):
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
        if length > 150:
            out.append({"name": name, "x": x, "z": z, "y": 3, "tier": tier, "street": True})
    return out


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
    main(sys.argv[1], sys.argv[2])
