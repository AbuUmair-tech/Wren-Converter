// WrenConvert image engine.
// Everything here runs in the visitor's browser: files are read, converted and
// handed back without any network request. Heavy codecs are loaded on demand.

const VENDOR = '/assets/vendor/';
const libs = {};
const load = (name) => (libs[name] ||= import(`${VENDOR}${name}.js`));

// Heavy codecs run in a Web Worker so the page never freezes. Browsers without
// module workers run the same code on the page instead.
let worker, seq = 0;
const waiting = new Map();
const inPage = (op, args) => import('./codecs.js').then((c) => c[op](...args));
function codec(op, ...args) {
  if (worker === undefined) {
    try {
      worker = new Worker('/assets/js/codec-worker.js', { type: 'module' });
      worker.onmessage = ({ data }) => {
        const w = waiting.get(data.id);
        if (!w) return;
        waiting.delete(data.id);
        if (data.error) w.reject(new Error(data.error)); else w.resolve(data.out);
      };
      worker.onerror = () => {
        worker = null;
        for (const w of waiting.values()) inPage(w.op, w.args).then(w.resolve, w.reject);
        waiting.clear();
      };
    } catch (e) { worker = null; }
  }
  if (!worker) return inPage(op, args);
  return new Promise((resolve, reject) => {
    const id = ++seq;
    waiting.set(id, { resolve, reject, op, args });
    worker.postMessage({ id, op, args });
  });
}

export const MIME = {
  JPG: 'image/jpeg', JFIF: 'image/jpeg', PNG: 'image/png', WEBP: 'image/webp', AVIF: 'image/avif',
  GIF: 'image/gif', BMP: 'image/bmp', TIFF: 'image/tiff', TGA: 'image/x-tga', ICO: 'image/x-icon',
  SVG: 'image/svg+xml', PDF: 'application/pdf',
};
export const EXT = {
  JPG: 'jpg', JFIF: 'jfif', PNG: 'png', WEBP: 'webp', AVIF: 'avif', GIF: 'gif', BMP: 'bmp',
  TIFF: 'tiff', TGA: 'tga', ICO: 'ico', SVG: 'svg', PDF: 'pdf',
};
export const OUTPUTS = Object.keys(EXT);
export const INPUTS = ['AVIF', 'BMP', 'GIF', 'HEIC', 'HEIF', 'ICO', 'JFIF', 'JPG', 'PNG', 'PSD', 'SVG', 'TGA', 'TIFF', 'WEBP',
  'ARW', 'CR2', 'CR3', 'DNG', 'NEF', 'ORF', 'RW2'];
/** Formats that cannot store transparency: transparent pixels are filled with a background colour */
export const NO_ALPHA = new Set(['JPG', 'JFIF', 'BMP', 'PDF']);
export const LOSSY = new Set(['JPG', 'JFIF', 'WEBP', 'AVIF']);
const RAW = new Set(['ARW', 'CR2', 'CR3', 'DNG', 'NEF', 'ORF', 'RW2']);
const EXT_ALIASES = { JPEG: 'JPG', JPE: 'JPG', TIF: 'TIFF', HIF: 'HEIF', ICON: 'ICO' };

export class ConvertError extends Error {}

// ---------------------------------------------------------------- detection

export const extOf = (name) => {
  const e = (name.includes('.') ? name.split('.').pop() : '').toUpperCase();
  return EXT_ALIASES[e] || e;
};

/** Work out the real format from the file's first bytes, falling back to its extension */
export async function sniff(file) {
  const b = new Uint8Array(await file.slice(0, 64).arrayBuffer());
  const ext = extOf(file.name);
  const str = (o, n) => String.fromCharCode(...b.slice(o, o + n));
  if (RAW.has(ext)) return ext; // RAW files often start like TIFF or JPEG; trust the camera extension
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return ext === 'JFIF' ? 'JFIF' : 'JPG';
  if (b[0] === 0x89 && str(1, 3) === 'PNG') return 'PNG';
  if (str(0, 4) === 'GIF8') return 'GIF';
  if (str(0, 4) === 'RIFF' && str(8, 4) === 'WEBP') return 'WEBP';
  if (str(0, 4) === '8BPS') return 'PSD';
  if (str(0, 2) === 'BM') return 'BMP';
  if (b[0] === 0 && b[1] === 0 && b[2] === 1 && b[3] === 0) return 'ICO';
  if (str(0, 4) === 'II*\0' || str(0, 4) === 'MM\0*') return 'TIFF';
  if (str(4, 4) === 'ftyp') {
    const brands = str(8, Math.min(56, b.length - 8));
    if (/avi[fs]/.test(brands)) return 'AVIF';
    if (/crx /.test(brands)) return 'CR3';
    if (/hei[cxms]|hev[cx]|mif1|msf1/.test(brands)) return ext === 'HEIF' ? 'HEIF' : 'HEIC';
  }
  if (/<svg|<\?xml/i.test(str(0, 64))) return 'SVG';
  return INPUTS.includes(ext) ? ext : null;
}

// ---------------------------------------------------------------- decoding

const blobToImg = (blob) => new Promise((resolve, reject) => {
  const url = URL.createObjectURL(blob);
  const img = new Image();
  img.decoding = 'async';
  img.onload = () => { resolve(img); setTimeout(() => URL.revokeObjectURL(url), 1000); };
  img.onerror = () => { URL.revokeObjectURL(url); reject(new ConvertError('This file could not be opened. It may be damaged.')); };
  img.src = url;
});

async function decodeNative(blob, fmt) {
  try {
    return await createImageBitmap(blob, { imageOrientation: 'from-image' });
  } catch (e) {
    try {
      return await blobToImg(blob);
    } catch (e2) {
      if (fmt === 'AVIF') throw new ConvertError('Your browser cannot open AVIF files. Please update it to the latest version.');
      throw e2;
    }
  }
}

function imageDataToCanvas(data, w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  c.getContext('2d').putImageData(new ImageData(data, w, h), 0, 0);
  return c;
}

async function decodeHeic(file) {
  const { heicTo } = await load('heic');
  try {
    return await heicTo({ blob: file, type: 'bitmap' });
  } catch (e) {
    throw new ConvertError('This HEIC file could not be read. It may be damaged or use a variant we do not support yet.');
  }
}

async function decodeTiff(file) {
  const { default: UTIF } = await load('utif');
  const buf = await file.arrayBuffer();
  const ifds = UTIF.decode(buf);
  // Pick the largest image in the file (TIFFs can hold thumbnails and several pages)
  let best = null;
  for (const ifd of ifds) {
    const w = ifd.t256?.[0]; const h = ifd.t257?.[0];
    if (w && h && (!best || w * h > best.w * best.h)) best = { ifd, w, h };
  }
  if (!best) throw new ConvertError('No image found in this TIFF file.');
  UTIF.decodeImage(buf, best.ifd, ifds);
  const rgba = new Uint8ClampedArray(UTIF.toRGBA8(best.ifd));
  return imageDataToCanvas(rgba, best.ifd.width, best.ifd.height);
}

async function decodePsd(file) {
  const { readPsd } = await load('psd');
  let psd;
  try {
    psd = readPsd(await file.arrayBuffer(), { skipLayerImageData: true, skipThumbnail: true, skipLinkedFilesData: true });
  } catch (e) {
    throw new ConvertError('This PSD file could not be read. It may be damaged or saved by an unsupported app.');
  }
  if (!psd.canvas) {
    throw new ConvertError('This PSD has no flattened image inside. Re-save it in Photoshop with “Maximize compatibility” turned on.');
  }
  return psd.canvas;
}

/** Truevision TGA: uncompressed and RLE, colour-mapped, true-colour and greyscale */
async function decodeTga(file) {
  const d = new Uint8Array(await file.arrayBuffer());
  const idLen = d[0], cmapType = d[1], type = d[2];
  const cmapStart = d[3] | (d[4] << 8), cmapLen = d[5] | (d[6] << 8), cmapDepth = d[7];
  const w = d[12] | (d[13] << 8), h = d[14] | (d[15] << 8), bpp = d[16], desc = d[17];
  if (![1, 2, 3, 9, 10, 11].includes(type) || !w || !h) throw new ConvertError('This TGA file could not be read.');
  let p = 18 + idLen;
  const cmapBytes = Math.ceil(cmapDepth / 8);
  const cmap = cmapType ? d.subarray(p, p + cmapLen * cmapBytes) : null;
  p += cmapType ? cmapLen * cmapBytes : 0;
  const alphaBits = desc & 0x0f;
  const px = Math.ceil(bpp / 8);
  const out = new Uint8ClampedArray(w * h * 4);

  const readColour = (src, o, depth, dst, k) => {
    if (depth === 8) { dst[k] = dst[k + 1] = dst[k + 2] = src[o]; dst[k + 3] = 255; }
    else if (depth === 15 || depth === 16) {
      const v = src[o] | (src[o + 1] << 8);
      dst[k] = ((v >> 10) & 31) * 255 / 31; dst[k + 1] = ((v >> 5) & 31) * 255 / 31; dst[k + 2] = (v & 31) * 255 / 31;
      dst[k + 3] = depth === 16 && alphaBits ? (v & 0x8000 ? 255 : 0) : 255;
    } else {
      dst[k] = src[o + 2]; dst[k + 1] = src[o + 1]; dst[k + 2] = src[o];
      dst[k + 3] = depth === 32 && alphaBits ? src[o + 3] : 255;
    }
  };
  const put = (i, o) => {
    const k = i * 4;
    if (type === 1 || type === 9) {
      const idx = (px === 2 ? d[o] | (d[o + 1] << 8) : d[o]) - cmapStart;
      readColour(cmap, idx * cmapBytes, cmapDepth, out, k);
    } else readColour(d, o, type === 3 || type === 11 ? 8 : bpp, out, k);
  };

  const n = w * h;
  if (type < 9) {
    for (let i = 0; i < n; i++, p += px) put(i, p);
  } else {
    let i = 0;
    while (i < n && p < d.length) {
      const hdr = d[p++];
      const count = (hdr & 0x7f) + 1;
      if (hdr & 0x80) { for (let j = 0; j < count && i < n; j++) put(i++, p); p += px; }
      else { for (let j = 0; j < count && i < n; j++, p += px) put(i++, p); }
    }
  }
  // Bottom-left origin (the default) means rows are stored upside down
  if (!(desc & 0x20)) {
    const row = w * 4, tmp = new Uint8ClampedArray(row);
    for (let y = 0; y < h >> 1; y++) {
      const a = y * row, b = (h - 1 - y) * row;
      tmp.set(out.subarray(a, a + row)); out.copyWithin(a, b, b + row); out.set(tmp, b);
    }
  }
  return imageDataToCanvas(out, w, h);
}

/** Find the end of a JPEG that starts at `s`, or -1 */
function jpegEnd(d, s) {
  let p = s + 2;
  while (p + 1 < d.length) {
    if (d[p] !== 0xff) return -1;
    const m = d[p + 1];
    if (m === 0xff) { p++; continue; }
    if (m === 0xd9) return p + 2;
    if ((m >= 0xd0 && m <= 0xd7) || m === 0x01) { p += 2; continue; }
    if (p + 3 >= d.length) return -1;
    const len = (d[p + 2] << 8) | d[p + 3];
    if (len < 2) return -1;
    p += 2 + len;
    if (m === 0xda) {
      // Entropy-coded data: runs until a marker that is not a stuffed byte or restart marker
      while (p + 1 < d.length) {
        if (d[p] === 0xff && d[p + 1] !== 0 && !(d[p + 1] >= 0xd0 && d[p + 1] <= 0xd7)) break;
        p++;
      }
    }
  }
  return -1;
}

/** Camera RAW: use the full-size JPEG preview the camera stores inside the file */
async function decodeRaw(file, fmt) {
  const d = new Uint8Array(await file.arrayBuffer());
  const found = [];
  for (let i = 0; i < d.length - 3; i++) {
    if (d[i] === 0xff && d[i + 1] === 0xd8 && d[i + 2] === 0xff) {
      const e = jpegEnd(d, i);
      if (e > 0) { found.push([i, e]); i = e - 1; }
    }
  }
  found.sort((a, b) => (b[1] - b[0]) - (a[1] - a[0]));
  for (const [s, e] of found.slice(0, 3)) {
    try {
      const bmp = await createImageBitmap(new Blob([d.subarray(s, e)], { type: 'image/jpeg' }), { imageOrientation: 'from-image' });
      if (bmp.width >= 320) return bmp;
    } catch (err) { /* lossless or damaged preview: try the next one */ }
  }
  throw new ConvertError(`This ${fmt} file has no usable preview image inside, so it cannot be converted in the browser yet.`);
}

async function decodeSvg(file) {
  const text = await file.text();
  const img = await blobToImg(new Blob([text], { type: 'image/svg+xml' }));
  let w = img.naturalWidth, h = img.naturalHeight;
  if (!w || !h) {
    const vb = text.match(/viewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/i);
    const ratio = vb ? vb[2] / vb[1] : 1;
    w = 1024; h = Math.round(1024 * ratio);
  }
  return { img, width: w, height: h, vector: true };
}

/**
 * Decode any supported file into something drawable.
 * Returns { src, width, height, format, vector?, close() }
 */
export async function decode(file) {
  const fmt = await sniff(file);
  if (!fmt) throw new ConvertError('This file type is not supported. Try JPG, PNG, HEIC, WebP, TIFF and similar image files.');
  let src;
  switch (fmt) {
    case 'HEIC': case 'HEIF': src = await decodeHeic(file); break;
    case 'TIFF': src = await decodeTiff(file); break;
    case 'PSD': src = await decodePsd(file); break;
    case 'TGA': src = await decodeTga(file); break;
    case 'SVG': {
      const s = await decodeSvg(file);
      return { src: s.img, width: s.width, height: s.height, format: fmt, vector: true, close() {} };
    }
    default:
      src = RAW.has(fmt) ? await decodeRaw(file, fmt) : await decodeNative(file, fmt);
  }
  return {
    src, format: fmt,
    width: src.width || src.naturalWidth,
    height: src.height || src.naturalHeight,
    close() { src.close?.(); },
  };
}

// ---------------------------------------------------------------- drawing

/** Fit a requested size: { width, height, percent, fit: 'keep' | 'stretch' } */
export function targetSize(w, h, o = {}) {
  if (o.percent) return [Math.max(1, Math.round(w * o.percent / 100)), Math.max(1, Math.round(h * o.percent / 100))];
  const W = +o.width || 0, H = +o.height || 0;
  if (!W && !H) return [w, h];
  if (o.fit === 'stretch' && W && H) return [W, H];
  if (W && H) { const s = Math.min(W / w, H / h); return [Math.max(1, Math.round(w * s)), Math.max(1, Math.round(h * s))]; }
  if (W) return [W, Math.max(1, Math.round(h * W / w))];
  return [Math.max(1, Math.round(w * H / h)), H];
}

const MAX_PIXELS = 268e6; // browsers refuse canvases much larger than this

function draw(img, w, h, background) {
  if (w * h > MAX_PIXELS) throw new ConvertError('This image is too large for the browser to process. Try making it smaller first.');
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: false });
  if (background) { ctx.fillStyle = background; ctx.fillRect(0, 0, w, h); }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  // Large downscales look sharper when done in halving steps
  let source = img.src, sw = img.width, sh = img.height;
  while (!img.vector && sw / 2 >= w && sh / 2 >= h && sw > 2) {
    const step = document.createElement('canvas');
    step.width = Math.round(sw / 2); step.height = Math.round(sh / 2);
    const sctx = step.getContext('2d');
    sctx.imageSmoothingQuality = 'high';
    sctx.drawImage(source, 0, 0, step.width, step.height);
    source = step; sw = step.width; sh = step.height;
  }
  ctx.drawImage(source, 0, 0, w, h);
  return c;
}

/**
 * Like draw(), but resamples with a Lanczos3 filter in linear light, which keeps fine
 * detail and edges sharper than the browser's own scaling. Falls back to draw().
 */
async function drawHQ(img, w, h, background) {
  if (img.vector || (w === img.width && h === img.height) || img.width * img.height > 60e6) return draw(img, w, h, background);
  try {
    const out = await codec('resize', pixels(draw(img, img.width, img.height)), w, h);
    const c = imageDataToCanvas(new Uint8ClampedArray(out.data.buffer || out.data), w, h);
    if (!background) return c;
    const flat = document.createElement('canvas');
    flat.width = w; flat.height = h;
    const ctx = flat.getContext('2d');
    ctx.fillStyle = background; ctx.fillRect(0, 0, w, h);
    ctx.drawImage(c, 0, 0);
    return flat;
  } catch (e) {
    console.warn('Lanczos resize unavailable, using the browser', e);
    return draw(img, w, h, background);
  }
}

const pixels = (c) => c.getContext('2d').getImageData(0, 0, c.width, c.height);
const hasTransparency = (data) => { for (let i = 3; i < data.length; i += 4) if (data[i] < 255) return true; return false; };

// ---------------------------------------------------------------- encoding

const canvasBlob = (c, type, q) => new Promise((resolve, reject) =>
  c.toBlob((b) => (b ? resolve(b) : reject(new ConvertError('The browser could not save this image.'))), type, q));

async function encodeWebp(c, q) {
  const b = await canvasBlob(c, 'image/webp', q);
  if (b.type === 'image/webp') return b;
  // Safari cannot write WebP from a canvas: use the WebAssembly encoder instead
  const { default: enc } = await load('webp');
  return new Blob([await enc(pixels(c), { quality: Math.round(q * 100) })], { type: MIME.WEBP });
}

async function encodeAvif(c, q) {
  const b = await canvasBlob(c, 'image/avif', q).catch(() => null);
  if (b?.type === 'image/avif') return b;
  const { default: enc } = await load('avif');
  // AVIF quality numbers run lower than JPEG for the same look
  const quality = Math.max(1, Math.min(100, Math.round(q * 100 - 15)));
  return new Blob([await enc(pixels(c), { quality, speed: 7 })], { type: MIME.AVIF });
}

function encodeBmp(c) {
  const { data, width: w, height: h } = pixels(c);
  const row = (w * 3 + 3) & ~3;
  const size = 54 + row * h;
  const buf = new ArrayBuffer(size), v = new DataView(buf), u = new Uint8Array(buf);
  v.setUint16(0, 0x424d); v.setUint32(2, size, true); v.setUint32(10, 54, true);
  v.setUint32(14, 40, true); v.setInt32(18, w, true); v.setInt32(22, h, true);
  v.setUint16(26, 1, true); v.setUint16(28, 24, true); v.setUint32(34, row * h, true);
  v.setInt32(38, 2835, true); v.setInt32(42, 2835, true);
  for (let y = 0; y < h; y++) {
    let o = 54 + (h - 1 - y) * row, i = y * w * 4;
    for (let x = 0; x < w; x++, i += 4) { u[o++] = data[i + 2]; u[o++] = data[i + 1]; u[o++] = data[i]; }
  }
  return new Blob([buf], { type: MIME.BMP });
}

function encodeTga(c) {
  const { data, width: w, height: h } = pixels(c);
  const u = new Uint8Array(18 + w * h * 4);
  u[2] = 2; u[12] = w & 255; u[13] = w >> 8; u[14] = h & 255; u[15] = h >> 8; u[16] = 32; u[17] = 0x28;
  for (let i = 0, o = 18; i < data.length; i += 4) { u[o++] = data[i + 2]; u[o++] = data[i + 1]; u[o++] = data[i]; u[o++] = data[i + 3]; }
  return new Blob([u], { type: MIME.TGA });
}

async function encodeTiff(c) {
  const { default: UTIF } = await load('utif');
  const { data, width, height } = pixels(c);
  return new Blob([UTIF.encodeImage(data.buffer, width, height)], { type: MIME.TIFF });
}

async function encodeGif(c) {
  const { GIFEncoder, quantize, applyPalette } = await load('gif');
  const { data, width, height } = pixels(c);
  const alpha = hasTransparency(data);
  const palette = quantize(data, 256, alpha ? { format: 'rgba4444', oneBitAlpha: true } : { format: 'rgb565' });
  const index = applyPalette(data, palette, alpha ? 'rgba4444' : 'rgb565');
  const gif = GIFEncoder();
  const transparentIndex = alpha ? palette.findIndex((p) => p[3] === 0) : -1;
  gif.writeFrame(index, width, height, { palette, transparent: transparentIndex >= 0, transparentIndex: Math.max(0, transparentIndex) });
  gif.finish();
  return new Blob([gif.bytes()], { type: MIME.GIF });
}

/** ICO with PNG images at the standard icon sizes (up to 256 px) */
async function encodeIco(img) {
  const longest = Math.max(img.width, img.height);
  let sizes = [16, 24, 32, 48, 64, 128, 256].filter((s) => s <= Math.max(longest, 16));
  const pngs = [];
  for (const s of sizes) {
    const c = document.createElement('canvas');
    c.width = c.height = s;
    const ctx = c.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    const k = s / longest, w = Math.round(img.width * k), h = Math.round(img.height * k);
    const scaled = draw(img, Math.max(1, w), Math.max(1, h));
    ctx.drawImage(scaled, (s - scaled.width) >> 1, (s - scaled.height) >> 1);
    pngs.push(new Uint8Array(await (await canvasBlob(c, 'image/png')).arrayBuffer()));
  }
  const head = 6 + 16 * sizes.length;
  const total = head + pngs.reduce((a, p) => a + p.length, 0);
  const u = new Uint8Array(total), v = new DataView(u.buffer);
  v.setUint16(2, 1, true); v.setUint16(4, sizes.length, true);
  let off = head;
  sizes.forEach((s, i) => {
    const e = 6 + i * 16;
    u[e] = s === 256 ? 0 : s; u[e + 1] = s === 256 ? 0 : s;
    v.setUint16(e + 4, 1, true); v.setUint16(e + 6, 32, true);
    v.setUint32(e + 8, pngs[i].length, true); v.setUint32(e + 12, off, true);
    u.set(pngs[i], off); off += pngs[i].length;
  });
  return new Blob([u], { type: MIME.ICO });
}

async function encodeSvg(c) {
  const png = await canvasBlob(c, 'image/png');
  const b64 = await new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(png); });
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${c.width}" height="${c.height}" viewBox="0 0 ${c.width} ${c.height}"><image width="${c.width}" height="${c.height}" xlink:href="${b64}" href="${b64}"/></svg>`;
  return new Blob([svg], { type: MIME.SVG });
}

// ---------------------------------------------------------------- public API

/**
 * Encode a decoded image to a target format.
 * opts: { quality 0..1, background '#fff', width, height, percent, fit }
 */
export async function encode(img, target, opts = {}) {
  const q = opts.quality ?? 0.85;
  const [w, h] = targetSize(img.width, img.height, opts);
  if (target === 'ICO') return encodeIco(w === img.width && h === img.height ? img : { ...img, src: draw(img, w, h), width: w, height: h });
  const bg = NO_ALPHA.has(target) ? (opts.background || '#ffffff') : null;
  const c = await drawHQ(img, w, h, bg);
  switch (target) {
    case 'JPG': case 'JFIF': return canvasBlob(c, 'image/jpeg', q);
    case 'PNG': return canvasBlob(c, 'image/png');
    case 'WEBP': return encodeWebp(c, q);
    case 'AVIF': return encodeAvif(c, q);
    case 'GIF': return encodeGif(c);
    case 'BMP': return encodeBmp(c);
    case 'TGA': return encodeTga(c);
    case 'TIFF': return encodeTiff(c);
    case 'SVG': return encodeSvg(c);
    default: throw new ConvertError(`Saving as ${target} is not supported yet.`);
  }
}

export const outName = (name, target) => `${name.replace(/\.[^.]+$/, '') || 'image'}.${EXT[target]}`;

/** Convert one file. Returns { blob, name, width, height } */
export async function convert(file, target, opts = {}) {
  const img = await decode(file);
  try {
    const blob = await encode(img, target, opts);
    const [width, height] = targetSize(img.width, img.height, opts);
    return { blob, name: outName(file.name, target), width, height };
  } finally { img.close(); }
}

const PAGE = { A4: [595.28, 841.89], LETTER: [612, 792] };

/**
 * Put images into PDF pages. files: File[]; opts: { page: 'fit'|'A4'|'LETTER', margin, merge, quality }
 * Returns [{ blob, name }]
 */
export async function toPdf(files, opts = {}, onEach = () => {}) {
  const { PDFDocument } = await load('pdf');
  const results = [];
  let doc = null;
  const finish = async (name) => results.push({ blob: new Blob([await doc.save()], { type: MIME.PDF }), name });
  for (let i = 0; i < files.length; i++) {
    const f = files[i];
    if (!doc || !opts.merge) doc = await PDFDocument.create();
    try {
      const img = await decode(f);
      const [w, h] = targetSize(img.width, img.height, opts);
      const c = draw(img, w, h);
      const alpha = hasTransparency(pixels(c).data);
      img.close();
      const bytes = new Uint8Array(await (alpha ? canvasBlob(c, 'image/png') : canvasBlob(c, 'image/jpeg', opts.quality ?? 0.92)).then((b) => b.arrayBuffer()));
      const embedded = alpha ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);
      let pw = w * 0.75, ph = h * 0.75, dx = 0, dy = 0, dw = pw, dh = ph;
      if (PAGE[opts.page]) {
        [pw, ph] = PAGE[opts.page];
        if (w > h) [pw, ph] = [ph, pw];
        const m = opts.margin ?? 36;
        const s = Math.min((pw - 2 * m) / dw, (ph - 2 * m) / dh, 1);
        dw *= s; dh *= s; dx = (pw - dw) / 2; dy = (ph - dh) / 2;
      }
      doc.addPage([pw, ph]).drawImage(embedded, { x: dx, y: dy, width: dw, height: dh });
      onEach(i, null);
    } catch (e) {
      onEach(i, e);
    }
    if (!opts.merge && doc.getPageCount()) await finish(outName(f.name, 'PDF'));
  }
  if (opts.merge && doc?.getPageCount()) await finish(files.length === 1 ? outName(files[0].name, 'PDF') : 'images.pdf');
  return results;
}

// ---------------------------------------------------------------- compression

// "Looks the same" bar, set by comparing real photos, screenshots and graphics at 100%
// zoom: above it, differences could not be seen side by side.
const LOOKS_SAME = (s) => s.mean >= 0.993 && s.p1 >= 0.978;

async function decodePixels(blob, w, h) {
  let src;
  try { src = await createImageBitmap(blob); } catch (e) { src = await blobToImg(blob); }
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  ctx.drawImage(src, 0, 0, w, h);
  src.close?.();
  return ctx.getImageData(0, 0, w, h);
}

const LOSSY_ENC = {
  JPG: async (c, q) => {
    try { return new Blob([await codec('jpeg', pixels(c), q)], { type: MIME.JPG }); }
    catch (e) { console.warn('MozJPEG unavailable, using the browser', e); return canvasBlob(c, 'image/jpeg', q); }
  },
  WEBP: (c, q) => encodeWebp(c, q),
  AVIF: (c, q) => encodeAvif(c, q),
};

/**
 * A stand-in for a big image: its 12 most detailed 256-pixel tiles plus 4 spread
 * across it, in one 1024 × 1024 picture. Testing quality settings on this is ~8×
 * faster than on a 12-megapixel photo and finds the same problems.
 */
function sampleOf(c) {
  const T = 256, cols = Math.floor(c.width / T), rows = Math.floor(c.height / T);
  if (c.width * c.height <= 1.3e6 || cols * rows <= 16) return c;
  const d = pixels(c).data, W = c.width;
  const tiles = [];
  for (let ty = 0; ty < rows; ty++) for (let tx = 0; tx < cols; tx++) {
    let s = 0, ss = 0, n = 0;
    for (let y = ty * T; y < ty * T + T; y += 4) for (let x = tx * T; x < tx * T + T; x += 4) {
      const j = (y * W + x) * 4, v = 0.299 * d[j] + 0.587 * d[j + 1] + 0.114 * d[j + 2];
      s += v; ss += v * v; n++;
    }
    tiles.push({ tx, ty, v: ss / n - (s / n) ** 2 });
  }
  const busiest = [...tiles].sort((a, b) => b.v - a.v).slice(0, 12);
  const rest = tiles.filter((t) => !busiest.includes(t));
  const spread = [0, 1, 2, 3].map((i) => rest[Math.floor((i + 0.5) * rest.length / 4)]).filter(Boolean);
  const pick = busiest.concat(spread);
  const m = document.createElement('canvas');
  m.width = T * 4; m.height = T * Math.ceil(pick.length / 4);
  const ctx = m.getContext('2d');
  pick.forEach((t, i) => ctx.drawImage(c, t.tx * T, t.ty * T, T, T, (i % 4) * T, Math.floor(i / 4) * T, T, T));
  return m;
}

/** The lowest quality at which this picture still looks the same as the original */
async function smartQuality(c, fmt) {
  if (fmt === 'AVIF') return 0.82; // AVIF is too slow to test repeatedly; 82 is safe for photos
  const enc = LOSSY_ENC[fmt];
  const sample = sampleOf(c), ref = pixels(sample);
  const looksSame = async (q) => LOOKS_SAME(await codec('similarity', ref, await decodePixels(await enc(sample, q / 100), sample.width, sample.height)));
  let lo = 70, hi = fmt === 'WEBP' ? 92 : 90;
  if (await looksSame(lo)) return lo / 100;
  if (!(await looksSame(hi))) return Math.min(hi + 4, 95) / 100;
  while (hi - lo > 2) { const mid = Math.round((lo + hi) / 2); if (await looksSame(mid)) hi = mid; else lo = mid; }
  return hi / 100;
}

async function smartPng(c) {
  const px = pixels(c);
  // 256 colours, first without dithering (smaller, clean flat areas), then with it (smooth gradients)
  for (const dither of [false, true]) {
    const r = await codec('png8', px, 256, dither);
    if (r.lossless) return { blob: new Blob([r.png], { type: MIME.PNG }), lossless: true, match: 1 };
    const s = await codec('similarity', px, r.image);
    if (LOOKS_SAME(s)) return { blob: new Blob([r.png], { type: MIME.PNG }), match: s.mean };
  }
  // Too many subtle colours for a palette (a photo saved as PNG): optimise without losing anything
  const lossless = await codec('pngLossless', px);
  return { blob: lossless ? new Blob([lossless], { type: MIME.PNG }) : await canvasBlob(c, 'image/png'), lossless: true, match: 1 };
}

const pngColors = (q) => Math.max(8, Math.min(256, Math.round(256 * q * q)));

/**
 * Make an image smaller.
 * opts.mode: 'smart' (smallest file that still looks the same; the default),
 *            'quality' (opts.quality 0..1), or 'size' (opts.targetKB).
 * opts.format: JPG | PNG | WEBP | AVIF (default: keep the original format).
 * Returns { blob, name, width, height, quality, match (0..1 likeness), lossless, unchanged }
 */
export async function compress(file, opts = {}) {
  const img = await decode(file);
  try {
    const mode = opts.mode || (opts.targetKB ? 'size' : opts.quality != null ? 'quality' : 'smart');
    let fmt = opts.format || img.format;
    if (fmt === 'JFIF') fmt = 'JPG';
    if (!['JPG', 'PNG', 'WEBP', 'AVIF'].includes(fmt)) {
      // Formats we can't write compressed (TIFF, BMP, HEIC…): keep transparency if there is any
      fmt = hasTransparency(pixels(draw(img, img.width, img.height)).data) ? 'PNG' : 'JPG';
    }
    const src = extOf(file.name);
    const sameFormat = src === fmt || (fmt === 'JPG' && ['JPEG', 'JFIF', 'JPE'].includes(src));
    const name = outName(file.name, fmt);
    const bg = fmt === 'JPG' ? (opts.background || '#ffffff') : null;
    const unchanged = (note) => ({ blob: file, name: file.name, width: img.width, height: img.height, unchanged: note, match: 1 });
    const limit = mode === 'size' ? Math.max(1, opts.targetKB) * 1024 : Infinity;
    if (mode === 'size' && sameFormat && file.size <= limit) return unchanged('already under the size you asked for');

    let scale = 1, c = draw(img, img.width, img.height, bg);
    let out;

    if (fmt === 'PNG') {
      if (mode === 'quality') {
        const px = pixels(c);
        if (opts.quality >= 0.95) {
          const ll = await codec('pngLossless', px);
          out = { blob: ll ? new Blob([ll], { type: MIME.PNG }) : await canvasBlob(c, 'image/png'), lossless: true, match: 1 };
        } else {
          const r = await codec('png8', px, pngColors(opts.quality), true);
          out = { blob: new Blob([r.png], { type: MIME.PNG }), lossless: r.lossless, match: r.lossless ? 1 : (await codec('similarity', px, r.image)).mean };
        }
      } else {
        out = await smartPng(c);
        // Target size: fewer colours first, then smaller dimensions
        for (let round = 0; out.blob.size > limit && round < 8; round++) {
          let lo = 8, hi = 256, best = null;
          const px = pixels(c);
          while (hi - lo > 8) {
            const mid = Math.round((lo + hi) / 2);
            const r = await codec('png8', px, mid, true);
            if (r.png.byteLength <= limit) { best = { r, px }; lo = mid; } else hi = mid;
          }
          if (!best) { const r = await codec('png8', px, 8, true); if (r.png.byteLength <= limit) best = { r, px }; }
          if (best) {
            out = { blob: new Blob([best.r.png], { type: MIME.PNG }), match: (await codec('similarity', best.px, best.r.image)).mean };
            break;
          }
          scale *= Math.min(0.9, Math.sqrt(limit / out.blob.size) * 0.95);
          c = await drawHQ(img, Math.max(1, Math.round(img.width * scale)), Math.max(1, Math.round(img.height * scale)), bg);
          out = await smartPng(c);
        }
      }
    } else {
      const enc = LOSSY_ENC[fmt];
      const likeness = async (blob, canvas) => (await codec('similarity', pixels(canvas), await decodePixels(blob, canvas.width, canvas.height))).mean;
      if (mode === 'quality') {
        const blob = await enc(c, opts.quality);
        out = { blob, quality: opts.quality, match: await likeness(blob, c) };
      } else {
        let q = await smartQuality(c, fmt);
        let blob = await enc(c, q);
        let match = await likeness(blob, c);
        // The sample can miss a spot: check the whole picture and go up a step if needed
        if (match < 0.993 && q < 0.95) { q = Math.min(0.95, q + 0.05); blob = await enc(c, q); match = await likeness(blob, c); }
        out = { blob, quality: q, match };
        // Target size: highest quality that fits, then smaller dimensions. Below 60% JPEG
        // blocks start to show, and a slightly smaller picture looks better than a blocky one.
        for (let round = 0; out.blob.size > limit && round < 8; round++) {
          let lo = 60, hi = Math.round(q * 100), best = null;
          const low = await enc(c, lo / 100);
          if (low.size <= limit) {
            best = { blob: low, q: lo / 100 };
            while (hi - lo > 2) {
              const mid = Math.round((lo + hi) / 2);
              const b = await enc(c, mid / 100);
              if (b.size <= limit) { best = { blob: b, q: mid / 100 }; lo = mid; } else hi = mid;
            }
            out = { blob: best.blob, quality: best.q, match: await likeness(best.blob, c) };
            break;
          }
          scale *= Math.min(0.9, Math.sqrt(limit / low.size) * 0.95);
          c = await drawHQ(img, Math.max(1, Math.round(img.width * scale)), Math.max(1, Math.round(img.height * scale)), bg);
          out = { blob: await enc(c, q), quality: q };
        }
      }
    }

    if (out.blob.size > limit) throw new ConvertError(`Could not get this image under ${opts.targetKB} KB.`);
    // Never hand back a bigger file than the one we were given, in the same format
    if (sameFormat && out.blob.size >= file.size && mode !== 'size') {
      return unchanged(fmt === 'PNG' && out.lossless
        ? 'already as small as a PNG can be without visible change. Save as WebP for a much smaller file'
        : 'already as small as it gets');
    }
    return { ...out, name, width: c.width, height: c.height };
  } finally { img.close(); }
}

/** Resize an image, keeping its format where the browser can write it */
export async function resize(file, opts = {}) {
  const img = await decode(file);
  try {
    let fmt = opts.format || img.format;
    if (!OUTPUTS.includes(fmt) || fmt === 'PDF') fmt = NO_ALPHA.has(fmt) || ['HEIC', 'HEIF'].includes(fmt) || RAW.has(fmt) ? 'JPG' : 'PNG';
    const [width, height] = targetSize(img.width, img.height, opts);
    let blob;
    if (['JPG', 'JFIF', 'PNG', 'WEBP'].includes(fmt)) {
      const c = await drawHQ(img, width, height, NO_ALPHA.has(fmt) ? (opts.background || '#ffffff') : null);
      if (fmt === 'PNG') blob = (await smartPng(c).catch(() => null))?.blob || await canvasBlob(c, 'image/png'); else if (fmt === 'WEBP') blob = await encodeWebp(c, 0.92);
      else blob = await LOSSY_ENC.JPG(c, 0.9);
    } else {
      blob = await encode(img, fmt, { ...opts, quality: 0.9 });
    }
    return { blob, name: outName(file.name, fmt), width, height };
  } finally { img.close(); }
}

/** Start downloading the code needed for a format before it is used */
export function preload(fmt) {
  const need = { HEIC: 'heic', HEIF: 'heic', TIFF: 'utif', PSD: 'psd', GIF: 'gif', PDF: 'pdf', AVIF: null }[fmt];
  if (need) load(need).catch(() => {});
}

export async function zip(results) {
  const { default: JSZip } = await load('zip');
  const z = new JSZip();
  const used = new Set();
  for (const r of results) {
    let n = r.name, k = 1;
    while (used.has(n.toLowerCase())) n = r.name.replace(/(\.[^.]+)?$/, ` (${k++})$1`);
    used.add(n.toLowerCase());
    z.file(n, r.blob);
  }
  return z.generateAsync({ type: 'blob', compression: 'STORE' });
}
