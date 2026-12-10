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

module.exports = { cleanTitle, naturalCompare, sortLessons, messageToLesson, comicFormat, messageToComic };
