// Cache automático de imagens do Explorar (fotos das notícias, miniaturas e fotos da galeria), guardado no aparelho
// pelo Cache API do WebView. Cada categoria tem seu índice (tamanho e último uso); quando o total das categorias
// passa do limite escolhido nas Configurações, saem primeiro as menos usadas, de qualquer categoria.
// Os quadrinhos baixados continuam em comic-cache.js, com limite próprio.
export const BUCKETS = ['news', 'photos'];
const LIMIT_KEY = 'lectern.mcLimit';
export const LIMITS = [100, 300, 1024]; // MB
const DEFAULT_LIMIT = 300;
const cacheName = (b) => 'lectern-mc-' + b;
const idxKey = (b) => 'lectern.mc.' + b;
const url = (b, key) => 'https://localhost/__mc/' + b + '/' + encodeURIComponent(key);
const ok = () => typeof caches !== 'undefined';

const readIdx = (b) => { try { return JSON.parse(localStorage.getItem(idxKey(b)) || '{}'); } catch { return {}; } };
const writeIdx = (b, i) => { try { localStorage.setItem(idxKey(b), JSON.stringify(i)); } catch {} };

export function mcLimitMb() { const v = Number(localStorage.getItem(LIMIT_KEY)); return LIMITS.includes(v) ? v : DEFAULT_LIMIT; }
export function mcSetLimitMb(mb) { try { localStorage.setItem(LIMIT_KEY, String(mb)); } catch {} return trim(); }

// Último uso só é gravado de tempos em tempos: rolar uma grade lê dezenas de itens seguidos.
const touched = {};
let touchT = null;
function touch(b, key) {
  (touched[b] ||= new Set()).add(key);
  if (touchT) return;
  touchT = setTimeout(() => {
    touchT = null;
    const now = Date.now();
    for (const [bk, keys] of Object.entries(touched)) {
      const idx = readIdx(bk);
      keys.forEach((k) => { if (idx[k]) idx[k].at = now; });
      writeIdx(bk, idx); keys.clear();
    }
  }, 2000);
}

// Devolve um Blob guardado ou null.
export async function mcGet(b, key) {
  if (!ok() || !readIdx(b)[key]) return null;
  try {
    const r = await (await caches.open(cacheName(b))).match(url(b, key));
    if (!r) return null;
    touch(b, key);
    return await r.blob();
  } catch { return null; }
}

export async function mcPut(b, key, bytes, type = 'image/jpeg') {
  if (!ok()) return;
  const blob = bytes instanceof Blob ? bytes : new Blob([bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)], { type });
  if (blob.size > mcLimitMb() * 1024 * 1024 / 4) return;
  try {
    await (await caches.open(cacheName(b))).put(url(b, key), new Response(blob, { headers: { 'Content-Type': type } }));
    const idx = readIdx(b);
    idx[key] = { size: blob.size, at: Date.now() };
    writeIdx(b, idx);
    await trim();
  } catch { /* sem espaço: vale só nesta sessão */ }
}

// Apaga os menos usados (de todas as categorias) até caber no limite.
async function trim() {
  const limit = mcLimitMb() * 1024 * 1024;
  const all = [];
  const idx = {};
  for (const b of BUCKETS) { idx[b] = readIdx(b); for (const [k, e] of Object.entries(idx[b])) all.push([b, k, e]); }
  let total = all.reduce((s, x) => s + x[2].size, 0);
  if (total <= limit) return;
  all.sort((x, y) => x[2].at - y[2].at);
  const opened = {};
  for (const [b, k, e] of all) {
    if (total <= limit) break;
    try { opened[b] ||= await caches.open(cacheName(b)); await opened[b].delete(url(b, k)); } catch {}
    delete idx[b][k];
    total -= e.size;
  }
  for (const b of BUCKETS) writeIdx(b, idx[b]);
}

export function mcSize(b) { return Object.values(readIdx(b)).reduce((s, e) => s + e.size, 0); }
export function mcCount(b) { return Object.keys(readIdx(b)).length; }

export async function mcClear(b) {
  try { if (ok()) await caches.delete(cacheName(b)); } catch {}
  writeIdx(b, {});
}

// Blob guardado -> URL para <img>; senão baixa com `fetchBytes`, guarda e devolve a URL.
// `net` = pode usar a rede agora (Wi-Fi ou o usuário pediu). Sem rede e sem cache: null.
export async function mcImage(b, key, fetchBytes, net) {
  const have = await mcGet(b, key);
  if (have) return URL.createObjectURL(have);
  if (!net) return null;
  const buf = await fetchBytes();
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  mcPut(b, key, u8);
  return URL.createObjectURL(new Blob([u8], { type: 'image/jpeg' }));
}
