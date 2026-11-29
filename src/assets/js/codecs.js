// Heavy image work that needs no DOM, so it can run in a Web Worker (codec-worker.js)
// and keep the page responsive. Every function takes and returns plain pixel data:
// { data: Uint8ClampedArray (RGBA), width, height }.

const VENDOR = '/assets/vendor/';
const libs = {};
const load = (name) => (libs[name] ||= import(`${VENDOR}${name}.js`));

/** MozJPEG. q is 0..1 */
export async function jpeg(img, q) {
  const { default: enc } = await load('jpeg');
  return enc(img, { quality: Math.round(q * 100) });
}

/** Lossless PNG optimisation (OxiPNG). Pixels are not changed at all. */
export async function oxipng(img, level = 2) {
  const { default: opt } = await load('oxipng');
  return opt(img, level);
}

/** Lanczos3 resampling in linear light */
export async function resize(img, width, height) {
  const { default: rs } = await load('resize');
  const out = await rs(new ImageData(new Uint8ClampedArray(img.data), img.width, img.height), width, height);
  return { data: out.data, width, height };
}

// ------------------------------------------------------------ palette PNG

let crcTable;
function crc32(bytes, start, end) {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crcTable[n] = c >>> 0; }
  }
  let c = 0xffffffff;
  for (let i = start; i < end; i++) c = crcTable[(c ^ bytes[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Write an indexed PNG. palette: Uint8Array of RGBA quads, index: one byte per pixel */
async function writeIndexed(width, height, palette, index) {
  const { deflate } = await load('pako');
  const n = palette.length / 4;
  const depth = n <= 2 ? 1 : n <= 4 ? 2 : n <= 16 ? 4 : 8;
  const perByte = 8 / depth;
  const rowLen = Math.ceil(width / perByte);
  const raw = new Uint8Array((rowLen + 1) * height);
  for (let y = 0; y < height; y++) {
    const o = y * (rowLen + 1) + 1, src = y * width;
    if (depth === 8) raw.set(index.subarray(src, src + width), o);
    else for (let x = 0; x < width; x++) raw[o + ((x / perByte) | 0)] |= index[src + x] << (8 - depth * (1 + (x % perByte)));
  }
  const chunks = [];
  const chunk = (type, body) => {
    const u = new Uint8Array(12 + body.length), v = new DataView(u.buffer);
    v.setUint32(0, body.length);
    for (let i = 0; i < 4; i++) u[4 + i] = type.charCodeAt(i);
    u.set(body, 8);
    v.setUint32(8 + body.length, crc32(u, 4, 8 + body.length));
    chunks.push(u);
  };
  const ihdr = new Uint8Array(13), iv = new DataView(ihdr.buffer);
  iv.setUint32(0, width); iv.setUint32(4, height); ihdr[8] = depth; ihdr[9] = 3;
  chunk('IHDR', ihdr);
  const plte = new Uint8Array(n * 3);
  let lastAlpha = -1;
  for (let i = 0; i < n; i++) {
    plte[i * 3] = palette[i * 4]; plte[i * 3 + 1] = palette[i * 4 + 1]; plte[i * 3 + 2] = palette[i * 4 + 2];
    if (palette[i * 4 + 3] < 255) lastAlpha = i;
  }
  chunk('PLTE', plte);
  if (lastAlpha >= 0) chunk('tRNS', Uint8Array.from({ length: lastAlpha + 1 }, (_, i) => palette[i * 4 + 3]));
  chunk('IDAT', deflate(raw, { level: 9, memLevel: 9 }));
  chunk('IEND', new Uint8Array(0));
  const total = 8 + chunks.reduce((a, c) => a + c.length, 0);
  const out = new Uint8Array(total);
  out.set([137, 80, 78, 71, 13, 10, 26, 10]);
  let p = 8;
  for (const c of chunks) { out.set(c, p); p += c.length; }
  return out.buffer;
}

/** Up to `limit` distinct colours, or null if there are more */
function exactPalette(data, limit) {
  const u32 = new Uint32Array(data.buffer, data.byteOffset, data.length / 4);
  const seen = new Map();
  for (let i = 0; i < u32.length; i++) {
    let v = u32[i];
    if ((v >>> 24) === 0) v = 0; // all fully transparent pixels are the same colour
    if (!seen.has(v)) { if (seen.size >= limit) return null; seen.set(v, seen.size); }
  }
  return seen;
}

// Sort so translucent entries come first: then the tRNS chunk can stop early
const sortPalette = (pal) => pal.sort((a, b) => (a[3] === 255) - (b[3] === 255) || a[3] - b[3]);

/**
 * Reduce to `colors` colours (if needed) and write an indexed PNG.
 * Images that already have few colours (screenshots, icons, logos) are written losslessly.
 * Returns { png: ArrayBuffer, image: the pixels as they now look, lossless }
 */
export async function png8(img, colors = 256, dither = true) {
  const { data, width: w, height: h } = img;
  const n = w * h;

  const exact = exactPalette(data, colors);
  if (exact) {
    const entries = sortPalette([...exact.keys()].map((v) => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, v >>> 24]));
    const pos = new Map(entries.map((e, i) => [((e[3] << 24) | (e[2] << 16) | (e[1] << 8) | e[0]) >>> 0, i]));
    const u32 = new Uint32Array(data.buffer, data.byteOffset, n);
    const index = new Uint8Array(n);
    for (let i = 0; i < n; i++) { const v = u32[i]; index[i] = pos.get((v >>> 24) === 0 ? 0 : v); }
    return { png: await writeIndexed(w, h, Uint8Array.from(entries.flat()), index), image: null, lossless: true };
  }

  // Palette from a sample of the pixels (Wu's method), which is fast even for large photos
  const Q = await load('quant');
  const step = Math.max(1, Math.floor(n / 250000));
  const sample = new Uint8ClampedArray(Math.ceil(n / step) * 4);
  let hasClear = false;
  for (let i = 0, j = 0; i < n; i += step, j += 4) { const k = i * 4; sample[j] = data[k]; sample[j + 1] = data[k + 1]; sample[j + 2] = data[k + 2]; sample[j + 3] = data[k + 3]; }
  for (let i = 3; i < data.length; i += 4) if (data[i] === 0) { hasClear = true; break; }
  const pc = Q.utils.PointContainer.fromUint8Array(sample, sample.length / 4, 1);
  const pal = Q.buildPaletteSync([pc], { colorDistanceFormula: 'euclidean-bt709', paletteQuantization: 'wuquant', colors: hasClear ? colors - 1 : colors });
  let entries = pal.getPointContainer().getPointArray().map((p) => [p.r, p.g, p.b, p.a]);
  if (hasClear) entries.push([0, 0, 0, 0]);
  entries = sortPalette(entries);
  const P = Float32Array.from(entries.flat());
  const m = entries.length;
  const clearIdx = entries.findIndex((e) => e[3] === 0);

  // Nearest palette colour, weighted for how the eye sees brightness, with a cache
  const cache = new Int16Array(1 << 20).fill(-1);
  const nearest = (r, g, b, a) => {
    const key = ((r >> 3) << 15) | ((g >> 3) << 10) | ((b >> 3) << 5) | (a >> 3);
    let best = cache[key];
    if (best >= 0) return best;
    let bd = Infinity;
    for (let i = 0; i < m; i++) {
      const dr = P[i * 4] - r, dg = P[i * 4 + 1] - g, db = P[i * 4 + 2] - b, da = P[i * 4 + 3] - a;
      const d = 0.299 * dr * dr + 0.587 * dg * dg + 0.114 * db * db + da * da;
      if (d < bd) { bd = d; best = i; }
    }
    cache[key] = best;
    return best;
  };

  // Floyd–Steinberg error diffusion, serpentine, slightly damped so flat areas stay clean
  const index = new Uint8Array(n);
  const out = new Uint8ClampedArray(n * 4);
  const DAMP = 0.8;
  const cl = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);
  let cur = new Float32Array((w + 2) * 4), next = new Float32Array((w + 2) * 4);
  for (let y = 0; y < h; y++) {
    const ltr = (y & 1) === 0;
    for (let s = 0; s < w; s++) {
      const x = ltr ? s : w - 1 - s;
      const k = (y * w + x) * 4, e = (x + 1) * 4;
      if (data[k + 3] === 0 && clearIdx >= 0) { index[y * w + x] = clearIdx; continue; }
      const r = cl(data[k] + cur[e]), g = cl(data[k + 1] + cur[e + 1]), b = cl(data[k + 2] + cur[e + 2]), a = cl(data[k + 3] + cur[e + 3]);
      const i = nearest(r | 0, g | 0, b | 0, a | 0);
      index[y * w + x] = i;
      out[k] = P[i * 4]; out[k + 1] = P[i * 4 + 1]; out[k + 2] = P[i * 4 + 2]; out[k + 3] = P[i * 4 + 3];
      if (!dither) continue;
      const er = (r - P[i * 4]) * DAMP, eg = (g - P[i * 4 + 1]) * DAMP, eb = (b - P[i * 4 + 2]) * DAMP, ea = (a - P[i * 4 + 3]) * DAMP;
      const f = ltr ? 4 : -4;
      cur[e + f] += er * 0.4375; cur[e + f + 1] += eg * 0.4375; cur[e + f + 2] += eb * 0.4375; cur[e + f + 3] += ea * 0.4375;
      next[e - f] += er * 0.1875; next[e - f + 1] += eg * 0.1875; next[e - f + 2] += eb * 0.1875; next[e - f + 3] += ea * 0.1875;
      next[e] += er * 0.3125; next[e + 1] += eg * 0.3125; next[e + 2] += eb * 0.3125; next[e + 3] += ea * 0.3125;
      next[e + f] += er * 0.0625; next[e + f + 1] += eg * 0.0625; next[e + f + 2] += eb * 0.0625; next[e + f + 3] += ea * 0.0625;
    }
    [cur, next] = [next, cur];
    next.fill(0);
  }
  return { png: await writeIndexed(w, h, P.length ? Uint8Array.from(entries.flat()) : new Uint8Array(4), index), image: { data: out, width: w, height: h }, lossless: false };
}

// ------------------------------------------------------------ how alike two images look

/**
 * Structural similarity of two same-sized images, measured on brightness at half size
 * (closer to how people actually look at photos than a pixel-by-pixel comparison).
 * Transparent areas are judged over mid grey. Returns { mean, p1 } where p1 is the
 * score of the worst 1% of 8×8 blocks, which catches damage confined to one spot.
 */
export function similarity(a, b) {
  const { width: w, height: h } = a;
  const s = w >= 32 && h >= 32 ? 2 : 1;
  const ow = Math.floor(w / s), oh = Math.floor(h / s);
  const luma = (d) => {
    const Y = new Float32Array(ow * oh);
    for (let y = 0; y < oh; y++) for (let x = 0; x < ow; x++) {
      let t = 0;
      for (let dy = 0; dy < s; dy++) for (let dx = 0; dx < s; dx++) {
        const j = ((y * s + dy) * w + x * s + dx) * 4, al = d[j + 3] / 255;
        t += (0.299 * d[j] + 0.587 * d[j + 1] + 0.114 * d[j + 2]) * al + 128 * (1 - al);
      }
      Y[y * ow + x] = t / (s * s);
    }
    return Y;
  };
  const A = luma(a.data), B = luma(b.data);
  const C1 = 6.5025, C2 = 58.5225, scores = [];
  const bs = Math.min(8, ow, oh);
  for (let by = 0; by + bs <= oh; by += bs) for (let bx = 0; bx + bs <= ow; bx += bs) {
    let sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0;
    for (let y = by; y < by + bs; y++) { let k = y * ow + bx; for (let x = 0; x < bs; x++, k++) { const p = A[k], q = B[k]; sa += p; sb += q; saa += p * p; sbb += q * q; sab += p * q; } }
    const N = bs * bs, ma = sa / N, mb = sb / N, va = saa / N - ma * ma, vb = sbb / N - mb * mb, cov = sab / N - ma * mb;
    scores.push(((2 * ma * mb + C1) * (2 * cov + C2)) / ((ma * ma + mb * mb + C1) * (va + vb + C2)));
  }
  if (!scores.length) return { mean: 1, p1: 1 };
  const sorted = Float64Array.from(scores).sort();
  return { mean: sorted.reduce((x, y) => x + y, 0) / sorted.length, p1: sorted[Math.floor(sorted.length * 0.01)] };
}

/**
 * The smallest lossless PNG we can make quickly: an exact palette when the image has
 * 256 colours or fewer, otherwise OxiPNG (skipped for very large images, where it is too slow).
 * Returns ArrayBuffer or null.
 */
export async function pngLossless(img) {
  const n = img.width * img.height;
  if (exactPalette(img.data, 256)) return (await png8(img, 256)).png;
  if (n <= 2.5e6) return oxipng(img, 2);
  if (n <= 6e6) return oxipng(img, 1);
  return null;
}
