// Galeria de fotos: junta as fotos dos canais marcados como "Fotos" numa grade, com visualizador em tela cheia.
// Miniaturas (~20-60 KB) só carregam sozinhas no Wi-Fi e só as que aparecem na tela; fora do Wi-Fi há um aviso com "carregar mesmo assim".
import { onWifi } from './comic-cover.js';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { icons } from './icons.js';

const Photo = Capacitor.getPlatform() === 'android' ? registerPlugin('Photo') : null;
const zoom = { key: '', s: 1, x: 0, y: 0 }; // zoom/posição da foto aberta (pinça e arrastar)
const toB64 = async (url) => {
  const b = new Uint8Array(await (await fetch(url)).arrayBuffer());
  let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
  return btoa(s);
};

const PAGE = 48;
const MAX_CHANNELS = 6;
const FRESH = 5 * 60 * 1000;
const MAX_BIG = 10; // fotos grandes mantidas em memória

const g = { items: [], cursors: {}, done: {}, loading: false, more: false, error: '', at: 0, key: '', filter: '', view: -1, allowData: false };
const thumbs = new Map(); // "canal:id" -> blob URL (miniatura)
const bigs = new Map(); // "canal:id" -> blob URL (tamanho grande), do mais antigo ao mais novo
const busy = new Set();
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const keyOf = (n) => n.courseId + ':' + n.id;
const toUrl = (buf) => URL.createObjectURL(new Blob([buf instanceof Uint8Array ? buf : new Uint8Array(buf)], { type: 'image/jpeg' }));

export const photosState = g;
export const photosViewerOpen = () => g.view >= 0;
export const photosViewerClose = () => { if (g.view < 0) return false; g.view = -1; return true; };

const channelsOf = (courses) => courses.filter((c) => c.kind === 'photos' && !c.hidden).slice(0, MAX_CHANNELS);
const listOf = (chs) => {
  const ids = new Set(chs.map((c) => c.id));
  return g.items.filter((n) => ids.has(n.courseId) && (!g.filter || n.courseId === g.filter)).sort((a, b) => b.date - a.date || b.id - a.id);
};

export async function photosLoad({ api, courses, more = false, force = false, onChange }) {
  const chs = channelsOf(courses);
  const key = chs.map((c) => c.id).join(',');
  if (!chs.length || g.loading || g.more) return;
  if (!more && !force && key === g.key && g.items.length && Date.now() - g.at < FRESH) return;
  if (g.key !== key) { g.items = []; g.cursors = {}; g.done = {}; g.key = key; g.filter = ''; }
  if (!more) { g.items = []; g.cursors = {}; g.done = {}; }
  g.loading = !more; g.more = more; g.error = '';
  onChange();
  let okAny = false, lastErr = '';
  await Promise.all(chs.map(async (c) => {
    if (more && g.done[c.id]) return;
    try {
      const r = await api.getPhotosPage(c.id, { limit: PAGE, offsetId: more ? g.cursors[c.id] || 0 : 0 });
      okAny = true;
      g.cursors[c.id] = r.nextOffset;
      g.done[c.id] = !!r.done;
      const have = new Set(g.items.map(keyOf));
      for (const n of r.items) if (!have.has(keyOf(n))) g.items.push(n);
    } catch (e) { lastErr = String((e && e.message) || e); }
  }));
  g.loading = false; g.more = false; g.at = Date.now();
  if (!okAny) g.error = lastErr || 'erro';
  onChange();
}

export function photosHtml({ courses, t, topbar }) {
  const chs = channelsOf(courses);
  const list = listOf(chs);
  const more = list.length && chs.some((c) => !g.done[c.id]);
  return `
    <div class="m-page ph-page">
      ${topbar}
      <div class="nw-head"><h1 class="m-title">${esc(t('m.ph.title'))}</h1><button class="nw-btn" id="ph-refresh" aria-label="${esc(t('m.news.refresh'))}"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/></svg></button></div>
      ${chs.length > 1 ? `<div class="m-chips nw-chips"><button class="m-chip${g.filter ? '' : ' on active'}" data-phf="">${esc(t('m.news.all'))}</button>${chs.map((c) => `<button class="m-chip${g.filter === c.id ? ' on active' : ''}" data-phf="${esc(c.id)}">${esc(c.title)}</button>`).join('')}</div>` : ''}
      <div class="ph-wifi" id="ph-wifi" hidden><span>${esc(t('m.ph.wifi'))}</span><button class="m-chip" id="ph-allow">${esc(t('m.ph.allow'))}</button></div>
      ${g.loading && !list.length ? `<div class="nw-empty">${esc(t('m.news.loading'))}</div>` : ''}
      ${g.error && !list.length ? `<div class="nw-empty">${esc(t('m.news.err'))}<br><span class="m-muted">${esc(g.error)}</span><br><button class="m-chip" id="ph-retry">${esc(t('m.player.retry'))}</button></div>` : ''}
      ${!g.loading && !g.error && !list.length ? `<div class="nw-empty">${esc(t('m.ph.empty'))}</div>` : ''}
      <div class="ph-grid">${list.map((n, i) => `<button class="ph-cell" data-phi="${i}" data-cid="${esc(n.courseId)}" data-mid="${n.id}" aria-label="${esc(n.caption || t('m.ph.photo'))}">${thumbs.has(keyOf(n)) ? `<img src="${thumbs.get(keyOf(n))}" alt="">` : ''}</button>`).join('')}</div>
      ${more ? `<button class="m-btn secondary nw-more" id="ph-more" ${g.more ? 'disabled' : ''}>${esc(g.more ? t('m.login.connecting') : t('m.news.more'))}</button>` : ''}
    </div>
    ${g.view >= 0 && list[g.view] ? viewer(list, t) : ''}`;
}

function viewer(list, t) {
  const n = list[g.view];
  const u = bigs.get(keyOf(n)) || thumbs.get(keyOf(n));
  return `<div class="pv" role="dialog" aria-modal="true" aria-label="${esc(t('m.ph.photo'))}">
    <div class="pv-top"><button class="pv-btn" id="pv-close" aria-label="${esc(t('m.news.close'))}"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M15 18l-6-6 6-6"/></svg></button><span class="pv-count">${g.view + 1} / ${list.length}</span><span class="pv-sp"></span>${Photo && bigs.has(keyOf(n)) ? `<button class="pv-btn" id="pv-save" aria-label="${esc(t('m.ph.save'))}">${icons.download ? icons.download() : ''}</button><button class="pv-btn" id="pv-share" aria-label="${esc(t('m.ph.share'))}"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 10.5l6.8-4M8.6 13.5l6.8 4"/></svg></button>` : ''}</div>
    <div class="pv-stage" id="pv-stage">${u ? `<img class="pv-img${bigs.has(keyOf(n)) ? '' : ' soft'}" src="${u}" alt="">` : ''}${bigs.has(keyOf(n)) ? '' : '<span class="pv-spin"></span>'}</div>
    ${g.view > 0 ? '<button class="pv-nav prev" id="pv-prev" aria-label="‹">‹</button>' : ''}${g.view < list.length - 1 ? '<button class="pv-nav next" id="pv-next" aria-label="›">›</button>' : ''}
    ${n.caption ? `<div class="pv-cap">${esc(n.caption)}</div>` : ''}
  </div>`;
}

async function loadThumb(api, el, onDone) {
  const key = el.dataset.cid + ':' + el.dataset.mid;
  if (thumbs.has(key) || busy.has(key)) return;
  busy.add(key);
  try {
    const buf = await api.getPhotoBytes(el.dataset.cid, Number(el.dataset.mid), false);
    thumbs.set(key, toUrl(buf));
    if (!el.querySelector('img')) el.innerHTML = `<img src="${thumbs.get(key)}" alt="">`;
    onDone && onDone(key);
  } catch { el.classList.add('fail'); }
  busy.delete(key);
}

async function loadBig(api, n, onDone) {
  const key = keyOf(n);
  if (bigs.has(key) || busy.has('L' + key)) return;
  busy.add('L' + key);
  try {
    const buf = await api.getPhotoBytes(n.courseId, n.id, true);
    bigs.set(key, toUrl(buf));
    while (bigs.size > MAX_BIG) { const [k, u] = bigs.entries().next().value; bigs.delete(k); URL.revokeObjectURL(u); }
    onDone && onDone(key);
  } catch { /* fica a miniatura */ }
  busy.delete('L' + key);
}

let io = null;
export function photosBind(root, { api, courses, onChange, onAction }) {
  const chs = channelsOf(courses);
  const list = listOf(chs);
  if (io) io.disconnect();
  const wifiBox = root.querySelector('#ph-wifi');
  io = new IntersectionObserver((entries) => {
    entries.forEach(async (e) => {
      if (!e.isIntersecting) return;
      io.unobserve(e.target);
      if (g.allowData || (await onWifi())) loadThumb(api, e.target);
      else { if (wifiBox) wifiBox.hidden = false; e.target.dataset.wait = '1'; }
    });
  }, { rootMargin: '300px' });
  root.querySelectorAll('.ph-cell').forEach((el) => { if (!el.querySelector('img')) io.observe(el); });
  const byId = (id, fn) => { const el = root.querySelector('#' + id); if (el) el.onclick = fn; };
  byId('ph-allow', () => { g.allowData = true; if (wifiBox) wifiBox.hidden = true; root.querySelectorAll('.ph-cell[data-wait]').forEach((el) => { delete el.dataset.wait; loadThumb(api, el); }); });
  byId('ph-more', () => onAction('more'));
  byId('ph-refresh', () => onAction('refresh'));
  byId('ph-retry', () => onAction('refresh'));
  root.querySelectorAll('[data-phf]').forEach((el) => { el.onclick = () => { g.filter = el.dataset.phf; onChange(); }; });
  root.querySelectorAll('.ph-cell').forEach((el) => { el.onclick = () => { g.view = Number(el.dataset.phi); onChange(); }; });
  if (g.view < 0 || !list[g.view]) return;
  // visualizador
  const go = (d) => { const i = g.view + d; if (i < 0 || i >= list.length) return; g.view = i; onChange(); };
  byId('pv-close', () => { g.view = -1; onChange(); });
  byId('pv-prev', () => go(-1));
  byId('pv-next', () => go(1));
  const stage = root.querySelector('#pv-stage');
  if (stage) {
    const k = keyOf(list[g.view]);
    if (zoom.key !== k) { zoom.key = k; zoom.s = 1; zoom.x = 0; zoom.y = 0; }
    const im = () => stage.querySelector('img');
    const apply = (anim) => { const e = im(); if (!e) return; e.style.transition = anim ? 'transform .2s ease' : 'none'; e.style.transform = zoom.s === 1 && !zoom.x && !zoom.y ? '' : `translate(${zoom.x}px,${zoom.y}px) scale(${zoom.s})`; };
    apply(false);
    const dist = (a, b) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
    const clampPan = () => { const m = (zoom.s - 1) * 220; zoom.x = Math.max(-m * 1.6, Math.min(m * 1.6, zoom.x)); zoom.y = Math.max(-m * 2.2, Math.min(m * 2.2, zoom.y)); if (zoom.s === 1) { zoom.x = 0; zoom.y = 0; } };
    let x0 = null, y0 = 0, d0 = 0, s0 = 1, px = 0, py = 0, mode = '', lastTap = 0;
    stage.ontouchstart = (e) => {
      if (e.touches.length === 2) { mode = 'pinch'; d0 = dist(e.touches[0], e.touches[1]); s0 = zoom.s; x0 = null; return; }
      if (e.touches.length === 1) { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; px = zoom.x; py = zoom.y; mode = zoom.s > 1 ? 'pan' : 'swipe'; }
    };
    stage.ontouchmove = (e) => {
      if (mode === 'pinch' && e.touches.length === 2 && d0) { zoom.s = Math.min(5, Math.max(1, s0 * dist(e.touches[0], e.touches[1]) / d0)); clampPan(); apply(false); e.preventDefault(); }
      else if (mode === 'pan' && e.touches.length === 1 && x0 != null) { zoom.x = px + e.touches[0].clientX - x0; zoom.y = py + e.touches[0].clientY - y0; clampPan(); apply(false); e.preventDefault(); }
    };
    stage.ontouchend = (e) => {
      if (mode === 'pinch') { if (e.touches.length === 0) mode = ''; if (zoom.s < 1.05) { zoom.s = 1; zoom.x = 0; zoom.y = 0; apply(true); } return; }
      if (x0 == null) return;
      const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0; x0 = null;
      if (mode === 'pan') { if (Math.abs(dx) < 8 && Math.abs(dy) < 8 && Date.now() - lastTap < 300) { zoom.s = 1; zoom.x = 0; zoom.y = 0; apply(true); } lastTap = Date.now(); return; }
      if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? 1 : -1);
      else if (dy > 120 && Math.abs(dy) > Math.abs(dx) * 1.5) { g.view = -1; onChange(); }
      else if (Math.abs(dx) < 10 && Math.abs(dy) < 10) { if (Date.now() - lastTap < 300) { zoom.s = 2.5; apply(true); lastTap = 0; } else lastTap = Date.now(); }
    };
    stage.onclick = null;
    const out = async (fn, okKey) => {
      const u = bigs.get(k); if (!u || !Photo) return;
      try { await Photo[fn]({ data: await toB64(u), name: `lectern-${k.replace(/[^A-Za-z0-9]/g, '')}.jpg` }); if (okKey) onAction('toast:' + okKey); } catch (e) { onAction('toast:!' + String((e && e.message) || e).slice(0, 80)); }
    };
    byId('pv-save', () => out('save', 'm.ph.saved'));
    byId('pv-share', () => out('share', ''));
  }
  const cur = list[g.view];
  loadBig(api, cur, (k) => { if (g.view >= 0 && list[g.view] && keyOf(list[g.view]) === k) onChange(); });
  [list[g.view + 1], list[g.view - 1]].filter(Boolean).forEach((n) => loadBig(api, n));
}
