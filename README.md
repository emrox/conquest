# Conquest Browser Edition

A browser version of Conquest v2.1, the 1994 DOS strategy game by David Burns.
Two to eight commanders, human or computer, fight over a map in the style of Risk.
Computer commanders play balanced, aggressive or defensive.

![Crimson attacks from the Western United States in round 5 on the World map](docs/screenshot.webp)

## Run it

```bash
npm install
npm run dev
```

Vite prints the address, usually `http://localhost:5173`.

`npm run build` writes a static site to `dist/` that any web server can host. The
game has no backend and no runtime dependencies. It saves after every action in the
browser's `localStorage`.

## How to play

Each turn has three phases:

1. **Placement.** Deploy your new armies. You get a third of your territory count, at
   least 2, plus a bonus for each region you hold completely and 2 for each capital.
2. **Attack.** Click one of your territories with at least 2 armies, then an outlined
   enemy neighbour. Each click is one battle. After a conquest you choose how many
   armies move in. One always stays behind.
3. **Free move.** Move armies once between two neighbouring territories you own, or
   end your turn.

You win by conquering the whole map. You can also play for a share of the
territories, or for the lead after a set number of rounds. **How to play** on the
setup screen, or **Rules** during a game, explains the five ways to score an attack
and the other campaign rules.

## Maps

- **World** has 42 territories in 6 regions.
- **Europe** has 27 territories in 7 regions.
- **Random map** draws a new map from your settings: 12 to 60 territories, the share
  of water, regions, land shape and sea routes. Wasteland, capitals, wrap-around edges,
  mixed territory sizes and climates are optional. The same settings and seed always
  give the same map.

World and Europe are drawn from [Natural Earth](https://www.naturalearthdata.com)
data, which is in the public domain.

## Development

```bash
npm test           # rules, maps, computer players and rendering
npm run typecheck
```

`src/game/` holds the rules, maps and computer players and never touches the DOM.
`src/ui/` draws the screens. [AGENTS.md](./AGENTS.md) describes the architecture and
the rules to keep when changing it.

## Credits

David Burns wrote the original Conquest. Its files are not part of this repository.
The typeface is [Archivo](https://github.com/Omnibus-Type/Archivo), under the
[SIL Open Font License](src/assets/archivo-LICENSE.txt).
