# Newcomer

A short, web-based immigrant life simulation: about 15 minutes, one season per turn, one real-life situation per card.

*A game, not legal advice.*

## Develop

```sh
npm ci
npm run dev        # local server
npm test           # engine tests, content lint, 1,000 simulated runs
npm run build      # static site in dist/
```

## Where things live

- `content/`: all game content. Add an event card by adding a JSON file to `content/cards/`; no code change needed. Cite rule-based choices to an id in `content/sources.json`.
- `src/engine/`: pure game logic (no DOM).
- `src/ui/` and `src/main.ts`: rendering and localStorage saves.
