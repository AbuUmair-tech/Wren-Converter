module.exports = function (eleventyConfig) {
  eleventyConfig.addPassthroughCopy({ 'src/assets': 'assets' });
  // GitHub Pages: custom domain file, no Jekyll, and a classic favicon at the root
  eleventyConfig.addPassthroughCopy({ 'src/CNAME': 'CNAME', 'src/.nojekyll': '.nojekyll', 'src/BingSiteAuth.xml': 'BingSiteAuth.xml', 'src/85ca8c0560ca767d81c1e959226f7678.txt': '85ca8c0560ca767d81c1e959226f7678.txt', 'src/assets/img/favicon.ico': 'favicon.ico' });
  eleventyConfig.addPassthroughCopy({
    'node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2':
      'assets/fonts/inter-latin-wght-normal.woff2',
  });
  eleventyConfig.addWatchTarget('src/assets/');

  // Tools in one category: {{ tools | inCategory(cat.slug) }}
  eleventyConfig.addFilter('inCategory', (tools, slug) => tools.filter((t) => t.category === slug));
  eleventyConfig.addFilter('bySlug', (list, slug) => list.find((x) => x.slug === slug));
  eleventyConfig.addFilter('where', (list, key, value) => list.filter((x) => x[key] === value));
  eleventyConfig.addFilter('year', () => new Date().getFullYear());
  eleventyConfig.addFilter('filesize', (b) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`));
  eleventyConfig.addFilter('seconds', (ms) => (ms < 1000 ? 'under a second' : `about ${Math.round(ms / 100) / 10} seconds`));
  // "a" or "an" by how the format name is spoken: an MP3, an SVG, but a HEIC, a FLAC
  const AN = new Set(['AVIF', 'AAC', 'AIFF', 'AMR', 'ARW', 'EOT', 'HTML', 'ICO', 'M4A', 'MKV', 'MP3', 'MP4', 'ODS', 'OGG', 'OPUS', 'ORF', 'OTF', 'RW2', 'SVG', 'XLS', 'XLSX', 'XLSM']);
  eleventyConfig.addFilter('article', (code) => (AN.has(code) ? 'an' : 'a'));
  eleventyConfig.addFilter('humanDate', (iso) => new Date(iso + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }));
  // When each page last really changed: src/_data/pageDates.json, kept by scripts/page-dates.mjs.
  // A page missing from that file is new, so it gets the build date.
  const fs = require('node:fs');
  const DATES = `${__dirname}/src/_data/pageDates.json`;
  let dates = null, datesAt = 0;
  const pageDates = () => {
    const at = fs.existsSync(DATES) ? fs.statSync(DATES).mtimeMs : 0;
    if (!dates || at !== datesAt) { dates = at ? JSON.parse(fs.readFileSync(DATES, 'utf8')) : {}; datesAt = at; }
    return dates;
  };
  const BUILD_DATE = new Date().toISOString().slice(0, 10);
  eleventyConfig.addFilter('pageDate', (url) => pageDates()[url]?.date || BUILD_DATE);
  eleventyConfig.addFilter('latestPageDate', () => Object.values(pageDates()).reduce((m, p) => (p.date > m ? p.date : m), '') || BUILD_DATE);
  const BUILD_ID = Date.now().toString(36);
  eleventyConfig.addFilter('buildId', () => BUILD_ID);
  // Display spelling of a format code: WEBP -> WebP
  const LABELS = { WEBP: 'WebP' };
  eleventyConfig.addFilter('fmt', (code) => LABELS[code] || code);
  eleventyConfig.addFilter('toolName', (t) =>
    t.name || `${LABELS[t.from] || t.from} to ${LABELS[t.to] || t.to}`);

  return {
    dir: { input: 'src', includes: '_includes', data: '_data', output: '_site' },
    htmlTemplateEngine: 'njk',
    markdownTemplateEngine: 'njk',
  };
};
