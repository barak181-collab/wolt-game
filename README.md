# אחרי חצות (After Midnight)

A night street-racing game for the browser: wet city, tuned cars, drifting, rivals and police. Three.js, WebGL 2, no server.

```
npm install
npm run dev      # play at the printed address
npm test         # physics, city rules, traffic, police, events
npm run build    # static files in dist/
npm run pages    # the same in docs/, which GitHub Pages serves: run it before every push
node tools/shots.mjs shots            # screenshots of every scene
node tools/play.mjs --part=live       # real key presses in a browser (also: events, tiers)
node tools/black.mjs                  # no shown frame may be black while the resolution adapts
node tools/nan.mjs                    # looks for broken pixels in the HDR buffer
node tools/shops.mjs shots/shops      # every kind of shop from the road, sign and interior together
node tools/pits.mjs shots/pits        # drives past every workshop: repair, nitro, police
```

`src/core` is the game with no rendering and is what the tests cover. `src/render` draws it. `tools` rebuilds `public/assets` from its sources (see CREDITS.md).
