// Player de áudio (podcast, audiolivro, música). O <audio> fica fora da tela do app, então continua tocando ao trocar de aba.
// Usa o mesmo streaming do vídeo (Service Worker + Telegram em pedaços), retoma de onde parou e mostra os controles na tela de bloqueio.
const POS = 'lectern.auPos';
const SPEEDS = [1, 1.25, 1.5, 1.75, 2, 0.75];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const readPos = () => { try { return JSON.parse(localStorage.getItem(POS) || '{}'); } catch { return {}; } };
const keyOf = (n) => n.courseId + ':' + n.id;

import { Capacitor, registerPlugin } from '@capacitor/core';
// Serviço do Android que segura o app vivo com a tela apagada (só no celular).
const Keep = Capacitor.getPlatform() === 'android' ? registerPlugin('AudioKeep') : null;
const keepOn = () => { try { Keep && Keep.start({ title: (audioNow() || {}).title || '' }); } catch {} };
const keepOff = () => { try { Keep && Keep.stop(); } catch {} };

const au = new Audio();
au.preload = 'metadata';
const p = { base: '/sw-video', queue: [], i: -1, speed: Number(localStorage.getItem('lectern.auSpeed')) || 1, lang: 'pt', t: (k) => k, listeners: new Set() };
let bar = null;
let lastSave = 0;

export const audioNow = () => (p.i >= 0 ? p.queue[p.i] : null);
export const audioPlaying = () => !au.paused && !au.ended;
export const audioOnChange = (fn) => { p.listeners.add(fn); return () => p.listeners.delete(fn); };
const changed = () => { p.listeners.forEach((fn) => { try { fn(); } catch {} }); paint(); };

export function audioSetup({ base, lang, t }) { p.base = base || p.base; p.lang = lang || p.lang; if (t) p.t = t; paint(); }

const fmt = (s) => { s = Math.max(0, Math.floor(s || 0)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };
export const fmtDur = fmt;

function savePos(force) {
  const n = audioNow(); if (!n || !au.duration) return;
  const now = Date.now(); if (!force && now - lastSave < 4000) return; lastSave = now;
  const all = readPos(); const done = au.currentTime > au.duration - 8;
  if (done) delete all[keyOf(n)]; else all[keyOf(n)] = { p: Math.floor(au.currentTime), t: now };
  const ks = Object.keys(all); if (ks.length > 300) ks.sort((a, b) => all[a].t - all[b].t).slice(0, ks.length - 300).forEach((k) => delete all[k]);
  try { localStorage.setItem(POS, JSON.stringify(all)); } catch {}
}
export const audioSavedPos = (n) => (readPos()[keyOf(n)] || {}).p || 0;

function meta() {
  const n = audioNow();
  if (!n || !('mediaSession' in navigator)) return;
  try {
    navigator.mediaSession.metadata = new MediaMetadata({ title: n.title, artist: n.artist || n.channel || 'Lectern', album: n.channel || '' });
    const ms = navigator.mediaSession;
    ms.setActionHandler('play', () => au.play());
    ms.setActionHandler('pause', () => au.pause());
    ms.setActionHandler('seekbackward', () => audioSeek(-15));
    ms.setActionHandler('seekforward', () => audioSeek(30));
    ms.setActionHandler('previoustrack', p.i > 0 ? () => audioStep(-1) : null);
    ms.setActionHandler('nexttrack', p.i < p.queue.length - 1 ? () => audioStep(1) : null);
  } catch {}
}

// Toca a faixa `index` da fila (a fila é a lista que estava na tela).
export function audioPlay(queue, index, opts = {}) {
  if (opts.lang) p.lang = opts.lang;
  if (opts.t) p.t = opts.t;
  p.queue = queue; p.i = index;
  const n = audioNow(); if (!n) return;
  savePos(true);
  au.src = `${p.base}/tg/${encodeURIComponent(n.courseId)}/${n.id}`;
  au.playbackRate = p.speed;
  const from = audioSavedPos(n);
  au.onloadedmetadata = () => { if (from > 5 && from < au.duration - 8) au.currentTime = from; au.playbackRate = p.speed; };
  au.play().catch(() => {});
  meta(); changed();
}
export function audioToggle() { if (!audioNow()) return; if (au.paused) au.play().catch(() => {}); else au.pause(); }
export function audioPause() { if (!au.paused) au.pause(); }
export function audioSeek(d) { if (au.duration) au.currentTime = Math.min(au.duration, Math.max(0, au.currentTime + d)); }
export function audioStep(d) { const i = p.i + d; if (i >= 0 && i < p.queue.length) audioPlay(p.queue, i); }
export function audioSpeed() { p.speed = SPEEDS[(SPEEDS.indexOf(p.speed) + 1) % SPEEDS.length]; au.playbackRate = p.speed; try { localStorage.setItem('lectern.auSpeed', String(p.speed)); } catch {} paint(); }
export function audioClose() { savePos(true); au.pause(); au.removeAttribute('src'); au.load(); p.i = -1; try { navigator.mediaSession.metadata = null; } catch {} changed(); }

au.addEventListener('play', () => { keepOn(); changed(); });
au.addEventListener('pause', () => { savePos(true); if (!au.ended || p.i >= p.queue.length - 1) keepOff(); changed(); });
au.addEventListener('ended', () => { savePos(true); if (p.i < p.queue.length - 1) audioStep(1); else { keepOff(); changed(); } });
au.addEventListener('timeupdate', () => { savePos(false); tick(); });
au.addEventListener('error', () => { p.err = true; paint(); });
au.addEventListener('playing', () => { p.err = false; });

const ic = {
  play: '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>',
  pause: '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg>',
  back: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/></svg><b>15</b>',
  fwd: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-3-6.7"/><path d="M21 4v5h-5"/></svg><b>30</b>',
  x: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
};

function tick() {
  if (!bar) return;
  const f = bar.querySelector('.au-fill'), c = bar.querySelector('.au-cur');
  if (f && au.duration) f.style.width = (au.currentTime / au.duration * 100) + '%';
  if (c) c.textContent = fmt(au.currentTime) + ' / ' + fmt(au.duration);
}

function paint() {
  const n = audioNow();
  if (!n) { if (bar) { bar.remove(); bar = null; } document.body.classList.remove('au-on'); return; }
  if (!bar) { bar = document.createElement('div'); bar.id = 'au-mini'; bar.className = 'au-mini'; document.body.appendChild(bar); bar.addEventListener('click', onClick); }
  document.body.classList.add('au-on');
  const t = p.t;
  bar.innerHTML = `
    <div class="au-seek" data-au="seek"><div class="au-fill"></div></div>
    <div class="au-row">
      <div class="au-info"><b>${esc(n.title)}</b><small>${p.err ? esc(t('m.au.err')) : `<span class="au-cur"></span>${n.artist ? ' · ' + esc(n.artist) : n.channel ? ' · ' + esc(n.channel) : ''}`}</small></div>
      <button class="au-b" data-au="back" aria-label="-15 s">${ic.back}</button>
      <button class="au-b au-play" data-au="toggle" aria-label="${esc(t(au.paused ? 'm.au.play' : 'm.au.pause'))}">${au.paused ? ic.play : ic.pause}</button>
      <button class="au-b" data-au="fwd" aria-label="+30 s">${ic.fwd}</button>
      <button class="au-sp" data-au="speed" aria-label="${esc(t('m.au.speed'))}">${p.speed}×</button>
      <button class="au-b au-x" data-au="close" aria-label="${esc(t('m.news.close'))}">${ic.x}</button>
    </div>`;
  tick();
}

function onClick(e) {
  const el = e.target.closest('[data-au]'); if (!el) return;
  const a = el.dataset.au;
  if (a === 'toggle') audioToggle();
  else if (a === 'back') audioSeek(-15);
  else if (a === 'fwd') audioSeek(30);
  else if (a === 'speed') audioSpeed();
  else if (a === 'close') audioClose();
  else if (a === 'seek' && au.duration) { const r = el.getBoundingClientRect(); au.currentTime = au.duration * Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)); tick(); }
}

// ---- tela de faixas (aba Explorar > Áudio)
const FRESH = 5 * 60 * 1000;
const L = { items: [], cursors: {}, done: {}, loading: false, more: false, error: '', at: 0, key: '', filter: '', q: '' };
export const audioList = L;
const chsOf = (courses) => courses.filter((c) => c.kind === 'audio' && !c.hidden).slice(0, 6);
const visible = (chs) => { const names = new Map(chs.map((c) => [c.id, c.title])); return L.items.filter((n) => names.has(n.courseId) && (!L.filter || n.courseId === L.filter)).map((n) => ({ ...n, channel: names.get(n.courseId) })).sort((a, b) => b.date - a.date || b.id - a.id); };

export async function audioLoad({ api, courses, more = false, force = false, onChange }) {
  const chs = chsOf(courses);
  const key = chs.map((c) => c.id).join(',');
  if (!chs.length || L.loading || L.more) return;
  if (!more && !force && key === L.key && L.items.length && Date.now() - L.at < FRESH) return;
  if (L.key !== key) { L.items = []; L.cursors = {}; L.done = {}; L.key = key; L.filter = ''; }
  if (!more) { L.items = []; L.cursors = {}; L.done = {}; }
  L.loading = !more; L.more = more; L.error = '';
  onChange();
  let okAny = false, lastErr = '';
  await Promise.all(chs.map(async (c) => {
    if (more && L.done[c.id]) return;
    try {
      const r = await api.getAudioPage(c.id, { limit: 40, offsetId: more ? L.cursors[c.id] || 0 : 0 });
      okAny = true; L.cursors[c.id] = r.nextOffset; L.done[c.id] = !!r.done;
      const have = new Set(L.items.map(keyOf));
      for (const n of r.items) if (!have.has(keyOf(n))) L.items.push(n);
    } catch (e) { lastErr = String((e && e.message) || e); }
  }));
  L.loading = false; L.more = false; L.at = Date.now();
  if (!okAny) L.error = lastErr || 'erro';
  onChange();
}

export function audioHtml({ courses, t, topbar }) {
  const chs = chsOf(courses);
  const list = visible(chs);
  const now = audioNow();
  const more = list.length && chs.some((c) => !L.done[c.id]);
  return `
    <div class="m-page au-page">
      ${topbar}
      <div class="nw-head"><h1 class="m-title">${esc(t('m.au.title'))}</h1><button class="nw-btn" id="au-refresh" aria-label="${esc(t('m.news.refresh'))}"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/></svg></button></div>
      ${chs.length > 1 ? `<div class="m-chips nw-chips"><button class="m-chip${L.filter ? '' : ' on active'}" data-auf="">${esc(t('m.news.all'))}</button>${chs.map((c) => `<button class="m-chip${L.filter === c.id ? ' on active' : ''}" data-auf="${esc(c.id)}">${esc(c.title)}</button>`).join('')}</div>` : ''}
      ${L.loading && !list.length ? `<div class="nw-empty">${esc(t('m.news.loading'))}</div>` : ''}
      ${L.error && !list.length ? `<div class="nw-empty">${esc(t('m.news.err'))}<br><span class="m-muted">${esc(L.error)}</span><br><button class="m-chip" id="au-retry">${esc(t('m.player.retry'))}</button></div>` : ''}
      ${!L.loading && !L.error && !list.length ? `<div class="nw-empty">${esc(t('m.au.empty'))}</div>` : ''}
      <div class="au-list">${list.map((n, i) => {
        const on = now && keyOf(now) === keyOf(n);
        const saved = audioSavedPos(n);
        return `<button class="au-row-item${on ? ' on' : ''}" data-aui="${i}">
          <span class="au-ico">${on && audioPlaying() ? ic.pause : ic.play}</span>
          <span class="au-tx"><b>${esc(n.title)}</b><small>${esc([n.artist || n.channel, n.duration ? fmt(n.duration) : '', saved > 5 ? t('m.au.resume', { t: fmt(saved) }) : ''].filter(Boolean).join(' · '))}</small></span>
        </button>`;
      }).join('')}</div>
      ${more ? `<button class="m-btn secondary nw-more" id="au-more" ${L.more ? 'disabled' : ''}>${esc(L.more ? t('m.login.connecting') : t('m.news.more'))}</button>` : ''}
    </div>`;
}

export function audioBind(root, { courses, t, lang, onChange, onAction }) {
  const chs = chsOf(courses);
  const list = visible(chs);
  const byId = (id, fn) => { const el = root.querySelector('#' + id); if (el) el.onclick = fn; };
  byId('au-more', () => onAction('more'));
  byId('au-refresh', () => onAction('refresh'));
  byId('au-retry', () => onAction('refresh'));
  root.querySelectorAll('[data-auf]').forEach((el) => { el.onclick = () => { L.filter = el.dataset.auf; onChange(); }; });
  root.querySelectorAll('[data-aui]').forEach((el) => {
    el.onclick = () => {
      const i = Number(el.dataset.aui);
      const n = list[i], now = audioNow();
      if (now && n && keyOf(now) === keyOf(n)) audioToggle(); else audioPlay(list, i, { lang, t });
    };
  });
}
