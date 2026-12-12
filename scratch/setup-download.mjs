// LATENT V4 setup: extract V3 data, download images locally, build license ledger seed.
import fs from 'node:fs';
import path from 'node:path';

const ROOT = 'F:/qwen ai/film filter app/35mm history web';
const UA = { 'User-Agent': 'LATENT-archival-education/1.0 (local educational project; contact via site)' };

// ---- 1. Extract V3 data ----
const html = fs.readFileSync(path.join(ROOT, 'legacy/latent-v3-index.html'), 'utf8');
const js = html.slice(html.indexOf('<script>') + 8, html.indexOf('</script>'));
const dataPart = js.slice(js.indexOf('const $=id=>'), js.indexOf('const esc='));
const fn = new Function(dataPart + '; return {types, sources, raw, films, events, media};');
const { sources, raw, films, media } = fn();

fs.writeFileSync(path.join(ROOT, 'scratch/v3-films.json'), JSON.stringify(films, null, 2));
fs.writeFileSync(path.join(ROOT, 'scratch/v3-media.json'), JSON.stringify(media, null, 2));
fs.writeFileSync(path.join(ROOT, 'scratch/v3-sources.json'), JSON.stringify(sources, null, 2));
console.log('extracted:', films.length, 'films |', Object.keys(media.packaging).length, 'packaging |', Object.keys(media.samples).length, 'sample films |', Object.keys(sources).length, 'sources');

// ---- 2. Build image job list ----
const jobs = [];
for (const [id, m] of Object.entries(media.packaging)) {
  jobs.push({ key: `packaging:${id}`, kind: 'packaging', film: id, title: m.file, note: m.note, page: m.page, local: `images/packaging/${id}.jpg` });
}
for (const [id, list] of Object.entries(media.samples)) {
  list.forEach((m, i) => {
    jobs.push({ key: `sample:${id}:${i + 1}`, kind: 'sample', film: id, idx: i + 1, title: m.file, note: m.note, page: m.page, author: m.author, license: m.license, local: `images/samples/${id}-${i + 1}.jpg` });
  });
}

// ---- 3. Commons API metadata (batched) ----
function stripHtml(s) {
  return String(s || '').replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&apos;/g, "'").replace(/\s+/g, ' ').trim();
}
const titles = jobs.map(j => 'File:' + j.title.replace(/ /g, '_')).join('|');
const api = new URL('https://commons.wikimedia.org/w/api.php');
api.searchParams.set('action', 'query');
api.searchParams.set('prop', 'imageinfo');
api.searchParams.set('iiprop', 'url|extmetadata');
api.searchParams.set('iiurlwidth', '1600');
api.searchParams.set('format', 'json');
api.searchParams.set('titles', titles);
const apiRes = await fetch(api, { headers: UA });
if (!apiRes.ok) throw new Error('Commons API HTTP ' + apiRes.status);
const apiJson = await apiRes.json();
const pages = apiJson.query?.pages || {};
const byTitle = new Map();
for (const p of Object.values(pages)) {
  if (p.imageinfo?.[0]) byTitle.set(p.title.replace(/^File:/, '').replace(/ /g, '_'), p.imageinfo[0]);
}
console.log('api pages matched:', byTitle.size, '/', jobs.length);

// ---- 4. Download ----
const ledger = { updated: '2026-12-11', policy: 'Every image on this site is a real photograph of a real object or a real photograph taken on the named stock, sourced from Wikimedia Commons, museum/archive开放资源, or credited photographers. No AI-generated or invented imagery. License and attribution recorded per image; source pages linked in the UI.', images: [] };
const report = { ok: 0, failed: [] };
const limit = 4;
let cursor = 0;
async function worker() {
  while (cursor < jobs.length) {
    const j = jobs[cursor++];
    const entry = { id: j.key, kind: j.kind, film: j.film, title: j.title, local: j.local, note: j.note || '', commonsPage: j.page || ('https://commons.wikimedia.org/wiki/File:' + j.title.replace(/ /g, '_')), author: j.author || '', license: j.license || '', licenseUrl: '', origUrl: '', thumbUrl: '', width: 0, height: 0, retrieved: '2026-12-11' };
    try {
      const titleKey = j.title.replace(/ /g, '_');
      const ii = byTitle.get(titleKey);
      if (!ii) { report.failed.push({ key: j.key, reason: 'no api match for ' + j.title }); continue; }
      entry.origUrl = ii.url || '';
      entry.thumbUrl = ii.thumburl || '';
      entry.width = ii.width || 0;
      entry.height = ii.height || 0;
      const em = ii.extmetadata || {};
      const apiAuthor = stripHtml(em.Artist?.value || '');
      const apiLicense = stripHtml(em.LicenseShortName?.value || '');
      const apiLicenseUrl = stripHtml(em.LicenseUrl?.value || '');
      if (!entry.author && apiAuthor) entry.author = apiAuthor;
      if (!entry.license && apiLicense) entry.license = apiLicense;
      if (apiLicenseUrl) entry.licenseUrl = apiLicenseUrl;
      const dest = path.join(ROOT, j.local);
      if (!fs.existsSync(dest) || fs.statSync(dest).size === 0) {
        const dlUrl = (ii.thumburl && ii.thumbwidth <= 1600) ? ii.thumburl : ii.url;
        const r = await fetch(dlUrl, { headers: UA });
        if (!r.ok) { report.failed.push({ key: j.key, reason: 'download HTTP ' + r.status + ' ' + dlUrl }); continue; }
        const buf = Buffer.from(await r.arrayBuffer());
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.writeFileSync(dest, buf);
      }
      entry.bytes = fs.statSync(dest).size;
      report.ok++;
    } catch (e) {
      report.failed.push({ key: j.key, reason: String(e && e.message || e) });
    }
    ledger.images.push(entry);
  }
}
await Promise.all(Array.from({ length: limit }, worker));
fs.writeFileSync(path.join(ROOT, 'data/licenses.json'), JSON.stringify(ledger, null, 2));
fs.writeFileSync(path.join(ROOT, 'scratch/download-report.json'), JSON.stringify(report, null, 2));
console.log('downloaded:', report.ok, '/', jobs.length, '| failed:', report.failed.length);
if (report.failed.length) console.log(JSON.stringify(report.failed, null, 2));
