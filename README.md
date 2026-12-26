# אחרי חצות (After Midnight)

A night street-racing game for the browser: wet city, tuned cars, drifting, rivals and police. Three.js, WebGL 2, no server.

```
npm install
npm run dev      # play at the printed address
npm test         # physics, city rules, traffic, police, events
npm run build    # static files in dist/
node tools/shots.mjs shots   # screenshots of every scene
```

`src/core` is the game with no rendering and is what the tests cover. `src/render` draws it. `tools` rebuilds `public/assets` from its sources (see CREDITS.md).
