// Match locally-verified packaging files to their Wikimedia Commons sources by dimensions.
import fs from 'node:fs';

const ROOT = 'F:/qwen ai/film filter app/35mm history web';
const UA = { 'User-Agent': 'LATENT-archive/1.0 (educational; contact: local)' };
const API = 'https://commons.wikimedia.org/w/api.php';

const TARGETS = [
  { film: 'xp2', file: 'xp2.jpg', w: 1280, h: 862, terms: ['Ilford XP2 Super', 'Ilford XP2'] },
  { film: 'vista', file: 'vista-alt.jpg', w: 1280, h: 853, terms: ['Agfa Vista 200', 'Agfa Vista film'] },
  { film: 'superia', file: 'superia.jpg', w: 1280, h: 1312, terms: ['Fujifilm Superia 200', 'Fujifilm Superia'] },
  { film: 'p30', file: 'p30.jpg', w: 1280, h: 853, terms: ['Ferrania P30', 'Ferrania P30 Alpha'] },
  { film: 'orwo-np15', file: 'orwo-np15.jpg', w: 1280, h: 853, terms: ['ORWO NP 15', 'ORWO NP15', 'ORWO film'] },
  { film: 'konica-centuria', file: 'konica-centuria.jpg', w: 1280, h: 1024, terms: ['Konica Centuria', 'Centuria Super'] },
  { film: 'konica-vx', file: 'konica-vx.jpg', w: 1280, h: 1024, terms: ['Konica VX 100', 'Konica Minolta VX', 'Konica VX'] },
  { film: 'apx', file: 'apx.jpg', w: 1024, h: 768, terms: ['Agfa APX 25', 'Agfapan APX', 'Agfa APX'] }
];

const j = async url => (await fetch(url, { headers: UA })).json();
const strip = s => String(s || '').replace(/<[^>]*>/g, '').replace(/&#0?39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&').trim();

const out = [];
for (const t of TARGETS) {
  let match = null;
  for (const term of t.terms) {
    if (match) break;
    const sr = await j(`${API}?action=query&list=search&srsearch=${encodeURIComponent(term)}&srnamespace=6&srlimit=20&format=json`);
    const titles = (sr.query?.search || []).map(x => x.title);
    if (!titles.length) continue;
    // batch imageinfo with thumb at 1280 to compare dimensions
    const ii = await j(`${API}?action=query&titles=${encodeURIComponent(titles.join('|'))}&prop=imageinfo&iiprop=url|size|extmetadata&iiurlwidth=1280&format=json`);
    const pages = Object.values(ii.query?.pages || {});
    for (const p of pages) {
      const info = p.imageinfo?.[0];
      if (!info) continue;
      const tw = info.thumbwidth, th = info.thumbheight;
      const ow = info.width, oh = info.height;
      if ((tw === t.w && th === t.h) || (ow === t.w && oh === t.h)) {
        const em = info.extmetadata || {};
        match = {
          id: `packaging:${t.film}`, kind: 'packaging', film: t.film,
          title: p.title, local: `images/packaging/${t.file}`,
          note: '', commonsPage: info.descriptionpageurl || `https://commons.wikimedia.org/wiki/${encodeURIComponent(p.title.replace(/ /g, '_'))}`,
          author: strip(em.Artist?.value), license: strip(em.LicenseShortName?.value),
          licenseUrl: info.extmetadata?.LicenseUrl?.value || '',
          origUrl: info.url, thumbUrl: info.thumburl, width: info.width, height: info.height,
          matched: (tw === t.w && th === t.h) ? 'thumb-1280' : 'original',
          retrieved: '2026-12-11'
        };
        break;
      }
    }
  }
  if (match) { out.push(match); console.log(`${t.film}: MATCH ${match.title} (${match.matched}, ${match.license || 'NO LICENSE'})`); }
  else console.log(`${t.film}: NO MATCH`);
}
fs.writeFileSync(ROOT + '/scratch/latent-research/images-packaging-new.json', JSON.stringify(out, null, 2));
console.log(`\nwrote ${out.length}/8 matches to images-packaging-new.json`);
