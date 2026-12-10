// Cache em disco dos quadrinhos já baixados (Cache API do WebView): reabrir não baixa de novo.
// Guarda no máximo LIMIT bytes; passando disso apaga os menos usados.
const NAME = 'lectern-comics';
const IDX = 'lectern.comicCache';
const LIMIT = 1.5 * 1024 * 1024 * 1024;
const url = (key) => 'https://localhost/__comic/' + encodeURIComponent(key);

const readIdx = () => { try { return JSON.parse(localStorage.getItem(IDX) || '{}'); } catch { return {}; } };
const writeIdx = (i) => { try { localStorage.setItem(IDX, JSON.stringify(i)); } catch {} };
const ok = () => typeof caches !== 'undefined';

export async function cacheGet(key) {
  if (!ok()) return null;
  try {
    const c = await caches.open(NAME);
    const r = await c.match(url(key));
    if (!r) return null;
    const bytes = new Uint8Array(await r.arrayBuffer());
    const idx = readIdx();
    if (idx[key]) { idx[key].at = Date.now(); writeIdx(idx); }
    return bytes;
  } catch { return null; }
}

export async function cachePut(key, bytes) {
  if (!ok() || bytes.byteLength > LIMIT) return;
  try {
    const c = await caches.open(NAME);
    await c.put(url(key), new Response(bytes));
    const idx = readIdx();
    idx[key] = { size: bytes.byteLength, at: Date.now() };
    let total = Object.values(idx).reduce((s, e) => s + e.size, 0);
    for (const k of Object.keys(idx).sort((a, b) => idx[a].at - idx[b].at)) {
      if (total <= LIMIT) break;
      if (k === key) continue;
      await c.delete(url(k));
      total -= idx[k].size;
      delete idx[k];
    }
    writeIdx(idx);
  } catch { /* sem espaço ou sem suporte: segue sem cache */ }
}

export function cacheSize() {
  return Object.values(readIdx()).reduce((s, e) => s + e.size, 0);
}

// Espaço usado por canal (a chave é "<canal>:<edição>") e limpeza de um canal só.
export function cacheByCourse() {
  const out = {};
  for (const [k, e] of Object.entries(readIdx())) { const cid = k.slice(0, k.lastIndexOf(':')); out[cid] = (out[cid] || 0) + e.size; }
  return out;
}
export async function cacheClearCourse(cid) {
  const idx = readIdx();
  try {
    const c = ok() ? await caches.open(NAME) : null;
    for (const k of Object.keys(idx)) if (k.slice(0, k.lastIndexOf(':')) === String(cid)) { if (c) await c.delete(url(k)); delete idx[k]; }
  } catch {}
  writeIdx(idx);
}

export async function cacheClear() {
  try { if (ok()) await caches.delete(NAME); } catch {}
  writeIdx({});
}

export function fmtBytes(n) {
  if (n >= 1024 ** 3) return (n / 1024 ** 3).toFixed(1) + ' GB';
  if (n >= 1024 ** 2) return Math.round(n / 1024 ** 2) + ' MB';
  return Math.round(n / 1024) + ' KB';
}
