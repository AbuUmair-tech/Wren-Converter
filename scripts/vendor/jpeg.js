// MozJPEG encoder: smaller JPGs than the browser's own encoder at the same quality
import factory from '@jsquash/jpeg/codec/enc/mozjpeg_enc.js';
import { defaultOptions } from '@jsquash/jpeg/meta.js';
let mod;
export default async function encode(imageData, options = {}) {
  mod ||= factory({ noInitialRun: true });
  const m = await mod;
  const out = m.encode(imageData.data, imageData.width, imageData.height, { ...defaultOptions, ...options });
  if (!out) throw new Error('JPEG encoding failed');
  return out.buffer;
}
