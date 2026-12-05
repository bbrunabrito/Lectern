import { cacheGet, cachePut } from './comic-cache.js';
// Leitor de quadrinhos (canais marcados como "Quadrinhos"): lista de edições e leitor de CBZ, CBR e PDF.
// Funciona como uma camada própria por cima do app (#comics-root), então não mexe nas outras telas.
// As bibliotecas pesadas (JSZip, unrar, pdf.js) só carregam quando alguém abre um quadrinho.

const IMG_RE = /\.(jpe?g|png|gif|webp|avif)$/i;
const MIME = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif' };
const natural = (a, b) => String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });
const fmtBytes = (n) => (!n ? '' : n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.round(n / 1024) + ' KB');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const ICON = {
  back: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>',
  fit: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>',
};

// ---------- fontes de páginas (CBZ / CBR / PDF) ----------
// Cada fonte devolve { count, render(i, el) } — render coloca a página i dentro do elemento el.

async function fromImages(entries) {
  // entries: [{ name, load: () => Promise<Uint8Array> }] já em ordem de leitura
  const cache = new Map(); // i -> blob URL (guarda poucas páginas para não estourar a memória)
  const order = [];
  const urlOf = async (i) => {
    if (cache.has(i)) return cache.get(i);
    const u8 = await entries[i].load();
    const ext = (entries[i].name.split('.').pop() || '').toLowerCase();
    const url = URL.createObjectURL(new Blob([u8], { type: MIME[ext] || 'image/jpeg' }));
    cache.set(i, url);
    order.push(i);
    while (order.length > 6) { const old = order.shift(); if (old !== i) { URL.revokeObjectURL(cache.get(old)); cache.delete(old); } }
    return url;
  };
  return {
    count: entries.length,
    async render(i, el) {
      const url = await urlOf(i);
      const img = new Image();
      img.alt = '';
      img.className = 'cr-img';
      img.decoding = 'async';
      await new Promise((res, rej) => { img.onload = res; img.onerror = () => rej(new Error('imagem inválida')); img.src = url; });
      el.replaceChildren(img);
      if (i + 1 < entries.length) urlOf(i + 1).catch(() => {}); // pré-carrega a próxima
    },
    destroy() { for (const u of cache.values()) URL.revokeObjectURL(u); cache.clear(); },
  };
}

async function openZip(bytes) {
  const JSZip = (await import('jszip')).default;
  const zip = await JSZip.loadAsync(bytes);
  const names = Object.keys(zip.files)
    .filter((n) => !zip.files[n].dir && IMG_RE.test(n) && !/__MACOSX|(^|\/)\./.test(n))
    .sort(natural);
  if (!names.length) throw new Error('NO_PAGES');
  return fromImages(names.map((name) => ({ name, load: () => zip.files[name].async('uint8array') })));
}

async function openRar(bytes) {
  const { createExtractorFromData } = await import('node-unrar-js/esm/index.esm.js');
  const wasmUrl = (await import('node-unrar-js/esm/js/unrar.wasm?url')).default;
  const wasmBinary = await (await fetch(wasmUrl)).arrayBuffer();
  // sem copiar o arquivo inteiro quando dá (um CBR pode ter centenas de MB)
  const whole = bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength;
  const data = whole ? bytes.buffer : bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const extractor = await createExtractorFromData({ wasmBinary, data });
  // só a lista de nomes agora; cada página é extraída quando for lida (rápido, e não enche a memória)
  const names = [...extractor.getFileList().fileHeaders]
    .filter((h) => !h.flags.directory && IMG_RE.test(h.name) && !/__MACOSX|(^|[\/])\./.test(h.name))
    .map((h) => h.name)
    .sort(natural);
  if (!names.length) throw new Error('NO_PAGES');
  return fromImages(names.map((name) => ({
    name,
    load: async () => {
      const f = [...extractor.extract({ files: [name] }).files][0];
      if (!f || !f.extraction) throw new Error('página ilegível');
      return f.extraction;
    },
  })));
}

async function openPdf(bytes) {
  const pdfjs = await import('pdfjs-dist/build/pdf.js');
  pdfjs.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/build/pdf.worker.min.js?url')).default;
  const doc = await pdfjs.getDocument({ data: bytes }).promise;
  return {
    count: doc.numPages,
    async render(i, el) {
      const page = await doc.getPage(i + 1);
      const maxW = Math.min(window.innerWidth, 1100);
      const base = page.getViewport({ scale: 1 });
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      const vp = page.getViewport({ scale: (maxW / base.width) * ratio });
      const canvas = document.createElement('canvas');
      canvas.width = vp.width;
      canvas.height = vp.height;
      canvas.className = 'cr-img';
      await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
      el.replaceChildren(canvas);
    },
    destroy() { doc.destroy(); },
  };
}

async function openIssue(api, course, comic, onProgress) {
  const key = course.id + ':' + comic.id;
  let raw = await cacheGet(key); // já baixado antes? abre do disco
  const cached = !!raw;
  if (!raw) raw = await api.getComicFile(course.id, comic.id, comic.format, onProgress);
  const bytes = raw instanceof Uint8Array ? new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength) : new Uint8Array(raw);
  if (!cached) cachePut(key, bytes); // em segundo plano; não atrasa a leitura
  if (comic.format === 'pdf') return openPdf(bytes);
  if (comic.format === 'cbr') {
    // alguns ".cbr" na verdade são ZIP: confere pela assinatura
    if (bytes[0] === 0x50 && bytes[1] === 0x4b) return openZip(bytes);
    return openRar(bytes);
  }
  return openZip(bytes);
}

// ---------- telas ----------

export function openComics({ api, course, t, onClose }) {
  const root = document.createElement('div');
  root.id = 'comics-root';
  root.className = 'cr-root';
  document.body.appendChild(root);
  document.body.classList.add('cr-open');

  const ctx = { comics: [], progress: {}, query: '', reader: null };

  const close = () => {
    stopReader();
    root.remove();
    document.body.classList.remove('cr-open');
    onClose && onClose();
  };

  function renderList() {
    const list = ctx.comics.map((c, i) => ({ c, i }));
    root.innerHTML = `
      <div class="cr-list-wrap">
        <div class="cr-top">
          <button class="cr-btn" id="cr-back" aria-label="${esc(t('m.comics.back'))}">${ICON.back}</button>
          <div class="cr-title">${esc(course.title)}</div>
        </div>
        <div class="cr-list">
          <input id="cr-search" class="m-input" placeholder="${esc(t('m.comics.search'))}" value="${esc(ctx.query)}">
          ${ctx.loading ? `<div class="cr-empty"><span class="m-spinner"></span><div>${esc(t('m.comics.loadingList'))}</div></div>` : ''}
          ${ctx.error ? `<div class="cr-empty">${esc(t('m.comics.err'))}<br><span class="m-muted">${esc(ctx.error)}</span><br><button class="m-chip" id="cr-retry">${esc(t('m.player.retry'))}</button></div>` : ''}
          ${!ctx.loading && !ctx.error && !list.length ? `<div class="cr-empty">${esc(t('m.comics.empty'))}</div>` : ''}
          ${list.map(({ c, i }) => {
            const p = ctx.progress[String(c.id)];
            return `<button class="cr-row" data-idx="${i}">
              <span class="cr-no">${esc(c.format.toUpperCase())}</span>
              <span class="cr-meta"><b>${esc(c.title || c.fileName)}</b>
                <small>${esc(c.fileName)}${c.size ? ' · ' + esc(fmtBytes(c.size)) : ''}${p ? ' · ' + esc(t('m.comics.stoppedAt', { n: p.page + 1 })) : ''}</small></span>
            </button>`;
          }).join('')}
          ${!ctx.loading && !ctx.error && !ctx.done && ctx.comics.length ? `<button class="m-btn secondary" id="cr-more" ${ctx.loadingMore ? 'disabled' : ''}>${esc(ctx.loadingMore ? t('m.login.connecting') : t('m.comics.more'))}</button>` : ''}
        </div>
      </div>`;
    root.querySelector('#cr-back').onclick = close;
    root.querySelector('#cr-more')?.addEventListener('click', loadMore);
    // a busca vai para o Telegram (rápida mesmo em canais com dezenas de milhares de edições)
    root.querySelector('#cr-search').oninput = (e) => { ctx.query = e.target.value; clearTimeout(ctx.searchT); ctx.searchT = setTimeout(() => { loadList(true); }, 450); };
    root.querySelector('#cr-retry')?.addEventListener('click', () => loadList());
    root.querySelectorAll('.cr-row').forEach((el) => { el.onclick = () => startReader(Number(el.dataset.idx)); });
  }

  const pageOf = async (offsetId) => {
    if (api.getComicsPage) return api.getComicsPage(course.id, { limit: 60, offsetId, search: ctx.query.trim() });
    const all = await api.getComics(course.id);
    return { items: all, nextOffset: 0, done: true };
  };

  async function loadList(keepFocus) {
    ctx.loading = true; ctx.error = ''; ctx.comics = []; ctx.nextOffset = 0; ctx.done = false;
    const had = keepFocus && document.activeElement && document.activeElement.id === 'cr-search';
    renderList();
    if (had) { const el = root.querySelector('#cr-search'); el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
    const token = (ctx.listToken = (ctx.listToken || 0) + 1);
    try {
      ctx.progress = (await api.getComicProgress(course.id)) || {};
      const r = await pageOf(0);
      if (token !== ctx.listToken) return;
      ctx.comics = r.items; ctx.nextOffset = r.nextOffset; ctx.done = r.done;
    } catch (e) { if (token === ctx.listToken) ctx.error = e.message || String(e); }
    if (token !== ctx.listToken) return;
    ctx.loading = false;
    const focused = document.activeElement && document.activeElement.id === 'cr-search';
    renderList();
    if (focused) { const el = root.querySelector('#cr-search'); el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
  }

  async function loadMore() {
    if (ctx.loadingMore || ctx.done) return;
    ctx.loadingMore = true; renderList();
    try {
      const r = await pageOf(ctx.nextOffset);
      ctx.comics = ctx.comics.concat(r.items); ctx.nextOffset = r.nextOffset; ctx.done = r.done;
    } catch (e) { ctx.error = e.message || String(e); }
    ctx.loadingMore = false; renderList();
  }

  function stopReader() {
    if (!ctx.reader) return;
    clearTimeout(ctx.reader.saveT);
    flushProgress();
    try { ctx.reader.src && ctx.reader.src.destroy && ctx.reader.src.destroy(); } catch {}
    ctx.reader = null;
  }

  function flushProgress() {
    const r = ctx.reader;
    if (!r || !r.src) return;
    const c = ctx.comics[r.idx];
    ctx.progress[String(c.id)] = { page: r.cur, at: Date.now() };
    api.setComicPage(course.id, c.id, r.cur).catch(() => {});
  }

  async function startReader(idx) {
    const c = ctx.comics[idx];
    const saved = ctx.progress[String(c.id)];
    ctx.reader = { idx, cur: saved ? saved.page : 0, src: null, ui: true, fit: 'width', loading: true };
    renderReader();
    try {
      const src = await openIssue(api, course, c, (rec, tot) => { const pct = tot ? Math.floor((rec / tot) * 100) : 0; ctx.reader.pct = pct; const el = document.getElementById('cr-pct'); if (el) el.textContent = pct ? ' ' + pct + '%' : ''; });
      if (!ctx.reader || ctx.reader.idx !== idx) { src.destroy && src.destroy(); return; }
      ctx.reader.src = src;
      ctx.reader.loading = false;
      if (ctx.reader.cur >= src.count) ctx.reader.cur = Math.max(0, src.count - 1);
      renderReader();
    } catch (e) {
      if (!ctx.reader) return;
      ctx.reader.loading = false;
      ctx.reader.error = e.message === 'NO_PAGES' ? t('m.comics.noPages') : (e.message || String(e));
      renderReader();
    }
  }

  function goPage(n) {
    const r = ctx.reader;
    if (!r || !r.src) return;
    const next = Math.max(0, Math.min(r.src.count - 1, n));
    if (next === r.cur) return;
    r.cur = next;
    clearTimeout(r.saveT);
    r.saveT = setTimeout(flushProgress, 600);
    drawPage();
  }

  async function drawPage() {
    const r = ctx.reader;
    if (!r || !r.src) return;
    const stage = root.querySelector('#cr-stage');
    const mine = ++r.token || (r.token = 1);
    root.querySelector('#cr-count').textContent = `${r.cur + 1} / ${r.src.count}`;
    const slider = root.querySelector('#cr-slider');
    if (slider) slider.value = String(r.cur);
    stage.scrollTop = 0;
    stage.classList.add('is-busy');
    try {
      await r.src.render(r.cur, root.querySelector('#cr-page'));
    } catch (e) {
      if (r.token === mine) root.querySelector('#cr-page').innerHTML = `<div class="cr-empty">${esc(t('m.comics.pageErr'))}</div>`;
    }
    if (r.token === mine) { stage.classList.remove('is-busy'); stage.scrollTop = 0; }
  }

  function renderReader() {
    const r = ctx.reader;
    const c = ctx.comics[r.idx];
    const hasSrc = !!r.src;
    root.innerHTML = `
      <div class="cr-reader ${r.fit === 'height' ? 'fit-height' : 'fit-width'} ${r.ui ? 'show-ui' : ''}">
        <div id="cr-stage" class="cr-stage"><div id="cr-page" class="cr-page"></div></div>
        ${r.loading ? `<div class="cr-loading"><span class="m-spinner"></span><div>${esc(t('m.comics.opening'))}<span id="cr-pct">${r.pct ? ' ' + r.pct + '%' : ''}</span></div></div>` : ''}
        ${r.error ? `<div class="cr-loading">${esc(t('m.comics.err'))}<br><span class="m-muted">${esc(r.error)}</span></div>` : ''}
        <div class="cr-top cr-ui">
          <button class="cr-btn" id="cr-close" aria-label="${esc(t('m.comics.back'))}">${ICON.back}</button>
          <div class="cr-title">${esc(c.title || c.fileName)}</div>
          ${hasSrc ? `<button class="cr-btn" id="cr-fit" aria-label="${esc(t('m.comics.fit'))}">${ICON.fit}</button>` : ''}
        </div>
        ${hasSrc ? `<div class="cr-bottom cr-ui">
          <span id="cr-count" class="cr-count">${r.cur + 1} / ${r.src.count}</span>
          <input id="cr-slider" class="m-seek" type="range" min="0" max="${r.src.count - 1}" value="${r.cur}">
        </div>` : ''}
      </div>`;
    root.querySelector('#cr-close').onclick = () => { stopReader(); loadListFast(); };
    if (!hasSrc) return;
    root.querySelector('#cr-fit').onclick = (e) => {
      e.stopPropagation();
      r.fit = r.fit === 'width' ? 'height' : 'width';
      root.querySelector('.cr-reader').classList.toggle('fit-height', r.fit === 'height');
      root.querySelector('.cr-reader').classList.toggle('fit-width', r.fit === 'width');
    };
    const slider = root.querySelector('#cr-slider');
    slider.onclick = (e) => e.stopPropagation();
    slider.oninput = () => { root.querySelector('#cr-count').textContent = `${Number(slider.value) + 1} / ${r.src.count}`; };
    slider.onchange = () => goPage(Number(slider.value));

    // toque: terço esquerdo volta, terço direito avança, centro mostra/esconde os controles; arrastar de lado troca de página
    const stage = root.querySelector('#cr-stage');
    let sx = 0, sy = 0, st = 0, moved = false;
    stage.addEventListener('touchstart', (e) => { const p = e.touches[0]; sx = p.clientX; sy = p.clientY; st = Date.now(); moved = e.touches.length > 1; }, { passive: true });
    stage.addEventListener('touchmove', (e) => { if (e.touches.length > 1) moved = true; }, { passive: true });
    stage.addEventListener('touchend', (e) => {
      if (moved || !e.changedTouches.length) return;
      const p = e.changedTouches[0];
      const dx = p.clientX - sx, dy = p.clientY - sy;
      if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.6) { goPage(r.cur + (dx < 0 ? 1 : -1)); return; }
      if (Math.abs(dx) < 12 && Math.abs(dy) < 12 && Date.now() - st < 350) {
        const w = stage.clientWidth;
        if (p.clientX < w * 0.28) goPage(r.cur - 1);
        else if (p.clientX > w * 0.72) goPage(r.cur + 1);
        else { r.ui = !r.ui; root.querySelector('.cr-reader').classList.toggle('show-ui', r.ui); }
      }
    }, { passive: true });
    stage.addEventListener('click', (e) => { // mouse / emulação (sem touch)
      if (e.pointerType === 'touch' || 'ontouchstart' in window) return;
      const w = stage.clientWidth;
      if (e.clientX < w * 0.28) goPage(r.cur - 1);
      else if (e.clientX > w * 0.72) goPage(r.cur + 1);
      else { r.ui = !r.ui; root.querySelector('.cr-reader').classList.toggle('show-ui', r.ui); }
    });
    drawPage();
  }

  function loadListFast() { renderList(); }

  loadList();
  return { close };
}
