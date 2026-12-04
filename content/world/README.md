# Real-map worlds

`atlanta.json` is derived from OpenStreetMap: Midtown, Downtown, and Old Fourth Ward (bbox 33.745,-84.412 → 33.792,-84.360, which covers all of Georgia Tech), fetched once from the Overpass API on 2026-12-04 and converted with `scripts/osm_to_world.py`.

**Map data © OpenStreetMap contributors.** This file is a derived database and is available under the [Open Database License (ODbL) 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The game shows the credit on screen whenever the 3D city is visible.

To refresh it, re-run the Overpass query in the script's docstring and then the converter.
