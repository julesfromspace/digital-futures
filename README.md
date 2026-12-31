# Design for Digital Futures, landing page

```
npm install
npm run dev        # local preview
npm run build      # static site in dist/
npx vite build --mode single   # one self-contained file in dist-single/
```

Every push to `main` builds the site and publishes it to GitHub Pages (`.github/workflows/pages.yml`).

- `index.html`: all copy
- `src/content.js`: projects (placeholders!) and publications
- `fonts/`: PP Mondwest, Px Grotesk and PP Neue Bit, see the README there
- `src/stage.js`: scroll timing of hands, supernova and bloom (`CUES`)
- `src/gl/hands.js`: hand poses (`POSES`)
- `src/gl/palette.js`: accent colours

Third party: three.js (MIT), WebXR generic hand mesh (MIT), Geist Mono (OFL).
