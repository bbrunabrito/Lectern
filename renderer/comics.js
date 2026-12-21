'use strict';
// Quadrinhos (canais marcados como "Quadrinhos"): lista de edições e leitor de CBZ.
// Carregado depois de app.js; usa $, $$, esc, t, api, state e go de lá.

const naturalCompare = (a, b) => String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });

let comicCtx = null; // { course, comics, page, pages, url, bytes }

function formatBytes(n) {
  if (!n) return '';
  return n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.round(n / 1024) + ' KB';
}

function bytesToDataUrl(u8, mime) {
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return `data:${mime};base64,${btoa(s)}`;
}

const IMG_MIME = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp' };

// Abre a lista de edições de um canal de quadrinhos (em páginas; canais grandes têm dezenas de milhares).
async function openComics(course) {
  navPush({ t: 'comics', id: course.id });
  comicCtx = { course, comics: [], page: null, progress: {}, search: '', next: 0, done: false, loading: false, seq: 0, filters: { format: '', status: '', sort: 'new' } };
  state.view = { type: 'comics' }; // o filtro de cursos do app.js não deve mexer nesta tela
  state.query = '';
  renderChromeComics();
  $('#search').value = '';
  $('#search').placeholder = t(course.reading === 'book' ? 'top.searchBooks' : 'comics.search');
  $('#content').innerHTML = `<div class="empty"><span class="spinner"></span>${esc(t('comics.loading'))}</div>`;
  try { comicCtx.progress = (await api.getComicProgress(course.id)) || {}; } catch {}
  await loadComicsPage(true);
}

// Volta para a lista do canal: se ela já está carregada, só redesenha (sem baixar de novo).
function openComicList(course) {
  if (navUpIs({ t: 'comics', id: course.id })) return;
  if (!comicCtx || comicCtx.course.id !== course.id || !comicCtx.comics.length) return openComics(course);
  navPush({ t: 'comics', id: course.id });
  comicCtx.page = null;
  state.view = { type: 'comics' };
  renderChromeComics();
  $('#search').value = comicCtx.search || '';
  $('#search').placeholder = t(course.reading === 'book' ? 'top.searchBooks' : 'comics.search');
  renderComicList();
}

async function loadComicsPage(reset) {
  const c = comicCtx;
  if (c.loading && !reset) return;
  const seq = ++c.seq;
  c.loading = true;
  if (reset) { c.comics = []; c.next = 0; c.done = false; }
  try {
    const r = await api.getComicsPage(c.course.id, { limit: 60, offsetId: c.next, search: c.search });
    if (seq !== c.seq || comicCtx !== c) return; // outra busca começou ou saiu da tela
    c.comics = c.comics.concat(r.items);
    c.next = r.nextOffset; c.done = r.done;
  } catch (e) {
    if (comicCtx !== c) return;
    c.loading = false;
    $('#content').innerHTML = `<div class="empty">${esc(t('comics.err'))}<br><span class="tiny">${esc(e.message)}</span></div>`;
    return;
  }
  c.loading = false;
  if (!c.page) renderComicList();
}

// busca no servidor (o filtro local só vê o que já foi carregado)
let comicSearchTimer = null;
$('#search').addEventListener('input', (e) => {
  if (!comicCtx || comicCtx.page || !state.view || state.view.type !== 'comics') return;
  clearTimeout(comicSearchTimer);
  comicSearchTimer = setTimeout(() => {
    if (!comicCtx) return;
    comicCtx.search = e.target.value.trim();
    $('#content').innerHTML = `<div class="empty"><span class="spinner"></span>${esc(t('comics.loading'))}</div>`;
    loadComicsPage(true);
  }, 450);
});

function renderChromeComics() {
  $$('.nav-item[data-go]').forEach((a) => a.classList.toggle('active', a.dataset.go === 'books'));
  $('#pageTitle').textContent = comicCtx ? courseTitle(comicCtx.course) : '';
  $('.body').classList.toggle('no-rail', true);
  $('#rail').innerHTML = '';
}

// Filtros e ordenação sobre as edições já carregadas (a busca de texto continua no Telegram).
const COMIC_FORMATS = ['', 'cbz', 'cbr', 'pdf', 'epub'];
const COMIC_SORTS = ['new', 'old', 'name', 'size'];

function visibleComics() {
  const f = comicCtx.filters;
  const progress = comicCtx.progress || {};
  let out = comicCtx.comics.map((c, i) => ({ c, i }));
  if (f.format) out = out.filter(({ c }) => c.format === f.format);
  if (f.status === 'new') out = out.filter(({ c }) => !progress[String(c.id)]);
  else if (f.status === 'started') out = out.filter(({ c }) => !!progress[String(c.id)]);
  if (f.sort === 'old') out.reverse();
  else if (f.sort === 'name') out.sort((a, b) => naturalCompare(a.c.title || a.c.fileName, b.c.title || b.c.fileName));
  else if (f.sort === 'size') out.sort((a, b) => (b.c.size || 0) - (a.c.size || 0));
  return out;
}

function renderComicList() {
  const f = comicCtx.filters;
  const all = comicCtx.comics || [];
  if (!all.length) { $('#content').innerHTML = `<div class="empty">${esc(t('comics.empty'))}</div>`; return; }
  const list = visibleComics();
  const bar = `
    <div class="comic-filters">
      <div class="comic-chips">${COMIC_FORMATS.map((x) => `<button class="chip${f.format === x ? ' on' : ''}" data-fmt="${x}">${x ? x.toUpperCase() : esc(t('comics.fAll'))}</button>`).join('')}</div>
      <select id="comicStatus" aria-label="${esc(t('comics.fStatus'))}">
        <option value="">${esc(t('comics.fAll'))}</option>
        <option value="new" ${f.status === 'new' ? 'selected' : ''}>${esc(t('comics.stNew'))}</option>
        <option value="started" ${f.status === 'started' ? 'selected' : ''}>${esc(t('comics.stStarted'))}</option>
      </select>
      <select id="comicSort" aria-label="${esc(t('comics.fSort'))}">
        ${COMIC_SORTS.map((s) => `<option value="${s}" ${f.sort === s ? 'selected' : ''}>${esc(t('comics.sort.' + s))}</option>`).join('')}
      </select>
    </div>`;
  const progress = comicCtx.progress || {};
  const rows = list.map(({ c, i }) => {
    const p = progress[String(c.id)];
    return `
    <button class="comic-row" data-comic-idx="${i}">
      <span class="comic-no">${i + 1}</span>
      <span class="comic-meta"><b>${esc(c.title || c.fileName)}</b><small class="muted">${esc(c.fileName)} · ${esc(c.format.toUpperCase())}${c.size ? ' · ' + esc(formatBytes(c.size)) : ''}${p ? ' · ' + esc(t('comics.stoppedAt', { n: p.page + 1 })) : ''}</small></span>
    </button>`;
  }).join('');
  const none = list.length ? '' : `<div class="empty">${esc(t('comics.noMatch'))} <button class="btn" id="comicClear">${esc(t('comics.clearFilters'))}</button></div>`;
  $('#content').innerHTML = `${bar}<div class="comic-list">${rows}</div>${none}${comicCtx.done ? '' : `<div style="text-align:center;margin:16px 0"><button class="btn" id="comicMore">${esc(t('comics.more'))}</button></div>`}`;
  $$('#content [data-comic-idx]').forEach((el) => el.onclick = () => openComicIssue(Number(el.dataset.comicIdx)));
  $$('#content .comic-chips [data-fmt]').forEach((el) => el.onclick = () => { comicCtx.filters.format = el.dataset.fmt; renderComicList(); });
  $('#comicStatus').onchange = (e) => { comicCtx.filters.status = e.target.value; renderComicList(); };
  $('#comicSort').onchange = (e) => { comicCtx.filters.sort = e.target.value; renderComicList(); };
  const clear = $('#comicClear');
  if (clear) clear.onclick = () => { comicCtx.filters.format = ''; comicCtx.filters.status = ''; renderComicList(); };
  const more = $('#comicMore');
  if (more) more.onclick = async () => { more.disabled = true; more.textContent = '…'; await loadComicsPage(false); };
}

// Baixa e abre uma edição no leitor.
async function openComicIssue(idx) {
  const c = comicCtx.comics[idx];
  const saved = comicCtx.progress[String(c.id)];
  navPush({ t: 'issue', id: comicCtx.course.id, idx });
  comicCtx.page = { idx, cur: saved ? saved.page : 0, pages: [] };
  const mine = comicCtx.page;
  // a migalha fica em todas as telas desta edição (carregando, erro), para sempre dar para voltar
  const crumb = `<div class="crumb"><a data-back-comics>${esc(courseTitle(comicCtx.course))}</a>${I.chevR}<span>${esc(c.title || c.fileName)}</span></div>`;
  const show = (html) => { $('#content').innerHTML = crumb + html; $('[data-back-comics]').onclick = () => openComicList(comicCtx.course); };
  show(`<div class="empty"><span class="spinner"></span>${esc(t('comics.loading'))}</div>`);
  if (!['cbz', 'cbr', 'pdf', 'epub'].includes(c.format)) {
    show(`<div class="empty">${esc(t('comics.unsupported'))}</div>`);
    return;
  }
  try {
    const bytes = await api.getComicFile(comicCtx.course.id, c.id, c.format);
    if (!comicCtx || comicCtx.page !== mine) return; // saiu enquanto baixava
    if (c.format === 'epub') {
      const ctx = comicCtx, cur = ctx.page;
      const book = await openEpubDesktop(bytes);
      if (comicCtx !== ctx || ctx.page !== cur || !state.view || state.view.type !== 'comics') return; // saiu antes de abrir
      cur.epub = book;
      await renderBook();
      return;
    }
    if (c.format === 'pdf') {
      const doc = await pdfjsLib.getDocument({ data: bytes, disableFontFace: true }).promise;
      comicCtx.page.pdf = doc;
      comicCtx.page.pages = Array.from({ length: doc.numPages }, (_, i) => i);
      comicCtx.page.cache = new Map();
      renderComicPage();
      return;
    }
    const zip = await JSZip.loadAsync(bytes);
    const names = Object.keys(zip.files)
      .filter((n) => !zip.files[n].dir && /\.(jpe?g|png|gif|webp)$/i.test(n) && !/__MACOSX|(^|\/)\./.test(n))
      .sort((a, b) => naturalCompare(a, b));
    if (!names.length) { show(`<div class="empty">${esc(t('comics.noPages'))}</div>`); return; }
    comicCtx.page.pages = names;
    comicCtx.page.zip = zip;
    comicCtx.page.cache = new Map();
    renderComicPage();
  } catch (e) {
    show(`<div class="empty">${esc(t('comics.err'))}<br><span class="tiny">${esc(e.message)}</span></div>`);
  }
}

// Desenha uma página de PDF num canvas que cabe na área de leitura.
async function renderPdfPage(canvas, pageNo) {
  const doc = comicCtx.page.pdf;
  const page = await doc.getPage(pageNo + 1);
  const maxW = Math.max(300, Math.min(1000, window.innerWidth - 80));
  const base = page.getViewport({ scale: 1 });
  const scale = maxW / base.width;
  const vp = page.getViewport({ scale: scale * (window.devicePixelRatio || 1) });
  canvas.width = vp.width;
  canvas.height = vp.height;
  canvas.style.width = maxW + 'px';
  await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
}

async function comicPageUrl(i) {
  const p = comicCtx.page;
  if (p.cache.has(i)) return p.cache.get(i);
  if (p.pdf) return null; // PDF é desenhado direto no canvas
  const name = p.pages[i];
  const u8 = await p.zip.files[name].async('uint8array');
  const ext = (name.split('.').pop() || '').toLowerCase();
  const url = bytesToDataUrl(u8, IMG_MIME[ext] || 'image/jpeg');
  p.cache.set(i, url);
  return url;
}

async function renderComicPage() {
  const p = comicCtx.page;
  const total = p.pages.length;
  if (p.cur >= total) p.cur = Math.max(0, total - 1);
  const c = comicCtx.comics[p.idx];
  $('#content').innerHTML = `
    <div class="crumb"><a data-back-comics>${esc(courseTitle(comicCtx.course))}</a>${I.chevR}<span>${esc(c.title || c.fileName)}</span></div>
    <div class="comic-reader">
      <div class="comic-bar">
        <button class="btn" id="cPrev">‹ ${esc(t('comics.prev'))}</button>
        <span class="muted">${p.cur + 1} / ${total}</span>
        <button class="btn" id="cNext">${esc(t('comics.next'))} ›</button>
      </div>
      <div class="comic-page">${p.pdf ? '<canvas id="cImg"></canvas>' : '<img id="cImg" alt="">'}</div>
    </div>`;
  $('[data-back-comics]').onclick = () => openComicList(comicCtx.course);
  $('#cPrev').onclick = () => comicGo(-1);
  $('#cNext').onclick = () => comicGo(1);
  if (p.pdf) {
    await renderPdfPage($('#cImg'), p.cur);
    return;
  }
  const url = await comicPageUrl(p.cur);
  const img = $('#cImg');
  if (img) img.src = url;
  // pré-carrega a próxima página
  if (p.cur + 1 < total) comicPageUrl(p.cur + 1).catch(() => {});
}

// Guarda a página atual deste quadrinho (no aparelho, por canal e edição).
function saveComicPage() {
  const p = comicCtx && comicCtx.page;
  if (!p || p.idx == null) return;
  const c = comicCtx.comics[p.idx];
  if (!c) return;
  const cid = String(c.id);
  comicCtx.progress[cid] = { page: p.cur, at: Date.now() };
  api.setComicPage(comicCtx.course.id, c.id, p.cur).catch(() => {});
}

function comicGo(delta) {
  const p = comicCtx && comicCtx.page;
  if (!p || !p.pages.length) return;
  const next = Math.max(0, Math.min(p.pages.length - 1, p.cur + delta));
  if (next === p.cur) return;
  p.cur = next;
  saveComicPage();
  renderComicPage();
}

document.addEventListener('keydown', (e) => {
  if (!comicCtx || !comicCtx.page || !comicCtx.page.pages.length) return;
  if (!$('#cImg')) return;
  if (e.key === 'ArrowRight' || e.key === 'PageDown') { e.preventDefault(); comicGo(1); }
  else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); comicGo(-1); }
});

// ---- EPUB: lê o pacote (zip) e mostra o livro inteiro em rolagem contínua, na ordem dos capítulos ----
const EPUB_MIMES = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml' };
const VOID_TAGS = /^(area|br|col|hr|img|image|input|link|meta|source|track|wbr)$/i;
async function openEpubDesktop(bytes) {
  const zip = await JSZip.loadAsync(bytes);
  const dirname = (q) => (q.includes('/') ? q.slice(0, q.lastIndexOf('/') + 1) : '');
  const resolve = (baseDir, href) => {
    let h = String(href || '').split('#')[0].split('?')[0];
    try { h = decodeURIComponent(h); } catch {}
    const out = [];
    for (const seg of (baseDir + h).split('/')) { if (seg === '..') out.pop(); else if (seg && seg !== '.') out.push(seg); }
    return out.join('/');
  };
  // muitos livros citam "capa.png" e guardam "Capa.PNG"
  const lower = new Map(Object.keys(zip.files).map((n) => [n.toLowerCase(), n]));
  const file = (q) => zip.file(q) || (lower.has(q.toLowerCase()) ? zip.file(lower.get(q.toLowerCase())) : null);
  const text = async (q) => { const f = file(q); return f ? f.async('string') : null; };
  const xml = (str) => new DOMParser().parseFromString(str, 'application/xml');
  const tags = (doc, name) => [...doc.getElementsByTagNameNS('*', name)];
  // Os capítulos são XHTML: <title/> ou <script/> autofechados, lidos como HTML, engoliriam o resto do capítulo.
  const html = (str) => new DOMParser().parseFromString(String(str || '').replace(/<([a-z][\w:-]*)((?:\s+[^<>]*?)?)\s*\/>/gi, (m, tag, attrs) => (VOID_TAGS.test(tag) ? m : `<${tag}${attrs}></${tag}>`)), 'text/html');
  const container = await text('META-INF/container.xml');
  const rf = container && tags(xml(container), 'rootfile')[0];
  const opfPath = rf && rf.getAttribute('full-path');
  const opfText = opfPath && (await text(opfPath));
  if (!opfText) throw new Error('EPUB inválido');
  const opf = xml(opfText), base = dirname(opfPath), manifest = {};
  for (const it of tags(opf, 'item')) manifest[it.getAttribute('id')] = { href: it.getAttribute('href'), type: it.getAttribute('media-type') || '', props: it.getAttribute('properties') || '' };
  // `page` conta só as partes lineares: é o número que o celular salva e sincroniza
  let page = -1;
  const parts = tags(opf, 'itemref').map((r) => ({ m: manifest[r.getAttribute('idref')], linear: r.getAttribute('linear') !== 'no' }))
    .filter((x) => x.m && /html|xml/.test(x.m.type))
    .map((x) => { if (x.linear) page++; return { path: resolve(base, x.m.href), page: Math.max(0, page), title: '' }; });
  if (!parts.length) throw new Error('NO_PAGES');
  const indexOf = new Map(parts.map((x, i) => [x.path, i]));

  // Sumário: nav (EPUB 3) ou ncx (EPUB 2)
  const label = (path, title) => { const i = indexOf.get(path); if (i != null && !parts[i].title && title) parts[i].title = title.replace(/\s+/g, ' ').trim(); };
  try {
    const items = Object.values(manifest);
    const nav = items.find((m) => /\bnav\b/.test(m.props)), ncx = items.find((m) => m.type === 'application/x-dtbncx+xml');
    if (nav) {
      const at = resolve(base, nav.href), doc = html(await text(at));
      for (const a of (doc.querySelector('nav') || doc).querySelectorAll('a[href]')) label(resolve(dirname(at), a.getAttribute('href')), a.textContent);
    }
    if (ncx) {
      const at = resolve(base, ncx.href);
      for (const np of tags(xml((await text(at)) || '<x/>'), 'navPoint')) {
        const tx = tags(np, 'text')[0], ct = tags(np, 'content')[0];
        if (tx && ct) label(resolve(dirname(at), ct.getAttribute('src')), tx.textContent);
      }
    }
  } catch { /* sem sumário: usa os títulos dos capítulos */ }

  return {
    parts,
    // HTML limpo de um capítulo. Classes e ids saem: "hidden" ou "content" do livro se misturariam com os do app.
    async section(i) {
      const dir = dirname(parts[i].path);
      const raw = await text(parts[i].path);
      if (raw == null) return null;
      const doc = html(raw);
      doc.querySelectorAll('script,style,link,meta,title,iframe,object,embed,form,input,button,audio,video,base,noscript,source').forEach((n) => n.remove());
      for (const im of [...doc.querySelectorAll('svg image')]) {
        const h = im.getAttribute('href') || im.getAttribute('xlink:href'), svg = im.closest('svg');
        if (h && svg) { const img = doc.createElement('img'); img.setAttribute('src', h); svg.replaceWith(img); }
      }
      for (const n of doc.querySelectorAll('*')) {
        const id = n.getAttribute('id') || (n.nodeName === 'A' && n.getAttribute('name'));
        for (const a of [...n.attributes]) if (/^on/i.test(a.name) || /^data-/i.test(a.name) || ['style', 'class', 'id', 'name', 'srcset', 'hidden', 'background'].includes(a.name)) n.removeAttribute(a.name);
        if (id) n.setAttribute('data-anchor', id);
      }
      for (const img of [...doc.querySelectorAll('img')]) {
        const src = img.getAttribute('src');
        img.removeAttribute('src'); img.removeAttribute('width'); img.removeAttribute('height');
        const at = src && !/^(data:|https?:)/i.test(src) ? resolve(dir, src) : '';
        if (at && file(at)) img.setAttribute('data-img', at); else img.remove();
      }
      for (const a of doc.querySelectorAll('a[href]')) {
        const h = a.getAttribute('href'); a.removeAttribute('href');
        if (/^[a-z][\w+.-]*:/i.test(h)) continue; // link externo
        const idx = h.startsWith('#') ? i : indexOf.get(resolve(dir, h));
        if (idx == null) continue;
        a.setAttribute('data-spine', String(idx));
        let frag = h.split('#')[1] || ''; try { frag = decodeURIComponent(frag); } catch {}
        if (frag) a.setAttribute('data-frag', frag);
      }
      const head = doc.querySelector('h1,h2,h3');
      if (!parts[i].title && head) parts[i].title = head.textContent.replace(/\s+/g, ' ').trim().slice(0, 90);
      return doc.body ? doc.body.innerHTML : '';
    },
    async image(at) {
      const ext = (at.split('.').pop() || '').toLowerCase();
      return bytesToDataUrl(await file(at).async('uint8array'), EPUB_MIMES[ext] || 'image/jpeg');
    },
  };
}

const BOOK_SIZE = 'lectern.bookSize';
async function renderBook() {
  const p = comicCtx.page, book = p.epub, c = comicCtx.comics[p.idx];
  const scroller = $('#content');
  const saved = comicCtx.progress[String(c.id)];
  scroller.innerHTML = `
    <div class="crumb"><a data-back-comics>${esc(courseTitle(comicCtx.course))}</a>${I.chevR}<span>${esc(c.title || c.fileName)}</span></div>
    <div class="book-bar"><button class="btn small" id="bPrev" title="${esc(t('book.prev'))}" aria-label="${esc(t('book.prev'))}">‹</button><select id="bToc" aria-label="${esc(t('book.toc'))}"></select><button class="btn small" id="bNext" title="${esc(t('book.next'))}" aria-label="${esc(t('book.next'))}">›</button>
      <span class="muted" id="bPct"></span><button class="btn small" id="bSmaller" title="${esc(t('book.smaller'))}" aria-label="${esc(t('book.smaller'))}">A−</button><button class="btn small" id="bLarger" title="${esc(t('book.larger'))}" aria-label="${esc(t('book.larger'))}">A+</button></div>
    <article id="cText" class="cr-text"></article>`;
  $('[data-back-comics]').onclick = () => openComicList(comicCtx.course);
  const box = $('#cText'), toc = $('#bToc'), bar = $('.book-bar', scroller);
  const alive = () => box.isConnected;

  let missing = 0;
  for (let i = 0; i < book.parts.length; i++) {
    const el = document.createElement('section');
    let body = null;
    try { body = await book.section(i); } catch {}
    if (!alive()) return; // saiu do livro enquanto carregava
    if (body == null) { missing++; el.innerHTML = `<p class="muted">${esc(t('book.missing'))}</p>`; } else el.innerHTML = body;
    box.appendChild(el);
    if (i % 15 === 14) await new Promise((r) => setTimeout(r)); // não trava a janela em livros longos
  }
  if (!alive()) return;
  if (missing) toast(t('book.missingN', { n: missing }), 7000);
  const secs = [...box.children];

  // Imagens só perto da tela: um livro ilustrado inteiro na memória pesaria demais.
  const io = new IntersectionObserver((list) => {
    for (const x of list) {
      if (!x.isIntersecting) continue;
      io.unobserve(x.target);
      book.image(x.target.dataset.img).then((u) => { x.target.src = u; }).catch(() => x.target.remove());
    }
  }, { root: scroller, rootMargin: '1500px' });
  $$('img[data-img]', box).forEach((img) => io.observe(img));

  // O sumário lista os capítulos com nome; sem nenhum, numera as partes.
  const named = book.parts.map((x, i) => ({ i, title: x.title })).filter((x) => x.title);
  const chapters = named.length ? named : book.parts.map((x, i) => ({ i, title: t('book.part', { n: i + 1 }) }));
  if (chapters[0].i) chapters.unshift({ i: 0, title: t('book.start') });
  toc.innerHTML = chapters.map((x) => `<option value="${x.i}">${esc(x.title)}</option>`).join('');

  const topOf = (el) => el.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop - bar.offsetHeight - 12;
  const jump = (i, frag) => {
    const anchor = frag && [...secs[i].querySelectorAll('[data-anchor]')].find((n) => n.dataset.anchor === frag);
    scroller.scrollTop = Math.max(0, topOf(anchor || secs[i]));
  };
  const where = () => {
    const y = scroller.scrollTop + 2;
    let lo = 0, hi = secs.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (topOf(secs[mid]) <= y) lo = mid; else hi = mid - 1; }
    return { i: lo, pos: Math.max(0, Math.min(1, (y - topOf(secs[lo])) / (secs[lo].offsetHeight || 1))) };
  };
  const chapterAt = (i) => { let k = 0; chapters.forEach((x, n) => { if (x.i <= i) k = n; }); return k; };
  const show = () => {
    const w = where(), max = scroller.scrollHeight - scroller.clientHeight;
    toc.value = String(chapters[chapterAt(w.i)].i);
    $('#bPct').textContent = t('book.pct', { p: max > 0 ? Math.round((scroller.scrollTop / max) * 100) : 100 });
    return w;
  };
  box.style.fontSize = (Number(localStorage.getItem(BOOK_SIZE)) || 18) + 'px';
  if (saved) {
    const i = Math.max(0, book.parts.findIndex((x) => x.page >= saved.page));
    scroller.scrollTop = Math.max(0, topOf(secs[i]) + (saved.pos || 0) * secs[i].offsetHeight);
  } else scroller.scrollTop = 0;
  show();

  let timer = null;
  const onScroll = () => {
    if (!alive()) { scroller.removeEventListener('scroll', onScroll); io.disconnect(); return; }
    if (timer) return;
    timer = setTimeout(() => {
      timer = null;
      if (!alive()) return;
      const w = show(), n = book.parts[w.i].page;
      comicCtx.progress[String(c.id)] = { page: n, ...(w.pos ? { pos: w.pos } : {}), at: Date.now() };
      api.setComicPage(comicCtx.course.id, c.id, n, w.pos).catch(() => {});
    }, 400);
  };
  scroller.addEventListener('scroll', onScroll);
  const step = (d) => { const k = chapterAt(where().i) + d; if (chapters[k]) jump(chapters[k].i); };
  $('#bPrev').onclick = () => step(-1);
  $('#bNext').onclick = () => step(1);
  toc.onchange = () => { jump(Number(toc.value)); toc.blur(); };
  box.onclick = (e) => { const a = e.target.closest && e.target.closest('a[data-spine]'); if (a) { e.preventDefault(); jump(Number(a.dataset.spine), a.dataset.frag); } };
  const resize = (d) => {
    const w = where(), size = Math.max(13, Math.min(28, (Number(localStorage.getItem(BOOK_SIZE)) || 18) + d));
    localStorage.setItem(BOOK_SIZE, String(size));
    box.style.fontSize = size + 'px';
    if (d) scroller.scrollTop = topOf(secs[w.i]) + w.pos * secs[w.i].offsetHeight; // continua no mesmo trecho
  };
  $('#bSmaller').onclick = () => resize(-1);
  $('#bLarger').onclick = () => resize(1);
}
