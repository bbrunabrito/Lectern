'use strict';
// Aviso de versão nova do desktop: olha a "versão mais recente" das releases do repositório no GitHub.
// Usa o redirecionamento de /releases/latest (não tem o limite de 60 consultas por hora da API sem login).
// Só vale tag `desktop-vX.Y.Z`; a release marcada como mais recente no GitHub é a que conta.
const REPO = 'bbrunabrito/Lectern';
const LATEST = `https://github.com/${REPO}/releases/latest`;
const TAG_URL = new RegExp(`^https://github\\.com/${REPO.replace('/', '\\/')}/releases/tag/desktop-v(\\d+\\.\\d+\\.\\d+)$`);

const num = (v) => String(v).split('.').map((x) => parseInt(x, 10) || 0);
function newer(a, b) {
  const x = num(a), y = num(b);
  for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); }
  return false;
}

// Recebe o endereço para onde /releases/latest redireciona; devolve { name, url, notes } se for versão maior.
function pickUpdate(location, current) {
  const m = TAG_URL.exec(String(location || ''));
  return m && newer(m[1], current) ? { name: m[1], url: m[0], notes: '' } : null;
}

async function checkUpdate(current, fetchImpl = fetch) {
  try {
    const r = await fetchImpl(LATEST, { method: 'HEAD', redirect: 'manual', headers: { 'User-Agent': 'Lectern' }, signal: AbortSignal.timeout(6000) });
    return pickUpdate(r.headers.get('location'), current);
  } catch { return null; } // sem rede: sem aviso
}

module.exports = { checkUpdate, pickUpdate, newer, REPO };
