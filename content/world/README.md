# Real-map worlds

`atlanta.json` is derived from OpenStreetMap: Midtown, Downtown, and Old Fourth Ward (bbox 33.745,-84.412 → 33.792,-84.360, which covers all of Georgia Tech), fetched once from the Overpass API on 2026-12-04 and converted with `scripts/osm_to_world.py`.

**Map data © OpenStreetMap contributors.** This file is a derived database and is available under the [Open Database License (ODbL) 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The game shows the credit on screen whenever the 3D city is visible.

To refresh it, re-run the Overpass query in the script's docstring and then the converter.

`memphis.json` is derived the same way: Downtown, the riverfront and Mud Island, the Medical District, and Midtown to Overton Park (bbox 35.115,-90.075 → 35.165,-89.985), stretched east along Poplar Avenue through East Memphis and Germantown to Collierville (a band about 3 km wide around Poplar), fetched on 2026-12-06. The two exports merge with `+`:

```
python3 scripts/osm_to_world.py raw.json+east.json content/world/memphis.json "Memphis Pyramid, The Peabody Memphis, Beale Street, National Civil Rights Museum, Crosstown Concourse, Brooks Museum of Art, Stax Museum, The Orpheum, Hernando de Soto Bridge, University of Tennessee Health Sciences Center, Collierville Square, Poplar Avenue"
python3 scripts/osm_leisure.py leisure.json+least.json content/world/memphis.json
```

`shanghai.json` is derived the same way: People's Square and Nanjing Road, the Bund, Lujiazui across the Huangpu, and Xujiahui with Jiao Tong University's Xuhui campus (bbox 31.188,121.428 → 31.250,121.512), fetched on 2026-12-07. Names use OSM's `name:en` where there is one, with the Chinese `name` kept as `name:zh`, before converting:

```
python3 scripts/osm_to_world.py raw_en.json content/world/shanghai.json "Oriental Pearl Tower, Shanghai Tower, People's Square, Nanjing Road Pedestrian Street, Shanghai Jiao Tong University (Xuhui Campus), Huangpu River, Jin Mao Tower, Xujiahui Park, Bund18"
```
