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

// Abre a lista de edições de um canal de quadrinhos.
async function openComics(course) {
  comicCtx = { course, comics: null, page: null, progress: {} };
  renderChromeComics();
  $('#content').innerHTML = `<div class="empty"><span class="spinner"></span>${esc(t('comics.loading'))}</div>`;
  try {
    comicCtx.progress = (await api.getComicProgress(course.id)) || {};
    comicCtx.comics = await api.getComics(course.id);
  } catch (e) {
    $('#content').innerHTML = `<div class="empty">${esc(t('comics.err'))}<br><span class="tiny">${esc(e.message)}</span></div>`;
    return;
  }
  renderComicList();
}

function renderChromeComics() {
  $$('.nav-item[data-go]').forEach((a) => a.classList.toggle('active', a.dataset.go === 'courses'));
  $('#pageTitle').textContent = comicCtx ? courseTitle(comicCtx.course) : '';
  $('#search').placeholder = t('top.searchCourse');
  $('.body').classList.toggle('no-rail', true);
  $('#rail').innerHTML = '';
}

function renderComicList() {
  const list = comicCtx.comics || [];
  if (!list.length) { $('#content').innerHTML = `<div class="empty">${esc(t('comics.empty'))}</div>`; return; }
  const rows = list.map((c, i) => `
    <button class="comic-row" data-comic-idx="${i}">
      <span class="comic-no">${i + 1}</span>
      <span class="comic-meta"><b>${esc(c.title || c.fileName)}</b><small class="muted">${esc(c.fileName)} · ${esc(c.format.toUpperCase())}${c.size ? ' · ' + esc(formatBytes(c.size)) : ''}</small></span>
    </button>`).join('');
  $('#content').innerHTML = `<div class="comic-list">${rows}</div>`;
  $$('#content [data-comic-idx]').forEach((el) => el.onclick = () => openComicIssue(Number(el.dataset.comicIdx)));
}

// Baixa e abre uma edição no leitor.
async function openComicIssue(idx) {
  const c = comicCtx.comics[idx];
  const saved = comicCtx.progress[String(c.id)];
  comicCtx.page = { idx, cur: saved ? saved.page : 0, pages: [] };
  $('#content').innerHTML = `<div class="crumb"><a data-back-comics>${esc(courseTitle(comicCtx.course))}</a>${I.chevR}<span>${esc(c.title || c.fileName)}</span></div><div class="empty"><span class="spinner"></span>${esc(t('comics.loading'))}</div>`;
  $('[data-back-comics]').onclick = () => renderComicList();
  if (!['cbz', 'cbr', 'pdf'].includes(c.format)) {
    $('#content').innerHTML = `<div class="empty">${esc(t('comics.unsupported'))}</div>`;
    return;
  }
  try {
    const bytes = await api.getComicFile(comicCtx.course.id, c.id, c.format);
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
    if (!names.length) { $('#content').innerHTML = `<div class="empty">${esc(t('comics.noPages'))}</div>`; return; }
    comicCtx.page.pages = names;
    comicCtx.page.zip = zip;
    comicCtx.page.cache = new Map();
    renderComicPage();
  } catch (e) {
    $('#content').innerHTML = `<div class="empty">${esc(t('comics.err'))}<br><span class="tiny">${esc(e.message)}</span></div>`;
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
  $('[data-back-comics]').onclick = () => renderComicList();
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
