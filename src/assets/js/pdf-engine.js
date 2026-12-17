// WrenConvert PDF engine. Runs in the browser; nothing is uploaded.
// Pages are drawn with pdf.js (Mozilla's PDF reader) and PDFs are joined with pdf-lib.
import { ConvertError, zip } from './engine.js';

export { ConvertError, zip };

const PDFJS = '/assets/vendor/pdfjs/';
let pdfjsLib;
const loadPdfjs = async () => {
  if (!pdfjsLib) {
    pdfjsLib = import(`${PDFJS}pdf.min.mjs`).then((m) => {
      m.GlobalWorkerOptions.workerSrc = `${PDFJS}pdf.worker.min.mjs`;
      return m;
    });
  }
  return pdfjsLib;
};
let pdfLib;
const loadPdfLib = () => (pdfLib ||= import('/assets/vendor/pdf.js'));

const MIME = { JPG: 'image/jpeg', PNG: 'image/png', PDF: 'application/pdf' };
const EXT = { JPG: 'jpg', PNG: 'png' };
const baseName = (name) => name.replace(/\.[^.]+$/, '') || 'document';
// Biggest page image we draw: about 40 megapixels, well inside every browser's canvas limit
const MAX_PIXELS = 40e6;

export const isLoaded = () => !!pdfjsLib;

export function preload(fmt) {
  if (fmt === 'PDF') { loadPdfjs().catch(() => {}); loadPdfLib().catch(() => {}); }
}

/** A PDF starts with "%PDF" (sometimes after a little junk); anything else is not one */
async function checkPdf(file) {
  const head = new TextDecoder('latin1').decode(new Uint8Array(await file.slice(0, 1024).arrayBuffer()));
  if (!head.includes('%PDF')) throw new ConvertError('This file is not a PDF. Check that it opens in a PDF reader.');
}

async function openPdf(file) {
  await checkPdf(file);
  const lib = await loadPdfjs();
  const task = lib.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    cMapUrl: `${PDFJS}cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `${PDFJS}standard_fonts/`,
    isEvalSupported: false,
  });
  task.onPassword = () => { task.destroy(); };
  try {
    return await task.promise;
  } catch (e) {
    if (e?.name === 'PasswordException') throw new ConvertError('This PDF is protected with a password. Open it, save a copy without the password, and try again.');
    throw new ConvertError('This PDF could not be read. It may be damaged or incomplete.');
  }
}

const toBlob = (canvas, type, q) => new Promise((resolve, reject) =>
  canvas.toBlob((b) => (b ? resolve(b) : reject(new ConvertError('The page was too large to save. Try a lower resolution.'))), type, q));

/**
 * Save every page of a PDF as an image.
 * opts: { dpi (default 150), quality 0..1 for JPG, pages: 'all' | 'first' }
 * Returns { blob, name, pages, width, height }: one image for a one-page PDF, otherwise a ZIP.
 */
export async function convert(file, target, opts = {}, onProgress = () => {}) {
  if (!EXT[target]) throw new ConvertError(`PDF to ${target} is not supported yet.`);
  const doc = await openPdf(file);
  try {
    const total = opts.pages === 'first' ? 1 : doc.numPages;
    const dpi = Math.min(Math.max(+opts.dpi || 150, 36), 600);
    const pad = String(total).length;
    const out = [];
    let first = null;
    const canvas = document.createElement('canvas');
    for (let n = 1; n <= total; n++) {
      onProgress(n, total);
      const page = await doc.getPage(n);
      let scale = dpi / 72;
      const base = page.getViewport({ scale: 1 });
      if (base.width * base.height * scale * scale > MAX_PIXELS) scale = Math.sqrt(MAX_PIXELS / (base.width * base.height));
      const vp = page.getViewport({ scale });
      canvas.width = Math.max(1, Math.floor(vp.width));
      canvas.height = Math.max(1, Math.floor(vp.height));
      const ctx = canvas.getContext('2d', { alpha: false });
      // PDF pages are paper: start from white so JPGs don't get a black background
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport: vp, intent: 'print' }).promise;
      const blob = await toBlob(canvas, MIME[target], target === 'JPG' ? (opts.quality ?? 0.9) : undefined);
      if (!first) first = { width: canvas.width, height: canvas.height };
      out.push({ blob, name: total === 1 ? `${baseName(file.name)}.${EXT[target]}` : `${baseName(file.name)}-page-${String(n).padStart(pad, '0')}.${EXT[target]}` });
      page.cleanup();
    }
    canvas.width = canvas.height = 0;
    if (out.length === 1) return { ...out[0], pages: doc.numPages, ...first };
    return { blob: await zip(out), name: `${baseName(file.name)}-${EXT[target]}.zip`, pages: total, ...first };
  } finally {
    doc.destroy();
  }
}

/**
 * Join PDFs into one, in the order given. Returns { blob, name, pages }.
 * onEach(i, error) is called for every file; files that fail are left out.
 */
export async function merge(files, onEach = () => {}) {
  const { PDFDocument } = await loadPdfLib();
  const out = await PDFDocument.create({ updateMetadata: false });
  for (let i = 0; i < files.length; i++) {
    try {
      await checkPdf(files[i]);
      let src;
      try {
        src = await PDFDocument.load(await files[i].arrayBuffer(), { updateMetadata: false });
      } catch (e) {
        if (/encrypt/i.test(String(e?.message))) throw new ConvertError('This PDF is protected with a password, so it can\'t be merged. Save a copy without the password first.');
        throw new ConvertError('This PDF could not be read. It may be damaged or incomplete.');
      }
      const pages = await out.copyPages(src, src.getPageIndices());
      pages.forEach((p) => out.addPage(p));
      onEach(i, null);
    } catch (e) {
      onEach(i, e instanceof ConvertError ? e : new ConvertError('This PDF could not be added.'));
    }
  }
  if (!out.getPageCount()) return null;
  out.setProducer('WrenConvert');
  out.setCreator('WrenConvert (wrenconvert.com)');
  return { blob: new Blob([await out.save()], { type: MIME.PDF }), name: 'merged.pdf', pages: out.getPageCount() };
}
