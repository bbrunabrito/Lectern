'use strict';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const FAV_SVG = '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M12 21s-7.5-4.6-9.6-9.3C.9 8.3 3 5 6.3 5c2 0 3.4 1 4.2 2.3h3C14.3 6 15.7 5 17.7 5 21 5 23.1 8.3 21.6 11.7 19.5 16.4 12 21 12 21z"/></svg>';
const favBtn = (key) => `<span class="fav${state.favs[key] ? ' on' : ''}" role="button" data-fav="${esc(key)}">${FAV_SVG}</span>`;
document.addEventListener('click', (e) => {
  const b = e.target.closest && e.target.closest('[data-fav]');
  if (!b) return;
  e.preventDefault(); e.stopPropagation();
  const key = b.dataset.fav, on = !state.favs[key];
  if (on) state.favs[key] = 1; else delete state.favs[key];
  api.setFavorite(key, on);
  document.querySelectorAll(`[data-fav="${CSS.escape(key)}"]`).forEach((x) => x.classList.toggle('on', on));
}, true);
const enc = encodeURIComponent;
// Images that fail to load (no avatar/thumbnail) are removed; inline handlers are blocked by the CSP.
document.addEventListener('error', (e) => { if (e.target && e.target.tagName === 'IMG') e.target.remove(); }, true);

const state = {
  base: '', settings: {}, courses: [], progress: {}, dismissed: {}, last: null, me: null, drive: null,
  query: '', tab: 'all', favs: {},
  view: null, // {type:'home'|'courses'|'progress'} | {type:'course', ...} | {type:'drive', ...}
};

// ---------- i18n (strings live in i18n.js)
let LANG = 'en';
const t = (key, vars) => translate(LANG, key, vars);

// App theme: kept on this computer only (light, dark or following the system).
const themeMq = window.matchMedia('(prefers-color-scheme: light)');
const getTheme = () => localStorage.getItem('lectern-theme') || 'dark';
function applyTheme() {
  const th = getTheme();
  document.documentElement.dataset.theme = th === 'system' ? (themeMq.matches ? 'light' : 'dark') : th;
}
themeMq.addEventListener('change', applyTheme);
applyTheme();
const EMAIL_RE = /^\S+@\S+\.\S+$/;
const EYE_SVG = '<svg viewBox="0 0 24 24"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
const eyeBtn = (id) => `<button type="button" class="eye" data-eye="${id}" title="${esc(t('acc.showPw'))}">${EYE_SVG}</button>`;
document.addEventListener('click', (e) => {
  const b = e.target.closest && e.target.closest('[data-eye]');
  if (!b) return;
  e.preventDefault();
  const i = document.getElementById(b.dataset.eye);
  i.type = i.type === 'password' ? 'text' : 'password';
  i.focus();
});

// Fills every element marked with data-i18n* in the static HTML.
function applyStatic() {
  document.documentElement.lang = LANG;
  $$('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
  $$('[data-i18n-ph]').forEach((el) => { el.placeholder = t(el.dataset.i18nPh); });
  $$('[data-i18n-title]').forEach((el) => { el.title = t(el.dataset.i18nTitle); if (el.tagName === 'BUTTON' && !el.textContent.trim()) el.setAttribute('aria-label', el.title); });
  $$('[data-i18n-html]').forEach((el) => {
    el.innerHTML = t(el.dataset.i18nHtml, { link: '<a href="#" data-ext="https://my.telegram.org/apps">my.telegram.org/apps</a>' });
  });
  bindExternalLinks(document);
  $$('.lang-select').forEach((s) => {
    s.innerHTML = Object.entries(LANGS).map(([k, name]) => `<option value="${k}">${name}</option>`).join('');
    s.value = LANG;
  });
  const ts = $('#themeSel');
  if (ts) { ts.innerHTML = ['light', 'dark', 'system'].map((k) => `<option value="${k}">${esc(t('theme.' + k))}</option>`).join(''); ts.value = getTheme(); }
  if (state.me) $('#meName').textContent = (state.me.name || '').split(' ')[0] || t('menu.account');
}

async function setLang(lang) {
  LANG = lang;
  state.settings = await api.setSettings({ lang });
  applyStatic();
  // Redraw whatever is on screen in the new language.
  const v = state.view;
  if (!v) return;
  if (v.type === 'course') {
    renderChrome();
    // The page is rebuilt; the lesson resumes from the saved position.
    const cur = v.current; const wasPlaying = !!(video && !video.paused);
    saveNow();
    v.modules = modulesOf(v.lessons);
    renderCourse(); if (cur != null) playLesson(cur, wasPlaying);
  } else if (v.type === 'drive') { renderChrome(); renderDrive(); renderDriveList(); }
  else renderPage();
  renderPromo();
}
document.addEventListener('change', (e) => {
  if (e.target.classList.contains('lang-select')) setLang(e.target.value);
  if (e.target.id === 'themeSel') { localStorage.setItem('lectern-theme', e.target.value); applyTheme(); }
});

function bindExternalLinks(root) {
  $$('[data-ext]', root).forEach((a) => a.onclick = (e) => { e.preventDefault(); api.openExternal(a.dataset.ext); });
}

// ---------- icons
const I = {
  chevR: '<svg viewBox="0 0 24 24"><path d="m9 6 6 6-6 6"/></svg>',
  chevD: '<svg class="chev" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg>',
  arrow: '<svg viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
  play: '<svg viewBox="0 0 24 24"><path class="play" d="M8 5.5v13l11-6.5z"/></svg>',
  check: '<svg viewBox="0 0 24 24" style="stroke-width:3"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
  dot: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="5" style="fill:currentColor;stroke:none"/></svg>',
  lock: '<svg viewBox="0 0 24 24" style="stroke-width:2.4"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
  prev: '<svg viewBox="0 0 24 24"><path d="M18 6 9 12l9 6zM6 6v12"/></svg>',
  pip: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2"/><rect x="12" y="12" width="7" height="5" rx="1"/></svg>',
  cast: '<svg viewBox="0 0 24 24"><path d="M3 8V6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-6"/><path d="M3 12a8 8 0 0 1 8 8M3 16a4 4 0 0 1 4 4"/><path d="M3 20h.01"/></svg>',
  next: '<svg viewBox="0 0 24 24"><path d="m6 6 9 6-9 6zM18 6v12"/></svg>',
  close: '<svg viewBox="0 0 24 24" style="stroke-width:2.2"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  folder: '<svg viewBox="0 0 24 24" style="width:44px;height:44px;stroke-width:1.4"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>',
};
const BAR_COLORS = ['var(--ok)', 'var(--purple)', 'var(--accent)', 'var(--orange)'];

// ---------- helpers
// Redraws a page touching only what changed. Rebuilding everything on each background event made
// images reload and entrance animations restart, so the page kept flashing.
function paint(el, page, html) {
  if (el._page !== page || !el.firstChild || el._first !== el.firstChild) el.innerHTML = html; // another page was here
  else {
    const tpl = document.createElement('template');
    tpl.innerHTML = html;
    syncChildren(el, tpl.content);
  }
  el._page = page; el._first = el.firstChild;
}
const nodeKey = (n) => (n.nodeType === 1 && n.dataset && n.dataset.id) || '';
const sameKind = (a, b) => a.nodeType === b.nodeType && a.nodeName === b.nodeName && (a.nodeType !== 1 || (a.classList[0] || '') === (b.classList[0] || ''));
function syncChildren(old, next) {
  const keyed = new Map();
  for (const k of old.children) if (nodeKey(k)) keyed.set(nodeKey(k), k);
  let cur = old.firstChild;
  for (const n of [...next.childNodes]) {
    const key = nodeKey(n);
    let m = null;
    if (key) { m = keyed.get(key) || null; keyed.delete(key); }
    else for (m = cur; m && (nodeKey(m) || !sameKind(m, n)); m = m.nextSibling);
    if (!m || !sameKind(m, n)) { old.insertBefore(n, cur); continue; }
    if (m === cur) cur = cur.nextSibling; else old.insertBefore(m, cur);
    if (m.nodeType !== 1) { if (m.nodeValue !== n.nodeValue) m.nodeValue = n.nodeValue; continue; }
    for (const a of [...m.attributes]) if (!n.hasAttribute(a.name)) m.removeAttribute(a.name);
    for (const a of n.attributes) if (m.getAttribute(a.name) !== a.value) m.setAttribute(a.name, a.value);
    syncChildren(m, n);
  }
  while (cur) { const x = cur.nextSibling; cur.remove(); cur = x; }
}
function toast(msg, ms = 3500) {
  const el = $('#toast'); el.textContent = msg; el.classList.remove('hidden');
  clearTimeout(toast._t); toast._t = setTimeout(() => el.classList.add('hidden'), ms);
}
function fmtDur(s) {
  s = Math.round(s || 0); if (!s) return '';
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  return h ? `${h}h${String(m).padStart(2, '0')}` : `${m}:${String(x).padStart(2, '0')}`;
}
function fmtTotal(s) {
  if (!s) return '';
  const h = Math.floor(s / 3600), m = Math.round((s % 3600) / 60);
  return h ? `${h}h${m ? ' ' + m + 'min' : ''}` : `${m}min`;
}
function fmtSize(b) {
  if (!b) return '';
  if (b >= 1073741824) return (b / 1073741824).toFixed(1) + ' GB';
  if (b >= 1048576) return (b / 1048576).toFixed(b >= 104857600 ? 0 : 1) + ' MB';
  return Math.max(1, Math.round(b / 1024)) + ' KB';
}
function fmtDay(ts) { return ts ? new Date(ts).toLocaleDateString(LANG, { day: '2-digit', month: 'short' }).replace('.', '') : ''; }
function colorFor(str) {
  let h = 0; for (const c of String(str)) h = (h * 31 + c.charCodeAt(0)) % 360;
  return `linear-gradient(135deg, hsl(${h} 60% 34%), hsl(${(h + 40) % 360} 65% 22%))`;
}
function initials(s) { return (String(s).trim()[0] || '?').toUpperCase(); }
function show(id) {
  $$('#screen-setup,#screen-login,#screen-main').forEach((e) => e.classList.toggle('hidden', e.id !== id));
  $('#authLang').classList.toggle('hidden', id === 'screen-main');
}

// Cleaner titles: no "By @channel", mentions or trailing emojis; course names without tags like "#A001".
function nice(s0) {
  const s = String(s0 || '')
    .replace(/\s+[-–—|]\s+[^-–—|]*@[\w.]+[^-–—|]*$/, '') // "… - Catalog on Telegram @channel"
    .replace(/\s*[-–—|·:]*\s*\bby\s+@\S+.*$/i, '')
    .replace(/(^|\s)@[\w.]+/g, ' ')
    .replace(/[\s\p{Extended_Pictographic}️‍]+$/u, '')
    .replace(/\s{2,}/g, ' ').trim();
  return s || String(s0 || '');
}
function courseTitle(c) { return nice(String(c.title || '').replace(/^(?:#+\s*[\p{L}\p{N}]{0,5}\s+)+/u, '')) || c.title; }
function coverImg(c, size = 'A') { return c.source === 'drive' ? '' : `<img alt="" loading="lazy" src="${state.base}/${size}/${enc(c.id)}">`; }

// progress of a course
function courseProgress(c) {
  const p = state.progress[c.id] || {};
  const vals = Object.values(p);
  const done = vals.filter((x) => x.done).length;
  const total = c.count || 0;
  const lastAt = vals.reduce((m, x) => Math.max(m, x.updated || 0), 0);
  const hidden = (state.dismissed[c.id] || 0) >= lastAt; // removed from "In progress" and not watched since
  return { done, total, pct: total ? Math.min(100, Math.round((done / total) * 100)) : 0, started: vals.length > 0 && !hidden, lastAt };
}

// Groups lessons into modules (index sections / Drive subfolders), in order of appearance.
function modulesOf(lessons) {
  const map = new Map();
  for (const l of lessons) {
    // Drive course packs have a category (e.g. "Courses") above the module.
    const key = (l.cat ? l.cat + ' › ' : '') + (l.section || '');
    if (!map.has(key)) map.set(key, { key, section: l.section || '', cat: l.cat || '', lessons: [] });
    map.get(key).lessons.push(l);
  }
  const mods = [...map.values()];
  const named = mods.filter((m) => m.section).length;
  mods.forEach((m, i) => {
    const mm = /^\s*(?:m[óo]dul[eo]\s*)?(\d{1,3})(?!\d)(?![.,]\d)\s*[-–—.|｜:)]*\s*(.*)$/i.exec(m.section);
    m.num = mm ? String(Number(mm[1])) : String(i + 1);
    m.title = m.section ? nice(mm && mm[2] ? mm[2] : m.section) : (named ? t('mod.other') : t('mod.lessons'));
    m.duration = m.lessons.reduce((s, l) => s + (l.duration || 0), 0);
  });
  return mods;
}

// ---------- Telegram sign-in flow
async function boot() {
  const st = await api.state();
  state.base = st.base; state.settings = st.settings;
  try { state.favs = (await api.getFavorites()) || {}; } catch {}
  LANG = st.settings.lang || 'en';
  applyStatic();
  $('#optGroups').checked = !!st.settings.includeGroups;
  if (!st.hasCredentials) return show('screen-setup');
  const ok = await api.init();
  if (ok) return enterApp();
  startLogin();
}

function startLogin() {
  show('screen-login');
  if (!$('#phone').value) $('#phone').value = localStorage.getItem('lectern-phone') || ''; // remembered on this computer only
  paneLogin('loginPhone');
  if (!$('#phone').value) api.getPhone().then((p) => { if (p && !$('#phone').value) $('#phone').value = p; }).catch(() => {}); // vindo da conta Lectern
  api.login();
}
function paneLogin(id) {
  ['loginPhone', 'loginCode', 'loginPassword', 'loginWait'].forEach((p) => $('#' + p).classList.toggle('hidden', p !== id));
  const inp = $('#' + id + ' input'); if (inp) setTimeout(() => inp.focus(), 50);
}

api.onEvent((ev) => {
  if (ev.type === 'login-ask') {
    if (ev.kind === 'phone') paneLogin('loginPhone');
    if (ev.kind === 'code') paneLogin('loginCode');
    if (ev.kind === 'password') { $('#pwHint').textContent = ev.hint ? t('login.hint', { hint: ev.hint }) : ''; paneLogin('loginPassword'); }
  } else if (ev.type === 'login-error') {
    $('#loginErr').textContent = loginError(ev.message);
  } else if (ev.type === 'login-failed') {
    $('#loginErr').textContent = loginError(ev.message); paneLogin('loginPhone'); api.login();
  } else if (ev.type === 'login-done') {
    enterApp();
  } else if (ev.type === 'course-index') {
    const c = state.courses.find((x) => x.id === ev.id);
    if (c && ev.ok != null) {
      const auto = !c.kind || (c.kind === 'course' && c.hasIndex);
      c.hasIndex = ev.ok;
      if (auto) { c.index = ev.ok; c.kind = ev.ok ? 'course' : null; } // a type picked by hand wins
    }
    state.scan = ev.pending > 0 ? { done: ev.done, total: ev.total } : null;
    renderSoon();
  } else if (ev.type === 'drive-disconnected') {
    toast(t('drive.expired'), 8000);
  } else if (ev.type === 'course-count') {
    const c = state.courses.find((x) => x.id === ev.id);
    if (c && c.count !== ev.count) { c.count = ev.count; renderSoon(); }
  } else if (ev.type === 'drive-progress') {
    // Reading Drive folders: show how many folders/videos were found so far.
    const el = $('#loadNote');
    if (el && state.view && state.view.type === 'course' && state.view.course.id === ev.courseId) {
      el.innerHTML = '<span class="spinner"></span>' + esc(t('drive.readingN', { folders: ev.folders, videos: ev.videos }));
    }
  } else if (ev.type === 'course-updated') {
    const c = state.courses.find((x) => x.id === ev.courseId); if (c) c.count = ev.count;
    if (state.view && state.view.type === 'course' && state.view.course.id === ev.courseId) refreshLessonsQuiet();
  } else if (ev.type === 'download-progress') {
    toast(t('toast.downloading', { p: Math.round(ev.pct * 100) }), 1500);
  }
});

// Batches background events into at most one redraw per second.
function renderSoon() {
  if (renderSoon._t) return;
  renderSoon._t = setTimeout(() => {
    renderSoon._t = null;
    if (state.view && ['home', 'courses', 'progress', 'library', ...SHELVES].includes(state.view.type)) renderPage();
    else renderRail();
  }, 1000);
}

function loginError(m) {
  m = String(m || '');
  if (/PHONE_NUMBER_INVALID/.test(m)) return t('err.phoneInvalid');
  if (/PHONE_CODE_INVALID/.test(m)) return t('err.codeInvalid');
  if (/PHONE_CODE_EXPIRED/.test(m)) return t('err.codeExpired');
  if (/PASSWORD_HASH_INVALID/.test(m)) return t('err.password');
  if (/API_ID_INVALID/.test(m)) return t('err.apiId');
  if (/FLOOD/.test(m)) return t('err.flood');
  return m;
}

$('#btnSaveCreds').onclick = async () => {
  $('#setupErr').textContent = '';
  try {
    await api.saveCredentials($('#apiId').value, $('#apiHash').value);
    await api.init();
    startLogin();
  } catch (e) { $('#setupErr').textContent = e.message; }
};
$('#btnResetCreds').onclick = () => show('screen-setup');
$$('[data-submit]').forEach((b) => b.onclick = () => {
  const kind = b.dataset.submit;
  const el = $(kind === 'phone' ? '#phone' : kind === 'code' ? '#code' : '#password');
  $('#loginErr').textContent = '';
  api.submit(kind, el.value.trim());
  if (kind === 'phone') { localStorage.setItem('lectern-phone', el.value.trim()); api.setPhone(el.value.trim()).catch(() => {}); } // a wrong code or password must not erase the phone
  else el.value = '';
  paneLogin('loginWait');
});
$$('#screen-login input').forEach((i) => i.addEventListener('keydown', (e) => { if (e.key === 'Enter') i.closest('.pane').querySelector('[data-submit]').click(); }));

// ---------- main app
async function enterApp() {
  show('screen-main');
  api.checkUpdate().then((u) => {
    if (!u) return;
    const bar = $('#updBar');
    bar.innerHTML = `<span>${esc(t('upd.title', { v: u.name }))}${u.notes ? ' · ' + esc(u.notes) : ''}</span><button class="btn small primary" id="updGo">${esc(t('upd.btn'))}</button><button class="btn small" id="updX">×</button>`;
    bar.classList.remove('hidden');
    $('#updGo').onclick = () => api.openExternal(u.url);
    $('#updX').onclick = () => bar.classList.add('hidden');
  }).catch(() => {});
  api.me().then((m) => {
    state.me = m;
    $('#meName').textContent = (m.name || '').split(' ')[0] || t('menu.account');
    $('#meAv').textContent = initials(m.name || '?');
    $('#meFull').textContent = m.name + (m.username ? ` (@${m.username})` : '');
    if (state.view && state.view.type === 'home') renderPage();
  }).catch(() => {});
  refreshDriveStatus();
  await loadCourses();
}

async function refreshDriveStatus() {
  try { state.drive = await api.driveStatus(); } catch { state.drive = null; }
  renderPromo();
}

async function loadCourses() {
  go(state.view && ['courses', 'progress', ...SHELVES].includes(state.view.type) ? state.view.type : 'home');
  $('#content').innerHTML = '<div class="skeleton"></div><div class="skeleton"></div>';
  try {
    const [courses, prog] = await Promise.all([api.listCourses(), api.getProgress()]);
    state.courses = courses; state.progress = prog.progress; state.last = prog.last; state.dismissed = prog.dismissed || {};
    const pending = courses.filter((c) => c.index == null).length;
    state.scan = pending ? { done: 0, total: pending } : null;
  } catch (e) { toast(t('err.loadChannels', { msg: e.message }), 6000); }
  renderPage();
}

// Series, movies and books have their own pages; everything else lives in My courses.
const SHELF_OF = { series: 'series', anime: 'series', movie: 'movies', comic: 'books' };
const SHELVES = ['series', 'movies', 'books'];
const shelfOf = (c) => (c && SHELF_OF[c.kind]) || 'courses';
const UNIT_KEYS = { series: ['card.episodes', 'resume.episodes'], movies: ['card.movies', 'resume.movies'] };
const countText = (c) => t((UNIT_KEYS[shelfOf(c)] || ['card.lessons'])[0], { n: c.count });
const doneText = (c, p) => t((UNIT_KEYS[shelfOf(c)] || [0, 'resume.done'])[1], { done: p.done, total: p.total });
function visibleCourses() {
  // Channels with a course index message or a type picked by hand, plus Drive folders.
  return state.courses.filter((c) => !c.hidden && (c.kind === 'comic' || (c.index === true && c.count !== 0)));
}
function matchesQuery(c) { const q = state.query.trim().toLowerCase(); return !q || courseTitle(c).toLowerCase().includes(q) || c.title.toLowerCase().includes(q); }

// ---------- navigation
const TITLE_KEYS = { series: 'nav.series', movies: 'nav.movies', books: 'nav.books', home: 'nav.home', courses: 'nav.courses', progress: 'nav.progress', drive: 'nav.drive', library: 'nav.library', account: 'nav.account', explore: 'nav.explore' };
// Leaving the course page turns the player off (otherwise it keeps playing hidden).
function stopPlayer() {
  if (cast) stopCast(); // sem a página do curso não há como controlar a TV
  saveNow();
  if (!video) return;
  try { video.pause(); video.removeAttribute('src'); video.load(); } catch {}
  video = null;
}

// ---- History: the Back button returns to the screen before (like a browser)
// Each screen records where it is; going back reopens that entry without recording it again.
const nav = { stack: [], restoring: false };
function navPush(entry) {
  if (nav.restoring) return;
  const top = nav.stack[nav.stack.length - 1];
  if (top && JSON.stringify(top) === JSON.stringify(entry)) return;
  nav.stack.push(entry);
  if (nav.stack.length > 60) nav.stack.shift();
  navButton();
}
function navButton() { const b = $('#btnBack'); if (b) b.classList.toggle('hidden', nav.stack.length < 2); }
function navOpen(e) {
  if (e.t === 'page') return go(e.page);
  if (e.t === 'drive') return openDrive(e);
  const course = state.courses.find((x) => x.id === e.id);
  if (!course) return go('home');
  if (e.t === 'course') return openCourse(e.id);
  if (e.t === 'comics') return openComicList(course);
  if (e.t === 'issue') return comicCtx && comicCtx.course.id === e.id && comicCtx.comics[e.idx] ? openComicIssue(e.idx) : openComicList(course);
}
function navBack() {
  if (nav.stack.length < 2) return;
  nav.stack.pop();
  nav.restoring = true; // the open functions record their entry before any await, so this only skips that one
  try { navOpen(nav.stack[nav.stack.length - 1]); } finally { nav.restoring = false; navButton(); }
}
// A breadcrumb that points to the screen right before works like Back (true), instead of adding a step.
function navUpIs(entry) {
  const prev = nav.stack[nav.stack.length - 2];
  if (nav.restoring || !prev || JSON.stringify(prev) !== JSON.stringify(entry)) return false;
  navBack();
  return true;
}
$('#btnBack').onclick = () => navBack();
document.addEventListener('keydown', (e) => { if (e.altKey && e.key === 'ArrowLeft') { e.preventDefault(); navBack(); } });
window.addEventListener('mouseup', (e) => { if (e.button === 3) { e.preventDefault(); navBack(); } }); // mouse "back" side button

function go(page, opts = {}) {
  stopPlayer();
  if (page !== 'drive') navPush({ t: 'page', page });
  $('#userMenu').classList.add('hidden');
  if (page === 'drive') return openDrive();
  state.view = { type: page };
  if (!opts.keepQuery) { state.query = ''; $('#search').value = ''; }
  const app = $('#screen-main'); app.classList.remove('enter'); void app.offsetWidth; app.classList.add('enter');
  clearTimeout(go._t); go._t = setTimeout(() => app.classList.remove('enter'), 900); // later redraws must not replay the entrance
  renderPage();
}

function renderChrome() {
  const v = state.view ? state.view.type : 'home';
  $$('.nav-item[data-go]').forEach((a) => a.classList.toggle('active', a.dataset.go === (v === 'course' ? shelfOf(state.view.course) : v)));
  $('#pageTitle').textContent = v === 'course' ? courseTitle(state.view.course) : (TITLE_KEYS[v] ? t(TITLE_KEYS[v]) : 'Lectern');
  $('#search').placeholder = v === 'course' ? t('top.searchLesson') : t({ series: 'top.searchSeries', movies: 'top.searchMovies', books: 'top.searchBooks' }[v] || 'top.searchCourse');
  $('.body').classList.toggle('no-rail', v === 'course');
  $('.topbar .search').classList.toggle('hidden', v === 'library'); // that page has its own search
  renderRail();
}

function renderPage() {
  const v = state.view && state.view.type;
  renderChrome();
  if (v === 'home') renderHome();
  else if (v === 'courses') renderCourses();
  else if (SHELVES.includes(v)) renderShelf(v);
  else if (v === 'progress') renderProgress();
  else if (v === 'library') renderLibrary();
  else if (v === 'account') renderAccount();
  else if (v === 'explore') renderExplore();
}

$$('[data-go]').forEach((a) => a.onclick = (e) => { e.preventDefault(); go(a.dataset.go); });
$('#search').oninput = (e) => {
  state.query = e.target.value;
  const v = state.view && state.view.type;
  if (v === 'course') renderOutline();
  else if (v === 'home' && state.query) { state.view = { type: 'courses', everywhere: true }; state.tab = 'all'; renderPage(); } // from Home, search every page
  else if (v === 'courses' || v === 'home' || SHELVES.includes(v)) renderPage();
};
$('#btnUser').onclick = (e) => { e.stopPropagation(); $('#userMenu').classList.toggle('hidden'); };
document.addEventListener('click', (e) => { if (!e.target.closest('.menuwrap')) $('#userMenu').classList.add('hidden'); });
$('#optGroups').onchange = async (e) => { state.settings = await api.setSettings({ includeGroups: e.target.checked }); loadCourses(); };
$('#btnReload').onclick = () => loadCourses();
const logout = async (e) => { e.preventDefault(); if (confirm(t('confirm.logout'))) { await api.logout(); location.reload(); } };
$('#btnLogout').onclick = logout; $('#btnLogout2').onclick = logout;

function renderPromo() {
  const el = $('#navPromo'); if (!el) return;
  const d = state.drive;
  if (d && d.connected) { el.innerHTML = ''; return; }
  el.innerHTML = `<div class="promo"><b>${t('promo.title')}</b><p>${esc(t('promo.text'))}</p><button class="btn primary small" data-go="drive">${esc(t('promo.btn'))}</button></div>`;
  $('[data-go]', el).onclick = () => go('drive');
}

// ---------- right panel: week, numbers and courses in progress
function activity() {
  const days = new Set(); let lessonsDone = 0; let secs = 0;
  for (const c of Object.values(state.progress)) {
    for (const p of Object.values(c)) {
      if (p.updated) days.add(new Date(p.updated).toDateString());
      if (p.done) lessonsDone++;
      secs += p.done ? (p.dur || 0) : (p.pos || 0);
    }
  }
  return { days, lessonsDone, secs };
}

function inProgress() {
  return visibleCourses().map((c) => ({ c, p: courseProgress(c) }))
    .filter((x) => x.p.started && x.p.pct < 100)
    .sort((a, b) => b.p.lastAt - a.p.lastAt);
}

function renderRail() {
  const rail = $('#rail'); if (!rail) return;
  if (state.view && state.view.type === 'course') { rail.innerHTML = ''; return; }
  const act = activity();
  const now = new Date(); const start = new Date(now); start.setDate(now.getDate() - now.getDay());
  const dayName = new Intl.DateTimeFormat(LANG, { weekday: 'short' });
  const week = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(start); d.setDate(start.getDate() + i);
    const today = d.toDateString() === now.toDateString();
    const n = dayName.format(d).replace('.', '').slice(0, 3).toUpperCase();
    return `<div class="d ${today ? 'today' : ''} ${act.days.has(d.toDateString()) ? 'on' : ''}">${esc(n)}<b>${d.getDate()}</b><span class="dot"></span></div>`;
  }).join('');
  const m0 = now.toLocaleDateString(LANG, { month: 'long', year: 'numeric' }); const month = m0[0].toUpperCase() + m0.slice(1);
  const prog = inProgress();
  paint(rail, 'rail', `
    <div class="rail-sec"><div class="head"><h3>${esc(month)}</h3></div><div class="rbox week">${week}</div></div>
    <div class="rail-sec"><div class="head"><h3>${esc(t('rail.numbers'))}</h3></div>
      <div class="stats"><div class="stat"><b>${act.lessonsDone}</b><span>${esc(t('rail.lessonsWatched'))}</span></div><div class="stat"><b>${Math.round(act.secs / 3600)}h</b><span>${esc(t('rail.studyHours'))}</span></div><div class="stat"><b>${prog.length}</b><span>${esc(t('rail.inProgressN'))}</span></div></div></div>
    <div class="rail-sec"><div class="head"><h3>${esc(t('rail.inProgress'))}</h3><a data-go="progress">${esc(t('rail.seeAll'))} ${I.chevR}</a></div>
      <div class="rbox lp">${prog.slice(0, 5).map(({ c, p }, i) => `<div class="lp-item" data-id="${esc(c.id)}"><div class="t"><span>${esc(courseTitle(c))}</span><span class="r">${p.pct}%${dismissBtn(c)}</span></div><div class="lp-bar"><i style="width:${Math.max(p.pct, 3)}%;background:${BAR_COLORS[i % 4]}"></i></div></div>`).join('') || `<p class="muted tiny" style="margin:0">${esc(t('rail.empty'))}</p>`}</div></div>`);
  $$('#rail [data-id]').forEach((el) => el.onclick = () => openCourse(el.dataset.id));
  bindDismiss($('#rail'));
  $$('#rail [data-go]').forEach((el) => el.onclick = () => go(el.dataset.go));
}

// ---------- cards
function courseCard(c) {
  const p = courseProgress(c);
  const m = c.meta || {};
  const book = c.kind === 'comic'; // reading is tracked per issue, so there is no channel progress to show
  const desc = [
    c.source === 'drive' ? 'Google Drive' : '',
    m.modules && shelfOf(c) === 'courses' ? t('card.modules', { n: m.modules }) : '',
    c.kind === 'comic' ? t(c.reading === 'book' ? 'kind.book' : 'comics.label') : c.count != null ? countText(c) : t(shelfOf(c) === 'courses' ? 'card.counting' : 'card.countingVideos'),
    book ? '' : fmtTotal(m.duration),
  ].filter(Boolean).join(' · ');
  const status = p.pct === 100 ? t('status.done') : p.started ? t('status.doing') : t('status.new');
  return `<div class="ccard" data-id="${esc(c.id)}">
    <div class="cover" style="background:${colorFor(c.title)}">${c.source === 'drive' ? I.folder : esc(initials(courseTitle(c)))}${coverImg(c)}
      ${c.count != null && !book ? `<span class="pill ${p.pct === 100 ? '' : 'accent'}">${p.pct}%</span>` : ''}${favBtn('c:' + c.id)}
      ${book ? '' : `<div class="when">${p.lastAt ? `${esc(t('card.lastAccess'))}<b>${fmtDay(p.lastAt)}</b>` : esc(t('card.notStarted'))}</div>`}</div>
    <div class="info">
      <div class="row1"><h3>${esc(courseTitle(c))}</h3></div>
      <p>${esc(desc)}</p>
      <div class="foot">${book ? '' : `<span class="tag ${p.pct === 100 ? 'ok' : p.started ? 'doing' : ''}">${esc(status)}</span>`}<span class="arrow-btn">${I.arrow}</span></div>
    </div></div>`;
}

function resumeCard(c, p) {
  return `<div class="rcard" data-id="${esc(c.id)}"><div class="bg" style="background:${colorFor(c.title)}">${esc(initials(courseTitle(c)))}${coverImg(c)}</div>
    <div class="top"><span class="pill">${c.source === 'drive' ? 'Drive' : 'Telegram'}</span><span class="spacer"></span><span class="pill accent">${p.pct}%</span>${dismissBtn(c)}</div>
    <div class="bottom"><b>${esc(courseTitle(c))}</b><small>${esc(doneText(c, p))}</small><div class="thin"><i style="width:${p.pct}%"></i></div></div></div>`;
}

// "Remove from In progress": hides the course from the in-progress lists without deleting progress.
function dismissBtn(c) {
  return `<button class="x-btn" data-dismiss="${esc(c.id)}" title="${esc(t('prog.dismiss'))}" aria-label="${esc(t('prog.dismiss'))}">${I.close}</button>`;
}
function bindDismiss(root) {
  $$('[data-dismiss]', root).forEach((b) => b.onclick = async (e) => {
    e.stopPropagation(); // don't open the course
    const id = b.dataset.dismiss;
    const c = state.courses.find((x) => x.id === id);
    state.dismissed[id] = Date.now();
    try { state.dismissed[id] = await api.dismissCourse(id); } catch {}
    toast(t('prog.dismissed', { name: c ? courseTitle(c) : '' }), 5000);
    renderPage();
  });
}

function scanNote() {
  return state.scan ? `<div class="scan-note"><span class="spinner"></span>${esc(t('scan', { done: state.scan.done, total: state.scan.total }))}</div>` : '';
}
function bindCards(root = $('#content')) {
  $$('.ccard, .rcard', root).forEach((el) => el.onclick = () => openCourse(el.dataset.id));
}

// ---------- Home
function heroCard(c, p) {
  return `<div class="dh-hero" data-id="${esc(c.id)}"><div class="bg" style="background:${colorFor(c.title)}">${esc(initials(courseTitle(c)))}${coverImg(c)}</div>
    <div class="dh-body"><div class="dh-eyebrow">${esc(t('home.continue'))}</div><h2>${esc(courseTitle(c))}</h2>
    <p class="dh-sub">${esc(doneText(c, p))} · ${p.pct}%</p>
    <div class="thin"><i style="width:${p.pct}%"></i></div>
    <button class="dh-play" type="button">${I.play || '▶'} ${esc(t('home.continue'))}</button></div></div>`;
}
function renderHome() {
  const all = visibleCourses();
  const list = all.filter((c) => shelfOf(c) === 'courses');
  const prog = inProgress();
  const first = state.me && state.me.name ? state.me.name.split(' ')[0] : '';
  let html = `<div class="hello"><h2>${esc(first ? t('home.helloName', { name: first }) : t('home.hello'))}</h2><span class="muted">${esc(prog.length ? t('home.continueSub') : t('home.startSub'))}</span></div>`;
  if (prog.length) html += heroCard(prog[0].c, prog[0].p);
  if (prog.length > 1) {
    html += `<div class="dh-shelf"><div class="sec-head"><h2>${esc(t('tab.doing'))}</h2></div><div class="dh-row">${prog.slice(1, 9).map(({ c, p }) => resumeCard(c, p)).join('')}</div></div>`;
  }
  // o que já aparece acima não se repete na prateleira de cursos
  const shown = new Set(prog.slice(0, 9).map((x) => x.c.id));
  const rest = list.filter((c) => !shown.has(c.id));
  const recent = (rest.length ? rest : list).slice(0, 8);
  html += `<div class="dh-shelf"><div class="sec-head"><h2>${esc(t('home.yourCourses'))}</h2><a data-go="library" class="pick">${esc(t('home.pick'))}</a><a data-go="courses">${esc(t('home.seeAll', { n: list.length }))} ${I.chevR}</a></div>${scanNote()}`;
  html += recent.length ? `<div class="dh-row wide">${recent.map(courseCard).join('')}</div>` : (state.scan || all.length ? '' : emptyCourses());
  html += '</div>';
  for (const s of SHELVES) {
    const items = all.filter((c) => shelfOf(c) === s);
    if (items.length) html += `<div class="dh-shelf" data-id="shelf:${s}"><div class="sec-head"><h2>${esc(t(TITLE_KEYS[s]))}</h2><a data-go="${s}">${esc(t('home.seeAll', { n: items.length }))} ${I.chevR}</a></div><div class="dh-row wide">${items.slice(0, 8).map(courseCard).join('')}</div></div>`;
  }
  paint($('#content'), 'home', html);
  bindCards();
  $$('.dh-hero', $('#content')).forEach((el) => el.onclick = () => openCourse(el.dataset.id));
  bindDismiss($('#content'));
  $$('#content [data-go]').forEach((a) => a.onclick = () => go(a.dataset.go));
}

function emptyCourses() { return `<div class="empty">${t('empty.courses')}</div>`; }

// ---------- My courses
const TABS = [
  ['all', 'tab.all', () => true],
  ['doing', 'tab.doing', (c, p) => p.started && p.pct < 100],
  ['new', 'tab.new', (c, p) => !p.started],
  ['done', 'tab.done', (c, p) => p.pct === 100],
  ['tg', null, (c) => c.source !== 'drive'],
  ['drive', null, (c) => c.source === 'drive'],
];
const tabLabel = (k, key) => (key ? t(key) : k === 'tg' ? 'Telegram' : 'Google Drive');
function renderCourses() {
  const everywhere = state.view.everywhere && state.query;
  const all = visibleCourses().filter((c) => (everywhere || shelfOf(c) === 'courses') && matchesQuery(c)).map((c) => ({ c, p: courseProgress(c) }));
  const tab = TABS.find((x) => x[0] === state.tab) || TABS[0];
  const list = all.filter(({ c, p }) => tab[2](c, p))
    .sort((a, b) => (b.p.lastAt - a.p.lastAt) || courseTitle(a.c).localeCompare(courseTitle(b.c), LANG));
  let html = `<div class="tabs-line">${TABS.map(([k, key, f]) => `<span class="t ${k === tab[0] ? 'on' : ''}" data-tab="${k}">${esc(tabLabel(k, key))}<small>${all.filter(({ c, p }) => f(c, p)).length}</small></span>`).join('')}</div>${scanNote()}`;
  html += list.length ? `<div class="cgrid">${list.map(({ c }) => courseCard(c)).join('')}</div>` : (state.query ? `<div class="empty">${esc(t('courses.noMatch'))}</div>` : state.scan ? '' : emptyCourses());
  paint($('#content'), 'courses', html);
  $$('#content [data-tab]').forEach((el) => el.onclick = () => { state.tab = el.dataset.tab; renderCourses(); });
  bindCards();
}

// ---------- Series, Movies and Books
function renderShelf(shelf) {
  const all = visibleCourses().filter((c) => shelfOf(c) === shelf);
  const list = all.filter(matchesQuery).map((c) => ({ c, at: courseProgress(c).lastAt }))
    .sort((a, b) => (b.at - a.at) || courseTitle(a.c).localeCompare(courseTitle(b.c), LANG));
  const empty = all.length ? `<div class="empty">${esc(t('shelf.noMatch'))}</div>`
    : `<div class="empty">${esc(t('shelf.empty.' + shelf))}<br><button type="button" class="btn primary small" data-go="library">${esc(t('nav.library'))}</button></div>`;
  paint($('#content'), shelf, list.length ? `<div class="cgrid">${list.map(({ c }) => courseCard(c)).join('')}</div>` : empty);
  bindCards();
  $$('#content [data-go]').forEach((b) => b.onclick = () => go(b.dataset.go));
}

// ---------- Online account (sync)
async function renderAccount() {
  let st = { signedIn: false };
  try { st = await api.syncStatus(); } catch {}
  const when = st.lastSync ? new Date(st.lastSync).toLocaleString(LANG) : t('acc.never');
  const up = state.accMode === 'up';
  let sum = {}, verified = !!st.verified;
  if (st.signedIn) { try { sum = await api.syncSummary(); } catch {} api.syncRefreshVerified().then((v) => { if (v !== verified && $('#accVerified')) renderAccount(); }).catch(() => {}); }
  const sumTxt = [t('acc.sumProgress'), sum.tmdb && 'TMDB', sum.telegramKeys && 'API ID/Hash', sum.phone && t('acc.sumPhone')].filter(Boolean).join(', ');
  const tgTxt = state.me ? t('acc.tgOk', { name: state.me.name || state.me.username || '' }) : t('acc.tgNo');
  $('#content').innerHTML = '<div class="card acc-card">' + (st.signedIn
    ? `<p class="muted">${esc(t('acc.help'))}</p><p><span class="dot-ok"></span><b>${esc(t('acc.as', { email: st.email }))}</b><br><small class="muted" id="accLast">${esc(t('acc.last', { when }))}</small>${st.error ? `<br><small class="error">${esc(t('acc.syncErr', { msg: st.error }))}</small>` : ''}</p>
       <p class="muted" style="margin:0 0 6px"><small>${esc(t('acc.summary'))} ${esc(sumTxt)}</small></p>
       <p class="muted" style="margin:0 0 6px"><small>${esc(tgTxt)}</small></p>
       <p class="muted" id="accVerified" style="margin:0 0 12px"><small>${esc(t(verified ? 'acc.verified' : 'acc.unverified'))}</small>${verified ? '' : ` <button class="btn link" id="accVerify">${esc(t('acc.verifySend'))}</button>`}</p>
       <p class="muted" style="margin-bottom:4px">${esc(t('acc.phoneLabel'))}</p><div class="row" style="gap:8px;margin-bottom:12px"><input id="accPhone" type="tel" autocomplete="tel" placeholder="+5511999999999" style="flex:1"><button class="btn" id="accPhoneSave">${esc(t('acc.phoneSave'))}</button></div>
       <div class="row" style="gap:8px"><button class="btn primary" id="accSync">${esc(t('acc.sync'))}</button><button class="btn" id="accOut">${esc(t('acc.signout'))}</button><button class="btn" id="accForget">${esc(t('acc.forgetPhone'))}</button></div>
       <p class="muted" style="margin:16px 0 4px">${esc(t('acc.changePass'))}</p><div class="row" style="gap:8px"><span class="pw" style="flex:1"><input id="accNewPass" type="password" autocomplete="new-password" placeholder="${esc(t('acc.newPass'))}">${eyeBtn('accNewPass')}</span><button class="btn" id="accChangePass">${esc(t('acc.changePass'))}</button></div>
       <div class="row" style="margin-top:18px"><button class="btn" id="accDelete" style="color:#e5484d">${esc(t('acc.deleteAccount'))}</button></div>`
    : `<p class="muted">${esc(t('acc.help'))}</p>
       <div class="acc-form"><input id="accEmail" type="email" placeholder="${esc(t('acc.email'))}" autocomplete="username" value="${esc(state.accEmail || '')}">
       <span class="pw"><input id="accPass" type="password" placeholder="${esc(t('acc.pass'))}" autocomplete="${up ? 'new-password' : 'current-password'}">${eyeBtn('accPass')}</span>
       ${up ? `<span class="pw"><input id="accPass2" type="password" placeholder="${esc(t('acc.pass2'))}" autocomplete="new-password">${eyeBtn('accPass2')}</span>` : ''}
       <div id="accErr" class="error"></div><div id="accOk" class="ok-note"></div>
       <div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn primary" id="accGo">${esc(t(up ? 'acc.create' : 'acc.signin'))}</button><button class="btn" id="accMode">${esc(t(up ? 'acc.have' : 'acc.create'))}</button>${up ? '' : `<button class="btn link" id="accForgot">${esc(t('acc.forgot'))}</button>`}</div></div>`) + '</div>';
  const run = async (btn, fn) => {
    btn.disabled = true;
    try { await fn(); toast(t('acc.ok')); await loadAfterSync(); }
    catch (e) {
      // sessão da conta vencida: volta para o login em vez de ficar falhando em silêncio
      if (/INVALID_REFRESH_TOKEN|TOKEN_EXPIRED|USER_NOT_FOUND|USER_DISABLED|NOT_SIGNED_IN|CREDENTIAL_TOO_OLD/.test(e.message || '')) {
        await api.syncSignOut(); toast(t('acc.expired'), 7000); renderAccount(); return;
      }
      toast(t('acc.err', { msg: e.message }), 6000);
    }
    btn.disabled = false;
  };
  if ($('#accGo')) {
    const err = (key) => { $('#accOk').textContent = ''; $('#accErr').textContent = key ? t(key) : ''; return !key; };
    $('#accEmail').oninput = (e) => { state.accEmail = e.target.value; };
    $('#accGo').onclick = (e) => {
      const email = $('#accEmail').value.trim(); const pass = $('#accPass').value;
      if (!email || !pass) return err('acc.missing');
      if (!EMAIL_RE.test(email)) return err('acc.emailBad');
      if (up && pass.length < 6) return err('acc.weak');
      if (up && pass !== $('#accPass2').value) return err('acc.mismatch');
      err('');
      run(e.currentTarget, () => api.syncSignIn(email, pass, up));
    };
    $('#accMode').onclick = () => { state.accMode = up ? 'in' : 'up'; renderAccount(); };
    if ($('#accForgot')) $('#accForgot').onclick = async (e) => {
      const email = $('#accEmail').value.trim();
      if (!EMAIL_RE.test(email)) return err('acc.forgotNeedEmail');
      err(''); e.currentTarget.disabled = true;
      try { await api.syncResetPassword(email); $('#accOk').textContent = t('acc.forgotSent', { email }); }
      catch (ex) { $('#accErr').textContent = t('acc.err', { msg: ex.message }); }
      if ($('#accForgot')) $('#accForgot').disabled = false;
    };
    $$('.acc-form input').forEach((i) => i.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') $('#accGo').click(); }));
  }
  if ($('#accSync')) $('#accSync').onclick = (e) => run(e.target, () => api.syncNow());
  if ($('#accOut')) $('#accOut').onclick = async () => { await api.syncSignOut(); localStorage.removeItem('lectern-phone'); renderAccount(); };
  if ($('#accPhone')) {
    api.getPhone().then((p) => { if (p && !$('#accPhone').value) $('#accPhone').value = p; }).catch(() => {});
    $('#accPhoneSave').onclick = async () => {
      const v = $('#accPhone').value.trim().replace(/[\s()-]/g, '');
      if (v && !/^\+\d{8,15}$/.test(v)) return toast(t('acc.phoneBad'), 5000);
      await api.setPhone(v).catch(() => {});
      localStorage.setItem('lectern-phone', v);
      toast(t('acc.phoneSaved'));
    };
  }
  const reloginMsg = (e) => /CREDENTIAL_TOO_OLD|TOKEN_EXPIRED/.test(e.message || '') ? t('acc.reloginNeeded') : t('acc.err', { msg: e.message });
  if ($('#accVerify')) $('#accVerify').onclick = async () => { try { await api.syncSendVerification(); toast(t('acc.verifySent'), 5000); } catch (e) { toast(reloginMsg(e), 6000); } };
  if ($('#accChangePass')) $('#accChangePass').onclick = async () => {
    const v = $('#accNewPass').value;
    if (v.length < 6) return toast(t('acc.weak'), 5000);
    try { await api.syncChangePassword(v); $('#accNewPass').value = ''; toast(t('acc.passChanged')); } catch (e) { toast(reloginMsg(e), 6000); }
  };
  if ($('#accDelete')) $('#accDelete').onclick = async () => {
    if (!confirm(t('acc.deleteConfirm'))) return;
    try { await api.syncDeleteAccount(); localStorage.removeItem('lectern-phone'); renderAccount(); } catch (e) { toast(reloginMsg(e), 6000); }
  };
  if ($('#accForget')) $('#accForget').onclick = async () => { if (!confirm(t('acc.forgetPhoneConfirm'))) return; await api.forgetPhone().catch(() => {}); localStorage.removeItem('lectern-phone'); if ($('#accPhone')) $('#accPhone').value = ''; toast(t('acc.ok')); };
}
async function loadAfterSync() {
  const prog = await api.getProgress();
  state.progress = prog.progress; state.last = prog.last; state.dismissed = prog.dismissed || {};
  renderAccount();
}

// ---------- Choose channels: what shows up in the app, and as what
const MEDIA_KINDS = ['video', 'movie', 'series', 'anime', 'sports'];
const FEED_KINDS = ['news', 'deals', 'recipes', 'jobs', 'photos', 'audio'];
const KIND_KEYS = { course: 'kind.course', video: 'kind.video', movie: 'kind.movie', series: 'kind.series', anime: 'kind.anime', sports: 'kind.sports', comic: 'comics.label', book: 'kind.book', news: 'kind.news', deals: 'kind.deals', recipes: 'kind.recipes', jobs: 'kind.jobs', photos: 'kind.photos', audio: 'kind.audio' };
const pick = { q: '', f: 'all' };
const kindOf = (c) => (c.reading === 'book' ? 'book' : c.kind || '');
const isOn = (c) => !c.hidden && (c.source === 'drive' || !!kindOf(c));

// Mirrors in memory what the main process saves, so the switch answers right away.
function applyKind(c, kind) {
  c.reading = kind === 'book' ? 'book' : undefined;
  c.library = MEDIA_KINDS.includes(kind);
  c.kind = kind === 'book' ? 'comic' : kind === 'none' ? null : kind;
  c.index = c.library || c.kind === 'course';
  c.count = null;
}
// Channels whose type changed need a new count; the list is read again once the person stops clicking.
function refreshChannelsSoon(ms = 1500) {
  const run = refreshChannelsSoon._n = (refreshChannelsSoon._n || 0) + 1;
  clearTimeout(refreshChannelsSoon._t);
  refreshChannelsSoon._t = setTimeout(async () => {
    try {
      const list = await api.listCourses({ cached: true }); // asking Telegram on every change hits its rate limit
      if (run !== refreshChannelsSoon._n) return; // something else changed meanwhile
      state.courses = list;
      const pending = list.filter((c) => c.index == null).length;
      state.scan = pending ? { done: 0, total: pending } : null;
    } catch (e) { toast(t('err.loadChannels', { msg: e.message }), 6000); }
    state.picking = false;
    renderSoon();
  }, ms);
}
async function setChannelKind(c, kind) {
  await api.setKind(c.id, kind || 'none');
  applyKind(c, kind || 'none');
  refreshChannelsSoon();
}
async function setChannelShown(c, on) {
  if (on && c.source !== 'drive' && !kindOf(c)) await setChannelKind(c, 'course'); // works without an index too: lessons in posting order
  await api.setHidden(c.id, !on);
  c.hidden = !on;
}

function renderLibrary() {
  const all = state.courses.slice().sort((a, b) => courseTitle(a).localeCompare(courseTitle(b), LANG));
  const tests = { all: () => true, on: isOn, off: (c) => c.hidden, none: (c) => c.source !== 'drive' && !kindOf(c), drive: (c) => c.source === 'drive' };
  for (const k of Object.keys(KIND_KEYS)) tests['k:' + k] = (c) => c.source !== 'drive' && kindOf(c) === k;
  const n = (f) => all.filter(tests[f]).length;
  const chips = [['all', t('pick.all')], ['on', t('pick.on')], ['off', t('pick.off')], ['none', t('pick.none')], ['drive', 'Google Drive'], ...Object.entries(KIND_KEYS).map(([k, key]) => ['k:' + k, t(key)])]
    .filter(([f]) => ['all', 'on', 'off'].includes(f) || f === pick.f || n(f));
  const q = pick.q.trim().toLowerCase();
  const list = all.filter((c) => tests[pick.f](c) && (!q || c.title.toLowerCase().includes(q) || courseTitle(c).toLowerCase().includes(q)));
  const canShow = list.filter((c) => c.hidden && (c.source === 'drive' || kindOf(c)));
  const canHide = list.filter(isOn);
  const detail = (c) => {
    if (c.source === 'drive') return 'Google Drive';
    const where = c.isGroup ? t('pick.group') : t('pick.channel');
    if (!kindOf(c)) return where + ' · ' + (c.index == null ? t('pick.checking') : t('pick.noIndex'));
    return where + (c.index && c.count === 0 ? ' · ' + t('pick.noVideos') : c.index && c.count ? ' · ' + countText(c) : '');
  };
  const row = (c) => {
    const on = isOn(c), k = kindOf(c);
    const opts = c.source === 'drive' ? '' : ['', ...Object.keys(KIND_KEYS)]
      .map((x) => `<option value="${x}"${x === k ? ' selected' : ''}>${esc(x ? t(KIND_KEYS[x]) : t('pick.noKind'))}</option>`).join('');
    return `<div class="lib-row${on ? '' : ' off'}" data-id="${esc(c.id)}"><span class="lib-av" style="background:${colorFor(c.title)}">${esc(initials(courseTitle(c)))}${coverImg(c, 'a')}</span>
      <div class="lib-name"><b title="${esc(c.title)}">${esc(courseTitle(c))}</b><small>${esc(detail(c))}</small></div>
      ${opts ? `<select class="lib-kind" aria-label="${esc(t('kind.label'))}">${opts}</select>` : ''}
      <button class="switch${on ? ' on' : ''}" type="button" role="switch" aria-checked="${on}" aria-label="${esc(t('pick.show', { name: courseTitle(c) }))}"><i></i></button></div>`;
  };
  const el = $('#content');
  paint(el, 'library', `<div class="pick-head"><p class="muted">${esc(t('pick.help'))}</p>
    <div class="pick-bar"><input id="pickQ" type="text" autocomplete="off" placeholder="${esc(t('pick.search'))}"><label class="check"><input type="checkbox" id="pickGroups"> <span>${esc(t('menu.groups'))}</span></label>${state.picking ? '<span class="spinner"></span>' : ''}</div>
    <div class="pick-chips">${chips.map(([f, name]) => `<button type="button" class="ex-chip${pick.f === f ? ' on' : ''}" data-id="f:${f}" aria-pressed="${pick.f === f}">${esc(name)} <small>${n(f)}</small></button>`).join('')}</div>
    <div class="pick-bulk"><span class="muted">${esc(t('pick.listed', { n: list.length }))}</span><span class="spacer"></span><button type="button" class="btn small" id="pickShow"${canShow.length ? '' : ' disabled'}>${esc(t('pick.showAll', { n: canShow.length }))}</button><button type="button" class="btn small" id="pickHide"${canHide.length ? '' : ' disabled'}>${esc(t('pick.hideAll', { n: canHide.length }))}</button></div></div>
    <div class="lib-list">${list.map(row).join('') || `<div class="empty">${esc(t('lib.empty'))}</div>`}</div>`);
  const fail = (e) => { toast(t('pick.err', { msg: e.message }), 6000); };
  const redraw = () => { if (state.view && state.view.type === 'library') renderLibrary(); renderRail(); };
  const input = $('#pickQ'); if (input !== document.activeElement) input.value = pick.q;
  input.oninput = () => { pick.q = input.value; renderLibrary(); };
  const groups = $('#pickGroups'); groups.checked = !!state.settings.includeGroups;
  groups.onchange = async () => {
    state.settings = await api.setSettings({ includeGroups: groups.checked });
    $('#optGroups').checked = groups.checked;
    state.picking = true; redraw(); refreshChannelsSoon(0);
  };
  $$('.pick-chips [data-id]', el).forEach((b) => b.onclick = () => { pick.f = b.dataset.id.slice(2); renderLibrary(); });
  const bulk = (items, on) => async () => {
    try { await Promise.all(items.map((c) => setChannelShown(c, on))); toast(t(on ? 'pick.shownN' : 'pick.hiddenN', { n: items.length })); } catch (e) { fail(e); }
    redraw();
  };
  $('#pickShow').onclick = bulk(canShow, true);
  $('#pickHide').onclick = bulk(canHide, false);
  const byId = new Map(list.map((c) => [c.id, c]));
  $$('.lib-row', el).forEach((r) => {
    const c = byId.get(r.dataset.id);
    $('.switch', r).onclick = async () => { try { await setChannelShown(c, !isOn(c)); } catch (e) { fail(e); } redraw(); };
    const sel = $('select', r);
    if (!sel) return;
    if (sel !== document.activeElement) sel.value = kindOf(c); // a select the person used ignores the "selected" attribute
    sel.onchange = async () => {
      try { await setChannelKind(c, sel.value); if (sel.value && c.hidden) await setChannelShown(c, true); } catch (e) { fail(e); }
      redraw();
    };
  });
}

// ---------- Progress
function renderProgress() {
  const act = activity();
  const started = visibleCourses().map((c) => ({ c, p: courseProgress(c) })).filter((x) => x.p.started).sort((a, b) => b.p.lastAt - a.p.lastAt);
  let html = `<div class="stats" style="grid-template-columns:repeat(4,1fr);margin-bottom:30px">
    <div class="stat"><b>${act.lessonsDone}</b><span>${esc(t('prog.lessonsDone'))}</span></div>
    <div class="stat"><b>${Math.round(act.secs / 3600)}h</b><span>${esc(t('prog.hours'))}</span></div>
    <div class="stat"><b>${started.filter((x) => x.p.pct < 100).length}</b><span>${esc(t('prog.coursesDoing'))}</span></div>
    <div class="stat"><b>${started.filter((x) => x.p.pct === 100).length}</b><span>${esc(t('prog.coursesDone'))}</span></div></div>`;
  html += `<div class="sec-head"><h2>${esc(t('prog.byCourse'))}</h2></div>`;
  html += started.length ? `<div class="rbox lp">${started.map(({ c, p }, i) => `<div class="lp-item" data-id="${esc(c.id)}"><div class="t"><span>${esc(courseTitle(c))}</span><span class="r">${p.done}/${p.total} · ${p.pct}%${dismissBtn(c)}</span></div><div class="lp-bar"><i style="width:${Math.max(p.pct, 2)}%;background:${BAR_COLORS[i % 4]}"></i></div></div>`).join('')}</div>`
    : `<div class="empty">${esc(t('prog.empty'))}</div>`;
  paint($('#content'), 'progress', html);
  $$('#content [data-id]').forEach((el) => el.onclick = () => openCourse(el.dataset.id));
  bindDismiss($('#content'));
}

// ---------- Google Drive (folders become courses)
const ROOT_KEYS = { root: 'drive.root', shared: 'drive.shared', drives: 'drive.drives' };

async function openDrive(at) {
  stopPlayer();
  state.view = { type: 'drive', root: (at && at.root) || 'root', trail: at && at.trail ? at.trail.map((x) => ({ ...x })) : [], items: null, status: null };
  navPush({ t: 'drive', root: state.view.root, trail: state.view.trail });
  renderChrome();
  await refreshDrive();
}

async function refreshDrive() {
  const v = state.view; if (!v || v.type !== 'drive') return;
  try { v.status = await api.driveStatus(); } catch (e) { toast(e.message, 5000); return; }
  state.drive = v.status; renderPromo();
  renderDrive();
  if (v.status.connected) loadDriveFolder();
}

function driveWhere() { const v = state.view; return v.trail.length ? v.trail[v.trail.length - 1].id : v.root; }

async function loadDriveFolder() {
  const v = state.view; const where = driveWhere();
  navPush({ t: 'drive', root: v.root, trail: v.trail.map((x) => ({ ...x })) });
  v.items = null; v.error = null; renderDriveList();
  try {
    const items = await api.driveBrowse(where);
    if (state.view !== v || driveWhere() !== where) return;
    v.items = items;
  } catch (e) { v.items = []; v.error = e.message; }
  renderDriveList();
}

function renderDrive() {
  const v = state.view; const st = v.status; if (!st) return;
  const link = (url, text) => `<a href="#" data-ext="${url}">${text}</a>`;
  let html = `<div class="mhead"><div class="av drive-av">▲</div><div><h1>Google Drive</h1><div class="sub">${esc(t('drive.sub'))}</div></div></div>`;
  if (!st.hasCredentials) {
    html += `<div class="card dset"><h2>${esc(t('drive.step1'))}</h2>
      <ol class="steps">
        <li>${t('drive.s1', { console: link('https://console.cloud.google.com/projectcreate', 'Google Cloud Console') })}</li>
        <li>${t('drive.s2', { api: link('https://console.cloud.google.com/apis/library/drive.googleapis.com', 'Google Drive API') })}</li>
        <li>${t('drive.s3', { auth: link('https://console.cloud.google.com/auth/overview', 'Google Auth Platform') })}</li>
        <li>${t('drive.s4', { clients: link('https://console.cloud.google.com/auth/clients', esc(t('drive.clients'))) })}</li>
      </ol>
      <p class="muted tiny">${t('drive.tip')}</p>
      <label>Client ID<input id="gId" placeholder="123…apps.googleusercontent.com" autocomplete="off"></label>
      <label>Client secret<input id="gSecret" type="password" placeholder="GOCSPX-…" autocomplete="off"></label>
      <div class="error" id="gErr"></div><button class="btn primary" id="gSave">${esc(t('drive.save'))}</button>
      <p class="muted tiny">${esc(t('setup.local'))}</p></div>`;
  } else if (!st.connected) {
    html += `<div class="card dset"><h2>${esc(t('drive.step2'))}</h2>
      <p class="muted">${t('drive.connectText')}</p>
      <div class="error" id="gErr"></div><div class="row"><button class="btn primary" id="gConnect">${esc(t('drive.connect'))}</button><button class="btn" id="gReset">${esc(t('drive.changeCreds'))}</button></div></div>`;
  } else {
    const folders = st.folders || [];
    html += `<div class="section"><div class="row" style="margin-bottom:14px"><h2>${esc(t('drive.added', { n: folders.length }))}</h2><span class="spacer"></span><span class="muted tiny">${esc(st.email)}</span><button class="btn small" id="gDisconnect">${esc(t('drive.disconnect'))}</button></div>`
      + (folders.length
        ? '<div class="files">' + folders.map((f) => `<div class="file"><span class="ico">📁</span><div class="ft"><b>${esc(f.name)}</b></div><button class="btn small primary" data-open="${esc(f.id)}">${esc(t('drive.openCourse'))}</button><button class="btn small" data-rm="${esc(f.id)}">${esc(t('drive.remove'))}</button></div>`).join('') + '</div>'
        : `<p class="muted">${esc(t('drive.none'))}</p>`)
      + `</div><div class="section"><h2>${esc(t('drive.choose'))}</h2><div class="tabs-line" style="margin-bottom:6px">`
      + Object.entries(ROOT_KEYS).map(([k, key]) => `<span class="t ${v.root === k ? 'on' : ''}" data-root="${k}">${esc(t(key))}</span>`).join('')
      + '</div><div class="crumbs" id="gCrumbs"></div><div id="gList"></div></div>';
  }
  $('#content').innerHTML = html;
  bindExternalLinks($('#content'));
  const err = (e) => { const el = $('#gErr'); if (el) el.textContent = e.message; };
  if ($('#gSave')) $('#gSave').onclick = async () => { try { await api.driveSaveCredentials($('#gId').value, $('#gSecret').value); refreshDrive(); } catch (e) { err(e); } };
  if ($('#gReset')) $('#gReset').onclick = () => { v.status.hasCredentials = false; renderDrive(); };
  if ($('#gConnect')) $('#gConnect').onclick = async (e) => {
    const b = e.currentTarget; b.disabled = true; b.textContent = t('drive.waiting');
    try { await api.driveConnect(); toast(t('drive.connected')); await refreshDrive(); } catch (x) { err(x); b.disabled = false; b.textContent = t('drive.connect'); }
  };
  if ($('#gDisconnect')) $('#gDisconnect').onclick = async () => { if (confirm(t('drive.confirmDisconnect'))) { await api.driveDisconnect(); refreshDrive(); } };
  $$('#content [data-rm]').forEach((b) => b.onclick = async () => { await api.driveRemoveFolder(b.dataset.rm); await reloadCoursesQuiet(); refreshDrive(); });
  $$('#content [data-open]').forEach((b) => b.onclick = () => openCourse('gd:' + b.dataset.open));
  $$('#content [data-root]').forEach((c) => c.onclick = () => { v.root = c.dataset.root; v.trail = []; $$('#content [data-root]').forEach((x) => x.classList.toggle('on', x === c)); loadDriveFolder(); });
}

function renderDriveList() {
  const v = state.view; const list = $('#gList'); if (!list) return;
  $('#gCrumbs').innerHTML = [`<a href="#" data-crumb="-1">${esc(t(ROOT_KEYS[v.root]))}</a>`]
    .concat(v.trail.map((x, i) => `<a href="#" data-crumb="${i}">${esc(x.name)}</a>`)).join(' <span class="muted">›</span> ');
  $$('#gCrumbs [data-crumb]').forEach((a) => a.onclick = (e) => { e.preventDefault(); v.trail = v.trail.slice(0, Number(a.dataset.crumb) + 1); loadDriveFolder(); });
  if (!v.items) { list.innerHTML = '<div class="skeleton" style="height:60px"></div>'; return; }
  if (v.error) { list.innerHTML = `<div class="empty">${esc(v.error)}</div>`; return; }
  const added = new Set((v.status.folders || []).map((f) => f.id));
  const folders = v.items.filter((x) => x.kind === 'folder');
  const vids = v.items.filter((x) => x.kind === 'video').length;
  const files = v.items.length - folders.length - vids;
  const cur = v.trail[v.trail.length - 1];
  let html = cur ? `<div class="drow here"><span class="ico">📂</span><div class="ft"><b>${esc(t('drive.thisFolder', { name: cur.name }))}</b><small class="muted">${esc(t('drive.counts', { videos: vids, files }))}</small></div>${addBtn(cur, added)}</div>` : '';
  html += folders.map((f) => `<div class="drow" data-into="${esc(f.id)}"><span class="ico">${f.shortcut ? '↗' : '📁'}</span><div class="ft"><b>${esc(f.name)}</b></div>${addBtn(f, added)}</div>`).join('');
  if (!folders.length && !cur) html += `<div class="empty">${esc(t('drive.empty'))}</div>`;
  list.innerHTML = html;
  $$('#gList [data-into]').forEach((r) => r.onclick = (e) => {
    if (e.target.closest('button')) return;
    const f = v.items.find((x) => x.id === r.dataset.into);
    v.trail.push({ id: f.id, name: f.name });
    loadDriveFolder();
  });
  $$('#gList [data-add]').forEach((b) => b.onclick = async () => {
    const f = v.trail.concat(v.items).find((x) => x.id === b.dataset.add);
    v.status.folders = await api.driveAddFolder(f.id, f.name);
    toast(t('drive.addedToast', { name: f.name }));
    await reloadCoursesQuiet();
    renderDrive(); renderDriveList();
  });
}

function addBtn(f, added) {
  return added.has(f.id) ? `<span class="muted tiny">${esc(t('drive.isAdded'))}</span>` : `<button class="btn small" data-add="${esc(f.id)}">${esc(t('drive.add'))}</button>`;
}

// Refreshes only the Drive courses (without reloading Telegram channels).
async function reloadCoursesQuiet() {
  try {
    const dc = await api.driveCourses();
    state.courses = dc.concat(state.courses.filter((c) => c.source !== 'drive'));
  } catch {}
  renderRail();
}

// ---------- course page
let video = null;
let lastSave = 0;

async function openCourse(id, lessonId) {
  stopPlayer();
  const course = state.courses.find((c) => c.id === id);
  if (!course) return;
  if (course.kind === 'comic') return openComics(course);
  navPush({ t: 'course', id });
  state.query = ''; $('#search').value = '';
  state.view = { type: 'course', course, lessons: [], modules: [], open: new Set(), current: null, filter: 'all', tab: 'overview', materials: null };
  const view = state.view;
  api.getMaterials(id).then((m) => { view.materials = m; }, () => { view.materials = []; }).then(() => {
    if (state.view !== view) return;
    updateMaterialsTab();
    if (view.tab === 'files') renderTab();
  });
  renderChrome();
  $('#content').innerHTML = `<div class="crumb"><a data-go="${shelfOf(course)}">${esc(t(TITLE_KEYS[shelfOf(course)]))}</a>${I.chevR}<span>${esc(courseTitle(course))}</span></div>${course.source === 'drive' && course.count == null ? `<div class="scan-note" id="loadNote"><span class="spinner"></span>${esc(t('drive.reading'))}</div>` : ''}<div class="course"><div><div class="skeleton" style="aspect-ratio:16/9;height:auto"></div></div><div class="skeleton" style="height:420px"></div></div>`;
  try {
    const lessons = await api.getLessons(id, false);
    if (state.view !== view) return;
    course.count = lessons.length;
    view.lessons = sortLessons(lessons);
    view.modules = modulesOf(view.lessons);
  } catch (e) {
    $('#content').innerHTML = `<div class="empty">${esc(t('course.loadErr'))}<br><span class="tiny">${esc(e.message)}</span></div>`;
    return;
  }
  const { lessons } = view;
  if (!lessons.length) { $('#content').innerHTML = `<div class="empty">${esc(t('course.noVideos'))}</div>`; return; }
  const prog = state.progress[id] || {};
  const start = lessons.find((l) => String(l.id) === String(lessonId))
    || lessons.find((l) => state.last && state.last.courseId === id && String(l.id) === String(state.last.lessonId))
    || lessons.find((l) => !(prog[l.id] && prog[l.id].done))
    || lessons[0];
  renderCourse();
  playLesson(start.id, false);
}

// Reloads lessons without interrupting the video (e.g. Drive finished refreshing in the background).
async function refreshLessonsQuiet() {
  const v = state.view;
  try {
    const lessons = await api.getLessons(v.course.id, false);
    if (state.view !== v) return;
    v.course.count = lessons.length; v.lessons = sortLessons(lessons); v.modules = modulesOf(v.lessons);
    renderOutline(); toast(t('course.updated'));
  } catch {}
}

function sortLessons(list) {
  const arr = list.slice();
  if (state.settings.sort === 'natural') arr.sort((a, b) => a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: 'base' }) || orderOf(a) - orderOf(b));
  else arr.sort((a, b) => orderOf(a) - orderOf(b));
  return arr;
}

function moduleOf(l) { const v = state.view; return v.modules.find((m) => m.lessons.includes(l)); }

function renderCourse() {
  const v = state.view; const c = v.course;
  $('#content').innerHTML = `
    <div class="crumb"><a data-go="${shelfOf(c)}">${esc(t(TITLE_KEYS[shelfOf(c)]))}</a>${I.chevR}<span>${esc(courseTitle(c))}</span></div>
    <div class="course">
      <div>
        <div class="player"><video id="video" controls controlsList="nodownload" preload="metadata"></video></div>
        <div class="lesson-head"><div class="lh"><div class="mod-label" id="modLabel"></div><h2 id="lessonTitle"></h2></div></div>
        <div class="controls">
          <button class="btn small" id="btnPrev" title="${esc(t('course.prevTitle'))}">${I.prev} ${esc(t('course.prev'))}</button>
          <button class="btn small" id="btnNext" title="${esc(t('course.nextTitle'))}">${esc(t('course.next'))} ${I.next}</button>
          <button class="btn small primary" id="btnDone">${I.check} ${esc(t('course.complete'))}</button>
          <span class="sep"></span>
          <label class="check"><input type="checkbox" id="chkAuto"> ${esc(t('course.autoNext'))}</label>
          ${document.pictureInPictureEnabled ? `<button class="btn small" id="btnPip" title="${esc(t('course.pipTitle'))}">${I.pip} ${esc(t('course.pip'))}</button>` : ''}
          <button class="btn small" id="btnCast" title="${esc(t('cast.btnTitle'))}">${I.cast} ${esc(t('cast.btn'))}</button>
          <select id="rate" title="${esc(t('course.speed'))}">${[0.75, 1, 1.25, 1.5, 1.75, 2].map((r) => `<option value="${r}">${r}x</option>`).join('')}</select>
        </div>
        <div class="ctabs"><div class="tab ${v.tab === 'overview' ? 'active' : ''}" data-tab="overview">${esc(t('tab.overview'))}</div><div class="tab ${v.tab === 'notes' ? 'active' : ''}" data-tab="notes">${esc(t('tab.notes'))}</div><div class="tab ${v.tab === 'files' ? 'active' : ''}" data-tab="files" id="tabFiles">${esc(t('tab.files'))}</div><div class="tab ${v.tab === 'more' ? 'active' : ''}" data-tab="more">${esc(t('tab.more'))}</div></div>
        <div class="tabbody" id="tabbody"></div>
      </div>
      <div class="outline">
        <div class="ol-head">
          <div class="r"><h3>${esc(t('ol.title'))}</h3><span id="olCount"></span></div>
          <div class="thin"><i id="olBar"></i></div>
          <div class="filters"><span class="chip ${v.filter === 'all' ? 'on' : ''}" data-f="all">${esc(t('ol.all'))}</span><span class="chip ${v.filter === 'todo' ? 'on' : ''}" data-f="todo">${esc(t('ol.todo'))}</span><span class="chip" id="chipExpand">${esc(t('ol.expand'))}</span></div>
        </div>
        <div class="ol-list" id="olList"></div>
      </div>
    </div>`;
  video = $('#video');
  $('#content [data-go]').onclick = (e) => go(e.currentTarget.dataset.go);
  $('#chkAuto').checked = !!state.settings.autoNext;
  $('#chkAuto').onchange = async (e) => { state.settings = await api.setSettings({ autoNext: e.target.checked }); };
  $('#rate').value = String(state.settings.rate || 1);
  $('#rate').onchange = async (e) => { video.playbackRate = Number(e.target.value); state.settings = await api.setSettings({ rate: Number(e.target.value) }); };
  $('#btnDone').onclick = toggleDone;
  $('#btnNext').onclick = () => step(1);
  $('#btnPrev').onclick = () => step(-1);
  $('#btnCast').onclick = () => (cast ? stopCast() : openCastMenu());
  renderCast();
  // Miniatura flutuante (picture-in-picture): fica por cima das outras janelas.
  if ($('#btnPip')) $('#btnPip').onclick = async () => {
    try {
      if (document.pictureInPictureElement) await document.exitPictureInPicture();
      else await video.requestPictureInPicture();
    } catch { toast(t('course.pipErr')); }
  };
  $$('.ol-head .chip[data-f]').forEach((ch) => ch.onclick = () => { v.filter = ch.dataset.f; $$('.ol-head .chip[data-f]').forEach((x) => x.classList.toggle('on', x === ch)); renderOutline(); });
  $('#chipExpand').onclick = () => {
    const all = v.open.size >= v.modules.length;
    v.open = all ? new Set([moduleOf(curLesson()).key]) : new Set(v.modules.map((m) => m.key));
    renderOutline();
  };
  $$('.ctabs .tab').forEach((el) => el.onclick = () => { v.tab = el.dataset.tab; $$('.ctabs .tab').forEach((x) => x.classList.toggle('active', x === el)); renderTab(); });
  video.addEventListener('timeupdate', onTime);
  video.addEventListener('pause', saveNow);
  video.addEventListener('ended', onEnded);
  video.addEventListener('error', () => toast(t('lesson.cantPlay'), 6000));
  // Hovering a lesson starts downloading its beginning.
  $('#olList').addEventListener('mouseover', (e) => {
    const el = e.target.closest('.lesson'); if (el) prefetch(lessonIdOf(el.dataset.id));
  });
  updateMaterialsTab();
}

// Course content: modules as an accordion; the current lesson's module stays open.
function renderOutline() {
  const v = state.view; if (!v || v.type !== 'course') return;
  const prog = state.progress[v.course.id] || {};
  const q = state.query.trim().toLowerCase();
  const isDone = (l) => !!(prog[l.id] && prog[l.id].done);
  const doneAll = v.lessons.filter(isDone).length;
  const pct = v.lessons.length ? Math.round((doneAll / v.lessons.length) * 100) : 0;
  $('#olCount').textContent = `${doneAll}/${v.lessons.length} · ${pct}%`;
  $('#olBar').style.width = pct + '%';
  $('#olBar').parentElement.classList.toggle('ok', pct === 100);
  const cur = curLesson(); const curMod = cur && moduleOf(cur);
  const multi = v.modules.length > 1;
  let html = '';
  let lastCat = null;
  for (const m of v.modules) {
    let ls = m.lessons;
    if (v.filter === 'todo') ls = ls.filter((l) => !isDone(l));
    // Search finds lessons by title and whole modules by name.
    const modHit = q && (m.title.toLowerCase().includes(q) || m.cat.toLowerCase().includes(q));
    if (q && !modHit) ls = ls.filter((l) => nice(l.title).toLowerCase().includes(q));
    if (!ls.length && (v.filter === 'todo' || q)) continue;
    const done = m.lessons.filter(isDone).length;
    const open = !multi || (q && !modHit) || v.open.has(m.key);
    const mp = Math.round((done / m.lessons.length) * 100);
    if (m.cat && m.cat !== lastCat) { html += `<div class="ol-cat">${esc(nice(m.cat))}</div>`; lastCat = m.cat; }
    html += `<div class="mod ${open ? 'open' : ''} ${m === curMod ? 'current' : ''} ${done === m.lessons.length ? 'complete' : ''}">`;
    if (multi) {
      html += `<div class="mod-h" data-mod="${esc(m.key)}"><div class="mod-n">${done === m.lessons.length ? I.check : esc(m.num)}</div>
        <div class="mod-t"><b>${esc(m.title)}</b><small>${esc(t('ol.lessonsDone', { done, n: m.lessons.length }))}${m.duration ? ' · ' + fmtTotal(m.duration) : ''}</small><div class="thin ${mp === 100 ? 'ok' : ''}"><i style="width:${mp}%"></i></div></div>${I.chevD}</div>`;
    }
    if (open) {
      let lastSub = null;
      html += '<div class="mod-body">' + ls.map((l) => {
        const p = prog[l.id] || {};
        const part = !p.done && p.dur ? Math.min(100, (p.pos / p.dur) * 100) : 0;
        let head = '';
        if (l.sub && l.sub !== lastSub) { head = `<div class="mod-sub">${esc(nice(l.sub))}</div>`; lastSub = l.sub; }
        const active = l.id === v.current;
        return head + `<div class="lesson ${active ? 'active' : ''} ${p.done ? 'done' : ''} ${l.blocked ? 'locked' : ''}" data-id="${esc(l.id)}" ${l.blocked ? `title="${esc(t('ol.blockedTitle'))}"` : ''}>
          <div class="st">${p.done ? I.check : l.blocked ? I.lock : active ? I.play : I.dot}</div>
          <div class="lt"><b>${esc(nice(l.title))}</b><small>${l.blocked ? esc(t('ol.blocked')) : fmtDur(l.duration)}${part > 2 ? `<span class="mini"><i style="width:${part}%"></i></span>` : ''}</small></div>${favBtn('l:' + (l.courseId || v.course.id) + ':' + l.id)}</div>`;
      }).join('') + '</div>';
    }
    html += '</div>';
  }
  $('#olList').innerHTML = html || `<div class="empty tiny">${esc(t('ol.empty'))}</div>`;
  $$('#olList .mod-h').forEach((h) => h.onclick = () => {
    const k = h.dataset.mod;
    v.open.has(k) ? v.open.delete(k) : v.open.add(k);
    renderOutline();
  });
  $$('#olList .lesson').forEach((el) => el.onclick = () => playLesson(lessonIdOf(el.dataset.id), true));
}

const prefetched = new Set();
function prefetch(id) {
  const v = state.view; if (!v || v.type !== 'course' || id === v.current) return;
  const key = v.course.id + ':' + id; if (prefetched.has(key)) return;
  prefetched.add(key);
  api.prefetch(v.course.id, id).catch(() => {});
}

function updateMaterialsTab() {
  const el = $('#tabFiles'); const v = state.view; if (!el || !v) return;
  el.textContent = v.materials && v.materials.length ? t('tab.filesN', { n: v.materials.length }) : t('tab.files');
}

function fileIcon(name) {
  const n = String(name).toLowerCase();
  if (/[._](zip|rar|7z|tar|gz)(\.\d+)?$|\.(r\d\d|part\d+\.rar)$/.test(n)) return '🗜'; // includes split parts: .zip.001
  const ext = n.split('.').pop() || '';
  if (ext === 'pdf') return '📕';
  if (/^(png|jpe?g|gif|webp|svg)$/.test(ext)) return '🖼';
  if (/^(mp3|m4a|wav|ogg)$/.test(ext)) return '🎧';
  if (/^(xlsx?|csv)$/.test(ext)) return '📊';
  if (/^(docx?|txt|md)$/.test(ext)) return '📄';
  return '📎';
}

function orderOf(l) { return l.order != null ? l.order : l.id; }
function lessonIdOf(s) { const l = state.view && state.view.lessons && state.view.lessons.find((x) => String(x.id) === s); return l ? l.id : s; }
function curLesson() { const v = state.view; return v.lessons.find((l) => l.id === v.current); }

function updateDoneBtn(done) {
  const b = $('#btnDone'); if (!b) return;
  b.innerHTML = `${I.check} ${esc(done ? t('course.completed') : t('course.complete'))}`;
  b.classList.toggle('primary', !done); b.classList.toggle('done', !!done);
}

// keepVideo: redraw texts only (e.g. after changing the language) without reloading the video.
function playLesson(id, autoplay, keepVideo) {
  const v = state.view; if (!keepVideo) saveNow();
  v.current = id;
  const l = curLesson(); if (!l) return;
  const m = moduleOf(l);
  if (m) v.open.add(m.key);
  const p = (state.progress[v.course.id] || {})[id] || {};
  $('#lessonTitle').textContent = nice(l.title);
  const idx = v.lessons.indexOf(l);
  $('#modLabel').textContent = v.modules.length > 1 && m ? t('lesson.moduleLabel', { num: m.num, title: m.title }) : t('lesson.nOfM', { i: idx + 1, n: v.lessons.length });
  updateDoneBtn(p.done);
  if (!keepVideo) {
    if (l.blocked) toast(t('lesson.blockedToast'), 7000);
    video.src = `${state.base}/v/${enc(l.courseId)}/${enc(l.id)}`;
    video.playbackRate = Number(state.settings.rate || 1);
    const resumeAt = p.pos && !p.done && p.dur && p.pos < p.dur - 8 ? p.pos : 0;
    video.onloadedmetadata = () => { if (resumeAt > 3) video.currentTime = resumeAt; video.playbackRate = Number(state.settings.rate || 1); };
    if (cast) startCast({ id: cast.id, name: cast.name }, resumeAt); // transmitindo: a aula nova vai para a TV
    else if (autoplay) video.play().catch(() => {});
    if (v.lessons[idx + 1]) setTimeout(() => prefetch(v.lessons[idx + 1].id), 4000); // warm up the next lesson
  }
  renderTab(); renderOutline();
  const el = $(`#olList .lesson[data-id="${CSS.escape(String(id))}"]`); if (el) el.scrollIntoView({ block: 'nearest' });
}

async function renderTab() {
  const v = state.view; const l = curLesson(); if (!l) return;
  const body = $('#tabbody');
  if (v.tab === 'overview') {
    const m = moduleOf(l);
    body.innerHTML = `<div class="desc">${esc(l.caption || t('over.noDesc'))}</div>
      <div class="meta-line">${m && v.modules.length > 1 ? `<span>${esc(t('over.module', { num: m.num, title: m.title }))}</span>` : ''}${l.duration ? `<span>${esc(t('over.duration', { d: fmtDur(l.duration) }))}</span>` : ''}${l.date ? `<span>${esc(t('over.published', { date: new Date(l.date * 1000).toLocaleDateString(LANG) }))}</span>` : ''}${l.size ? `<span>${fmtSize(l.size)}</span>` : ''}</div>`;
  } else if (v.tab === 'notes') {
    const note = await api.getNote(l.courseId, String(l.id));
    if (v.current !== l.id) return;
    body.innerHTML = `<textarea id="note" placeholder="${esc(t('notes.ph'))}"></textarea><p class="muted tiny">${esc(t('notes.saved'))}</p>`;
    const ta = $('#note'); ta.value = note; let tm;
    ta.oninput = () => { clearTimeout(tm); tm = setTimeout(() => api.setNote(l.courseId, String(l.id), ta.value), 400); };
  } else if (v.tab === 'files') {
    if (!v.materials) { body.innerHTML = `<p class="muted tiny">${esc(t('files.loading'))}</p>`; return; }
    if (!v.materials.length) { body.innerHTML = `<p class="muted">${esc(t('files.none'))}</p>`; return; }
    body.innerHTML = `<div class="files">${v.materials.map((f) => `
      <div class="file"><span class="ico">${fileIcon(f.fileName)}</span>
        <div class="ft"><b>${esc(f.fileName)}</b><small class="muted">${fmtSize(f.size)}${f.caption ? ' · ' + esc(f.caption.split('\n')[0].slice(0, 90)) : ''}</small></div>
        <button class="btn small" data-dl="${esc(f.id)}">${esc(t('files.download'))}</button></div>`).join('')}</div>
      ${v.materials.some((f) => /\.\d{3}$/.test(f.fileName)) ? `<p class="muted tiny">${esc(t('files.parts'))}</p>` : ''}`;
    $$('[data-dl]', body).forEach((b) => b.onclick = async () => {
      const f = v.materials.find((x) => String(x.id) === b.dataset.dl);
      b.disabled = true;
      try { const p = await api.download(f.courseId, f.id, f.fileName); if (p) toast(t('toast.savedTo', { path: p }), 5000); } catch (e) { toast(e.message, 5000); }
      b.disabled = false;
    });
  } else {
    body.innerHTML = `<div class="row" style="flex-wrap:wrap"><button class="btn" id="btnDl">${esc(t('more.downloadVideo'))}</button><button class="btn" id="btnRefresh">${esc(t('more.refresh'))}</button>
      <label class="check" style="margin-left:8px">${esc(t('more.order'))} <select id="selSort"><option value="chrono">${esc(t('more.orderIndex'))}</option><option value="natural">${esc(t('more.orderTitle'))}</option></select></label></div>
      <p class="muted tiny" style="margin-top:16px">${esc(t('more.shortcuts'))}</p>`;
    $('#selSort').value = state.settings.sort === 'natural' ? 'natural' : 'chrono';
    $('#selSort').onchange = async (e) => {
      state.settings = await api.setSettings({ sort: e.target.value });
      v.lessons = sortLessons(v.lessons); v.modules = modulesOf(v.lessons); renderOutline();
    };
    $('#btnDl').onclick = async () => { try { const f = await api.download(l.courseId, l.id, l.fileName || `${nice(l.title)}.mp4`); if (f) toast(t('toast.savedTo', { path: f }), 5000); } catch (e) { toast(e.message, 5000); } };
    $('#btnRefresh').onclick = async () => {
      toast(t('toast.updating'));
      try {
        const lessons = await api.getLessons(v.course.id, true);
        v.course.count = lessons.length; v.lessons = sortLessons(lessons); v.modules = modulesOf(v.lessons);
        renderOutline(); toast(t('toast.nLessons', { n: lessons.length }));
      } catch (e) { toast(e.message, 5000); }
    };
  }
}

// ---------- transmitir para a TV (DLNA)
// Enquanto transmite, o vídeo local fica pausado e a TV busca o arquivo direto do app, na rede local.
let cast = null; // { id, name, state, pos, dur, lessonId, timer, fails, played, lastSave }
const fmtClock = (s) => { s = Math.max(0, Math.floor(s || 0)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = s % 60; return (h ? `${h}:${String(m).padStart(2, '0')}` : String(m)) + ':' + String(x).padStart(2, '0'); };

function closeCastMenu() { const m = $('#castMenu'); if (m) m.remove(); document.removeEventListener('mousedown', closeCastMenuOutside, true); }
function closeCastMenuOutside(e) { if (!e.target.closest('#castMenu') && !e.target.closest('#btnCast')) closeCastMenu(); }

async function openCastMenu() {
  if ($('#castMenu')) return closeCastMenu();
  const menu = document.createElement('div');
  menu.id = 'castMenu'; menu.className = 'cast-menu';
  $('#btnCast').parentElement.appendChild(menu);
  document.addEventListener('mousedown', closeCastMenuOutside, true);
  const search = async () => {
    menu.innerHTML = `<div class="cast-msg"><span class="spinner"></span>${esc(t('cast.searching'))}</div>`;
    let list = [];
    try { list = await api.castDiscover(); } catch {}
    if (!menu.isConnected) return;
    menu.innerHTML = list.length
      ? `<div class="menu-title">${esc(t('cast.pick'))}</div>${list.map((d) => `<button class="menu-item" data-cast="${esc(d.id)}">${esc(d.name)}</button>`).join('')}`
      : `<div class="cast-msg">${esc(t('cast.none'))}</div><button class="menu-item" id="castRetry">${esc(t('cast.retry'))}</button>`;
    if ($('#castRetry')) $('#castRetry').onclick = search;
    $$('[data-cast]', menu).forEach((b) => b.onclick = () => { const d = list.find((x) => x.id === b.dataset.cast); closeCastMenu(); startCast(d); });
  };
  search();
}

// Começa (ou troca de aula) na TV, a partir de onde o vídeo local estava.
async function startCast(dev, startAt) {
  const v = state.view; const l = curLesson(); if (!l || !video) return;
  const p = (state.progress[v.course.id] || {})[l.id] || {};
  const start = startAt != null ? startAt : (video.currentTime || (p.pos && !p.done ? p.pos : 0));
  try { video.pause(); } catch {}
  if (cast) clearInterval(cast.timer);
  cast = { id: dev.id, name: dev.name, state: 'loading', pos: start, dur: video.duration || p.dur || l.duration || 0, lessonId: l.id, fails: 0, stops: 0, since: Date.now(), played: false, lastSave: 0, timer: null };
  renderCast();
  try {
    await api.castPlay(dev.id, l.courseId, String(l.id), nice(l.title), start);
  } catch (e) {
    if (cast && cast.lessonId === l.id) { toast(t('cast.failed', { msg: e.message }), 7000); stopCast(); }
    return;
  }
  if (!cast || cast.lessonId !== l.id) return;
  cast.timer = setInterval(pollCast, 2000);
}

async function pollCast() {
  const c = cast; if (!c) return;
  let s;
  try { s = await api.castStatus(c.id); } catch {
    if (cast === c && ++c.fails >= 4) { toast(t('cast.lost', { name: c.name }), 6000); stopCast(); }
    return;
  }
  if (cast !== c) return;
  c.fails = 0;
  // A TV parou sozinha depois de tocar até perto do fim: a aula acabou.
  if (s.state === 'stopped' && c.played && c.dur && c.pos >= c.dur - 8) {
    setDone(true);
    const v = state.view; const i = v.lessons.findIndex((l) => l.id === v.current);
    if (state.settings.autoNext && v.lessons[i + 1]) step(1, true); else stopCast();
    return;
  }
  // Parada no meio (controle remoto da TV, ou outro app assumiu a tela): encerra a transmissão.
  // Duas leituras seguidas, porque algumas TVs passam por "parado" ao avançar/voltar.
  if (s.state === 'stopped' && c.played) { if (++c.stops >= 2) stopCast(); return; }
  c.stops = 0;
  // A TV recebeu o endereço mas não começou a tocar: formato que ela não suporta.
  if (!c.played && s.state === 'stopped' && Date.now() - c.since > 30000) { toast(t('cast.unsupported'), 8000); stopCast(); return; }
  c.state = s.state;
  if (s.state === 'playing') c.played = true;
  if (s.state !== 'stopped') { if (s.dur) c.dur = s.dur; if (s.pos || c.played) c.pos = s.pos; }
  if (c.played && Date.now() - c.lastSave > 5000) saveNow();
  const p = (state.progress[state.view.course.id] || {})[c.lessonId] || {};
  if (!p.done && c.dur && c.pos / c.dur > 0.92) setDone(true);
  renderCast();
}

function stopCast() {
  const c = cast; if (!c) return;
  clearInterval(c.timer);
  if (c.played) saveNow();
  cast = null;
  api.castStop(c.id).catch(() => {}); // também fecha o acesso ao vídeo pela rede
  if (video && c.played && c.pos > 0 && state.view && state.view.current === c.lessonId) { try { video.currentTime = c.pos; } catch {} }
  renderCast();
}

function castSeek(sec) {
  const c = cast; if (!c || !c.dur) return;
  c.pos = Math.max(0, Math.min(c.dur - 2, sec));
  api.castControl(c.id, 'seek', c.pos).catch(() => {});
  renderCast();
}
function castToggle() {
  const c = cast; if (!c) return;
  const pause = c.state === 'playing';
  c.state = pause ? 'paused' : 'playing';
  api.castControl(c.id, pause ? 'pause' : 'resume').catch(() => {});
  renderCast();
}

// Painel por cima do player com os controles da TV.
function renderCast() {
  const box = $('.player'); const btn = $('#btnCast');
  if (btn) btn.classList.toggle('primary', !!cast);
  let ov = $('#castOv');
  if (!cast || !box) { if (ov) ov.remove(); return; }
  if (!ov) {
    ov = document.createElement('div'); ov.id = 'castOv'; ov.className = 'cast-ov';
    ov.innerHTML = `<div class="cast-ico">${I.cast}</div><div class="cast-name"></div><div class="cast-state muted"></div>
      <input type="range" class="cast-seek" min="0" max="1000" value="0">
      <div class="cast-time muted tiny"></div>
      <div class="cast-btns"><button class="btn small" data-c="back">−10s</button><button class="btn small primary" data-c="toggle"></button><button class="btn small" data-c="fwd">+10s</button><button class="btn small" data-c="stop">${esc(t('cast.stop'))}</button></div>`;
    box.appendChild(ov);
    const sk = $('.cast-seek', ov);
    sk.onpointerdown = () => { sk.dragging = true; };
    sk.onchange = () => { sk.dragging = false; if (cast && cast.dur) castSeek((sk.value / 1000) * cast.dur); };
    $$('[data-c]', ov).forEach((b) => b.onclick = () => {
      const a = b.dataset.c;
      if (a === 'stop') stopCast(); else if (a === 'toggle') castToggle(); else if (cast) castSeek(cast.pos + (a === 'fwd' ? 10 : -10));
    });
  }
  $('.cast-name', ov).textContent = t('cast.to', { name: cast.name });
  $('.cast-state', ov).textContent = cast.state === 'loading' || !cast.played ? t('cast.loading') : '';
  $('[data-c="toggle"]', ov).textContent = cast.state === 'playing' ? t('cast.pause') : t('cast.play');
  $('.cast-time', ov).textContent = `${fmtClock(cast.pos)} / ${cast.dur ? fmtClock(cast.dur) : '--:--'}`;
  const sk = $('.cast-seek', ov);
  if (!sk.dragging) sk.value = cast.dur ? Math.round((cast.pos / cast.dur) * 1000) : 0;
}

// ---------- progress
function onTime() {
  const v = state.view; if (!v || v.type !== 'course' || !video) return;
  const l = curLesson(); if (!l || !video.duration) return;
  if (Date.now() - lastSave > 5000) saveNow();
  const p = (state.progress[v.course.id] || {})[l.id] || {};
  if (!p.done && video.currentTime / video.duration > 0.92) setDone(true);
}

function saveNow() {
  const v = state.view; if (!v || v.type !== 'course' || !video || !v.current) return;
  // Transmitindo: quem sabe a posição é a TV (o vídeo local está parado).
  if (cast) { if (cast.lessonId !== v.current || !cast.played || !cast.dur) return; cast.lastSave = Date.now(); }
  else if (!video.duration) return;
  lastSave = Date.now();
  const id = v.current, cid = v.course.id;
  const patch = cast ? { pos: Math.floor(cast.pos), dur: Math.floor(cast.dur) } : { pos: Math.floor(video.currentTime), dur: Math.floor(video.duration) };
  const c = (state.progress[cid] ||= {});
  c[id] = { ...(c[id] || {}), ...patch, updated: Date.now() };
  state.last = { courseId: cid, lessonId: id };
  api.setProgress(cid, String(id), patch).catch(() => {});
}

function setDone(done) {
  const v = state.view; const l = curLesson(); if (!l) return;
  const c = (state.progress[v.course.id] ||= {});
  c[l.id] = { ...(c[l.id] || {}), done, updated: Date.now() };
  api.setProgress(v.course.id, String(l.id), { done }).catch(() => {});
  updateDoneBtn(done);
  renderOutline();
}
function toggleDone() {
  const v = state.view; const p = (state.progress[v.course.id] || {})[v.current] || {};
  setDone(!p.done);
}
function onEnded() {
  setDone(true);
  if (state.settings.autoNext) step(1, true);
}
function step(dir, autoplay = true) {
  const v = state.view; const i = v.lessons.findIndex((l) => l.id === v.current);
  const n = v.lessons[i + dir];
  if (n) playLesson(n.id, autoplay); else if (dir > 0) toast(t('toast.end'));
}

// ---------- keyboard shortcuts
document.addEventListener('keydown', (e) => {
  const v = state.view;
  if (!v || v.type !== 'course' || !video) return;
  if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) && document.activeElement.type !== 'checkbox') return;
  const k = e.key.toLowerCase();
  if (cast) { // transmitindo: os atalhos controlam a TV
    if (k === ' ') { e.preventDefault(); castToggle(); }
    else if (k === 'arrowright' || k === 'l') castSeek(cast.pos + 10); else if (k === 'arrowleft' || k === 'j') castSeek(cast.pos - 10);
    else if (k === 'n') step(1); else if (k === 'p') step(-1);
    return;
  }
  const seek = (s) => { video.currentTime = Math.max(0, Math.min(video.duration || 1e9, video.currentTime + s)); };
  const setRate = async (r) => { r = Math.max(0.5, Math.min(3, Math.round(r * 100) / 100)); video.playbackRate = r; state.settings = await api.setSettings({ rate: r }); const sel = $('#rate'); if (sel) sel.value = [0.75, 1, 1.25, 1.5, 1.75, 2].includes(r) ? String(r) : sel.value; toast(t('toast.speed', { r }), 900); };
  if (k === ' ') { e.preventDefault(); video.paused ? video.play() : video.pause(); }
  else if (k === 'arrowright') seek(5); else if (k === 'arrowleft') seek(-5);
  else if (k === 'l') seek(10); else if (k === 'j') seek(-10);
  else if (k === 'n') step(1); else if (k === 'p') step(-1);
  else if (k === 'f') { document.fullscreenElement ? document.exitFullscreen() : video.requestFullscreen(); }
  else if (k === ']') setRate(video.playbackRate + 0.25); else if (k === '[') setRate(video.playbackRate - 0.25);
});
window.addEventListener('beforeunload', saveNow);

boot().catch((e) => { applyStatic(); toast(t('err.generic', { msg: e.message }), 8000); show('screen-setup'); });
