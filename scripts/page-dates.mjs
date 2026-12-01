// Keeps a truthful "last changed" date for every page.
//
// Run after a build, before committing:  npm run build && npm run dates
// For each built page it fingerprints what a reader and a search engine see (title,
// description and the main content, ignoring dates and build ids). When the fingerprint
// differs from the one stored in src/_data/pageDates.json, the page's date becomes today.
// The sitemap <lastmod>, the "Updated" byline, dateModified in structured data and the
// policy pages' "Last updated" all read from that file.
//
//   node scripts/page-dates.mjs [--site _site] [--date YYYY-MM-DD]
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(fileURLToPath(import.meta.url), '..', '..');
const arg = (name, fallback) => { const i = process.argv.indexOf(name); return i > -1 ? process.argv[i + 1] : fallback; };
const site = arg('--site', join(root, '_site'));
const today = arg('--date', new Date().toISOString().slice(0, 10));
const store = join(root, 'src/_data/pageDates.json');
if (!/^\d{4}-\d{2}-\d{2}$/.test(today)) throw new Error(`Bad --date ${today}`);
if (!existsSync(site)) throw new Error(`No build at ${site}. Run the build first.`);

const pages = [];
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) { if (name !== 'assets') walk(p); }
    else if (name === 'index.html') pages.push(p);
  }
};
walk(site);

const pick = (html, re) => (html.match(re) || [, ''])[1];
function fingerprint(html) {
  const title = pick(html, /<title>([\s\S]*?)<\/title>/);
  const desc = pick(html, /<meta name="description" content="([^"]*)"/);
  const main = pick(html, /<main[^>]*>([\s\S]*?)<\/main>/)
    .replace(/<script[\s\S]*?<\/script>/g, '')
    .replace(/<time[^>]*>[\s\S]*?<\/time>/g, '')
    .replace(/<p class="updated">[\s\S]*?<\/p>/g, '')
    .replace(/\?v=[\w-]+/g, '')
    .replace(/\s+/g, ' ');
  return createHash('sha256').update(`${title}\n${desc}\n${main}`).digest('hex').slice(0, 16);
}

const old = existsSync(store) ? JSON.parse(readFileSync(store, 'utf8')) : {};
const next = {};
let changed = 0, added = 0;
for (const file of pages) {
  const url = '/' + relative(site, file).split(sep).join('/').replace(/index\.html$/, '');
  const hash = fingerprint(readFileSync(file, 'utf8'));
  const prev = old[url];
  if (!prev) added++;
  else if (prev.hash !== hash) changed++;
  next[url] = prev && prev.hash === hash ? prev : { hash, date: today };
}
const sorted = Object.fromEntries(Object.keys(next).sort().map((k) => [k, next[k]]));
writeFileSync(store, JSON.stringify(sorted, null, 1) + '\n');
console.log(`page dates: ${pages.length} pages, ${changed} changed, ${added} new, ${Object.keys(old).length - Object.keys(old).filter((k) => next[k]).length} removed (date ${today})`);
