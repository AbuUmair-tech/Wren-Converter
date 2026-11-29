// Runs the heavy image codecs off the main thread so the page stays responsive.
import * as codecs from './codecs.js';

self.onmessage = async ({ data: { id, op, args } }) => {
  try {
    const out = await codecs[op](...args);
    const transfer = [];
    if (out instanceof ArrayBuffer) transfer.push(out);
    else if (out?.png) transfer.push(out.png);
    self.postMessage({ id, out }, transfer);
  } catch (e) {
    self.postMessage({ id, error: e?.message || String(e) });
  }
};
