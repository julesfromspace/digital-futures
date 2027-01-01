/* Placeholders for project images: close-ups of the supernova's glow, fading into the night around it. */
import { PALETTE, hexRgb } from './gl/palette.js';

const [MAGENTA, CORAL, AMBER, STRAW, MINT, AQUA, PERIWINKLE, LAVENDER] = PALETTE;
const WHITE = '#FFFFFF';

// at: centre of the light, reach: how far it shines, both in percent of the image;
// then the colours from the centre outwards, each with its distance (0 to 1)
const GLOWS = [
  { at: [20, 118], reach: 138, colours: [[WHITE, 0], [AQUA, 0.26], [PERIWINKLE, 0.5], ['#2A2C78', 0.74], ['#0C0C22', 1]] },
  { at: [92, -12], reach: 152, colours: [[WHITE, 0], [STRAW, 0.1], [AMBER, 0.24], [CORAL, 0.4], [MAGENTA, 0.58], ['#4A1F78', 0.78], ['#150C24', 1]] },
  { at: [50, 120], reach: 126, colours: [[WHITE, 0], [LAVENDER, 0.28], [MAGENTA, 0.52], ['#5A1A5E', 0.76], ['#190B1C', 1]] },
  { at: [-14, 40], reach: 150, colours: [[WHITE, 0], [AQUA, 0.14], [PERIWINKLE, 0.32], [LAVENDER, 0.46], [MAGENTA, 0.62], ['#54173F', 0.82], ['#1C0A16', 1]] },
  { at: [110, 112], reach: 146, colours: [[WHITE, 0], [STRAW, 0.18], [MINT, 0.38], [AQUA, 0.56], ['#1E4B66', 0.78], ['#0A161E', 1]] },
];

const STOPS = 24, BLUR = 0.07; // the colours melt into each other, without visible rings

const colourAt = (colours, t) => {
  const i = Math.max(1, colours.findIndex(([, d]) => d >= Math.min(t, 1)));
  const [a, from] = colours[i - 1], [b, to] = colours[i], k = Math.max(0, (Math.min(t, 1) - from) / (to - from));
  const B = hexRgb(b);
  return hexRgb(a).map((v, c) => v + (B[c] - v) * k);
};
const melted = (colours, t) => {
  const sum = [0, 0, 0];
  let weight = 0;
  for (let o = -2; o <= 2; o += 0.25) {
    const w = Math.exp(-o * o);
    colourAt(colours, t + o * BLUR).forEach((v, c) => { sum[c] += v * w; });
    weight += w;
  }
  return `rgb(${sum.map((v) => ((v / weight) * 255).toFixed(1)).join(' ')})`;
};

export const gradient = (i) => {
  const { at: [x, y], reach, colours } = GLOWS[i % GLOWS.length];
  const stops = Array.from({ length: STOPS + 1 }, (_, n) => melted(colours, n / STOPS));
  return `radial-gradient(${reach}% ${reach}% at ${x}% ${y}%, ${stops})`;
};
