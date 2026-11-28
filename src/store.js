const fs = require('fs');
const path = require('path');

// lang: '' = not chosen yet (the main process picks one from the system language on first run).
const DEFAULT_SETTINGS = { includeGroups: false, autoNext: true, rate: 1, sort: 'chrono', lang: '' };

// Armazenamento local: progresso, anotações, cache de aulas e segredos (sessão do Telegram).
// Os segredos são criptografados com o cofre do sistema (safeStorage: DPAPI no Windows,
// Keychain no macOS) quando disponível.
class Store {
  constructor(dir, secretBox) {
    this.dir = dir;
    fs.mkdirSync(dir, { recursive: true });
    this.file = path.join(dir, 'data.json');
    this.secretFile = path.join(dir, 'secrets.json');
    this.box = secretBox || null;
    const d = this._read(this.file, {});
    this.data = {
      progress: d.progress || {}, // {courseId: {lessonId: {pos, dur, done, updated}}}
      notes: d.notes || {}, // {courseId: {lessonId: text}}
      lessons: d.lessons || {}, // {courseId: {maxId, items, syncedAt}}
      counts: d.counts || {}, // {courseId: {n, at}}
      dismissed: d.dismissed || {}, // {courseId: timestamp} — retirado de "Em andamento" (o progresso continua salvo)
      drive: d.drive || { folders: [] }, // {folders: [{id, name}], email} — pastas do Google Drive adicionadas
      index: d.index || {}, // {courseId: {ok, at, text}} — canal tem mensagem de índice do curso?
      sync: d.sync || {}, // {email, lastSync, error} — conta online (sem senha nem tokens)
      library: d.library || {}, // {courseId: true} — canais marcados como biblioteca de filmes/séries
      last: d.last || null, // {courseId, lessonId, updated}
      settings: { ...DEFAULT_SETTINGS, ...(d.settings || {}) },
    };
    this.secrets = this._read(this.secretFile, {});
    this._t = null;
  }

  _read(file, def) {
    try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return def; }
  }

  _write(file, obj, mode) {
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(obj), mode ? { mode } : undefined);
    fs.renameSync(tmp, file);
  }

  save() {
    clearTimeout(this._t);
    this._t = setTimeout(() => this.flush(), 400);
    if (this.onSave) this.onSave();
  }

  flush() {
    clearTimeout(this._t);
    this._write(this.file, this.data);
  }

  // ---- segredos
  setSecret(key, value) {
    const v = String(value);
    this.secrets[key] = this.box && this.box.isEncryptionAvailable()
      ? 'e:' + this.box.encryptString(v).toString('base64')
      : 'p:' + Buffer.from(v).toString('base64');
    this._write(this.secretFile, this.secrets, 0o600);
  }

  getSecret(key) {
    const raw = this.secrets[key];
    if (!raw) return null;
    try {
      const body = Buffer.from(raw.slice(2), 'base64');
      return raw.startsWith('e:') ? this.box.decryptString(body) : body.toString();
    } catch { return null; }
  }

  delSecret(key) {
    delete this.secrets[key];
    this._write(this.secretFile, this.secrets, 0o600);
  }

  // ---- progresso
  setProgress(courseId, lessonId, patch) {
    const c = (this.data.progress[courseId] ||= {});
    c[lessonId] = { ...(c[lessonId] || {}), ...patch, updated: Date.now() };
    this.data.last = { courseId, lessonId, updated: Date.now() };
    this.save();
  }

  getProgress() { return this.data.progress; }

  // Tira o curso de "Em andamento" sem apagar o progresso; volta sozinho se a pessoa assistir de novo.
  dismissCourse(courseId) {
    this.data.dismissed[courseId] = Date.now();
    this.save();
    return this.data.dismissed[courseId];
  }

  // ---- anotações
  setNote(courseId, lessonId, text) {
    const c = (this.data.notes[courseId] ||= {});
    if (text) c[lessonId] = text; else delete c[lessonId];
    this.save();
  }

  getNote(courseId, lessonId) {
    return (this.data.notes[courseId] || {})[lessonId] || '';
  }

  // ---- configurações
  setSettings(patch) {
    this.data.settings = { ...this.data.settings, ...patch };
    this.save();
    return this.data.settings;
  }
}

module.exports = { Store, DEFAULT_SETTINGS };
