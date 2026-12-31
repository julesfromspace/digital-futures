// Accent colours sampled from the "glitch forest" reference.
export const PALETTE = [
  '#E650C8', // magenta
  '#F0707C', // coral
  '#F2B45E', // amber
  '#E8DC82', // straw
  '#7FE3B4', // mint
  '#6CDDE6', // aqua
  '#7C90E8', // periwinkle
  '#A99AF0', // lavender
];
export const DEEP = ['#335D73', '#486495', '#5E4F8E', '#3F8576'];

const f = (h) => [1, 3, 5].map((i) => (parseInt(h.slice(i, i + 2), 16) / 255).toFixed(4)).join(',');
// GLSL lookup, display-referred (no colour management in the pixel passes)
export const PALETTE_GLSL = /* glsl */ `
const vec3 PAL[8] = vec3[8](${PALETTE.map((h) => `vec3(${f(h)})`).join(',')});
vec3 pal(float i){ return PAL[int(mod(i, 8.0))]; }
float h11(float p){ p = fract(p * .1031); p *= p + 33.33; p *= p + p; return fract(p); }
float h21(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec2 h22(vec2 p){ vec3 q = fract(vec3(p.xyx) * vec3(.1031,.1030,.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
`;
export const hexRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
