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
             "buildings": [], "roads": [], "parks": [], "water": [], "rail": [], "stations": []}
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
        elif t.get("natural") == "water":
            p = pts(e)
            if len(p) >= 3:
                world["water"].append(flat(p))
        elif t.get("railway") == "subway":
            world["rail"].append(flat(simplify([xz(q["lat"], q["lon"]) for q in e["geometry"]], 1)))

    world["graph"] = {"nodes": nodes, "edges": sorted(edges)}
    json.dump(world, open(dst, "w"), separators=(",", ":"))
    print(f"{len(world['buildings'])} buildings, {len(world['roads'])} roads, {len(nodes)} graph nodes, "
          f"{len(world['stations'])} stations -> {dst}")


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
