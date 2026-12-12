// Round 3: recover the 4 matches lost when round 1 crashed before writing.
import fs from 'node:fs';

const ROOT = 'F:/qwen ai/film filter app/35mm history web';
const UA = { 'User-Agent': 'LATENT-archive/1.0 (educational; contact: local)' };
const API = 'https://commons.wikimedia.org/w/api.php';
const sleep = ms => new Promise(r => setTimeout(r, ms));

const TARGETS = [
  { film: 'xp2', file: 'xp2.jpg', w: 1280, h: 862, titleRe: /xp2|ilford/i, terms: ['Ilford XP2 Super', 'Ilford XP2 400'] },
  { film: 'superia', file: 'superia.jpg', w: 1280, h: 1312, titleRe: /superia|fujifilm/i, terms: ['Fujifilm Superia 200', 'Superia 200 film'] },
  { film: 'p30', file: 'p30.jpg', w: 1280, h: 853, titleRe: /p30|ferrania/i, terms: ['Ferrania P30', 'Ferrania P30 Alpha'] },
  { film: 'orwo-np15', file: 'orwo-np15.jpg', w: 1280, h: 853, titleRe: /orwo|np.?15/i, terms: ['ORWO NP 15', 'ORWO NP15 box', 'VEB Filmfabrik Wolfen NP'] }
];
const NOTES = {
  xp2: 'Ilford XP2 Super 400 box and 135 canister; "Black & White Film · C41" label legible.',
  superia: 'Fujifilm Superia 200 135 canister; 36 exp, DX coding, Process CN-16 (C-41).',
  p30: 'Ferrania P30 Alpha 135/36 box; Panchro film 80 ASA, Made in Italy.',
  'orwo-np15': 'ORWO NP 15 135-36 box; Schwarzweiss-Negativfilm, panchromatic (VEB Filmfabrik Wolfen design).'
};

async function jget(url) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const res = await fetch(url, { headers: UA });
    const text = await res.text();
    if (text.trimStart().startsWith('{')) { await sleep(3000); return JSON.parse(text); }
    console.log(`  rate-limited (attempt ${attempt + 1}), backing off 12s...`);
    await sleep(12000);
  }
  throw new Error('rate limit persisted');
}
const strip = s => String(s || '').replace(/<[^>]*>/g, '').replace(/&#0?39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&').trim();

const existingPath = ROOT + '/scratch/latent-research/images-packaging-new.json';
const existing = JSON.parse(fs.readFileSync(existingPath, 'utf8').replace(/^﻿/, ''));
const have = new Set(existing.map(e => e.film));

for (const t of TARGETS) {
  if (have.has(t.film)) continue;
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
          title: p.title, local: `images/packaging/${t.file}`, note: NOTES[t.film] || '',
          commonsPage: info.descriptionpageurl || `https://commons.wikimedia.org/wiki/${encodeURIComponent(p.title.replace(/ /g, '_'))}`,
          author: strip(em.Artist?.value), license: strip(em.LicenseShortName?.value),
          licenseUrl: em.LicenseUrl?.value || '', origUrl: info.url, thumbUrl: info.thumburl,
          width: info.width, height: info.height, retrieved: '2026-12-11'
        };
        break;
      }
    }
    await sleep(2000);
  }
  if (match) { existing.push(match); console.log(`${t.film}: MATCH ${match.title} (${match.license || 'NO LICENSE'})`); }
  else console.log(`${t.film}: NO MATCH`);
}
fs.writeFileSync(existingPath, JSON.stringify(existing, null, 2));
console.log(`\nimages-packaging-new.json now holds ${existing.length} entries`);
