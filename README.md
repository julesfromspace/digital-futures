# Design for Digital Futures, landing page

```
npm install
npm run dev        # local preview
npm run build      # static site in dist/
```

Every push to `main` builds the site and publishes it to GitHub Pages (`.github/workflows/pages.yml`).

- `index.html`: all copy of the main page
- `research/index.html`: the Research & Publications page; its list comes from `src/content.js`
- `info/index.html`: the Info page; its opening with the flower is in `src/gl/bloom.js`, the professors' photos are in `src/assets/people`, their hover effect in `src/portrait.js`
- `imprint/index.html`: the Imprint page, based on the university's [legal notice](https://www.th-nuernberg.de/en/legal-notice/), with the credit for the sounds
- `src/content.js`: projects (placeholders!) and publications; `featured: true` shows a project in the large size
- `src/gradients.js`: the gradients shown as long as a project has no `image`
- `fonts/`: PP Mondwest, Px Grotesk, PP Neue Bit, and two free fonts for the logo; see the README there
- `public/og.png`: the logo on black, shown when a link to the site is shared; the tags with its full address are in the `<head>` of each page
- `src/stage.js`: scroll timing of hands and supernova (`CUES`), timing after the button (`SHOW`)
- `src/sound.js`: button hover, navigation hover and supernova sounds with their volume; the files are in `src/assets/sounds`
- `src/gl/hands.js`: hand poses (`POSES`)
- `src/gl/palette.js`: accent colours

Third party: three.js (MIT), Motion (MIT), WebXR generic hand mesh (MIT), Geist Mono (OFL).
