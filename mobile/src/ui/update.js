// Aviso de atualização: o APK é distribuído fora da loja, então o app consulta um version.json
// publicado na hospedagem do projeto e avisa quando há uma versão mais nova.
const BASE = 'https://lectern-sync-wa.web.app';
const DOWNLOAD = 'https://github.com/wanderalvess/Lectern-fork/releases/latest';
const EVERY = 6 * 3600 * 1000;

export const currentVersion = () => ({ code: typeof __APP_VERSION_CODE__ === 'number' ? __APP_VERSION_CODE__ : 0, name: typeof __APP_VERSION_NAME__ === 'string' ? __APP_VERSION_NAME__ : '' });

// Devolve {code, name, url, notes} se houver versão mais nova; senão null. `force` ignora o intervalo.
export async function checkUpdate(force = false) {
  const last = Number(localStorage.getItem('lectern-upd-at') || 0);
  if (!force && Date.now() - last < EVERY) return JSON.parse(localStorage.getItem('lectern-upd') || 'null');
  try {
    const ctl = new AbortController();
    const to = setTimeout(() => ctl.abort(), 6000);
    const r = await fetch(BASE + '/version.json?t=' + Date.now(), { cache: 'no-store', signal: ctl.signal });
    clearTimeout(to);
    if (!r.ok) throw new Error('http ' + r.status);
    const j = await r.json();
    const upd = Number(j.versionCode) > currentVersion().code ? { code: Number(j.versionCode), name: String(j.versionName || ''), url: String(j.url || DOWNLOAD), notes: String(j.notes || '') } : null;
    localStorage.setItem('lectern-upd-at', String(Date.now()));
    localStorage.setItem('lectern-upd', JSON.stringify(upd));
    return upd;
  } catch {
    return JSON.parse(localStorage.getItem('lectern-upd') || 'null');
  }
}
