// Capas dos quadrinhos: a primeira página, em miniatura, guardada no aparelho.
// Limites para não pesar: só por escolha do usuário e no Wi-Fi, só o que aparece na tela, um download por vez,
// arquivos grandes são ignorados e há um teto de dados por sessão. Quadrinhos já baixados ganham capa sem baixar nada.
import { Capacitor, registerPlugin } from '@capacitor/core';
import { cacheGet } from './comic-cache.js';

const NAME = 'lectern-covers';
const IDX = 'lectern.coverIdx';
const PREF = 'lectern.comicCovers'; // 'wifi' (padrão) ou 'off'
const MAX_COVERS = 600; // ~30 KB cada: cerca de 18 MB no máximo
const MAX_FILE = 150 * 1024 * 1024; // não baixa quadrinho maior que isso só para ter capa
const SESSION_BUDGET = 500 * 1024 * 1024; // teto de dados gastos com capas desde que o app abriu
const THUMB_W = 220;
const url = (key) => 'https://localhost/__cover/' + encodeURIComponent(key);
const ok = () => typeof caches !== 'undefined';

const readIdx = () => { try { return JSON.parse(localStorage.getItem(IDX) || '{}'); } catch { return {}; } };
const writeIdx = (i) => { try { localStorage.setItem(IDX, JSON.stringify(i)); } catch {} };

export const getCoverMode = () => (localStorage.getItem(PREF) === 'off' ? 'off' : 'wifi');
export const setCoverMode = (m) => { try { localStorage.setItem(PREF, m === 'off' ? 'off' : 'wifi'); } catch {} window.dispatchEvent(new Event('lectern:covers')); };

// Wi-Fi (ou cabo, sem tarifa por uso). No Android quem responde é o plugin nativo `Net`: o WebView diz "unknown" até no Wi-Fi.
// Fora do Android usa a API do navegador e, se ela não disser o tipo, não arrisca gastar dados móveis.
const nativeNet = Capacitor.getPlatform() === 'android' ? registerPlugin('Net') : null;
let netAt = 0, netVal = false;
export async function onWifi() {
  if (Date.now() - netAt < 4000) return netVal;
  let v = false;
  if (nativeNet) { try { v = !!(await nativeNet.status()).wifi; } catch { v = false; } }
  else { const c = navigator.connection; v = !!c && !c.saveData && (c.type === 'wifi' || c.type === 'ethernet'); }
  netAt = Date.now(); netVal = v;
  return v;
}

export function coverCount() { return Object.keys(readIdx()).length; }
export async function coverClear() {
  try { if (ok()) await caches.delete(NAME); } catch {}
  writeIdx({});
  urls.clear();
  failed.clear();
}

const urls = new Map(); // key -> blob URL já criada nesta sessão
const failed = new Set(); // quadrinhos sem capa possível (sem imagens, ilegível): não tenta de novo
let spent = 0;

async function readStored(key) {
  if (urls.has(key)) return urls.get(key);
  if (!ok()) return null;
  try {
    const r = await (await caches.open(NAME)).match(url(key));
    if (!r) return null;
    const u = URL.createObjectURL(await r.blob());
    urls.set(key, u);
    return u;
  } catch { return null; }
}

async function store(key, blob) {
  if (!ok()) return;
  try {
    const c = await caches.open(NAME);
    await c.put(url(key), new Response(blob, { headers: { 'Content-Type': 'image/jpeg' } }));
    const idx = readIdx();
    idx[key] = Date.now();
    const keys = Object.keys(idx);
    if (keys.length > MAX_COVERS) {
      for (const k of keys.sort((a, b) => idx[a] - idx[b]).slice(0, keys.length - MAX_COVERS)) { await c.delete(url(k)); delete idx[k]; }
    }
    writeIdx(idx);
  } catch { /* sem espaço: a capa só vale nesta sessão */ }
}

// Reduz a imagem/canvas da primeira página para uma miniatura JPEG.
export function toThumb(src, w, h) {
  const scale = Math.min(1, THUMB_W / w);
  const cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.round(w * scale));
  cv.height = Math.max(1, Math.round(h * scale));
  cv.getContext('2d').drawImage(src, 0, 0, cv.width, cv.height);
  return new Promise((res) => cv.toBlob((b) => res(b), 'image/jpeg', 0.72));
}

// ---------- fila ----------
// Um de cada vez, só do que ainda está na tela. `job` = { key, size, format, visible(), busy(), download(), extract(bytes) }
const queue = [];
let running = false;

async function pump() {
  if (running) return;
  running = true;
  try {
    while (queue.length) {
      const job = queue.shift();
      if (!job.visible()) { job.settle(null); continue; }
      if (job.busy()) { job.settle(null); continue; } // leitor aberto: não disputa a conexão
      let bytes = null;
      let fromDisk = false;
      try { bytes = await cacheGet(job.key); fromDisk = !!bytes; } catch {}
      if (!bytes) {
        if (getCoverMode() === 'off' || !(await onWifi())) { job.settle(null); continue; }
        if (job.ranged) { // CBZ: só o índice e a primeira página, qualquer que seja o tamanho do arquivo
          try {
            const blob = await job.ranged();
            if (blob) { await store(job.key, blob); const u = URL.createObjectURL(blob); urls.set(job.key, u); job.settle(u); await new Promise((r) => setTimeout(r, 150)); continue; }
          } catch {}
          if (!job.visible()) { job.settle(null); continue; }
        }
        if (job.size > MAX_FILE || spent + (job.size || 0) > SESSION_BUDGET) { job.settle(null); continue; }
        if (!job.visible()) { job.settle(null); continue; }
        try {
          const raw = await job.download();
          bytes = raw instanceof Uint8Array ? raw : new Uint8Array(raw);
          spent += bytes.byteLength;
        } catch { job.settle(null); continue; }
      }
      try {
        const blob = await job.extract(bytes);
        if (!blob) throw new Error('sem capa');
        await store(job.key, blob);
        const u = URL.createObjectURL(blob);
        urls.set(job.key, u);
        job.settle(u);
      } catch { failed.add(job.key); job.settle(null); }
      if (!fromDisk) await new Promise((r) => setTimeout(r, 150)); // respiro entre downloads
    }
  } finally { running = false; }
}

// Só o que já está guardado (sem baixar nada): para a biblioteca e a tela Início.
export function peekCover(key) { return readStored(key); }

// Devolve a URL da capa (ou null). `peek` só olha o que já existe, sem baixar nada.
export async function getCover(job, { peek = false } = {}) {
  if (job.format === 'epub') return null;
  const have = await readStored(job.key);
  if (have || peek) return have;
  if (failed.has(job.key)) return null;
  return new Promise((resolve) => {
    queue.push({ ...job, settle: resolve });
    pump();
  });
}
