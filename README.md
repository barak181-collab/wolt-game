# Verdigrow (working title)

One-finger physics puzzle. Launch living seeds; whatever grows where they land stays for the next shot.

- `npm install`, then `npm run dev` to play on this network, `npm run build` for one self-contained `dist/index.html`
- `npm run check`: no-screen checks for every level (stability, repeatability, share of single shots that win, proof it can be won)
- `npm run test:browser`: plays the built game by touch in a phone-sized browser (run `check` first)
- `src/sim` physics only, no rendering · `src/game` rendering, sound, feel · `src/levels` level data · `reports` latest results
