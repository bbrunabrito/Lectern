import { createDefaultData } from '../../../core/storage.js';

const DATA_KEY = 'lectern_data_v1';
const SECRET_PREFIX = 'lectern_sec_v1_';

// A lista de vídeos de cada canal (milhares de itens) não cabe no localStorage (~5 MB): fica no IndexedDB.
const IDB = { name: 'lectern', store: 'kv', key: 'lessons' };
function idb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(IDB.name, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(IDB.store);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function idbGet() { const db = await idb(); return new Promise((res) => { const q = db.transaction(IDB.store).objectStore(IDB.store).get(IDB.key); q.onsuccess = () => res(q.result); q.onerror = () => res(undefined); }); }
async function idbSet(v) { const db = await idb(); return new Promise((res) => { const t = db.transaction(IDB.store, 'readwrite'); t.objectStore(IDB.store).put(v, IDB.key); t.oncomplete = () => res(true); t.onerror = () => res(false); }); }

export class MobileStorage {
  constructor() {
    let parsed = {};
    try {
      const raw = localStorage.getItem(DATA_KEY);
      if (raw) parsed = JSON.parse(raw);
    } catch {}
    this.data = createDefaultData(parsed);
    this.onSave = null;
    this._lessonsT = null;
    // carrega as listas salvas (o app espera por isto antes de abrir)
    this.ready = idbGet().then((v) => { if (v && typeof v === 'object') this.data.lessons = { ...(this.data.lessons || {}), ...v }; }).catch(() => {});
  }

  save() {
    this.flush();
    if (this.onSave) this.onSave();
  }

  flush() {
    try {
      const { lessons, ...rest } = this.data;
      localStorage.setItem(DATA_KEY, JSON.stringify(rest));
    } catch {}
    if (!this._lessonsT) {
      this._lessonsT = setTimeout(() => { this._lessonsT = null; idbSet(this.data.lessons || {}).catch(() => {}); }, 800);
    }
  }

  get(key) {
    return this.data[key];
  }

  set(key, value) {
    this.data[key] = value;
    this.save();
  }

  setSecret(key, value) {
    try {
      localStorage.setItem(SECRET_PREFIX + key, String(value));
    } catch {}
  }

  getSecret(key) {
    try {
      return localStorage.getItem(SECRET_PREFIX + key);
    } catch {
      return null;
    }
  }

  delSecret(key) {
    try {
      localStorage.removeItem(SECRET_PREFIX + key);
    } catch {}
  }

  setProgress(courseId, lessonId, patch) {
    const p = (this.data.progress[courseId] ||= {});
    const cur = p[lessonId] || {};
    const now = Date.now();
    p[lessonId] = { ...cur, ...patch, updated: now };
    this.data.last = { courseId, lessonId, updated: now };
    delete this.data.dismissed[courseId];
    this.save();
    return p[lessonId];
  }

  getProgress() {
    return {
      progress: this.data.progress,
      last: this.data.last,
      dismissed: this.data.dismissed,
    };
  }

  dismissCourse(courseId) {
    this.data.dismissed[courseId] = Date.now();
    this.save();
  }

  setNote(courseId, lessonId, text) {
    const n = (this.data.notes[courseId] ||= {});
    if (text) n[lessonId] = text;
    else delete n[lessonId];
    this.save();
  }

  getNote(courseId, lessonId) {
    return (this.data.notes[courseId] && this.data.notes[courseId][lessonId]) || '';
  }

  setLibrary(courseId, on) {
    if (on) this.data.library[courseId] = true;
    else delete this.data.library[courseId];
    this.save();
  }

  setHidden(courseId, on) {
    this.data.hidden[courseId] = { on: !!on, at: Date.now() };
    this.save();
    return !!on;
  }

  setSettings(patch) {
    this.data.settings = { ...this.data.settings, ...patch };
    this.save();
    return this.data.settings;
  }
}
