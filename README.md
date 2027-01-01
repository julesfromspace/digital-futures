# Design for Digital Futures, landing page

```
npm install
npm run dev        # local preview
npm run build      # static site in dist/
```

Every push to `main` builds the site and publishes it to GitHub Pages (`.github/workflows/pages.yml`).

- `index.html`: all copy of the main page
- `research/index.html`: the Research & Publications page; its list comes from `src/content.js`
- `info/index.html`: the Info page; the professors' photos are in `src/assets/people`, their hover effect in `src/portrait.js`
- `src/content.js`: projects (placeholders!) and publications; `featured: true` shows a project in the large size
- `fonts/`: PP Mondwest, Px Grotesk and PP Neue Bit, see the README there
- `src/stage.js`: scroll timing of hands, supernova and bloom (`CUES`), timing after the button (`SHOW`)
- `src/sound.js`: button hover and supernova sounds with their volume; the files are in `src/assets/sounds`
- `src/gl/hands.js`: hand poses (`POSES`)
- `src/gl/palette.js`: accent colours

Third party: three.js (MIT), Motion (MIT), WebXR generic hand mesh (MIT), Geist Mono (OFL).
