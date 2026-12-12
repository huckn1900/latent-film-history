// LATENT V4 data setup: (a) patch license ledger dimensions from JPEG files,
// (b) fetch + localize Inter / IBM Plex Mono (OFL), (c) seed films.json / events-extra.json / sources.json from V3.
import fs from 'node:fs';
import path from 'node:path';

const ROOT = 'F:/qwen ai/film filter app/35mm history web';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';

// ---------- (a) JPEG dimensions ----------
function jpegSize(buf) {
  let i = 2;
  while (i < buf.length - 9) {
    if (buf[i] !== 0xff) { i++; continue; }
    const marker = buf[i + 1];
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
    }
    const len = buf.readUInt16BE(i + 2);
    i += 2 + len;
  }
  return null;
}
const ledPath = path.join(ROOT, 'data/licenses.json');
const ledger = JSON.parse(fs.readFileSync(ledPath, 'utf8'));
let patched = 0;
for (const img of ledger.images) {
  if (!img.width) {
    const f = path.join(ROOT, img.local);
    if (fs.existsSync(f)) {
      const s = jpegSize(fs.readFileSync(f));
      if (s) { img.width = s.width; img.height = s.height; patched++; }
    }
  }
}
fs.writeFileSync(ledPath, JSON.stringify(ledger, null, 2));
console.log(`ledger: ${ledger.images.length} images, dimensions patched: ${patched}`);

// ---------- (b) fonts ----------
const fontDir = path.join(ROOT, 'assets/fonts');
fs.mkdirSync(fontDir, { recursive: true });
const cssUrl = 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;700;800&family=IBM+Plex+Mono:wght@400;600;700&display=swap';
try {
  const cssRes = await fetch(cssUrl, { headers: { 'User-Agent': UA } });
  const css = await cssRes.text();
  // extract @font-face blocks, keep latin subsets only
  const blocks = css.match(/@font-face\s*{[^}]+}/g) || [];
  let out = '/* Inter + IBM Plex Mono (SIL Open Font License 1.1), bundled locally for offline use. */\n';
  const seen = new Set();
  for (const b of blocks) {
    const range = (b.match(/unicode-range:\s*([^;]+);/) || [])[1] || '';
    if (!range.includes('U+0000-00FF')) continue; // latin block only
    const fam = (b.match(/font-family:\s*'([^']+)'/) || [])[1];
    const wght = (b.match(/font-weight:\s*(\d+)/) || [])[1];
    const url = (b.match(/url\((https:[^)]+\.woff2)\)/) || [])[1];
    if (!fam || !wght || !url) continue;
    const key = fam + '-' + wght;
    if (seen.has(key)) continue;
    seen.add(key);
    const fname = `${fam.toLowerCase().replace(/\s+/g, '-')}-${wght}.woff2`;
    const r = await fetch(url, { headers: { 'User-Agent': UA } });
    if (!r.ok) { console.log('font download failed:', key, r.status); continue; }
    fs.writeFileSync(path.join(fontDir, fname), Buffer.from(await r.arrayBuffer()));
    out += `@font-face{font-family:'${fam}';font-style:normal;font-weight:${wght};font-display:swap;src:url('../assets/fonts/${fname}') format('woff2');unicode-range:${range.trim()};}\n`;
  }
  fs.writeFileSync(path.join(ROOT, 'assets/fonts.css'), out);
  console.log(`fonts: ${seen.size} faces ->`, [...seen].join(', '));
} catch (e) {
  console.log('font fetch failed (will fall back to system stack):', e.message);
}

// ---------- (c) seed V4 data from V3 ----------
const v3films = JSON.parse(fs.readFileSync(path.join(ROOT, 'scratch/v3-films.json'), 'utf8'));
const v3media = JSON.parse(fs.readFileSync(path.join(ROOT, 'scratch/v3-media.json'), 'utf8'));
const v3sources = JSON.parse(fs.readFileSync(path.join(ROOT, 'scratch/v3-sources.json'), 'utf8'));

const ledgerIds = new Set(ledger.images.map(i => i.id));
const films = v3films.map(f => {
  const num = parseInt(String(f.iso), 10);
  const packaging = ledgerIds.has('packaging:' + f.id) ? ['packaging:' + f.id] : [];
  const samples = [];
  for (let i = 1; i <= (v3media.samples[f.id] || []).length; i++) {
    const id = `sample:${f.id}:${i}`;
    if (ledgerIds.has(id)) samples.push(id);
  }
  const srcUrl = v3sources[f.source] ? v3sources[f.source][1] : '';
  return {
    id: f.id,
    identity: {
      brand: f.brand, name: f.name, format: '135', type: f.type,
      status: 'unknown', statusNote: 'V3 seed — pending verification',
      milestoneYear: f.year, milestoneLabel: f.dateNote || (f.name + ' launch')
    },
    events: srcUrl ? [{ year: f.year, kind: 'model', label: f.dateNote || (f.name + ' launch'), source: srcUrl }] : [],
    technical: {
      iso: f.iso, isoNominal: Number.isFinite(num) ? num : null,
      process: f.process, base: 'Unknown', grain: 'Unknown',
      colorCharacteristics: f.character, latitude: 'Unknown',
      development: f.process
    },
    historical: {
      manufacturer: f.brand, background: f.history, importance: '',
      significance: 'Unknown', revisions: 'Unknown', discontinuation: 'Unknown'
    },
    character: f.character,
    media: { packaging, samples },
    verification: { confidence: 'low', flags: ['V3 seed record — verification in progress'], sources: srcUrl ? [srcUrl] : [] }
  };
});
fs.mkdirSync(path.join(ROOT, 'data'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'data/films.json'), JSON.stringify({ schemaVersion: 4, updated: '2026-12-11', films }, null, 2));

// timeline: non-film milestones (film milestones are generated from films at build time)
const v3events = [
  { year: 1914, kind: 'milestone', title: 'A smaller camera changes everything.', history: 'Oskar Barnack’s Ur-Leica prototype adapted 35mm cinema film for still photography. The 24 × 36 mm image area would become a defining format.', sourceUrl: v3sources.leica[1], art: '24 × 36 mm' },
  { year: 1925, kind: 'milestone', title: 'Photography goes portable.', history: 'Leica I enters series production, making the compact 35mm camera a practical tool for spontaneous photography and photojournalism.', sourceUrl: v3sources.leica25[1], art: 'Leica I' },
  { year: 1934, kind: 'milestone', title: 'The cassette becomes a standard.', history: 'Kodak introduces the preloaded 135 cartridge with the Retina era, making daylight loading of 35mm still film more convenient.', sourceUrl: v3sources.format[1], art: '135 / 35 mm' }
];
fs.writeFileSync(path.join(ROOT, 'data/events-extra.json'), JSON.stringify(v3events, null, 2));

// sources registry (V3 set; research batches will add more during integration)
const sources = Object.fromEntries(Object.entries(v3sources).map(([k, v]) => [k, { label: v[0], url: v[1] }]));
fs.writeFileSync(path.join(ROOT, 'data/sources.json'), JSON.stringify({ updated: '2026-12-11', registry: sources }, null, 2));

console.log(`seeded: ${films.length} films, ${v3events.length} extra events, ${Object.keys(sources).length} sources`);
