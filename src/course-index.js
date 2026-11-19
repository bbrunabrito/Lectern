// Índice do curso: mensagem fixada no canal com a estrutura do curso, por exemplo
//
//   Documents
//   #Doc001
//   = 02 O Método GUIA
//   == Os Fundamentos da Metodologia
//   #F002 #F003 #F004
//
// Os níveis são marcados por "=", "==", "===" (às vezes "🪿=>", "🪿=>🪿=>").
// Cada tag (#F002) aponta para a aula cuja legenda começa com a mesma tag.

const TAG_RE = /#([A-Za-z]+\d{2,})\b/g;
const HEAD_RE = /^\s*((?:[^\p{L}\p{N}\s#=]*=+>?\s*)+)(.*)$/u;

const normTag = (t) => String(t).replace(/^#/, '').toUpperCase();

function tagsIn(text) {
  return [...String(text || '').matchAll(TAG_RE)].map((m) => normTag(m[1]));
}

// Uma mensagem é índice quando tem várias tags numeradas e cabeçalhos "=" (ou a lista "#Doc001").
function isIndexText(text) {
  if (!text) return false;
  const tags = tagsIn(text);
  if (tags.length < 3) return false;
  const heads = String(text).split(/\r?\n/).filter((l) => HEAD_RE.test(l) && /=/.test(HEAD_RE.exec(l)[1])).length;
  return heads >= 1 || tags.some((t) => /^DOC\d/.test(t));
}

// Retorna {TAG: {section, sub}} a partir do texto do índice.
function parseIndex(text) {
  const stack = []; // stack[nível] = título
  const raw = []; // [{tag, path: [títulos por nível]}]
  const levels = new Set();
  for (const line of String(text || '').split(/\r?\n/)) {
    const h = HEAD_RE.exec(line);
    if (h && /=/.test(h[1])) {
      const title = h[2].replace(TAG_RE, '').replace(/\s+/g, ' ').trim();
      if (title) {
        const level = (h[1].match(/=/g) || []).length;
        stack[level] = title;
        stack.length = level + 1;
        levels.add(level);
        continue;
      }
    }
    for (const tag of tagsIn(line)) {
      if (/^DOC\d/.test(tag)) continue;
      raw.push({ tag, path: stack.slice() });
    }
  }
  const sorted = [...levels].sort((a, b) => a - b);
  const [top, second] = sorted;
  const map = {};
  for (const { tag, path } of raw) {
    if (map[tag]) continue;
    map[tag] = { section: (top != null && path[top]) || '', sub: (second != null && path[second]) || '' };
  }
  return map;
}

// Primeira tag da legenda de uma aula (ex.: "#F013 1. Motivação" -> "F013").
function lessonTag(caption) {
  const t = tagsIn(caption).find((x) => !/^DOC\d/.test(x));
  return t || null;
}

module.exports = { isIndexText, parseIndex, lessonTag, tagsIn };
