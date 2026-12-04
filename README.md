# Newcomer

A short, web-based immigrant life simulation. You open your offer letters, pick a degree and a city, and live ten years in seasons on a map of that city. At the end, the game shows which small choices quietly decided your life.

*A game, not legal advice.*

## Develop

```sh
npm ci
npm run dev        # local server
npm test           # engine tests, content lint, 2,000 simulated runs
npm run build      # static site in dist/
```

## Where things live

- `content/`: all game content, all text. No code change needed to add any of it.
  - `cards/*.json`: event cards. A choice can set a hidden flag; a later card with `reveal: { flag }` pays it off ("This goes back to…").
  - `backgrounds.json`, `offers.json`, `cities/*.json`, `endings.json`, `meta.json` (simplified economy and wait times).
  - `sources.json`: every `fact` cites one, marked `real` or `simplified`.
- The content linter (`npm test`) fails on unknown sources or places, and on any flag that is set but never read, or read but never set.
- `content/world/`: real-map 3D cities (Atlanta), derived from OpenStreetMap under the ODbL. See `content/world/README.md`.
- `src/engine/`: pure game logic (no DOM).
- `src/three/`: the papercraft 3D city (three.js): real streets and buildings, walking along the street graph.
- `src/ui/` and `src/main.ts`: rendering and localStorage saves.
