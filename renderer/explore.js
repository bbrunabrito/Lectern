// Explorar (desktop): notícias, fotos e áudio dos canais marcados com esses tipos na aba Biblioteca.
// Reaproveita o mesmo núcleo do celular (getFeedPage / getPhotosPage / getAudioPage); fotos e áudio vêm pelo servidor local.
const EX = { seg: '', feed: { items: [], done: {}, cur: {}, q: '', filter: '', key: '' }, ph: { items: [], done: {}, cur: {}, filter: '', key: '', view: -1 }, au: { items: [], done: {}, cur: {}, filter: '', key: '', q: '' }, loading: false, err: '' };
const AU_POS = 'lectern.auPos';
const AU_KEYS = { feed: 'exp.news', photos: 'exp.photos', audio: 'exp.audio' };
let exAudio = null;

const exChannels = (kinds) => state.courses.filter((c) => kinds.includes(c.kind) && !c.hidden);
const exSegs = () => [['feed', exChannels(['news', 'deals', 'recipes', 'jobs'])], ['photos', exChannels(['photos'])], ['audio', exChannels(['audio'])]].filter(([, l]) => l.length);
const exNorm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const exAgo = (sec) => {
  const d = Math.max(0, Date.now() / 1000 - sec);
  const rtf = new Intl.RelativeTimeFormat(LANG, { numeric: 'auto', style: 'short' });
  if (d < 3600) return rtf.format(-Math.max(1, Math.round(d / 60)), 'minute');
  if (d < 86400) return rtf.format(-Math.round(d / 3600), 'hour');
  if (d < 86400 * 7) return rtf.format(-Math.round(d / 86400), 'day');
  return new Date(sec * 1000).toLocaleDateString(LANG, { day: '2-digit', month: 'short' });
};
const exLinkify = (text) => esc(text).replace(/(https?:\/\/[^\s<]+[^\s<.,;:!?)\]'"])/g, (u) => `<a href="${u}" target="_blank" rel="noopener">${u.replace(/^https?:\/\/(www\.)?/, '').slice(0, 56)}</a>`).replace(/\n/g, '<br>');
const exFmt = (s) => { s = Math.max(0, Math.round(s || 0)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };

async function exLoad(kind, more) {
  const cfg = { feed: [['news', 'deals', 'recipes', 'jobs'], 'getFeedPage', EX.feed, 20], photos: [['photos'], 'getPhotosPage', EX.ph, 48], audio: [['audio'], 'getAudioPage', EX.au, 40] }[kind];
  const [kinds, fn, S, limit] = cfg;
  const chs = exChannels(kinds).slice(0, 8);
  const key = chs.map((c) => c.id).join(',');
  if (S.key !== key) { S.items = []; S.done = {}; S.cur = {}; S.key = key; S.filter = ''; more = false; }
  if (!more) { if (S.items.length && S.fresh && Date.now() - S.fresh < 300000) return; S.items = []; S.done = {}; S.cur = {}; }
  EX.loading = true; EX.err = '';
  renderExplore(true);
  let ok = false;
  await Promise.all(chs.map(async (c) => {
    if (S.done[c.id]) return;
    try {
      const r = await api[fn](c.id, { limit, offsetId: more ? S.cur[c.id] || 0 : 0 });
      ok = true; S.cur[c.id] = r.nextOffset; S.done[c.id] = !!r.done;
      const have = new Set(S.items.map((n) => n.courseId + ':' + n.id));
      for (const n of r.items) if (!have.has(n.courseId + ':' + n.id)) S.items.push(n);
    } catch (e) { EX.err = e.message; }
  }));
  S.fresh = Date.now();
  if (ok) EX.err = '';
  EX.loading = false;
  renderExplore(true);
}

function renderExplore(keep) {
  const segs = exSegs();
  const el = $('#content');
  if (!segs.length) { el.innerHTML = `<div class="empty">${esc(t('exp.none'))}</div>`; return; }
  if (!segs.some(([k]) => k === EX.seg)) EX.seg = segs[0][0];
  const S = { feed: EX.feed, photos: EX.ph, audio: EX.au }[EX.seg];
  const chs = segs.find(([k]) => k === EX.seg)[1].slice(0, 8);
  const names = new Map(chs.map((c) => [c.id, nice(c.title)]));
  const head = `<div class="ex-bar">${segs.length > 1 ? `<div class="ex-seg">${segs.map(([k]) => `<button class="ex-segbtn${k === EX.seg ? ' on' : ''}" data-exseg="${k}">${esc(t(AU_KEYS[k]))}</button>`).join('')}</div>` : ''}${chs.length > 1 ? `<div class="ex-chips"><button class="ex-chip${S.filter ? '' : ' on'}" data-exf="">${esc(t('exp.all'))}</button>${chs.map((c) => `<button class="ex-chip${S.filter === c.id ? ' on' : ''}" data-exf="${esc(c.id)}">${esc(nice(c.title))}</button>`).join('')}</div>` : ''}${EX.seg !== 'photos' ? `<input id="exq" class="ex-q" type="search" placeholder="${esc(t('exp.search'))}" value="${esc(S.q || '')}">` : ''}<span class="spacer"></span><button class="icon-btn" id="exRefresh" title="${esc(t('top.reload'))}"><svg viewBox="0 0 24 24"><path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7"/></svg></button></div>`;
  const q = exNorm(S.q || '').trim();
  let list = S.items.filter((n) => !S.filter || n.courseId === S.filter).sort((a, b) => b.date - a.date || b.id - a.id);
  if (q) list = list.filter((n) => exNorm((n.title || '') + ' ' + (n.body || '') + ' ' + (n.artist || '')).includes(q));
  const more = list.length && chs.some((c) => !S.done[c.id]);
  let body = '';
  if (EX.loading && !list.length) body = `<div class="empty">${esc(t('exp.loading'))}</div>`;
  else if (EX.err && !list.length) body = `<div class="empty">${esc(t('exp.err'))}<br><span class="muted">${esc(EX.err)}</span></div>`;
  else if (!list.length) body = `<div class="empty">${esc(t('exp.empty'))}</div>`;
  else if (EX.seg === 'feed') body = `<div class="ex-news">${list.map((n) => `<article class="ex-card${n.hasPhoto ? ' ph' : ''}" data-exnews="${esc(n.courseId)}:${n.id}" tabindex="0">${n.hasPhoto ? `<img loading="lazy" alt="" src="${state.base}/p/${enc(n.courseId)}/${n.id}">` : ''}<div class="ex-tx"><div class="ex-meta"><b>${esc(names.get(n.courseId) || '')}</b><span>${esc(exAgo(n.date))}</span></div><h3>${esc(n.title || n.summary || '')}</h3>${n.summary && n.title ? `<p>${esc(n.summary)}</p>` : ''}${n.host ? `<span class="ex-host">${esc(n.host)}</span>` : ''}</div></article>`).join('')}</div>`;
  else if (EX.seg === 'photos') body = `<div class="ex-grid">${list.map((n, i) => `<button class="ex-cell" data-exph="${i}"><img loading="lazy" alt="" src="${state.base}/p/${enc(n.courseId)}/${n.id}"></button>`).join('')}</div>`;
  else body = `<div class="ex-tracks">${list.map((n, i) => `<button class="ex-track${exAudio && exAudio.key === n.courseId + ':' + n.id ? ' on' : ''}" data-exau="${i}"><span class="ex-tn">${i + 1}</span><span class="ex-tt"><b>${esc(n.title)}</b><small>${esc([n.artist, names.get(n.courseId)].filter(Boolean).join(' · '))}</small></span><span class="ex-td">${n.duration ? exFmt(n.duration) : ''}</span></button>`).join('')}</div>`;
  const foot = more ? `<div class="ex-more"><button class="btn" id="exMore">${esc(t('exp.more'))}</button></div>` : '';
  const scroll = keep ? el.scrollTop : 0;
  const hadFocus = document.activeElement && document.activeElement.id === 'exq';
  el.innerHTML = head + body + foot;
  el.scrollTop = scroll;
  if (hadFocus) { const i = $('#exq'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }
  if (S.key !== chs.map((c) => c.id).join(',')) S.fresh = 0;
  if (!S.fresh && !EX.loading && !EX.err) exLoad(EX.seg);
  exBind(list, S, names);
}

function exBind(list, S, names) {
  $$('#content [data-exseg]').forEach((b) => b.onclick = () => { EX.seg = b.dataset.exseg; EX.err = ''; renderExplore(); });
  $$('#content [data-exf]').forEach((b) => b.onclick = () => { S.filter = b.dataset.exf; renderExplore(); });
  const q = $('#exq'); if (q) q.oninput = () => { S.q = q.value; renderExplore(true); };
  const r = $('#exRefresh'); if (r) r.onclick = () => { S.fresh = 0; exLoad(EX.seg, false); };
  const m = $('#exMore'); if (m) m.onclick = () => exLoad(EX.seg, true);
  $$('#content [data-exnews]').forEach((a) => a.onclick = () => {
    const n = list.find((x) => x.courseId + ':' + x.id === a.dataset.exnews); if (!n) return;
    const rest = (n.links || []).filter((u) => !(n.body || '').includes(u));
    const box = document.createElement('div');
    box.className = 'ex-modal';
    box.innerHTML = `<div class="ex-sheet"><button class="icon-btn ex-x" aria-label="${esc(t('exp.close'))}">✕</button><div class="ex-meta"><b>${esc(names.get(n.courseId) || '')}</b><span>${esc(exAgo(n.date))}</span></div>${n.hasPhoto ? `<img alt="" src="${state.base}/P/${enc(n.courseId)}/${n.id}">` : ''}<h2>${esc(n.title || '')}</h2><div class="ex-body">${exLinkify(n.body || '')}</div>${rest.length ? `<div class="ex-links">${rest.map((u) => `<a class="btn" href="${esc(u)}" target="_blank" rel="noopener">${esc(u.replace(/^https?:\/\/(www\.)?/, '').slice(0, 40))}</a>`).join('')}</div>` : ''}</div>`;
    const close = () => { box.remove(); document.removeEventListener('keydown', onKey); };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    box.onclick = (e) => { if (e.target === box || e.target.closest('.ex-x')) close(); };
    document.addEventListener('keydown', onKey);
    document.body.appendChild(box);
  });
  $$('#content [data-exph]').forEach((b) => b.onclick = () => exLightbox(list, Number(b.dataset.exph)));
  $$('#content [data-exau]').forEach((b) => b.onclick = () => exPlay(list, Number(b.dataset.exau)));
}

function exLightbox(list, i) {
  const box = document.createElement('div');
  box.className = 'ex-modal ex-lb';
  const paint = () => {
    const n = list[i];
    box.innerHTML = `<button class="icon-btn ex-x" aria-label="${esc(t('exp.close'))}">✕</button><button class="ex-nav prev" ${i ? '' : 'hidden'}>‹</button><img alt="" src="${state.base}/P/${enc(n.courseId)}/${n.id}"><button class="ex-nav next" ${i < list.length - 1 ? '' : 'hidden'}>›</button><div class="ex-cap">${i + 1} / ${list.length}${n.caption ? ' · ' + esc(n.caption) : ''}</div>`;
  };
  const go = (d) => { const k = i + d; if (k >= 0 && k < list.length) { i = k; paint(); } };
  const close = () => { box.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = (e) => { if (e.key === 'Escape') close(); else if (e.key === 'ArrowRight') go(1); else if (e.key === 'ArrowLeft') go(-1); };
  box.onclick = (e) => { if (e.target.closest('.ex-x') || e.target === box) close(); else if (e.target.closest('.next')) go(1); else if (e.target.closest('.prev')) go(-1); };
  document.addEventListener('keydown', onKey);
  paint();
  document.body.appendChild(box);
}

// ---- player de áudio (barra fixa embaixo; continua tocando ao trocar de tela)
const auPos = () => { try { return JSON.parse(localStorage.getItem(AU_POS) || '{}'); } catch { return {}; } };
function exPlay(list, i) {
  const n = list[i]; if (!n) return;
  let bar = $('#exbar');
  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'exbar'; bar.className = 'ex-bar-player';
    bar.innerHTML = `<audio id="exaudio" preload="metadata"></audio><button class="icon-btn" id="exPrev">⏮</button><button class="icon-btn" id="exPlay">▶</button><button class="icon-btn" id="exNext">⏭</button><div class="ex-now"><b id="exTitle"></b><small id="exSub"></small></div><span id="exCur">0:00</span><input id="exSeek" type="range" min="0" max="1000" value="0"><span id="exTot">0:00</span><button class="btn small" id="exSpeed">1×</button><button class="icon-btn" id="exClose">✕</button>`;
    document.body.appendChild(bar);
    document.body.classList.add('ex-has-bar');
  }
  const au = $('#exaudio');
  const speeds = [1, 1.25, 1.5, 1.75, 2, 0.75];
  exAudio = { list, i, key: n.courseId + ':' + n.id };
  const save = (force) => { if (!au.duration || !exAudio) return; const all = auPos(); if (au.currentTime > au.duration - 8) delete all[exAudio.key]; else all[exAudio.key] = { p: Math.floor(au.currentTime), t: Date.now() }; if (force || Math.random() < 0.1) try { localStorage.setItem(AU_POS, JSON.stringify(all)); } catch {} };
  au.src = `${state.base}/v/${enc(n.courseId)}/${n.id}`;
  au.playbackRate = Number(localStorage.getItem('lectern.auSpeed')) || 1;
  const from = (auPos()[exAudio.key] || {}).p || 0;
  au.onloadedmetadata = () => { if (from > 5 && from < au.duration - 8) au.currentTime = from; $('#exTot').textContent = exFmt(au.duration); };
  au.play().catch(() => {});
  $('#exTitle').textContent = n.title; $('#exSub').textContent = n.artist || nice((state.courses.find((c) => c.id === n.courseId) || {}).title || '');
  $('#exSpeed').textContent = au.playbackRate + '×';
  au.onplay = () => { $('#exPlay').textContent = '⏸'; };
  au.onpause = () => { $('#exPlay').textContent = '▶'; save(true); };
  au.onended = () => { save(true); if (exAudio.i < exAudio.list.length - 1) exPlay(exAudio.list, exAudio.i + 1); };
  au.ontimeupdate = () => { $('#exCur').textContent = exFmt(au.currentTime); if (au.duration) $('#exSeek').value = Math.round(au.currentTime / au.duration * 1000); save(false); };
  $('#exPlay').onclick = () => { if (au.paused) au.play(); else au.pause(); };
  $('#exPrev').onclick = () => { if (exAudio.i > 0) exPlay(exAudio.list, exAudio.i - 1); };
  $('#exNext').onclick = () => { if (exAudio.i < exAudio.list.length - 1) exPlay(exAudio.list, exAudio.i + 1); };
  $('#exSeek').oninput = (e) => { if (au.duration) au.currentTime = au.duration * e.target.value / 1000; };
  $('#exSpeed').onclick = () => { const s = speeds[(speeds.indexOf(au.playbackRate) + 1) % speeds.length]; au.playbackRate = s; localStorage.setItem('lectern.auSpeed', String(s)); $('#exSpeed').textContent = s + '×'; };
  $('#exClose').onclick = () => { save(true); au.pause(); au.removeAttribute('src'); bar.remove(); document.body.classList.remove('ex-has-bar'); exAudio = null; if (state.view && state.view.type === 'explore') renderExplore(true); };
  if ('mediaSession' in navigator) {
    try {
      navigator.mediaSession.metadata = new MediaMetadata({ title: n.title, artist: n.artist || '', album: '' });
      navigator.mediaSession.setActionHandler('play', () => au.play());
      navigator.mediaSession.setActionHandler('pause', () => au.pause());
      navigator.mediaSession.setActionHandler('previoustrack', () => $('#exPrev').click());
      navigator.mediaSession.setActionHandler('nexttrack', () => $('#exNext').click());
    } catch { /* sem media session */ }
  }
  if (state.view && state.view.type === 'explore') renderExplore(true);
}
