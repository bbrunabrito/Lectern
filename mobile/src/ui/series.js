// Agrupa quadrinhos e livros por série a partir do nome do arquivo/legenda.
// "Dominó - Prodígios (2019) (Completa) (#05 ed).cbr" -> série "Dominó - Prodígios (2019)", edição 5.
// Só junta quando o nome que sobra é igual (sem acento/caixa); o que não segue o padrão fica como edição solta.
// Módulo puro (sem DOM), usado pela estante e pelos testes.

const EXT = /\.(cbz|cbr|cb7|pdf|epub)$/i;

// Marcas que não fazem parte do nome da série.
const NOISE = [
  /\((?:completa|completo|complete|one ?shot|oneshot|hq|digital|scan|pt-?br|portugu[eê]s|colorid[oa])\)/gi,
  /\[(?:[^\]]*)\]/g, // [grupo de scan], [PT-BR]
  /\((?:[^()]*?(?:hq|scans?|renegados|team|equipe|digital)[^()]*?)\)/gi, // (MdHQ-Renegados)
];

// Número da edição: (#05 ed), #05, nº 5, n. 5, ed. 5, edição 5, vol. 2, v2, cap 12, 012 no fim.
const NUM = [
  /\(#\s*(\d+(?:[.,]\d+)?)\s*(?:ed(?:i[cç][aã]o|s)?\.?)?\)/i,
  /(?:^|\s)#\s*(\d+(?:[.,]\d+)?)\b/i,
  /\b(?:n[ºo°]\.?|n\.|ed(?:i[cç][aã]o)?\.?|vol(?:ume)?\.?|v\.?|cap(?:[ií]tulo)?\.?|issue)\s*(\d+(?:[.,]\d+)?)\b/i,
  /\s(\d{1,4})\s*$/,
];

const fold = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export function parseSeries(raw) {
  let s = String(raw || '').replace(EXT, '').replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim();
  const title = s;
  // "Completa (#28 ed)": um arquivo só com a série inteira, não a edição 28
  const complete = /\((?:completa|completo|complete)\)/i.test(s);
  for (const re of NOISE) s = s.replace(re, ' ');
  let num = null;
  for (const re of NUM) {
    const m = re.exec(s);
    if (m) { num = Number(String(m[1]).replace(',', '.')); s = s.slice(0, m.index) + ' ' + s.slice(m.index + m[0].length); break; }
  }
  if (complete) num = null;
  let name = s.replace(/\(\s*\)/g, ' ').replace(/\s+/g, ' ').replace(/[\s\-–—:·|,.]+$/g, '').replace(/^[\s\-–—:·|,.]+/g, '').trim();
  if (!name) name = title;
  return { name, key: fold(name).replace(/[^a-z0-9]+/g, ' ').trim(), num, complete, title };
}

// items: [{...}] com title/fileName; devolve [{ key, name, items: [{ item, num }], complete }] na ordem em que
// cada série aparece primeiro na lista (a lista já vem ordenada pelo usuário).
export function groupSeries(items, titleOf = (x) => x.title || x.fileName) {
  const map = new Map();
  const out = [];
  for (const item of items) {
    const p = parseSeries(titleOf(item));
    let g = map.get(p.key);
    if (!g) { g = { key: p.key, name: p.name, items: [], complete: p.complete }; map.set(p.key, g); out.push(g); }
    g.items.push({ item, num: p.num, title: p.title });
  }
  for (const g of out) {
    g.items.sort((a, b) => (a.num ?? Infinity) - (b.num ?? Infinity) || String(a.title).localeCompare(String(b.title), 'pt', { numeric: true }));
  }
  return out;
}
