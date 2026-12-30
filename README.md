# Verdigrow (working title)

One-finger physics puzzle. Seeds break nothing. Where one lands, a plant grows and stays, and the plants open the way to the rusty machines.

- **Vine** is a bridge: it grows level to the right, up to 7 m, and carries seeds along
- **Mushroom** is a trampoline
- **Root** takes apart every loose block within 2.1 m
- A machine is freed when a seed touches it; the measure of success is how much of the garden is in bloom. Unused seeds are sown at the end.
- Blocks: bamboo (light, snaps), clay pots (shatter when dropped), scrap iron (heavy, only roots move it). Soil and the old glasshouse frame never break.

Aiming: no pulling back. The finger leads a firefly, and the seed passes through it 0.6 s after launch (`src/game/aim.ts`). Bringing it back to the plant cancels.

Commands:

- `npm install`, then `npm run dev` to play on this network, `npm run build` for one self-contained `dist/index.html`
- `npm run check`: no-screen checks for every level (about 4 minutes); `npm run check -- 4 7` for some of them
- `npx tsx tools/every.ts`: fires every first shot the game can express, in every level, and fails if one of them wins
- `npm run test:browser`: plays all levels by touch in phone-sized browsers (run `check` first); `node tools/browser.mjs phones` for the quick part
- `src/sim` physics only, no rendering · `src/game` rendering, sound, map, hints · `src/levels` level data · `reports` latest results
- Lettering: Grandstander, SIL Open Font License 1.1
