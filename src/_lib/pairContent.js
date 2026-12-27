// Writes the part of a converter page that belongs to its exact pair of formats:
// what changes in the conversion, typical file sizes, which format to choose, and
// questions people ask about that pair. Everything is derived from formatFacts.js,
// so each statement is specific to the two formats on the page and stays accurate.
const facts = require('../_data/formatFacts.js');

const LABEL = { WEBP: 'WebP', NUMBERS: 'Numbers' };
const label = (f) => LABEL[f] || f;
const AN = new Set(['AVIF', 'AIFF', 'AMR', 'ARW', 'AAC', 'EOT', 'HEIC', 'HEIF', 'ICO', 'MKV', 'MP3', 'MP4', 'M4A', 'MOV', 'NEF', 'ODS', 'OGG', 'OPUS', 'ORF', 'OTF', 'RW2', 'SVG', 'FLAC', 'XLS', 'XLSX', 'XLSM', 'HTML']);
const an = (f) => (AN.has(f) ? 'an' : 'a');
const mb = (x) => (x >= 10 ? `${Math.round(x)} MB` : x >= 1 ? `${Math.round(x * 10) / 10} MB` : `${Math.round(x * 1024)} KB`);
const fill = (s, F, T) => s.replace(/\{F\}/g, F).replace(/\{T\}/g, T);

const LOSSY = (c) => /^lossy/.test(c) && c !== 'lossy or lossless';
const EXACT = (c) => ['lossless', 'uncompressed', 'uncompressed or lightly compressed'].includes(c);

// ---------- Images ----------
function image(from, to, a, b) {
  const F = label(from), T = label(to);
  const changes = [], faqs = [];

  // How the picture itself is stored
  if (a.comp === 'raw') {
    changes.push(`${an(F).replace(/^./, (c) => c.toUpperCase())} ${F} holds ${a.depth}, while the ${T} has 8 bits per channel, so the extra highlight and shadow range of the RAW is not carried over.`);
  } else if (a.comp === 'vector' && to !== 'PDF') {
    changes.push(`An SVG is drawn from shapes, so it has no fixed size. You choose the width before converting, and the ${T} is fixed at that many pixels. Make it at least as big as it will be shown, because a ${T} blurs when enlarged.`);
  } else if (b.comp === 'vector') {
    changes.push(`The ${F} picture is placed inside the SVG as it is. It does not become vector shapes, so the SVG is roughly the size of the ${F} and still blurs when scaled up a lot.`);
  } else if (to === 'PDF') {
    changes.push(`Each ${F} becomes one page of the PDF. The picture is not shrunk: it keeps its full width and height in pixels, so it prints as sharply as the ${F} allows.`);
  } else if (to === 'ICO') {
    changes.push(`The ${F} is scaled into the standard icon sizes, 16, 32, 48, 64, 128 and 256 pixels, all stored in one ICO file. Detail finer than 256 pixels across cannot survive, so simple, bold designs work best.`);
  } else if (LOSSY(a.comp) && (EXACT(b.comp) || b.comp === 'lossy or lossless')) {
    changes.push(`${F} is lossy: it ${a.holds.startsWith('photos') ? 'compresses photos by discarding fine detail' : 'throws away some detail to stay small'}. ${T} ${EXACT(b.comp) ? 'keeps every pixel exactly' : 'can keep pixels exactly'}, so nothing more is lost from here on, but the ${T} cannot restore detail the ${F} already dropped, and it is usually a bigger file.`);
  } else if (EXACT(a.comp) && LOSSY(b.comp)) {
    changes.push(`${F} keeps every pixel exactly; ${T} is lossy, so the file becomes much smaller at the cost of a little fine detail. Photos look the same at the default quality, but sharp text and thin lines can pick up faint smudges.`);
  } else if (LOSSY(a.comp) && LOSSY(b.comp)) {
    changes.push(`Both ${F} and ${T} are lossy, so the picture is compressed a second time. At the default quality you will not see the difference, but avoid converting the same picture back and forth again and again.`);
  } else if (EXACT(a.comp) && EXACT(b.comp)) {
    changes.push(`Both ${F} and ${T} are lossless, so every pixel comes across exactly as it was.`);
  } else if (b.comp === 'lossy or lossless') {
    changes.push(`${T} can be saved lossy or lossless. The quality slider controls it: lower settings make a much smaller file, and 100% keeps the picture as close to the ${F} as the format allows.`);
  }

  // Transparency
  if (a.alpha === 'full' && b.alpha === 'none') {
    faqs.push({ q: `Does ${T} keep the transparent background of my ${F}?`, a: `No. ${T} has no way to store transparency, so see-through areas are filled with white, or a colour you pick in the options. If you need to keep the transparency, convert to PNG${to === 'WEBP' ? '' : ' or WebP'} instead.` });
  } else if (a.alpha === 'full' && b.alpha === '1bit') {
    changes.push(`GIF transparency is all or nothing. Fully transparent areas of the ${F} stay transparent, but soft edges and shadows get a hard edge, which can look jagged on coloured backgrounds.`);
  } else if (a.alpha === 'none' && b.alpha !== 'none' && b.comp !== 'vector' && to !== 'PDF') {
    faqs.push({ q: `Will converting ${F} to ${T} make the background transparent?`, a: `No. ${F} has no transparency, so the ${T} keeps the same solid background. ${T} can store transparency, but the background has to be removed in an image editor first.` });
  } else if (a.alpha !== 'none' && b.alpha === 'full' && from !== 'PDF') {
    changes.push(`Transparent areas in the ${F} stay transparent in the ${T}.`);
  }

  // Animation
  if (a.anim && ['GIF', 'WEBP', 'AVIF'].includes(from)) {
    faqs.push({ q: `What happens to an animated ${F}?`, a: `Only the first frame is converted, so the ${T} is a still picture. ${b.anim && to !== 'SVG' ? `${T} can hold animation, but this converter saves single images for now.` : `${T} cannot hold animation at all.`}` });
  }

  // Colour depth
  if (a.depthBits > 8 && a.comp !== 'raw' && to !== 'GIF') {
    changes.push(`${F} can hold ${a.depth}. The ${T} is saved with 8 bits per colour channel, the same as screens display, so 16-bit or HDR detail is reduced.`);
  }

  // Layers and editability
  if (from === 'PSD') changes.push(`Layers, masks, text layers and effects are merged into one flat picture. The ${T} looks like the Photoshop canvas, but you can no longer edit the layers.`);
  if (from === 'SVG') changes.push(`Text and shapes in the SVG become pixels, so they can no longer be edited or recoloured in the ${T}.`);

  // Hidden information
  if (a.meta === 'full') {
    changes.push(`Hidden details stored in the ${F}, such as the date, camera model and GPS location, are not copied into the ${T}. That makes it safer to share, so keep the original if you need that information.`);
    faqs.push({ q: `Does converting ${F} to ${T} remove the location from my photos?`, a: `Yes. ${a.privacy} The converted ${T} contains only the picture: the location, date and camera details are left out.` });
  }

  // Where it opens
  const yes = (v) => v === 'yes' || v.startsWith('yes,') || v.startsWith('yes (');
  const where = yes(b.iphone) && yes(b.windows)
    ? `The ${T} opens on iPhones and Windows PCs${b.web ? ' and in every web browser' : ''} without extra apps.`
    : `Opening the ${T}: on iPhone, ${b.iphone}; on Windows, ${b.windows}.${b.web ? '' : ` Web browsers cannot show ${T}, so it is not for websites.`}`;
  changes.push(where);

  // Sizes
  let sizes = '';
  if (a.comp === 'raw') {
    if (LOSSY(b.comp) || b.comp === 'lossy or lossless') sizes = `${F} files from most cameras are ${a.photo}; the ${T} made from one is usually a few megabytes, small enough to email or upload.`;
  } else {
    if (a.photo && b.photo) sizes = `For a typical 12-megapixel phone photo (4000 × 3000 pixels), expect roughly ${a.photo} as ${F} and ${b.photo} as ${T}.`;
    if (a.logo && b.logo) sizes += `${sizes ? ' ' : ''}For a 1000 × 1000 logo or screenshot, expect roughly ${a.logo} as ${F} and ${b.logo} as ${T}.`;
    if (sizes) sizes += ' The real size depends on how much detail the picture has.';
  }
  if (sizes) faqs.push({ q: `Will the ${T} be bigger or smaller than the ${F}?`, a: sizes });

  faqs.push({ q: `Can I open ${T} files on iPhone and Windows?`, a: `On iPhone: ${b.iphone.charAt(0).toUpperCase()}${b.iphone.slice(1)}. On Windows: ${b.windows.charAt(0).toUpperCase()}${b.windows.slice(1)}.${b.web ? ` All current web browsers can show ${T} too.` : ''}`.replace(/: Yes\b/g, ': yes') });

  return { changes, sizes, faqs };
}

// ---------- Audio ----------
function audio(from, to, a, b) {
  const F = label(from), T = label(to);
  const changes = [], faqs = [];
  const song = (m) => mb(m * 4);
  if (a.video) {
    changes.push(`${an(F).replace(/^./, (c) => c.toUpperCase())} ${F} file holds ${a.holds}. Only its sound track (${a.track}) is taken and saved as ${T}; the picture is dropped, so the ${T} is a small fraction of the video's size.`);
  } else if (LOSSY(a.comp) && !LOSSY(b.comp)) {
    changes.push(`${F} is compressed at ${a.rate}; ${T} stores ${b.comp === 'lossless' ? 'every detail with lossless compression' : 'raw, uncompressed samples'}. Nothing more is lost, but the ${T} cannot sound better than the ${F} it came from.`);
  } else if (!LOSSY(a.comp) && LOSSY(b.comp)) {
    changes.push(`${F} keeps every detail of the sound; ${T} is compressed at ${b.rate}, removing detail most people cannot hear and making the file several times smaller.`);
  } else if (LOSSY(a.comp) && LOSSY(b.comp)) {
    changes.push(`${F} and ${T} are both compressed formats, so the sound is decoded and compressed again. Use the same or a higher bitrate than the ${F} had, because a lower one removes more detail.`);
  } else {
    changes.push(`${F} and ${T} both keep every detail, so the sound is identical; only the way it is packed changes.`);
  }

  if (!a.video && a.perMin && b.perMin) {
    changes.push(`Size: ${F} at ${a.rate} takes about ${mb(a.perMin)} per minute, and ${T} at ${b.rate} about ${mb(b.perMin)} per minute. A 4-minute song goes from about ${song(a.perMin)} to about ${song(b.perMin)}.`);
  } else if (a.video && b.perMin) {
    changes.push(`Size: ${T} at ${b.rate} takes about ${mb(b.perMin)} per minute, so a 10-minute video gives about ${mb(b.perMin * 10)} of ${T}.`);
  }

  if (!a.video && a.tags === 'full' && b.tags === 'none') changes.push(`A bare ${T} stream has no room for tags, so the title, artist and album from the ${F} are lost. Choose M4A instead if you want to keep them.`);
  if (!a.video && a.tags === 'none' && b.tags === 'full') changes.push(`${F} carries no song details, but ${T} can: you can add the title and artist in any music app afterwards.`);
  if (b.limit) changes.push(b.limit);
  changes.push(`${T} plays on ${b.devices}.`);

  const sizes = !a.video && a.perMin && b.perMin ? `A 4-minute song is about ${song(a.perMin)} as ${F} and about ${song(b.perMin)} as ${T}.` : '';
  if (b.perMin) faqs.push({ q: `How big will the ${T} file be?`, a: `About ${mb(b.perMin)} for every minute of sound at ${b.rate}${sizes ? `, so ${sizes.charAt(0).toLowerCase()}${sizes.slice(1)}` : '.'}` });
  faqs.push({ q: `Where can I play ${T} files?`, a: `${T} plays on ${b.devices}.` });
  if (!a.video && LOSSY(b.comp)) faqs.push({ q: `Can I convert the ${T} back to ${F} later?`, a: `Yes, but the detail removed when making the ${T} does not come back. Keep your original ${F} if you might need the best quality again.` });
  if (!a.video) faqs.push({ q: `Does ${T} keep album art?`, a: ['MP3', 'M4A'].includes(to) ? `Yes. When your ${F} has cover art, it is copied into the ${T}, along with the title, artist and album.` : `No. The cover picture is left out of ${T} files, though the title, artist and album tags are copied when ${T} can hold them. Convert to MP3 or M4A if you want to keep the cover.` });
  if (a.video) faqs.push({ q: `How long can the ${F} video be?`, a: `Videos up to about 1.5 GB usually work, depending on your device's memory. The length matters less than the file size, because only the sound is extracted.` });
  return { changes, sizes: '', faqs };
}

// ---------- Spreadsheets ----------
function sheet(from, to, a, b) {
  const F = label(from), T = label(to);
  const changes = [], faqs = [];
  if (to === 'PDF') {
    changes.push(`A PDF is a printable page, not a spreadsheet: the ${T} shows your ${F} values laid out as tables, but nothing can be recalculated or sorted.`);
  } else {
    if (!a.sheets && b.sheets) changes.push(`The ${F} table becomes the first sheet of the new ${T}, ready to add more sheets, formulas and formatting.`);
    if (a.rows !== b.rows && /^\d/.test(b.rows) && /^\d/.test(a.rows) && parseInt(b.rows.replace(/,/g, ''), 10) < parseInt(a.rows.replace(/,/g, ''), 10)) changes.push(`${F} allows up to ${a.rows} rows and ${a.cols} columns; ${T} stops at ${b.rows} rows and ${b.cols} columns, so larger sheets will not fit.`);
    if (b.text && b.sep) changes.push(`Values in the ${T} are separated by ${b.sep}. ${b.sep === 'commas' ? 'Text containing commas is wrapped in quotes so columns stay lined up.' : 'Tabs rarely appear inside data, so no quoting is needed for commas in addresses or numbers.'}`);
  }
  if (b.opens) changes.push(`${T} opens in ${b.opens}.`);

  if (a.formulas) faqs.push({ q: `Will my formulas still work in the ${T}?`, a: b.formulas && to !== 'XLS' ? `Yes. Formulas are copied into the ${T} and recalculate when you open it in ${b.opens.split(',')[0]}.` : `No. ${to === 'XLS' ? 'In XLS files from this converter, formulas are saved as their results.' : `${T} cannot store formulas, so each one is replaced by its result.`} Keep the ${F} if you need to keep editing them.` });
  if (/^\d/.test(b.rows)) faqs.push({ q: `How many rows can ${an(T)} ${T} file hold?`, a: `Up to ${b.rows} rows and ${b.cols} columns per sheet.${a.rows !== b.rows && /^\d/.test(a.rows) ? ` ${F} allows ${a.rows} rows.` : ''}` });
  if (b.opens) faqs.push({ q: `What can open ${an(T)} ${T} file?`, a: `${b.opens.charAt(0).toUpperCase()}${b.opens.slice(1)}.` });
  if (a.sheets && !b.sheets && to !== 'PDF' && to !== 'HTML') faqs.push({ q: `What happens to the other sheets in my ${F}?`, a: `Each sheet is saved as its own ${T}, named after the sheet, and you download them together as a ZIP. Choose "First sheet only" if you need just one.` });
  return { changes, sizes: '', faqs };
}

// ---------- Fonts ----------
function font(from, to, a, b) {
  const F = label(from), T = label(to);
  const changes = [], faqs = [];
  if (a.packed && !b.packed) changes.push(`${F} is ${a.sizeNote}; unpacking it gives ${b.sizeNote}, so the ${T} is bigger, with exactly the same letters.`);
  else if (!a.packed && b.packed) changes.push(`${T} is ${b.sizeNote}. The letters, spacing and features are identical; only the packing changes, which makes the file faster for websites to load.`);
  else changes.push(`${F} is ${a.sizeNote} and ${T} is ${b.sizeNote}.`);
  changes.push(b.install ? `${T} fonts install on Windows, macOS and Linux and work in apps like Word, Photoshop and Canva.` : `${T} is a web font: browsers load it with @font-face, but you cannot install it on a computer to use in Word or Photoshop.`);
  changes.push(`Browser support: ${T} works in ${b.web}.`);
  faqs.push({ q: `Can I install ${an(T)} ${T} font on my computer?`, a: b.install ? `Yes. Double-click the ${T} on Windows or macOS and choose Install. It then appears in every app's font list.` : `No. ${T} is only for websites. To install the font, convert it to TTF or OTF instead.` });
  faqs.push({ q: `Which browsers support ${T}?`, a: `${T} works in ${b.web}.${to === 'WOFF2' ? ' It is the only web font file most sites need today.' : ''}` });
  faqs.push({ q: `Will the ${T} be smaller than the ${F}?`, a: `${T} is ${b.sizeNote}, and ${F} is ${a.sizeNote}.` });
  return { changes, sizes: '', faqs };
}

// Main entry: returns { changes, sizes, choose, faqs, privacy } or null
module.exports = function pairContent(t) {
  const a = facts[t.from], b = facts[t.to];
  if (!a || !b || t.category === 'pdf') return null;
  const F = label(t.from), T = label(t.to);
  let out;
  if (a.kind === 'audio') out = audio(t.from, t.to, a, b);
  else if (a.kind === 'sheet') out = sheet(t.from, t.to, a, b);
  else if (a.kind === 'font') out = font(t.from, t.to, a, b);
  else out = image(t.from, t.to, a, b);

  // Which to choose: the case for keeping the source, then what the target is for
  const keep = a.keep ? fill(a.keep, F, T) : '';
  const go = b.people ? `${T} is used by ${b.people}. It holds ${b.holds}.` : '';
  out.choose = [go, keep].filter(Boolean).join(' ');
  out.privacy = a.privacy || {
    audio: 'Recordings are often private: voice notes, interviews, meetings and calls.',
    sheet: `${F} files often hold customer lists, salaries, bank details or other personal data.`,
    font: 'Commercial fonts are licensed files, and many licences do not allow uploading them to other services.',
  }[a.kind] || '';
  out.faqs = out.faqs.slice(0, 2);
  return out;
};
