const { EventEmitter } = require('events');
const http = require('http');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { Readable } = require('stream');
const { pipeline } = require('stream/promises');
const { naturalCompare } = require('../core/lessons');
const { translate, APP_NAME } = require('../renderer/i18n');

// Google Drive como fonte de cursos: cada pasta que a pessoa adiciona vira um módulo.
// Vídeos viram aulas (subpastas viram seções) e os demais arquivos viram materiais.
//
// Login: OAuth "app para computador" com redirecionamento para 127.0.0.1 + PKCE.
// Escopo drive.readonly (somente leitura) — necessário para navegar em "Compartilhados
// comigo"; o app só lista e abre as pastas que a pessoa escolher.

const SCOPE = 'https://www.googleapis.com/auth/drive.readonly';
const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const API = 'https://www.googleapis.com/drive/v3';
const FOLDER = 'application/vnd.google-apps.folder';
const SHORTCUT = 'application/vnd.google-apps.shortcut';
const PREFIX = 'gd:';
const CACHE_TTL = 30 * 60 * 1000;
// Uma pasta por consulta: juntar várias com "OR" deixa o Drive devolver resultados
// incompletos (e diferentes a cada vez). Compensamos com muitas consultas em paralelo.
const BATCH = 1;
const PARALLEL = 32;
const CHUNK = 2 * 1024 * 1024; // pedaço de vídeo
const CHUNK_AHEAD = 3; // pedaços baixados à frente do player
const CHUNK_CACHE_BYTES = 128 * 1024 * 1024;
const FILE_FIELDS = 'id,name,mimeType,parents,size,thumbnailLink,createdTime,videoMediaMetadata(durationMillis),shortcutDetails(targetId,targetMimeType),capabilities(canDownload),driveId';

const htmlEsc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const isDriveId = (courseId) => String(courseId).startsWith(PREFIX);
const folderOf = (courseId) => String(courseId).slice(PREFIX.length);
const b64url = (buf) => buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const q = (s) => String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'");

// Fila: no máximo `max` tarefas ao mesmo tempo.
function limiter(max) {
  let active = 0;
  const queue = [];
  const next = () => {
    if (active >= max || !queue.length) return;
    active++;
    const { fn, res, rej } = queue.shift();
    fn().then(res, rej).finally(() => { active--; next(); });
  };
  return (fn) => new Promise((res, rej) => { queue.push({ fn, res, rej }); next(); });
}

// Executa fn em cada item com no máximo `limit` ao mesmo tempo.
async function mapLimit(items, limit, fn) {
  let i = 0;
  const worker = async () => { while (i < items.length) { const k = i++; await fn(items[k], k); } };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
}

class DriveError extends Error {
  constructor(message, status, reason) { super(message); this.status = status; this.reason = reason; }
}

class DriveService extends EventEmitter {
  constructor({ store, dataDir, openBrowser, fetchImpl }) {
    super();
    this.store = store;
    this.thumbDir = path.join(dataDir, 'thumbs');
    fs.mkdirSync(this.thumbDir, { recursive: true });
    this.openBrowser = openBrowser || (() => {});
    this.fetch = fetchImpl || ((...a) => fetch(...a));
    this._token = null; // {access, exp}
    this._refreshing = null;
    this._crawling = new Map();
    this._chunks = new Map(); // `${fileId}:${i}` -> Buffer (LRU)
    this._chunkBytes = 0;
    this._inflight = new Map();
    this._dl = limiter(6);
    if (!this.store.data.drive) this.store.data.drive = { folders: [] };
  }

  // ---------- configuração e login
  // Messages follow the language chosen in the app.
  t(key, vars) { return translate(this.store.data.settings.lang, key, vars); }

  hasCredentials() { return !!(this.store.getSecret('gClientId') && this.store.getSecret('gClientSecret')); }
  connected() { return !!this.store.getSecret('gRefresh'); }

  status() {
    return { hasCredentials: this.hasCredentials(), connected: this.connected(), email: this.store.data.drive.email || '', folders: this.store.data.drive.folders };
  }

  saveCredentials(clientId, clientSecret) {
    const id = String(clientId || '').trim();
    const secret = String(clientSecret || '').trim();
    if (!/\.apps\.googleusercontent\.com$/.test(id)) throw new Error(this.t('drv.badClientId'));
    if (secret.length < 10) throw new Error(this.t('drv.badSecret'));
    this.store.setSecret('gClientId', id);
    this.store.setSecret('gClientSecret', secret);
  }

  // Abre o navegador para a pessoa autorizar e espera o retorno em http://127.0.0.1:<porta>.
  connect({ timeoutMs = 5 * 60 * 1000 } = {}) {
    if (!this.hasCredentials()) return Promise.reject(new Error(this.t('drv.needCreds')));
    if (this._connecting) return this._connecting;
    const verifier = b64url(crypto.randomBytes(32));
    const challenge = b64url(crypto.createHash('sha256').update(verifier).digest());
    const state = b64url(crypto.randomBytes(16));
    this._connecting = new Promise((resolve, reject) => {
      let redirect = '';
      let timer;
      const finish = (err, val) => {
        clearTimeout(timer);
        server.close();
        this._connecting = null;
        err ? reject(err) : resolve(val);
      };
      const page = (res, title, msg) => {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(`<!doctype html><meta charset="utf-8"><title>${APP_NAME}</title><body style="font:16px system-ui;background:#0f1117;color:#e8eaf1;display:grid;place-items:center;height:90vh"><div><h2>${htmlEsc(title)}</h2><p>${htmlEsc(msg)}</p></div>`);
      };
      const server = http.createServer(async (req, res) => {
        const u = new URL(req.url, 'http://127.0.0.1');
        if (u.pathname !== '/') { res.writeHead(404); return res.end(); }
        if (u.searchParams.get('state') !== state) { page(res, this.t('oauth.badTitle'), this.t('oauth.badText')); return; }
        const err = u.searchParams.get('error');
        if (err) { page(res, this.t('oauth.deniedTitle'), this.t('oauth.closeTab')); return finish(new Error(err === 'access_denied' ? this.t('drv.denied') : err)); }
        try {
          const tok = await this._tokenRequest({
            grant_type: 'authorization_code',
            code: u.searchParams.get('code'),
            redirect_uri: redirect,
            code_verifier: verifier,
          });
          if (!tok.refresh_token) throw new Error(this.t('drv.noRefresh'));
          this.store.setSecret('gRefresh', tok.refresh_token);
          this._token = { access: tok.access_token, exp: Date.now() + (tok.expires_in || 3600) * 1000 };
          try {
            const about = await this._json(`${API}/about?fields=user(emailAddress,displayName)`);
            this.store.data.drive.email = (about.user && about.user.emailAddress) || '';
            this.store.save();
          } catch {}
          page(res, this.t('oauth.okTitle'), this.t('oauth.okText'));
          finish(null, this.status());
        } catch (e) {
          page(res, this.t('oauth.failTitle'), String(e.message || e));
          finish(e);
        }
      });
      server.on('error', (e) => finish(e));
      server.listen(0, '127.0.0.1', () => {
        redirect = `http://127.0.0.1:${server.address().port}`;
        const url = `${AUTH_URL}?${new URLSearchParams({
          client_id: this.store.getSecret('gClientId'),
          redirect_uri: redirect,
          response_type: 'code',
          scope: SCOPE,
          code_challenge: challenge,
          code_challenge_method: 'S256',
          access_type: 'offline',
          prompt: 'consent',
          state,
        })}`;
        this.openBrowser(url);
        timer = setTimeout(() => finish(new Error(this.t('drv.timeout'))), timeoutMs);
      });
    });
    return this._connecting;
  }

  async disconnect() {
    const rt = this.store.getSecret('gRefresh');
    if (rt) { try { await this.fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(rt)}`, { method: 'POST' }); } catch {} }
    this.store.delSecret('gRefresh');
    this._token = null;
    this.store.data.drive.email = '';
    this.store.save();
  }

  async _tokenRequest(params) {
    const body = new URLSearchParams({
      client_id: this.store.getSecret('gClientId'),
      client_secret: this.store.getSecret('gClientSecret'),
      ...params,
    });
    const r = await this.fetch(TOKEN_URL, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      if (j.error === 'invalid_grant') {
        // Token revogado ou expirado (apps em "Teste" no Google Cloud expiram em 7 dias).
        this.store.delSecret('gRefresh');
        this._token = null;
        this.emit('event', { type: 'drive-disconnected' });
        throw new DriveError(this.t('drv.expired'), 401, 'invalid_grant');
      }
      throw new DriveError(j.error_description || j.error || this.t('drv.loginErr', { status: r.status }), r.status, j.error);
    }
    return j;
  }

  async _accessToken(force) {
    if (!force && this._token && Date.now() < this._token.exp - 60000) return this._token.access;
    if (!this.connected()) throw new DriveError(this.t('drv.notConnected'), 401, 'not_connected');
    if (!this._refreshing) {
      this._refreshing = this._tokenRequest({ grant_type: 'refresh_token', refresh_token: this.store.getSecret('gRefresh') })
        .then((t) => { this._token = { access: t.access_token, exp: Date.now() + (t.expires_in || 3600) * 1000 }; return this._token.access; })
        .finally(() => { this._refreshing = null; });
    }
    return this._refreshing;
  }

  // Requisição autenticada (renova o token uma vez em caso de 401).
  async _req(url, { headers = {}, signal } = {}, retry = true) {
    const token = await this._accessToken();
    const r = await this.fetch(url, { headers: { ...headers, Authorization: `Bearer ${token}` }, signal });
    if (r.status === 401 && retry) { this._token = null; return this._req(url, { headers, signal }, false); }
    return r;
  }

  async _json(url, attempt = 0) {
    const r = await this._req(url);
    if ((r.status === 429 || r.status === 403 || r.status >= 500) && attempt < 5) {
      const j = await r.clone().json().catch(() => ({}));
      const reason = (j.error && j.error.errors && j.error.errors[0] && j.error.errors[0].reason) || '';
      if (r.status !== 403 || /rateLimit/i.test(reason)) {
        await new Promise((ok) => setTimeout(ok, (2 ** attempt) * 500 + Math.random() * 400));
        return this._json(url, attempt + 1);
      }
    }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      const e = (j.error && j.error.errors && j.error.errors[0]) || {};
      throw new DriveError((j.error && j.error.message) || this.t('drv.httpErr', { status: r.status }), r.status, e.reason);
    }
    return j;
  }

  async _list(query, { corpora = 'allDrives', driveId } = {}) {
    const out = [];
    let pageToken;
    do {
      const p = new URLSearchParams({
        q: query,
        fields: `nextPageToken,files(${FILE_FIELDS})`,
        pageSize: '1000',
        supportsAllDrives: 'true',
        includeItemsFromAllDrives: 'true',
        corpora,
      });
      if (driveId) p.set('driveId', driveId);
      if (pageToken) p.set('pageToken', pageToken);
      const j = await this._json(`${API}/files?${p}`);
      out.push(...(j.files || []));
      pageToken = j.nextPageToken;
    } while (pageToken);
    return out;
  }

  // ---------- navegação para escolher pastas
  // where: 'root' (Meu Drive) | 'shared' (Compartilhados comigo) | 'drives' (Drives compartilhados) | id de pasta
  async browse(where) {
    let items;
    if (where === 'drives') {
      const j = await this._json(`${API}/drives?pageSize=100&fields=drives(id,name)`);
      return (j.drives || []).map((d) => ({ id: d.id, name: d.name, kind: 'folder' })).sort((a, b) => naturalCompare(a.name, b.name));
    }
    if (where === 'shared') items = await this._list(`sharedWithMe = true and trashed = false and (mimeType = '${FOLDER}' or mimeType = '${SHORTCUT}')`, { corpora: 'user' });
    else items = await this._list(`'${q(where || 'root')}' in parents and trashed = false`, where === 'root' || !where ? { corpora: 'user' } : {});
    const out = [];
    for (const f of items) {
      const target = f.mimeType === SHORTCUT && f.shortcutDetails ? f.shortcutDetails : null;
      const mime = target ? target.targetMimeType : f.mimeType;
      if (mime === FOLDER) out.push({ id: target ? target.targetId : f.id, name: f.name, kind: 'folder', shortcut: !!target });
      else if (where !== 'shared') out.push({ id: f.id, name: f.name, kind: (mime || '').startsWith('video/') ? 'video' : 'file', size: Number(f.size) || 0 });
    }
    out.sort((a, b) => (a.kind === 'folder' ? 0 : 1) - (b.kind === 'folder' ? 0 : 1) || naturalCompare(a.name, b.name));
    return out;
  }

  addFolder(id, name) {
    const list = this.store.data.drive.folders;
    if (!list.some((f) => f.id === id)) list.push({ id, name: String(name || this.t('drv.folderDefault')), addedAt: Date.now() });
    this.store.save();
    return list;
  }

  removeFolder(id) {
    const d = this.store.data.drive;
    d.folders = d.folders.filter((f) => f.id !== id);
    delete this.store.data.lessons[PREFIX + id];
    delete this.store.data.counts[PREFIX + id];
    this.store.save();
    return d.folders;
  }

  // ---------- pastas = módulos
  listCourses() {
    const courses = this.store.data.drive.folders.map((f) => {
      const id = PREFIX + f.id;
      const cached = this.store.data.lessons[id];
      const items = cached ? cached.items : [];
      const meta = { duration: items.reduce((s, l) => s + (l.duration || 0), 0), modules: new Set(items.map((l) => l.section).filter(Boolean)).size };
      return { id, title: f.name, source: 'drive', index: true, count: cached ? items.length : null, meta, username: '', isGroup: false, participants: 0, hidden: !!((this.store.data.hidden || {})[id] || {}).on };
    });
    if (this.connected()) {
      (async () => {
        for (const c of courses) {
          if (c.count != null) continue;
          try {
            const { items } = await this._crawl(c.id);
            this.emit('event', { type: 'course-count', id: c.id, count: items.length });
          } catch (e) {
            this.emit('event', { type: 'course-count', id: c.id, count: null, error: e.message });
          }
        }
      })();
    }
    return courses;
  }

  // Percorre a pasta (e subpastas) montando aulas e materiais. Ordem: por pasta, nome natural.
  // Cursos grandes têm centenas de subpastas: a leitura é feita por nível, com muitas
  // consultas em paralelo (uma vez; depois fica em cache).
  _crawl(courseId) {
    if (this._crawling.has(courseId)) return this._crawling.get(courseId);
    const p = (async () => {
      const root = folderOf(courseId);
      const nodes = new Map([[root, { trail: [], files: [], folders: [] }]]);
      let level = [root];
      let videos = 0;
      let lastEmit = 0;
      const progress = (force) => {
        if (!force && Date.now() - lastEmit < 400) return;
        lastEmit = Date.now();
        this.emit('event', { type: 'drive-progress', courseId, folders: nodes.size, videos });
      };
      const shortcuts = [];
      while (level.length) {
        const groups = [];
        for (let i = 0; i < level.length; i += BATCH) groups.push(level.slice(i, i + BATCH));
        const next = [];
        await mapLimit(groups, PARALLEL, async (group) => {
          const inGroup = new Set(group);
          const parentsQ = group.map((id) => `'${q(id)}' in parents`).join(' or ');
          const items = await this._list(`(${parentsQ}) and trashed = false`);
          for (const f of items) {
            const parent = (f.parents || []).find((x) => inGroup.has(x)) || group[0];
            const node = nodes.get(parent);
            if (!node) continue;
            const isShortcut = f.mimeType === SHORTCUT && f.shortcutDetails;
            const mime = isShortcut ? f.shortcutDetails.targetMimeType : f.mimeType;
            if (mime === FOLDER) {
              const id = isShortcut ? f.shortcutDetails.targetId : f.id;
              if (nodes.has(id) || node.trail.length >= 8) continue;
              nodes.set(id, { trail: [...node.trail, f.name], files: [], folders: [] });
              node.folders.push({ id, name: f.name });
              next.push(id);
            } else if (isShortcut) {
              shortcuts.push({ node, targetId: f.shortcutDetails.targetId, name: f.name });
            } else if (!String(f.mimeType).startsWith('application/vnd.google-apps.')) { // ignora Docs/Planilhas nativos
              node.files.push(f);
              if (String(f.mimeType).startsWith('video/')) videos++;
            }
          }
          progress();
        });
        level = next;
      }
      // Atalhos para arquivos: busca os dados do arquivo de destino.
      await mapLimit(shortcuts, PARALLEL, async (sc) => {
        try {
          const t = await this._json(`${API}/files/${encodeURIComponent(sc.targetId)}?supportsAllDrives=true&fields=${FILE_FIELDS}`);
          sc.node.files.push({ ...t, name: sc.name });
        } catch {}
      });
      progress(true);

      // Pastas "invólucro" (sem vídeos e com uma única subpasta, ex.: "Cursos") não viram módulo:
      // os módulos passam a ser as subpastas de dentro.
      let skip = 0;
      for (let n = nodes.get(root); n && n.folders.length === 1 && !n.files.some((f) => String(f.mimeType).startsWith('video/')); n = nodes.get(n.folders[0].id)) skip++;

      // Monta a lista na ordem: arquivos da pasta, depois subpastas (nome natural).
      const lessons = [];
      const materials = [];
      const build = (id) => {
        const node = nodes.get(id);
        const trail = node.trail;
        node.files.sort((a, b) => naturalCompare(a.name, b.name));
        for (const f of node.files) {
          const base = {
            id: f.id,
            courseId,
            date: f.createdTime ? Math.floor(Date.parse(f.createdTime) / 1000) : 0,
            fileName: f.name,
            caption: trail.join(' › '),
            size: Number(f.size) || 0,
            mime: f.mimeType || '',
            blocked: !!(f.capabilities && f.capabilities.canDownload === false),
          };
          if ((f.mimeType || '').startsWith('video/')) {
            lessons.push({
              ...base,
              title: f.name.replace(/\.[a-z0-9]{2,4}$/i, '').replace(/[_]+/g, ' ').trim() || f.name,
              duration: f.videoMediaMetadata && f.videoMediaMetadata.durationMillis ? Math.round(Number(f.videoMediaMetadata.durationMillis) / 1000) : 0,
              hasThumb: !!f.thumbnailLink,
              thumb: f.thumbnailLink || '',
              depth: trail.length - skip,
              trailFrom: trail.slice(skip),
            });
          } else materials.push(base);
        }
        node.folders.sort((a, b) => naturalCompare(a.name, b.name));
        for (const sub of node.folders) build(sub.id);
      };
      build(root);
      // Pacote de cursos (ex.: Cursos/01 - Dash/aula.mp4): quase nenhum vídeo fica direto no 1º nível.
      // Aí o 1º nível vira categoria e o 2º vira módulo; senão o 1º nível é o módulo.
      const shallow = lessons.filter((l) => l.depth <= 1).length;
      const pack = lessons.length > 0 && shallow / lessons.length < 0.05 && lessons.some((l) => l.depth >= 2);
      for (const l of lessons) {
        const t = l.trailFrom;
        if (pack) { l.cat = t[0] || ''; l.section = t[1] || ''; l.sub = t[2] || ''; } else { l.section = t[0] || ''; l.sub = t[1] || ''; }
        delete l.depth; delete l.trailFrom;
      }
      lessons.forEach((l, i) => { l.order = i; });
      const entry = { items: lessons, materials, syncedAt: Date.now() };
      this.store.data.lessons[courseId] = entry;
      this.store.data.counts[courseId] = { n: lessons.length, at: Date.now() };
      this.store.save();
      return entry;
    })().finally(() => this._crawling.delete(courseId));
    this._crawling.set(courseId, p);
    return p;
  }

  // Com cache: devolve na hora e, se estiver velho, atualiza em segundo plano e avisa a interface.
  async _entry(courseId, refresh) {
    const c = this.store.data.lessons[courseId];
    if (!refresh && c && c.materials) {
      if (Date.now() - c.syncedAt > CACHE_TTL && !this._crawling.has(courseId)) {
        this._crawl(courseId).then((e) => {
          if (e.items.length !== c.items.length || e.materials.length !== c.materials.length) {
            this.emit('event', { type: 'course-updated', courseId, count: e.items.length });
          }
        }, () => {});
      }
      return c;
    }
    return this._crawl(courseId);
  }

  async getLessons(courseId, { refresh = false } = {}) { return (await this._entry(courseId, refresh)).items; }
  async getMaterials(courseId) { return (await this._entry(courseId, false)).materials; }

  // Quadrinhos (.cbz/.cbr/.pdf) das pastas do canal, a partir dos arquivos já lidos.
  async getComics(courseId) {
    const { comicFormat, cleanTitle } = require('../core/lessons');
    const mats = (await this._entry(courseId, false)).materials || [];
    return mats
      .filter((m) => comicFormat(m.fileName, m.mime))
      .map((m) => ({
        id: m.id,
        courseId,
        date: m.date,
        title: cleanTitle(m.caption ? m.caption.split(' › ').pop() : '', m.fileName, m.fileName),
        caption: m.caption || '',
        fileName: m.fileName,
        format: comicFormat(m.fileName, m.mime),
        size: m.size,
        mime: m.mime,
      }))
      .sort((a, b) => naturalCompare(a.fileName, b.fileName));
  }

  // Baixa o arquivo inteiro de um quadrinho do Drive (CBR vira CBZ).
  async getComicFile(courseId, fileId, format = 'cbz') {
    const r = await this._req(`${API}/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`);
    if (!r.ok) {
      const j = await r.json().catch(() => ({}));
      throw new Error(r.status === 403 ? this.t('drv.blocked') : (j.error && j.error.message) || this.t('drv.httpErr', { status: r.status }));
    }
    const buf = Buffer.from(await r.arrayBuffer());
    if (format === 'cbr') return require('../core/comics-archive').cbrToCbz(buf);
    return buf;
  }

  _find(courseId, fileId) {
    const c = this.store.data.lessons[courseId];
    if (!c) return null;
    return c.items.find((x) => x.id === fileId) || (c.materials || []).find((x) => x.id === fileId) || null;
  }

  // ---------- vídeo: pedaços de 2MB com cache e download adiantado em paralelo
  // Cada pedido ao Drive leva ~1s para começar a responder; o player faz vários pedidos
  // seguidos. Com os pedaços já baixados à frente, cada pedido do player sai na hora.
  async getMediaInfo(courseId, fileId) {
    let l = this._find(courseId, fileId);
    if (!l) {
      const f = await this._json(`${API}/files/${encodeURIComponent(fileId)}?supportsAllDrives=true&fields=size,mimeType,capabilities(canDownload)`);
      l = { size: Number(f.size) || 0, mime: f.mimeType, blocked: !!(f.capabilities && f.capabilities.canDownload === false) };
    }
    if (l.blocked) throw new DriveError(this.t('drv.blocked'), 403, 'cannotDownloadFile');
    return { size: l.size, mime: l.mime && l.mime.startsWith('video/') ? l.mime : 'video/mp4' };
  }

  _chunk(fileId, i) {
    const key = `${fileId}:${i}`;
    const hit = this._chunks.get(key);
    if (hit) { this._chunks.delete(key); this._chunks.set(key, hit); return Promise.resolve(hit); }
    if (this._inflight.has(key)) return this._inflight.get(key);
    const p = this._dl(async () => {
      const url = `${API}/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`;
      for (let attempt = 0; ; attempt++) {
        const r = await this._req(url, { headers: { Range: `bytes=${i * CHUNK}-${(i + 1) * CHUNK - 1}` } });
        if (r.ok) return Buffer.from(await r.arrayBuffer());
        const j = await r.json().catch(() => ({}));
        const reason = (j.error && j.error.errors && j.error.errors[0] && j.error.errors[0].reason) || '';
        if ((r.status === 429 || r.status >= 500 || /rateLimit/i.test(reason)) && attempt < 4) {
          await new Promise((ok) => setTimeout(ok, (2 ** attempt) * 500));
          continue;
        }
        throw new DriveError((j.error && j.error.message) || this.t('drv.httpErr', { status: r.status }), r.status, reason);
      }
    }).then((buf) => {
      this._chunks.set(key, buf);
      this._chunkBytes += buf.length;
      for (const [k, b] of this._chunks) {
        if (this._chunkBytes <= CHUNK_CACHE_BYTES) break;
        this._chunks.delete(k);
        this._chunkBytes -= b.length;
      }
      return buf;
    }).finally(() => this._inflight.delete(key));
    p.catch(() => {}); // pedaços pedidos à frente podem nunca ser lidos
    this._inflight.set(key, p);
    return p;
  }

  async *streamRange(courseId, fileId, start, end) {
    const first = Math.floor(start / CHUNK);
    const last = Math.floor(end / CHUNK);
    for (let i = first; i <= last; i++) {
      for (let j = i + 1; j <= Math.min(last, i + CHUNK_AHEAD); j++) this._chunk(fileId, j);
      const buf = await this._chunk(fileId, i);
      const s = i === first ? start - i * CHUNK : 0;
      const e = i === last ? end - i * CHUNK + 1 : buf.length;
      const out = buf.subarray(s, Math.min(e, buf.length));
      if (out.length) yield out;
      if (buf.length < CHUNK) return; // fim do arquivo
    }
  }

  // Aquece o começo e o fim (onde alguns MP4 guardam o índice "moov") antes do play.
  async prefetch(courseId, fileId) {
    const { size } = await this.getMediaInfo(courseId, fileId);
    const lastChunk = Math.max(0, Math.floor((size - 1) / CHUNK));
    await Promise.all([...new Set([0, lastChunk])].map((i) => this._chunk(fileId, i).catch(() => {})));
    return true;
  }

  async getThumbPath(courseId, fileId) {
    const file = path.join(this.thumbDir, `gd_${String(fileId).replace(/[^0-9a-zA-Z_-]/g, '_')}.jpg`);
    if (fs.existsSync(file)) return file;
    const l = this._find(courseId, fileId);
    if (!l || !l.thumb) throw new Error('sem miniatura');
    const r = await this._req(l.thumb.replace(/=s\d+$/, '=s320'));
    if (!r.ok) throw new Error('sem miniatura');
    fs.writeFileSync(file, Buffer.from(await r.arrayBuffer()));
    return file;
  }

  async downloadTo(courseId, fileId, filePath) {
    const r = await this._req(`${API}/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`);
    if (!r.ok) {
      const j = await r.json().catch(() => ({}));
      throw new Error(r.status === 403 ? this.t('drv.blocked') : (j.error && j.error.message) || this.t('drv.httpErr', { status: r.status }));
    }
    const total = Number(r.headers.get('content-length')) || 0;
    let got = 0;
    let last = 0;
    const src = Readable.fromWeb(r.body);
    src.on('data', (c) => {
      got += c.length;
      if (Date.now() - last > 500) { last = Date.now(); this.emit('event', { type: 'download-progress', courseId, lessonId: fileId, pct: total ? got / total : 0 }); }
    });
    await pipeline(src, fs.createWriteStream(filePath));
  }
}

module.exports = { DriveService, isDriveId, DRIVE_PREFIX: PREFIX };
