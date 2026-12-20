// Feed de notícias: junta as postagens dos canais marcados como "Notícias" numa lista só, da mais nova para a mais antiga.
// Texto é leve; a foto de cada notícia (miniatura do Telegram, ~20-60 KB) só carrega sozinha no Wi-Fi e só do que aparece na tela.
import { onWifi } from './comic-cover.js';
import { mcImage } from './media-cache.js';
import { loadPaged } from './feed-store.js';

const PAGE = 20; // notícias pedidas por canal a cada vez
const MAX_CHANNELS = 8;
const FRESH = 5 * 60 * 1000; // dentro disso, voltar à aba não consulta o Telegram de novo

const feed = { items: [], cursors: {}, done: {}, loading: false, more: false, error: '', at: 0, key: '', filter: '', open: null, q: '' };
const READ = 'lectern.nwRead';
const readSet = () => { try { return new Set(JSON.parse(localStorage.getItem(READ) || '[]')); } catch { return new Set(); } };
const markRead = (k) => { const s = readSet(); s.delete(k); s.add(k); try { localStorage.setItem(READ, JSON.stringify([...s].slice(-600))); } catch {} };
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const photos = new Map(); // "canal:id" -> blob URL
const photoBusy = new Set();
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const newsState = feed;
export const newsOpen = () => !!feed.open;
export const newsClose = () => { if (!feed.open) return false; feed.open = null; return true; };

export function ago(sec, lang) {
  const d = Math.max(0, Date.now() / 1000 - sec);
  const rtf = new Intl.RelativeTimeFormat(lang || 'pt', { numeric: 'auto', style: 'short' });
  if (d < 3600) return rtf.format(-Math.max(1, Math.round(d / 60)), 'minute');
  if (d < 86400) return rtf.format(-Math.round(d / 3600), 'hour');
  if (d < 86400 * 7) return rtf.format(-Math.round(d / 86400), 'day');
  return new Date(sec * 1000).toLocaleDateString(lang || 'pt', { day: '2-digit', month: 'short' });
}

// Texto com links clicáveis (o resto vai escapado).
export function linkify(text) {
  return esc(text).replace(/(https?:\/\/[^\s<]+[^\s<.,;:!?)\]'"])/g, (u) => `<a href="${u}" data-ext="${u}">${u.replace(/^https?:\/\/(www\.)?/, '').slice(0, 48)}</a>`).replace(/\n/g, '<br>');
}

const channelsOf = (courses) => courses.filter((c) => c.kind === 'news' && !c.hidden).slice(0, MAX_CHANNELS);

// Junta as páginas dos canais em ordem de data; peças de álbum sem texto não viram cards repetidos.
function merge(chs) {
  const all = feed.items.slice().sort((a, b) => b.date - a.date || b.id - a.id);
  const names = new Map(chs.map((c) => [c.id, c.title]));
  const seen = new Set();
  return all.filter((n) => {
    if (!names.has(n.courseId)) return false;
    if (n.group) { const k = n.courseId + ':' + n.group; if (seen.has(k) && !n.title) return false; seen.add(k); }
    return true;
  });
}

export function newsLoad({ api, courses, more = false, force = false, onChange }) {
  return loadPaged(feed, 'news', { chs: channelsOf(courses), page: (id, offsetId) => api.getFeedPage(id, { limit: PAGE, offsetId }), more, force, onChange, fresh: FRESH });
}

// Manchetes mais novas, para o Início (só o que já foi carregado).
export function newsTop(courses, n = 3) { return merge(channelsOf(courses)).slice(0, n); }

const canMore = (chs) => chs.some((c) => !feed.done[c.id]);

function photoBlock(n, t) {
  if (!n.hasPhoto) return '';
  const url = photos.get(n.courseId + ':' + n.id);
  return `<div class="nw-ph" data-cid="${esc(n.courseId)}" data-mid="${n.id}" data-tap="${esc(t('m.news.tapPhoto'))}">${url ? `<img src="${url}" alt="">` : '<span class="nw-ph-ic" aria-hidden="true"></span>'}</div>`;
}

function card(n, name, lang, t, seen) {
  return `<article class="nw-card${n.hasPhoto ? ' has-ph' : ''}${seen.has(n.courseId + ':' + n.id) ? ' read' : ''}" data-news="${esc(n.courseId)}:${n.id}" tabindex="0">
    ${photoBlock(n, t)}
    <div class="nw-tx">
      <div class="nw-meta"><b>${esc(name)}</b><span>${esc(ago(n.date, lang))}</span></div>
      <h3 class="nw-title">${esc(n.title || n.summary || t('m.news.noTitle'))}</h3>
      ${n.summary && n.title ? `<p class="nw-sum">${esc(n.summary)}</p>` : ''}
      ${n.host ? `<span class="nw-host">${esc(n.host)}</span>` : ''}
    </div>
  </article>`;
}

function sheet(n, name, lang, t) {
  const rest = n.links.filter((u) => !n.body.includes(u));
  return `<div class="nw-sheet" role="dialog" aria-modal="true" aria-label="${esc(n.title)}">
    <div class="nw-sheet-in">
      <header class="nw-sheet-top"><button class="nw-btn" id="nw-close" aria-label="${esc(t('m.news.close'))}"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M15 18l-6-6 6-6"/></svg></button><span class="nw-meta"><b>${esc(name)}</b><span>${esc(ago(n.date, lang))}</span></span></header>
      <div class="nw-sheet-body">
        ${photoBlock(n, t)}
        <h2 class="nw-h">${esc(n.title)}</h2>
        ${n.body ? `<div class="nw-body">${linkify(n.body)}</div>` : ''}
        ${rest.length ? `<div class="nw-links">${rest.map((u) => `<button class="m-btn secondary sm" data-ext="${esc(u)}">${esc(t('m.news.openLink'))} · ${esc(u.replace(/^https?:\/\/(www\.)?/, '').slice(0, 36))}</button>`).join('')}</div>` : ''}
      </div>
    </div>
  </div>`;
}

export function newsHtml({ courses, lang, t, topbar }) {
  const chs = channelsOf(courses);
  const names = new Map(chs.map((c) => [c.id, c.title]));
  const q = norm(feed.q).trim();
  const list = merge(chs).filter((n) => (!feed.filter || n.courseId === feed.filter) && (!q || norm(n.title + ' ' + n.body).includes(q)));
  const seen = readSet();
  const open = feed.open && feed.items.find((n) => n.courseId + ':' + n.id === feed.open);
  return `
    <div class="m-page nw-page">
      ${topbar}
      <div class="nw-head"><h1 class="m-title">${esc(t('m.news.title'))}</h1><button class="nw-btn" id="nw-refresh" aria-label="${esc(t('m.news.refresh'))}"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/></svg></button></div>
      ${chs.length ? `<div class="m-searchrow"><input id="nw-q" class="m-input" type="search" placeholder="${esc(t('m.news.search'))}" value="${esc(feed.q)}"></div>` : ''}
      ${chs.length > 1 ? `<div class="m-chips nw-chips"><button class="m-chip${feed.filter ? '' : ' on active'}" data-nwf="">${esc(t('m.news.all'))}</button>${chs.map((c) => `<button class="m-chip${feed.filter === c.id ? ' on active' : ''}" data-nwf="${esc(c.id)}">${esc(c.title)}</button>`).join('')}</div>` : ''}
      ${!chs.length ? `<div class="nw-empty">${esc(t('m.news.none'))}</div>` : ''}
      ${feed.loading && !list.length ? `<div class="nw-empty">${esc(t('m.news.loading'))}</div>` : ''}
      ${feed.error && !list.length ? `<div class="nw-empty">${esc(t('m.news.err'))}<br><span class="m-muted">${esc(feed.error)}</span><br><button class="m-chip" id="nw-retry">${esc(t('m.player.retry'))}</button></div>` : ''}
      ${chs.length && !feed.loading && !feed.error && !list.length ? `<div class="nw-empty">${esc(t('m.news.empty'))}</div>` : ''}
      <div class="nw-list">${list.map((n) => card(n, names.get(n.courseId) || '', lang, t, seen)).join('')}</div>
      ${list.length && canMore(chs) ? `<button class="m-btn secondary nw-more" id="nw-more" ${feed.more ? 'disabled' : ''}>${esc(feed.more ? t('m.login.connecting') : t('m.news.more'))}</button>` : ''}
    </div>
    ${open ? sheet(open, names.get(open.courseId) || '', lang, t) : ''}`;
}

// Olha primeiro o que já está guardado no aparelho (vale fora do Wi-Fi); a rede só com `net`.
// Devolve false quando não há cópia guardada e a rede não foi liberada.
async function loadPhoto(api, el, onDone, net) {
  const key = el.dataset.cid + ':' + el.dataset.mid;
  if (photos.has(key) || photoBusy.has(key)) return true;
  photoBusy.add(key);
  if (net) el.classList.add('busy');
  let got = true;
  try {
    const u = await mcImage('news', key, () => api.getFeedPhoto(el.dataset.cid, Number(el.dataset.mid)), net);
    if (u) { photos.set(key, u); onDone(key); } else got = false;
  } catch { el.classList.remove('busy'); el.classList.add('fail'); }
  photoBusy.delete(key);
  return got;
}

let io = null;
export function newsBind(root, { api, onChange, onOpen }) {
  const paint = (key) => {
    const [cid, mid] = [key.slice(0, key.lastIndexOf(':')), key.slice(key.lastIndexOf(':') + 1)];
    root.querySelectorAll('.nw-ph').forEach((el) => {
      if (el.dataset.cid === cid && el.dataset.mid === mid && !el.querySelector('img')) { el.innerHTML = `<img src="${photos.get(key)}" alt="">`; el.classList.remove('busy'); }
    });
  };
  if (io) io.disconnect();
  io = new IntersectionObserver((entries) => {
    entries.forEach(async (e) => {
      if (!e.isIntersecting) return;
      io.unobserve(e.target);
      if (!(await loadPhoto(api, e.target, paint, await onWifi()))) e.target.classList.add('tap'); // sem Wi-Fi e sem cópia: toque para carregar
    });
  }, { rootMargin: '200px' });
  root.querySelectorAll('.nw-ph').forEach((el) => {
    if (el.querySelector('img')) return;
    io.observe(el);
    el.addEventListener('click', (ev) => { if (el.classList.contains('tap')) { ev.stopPropagation(); el.classList.remove('tap'); loadPhoto(api, el, paint, true); } }, true);
  });
  root.querySelectorAll('[data-news]').forEach((el) => { el.onclick = () => { feed.open = el.dataset.news; markRead(feed.open); onOpen(); }; el.onkeydown = (e) => { if (e.key === 'Enter') el.click(); }; });
  root.querySelectorAll('[data-nwf]').forEach((el) => { el.onclick = () => { feed.filter = el.dataset.nwf; onChange(); }; });
  root.querySelectorAll('[data-ext]').forEach((el) => { el.onclick = (e) => { e.preventDefault(); e.stopPropagation(); window.open(el.dataset.ext, '_blank', 'noopener'); }; });
  const byId = (id, fn) => { const el = root.querySelector('#' + id); if (el) el.onclick = fn; };
  const qi = root.querySelector('#nw-q'); if (qi) qi.oninput = () => { feed.q = qi.value; onChange(); };
  byId('nw-close', () => { feed.open = null; onChange(); });
  byId('nw-more', () => onOpen('more'));
  byId('nw-refresh', () => onOpen('refresh'));
  byId('nw-retry', () => onOpen('refresh'));
}
