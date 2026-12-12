// Round 2: match the 4 unmatched packaging files to Commons sources.
// Adds title-relevance filter (dimension-only matching produced a false positive) + rate-limit backoff.
import fs from 'node:fs';

const ROOT = 'F:/qwen ai/film filter app/35mm history web';
const UA = { 'User-Agent': 'LATENT-archive/1.0 (educational; contact: local)' };
const API = 'https://commons.wikimedia.org/w/api.php';
const sleep = ms => new Promise(r => setTimeout(r, ms));

const TARGETS = [
  { film: 'vista', file: 'vista-alt.jpg', w: 1280, h: 853, titleRe: /agfa|vista/i, terms: ['Agfa Vista 200 film', 'Agfa Vista box', 'Agfa Vista 2x36'] },
  { film: 'konica-centuria', file: 'konica-centuria.jpg', w: 1280, h: 1024, titleRe: /centuria|konica/i, terms: ['Konica Centuria Super', 'Konica Centuria 100', 'Centuria film'] },
  { film: 'konica-vx', file: 'konica-vx.jpg', w: 1280, h: 1024, titleRe: /vx|konica/i, terms: ['Konica VX 100 Super', 'Konica Minolta VX 100', 'Konica VX film'] },
  { film: 'apx', file: 'apx.jpg', w: 1024, h: 768, titleRe: /apx|agfa|agfapan/i, terms: ['Agfa APX 25', 'Agfapan APX 25', 'Agfa APX professional'] }
];

async function jget(url) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(url, { headers: UA });
    const text = await res.text();
    if (text.trimStart().startsWith('{')) { await sleep(2500); return JSON.parse(text); }
    console.log(`  rate-limited (attempt ${attempt + 1}), backing off 10s...`);
    await sleep(10000);
  }
  throw new Error('rate limit persisted');
}
const strip = s => String(s || '').replace(/<[^>]*>/g, '').replace(/&#0?39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&').trim();

const existingPath = ROOT + '/scratch/latent-research/images-packaging-new.json';
const existing = fs.existsSync(existingPath) ? JSON.parse(fs.readFileSync(existingPath, 'utf8').replace(/^﻿/, '')) : [];
const out = existing.filter(e => !['vista', 'konica-centuria', 'konica-vx', 'apx'].includes(e.film));

for (const t of TARGETS) {
  let match = null;
  for (const term of t.terms) {
    if (match) break;
    const sr = await jget(`${API}?action=query&list=search&srsearch=${encodeURIComponent(term)}&srnamespace=6&srlimit=20&format=json`);
    const titles = (sr.query?.search || []).map(x => x.title).filter(x => t.titleRe.test(x));
    if (!titles.length) { console.log(`${t.film}: term "${term}" → no title-relevant hits`); continue; }
    const ii = await jget(`${API}?action=query&titles=${encodeURIComponent(titles.join('|'))}&prop=imageinfo&iiprop=url|size|extmetadata&iiurlwidth=1280&format=json`);
    for (const p of Object.values(ii.query?.pages || {})) {
      const info = p.imageinfo?.[0];
      if (!info) continue;
      if ((info.thumbwidth === t.w && info.thumbheight === t.h) || (info.width === t.w && info.height === t.h)) {
        const em = info.extmetadata || {};
        match = {
          id: `packaging:${t.film}`, kind: 'packaging', film: t.film,
          title: p.title, local: `images/packaging/${t.file}`, note: '',
          commonsPage: info.descriptionpageurl || `https://commons.wikimedia.org/wiki/${encodeURIComponent(p.title.replace(/ /g, '_'))}`,
          author: strip(em.Artist?.value), license: strip(em.LicenseShortName?.value),
          licenseUrl: em.LicenseUrl?.value || '', origUrl: info.url, thumbUrl: info.thumburl,
          width: info.width, height: info.height, retrieved: '2026-12-11'
        };
        break;
      }
    }
    await sleep(1500);
  }
  if (match) { out.push(match); console.log(`${t.film}: MATCH ${match.title} (${match.license || 'NO LICENSE'})`); }
  else console.log(`${t.film}: NO MATCH`);
}
fs.writeFileSync(existingPath, JSON.stringify(out, null, 2));
console.log(`\nwrote ${out.length} entries to images-packaging-new.json`);
