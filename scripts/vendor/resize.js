// Lanczos3 resampling (from Squoosh), done in linear light with premultiplied alpha
// so edges stay crisp and transparent borders don't get dark fringes.
import init, { resize as wasmResize } from '@jsquash/resize/lib/resize/pkg/squoosh_resize.js';
let ready;
export default async function resize(imageData, width, height) {
  ready ||= init(new URL('./squoosh_resize_bg.wasm', import.meta.url));
  await ready;
  const out = wasmResize(new Uint8Array(imageData.data.buffer), imageData.width, imageData.height, width, height, 3, true, true);
  return new ImageData(new Uint8ClampedArray(out.buffer), width, height);
}
