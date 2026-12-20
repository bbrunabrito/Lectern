// Utilidades para transformar mensagens de vídeo em "aulas".

function cleanTitle(caption, fileName, fallback) {
  let t = '';
  if (caption) {
    for (const line of String(caption).split(/\r?\n/)) {
      const l = line
        .replace(/https?:\/\/\S+/g, '')
        .replace(/(^|\s)#[\p{L}\p{N}_]+/gu, ' ')
        .replace(/[​-‏⁠﻿]/g, '')
        .replace(/^\s*=\s*/, '')
        .replace(/\s*[-–—]?\s*indexado por\s+@\S+.*$/i, '')
        .replace(/\s+/g, ' ')
        .trim();
      // linhas genéricas ("ext", "Dia 3") não servem de título: segue para a próxima
      if (l.length >= 2 && !/^(ext|extra|dia \d+|m[oó]dulo \d+)$/i.test(l)) { t = l; break; }
    }
  }
  if (!t && fileName) {
    t = String(fileName).replace(/\.[a-z0-9]{2,4}$/i, '').replace(/[_.]+/g, ' ').replace(/\s+/g, ' ').trim();
  }
  if (!t) t = fallback;
  if (t.length > 120) t = t.slice(0, 117) + '…';
  return t;
}

function naturalCompare(a, b) {
  return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });
}

// mode: 'chrono' (mais antiga primeiro) | 'natural' (por título, "Aula 2" antes de "Aula 10")
function sortLessons(lessons, mode) {
  const arr = lessons.slice();
  if (mode === 'natural') arr.sort((a, b) => naturalCompare(a.title, b.title) || a.id - b.id);
  else arr.sort((a, b) => a.id - b.id);
  return arr;
}

// Converte uma Api.Message do GramJS em um objeto de aula simples (serializável).
function messageToLesson(m, courseId) {
  const doc = m && m.media && m.media.document;
  if (!doc) return null;
  const attrs = doc.attributes || [];
  const v = attrs.find((a) => a.className === 'DocumentAttributeVideo');
  const f = attrs.find((a) => a.className === 'DocumentAttributeFilename');
  const mime = doc.mimeType || '';
  if (!v && !mime.startsWith('video/')) return null;
  const fileName = f ? f.fileName : '';
  return {
    id: m.id,
    courseId,
    date: m.date,
    title: cleanTitle(m.message, fileName, ''),
    caption: m.message || '',
    fileName,
    duration: v ? Math.round(Number(v.duration) || 0) : 0,
    h: v ? Number(v.h) || 0 : 0,
    size: Number(doc.size) || 0,
    mime,
    hasThumb: !!(doc.thumbs && doc.thumbs.length),
  };
}

// Quadrinhos: arquivos .cbz / .cbr / .pdf enviados como documento no Telegram.
const COMIC_EXT_RE = /\.(cbz|cbr|pdf|epub)$/i;

function comicFormat(fileName, mime = '') {
  const ext = (COMIC_EXT_RE.exec(String(fileName || '')) || [])[1];
  if (ext) return ext.toLowerCase();
  if (mime === 'application/vnd.comicbook+zip') return 'cbz';
  if (mime === 'application/x-cbr') return 'cbr';
  if (mime === 'application/pdf') return 'pdf';
  if (mime === 'application/epub+zip') return 'epub';
  return null;
}

// Converte uma mensagem em edição de quadrinho, ou null se não for quadrinho.
function messageToComic(m, courseId) {
  const doc = m && m.media && m.media.document;
  if (!doc) return null;
  const attrs = doc.attributes || [];
  const f = attrs.find((a) => a.className === 'DocumentAttributeFilename');
  const fileName = f ? f.fileName : '';
  const format = comicFormat(fileName, doc.mimeType || '');
  if (!format) return null;
  return {
    id: m.id,
    courseId,
    date: m.date,
    title: cleanTitle(m.message, fileName, ''),
    caption: m.message || '',
    fileName,
    format,
    size: Number(doc.size) || 0,
    mime: doc.mimeType || '',
  };
}

// Converte uma mensagem de canal de notícias em item do feed (texto, foto e links), ou null se não tiver nada para ler.
const URL_RE = /https?:\/\/[^\s<>"')\]]+/g;
function messageToNews(m, courseId) {
  if (!m || m.action) return null; // mensagens de serviço (fixou, entrou, ...)
  const text = String(m.message || '').replace(/\r/g, '').trim();
  const media = m.media || {};
  const web = media.className === 'MessageMediaWebPage' && media.webpage && media.webpage.className === 'WebPage' ? media.webpage : null;
  const hasPhoto = !!(m.photo || (media.className === 'MessageMediaPhoto' && media.photo) || (web && web.photo));
  const hasVideo = !!(media.document && String(media.document.mimeType || '').startsWith('video/'));
  if (!text && !web && !hasPhoto) return null;
  const links = [];
  const add = (u) => { u = String(u || '').replace(/[.,;:!?]+$/, ''); if (/^https?:\/\//i.test(u) && !links.includes(u)) links.push(u); };
  for (const e of m.entities || []) {
    if (e.className === 'MessageEntityTextUrl') add(e.url);
    else if (e.className === 'MessageEntityUrl') add(text.slice(e.offset, e.offset + e.length));
  }
  for (const u of text.match(URL_RE) || []) add(u);
  if (web && web.url) add(web.url);
  const lines = text.split('\n').map((x) => x.trim());
  const head = lines.find((x) => x && !/^https?:\/\/\S+$/.test(x)) || (web && web.title) || '';
  const title = head.replace(/^[\p{Extended_Pictographic}\s*_#>-]+/u, '').slice(0, 160) || head.slice(0, 160);
  const body = text.slice(text.indexOf(head) + head.length).trim();
  let host = '';
  try { host = new URL(links[0] || '').hostname.replace(/^www\./, ''); } catch {}
  return {
    id: m.id,
    courseId,
    date: m.date,
    title,
    body,
    summary: (body || (web && web.description) || '').replace(/\s+/g, ' ').slice(0, 220),
    links: links.slice(0, 8),
    host,
    hasPhoto,
    hasVideo,
    views: Number(m.views) || 0,
    group: m.groupedId ? String(m.groupedId) : '',
  };
}

// Áudio (podcast, audiolivro, música): documento com atributo de áudio, ou mime audio/*.
function messageToAudio(m, courseId) {
  const doc = m && m.media && m.media.document;
  if (!doc) return null;
  const attrs = doc.attributes || [];
  const a = attrs.find((x) => x.className === 'DocumentAttributeAudio');
  const f = attrs.find((x) => x.className === 'DocumentAttributeFilename');
  const mime = doc.mimeType || '';
  if (!a && !mime.startsWith('audio/')) return null;
  if (a && a.voice) return null; // recado de voz não é faixa
  const fileName = f ? f.fileName : '';
  const base = String(a && a.title || '').trim() || cleanTitle(m.message, fileName, '') || fileName || ('Áudio ' + m.id);
  return {
    id: m.id,
    courseId,
    date: m.date,
    title: base.slice(0, 160),
    artist: String(a && a.performer || '').trim().slice(0, 120),
    duration: a ? Math.round(Number(a.duration) || 0) : 0,
    size: Number(doc.size) || 0,
    mime,
    fileName,
  };
}

// Foto (mensagem de foto ou imagem enviada como arquivo), ou null.
function messageToPhoto(m, courseId) {
  if (!m) return null;
  const media = m.media || {};
  const doc = media.document;
  const isDocImg = !!(doc && String(doc.mimeType || '').startsWith('image/') && !(doc.attributes || []).some((x) => x.className === 'DocumentAttributeSticker' || x.className === 'DocumentAttributeAnimated'));
  const photo = m.photo || (media.className === 'MessageMediaPhoto' && media.photo) || null;
  if (!photo && !isDocImg) return null;
  let w = 0, h = 0;
  if (photo && photo.sizes) { const big = photo.sizes.filter((x) => x.w).sort((x, y) => y.w - x.w)[0]; if (big) { w = big.w; h = big.h; } }
  if (isDocImg) { const at = (doc.attributes || []).find((x) => x.className === 'DocumentAttributeImageSize'); if (at) { w = at.w; h = at.h; } }
  return { id: m.id, courseId, date: m.date, caption: String(m.message || '').trim().slice(0, 300), w, h, file: isDocImg, size: isDocImg ? Number(doc.size) || 0 : 0, group: m.groupedId ? String(m.groupedId) : '' };
}

module.exports = { cleanTitle, naturalCompare, sortLessons, messageToLesson, comicFormat, messageToComic, messageToNews, messageToAudio, messageToPhoto };
