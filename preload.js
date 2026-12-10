const { contextBridge, ipcRenderer } = require('electron');

const call = async (name, ...args) => {
  const r = await ipcRenderer.invoke(name, ...args);
  if (!r.ok) throw new Error(r.error);
  return r.data;
};

contextBridge.exposeInMainWorld('api', {
  state: () => call('state'),
  saveCredentials: (id, hash) => call('saveCredentials', id, hash),
  init: () => call('init'),
  login: () => call('login'),
  submit: (kind, value) => call('submit', kind, value),
  logout: () => call('logout'),
  me: () => call('me'),
  listCourses: () => call('listCourses'),
  syncStatus: () => call('syncStatus'),
  syncSignIn: (email, password, create) => call('syncSignIn', email, password, !!create),
  syncSignOut: () => call('syncSignOut'),
  syncResetPassword: (email) => call('syncResetPassword', email),
  syncNow: () => call('syncNow'),
  setHidden: (courseId, on) => call('setHidden', courseId, !!on),
  setLibrary: (courseId, on) => call('setLibrary', courseId, !!on),
  getLessons: (courseId, refresh) => call('getLessons', courseId, !!refresh),
  getMaterials: (courseId) => call('getMaterials', courseId),
  getComics: (courseId) => call('getComics', courseId),
  getComicsPage: (courseId, opts) => call('getComicsPage', courseId, opts),
  getComicFile: (courseId, msgId, format) => call('getComicFile', courseId, msgId, format),
  getFavorites: () => call('getFavorites'),
  setFavorite: (key, on) => call('setFavorite', key, on),
  getComicProgress: (courseId) => call('getComicProgress', courseId),
  setComicPage: (courseId, itemId, page, pos) => call('setComicPage', courseId, itemId, page, pos),
  setKind: (courseId, kind) => call('setKind', courseId, kind),
  prefetch: (courseId, lessonId) => call('prefetch', courseId, lessonId),
  getProgress: () => call('getProgress'),
  dismissCourse: (courseId) => call('dismissCourse', courseId),
  setProgress: (courseId, lessonId, patch) => call('setProgress', courseId, lessonId, patch),
  getNote: (courseId, lessonId) => call('getNote', courseId, lessonId),
  setNote: (courseId, lessonId, text) => call('setNote', courseId, lessonId, text),
  setSettings: (patch) => call('setSettings', patch),
  checkUpdate: () => call('checkUpdate'),
  openExternal: (url) => call('openExternal', url),
  download: (courseId, lessonId, name) => call('download', courseId, lessonId, name),
  driveStatus: () => call('driveStatus'),
  driveCourses: () => call('driveCourses'),
  driveSaveCredentials: (id, secret) => call('driveSaveCredentials', id, secret),
  driveConnect: () => call('driveConnect'),
  driveDisconnect: () => call('driveDisconnect'),
  driveBrowse: (where) => call('driveBrowse', where),
  driveAddFolder: (id, name) => call('driveAddFolder', id, name),
  driveRemoveFolder: (id) => call('driveRemoveFolder', id),
  onEvent: (fn) => ipcRenderer.on('event', (_e, ev) => fn(ev)),
});
