// OxiPNG: makes PNG files smaller without changing a single pixel
import init, { optimise_raw } from '@jsquash/oxipng/codec/pkg/squoosh_oxipng.js';
let ready;
export default async function optimise(imageData, level = 2) {
  ready ||= init(new URL('./squoosh_oxipng_bg.wasm', import.meta.url));
  await ready;
  return optimise_raw(imageData.data, imageData.width, imageData.height, level, false, true).buffer;
}
