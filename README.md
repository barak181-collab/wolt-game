# Verdigrow (working title)

One-finger physics puzzle. Seeds break nothing. A seed grows exactly where it lands (only a bridge carries it on), the plant stays, and the plants open the way to the rusty machines.

- **Vine** is a bridge: it grows level to the right, up to 7 m, and carries seeds along
- **Mushroom** throws every seed that lands on it in the same jump, up and to the right (`JUMP` in `src/sim/sim.ts`)
- **Root** takes apart every loose block within 2.1 m
- A machine is freed when a seed touches it; the measure of success is how much of the garden is in bloom. Unused seeds are sown at the end.
- Blocks: bamboo (light, snaps), clay pots (shatter when dropped), scrap iron (heavy, only roots move it). Soil and the old glasshouse frame never break.

Aiming: no pulling back. The firefly sits right under the finger, and the seed passes through it 0.6 s after launch (`src/game/aim.ts`). The screen shows the path, what will grow at its end and the jump off a mushroom. Bringing it back to the plant cancels; a stray tap does nothing.

Help: the bulb explains the next step from where the player stands (`src/game/solver.ts` plays every answer to the end before showing it), a second tap shows the exact spot. Levels 1 to 4 explain themselves. After three losses a level can be skipped. After changing a level run `npm run hints` to refresh `src/levels/hints.json`.

Commands:

- `npm install`, then `npm run dev` to play on this network, `npm run build` for one self-contained `dist/index.html`
- `npm run check`: no-screen checks for every level (about 4 minutes); `npm run check -- 4 7` for some of them
- `npx tsx tools/naive.ts`: plays like a beginner who drags straight to the arrow, with a clumsy thumb; fails under 80% wins (60% in the last level)
- `npx tsx tools/every.ts`: fires every first shot the game can express, in every level, and fails if one of them wins
- `npm run test:browser`: plays all levels by touch in phone-sized browsers (run `check` first); `node tools/browser.mjs phones` for the quick part
- `src/sim` physics only, no rendering · `src/game` rendering, sound, map, hints · `src/levels` level data · `reports` latest results
- Lettering: Grandstander, SIL Open Font License 1.1
