// Utilidades para transformar mensagens de vídeo em "aulas".

function cleanTitle(caption, fileName, fallback) {
  let t = '';
  if (caption) {
    for (const line of String(caption).split(/\r?\n/)) {
      const l = line
        .replace(/https?:\/\/\S+/g, '')
        .replace(/(^|\s)#[\p{L}\p{N}_]+/gu, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (l.length >= 2) { t = l; break; }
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
    size: Number(doc.size) || 0,
    mime,
    hasThumb: !!(doc.thumbs && doc.thumbs.length),
  };
}

module.exports = { cleanTitle, naturalCompare, sortLessons, messageToLesson };
