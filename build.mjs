// ============================================================
// LATENT V4 — static site generator (zero dependencies)
// Reads:  data/films.json, data/licenses.json, data/sources.json,
//         data/events-extra.json, data/site.json (optional),
//         src/latent.css, src/latent.js, assets/fonts.css, assets/fonts/*, images/**
// Writes: dist/ — index.html, films/<id>.html, credits.html, sources.html,
//         assets/, images/, robots.txt, sitemap.xml (when baseUrl is set)
// ============================================================
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.join(ROOT, 'dist');

// ---------- load ----------
const readJSON = p => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8').replace(/^﻿/, ''));
const filmsDoc = readJSON('data/films.json');
const ledger = readJSON('data/licenses.json');
const sourcesDoc = readJSON('data/sources.json');
const extraEvents = fs.existsSync(path.join(ROOT, 'data/events-extra.json')) ? readJSON('data/events-extra.json') : [];
let site = { baseUrl: '', title: 'LATENT — The History of Photographic Film', description: 'A documented history of 35mm photographic film: cameras, film stocks, processing and photographs from the earliest milestones to the present.', edition: 'Vol. 01' };
if (fs.existsSync(path.join(ROOT, 'data/site.json'))) site = { ...site, ...readJSON('data/site.json') };

const films = filmsDoc.films;
const byId = Object.fromEntries(films.map(f => [f.id, f]));
const ledgerById = Object.fromEntries(ledger.images.map(i => [i.id, i]));

// ---------- helpers ----------
const esc = x => String(x ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const TYPE_LABEL = { negative: 'Color negative', slide: 'Color reversal', bw: 'Black & white' };
const STATUS_LABEL = { current: 'Current', discontinued: 'Discontinued', relaunched: 'Relaunched', unknown: 'Status unknown' };
const KIND_LABEL = { series: 'Series', model: 'Model', revision: 'Revision', regional: 'Regional release', discontinued: 'Discontinued', relaunch: 'Relaunch', milestone: 'Milestone' };
const hostname = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } };

function resolveMedia(ref) {
  const m = ledgerById[ref];
  if (!m) return null;
  return {
    ref, local: m.local, title: m.title, note: m.note || '', author: m.author || '',
    license: m.license || '', licenseUrl: m.licenseUrl || '', page: m.commonsPage || '',
    width: m.width || 0, height: m.height || 0
  };
}
function licenseURL(m) {
  if (m.licenseUrl) return m.licenseUrl;
  if (!m.license) return '';
  const v = m.license.split(' ').at(-1);
  return 'https://creativecommons.org/licenses/' + (m.license.startsWith('CC BY-SA') ? 'by-sa/' : m.license.startsWith('CC BY-NC') ? 'by-nc/' : 'by/') + v + '/';
}
function creditHTML(m) {
  const author = m.author ? esc(m.author) : 'Wikimedia Commons';
  let h = `<a class="credit-link" href="${esc(m.page)}" target="_blank" rel="noopener">${author} · source &amp; credits ↗</a>`;
  if (m.license) h += ` · <a class="credit-link" href="${esc(licenseURL(m))}" target="_blank" rel="noopener">${esc(m.license)}</a>`;
  return h;
}
// image frame with graceful fallback; prefix = '' (index) or '../' (film pages)
function mediaHTML(m, cls, prefix, opts = {}) {
  if (!m) return '';
  const alt = opts.alt || `${m.title}${m.note ? ' — ' + m.note : ''}`;
  const wh = m.width && m.height ? ` width="${m.width}" height="${m.height}"` : '';
  const load = opts.eager ? 'eager' : 'lazy';
  const style = opts.ratio && m.width && m.height ? ` style="aspect-ratio:${m.width}/${m.height}"` : '';
  return `<div class="media-frame ${cls}"${style}><img src="${esc(prefix + m.local)}" alt="${esc(alt)}"${wh} loading="${load}" decoding="async" onerror="this.closest('.media-frame').classList.add('unavailable')"><span class="image-fallback">Photograph unavailable<small>Original source is linked in the credits.</small></span></div>`;
}
function objectCredit(f, m) {
  if (!m) return '';
  return `<div class="object-credit">${m.note ? esc(m.note) + ' · ' : ''}${creditHTML(m)}</div>`;
}

// ---------- timeline data (film milestones + curated extra events, chronological) ----------
const typeOf = f => f.identity.type;
const events = [
  ...extraEvents.map(e => ({ year: e.year, kind: e.kind || 'milestone', title: e.title, story: e.history, source: e.sourceUrl || '', art: e.art || '', filmId: null })),
  ...films.map(f => ({
    year: f.identity.milestoneYear, kind: 'model',
    title: `${f.identity.brand} ${f.identity.name}`, story: f.historical.background || f.character,
    source: (f.events.find(e => e.kind === 'model') || f.events[0] || {}).source || (f.verification.sources || [])[0] || '',
    art: '', filmId: f.id
  }))
].sort((a, b) => a.year - b.year || (a.filmId ? 1 : -1) - (b.filmId ? 1 : -1));
const firstYear = events[0]?.year ?? 1914;
const lastYear = events[events.length - 1]?.year ?? 2026;

// ---------- shared chrome ----------
function headerHTML(prefix, page) {
  const navLink = (href, label) => `<a href="${prefix}${href}">${label}</a>`;
  return `<header class="top"><div class="wrap">
<a aria-label="LATENT home" class="logo" href="${prefix}index.html">LATENT <span class="logo-sub">/ FILM ARCHIVE</span></a>
<nav aria-label="Main navigation" class="nav">
${navLink('index.html#timeline', 'Timeline')}
${navLink('index.html#archive', 'Film archive')}
${navLink('index.html#photographs', 'Photographs')}
${navLink('index.html#learn', 'How film works')}
<button class="pill" id="collectionBtn" type="button">Saved films <b id="savedCount">0</b></button>
</nav></div></header>`;
}
function footerHTML(prefix) {
  return `<footer class="footer"><div class="wrap">
<div class="footer-col"><strong>LATENT / ${esc(site.edition)}</strong>The living history of photographic film.<br>135 now · 120 / 110 / APS / instant / cinema planned</div>
<div class="footer-col"><strong>Archive</strong><a href="${prefix}index.html#archive">Film archive</a><br><a href="${prefix}credits.html">Image credits &amp; rights</a><br><a href="${prefix}sources.html">Sources &amp; methodology</a></div>
<div class="footer-col"><strong>Related project</strong><a href="https://pocketroll35.pages.dev/" target="_blank" rel="noopener">Pocketroll 35 ↗</a><br>A phone camera built around the 35mm experience.</div>
<div class="footer-legal">LATENT is an independent educational project. Kodak, Fujifilm, Ilford, Agfa, Harman, CineStill, Ferrania, Konica and ORWO are trademarks of their respective owners; LATENT is not affiliated with, endorsed by, or sponsored by them. Naming a film here is how we write about it — it is not a claim to it. Photographs remain the property of their creators; every image on this site carries its author, source and license (see <a href="${prefix}credits.html">Image credits</a>).</div>
</div></footer>`;
}
function headHTML({ title, desc, prefix, pagePath, jsonLd = [], heroImage = '' }) {
  const base = site.baseUrl.replace(/\/$/, '');
  const canon = site.baseUrl && pagePath ? `<link rel="canonical" href="${base}/${pagePath}"/>` : '';
  const og = site.baseUrl && heroImage
    ? `\n<meta property="og:image" content="${base}/${heroImage}"/>`
    : '';
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<meta name="theme-color" content="#f5f4f0"/>
<meta name="description" content="${esc(desc)}"/>
<title>${esc(title)}</title>
${canon}
<meta property="og:title" content="${esc(title)}"/>
<meta property="og:description" content="${esc(desc)}"/>
<meta property="og:type" content="website"/>${og}
<meta name="twitter:card" content="summary_large_image"/>
<link rel="preload" href="${prefix}assets/fonts/Inter-400.woff2" as="font" type="font/woff2" crossorigin/>
<link rel="preload" href="${prefix}assets/fonts/Inter-800.woff2" as="font" type="font/woff2" crossorigin/>
<link rel="stylesheet" href="${prefix}assets/fonts.css"/>
<link rel="stylesheet" href="${prefix}assets/latent.css"/>
${jsonLd.map(j => `<script type="application/ld+json">${JSON.stringify(j)}</script>`).join('\n')}
</head>`;
}

// ---------- index page ----------
function buildIndex() {
  const heroSample = resolveMedia('sample:provia:1');
  const heroRatio = heroSample && heroSample.width && heroSample.height ? ` style="aspect-ratio:${heroSample.width}/${heroSample.height}"` : '';
  const jsonLd = [{
    '@context': 'https://schema.org', '@type': 'WebSite', name: 'LATENT — The History of Photographic Film',
    description: site.description, inLanguage: 'en'
  }, {
    '@context': 'https://schema.org', '@type': 'ItemList', name: '35mm film archive',
    numberOfItems: films.length,
    itemListElement: films.map((f, i) => ({ '@type': 'ListItem', position: i + 1, name: `${f.identity.brand} ${f.identity.name}`, url: site.baseUrl ? site.baseUrl.replace(/\/$/, '') + `/films/${f.id}.html` : `films/${f.id}.html` }))
  }];

  // embedded data for client behaviour
  const embed = {
    events: events.map(e => ({
      year: e.year, title: e.title, story: e.story, source: e.source, art: e.art, filmId: e.filmId,
      media: e.filmId ? resolveMedia((byId[e.filmId].media.packaging || [])[0]) : null
    })),
    films: films.map(f => ({
      id: f.id, brand: f.identity.brand, name: f.identity.name, type: f.identity.type,
      status: f.identity.status, year: f.identity.milestoneYear, iso: f.technical.iso,
      isoNominal: f.technical.isoNominal, process: f.technical.process, character: f.character,
      packaging: resolveMedia((f.media.packaging || [])[0])
    })),
    samples: Object.fromEntries(films.map(f => [f.id, (f.media.samples || []).map(resolveMedia).filter(Boolean)])),
    savedKey: 'latent-saved-v1'
  };

  const brands = [...new Set(films.map(f => f.identity.brand))].sort();
  const brandOpts = brands.map(b => `<option value="${esc(b)}">${esc(b)}</option>`).join('');

  const body = `
<a class="skip-link" href="#main">Skip to content</a>
${headerHTML('', 'index')}
<main id="main">
<section class="hero"><div class="wrap"><div class="hero-grid">
<div class="hero-copy">
<div class="eyebrow">35MM PHOTOGRAPHIC FILM · ${firstYear}—TODAY</div>
<h1>The history<br/>of <em>35mm film.</em></h1>
<p>A documented archive of the cameras, film stocks and photographs that shaped 35mm photography — from the first milestones to the films still being made today.</p>
<div class="hero-actions">
<a class="btn primary" href="#timeline">Explore the history <span aria-hidden="true">↘</span></a>
<a class="btn" href="#archive">Browse film stocks</a>
</div></div>
<figure class="hero-figure">
<div class="hero-frame"${heroRatio}>${heroSample ? mediaHTML(heroSample, 'hero-photo', '', { eager: true, alt: 'Toronto sunset photographed on Fujifilm Provia 100F slide film' }) : ''}</div>
<figcaption id="heroCredit">${heroSample ? `<span>Toronto sunset / Fujichrome Provia 100F</span><span>${creditHTML(heroSample)}</span>` : ''}</figcaption>
</figure>
<div class="hero-foot"><span>${firstYear} — ${lastYear}</span><span>${films.length} film stocks · ${events.length} historical milestones</span><span class="gap">Format 01 / 135</span></div>
</div></section>

<section class="section" id="timeline"><div class="wrap">
<div class="section-head"><div><div class="eyebrow index">01 / The timeline</div><h2>35mm, year by year.</h2></div>
<p>Cameras, formats, film stocks and processing milestones that shaped 35mm photography, from early prototypes to contemporary emulsions.</p></div>
<div class="timeline">
<div class="time-controls">
<span class="bigyear" id="yearDisplay" aria-live="polite"></span>
<button aria-label="Previous milestone" class="arrow" id="prev" type="button">←</button>
<input aria-label="Historical milestone" id="timeRange" max="${events.length - 1}" min="0" type="range" value="0"/>
<button aria-label="Next milestone" class="arrow" id="next" type="button">→</button>
</div>
<div class="ticks"><span>${firstYear} / First milestone</span><span>Ordered by event, not year scale</span><span>${lastYear} / Latest</span></div>
<div class="timeline-panel"><div class="time-story" id="timeStory"></div><div class="time-visual" id="timeVisual"></div></div>
<div aria-label="Milestone index" class="time-index" id="timeIndex"></div>
</div></div></section>

<section class="section archive" id="archive"><div class="wrap">
<div class="section-head"><div><div class="eyebrow index">02 / The collection</div><h2>The 35mm film archive.</h2></div>
<p>Black-and-white, color-negative and color-reversal stocks — including films that no longer exist. Every record covers history, specifications and real packaging where documented.</p></div>
<div class="filters" id="filters">
<div class="filter-group" role="group" aria-label="Filter by type">
<button class="filter active" data-filter="all" type="button">All films</button>
<button class="filter" data-filter="negative" type="button">Color negative</button>
<button class="filter" data-filter="slide" type="button">Slide</button>
<button class="filter" data-filter="bw" type="button">B&amp;W</button>
<button class="filter" data-filter="saved" type="button">★ Saved</button>
</div>
<label class="visually-hidden" for="brandSel" hidden>Brand</label>
<select aria-label="Filter by brand" id="brandSel"><option value="">All brands</option>${brandOpts}</select>
<select aria-label="Filter by status" id="statusSel"><option value="">All statuses</option><option value="current">Current</option><option value="discontinued">Discontinued</option><option value="relaunched">Relaunched</option><option value="unknown">Unknown</option></select>
<select aria-label="Filter by decade" id="decadeSel"><option value="">All years</option>${[1930, 1940, 1950, 1960, 1970, 1980, 1990, 2000, 2010, 2020].map(d => `<option value="${d}">${d}s</option>`).join('')}</select>
<select aria-label="Filter by ISO" id="isoSel"><option value="">All speeds</option><option value="0-100">Up to 100</option><option value="101-200">200</option><option value="201-400">400</option><option value="401-99999">800 +</option></select>
<div class="search"><input aria-label="Search films" id="search" placeholder="Search film, brand, year…" type="search"/><select aria-label="Sort collection" id="sort"><option value="old">Oldest first</option><option value="new">Newest first</option><option value="name">A–Z</option></select></div>
</div>
<div aria-live="polite" class="count" id="resultCount"></div>
<div class="cards" id="cards"></div>
<p class="small-print">Photographs show original physical objects or explicitly labeled later family specimens. Image credits, authors and licenses appear in each record and on the <a class="credit-link" href="credits.html">image credits</a> page. Missing images are left unillustrated; no invented packaging is ever used.</p>
</div></section>

<section class="section lab" id="photographs"><div class="wrap">
<div class="section-head"><div><div class="eyebrow index">03 / The image collection</div><h2>Photographs by film stock.</h2></div>
<p>Real examples from photographers — not digitally simulated film looks. Choose two stocks to compare.</p></div>
<div class="compare-toolbar">
<div><label for="stockA">Photograph A</label><select id="stockA"></select></div>
<button aria-label="Swap film stocks" class="btn swap" id="swapStocks" type="button">⇄ Swap</button>
<div><label for="stockB">Photograph B</label><select id="stockB"></select></div>
<button class="btn" id="resetLab" type="button">Reset</button>
</div>
<div class="sample-grid"><article class="sample-panel" id="sampleA"></article><article class="sample-panel" id="sampleB"></article></div>
<p class="comparison-note">Reading the photographs: these are independent photographs, not matched exposure tests. Subject, lighting, lens, exposure, processing, scanning and editing all affect the final appearance. No digital film-look filters have been applied. Images retain their original attribution.</p>
</div></section>

<section class="section learn" id="learn"><div class="wrap">
<div class="section-head"><div><div class="eyebrow index">04 / Learn by doing</div><h2>How film works.</h2></div>
<p>How an emulsion records light, what happens between exposure and development, and how the three processing families differ.</p></div>
<div class="learn-grid">

<article class="lesson"><div class="eyebrow">LESSON 01 / FILM STRUCTURE</div><h3>Inside a color negative.</h3>
<p>Tap each layer to see what it does. Real emulsions are more complex than this simplification.</p>
<div class="layer-demo" id="layers"></div><p aria-live="polite" id="layerText"></p></article>

<article class="lesson"><div class="eyebrow">LESSON 02 / LATENT IMAGE</div><h3>From light to a hidden image.</h3>
<p>Exposure does not produce a visible picture. It produces a <strong>latent image</strong> — a invisible trace inside silver-halide crystals that development then amplifies millions of times over.</p>
<div class="layer-demo" id="latentSteps"></div><p aria-live="polite" id="latentText"></p></article>

<article class="lesson wide"><div class="eyebrow">LESSON 03 / CHEMICAL DEVELOPMENT</div><h3>Three processing families.</h3>
<p>The same exposed latent image becomes three different pictures depending on the chemistry it meets. This is why a film's process is part of its identity.</p>
<div class="compare-toolbar" style="border-top:0;padding-top:0">
<div><strong style="font-size:14px">C-41 · color negative</strong><p style="margin:6px 0 0;color:var(--ink-2);font-size:13.5px;line-height:1.65">Color developer forms dyestuff images in the three emulsion layers, then a bleach-fix removes the developed color and the silver in one bath. The result is the orange-mask negative used for prints. Standard temperature 37.8&nbsp;°C.</p></div>
<div><strong style="font-size:14px">E-6 · color reversal</strong><p style="margin:6px 0 0;color:var(--ink-2);font-size:13.5px;line-height:1.65">First developer exposes the silver image, it is bleached, the unexposed halide is fogged and re-developed to color, then cleared. The result is a positive transparency — a slide.</p></div>
<div><strong style="font-size:14px">B&amp;W negative</strong><p style="margin:6px 0 0;color:var(--ink-2);font-size:13.5px;line-height:1.65">Developer turns exposed silver halide to metallic silver, a stop bath halts it, a fixer removes unexposed halide. No color couplers are involved. Chromogenic B&amp;W films like Ilford XP2 instead follow C-41.</p></div>
<div></div>
</div></article>

<article class="quiz"><div class="eyebrow" id="quizProgress">EXPERIMENT 01 / FILM HISTORY</div><h3 id="quizQuestion"></h3>
<div class="quiz-options" id="quizOptions"></div><p aria-live="polite" class="feedback" id="quizFeedback"></p>
<button class="btn" disabled id="quizNext" type="button">Next question →</button></article>

<article class="quiz"><div class="eyebrow" id="identifyProgress">EXPERIMENT 02 / IDENTIFY THE FILM</div><h3>Which film is in the box?</h3>
<p>Real packaging photographs from the archive. Read the label — then choose.</p>
<div class="identify-grid" id="identifyGrid"></div><div class="quiz-options" id="identifyOptions"></div>
<p aria-live="polite" class="feedback" id="identifyFeedback"></p>
<button class="btn" id="identifyNext" type="button">Next box →</button></article>

</div></div></section>

<section class="bridge"><div class="wrap">
<div><div class="eyebrow">A RELATED PROJECT / POCKETROLL 35</div><h2>Take film<br/>into your camera.</h2></div>
<div><p>Continue exploring film photography with Pocketroll 35 — a phone camera built around the real 35mm experience: load a roll, shoot 36 frames, develop it, keep the contact sheet.</p>
<a class="btn" href="https://pocketroll35.pages.dev/" rel="noopener" target="_blank">Explore Pocketroll 35 ↗</a>
<p class="small-print">An independent educational project. Not affiliated with the film manufacturers featured here.</p></div>
</div></section>
</main>
${footerHTML('')}
<div class="toast" id="toast" role="status"></div>
<script id="latent-data" type="application/json">${JSON.stringify(embed).replaceAll('</', '<\\/')}</script>
<script src="assets/latent.js"></script>`;

  return headHTML({ title: site.title, desc: site.description, prefix: '', pagePath: 'index.html', jsonLd, heroImage: 'images/samples/provia-1.jpg' }) + '\n<body>' + body + '\n</body></html>';
}

// ---------- film page ----------
function unknownSpan(v) {
  return (!v || v === 'Unknown') ? '<span class="unknown">Unknown</span>' : esc(v);
}
function buildFilmPage(f) {
  const prefix = '../';
  const idx = films.findIndex(x => x.id === f.id);
  const sorted = [...films].sort((a, b) => a.identity.milestoneYear - b.identity.milestoneYear || a.identity.name.localeCompare(b.identity.name));
  const sIdx = sorted.findIndex(x => x.id === f.id);
  const prev = sorted[sIdx - 1], next = sorted[sIdx + 1];

  const packaging = resolveMedia((f.media.packaging || [])[0]);
  const samples = (f.media.samples || []).map(resolveMedia).filter(Boolean);
  const idn = f.identity, tech = f.technical, hist = f.historical;

  const specRows = [
    ['Format', '135 / 35mm'],
    ['Type', TYPE_LABEL[idn.type] || esc(idn.type)],
    ['Status', `${esc(STATUS_LABEL[idn.status] || idn.status)}${idn.statusNote && idn.status !== 'unknown' ? ' — ' + esc(idn.statusNote) : ''}`],
    ['ISO / ASA', esc(tech.iso)],
    ['Process', esc(tech.process)],
    ['Film base', unknownSpan(tech.base)],
    ['Grain', unknownSpan(tech.grain)],
    [idn.type === 'bw' ? 'Tone character' : 'Color character', unknownSpan(tech.colorCharacteristics)],
    ['Exposure latitude', unknownSpan(tech.latitude)],
    ['Milestone', `${idn.milestoneYear ?? 'Unknown'} · ${esc(idn.milestoneLabel)}`]
  ].map(([k, v]) => `<tr><th scope="row">${k}</th><td>${v}</td></tr>`).join('');

  const eventItems = (f.events || []).map(e => `<li>
<span class="ev-year">${e.year}</span>
<div><span class="ev-kind">${esc(KIND_LABEL[e.kind] || e.kind)}</span>
<p class="ev-label">${esc(e.label)}${e.source ? `<a href="${esc(e.source)}" target="_blank" rel="noopener">${esc(hostname(e.source))} ↗</a>` : ''}</p></div></li>`).join('');

  const narr = [];
  if (hist.background) narr.push(`<p><strong>Background.</strong> ${esc(hist.background)}</p>`);
  if (hist.importance) narr.push(`<p><strong>Why it matters.</strong> ${esc(hist.importance)}</p>`);
  if (hist.significance && hist.significance !== 'Unknown') narr.push(`<p><strong>Technical significance.</strong> ${esc(hist.significance)}</p>`);
  if (hist.revisions && hist.revisions !== 'Unknown') narr.push(`<p><strong>Major revisions.</strong> ${esc(hist.revisions)}</p>`);
  if (hist.discontinuation && hist.discontinuation !== 'Unknown') narr.push(`<p><strong>Discontinuation &amp; relaunch.</strong> ${esc(hist.discontinuation)}</p>`);

  const srcUrls = [...new Set([...(f.events || []).map(e => e.source).filter(Boolean), ...(f.verification.sources || [])])];
  const sourceItems = srcUrls.map(u => `<li><a href="${esc(u)}" target="_blank" rel="noopener">${esc(u)}</a> <span class="muted mono">(${esc(hostname(u))})</span></li>`).join('');

  const relatedHTML = films.filter(x => x.id !== f.id)
    .sort((a, b) => ((b.identity.brand === idn.brand) ? 1 : 0) - ((a.identity.brand === idn.brand) ? 1 : 0) || ((b.identity.type === idn.type) ? 1 : 0) - ((a.identity.type === idn.type) ? 1 : 0))
    .slice(0, 8)
    .map(x => `<a href="films/${x.id}.html">${esc(x.identity.brand)} ${esc(x.identity.name)}</a>`).join('');

  const visual = `
<div class="film-visual">
${packaging ? `<figure class="obj-frame" style="margin:0">${mediaHTML(packaging, 'object-photo', prefix, { alt: `${idn.brand} ${idn.name} — original packaging photograph` })}${objectCredit(f, packaging)}</figure>`
      : `<div class="missing-block"><strong>Original packaging image pending</strong><p>This record is text-only until a reliable photograph of the actual packaging can be sourced. No invented or AI-generated packaging is used — see the <a class="credit-link" href="${prefix}credits.html">image policy</a>.</p></div>`}
${samples.length ? `<div class="sample-stack">${samples.map((s, i) => `<figure>${mediaHTML(s, 'sample-photo', prefix, { alt: `Photograph taken on ${idn.brand} ${idn.name}${s.note ? ' — ' + s.note : ''}` })}<figcaption>${s.note ? esc(s.note) + ' · ' : ''}${creditHTML(s)}</figcaption></figure>`).join('')}</div>`
      : `<div class="missing-block"><strong>No verified sample yet</strong><p>No photograph with confirmed attribution to this stock has been added. When one is found it will appear here with photographer, source and license.</p></div>`}
</div>`;

  const flags = (f.verification.flags || []).filter(Boolean);
  const record = `
<div class="film-record">
<div class="record-block"><span class="eyebrow">Specifications</span>
<table class="spec-table"><tbody>${specRows}</tbody></table></div>
${eventItems ? `<div class="record-block"><span class="eyebrow">Product timeline</span><ul class="event-list">${eventItems}</ul></div>` : ''}
${narr.length ? `<div class="record-block narrative"><span class="eyebrow">History</span>${narr.join('')}</div>` : ''}
${f.character ? `<div class="record-block narrative"><span class="eyebrow">Visual character</span><p>${esc(f.character)}</p></div>` : ''}
<div class="record-block"><span class="eyebrow">Verification</span>
<div class="verify-box">
<p><span class="conf">Confidence: ${esc(f.verification.confidence || 'unknown')}</span> — checked against the sources below on ${esc(filmsDoc.updated)}. Items marked <em>Unknown</em> are not established by any source we could verify; nothing on this page is guessed.</p>
${flags.length ? `<ul>${flags.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '<p>No open flags on this record.</p>'}
</div></div>
${sourceItems ? `<div class="record-block"><span class="eyebrow">Sources</span><ul class="source-list">${sourceItems}</ul></div>` : ''}
${relatedHTML ? `<div class="record-block"><span class="eyebrow">Related stocks</span><div class="related">${relatedHTML}</div></div>` : ''}
</div>`;

  const jsonLd = [{
    '@context': 'https://schema.org', '@type': 'Article',
    headline: `${idn.brand} ${idn.name} (${idn.milestoneYear ?? 'Unknown'}) — history of a 35mm photographic film`,
    description: hist.importance || hist.background || f.character,
    dateModified: filmsDoc.updated, inLanguage: 'en',
    about: idn.name, articleSection: '35mm photographic film history'
  }, {
    '@context': 'https://schema.org', '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'LATENT', ...(site.baseUrl ? { item: site.baseUrl.replace(/\/$/, '') + '/index.html' } : {}) },
      { '@type': 'ListItem', position: 2, name: 'Film archive', ...(site.baseUrl ? { item: site.baseUrl.replace(/\/$/, '') + '/index.html#archive' } : {}) },
      { '@type': 'ListItem', position: 3, name: `${idn.brand} ${idn.name}` }
    ]
  }];

  const body = `
<a class="skip-link" href="#main">Skip to content</a>
${headerHTML(prefix, 'film')}
<main id="main">
<nav aria-label="Breadcrumb" class="crumbs"><div class="wrap">
<a href="${prefix}index.html">LATENT</a><span class="sep">/</span><a href="${prefix}index.html#archive">Film archive</a><span class="sep">/</span><span class="here">${esc(idn.brand)} ${esc(idn.name)}</span>
</div></nav>
<div class="wrap">
<header class="film-head">
<div class="eyebrow">Archive record · Format 135 · ${idn.milestoneYear ?? 'Unknown'}</div>
<h1>${esc(idn.name)}</h1>
<p class="standfirst">${esc(hist.importance || (hist.background || '').split('. ')[0] + '.' || f.character)}</p>
<div class="head-meta">
<span class="status-chip ${esc(idn.status)}">${esc(STATUS_LABEL[idn.status] || idn.status)}</span>
<span class="head-chip">${esc(TYPE_LABEL[idn.type] || idn.type)}</span>
<span class="head-chip">ISO ${esc(tech.iso)}</span>
<span class="head-chip">${esc(tech.process)}</span>
<span class="head-chip">${esc(idn.brand)}</span>
</div>
</header>
<div class="film-layout">${visual}${record}</div>
<nav aria-label="Previous and next film" class="film-nav">
${prev ? `<a href="films/${prev.id}.html"><span class="dir">← Previous · ${prev.identity.milestoneYear ?? 'Unknown'}</span><span class="nm">${esc(prev.identity.brand)} ${esc(prev.identity.name)}</span></a>` : '<span></span>'}
${next ? `<a class="next" href="films/${next.id}.html"><span class="dir">Next · ${next.identity.milestoneYear ?? 'Unknown'} →</span><span class="nm">${esc(next.identity.brand)} ${esc(next.identity.name)}</span></a>` : '<span></span>'}
</nav>
</div>
</main>
${footerHTML(prefix)}
<div class="toast" id="toast" role="status"></div>
<script src="${prefix}assets/latent.js"></script>`;

  return headHTML({ title: `${idn.brand} ${idn.name} (${idn.milestoneYear ?? 'Unknown'}) — LATENT film archive`, desc: (hist.importance || hist.background || f.character || '').slice(0, 300), prefix, pagePath: `films/${f.id}.html`, jsonLd }) + '\n<body>' + body + '\n</body></html>';
}

// ---------- credits page ----------
function buildCredits() {
  const prefix = '';
  const rows = [...ledger.images].sort((a, b) => (a.film + a.kind).localeCompare(b.film + b.kind)).map(m => {
    const f = byId[m.film];
    const filmLabel = f ? `${f.identity.brand} ${f.identity.name}` : m.film;
    return `<tr>
<td class="thumb">${mediaHTML(resolveMedia(m.id), 'credit-thumb', prefix, { alt: `${filmLabel} — ${m.kind === 'packaging' ? 'packaging' : 'sample'} thumbnail` })}</td>
<td class="filmname">${esc(filmLabel)}</td>
<td>${esc(m.title)}</td>
<td class="hide-mobile">${esc(m.author || 'Unknown')}</td>
<td><a class="license-tag" href="${esc(licenseURL(m))}" target="_blank" rel="noopener">${esc(m.license || 'Unknown')}</a></td>
<td class="hide-mobile"><a href="${esc(m.commonsPage)}" target="_blank" rel="noopener">Source page ↗</a></td>
<td class="hide-mobile">${esc(m.note || '')}</td>
</tr>`;
  }).join('');
  const body = `
<a class="skip-link" href="#main">Skip to content</a>
${headerHTML(prefix, 'credits')}
<main id="main"><div class="wrap">
<div class="page-head"><div class="eyebrow index">Image credits &amp; rights</div>
<h1>Every image, accounted for.</h1>
<p>LATENT uses only real photographs of real objects and real photographs taken on the named stocks — never AI-generated or invented imagery. Each image below records its author, license and original source. Images are web-sized copies of the originals; source pages link to the authoritative files.</p></div>
<table class="credits-table"><thead><tr><th></th><th>Film</th><th>File</th><th class="hide-mobile">Author</th><th>License</th><th class="hide-mobile">Source</th><th class="hide-mobile">Note</th></tr></thead><tbody>${rows}</tbody></table>
</div></main>
${footerHTML(prefix)}
<div class="toast" id="toast" role="status"></div>
<script src="assets/latent.js"></script>`;
  return headHTML({ title: 'Image credits & rights — LATENT', desc: 'Author, license and source for every photograph on LATENT.', prefix, pagePath: 'credits.html' }) + '\n<body>' + body + '\n</body></html>';
}

// ---------- sources page ----------
function buildSources() {
  const prefix = '';
  const reg = sourcesDoc.registry || {};
  const items = Object.entries(reg).map(([k, v]) => `<li><a href="${esc(v.url)}" target="_blank" rel="noopener">${esc(v.label)}</a> <span class="muted mono">(${esc(hostname(v.url))})</span></li>`).join('');
  const body = `
<a class="skip-link" href="#main">Skip to content</a>
${headerHTML(prefix, 'sources')}
<main id="main"><div class="wrap">
<div class="page-head"><div class="eyebrow index">Sources &amp; methodology</div>
<h1>How this archive is built.</h1>
<p>Dates identify specific historical milestones, not necessarily the date every format or formulation became available. Product timelines separate series origin, model launch, revisions, regional releases, discontinuation and relaunch. Object photographs document the named stock or a clearly labeled later family specimen. Photo comparisons use different real photographs, not a controlled same-scene test.</p></div>
<div class="record-block"><span class="eyebrow">Reference registry</span><ul class="source-list">${items}</ul></div>
<div class="record-block narrative"><span class="eyebrow">Notes</span>
<p>Historical photograph to explore: <a class="credit-link" href="https://commons.wikimedia.org/wiki/File:Woman_machinist,_Douglas_Aircraft_Company_1a35355v.jpg" target="_blank" rel="noopener">Alfred T. Palmer, 1942, Library of Congress (public domain in the US).</a> External reference only; not a sample attributed to a specific film stock.</p>
<p>Corrections and additional sources are welcome in spirit: every record lists its confidence level and open flags, and anything we could not verify is marked Unknown rather than filled in.</p></div>
</div></main>
${footerHTML(prefix)}
<div class="toast" id="toast" role="status"></div>
<script src="assets/latent.js"></script>`;
  return headHTML({ title: 'Sources & methodology — LATENT', desc: 'Reference sources and methodology behind the LATENT film archive.', prefix, pagePath: 'sources.html' }) + '\n<body>' + body + '\n</body></html>';
}

// ---------- write ----------
fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(DIST, { recursive: true });
fs.mkdirSync(path.join(DIST, 'films'), { recursive: true });
fs.mkdirSync(path.join(DIST, 'assets'), { recursive: true });

fs.writeFileSync(path.join(DIST, 'index.html'), buildIndex());
for (const f of films) fs.writeFileSync(path.join(DIST, 'films', f.id + '.html'), buildFilmPage(f));
fs.writeFileSync(path.join(DIST, 'credits.html'), buildCredits());
fs.writeFileSync(path.join(DIST, 'sources.html'), buildSources());

fs.cpSync(path.join(ROOT, 'src/latent.css'), path.join(DIST, 'assets/latent.css'));
fs.writeFileSync(path.join(DIST, '.nojekill'), ''); // disable Jekyll on GitHub Pages branch source
fs.cpSync(path.join(ROOT, 'src/latent.js'), path.join(DIST, 'assets/latent.js'));
fs.cpSync(path.join(ROOT, 'assets/fonts.css'), path.join(DIST, 'assets/fonts.css'));
fs.cpSync(path.join(ROOT, 'assets/fonts'), path.join(DIST, 'assets/fonts'), { recursive: true });
fs.cpSync(path.join(ROOT, 'images'), path.join(DIST, 'images'), { recursive: true });

fs.writeFileSync(path.join(DIST, 'robots.txt'), site.baseUrl
  ? `User-agent: *\nAllow: /\nSitemap: ${site.baseUrl.replace(/\/$/, '')}/sitemap.xml\n`
  : 'User-agent: *\nAllow: /\n');
if (site.baseUrl) {
  const base = site.baseUrl.replace(/\/$/, '');
  const urls = ['', 'index.html', 'credits.html', 'sources.html', ...films.map(f => `films/${f.id}.html`)];
  fs.writeFileSync(path.join(DIST, 'sitemap.xml'),
    '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    urls.map(u => `  <url><loc>${base}/${u}</loc></url>`).join('\n') + '\n</urlset>\n');
}

// ---------- publish mirror ----------
// GitHub Pages branch source only serves / or /docs → mirror dist/ to docs/ for publishing.
// dist/ stays the local build output (serve.mjs / shoot.mjs); docs/ is what gets committed.
const DOCS = path.join(ROOT, 'docs');
fs.rmSync(DOCS, { recursive: true, force: true });
fs.cpSync(DIST, DOCS, { recursive: true });

// ---------- report ----------
const missingPackaging = films.filter(f => !(f.media.packaging || []).length).map(f => f.id);
const missingSamples = films.filter(f => !(f.media.samples || []).length).map(f => f.id);
const badRefs = [];
for (const f of films) for (const ref of [...(f.media.packaging || []), ...(f.media.samples || [])]) if (!ledgerById[ref]) badRefs.push(`${f.id}: ${ref}`);
console.log(`built: index + ${films.length} film pages + credits + sources`);
console.log(`films without packaging: ${missingPackaging.length} [${missingPackaging.join(', ')}]`);
console.log(`films without samples: ${missingSamples.length} [${missingSamples.join(', ')}]`);
if (badRefs.length) console.log('BROKEN MEDIA REFS:', badRefs);
else console.log('media refs: all resolve');
