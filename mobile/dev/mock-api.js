// Dados de exemplo para ver e ajustar a interface no navegador (sem celular, sem Telegram).
// Uso: `npm run dev:ui` e abrir http://localhost:5173/dev/
const base = { index: true, hidden: false, library: false, hasIndex: false, isGroup: false };
const courses = [
  { ...base, id: '1', title: '#10 Formação Engenheiro de Agentes de IA - Asimov', count: 112, kind: 'course', hasIndex: true },
  { ...base, id: '2', title: '#10 MBA em Engenharia de Software com IA - Full Cycle', count: 321, kind: 'course', hasIndex: true },
  { ...base, id: '3', title: 'Chaotic Dublado Brasil', count: 67, kind: 'series', library: true },
  { ...base, id: '4', title: 'Animes AniCat', count: 240, kind: 'anime', library: true },
  { ...base, id: '5', title: 'MM HD', count: 10932, kind: 'movie', library: true },
  { ...base, id: '6', title: 'TrailersBR | Filmes e Séries', count: 54, kind: 'video', library: true },
  { ...base, id: '7', title: 'Promos Tech - Cupons e ofertas', index: false, kind: null, count: 0 },
  { ...base, id: '8', title: 'Telegram Brasil', index: false, kind: null, count: 0 },
];
const lessons = Array.from({ length: 12 }, (_, i) => ({
  id: 10 + i, courseId: '1', title: `${Math.floor(i / 4) + 1}.${(i % 4) + 1} - Aula de exemplo ${i + 1}`,
  duration: 600 + i * 70, size: 1e8, section: `Módulo ${Math.floor(i / 4) + 1}`, caption: '',
}));
const sync = { email: 'wanderson@exemplo.com', lastSync: Date.now() - 2 * 60 * 1000 };
const settings = { lang: 'pt', autoNext: true, wifiOnly: true, includeGroups: false, rate: 1 };
const noop = async () => true;

window.api = {
  state: async () => ({ base: '/sw-video', hasCredentials: !location.search.includes('login'), hasSession: true, settings, sync, library: {} }),
  init: async () => true,
  me: async () => ({ name: 'Wanderson Alves', username: 'wander_alvess' }),
  listCourses: async () => courses,
  getProgress: async () => ({
    progress: { 1: { 10: { pos: 300, dur: 600 }, 11: { pos: 600, dur: 600, done: true } }, 3: { 1: { pos: 100, dur: 1300 } } },
    last: { courseId: '1', lessonId: '12', updated: Date.now() }, dismissed: {},
  }),
  getLessons: async () => lessons,
  getMaterials: async () => [],
  setSettings: async (p) => Object.assign(settings, p),
  syncStatus: async () => sync, syncNow: noop, syncSignIn: noop, syncSignOut: noop,
  setHidden: noop, setKind: noop, setLibrary: noop, setProgress: noop, getNote: async () => '', setNote: noop,
  prefetch: noop, saveCredentials: noop, login: noop, submit: noop, logout: noop, download: noop,
  onEvent: () => {},
};
