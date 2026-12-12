// LATENT V4 — integrate verified research batches + image ledgers into data/.
// Re-runnable: picks up any scratch/latent-research/batch-*.json with records.
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve('F:/qwen ai/film filter app/35mm history web');
const LR = path.join(ROOT, 'scratch/latent-research');
const filmsPath = path.join(ROOT, 'data/films.json');
const ledPath = path.join(ROOT, 'data/licenses.json');

const readJSON = p => JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, ''));
const doc = readJSON(filmsPath);
const seeds = doc.films;
const seedById = Object.fromEntries(seeds.map(f => [f.id, f]));

// ---------- collect batches (stable order: batch-1, 1c, 2a, 2c, 3a, 3b, 4, 5) ----------
const batchFiles = fs.readdirSync(LR).filter(f => /^batch-.*\.json$/.test(f)).sort();
const incoming = [];
for (const f of batchFiles) {
  try {
    const d = readJSON(path.join(LR, f));
    const arr = Array.isArray(d) ? d : (d.films || []);
    const ok = arr.filter(r => r && r.id && r.identity && r.identity.brand && r.identity.name && r.verification);
    if (ok.length) incoming.push(...ok.map(r => ({ file: f, rec: r })));
    console.log(`${f}: ${arr.length} records (${ok.length} schema-ok)`);
  } catch (e) { console.log(`${f}: PARSE FAIL ${e.message}`); }
}

// ---------- merge films ----------
// Phase-1 scope gate: 35mm/135 only. Legacy Ektapan had NO 135 format (Kodak F-10:
// sheets + wide rolls only) → held out of the Phase-1 site, preserved for later phases.
const OUT_OF_PHASE1 = { ektapan: 'Legacy Kodak Ektapan was never offered in 135 (Kodak F-10: sheets 4x5-11x14 + 70mm/3.5in rolls). Phase 1 is 35mm/135 only; record preserved here for a future format phase. The 2026 "Ektapan 100/400" namesake is a renamed T-Max line (see tmax record).' };
const held = [];
const keptIncoming = incoming.filter(x => {
  if (OUT_OF_PHASE1[x.rec.id]) { held.push(x.rec); return false; }
  return true;
});
const merged = seeds.map(f => {
  const hit = keptIncoming.find(x => x.rec.id === f.id);
  if (!hit) return f;
  const r = hit.rec;
  // preserve seed media unless the batch record supplies its own
  const media = (r.media && (r.media.packaging?.length || r.media.samples?.length)) ? r.media : f.media;
  return { ...r, media };
});
const known = new Set(merged.map(f => f.id));
for (const { rec } of keptIncoming) {
  if (!known.has(rec.id)) { merged.push({ media: { packaging: [], samples: [] }, ...rec }); known.add(rec.id); }
}
if (held.length) {
  const fp = path.join(ROOT, 'data/future-records.json');
  const existing = fs.existsSync(fp) ? readJSON(fp) : { note: 'Researched records held out of the Phase-1 (35mm/135) site.', records: [] };
  const exIds = new Set(existing.records.map(r => r.id));
  for (const r of held) if (!exIds.has(r.id)) existing.records.push(r);
  fs.writeFileSync(fp, JSON.stringify(existing, null, 2));
  console.log(`held out of Phase 1 (written to data/future-records.json): ${held.map(r => r.id).join(', ')}`);
}
doc.films = merged;
doc.updated = '2026-12-11';

// ---------- merge image ledgers (before films so media wiring can use them) ----------
const led = readJSON(ledPath);
const byId = new Map(led.images.map(i => [i.id, i]));
const byLocal = new Map(led.images.map(i => [i.local, i]));
let added = 0, skipped = 0;
for (const name of ['images-packaging-new.json', 'images-packaging-retry.json', 'images-samples.json', 'images-samples-new.json', 'pack-p1.json', 'pack-p2.json', 'pack-p3.json', 'pack-p4.json', 'pack-p5.json', 'samples-gap.json']) {
  const p = path.join(LR, name);
  if (!fs.existsSync(p)) continue;
  let arr;
  try { arr = readJSON(p); } catch { console.log(`${name}: PARSE FAIL`); continue; }
  arr = Array.isArray(arr) ? arr : (arr.images || []);
  for (const img of arr) {
    if (!img || !img.id || !img.local) { skipped++; continue; }
    const abs = path.join(ROOT, img.local);
    if (!fs.existsSync(abs)) { console.log(`  skip ${img.id}: file missing (${img.local})`); skipped++; continue; }
    if (byId.has(img.id) || byLocal.has(img.local)) { skipped++; continue; }
    if (!img.width || !img.height) {
      const buf = fs.readFileSync(abs);
      let i = 2;
      while (i < buf.length - 9) {
        if (buf[i] !== 0xff) { i++; continue; }
        const m = buf[i + 1];
        if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) { img.width = buf.readUInt16BE(i + 5); img.height = buf.readUInt16BE(i + 7); break; }
        i += 2 + buf.readUInt16BE(i + 2);
      }
    }
    if (!img.author || !img.license) { console.log(`  skip ${img.id}: missing author/license`); skipped++; continue; }
    led.images.push(img); byId.set(img.id, img); byLocal.set(img.local, img); added++;
    console.log(`  + ${img.id} (${img.local})`);
  }
}

// ---------- wire verified images into film records ----------
for (const img of led.images) {
  const f = merged.find(x => x.id === img.film);
  if (!f) continue;
  f.media = f.media || { packaging: [], samples: [] };
  if (img.kind === 'packaging' && !f.media.packaging.includes(img.id)) f.media.packaging.push(img.id);
  if (img.kind === 'sample' && !f.media.samples.includes(img.id)) f.media.samples.push(img.id);
}
fs.writeFileSync(ledPath, JSON.stringify(led, null, 2));
console.log(`\nledger: ${led.images.length} images (+${added} added, ${skipped} skipped)`);
fs.writeFileSync(filmsPath, JSON.stringify(doc, null, 2));

const verifiedIds = keptIncoming.map(x => x.rec.id);
const stillSeed = seeds.filter(f => !verifiedIds.includes(f.id)).map(f => f.id);
const newIds = keptIncoming.map(x => x.rec.id).filter(id => !seedById[id]);
console.log(`\nfilms: ${merged.length} total (${seeds.length} seeds + ${newIds.length} new)`);
console.log(`verified batches cover: ${verifiedIds.join(', ')}`);
console.log(`still on seed data: ${stillSeed.length ? stillSeed.join(', ') : 'none'}`);
