"""Add sports and play places (golf, playgrounds, courts and fields, tracks, pools) to a world file.

Usage: python3 scripts/osm_leisure.py leisure.json content/world/atlanta.json

leisure.json is an Overpass `out geom` export of leisure=golf_course|playground|pitch|track|swimming_pool
for the same bbox as the world. Coordinates use the world's own origin, so they line up with the city.
Map data © OpenStreetMap contributors (ODbL).
"""
import json
import math
import sys

from osm_to_world import simplify

KINDS = {"golf_course": "golf", "playground": "play", "pitch": "pitch", "track": "track", "swimming_pool": "pool"}


def main(src, dst):
    world = json.load(open(dst))
    lat0, lon0 = world["origin"]
    kx = math.cos(math.radians(lat0)) * 111320

    def xz(lat, lon):
        return round((lon - lon0) * kx, 1), round((lat0 - lat) * 110540, 1)

    out = []
    for e in [e for f in src.split("+") for e in json.load(open(f))["elements"]]:
        t = e.get("tags", {})
        kind = KINDS.get(t.get("leisure", ""))
        if not kind:
            continue
        if e["type"] == "node":  # a playground mapped as a point: give it a small square
            x, z = xz(e["lat"], e["lon"])
            pts = [(x - 9, z - 9), (x + 9, z - 9), (x + 9, z + 9), (x - 9, z + 9)]
        else:
            pts = [xz(p["lat"], p["lon"]) for p in e.get("geometry", [])]
            if len(pts) > 2 and pts[0] == pts[-1]:
                pts = pts[:-1]
            pts = simplify(pts, 0.6)
        if len(pts) < 3:
            continue
        sport = t.get("sport", "").split(";")[0]
        out.append({"k": kind, "s": sport, "p": [c for p in pts for c in p]})
    world["leisure"] = out
    json.dump(world, open(dst, "w"), separators=(",", ":"))
    print(f"{len(out)} leisure places -> {dst}")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
