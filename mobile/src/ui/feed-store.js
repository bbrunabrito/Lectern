// Listas do Explorar (notícias, fotos, áudio) guardadas no aparelho (IndexedDB): a aba abre na hora com o que
// foi visto da última vez, e funciona sem internet. A rede atualiza por cima, sem apagar a lista enquanto carrega.
const DB = 'lectern-feeds';
const STORE = 'lists';
const SIZE_KEY = 'lectern.feedSize'; // { nome: bytes aproximados }, para a tela de Armazenamento

let dbP = null;
function db() {
  if (!dbP) {
    dbP = new Promise((res, rej) => {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(STORE);
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    dbP.catch(() => { dbP = null; });
  }
  return dbP;
}
async function get(name) {
  const d = await db();
  return new Promise((res) => { const q = d.transaction(STORE).objectStore(STORE).get(name); q.onsuccess = () => res(q.result); q.onerror = () => res(undefined); });
}
async function put(name, v) {
  const d = await db();
  return new Promise((res) => { const t = d.transaction(STORE, 'readwrite'); t.objectStore(STORE).put(v, name); t.oncomplete = () => res(true); t.onerror = () => res(false); });
}

const readSizes = () => { try { return JSON.parse(localStorage.getItem(SIZE_KEY) || '{}'); } catch { return {}; } };
export const feedSavedSize = () => Object.values(readSizes()).reduce((s, n) => s + n, 0);

export async function feedClearSaved() {
  try { const d = await db(); await new Promise((res) => { const t = d.transaction(STORE, 'readwrite'); t.objectStore(STORE).clear(); t.oncomplete = res; t.onerror = res; }); } catch {}
  try { localStorage.removeItem(SIZE_KEY); } catch {}
}

async function save(name, L) {
  const v = { key: L.key, items: L.items, cursors: L.cursors, done: L.done, at: L.at };
  try {
    await put(name, v);
    const sizes = readSizes(); sizes[name] = JSON.stringify(v).length; localStorage.setItem(SIZE_KEY, JSON.stringify(sizes));
  } catch { /* sem espaço: a lista vale só nesta sessão */ }
}

const keyOf = (n) => n.courseId + ':' + n.id;
const hydrated = new Set();

// Carrega páginas dos canais `chs` para o estado `L` (items, cursors, done, loading, more, error, at, key, filter).
// `page(canal, offsetId)` devolve { items, nextOffset, done }. Sem `more` = atualizar a primeira página.
export async function loadPaged(L, name, { chs, page, more = false, force = false, onChange, fresh }) {
  const key = chs.map((c) => c.id).join(',');
  if (!chs.length || L.loading || L.more) return;
  // Primeira vez nesta sessão: mostra a lista guardada antes de ir à rede.
  if (!hydrated.has(name)) {
    hydrated.add(name);
    try {
      const s = await get(name);
      if (s && s.key === key && Array.isArray(s.items) && !L.items.length) {
        Object.assign(L, { key: s.key, items: s.items, cursors: s.cursors || {}, done: s.done || {}, at: s.at || 0 });
        onChange();
      }
    } catch {}
  }
  if (!more && !force && key === L.key && L.items.length && Date.now() - L.at < fresh) return;
  if (L.key !== key) { L.items = []; L.cursors = {}; L.done = {}; L.key = key; L.filter = ''; }
  L.loading = !more; L.more = more; L.error = '';
  onChange();
  const got = []; const cursors = {}; const done = {}; const failed = new Set();
  let lastErr = '';
  await Promise.all(chs.map(async (c) => {
    if (more && L.done[c.id]) return;
    try {
      const r = await page(c.id, more ? L.cursors[c.id] || 0 : 0);
      cursors[c.id] = r.nextOffset; done[c.id] = !!r.done;
      got.push(...r.items);
    } catch (e) { failed.add(c.id); lastErr = String((e && e.message) || e); }
  }));
  const okAny = failed.size < chs.filter((c) => !(more && L.done[c.id])).length;
  if (okAny) {
    // Atualizar: troca a lista dos canais que responderam; os que falharam mantêm o que já havia.
    const base = more ? L.items : L.items.filter((n) => failed.has(n.courseId));
    const have = new Set(base.map(keyOf));
    L.items = base.concat(got.filter((n) => !have.has(keyOf(n)) && (have.add(keyOf(n)), true)));
    for (const id of Object.keys(cursors)) { L.cursors[id] = cursors[id]; L.done[id] = done[id]; }
    L.at = Date.now();
    save(name, L);
  }
  L.loading = false; L.more = false;
  if (!okAny) L.error = lastErr || 'erro';
  onChange();
}
