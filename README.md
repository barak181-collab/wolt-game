# Verdigrow (working title)

One-finger physics puzzle. Launch living seeds; whatever grows where they land stays for the next shot.
Ten levels, four seeds: vine (pulls the nearest beam), mushroom (bounces), root (lifts), gourd (rolls and crushes).

- `npm install`, then `npm run dev` to play on this network, `npm run build` for one self-contained `dist/index.html`
- `npm run check`: no-screen checks for every level; `npm run check -- 4 7` for some of them
- `npm run test:browser`: plays all levels by touch in phone-sized browsers (run `check` first); `node tools/browser.mjs phones` for the quick part
- `src/sim` physics only, no rendering · `src/game` rendering, sound, map, hints · `src/levels` level data · `reports` latest results
- Lettering: Grandstander, SIL Open Font License 1.1
