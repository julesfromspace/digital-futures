import hover from './assets/sounds/hover.mp3';
import nav from './assets/sounds/nav.mp3';
import supernova from './assets/sounds/supernova.mp3';

/* volume: 1 plays the file as it is, more makes a quiet file louder; skip: seconds of silence at the start of the file, left out so that the sound answers at once */
const SOUNDS = {
  hover: { url: hover, volume: 0.6, skip: 0.06 },
  nav: { url: nav, volume: 1.8, skip: 0.148 },
  supernova: { url: supernova, volume: 0.7, skip: 0 },
};

const ctx = window.AudioContext ? new AudioContext() : null;
const buffers = {};
if (ctx) {
  // browsers keep a page silent until the visitor clicks, taps or presses a key on it
  const wake = () => { if (ctx.state !== 'running') ctx.resume().catch(() => {}); };
  for (const type of ['pointerdown', 'click', 'keydown']) addEventListener(type, wake, { capture: true, passive: true });
}

/* Each page loads only the sounds it uses. */
export function loadSounds(...names) {
  if (!ctx) return;
  for (const name of names) {
    fetch(SOUNDS[name].url).then((r) => r.arrayBuffer()).then((data) => ctx.decodeAudioData(data))
      .then((buffer) => { buffers[name] = buffer; })
      .catch((err) => console.warn('Sound unavailable', name, err));
  }
}

/* Plays a sound and returns a function that fades it out early. While the page is still
   silenced nothing is started, otherwise it would all sound at once with the first click. */
export function playSound(name) {
  const buffer = buffers[name], { volume, skip } = SOUNDS[name];
  if (!buffer || ctx.state !== 'running') return () => {};
  const source = new AudioBufferSourceNode(ctx, { buffer }), gain = new GainNode(ctx, { gain: volume });
  source.connect(gain).connect(ctx.destination);
  source.start(0, skip);
  return () => {
    gain.gain.setTargetAtTime(0, ctx.currentTime, 0.08);
    source.stop(ctx.currentTime + 0.5);
  };
}
