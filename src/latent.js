// ============================================================
// LATENT V4 — client behaviour (progressive enhancement only;
// all archive content is server-rendered and works without JS)
// ============================================================
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const PREFIX = location.pathname.includes('/films/') ? '../' : '';
  const TYPE = { negative: 'Color negative', slide: 'Color reversal', bw: 'Black & white' };
  const STATUS = { current: 'Current', discontinued: 'Discontinued', relaunched: 'Relaunched', 'in production': 'In production', unknown: 'Status unknown' };
  const KIND = { series: 'Series', model: 'Model', revision: 'Revision', regional: 'Regional release', discontinued: 'Discontinued', relaunch: 'Relaunch', milestone: 'Milestone' };

  const dataEl = $('latent-data');
  const D = dataEl ? JSON.parse(dataEl.textContent) : null;

  // ---------- saved films ----------
  const savedKey = (D && D.savedKey) || 'latent-saved-v1';
  let saved;
  try { saved = new Set(JSON.parse(localStorage.getItem(savedKey) || '[]')); } catch { saved = new Set(); }
  const persist = () => { try { localStorage.setItem(savedKey, JSON.stringify([...saved])); } catch { /* private mode */ } };
  const syncCount = () => { const el = $('savedCount'); if (el) el.textContent = String(saved.size); };

  let toastTimer;
  function toast(msg) {
    const t = $('toast'); if (!t) return;
    t.textContent = msg; t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 2400);
  }
  function toggleSave(id) {
    if (saved.has(id)) { saved.delete(id); toast('Removed from your collection'); }
    else { saved.add(id); toast('Saved to your collection'); }
    persist(); syncCount();
  }

  const collectionBtn = $('collectionBtn');
  if (collectionBtn) {
    collectionBtn.addEventListener('click', () => {
      if (!$('cards')) { location.href = PREFIX + 'index.html?saved=1#archive'; return; }
      const btn = document.querySelector('[data-filter="saved"]');
      if (btn) { state.saved = true; state.type = 'all'; syncFilterUI(); applyFilters(); $('archive').scrollIntoView({ behavior: 'smooth' }); }
    });
  }
  syncCount();

  // ---------- shared render helpers ----------
  const esc = x => String(x ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
  function licenseURL(m) {
    if (m.licenseUrl) return m.licenseUrl;
    if (!m.license) return '';
    const v = m.license.split(' ').at(-1);
    const dir = m.license.startsWith('CC BY-SA') ? 'by-sa' : m.license.startsWith('CC BY-NC') ? 'by-nc' : 'by';
    return 'https://creativecommons.org/licenses/' + dir + '/' + v + '/';
  }
  function creditHTML(m) {
    const author = m.author ? esc(m.author) : 'Wikimedia Commons';
    let h = `<a class="credit-link" href="${esc(m.page)}" target="_blank" rel="noopener">${author} · source &amp; credits ↗</a>`;
    if (m.license) h += ` · <a class="credit-link" href="${esc(licenseURL(m))}" target="_blank" rel="noopener">${esc(m.license)}</a>`;
    return h;
  }
  function frame(m, cls, opts = {}) {
    if (!m) return '';
    const alt = opts.alt || `${m.title}${m.note ? ' — ' + m.note : ''}`;
    const wh = m.width && m.height ? ` width="${m.width}" height="${m.height}"` : '';
    return `<div class="media-frame ${cls}"><img src="${esc(PREFIX + m.local)}" alt="${esc(alt)}"${wh} loading="lazy" decoding="async" onerror="this.closest('.media-frame').classList.add('unavailable')"><span class="image-fallback">Photograph unavailable<small>Original source is linked in the credits.</small></span></div>`;
  }

  if (!D) return; // film / credits / sources pages: header button only

  // ---------- timeline ----------
  const yearDisplay = $('yearDisplay'), timeStory = $('timeStory'), timeVisual = $('timeVisual'),
    timeRange = $('timeRange'), timeIndex = $('timeIndex'), prevBtn = $('prev'), nextBtn = $('next');
  let ti = 0;
  function renderTimeline(i) {
    ti = Math.max(0, Math.min(D.events.length - 1, i));
    const e = D.events[ti];
    yearDisplay.textContent = e.year;
    timeRange.value = String(ti);
    prevBtn.disabled = ti === 0;
    nextBtn.disabled = ti === D.events.length - 1;
    timeStory.innerHTML = `<span class="mono index">${e.year} · ${esc(KIND[e.kind] || 'Milestone')}</span><h3>${esc(e.title)}</h3><p>${esc(e.story)}</p>${e.source ? `<a class="credit-link" href="${esc(e.source)}" target="_blank" rel="noopener">Reference source ↗</a>` : ''}`;
    if (e.media) {
      timeVisual.innerHTML = `<div class="timeline-object">${frame(e.media, 'timeline-photo', { alt: `${e.title} — archival packaging photograph` })}<div class="object-credit">${e.media.note ? esc(e.media.note) + ' · ' : ''}${creditHTML(e.media)}</div></div>`;
    } else {
      timeVisual.innerHTML = `<div class="event-art"><strong>${e.year}</strong><span>${esc(e.art || e.title)}</span></div>`;
    }
    [...timeIndex.children].forEach((b, j) => b.classList.toggle('active', j === ti));
    timeIndex.children[ti]?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  timeRange.max = String(D.events.length - 1);
  timeIndex.innerHTML = D.events.map((e, i) => `<button data-t="${i}" type="button">${e.year} · ${esc(e.title)}</button>`).join('');
  timeIndex.addEventListener('click', ev => { const b = ev.target.closest('[data-t]'); if (b) renderTimeline(+b.dataset.t); });
  timeRange.addEventListener('input', () => renderTimeline(+timeRange.value));
  prevBtn.addEventListener('click', () => renderTimeline(ti - 1));
  nextBtn.addEventListener('click', () => renderTimeline(ti + 1));
  renderTimeline(0);

  // ---------- archive ----------
  const cards = $('cards'), search = $('search'), sortSel = $('sort'),
    brandSel = $('brandSel'), statusSel = $('statusSel'), decadeSel = $('decadeSel'), isoSel = $('isoSel'),
    resultCount = $('resultCount');
  const state = { type: 'all', saved: false, brand: '', status: '', decade: '', iso: '', q: '', sort: 'old' };
  if (new URLSearchParams(location.search).get('saved') === '1') state.saved = true;

  function syncFilterUI() {
    document.querySelectorAll('[data-filter]').forEach(b => {
      const f = b.dataset.filter;
      b.classList.toggle('active', state.saved ? f === 'saved' : f === state.type);
    });
    brandSel.value = state.brand; statusSel.value = state.status;
    decadeSel.value = state.decade; isoSel.value = state.iso;
    search.value = state.q; sortSel.value = state.sort;
  }
  function matches(f) {
    if (state.saved && !saved.has(f.id)) return false;
    if (!state.saved && state.type !== 'all' && f.type !== state.type) return false;
    if (state.brand && f.brand !== state.brand) return false;
    if (state.status && f.status !== state.status) return false;
    if (state.decade && Math.floor(f.year / 10) * 10 !== +state.decade) return false;
    if (state.iso) {
      const [lo, hi] = state.iso.split('-').map(Number);
      if (f.isoNominal == null || f.isoNominal < lo || f.isoNominal > hi) return false;
    }
    if (state.q) {
      const hay = `${f.name} ${f.brand} ${f.year} ${f.process} ${TYPE[f.type]}`.toLowerCase();
      if (!hay.includes(state.q)) return false;
    }
    return true;
  }
  function cardHTML(f) {
    const chip = f.status && f.status !== 'unknown' ? `<span class="status-chip ${String(f.status).replace(/\s+/g, '-')}">${esc(STATUS[f.status] || f.status)}</span>` : '';
    const art = f.cardMedia
      ? frame(f.cardMedia, 'card-photo', { alt: `${f.brand} ${f.name} — archival photograph` })
      : `<div class="media-frame unavailable card-photo"><span class="image-fallback">Original packaging image pending<small>This record is text-only until a reliable photograph is sourced.</small></span></div>`;
    const credit = f.packaging
      ? `<div class="object-credit">${f.packaging.note ? esc(f.packaging.note) + ' · ' : ''}${creditHTML(f.packaging)}</div>`
      : f.cardMedia
        ? `<div class="object-credit">${f.cardMedia.note ? esc(f.cardMedia.note) + ' · ' : ''}${creditHTML(f.cardMedia)}</div>`
        : `<div class="object-credit">Record documented in text · packaging image pending</div>`;
    return `<article class="film-card">
<button aria-label="${saved.has(f.id) ? 'Remove' : 'Save'} ${esc(f.name)}" aria-pressed="${saved.has(f.id)}" class="save ${saved.has(f.id) ? 'on' : ''}" data-save="${f.id}" type="button">★</button>
<a class="card-main" href="${PREFIX}films/${f.id}.html">
<span class="card-meta"><span>${f.year ?? 'Unknown'}</span><span>${esc(f.brand)}</span></span>
<span class="card-art">${art}</span>
<span class="card-copy"><h3>${esc(f.name)}</h3><span class="sub">${esc(TYPE[f.type])} · ISO ${esc(f.isoNominal != null ? f.isoNominal : 'Unknown')}</span>${chip}</span>
</a>
${credit}
</article>`;
  }
  function applyFilters() {
    let list = D.films.filter(matches);
    if (state.sort === 'new') list.sort((a, b) => b.year - a.year || a.name.localeCompare(b.name));
    else if (state.sort === 'name') list.sort((a, b) => a.name.localeCompare(b.name));
    else list.sort((a, b) => a.year - b.year || a.name.localeCompare(b.name));
    cards.innerHTML = list.map(cardHTML).join('') || `<p style="grid-column:1/-1;padding:30px 4px;color:var(--muted)">No films match these filters yet. The archive grows as records are verified.</p>`;
    const n = list.length;
    resultCount.textContent = `${n} ${n === 1 ? 'record' : 'records'}${state.saved ? ' · saved' : ''}${state.type !== 'all' && !state.saved ? ' · ' + TYPE[state.type] : ''}`;
  }
  document.getElementById('filters').addEventListener('click', ev => {
    const b = ev.target.closest('[data-filter]'); if (!b) return;
    const f = b.dataset.filter;
    if (f === 'saved') { state.saved = !state.saved; state.type = 'all'; }
    else { state.type = f; state.saved = false; }
    syncFilterUI(); applyFilters();
  });
  cards.addEventListener('click', ev => {
    const b = ev.target.closest('[data-save]'); if (!b) return;
    ev.preventDefault();
    toggleSave(b.dataset.save);
    b.classList.toggle('on', saved.has(b.dataset.save));
    b.setAttribute('aria-pressed', String(saved.has(b.dataset.save)));
    if (state.saved) applyFilters();
  });
  const bindSel = (el, key) => el.addEventListener('change', () => { state[key] = el.value; applyFilters(); });
  bindSel(brandSel, 'brand'); bindSel(statusSel, 'status'); bindSel(decadeSel, 'decade'); bindSel(isoSel, 'iso'); bindSel(sortSel, 'sort');
  search.addEventListener('input', () => { state.q = search.value.trim().toLowerCase(); applyFilters(); });
  syncFilterUI(); applyFilters();

  // ---------- photographs lab ----------
  const stockA = $('stockA'), stockB = $('stockB'), panelA = $('sampleA'), panelB = $('sampleB');
  const withSamples = D.films.filter(f => (D.samples[f.id] || []).length);
  const opts = withSamples.map(f => `<option value="${f.id}">${esc(f.brand)} ${esc(f.name)}</option>`).join('');
  stockA.innerHTML = opts; stockB.innerHTML = opts;
  stockA.value = D.samples.provia ? 'provia' : withSamples[0]?.id;
  stockB.value = D.samples.gold ? 'gold' : (withSamples[1] || withSamples[0])?.id;
  const filmOf = id => D.films.find(f => f.id === id);
  function panelHTML(side, id) {
    const f = filmOf(id);
    if (!f) return '';
    const list = D.samples[id] || [];
    const m = list[0];
    const head = `<div class="sample-label"><div><span class="eyebrow">Stock ${side}</span><h3>${esc(f.brand)} ${esc(f.name)}</h3></div><span class="sample-iso">${esc(TYPE[f.type])}<br/>ISO ${esc(f.isoNominal != null ? f.isoNominal : 'Unknown')}</span></div>`;
    if (!m) {
      return head + `<div class="sample-missing"><span class="eyebrow">Awaiting acquisition</span><h3>No verified sample yet</h3><p>This record is kept in the archive as verified text. A photograph will be added here only when its attribution to this stock is confirmed.</p><a href="${PREFIX}films/${f.id}.html">Open the archive record ↗</a></div>`;
    }
    return head + `<a class="sample-image-link" href="${PREFIX}films/${f.id}.html" aria-label="Open ${esc(f.name)} record">${frame(m, 'sample-photo', { alt: `Photograph taken on ${f.brand} ${f.name}${m.note ? ' — ' + m.note : ''}` })}</a>
<div class="sample-caption"><strong>${esc(m.note || f.name)}</strong><span>${creditHTML(m)}</span></div>
<div class="sample-character"><span class="eyebrow">Documented character</span><p>${esc(f.character)}</p><p><a class="credit-link" href="${PREFIX}films/${f.id}.html">Open the archive record ↗</a></p></div>`;
  }
  function renderLab() { panelA.innerHTML = panelHTML('A', stockA.value); panelB.innerHTML = panelHTML('B', stockB.value); }
  stockA.addEventListener('change', renderLab);
  stockB.addEventListener('change', renderLab);
  $('swapStocks').addEventListener('click', () => { const a = stockA.value; stockA.value = stockB.value; stockB.value = a; renderLab(); });
  $('resetLab').addEventListener('click', () => {
    stockA.value = D.samples.provia ? 'provia' : withSamples[0]?.id;
    stockB.value = D.samples.gold ? 'gold' : (withSamples[1] || withSamples[0])?.id;
    renderLab();
  });
  renderLab();

  // ---------- lesson 01: color negative layers ----------
  const layers = [['Protective overcoat', '#cfcbbc', 'A thin protective surface helps protect the light-sensitive coatings.'], ['Blue-sensitive layer', '#a8bfcc', 'Blue-sensitive silver-halide grains record blue light; yellow dye is formed in the corresponding image layer.'], ['Yellow filter layer', '#e0cc72', 'A filter helps stop blue light from reaching the layers below.'], ['Green-sensitive layer', '#a8b892', 'Green-sensitive layers contribute magenta dye to the developed color image.'], ['Red-sensitive layer', '#d2a59d', 'Red-sensitive layers contribute cyan dye to the developed color image.'], ['Film base / backing', '#b2a99b', 'The flexible support carries the layers. Backing and antihalation systems help manage unwanted light reflection.']];
  const layersBox = $('layers'), layerText = $('layerText');
  layersBox.innerHTML = layers.map((l, i) => `<button data-layer="${i}" type="button"><span>${esc(l[0])}</span><span class="swatch" style="background:${l[1]}"></span></button>`).join('');
  layersBox.addEventListener('click', ev => {
    const b = ev.target.closest('[data-layer]'); if (!b) return;
    [...layersBox.children].forEach(x => x.classList.toggle('active', x === b));
    layerText.textContent = layers[+b.dataset.layer][2];
  });
  layersBox.children[0].click();

  // ---------- lesson 02: latent image steps ----------
  const latent = [['Exposure', 'Photons pass through the lens and reach silver-halide crystals suspended in the emulsion. Crystals that absorb enough light change state — everything else stays untouched.'], ['The latent image', 'Those changed crystals form a microscopic, invisible pattern: the latent image. You cannot see it, and it slowly fades if the film is left undeveloped.'], ['Development', 'Developer chemistry selectively reduces exposed crystals to metallic silver, amplifying the pattern millions of times. Unexposed crystals remain silver halide.'], ['Fixing & beyond', 'Fixer removes the unexposed halide so the image is stable in ordinary light. In color films, bleach–fix and dye-coupling steps convert the silver image into dye images — the negative, or the transparency in reversal films.']];
  const latentBox = $('latentSteps'), latentText = $('latentText');
  latentBox.innerHTML = latent.map((l, i) => `<button data-latent="${i}" type="button"><span>${i + 1}. ${esc(l[0])}</span></button>`).join('');
  latentBox.addEventListener('click', ev => {
    const b = ev.target.closest('[data-latent]'); if (!b) return;
    [...latentBox.children].forEach(x => x.classList.toggle('active', x === b));
    latentText.textContent = latent[+b.dataset.latent][1];
  });
  latentBox.children[0].click();

  // ---------- experiment 01: film history quiz ----------
  const questions = [['Which year did the 35mm still version of Kodachrome arrive?', ['1925', '1936', '1954'], 1, '1936. The 1935 release was initially for motion pictures.'], ['Which process is standard for modern color-negative film?', ['E-6', 'C-41', 'K-14'], 1, 'C-41 is the standard color-negative process. E-6 is commonly used for modern slides.'], ['Which type of film gives a positive transparency after processing?', ['Color reversal', 'Color negative', 'Standard B&W negative'], 0, 'A reversal film produces a positive transparency.'], ['Which stock was introduced in 1990 and became known for vivid landscapes?', ['Portra 400', 'Velvia', 'HP5 Plus'], 1, 'Velvia became influential for its saturation and sharpness.'], ['Which company launched Phoenix in 2023?', ['Kodak', 'Agfa', 'Harman'], 2, 'Harman produced its first color film at its Mobberley factory.']];
  let qi = 0, score = 0, answered = false;
  const quizQuestion = $('quizQuestion'), quizOptions = $('quizOptions'), quizFeedback = $('quizFeedback'), quizNext = $('quizNext'), quizProgress = $('quizProgress');
  function renderQuiz() {
    if (qi >= questions.length) {
      quizProgress.textContent = 'EXPERIMENT 01 / COMPLETE';
      quizQuestion.textContent = `${score} / ${questions.length} correct`;
      quizOptions.innerHTML = '';
      quizFeedback.textContent = 'Every frame is a chance to learn. Explore the timeline again or take another round.';
      quizNext.disabled = false; quizNext.textContent = 'Play again ↻';
      return;
    }
    quizNext.disabled = true; answered = false;
    const q = questions[qi];
    quizProgress.textContent = `EXPERIMENT 01 / ${qi + 1} OF ${questions.length}`;
    quizQuestion.textContent = q[0];
    quizOptions.innerHTML = q[1].map((x, i) => `<button data-answer="${i}" type="button">${String.fromCharCode(65 + i)} / ${esc(x)}</button>`).join('');
    quizFeedback.textContent = '';
  }
  quizOptions.addEventListener('click', ev => {
    const b = ev.target.closest('[data-answer]'); if (!b || answered) return;
    answered = true;
    const q = questions[qi], i = +b.dataset.answer;
    if (i === q[2]) score++;
    [...quizOptions.children].forEach((el, j) => {
      el.disabled = true;
      if (j === q[2]) el.classList.add('correct');
      else if (j === i) el.classList.add('wrong');
    });
    quizFeedback.textContent = (i === q[2] ? 'Correct. ' : 'Not quite. ') + q[3];
    quizNext.disabled = false;
  });
  quizNext.addEventListener('click', () => {
    if (qi >= questions.length) { qi = 0; score = 0; }
    else qi++;
    quizNext.textContent = 'Next question →';
    renderQuiz();
  });
  renderQuiz();

  // ---------- experiment 02: identify the film (real packaging) ----------
  const idGrid = $('identifyGrid'), idOptions = $('identifyOptions'), idFeedback = $('identifyFeedback'), idNext = $('identifyNext'), idProgress = $('identifyProgress');
  const pool = D.films.filter(f => f.packaging);
  let current = null, idAnswered = false;
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  function nextIdentify() {
    if (pool.length < 4) { idProgress.textContent = 'EXPERIMENT 02 / NEEDS MORE PACKAGING IMAGES'; return; }
    idAnswered = false;
    const picks = shuffle([...pool]).slice(0, 4);
    current = picks[Math.floor(Math.random() * picks.length)];
    idGrid.innerHTML = picks.map(f => `<button class="identify-card" data-pick="${f.id}" type="button" aria-label="Choose this box">${frame(f.packaging, 'identify-photo', { alt: 'Unidentified film packaging — choose if this is the film asked for' })}<figcaption id="cap-${f.id}">—</figcaption></button>`).join('');
    idOptions.innerHTML = shuffle(picks.map(f => `<button data-choice="${f.id}" type="button">${esc(f.brand)} ${esc(f.name)}</button>`)).join('');
    idFeedback.textContent = '';
    idProgress.textContent = 'EXPERIMENT 02 / IDENTIFY THE FILM';
  }
  idGrid.addEventListener('click', ev => {
    const b = ev.target.closest('[data-pick]'); if (!b || idAnswered || !current) return;
    idAnswered = true;
    const pick = b.dataset.pick;
    const ok = pick === current.id;
    [...idGrid.querySelectorAll('[data-pick]')].forEach(el => {
      el.disabled = true;
      const cap = el.querySelector('figcaption');
      const f = filmOf(el.dataset.pick);
      cap.textContent = `${f.brand} ${f.name} (${f.year ?? 'Unknown'})`;
      if (el.dataset.pick === current.id) el.style.outline = '3px solid #4a6741';
      else if (el.dataset.pick === pick) el.style.outline = '3px solid var(--accent)';
    });
    [...idOptions.children].forEach(el => {
      el.disabled = true;
      if (el.dataset.choice === current.id) el.classList.add('correct');
      else if (el.dataset.choice === pick) el.classList.add('wrong');
    });
    idFeedback.textContent = ok
      ? `Correct — ${current.brand} ${current.name}, milestone ${current.year ?? 'Unknown'}.`
      : `Not quite. This box is ${current.brand} ${current.name} (${current.year ?? 'Unknown'}). Your pick was ${filmOf(pick)?.name || '—'}.`;
  });
  idOptions.addEventListener('click', ev => {
    const b = ev.target.closest('[data-choice]'); if (!b || idAnswered || !current) return;
    idAnswered = true;
    const ok = b.dataset.choice === current.id;
    [...idGrid.querySelectorAll('[data-pick]')].forEach(el => {
      el.disabled = true;
      const f = filmOf(el.dataset.pick);
      el.querySelector('figcaption').textContent = `${f.brand} ${f.name} (${f.year ?? 'Unknown'})`;
      if (el.dataset.pick === current.id) el.style.outline = '3px solid #4a6741';
    });
    [...idOptions.children].forEach(el => {
      el.disabled = true;
      if (el.dataset.choice === current.id) el.classList.add('correct');
      else if (el.dataset.choice === b.dataset.choice) el.classList.add('wrong');
    });
    idFeedback.textContent = ok
      ? `Correct — ${current.brand} ${current.name}, milestone ${current.year ?? 'Unknown'}.`
      : `Not quite. The highlighted box is ${current.brand} ${current.name} (${current.year ?? 'Unknown'}).`;
  });
  idNext.addEventListener('click', nextIdentify);
  nextIdentify();
})();
