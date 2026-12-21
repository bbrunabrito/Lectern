// Testes offline (sem Telegram): lógica de títulos, store e streaming com Range.
const assert = require('assert');
const http = require('http');
const os = require('os');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { cleanTitle, sortLessons, messageToLesson, comicFormat, messageToComic, messageToNews, messageToAudio, messageToPhoto } = require('../core/lessons');
const { Store } = require('../src/store');
const { TelegramService, REQ } = require('../src/telegram');
const { createMediaServer } = require('../src/server');
const { DlnaCast, parseDevice, toClock, fromClock } = require('../src/cast');
const { DriveService } = require('../src/drive');
const { isIndexText, parseIndex, lessonTag } = require('../core/course-index');
const { isMoviePost, parseMoviePost, matchPosts, parseEpisode, episodeTitle, episodeSection } = require('../core/movies');
const { STRINGS, translate, resolveLang } = require('../renderer/i18n');

let passed = 0;
const MOVIE = `Missão No Mar Vermelho

📆 Ano: 2019

📣 Áudio: DUB

✍️ Gênero: #Drama #Suspense

🧑‍💻 Sinopse: Agentes disfarçados abrem um hotel falso.

Filme aqui em baixo`;

const ok = (name, fn) => Promise.resolve().then(fn).then(() => { passed++; console.log('✓', name); }, (e) => { console.error('✗', name, '\n', e); process.exitCode = 1; });

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'telecursos-'));

// ---- dados simulados
const DATA = crypto.randomBytes(REQ * 5 + 12345); // ~2,6 MB, tamanho não alinhado
const doc = { size: DATA.length, mimeType: 'video/mp4', thumbs: [], attributes: [{ className: 'DocumentAttributeVideo', duration: 61.4 }, { className: 'DocumentAttributeFilename', fileName: 'aula_01.mp4' }] };
const fakeMsg = { id: 7, date: 1700000000, message: 'Aula 1 - Introdução\n#curso https://x.com', media: { document: doc } };

const mockClient = {
  iterDownload({ offset, limit, requestSize }) {
    const off = Number(offset.toString());
    assert.strictEqual(off % 4096, 0, 'offset deve ser múltiplo de 4096');
    assert.strictEqual((1024 * 1024) % requestSize, 0, 'requestSize deve dividir 1MB');
    return (async function* () {
      for (let i = 0; i < limit; i++) {
        const s = off + i * requestSize;
        if (s >= DATA.length) return;
        yield DATA.subarray(s, Math.min(s + requestSize, DATA.length));
      }
    })();
  },
};

function get(url, headers = {}) {
  return new Promise((resolve, reject) => {
    http.get(url, { headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    }).on('error', reject);
  });
}

(async () => {
  await ok('cleanTitle usa a 1ª linha sem hashtags/links', () => {
    assert.strictEqual(cleanTitle(fakeMsg.message, '', ''), 'Aula 1 - Introdução');
    assert.strictEqual(cleanTitle('#a #b', 'meu_video.final.mp4', ''), 'meu video final');
    assert.strictEqual(cleanTitle('', '', 'Aula 3'), 'Aula 3');
  });

  await ok('messageToNews: título, resumo, links e foto; ignora mensagem de serviço', () => {
    const text = '🔥 Governo anuncia novo pacote\nDetalhes do pacote em https://exemplo.com/a/b. Leia mais.';
    const m = { id: 9, date: 100, message: text, views: 5, entities: [{ className: 'MessageEntityUrl', offset: text.indexOf('https'), length: 'https://exemplo.com/a/b.'.length }], media: { className: 'MessageMediaPhoto', photo: {} } };
    const n = messageToNews(m, 'c');
    assert.strictEqual(n.title, 'Governo anuncia novo pacote');
    assert.deepStrictEqual(n.links, ['https://exemplo.com/a/b']);
    assert.strictEqual(n.host, 'exemplo.com');
    assert.strictEqual(n.hasPhoto, true);
    assert.ok(n.summary.startsWith('Detalhes do pacote'));
    assert.strictEqual(messageToNews({ id: 1, date: 1, message: '', action: {} }, 'c'), null);
    assert.strictEqual(messageToNews({ id: 2, date: 1, message: '' }, 'c'), null);
  });
  await ok('messageToAudio e messageToPhoto: faixa, recado de voz, foto e imagem como arquivo', () => {
    const aud = (attrs, mime = 'audio/mpeg') => ({ id: 3, date: 1, message: '', media: { document: { mimeType: mime, size: 10, attributes: attrs } } });
    const a = messageToAudio(aud([{ className: 'DocumentAttributeAudio', title: 'Episódio 12', performer: 'Podcast X', duration: 1800 }]), 'c');
    assert.strictEqual(a.title, 'Episódio 12'); assert.strictEqual(a.artist, 'Podcast X'); assert.strictEqual(a.duration, 1800);
    assert.strictEqual(messageToAudio(aud([{ className: 'DocumentAttributeAudio', voice: true, duration: 5 }], 'audio/ogg'), 'c'), null);
    assert.strictEqual(messageToAudio({ id: 1, date: 1, message: 'x', media: { document: { mimeType: 'video/mp4', attributes: [] } } }, 'c'), null);
    const ph = messageToPhoto({ id: 7, date: 2, message: 'Praia', photo: { sizes: [{ className: 'PhotoSize', w: 90, h: 60 }, { className: 'PhotoSize', w: 1280, h: 853 }] }, media: { className: 'MessageMediaPhoto', photo: {} } }, 'c');
    assert.strictEqual(ph.w, 1280); assert.strictEqual(ph.caption, 'Praia'); assert.strictEqual(ph.file, false);
    const img = messageToPhoto({ id: 8, date: 2, message: '', media: { document: { mimeType: 'image/png', size: 99, attributes: [{ className: 'DocumentAttributeImageSize', w: 3000, h: 2000 }] } } }, 'c');
    assert.strictEqual(img.file, true); assert.strictEqual(img.w, 3000);
    assert.strictEqual(messageToPhoto({ id: 9, date: 2, message: 'oi' }, 'c'), null);
  });
  await ok('messageToComic reconhece cbz, cbr e pdf e ignora vídeo', () => {
    const doc = (fileName, mimeType) => ({ id: 5, date: 1, message: 'Naruto Vol. 1', media: { document: { mimeType, size: 100, attributes: [{ className: 'DocumentAttributeFilename', fileName }] } } });
    assert.strictEqual(messageToComic(doc('Naruto 01.cbz', 'application/zip'), 'c').format, 'cbz');
    assert.strictEqual(messageToComic(doc('Naruto 01.CBR', 'application/x-rar'), 'c').format, 'cbr');
    assert.strictEqual(messageToComic(doc('manga.pdf', 'application/pdf'), 'c').format, 'pdf');
    assert.strictEqual(messageToComic(doc('filme.mp4', 'video/mp4'), 'c'), null);
    assert.strictEqual(comicFormat('', 'application/pdf'), 'pdf');
    assert.strictEqual(comicFormat('livro.epub', ''), 'epub');
    const { episodeInfo, episodeLabel } = require('../core/movies');
    const { mergeState } = require('../core/sync');
    const mf = mergeState({ favorites: { 'c:1': { on: true, at: 5 }, 'c:2': { on: true, at: 1 } } }, { favorites: { 'c:1': { on: false, at: 9 }, 'c:3': { on: true, at: 2 } } });
    assert.strictEqual(mf.favorites['c:1'].on, false); // o toque mais recente vence
    assert.strictEqual(mf.favorites['c:2'].on && mf.favorites['c:3'].on, true);
    assert.strictEqual(episodeLabel(episodeInfo('Episódio 13 - Chuck Contra o Adeus', 'Chuck T05E13 Dublado.mp4')), 'Episódio 13 · Chuck Contra o Adeus');
    assert.strictEqual(episodeInfo('Black clover (S02)\n• Episode : 177', '').season, 2);
    assert.strictEqual(episodeInfo('01', 'x.mp4').episode, 1);
    assert.strictEqual(episodeInfo('Aula 1 - Introdução', 'a.mp4'), null);
    assert.strictEqual(comicFormat('', 'application/epub+zip'), 'epub');
    assert.strictEqual(messageToComic(doc('livro.epub', 'application/epub+zip'), 'c').format, 'epub');
    assert.strictEqual(messageToComic({ id: 1 }, 'c'), null);
  });

  await ok('messageToLesson extrai duração, nome e tamanho', () => {
    const l = messageToLesson(fakeMsg, '-100123');
    assert.strictEqual(l.duration, 61);
    assert.strictEqual(l.fileName, 'aula_01.mp4');
    assert.strictEqual(l.size, DATA.length);
    assert.strictEqual(messageToLesson({ id: 1, media: { document: { attributes: [], mimeType: 'application/pdf' } } }, 'x'), null);
  });

  await ok('sortLessons natural: Aula 2 antes de Aula 10', () => {
    const r = sortLessons([{ id: 1, title: 'Aula 10' }, { id: 2, title: 'Aula 2' }], 'natural');
    assert.deepStrictEqual(r.map((x) => x.title), ['Aula 2', 'Aula 10']);
    assert.deepStrictEqual(sortLessons([{ id: 5, title: 'a' }, { id: 3, title: 'b' }], 'chrono').map((x) => x.id), [3, 5]);
  });

  await ok('Store persiste progresso, notas e segredos', () => {
    const s = new Store(path.join(tmp, 's'), null);
    s.setProgress('c1', '10', { pos: 30, dur: 100 });
    s.setNote('c1', '10', 'oi');
    s.setSecret('session', 'abc123');
    s.flush();
    const s2 = new Store(path.join(tmp, 's'), null);
    assert.strictEqual(s2.getProgress().c1['10'].pos, 30);
    assert.strictEqual(s2.getNote('c1', '10'), 'oi');
    assert.strictEqual(s2.getSecret('session'), 'abc123');
    assert.strictEqual(s2.data.last.lessonId, '10');
    assert.strictEqual(s2.data.settings.autoNext, true);
  });

  await ok('Store: remover de Em andamento mantém o progresso', () => {
    const s = new Store(path.join(tmp, 'dis'), null);
    s.setProgress('c9', '1', { pos: 30, dur: 100, done: true });
    const at = s.dismissCourse('c9');
    s.flush();
    const s2 = new Store(path.join(tmp, 'dis'), null);
    assert.strictEqual(s2.data.dismissed.c9, at);
    assert.strictEqual(s2.getProgress().c9['1'].done, true, 'progresso continua salvo');
  });


  await ok('índice: reconhece mensagem de índice e ignora fixados comuns', () => {
    const ix = ['Clique aqui para ver o Menu.', '', 'Documents', '#Doc001', '', '= 01 VÍDEO OBRIGATÓRIO', '#F001', '', '= 02 O Método GUIA', '== Os Fundamentos', '#F002 #F003 #F004'].join('\n');
    assert.ok(isIndexText(ix));
    assert.ok(isIndexText('== 3 Aulas práticas\n#F123 #F124 #F125'));
    assert.ok(!isIndexText('Tudo em um único aplicativo. Ouça músicas com o Amazon Music Unlimited.'));
    assert.ok(!isIndexText('#cafeina | Dicas para currículos #vagas #ti'));
  });

  await ok('tipo Curso: canal sem índice aparece como curso e lista as aulas; "Sem tipo" tira da lista', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lectern-kind-'));
    const st = new Store(dir, { isEncryptionAvailable: () => false });
    const svc = new TelegramService({ store: st, dataDir: dir });
    const vid = (id) => ({ id, date: id, message: 'Aula ' + id, media: { document: { mimeType: 'video/mp4', size: 10, attributes: [{ className: 'DocumentAttributeVideo', duration: 60 }] } } });
    svc.client = {
      getDialogs: async () => [{ id: '-1001', isChannel: true, title: 'Canal sem índice', entity: {}, inputEntity: {} }],
      getMessages: async () => Object.assign([], { total: 2 }),
      iterMessages: async function* () { yield vid(1); yield vid(2); },
    };
    svc._warmed = true;
    st.data.index['-1001'] = { ok: false, at: Date.now() };
    const one = async () => (await svc.listCourses())[0];
    assert.strictEqual((await one()).index, false);
    svc.setKind('-1001', 'course');
    const c = await one();
    assert.strictEqual(c.index, true); assert.strictEqual(c.kind, 'course'); assert.strictEqual(c.library, false);
    const r = await svc.getLessons('-1001');
    assert.deepStrictEqual((r.lessons || r.items || r).map((l) => l.title), ['Aula 1', 'Aula 2']);
    // Reclassificar não pode depender do Telegram: com a lista já lida, nenhum pedido novo sai.
    let asked = 0;
    svc.client.getDialogs = async () => { asked++; throw new Error('Request was unsuccessful 5 time(s)'); };
    for (const k of ['recipes', 'book', 'course', 'series', 'course']) {
      svc.setKind('-1001', k);
      assert.strictEqual((await svc.listCourses({ cached: true })).length, 1);
    }
    assert.strictEqual(asked, 0);
    await assert.rejects(() => svc.listCourses(), /unsuccessful/); // recarregar de verdade ainda avisa
    assert.strictEqual(svc.dialogs.size, 1); // e a lista anterior continua valendo
    const one2 = async () => (await svc.listCourses({ cached: true }))[0];
    svc.setKind('-1001', 'none');
    const n = await one2();
    assert.strictEqual(n.index, false); assert.strictEqual(n.kind, null);
    clearTimeout(st._t);
  });

  await ok('índice: mapeia tags para seção e submódulo (inclusive "🪿=>")', () => {
    const m = parseIndex(['Documents', '#Doc001', '= 01 Comece', '#F001', '= 06 Execução', '== 1. O Início', '=== 1. Motivação', '#F013', '== 2. Armas', '#F017 #F018'].join('\n'));
    assert.deepStrictEqual(m.F001, { section: '01 Comece', sub: '' });
    assert.deepStrictEqual(m.F013, { section: '06 Execução', sub: '1. O Início' });
    assert.deepStrictEqual(m.F018, { section: '06 Execução', sub: '2. Armas' });
    assert.strictEqual(m.DOC001, undefined);
    const g = parseIndex('🪿=> 01 - Fundação\n🪿=>🪿=> Módulo 1\n#A001 #A002');
    assert.deepStrictEqual(g.A002, { section: '01 - Fundação', sub: 'Módulo 1' });
    assert.strictEqual(lessonTag('#F013 1. Motivação #curso'), 'F013');
  });

  await ok('i18n: EN, ES e PT-BR têm as mesmas chaves', () => {
    const en = Object.keys(STRINGS.en).sort();
    assert.deepStrictEqual(Object.keys(STRINGS.es).sort(), en);
    assert.deepStrictEqual(Object.keys(STRINGS['pt-BR']).sort(), en);
  });

  await ok('i18n: plural, variáveis, nome do app e idioma do sistema', () => {
    assert.strictEqual(translate('en', 'card.lessons', { n: 1 }), '1 lesson');
    assert.strictEqual(translate('pt-BR', 'card.lessons', { n: 3 }), '3 aulas');
    assert.strictEqual(translate('es', 'resume.done', { done: 2, total: 9 }), '2 de 9 clases completadas');
    assert.match(translate('pt-BR', 'oauth.okText'), /Lectern/);
    assert.strictEqual(translate('xx', 'nav.home'), 'Home', 'idioma desconhecido cai no inglês');
    assert.deepStrictEqual(['pt-PT', 'pt-BR', 'es-MX', 'en-US', 'fr', ''].map(resolveLang), ['pt-BR', 'pt-BR', 'es', 'en', 'en', 'en']);
  });

  await ok('i18n: mensagens do backend seguem o idioma escolhido', () => {
    const s = new Store(path.join(tmp, 'lang'), null);
    const d = new DriveService({ store: s, dataDir: path.join(tmp, 'lang') });
    s.data.settings.lang = 'es';
    assert.throws(() => d.saveCredentials('x', 'GOCSPX-1234567'), /Client ID inválido: termina/);
    s.data.settings.lang = 'pt-BR';
    assert.throws(() => d.saveCredentials('x', 'GOCSPX-1234567'), /ele termina/);
  });

  const store = new Store(path.join(tmp, 'srv'), null);
  const tg = new TelegramService({ store, dataDir: path.join(tmp, 'srv') });
  tg.client = mockClient;
  tg._msgCache.set('c1:7', { t: Date.now(), m: fakeMsg });
  const srv = createMediaServer(tg);
  const base = await srv.start();
  const url = `${base}/v/c1/7`;

  const cases = [
    ['sem Range (arquivo todo)', undefined, 0, DATA.length - 1, 200],
    ['bytes=0-99', 'bytes=0-99', 0, 99, 206],
    ['começo não alinhado', 'bytes=1000-5000', 1000, 5000, 206],
    ['cruza fronteira de chunk', `bytes=${REQ - 10}-${REQ + 10}`, REQ - 10, REQ + 10, 206],
    ['meio do arquivo', `bytes=${REQ * 2 + 777}-${REQ * 3 + 5}`, REQ * 2 + 777, REQ * 3 + 5, 206],
    ['até o fim', `bytes=${DATA.length - 500}-`, DATA.length - 500, DATA.length - 1, 206],
    ['sufixo (últimos 321 bytes)', 'bytes=-321', DATA.length - 321, DATA.length - 1, 206],
    ['fim além do tamanho', `bytes=${DATA.length - 10}-${DATA.length + 999}`, DATA.length - 10, DATA.length - 1, 206],
  ];
  for (const [name, range, s, e, status] of cases) {
    await ok(`stream: ${name}`, async () => {
      const r = await get(url, range ? { Range: range } : {});
      assert.strictEqual(r.status, status);
      assert.strictEqual(r.body.length, e - s + 1);
      assert.ok(r.body.equals(DATA.subarray(s, e + 1)), 'conteúdo difere');
      if (status === 206) assert.strictEqual(r.headers['content-range'], `bytes ${s}-${e}/${DATA.length}`);
    });
  }


  await ok('transmitir: servidor da rede usa token próprio, só serve vídeo e fecha ao parar', async () => {
    const lanBase = await srv.startLan('127.0.0.1');
    assert.notStrictEqual(lanBase.split('/').pop(), base.split('/').pop(), 'token deveria ser outro');
    const r = await get(`${lanBase}/v/c1/7/video.mp4`, { Range: 'bytes=100-' });
    assert.strictEqual(r.status, 206);
    assert.ok(r.body.equals(DATA.subarray(100)), 'pedido aberto vai até o fim do arquivo');
    assert.strictEqual(r.headers['transfermode.dlna.org'], 'Streaming');
    assert.ok(/DLNA\.ORG_OP=01/.test(r.headers['contentfeatures.dlna.org']));
    const lanOrigin = lanBase.slice(0, lanBase.lastIndexOf('/'));
    assert.strictEqual((await get(`${lanOrigin}/${base.split('/').pop()}/v/c1/7`)).status, 404, 'token local não vale na rede');
    assert.strictEqual((await get(`${lanBase}/t/c1/7`)).status, 404, 'só vídeo');
    assert.strictEqual((await get(url, { Range: 'bytes=0-9' })).headers['transfermode.dlna.org'], undefined);
    srv.stopLan();
    await assert.rejects(get(`${lanBase}/v/c1/7`));
  });

  await ok('transmitir: fala DLNA com a TV (descrição, tocar, posição, avançar)', async () => {
    const calls = [];
    const tv = http.createServer((req, res) => {
      if (req.url === '/desc.xml') return res.end(`<root><device><friendlyName>TV da Sala &amp; Cia</friendlyName><UDN>uuid:tv-1</UDN><serviceList>
        <service><serviceType>urn:schemas-upnp-org:service:RenderingControl:1</serviceType><controlURL>/rc</controlURL></service>
        <service><serviceType>urn:schemas-upnp-org:service:AVTransport:1</serviceType><controlURL>ctl/av</controlURL></service></serviceList></device></root>`);
      let body = '';
      req.on('data', (c) => { body += c; }).on('end', () => {
        const action = /#(\w+)"/.exec(req.headers.soapaction)[1];
        calls.push({ url: req.url, action, body });
        if (action === 'Seek' && /9:99:99/.test(body)) { res.writeHead(500); return res.end('<s:Fault><errorDescription>Seek mode not supported</errorDescription></s:Fault>'); }
        const out = action === 'GetTransportInfo' ? '<CurrentTransportState>PAUSED_PLAYBACK</CurrentTransportState>'
          : action === 'GetPositionInfo' ? '<TrackDuration>1:02:03</TrackDuration><RelTime>0:01:05</RelTime>' : '';
        res.end(`<s:Envelope><s:Body><u:${action}Response>${out}</u:${action}Response></s:Body></s:Envelope>`);
      });
    });
    await new Promise((r) => tv.listen(0, '127.0.0.1', r));
    const loc = `http://127.0.0.1:${tv.address().port}/desc.xml`;
    const dev = parseDevice(await (await fetch(loc)).text(), loc);
    assert.strictEqual(dev.name, 'TV da Sala & Cia');
    assert.strictEqual(dev.av.url, `http://127.0.0.1:${tv.address().port}/ctl/av`);
    const cast = new DlnaCast();
    cast.devices.set('tv', { id: 'tv', name: dev.name, av: dev.av, localIp: '127.0.0.1' });
    await cast.load('tv', 'http://192.168.0.5:1234/tok/v/c1/7/video.mp4?a=1&b=2', { title: 'Aula <1>', mime: 'video/mp4' });
    assert.deepStrictEqual(calls.map((c) => c.action), ['Stop', 'SetAVTransportURI', 'Play']);
    assert.ok(calls[1].body.includes('<CurrentURI>http://192.168.0.5:1234/tok/v/c1/7/video.mp4?a=1&amp;b=2</CurrentURI>'));
    assert.ok(calls[1].body.includes('&lt;dc:title&gt;Aula &amp;lt;1&amp;gt;&lt;/dc:title&gt;'), 'metadados escapados duas vezes');
    assert.deepStrictEqual(await cast.status('tv'), { state: 'paused', pos: 65, dur: 3723 });
    await cast.seek('tv', 3725);
    assert.ok(calls.at(-1).body.includes('<Target>1:02:05</Target>'));
    await assert.rejects(cast._soap('tv', 'Seek', { Unit: 'REL_TIME', Target: '9:99:99' }), /Seek mode not supported/);
    assert.throws(() => cast.device('outra'), /TV not found/);
    assert.strictEqual(toClock(59), '0:00:59');
    assert.strictEqual(fromClock('NOT_IMPLEMENTED'), 0);
    tv.close(); tv.closeAllConnections();
  });

  await ok('stream: pedaços em cache não são baixados de novo', async () => {
    let calls = 0;
    const counting = { iterDownload: (o) => { calls++; return mockClient.iterDownload(o); } };
    tg.client = counting;
    tg._chunks.clear(); tg._chunkBytes = 0;
    const a = await get(url, { Range: `bytes=0-${REQ * 3 - 1}` });
    assert.ok(a.body.equals(DATA.subarray(0, REQ * 3)));
    assert.strictEqual(calls, 3);
    const b = await get(url, { Range: `bytes=${REQ + 5}-${REQ * 2 + 5}` });
    assert.ok(b.body.equals(DATA.subarray(REQ + 5, REQ * 2 + 6)));
    assert.strictEqual(calls, 3, 'não deveria baixar de novo');
    tg.client = mockClient;
  });

  await ok('Range inválido retorna 416', async () => {
    const r = await get(url, { Range: `bytes=${DATA.length + 5}-` });
    assert.strictEqual(r.status, 416);
  });

  await ok('rejeita token errado e Host estranho', async () => {
    const r = await get(base.replace(/\/[0-9a-f]{32}$/, '/deadbeef') + '/v/c1/7');
    assert.strictEqual(r.status, 404);
    const r2 = await get(url, { Host: 'evil.example.com' });
    assert.strictEqual(r2.status, 403);
  });

  await ok('retoma após FILE_REFERENCE_EXPIRED', async () => {
    let calls = 0;
    const flaky = { iterDownload: (o) => { if (calls++ === 0) return (async function* () { throw new Error('FILE_REFERENCE_EXPIRED'); })(); return mockClient.iterDownload(o); } };
    tg.client = flaky;
    tg.getMessage = async () => fakeMsg;
    tg._chunks.clear(); tg._chunkBytes = 0;
    const r = await get(url, { Range: 'bytes=100-200' });
    assert.ok(r.body.equals(DATA.subarray(100, 201)));
    assert.strictEqual(calls, 2);
  });


  // ---------------- Google Drive (respostas do Google simuladas)
  const VIDEO = crypto.randomBytes(300000);
  const FOLDER_MT = 'application/vnd.google-apps.folder';
  const tree = {
    ROOT: [
      { id: 'v2', name: 'Aula 10 - Fim.mp4', mimeType: 'video/mp4', size: '300000', thumbnailLink: 'https://lh3.example/t2=s220', videoMediaMetadata: { durationMillis: '61000' } },
      { id: 'v1', name: 'Aula 2 - Começo.mp4', mimeType: 'video/mp4', size: '300000' },
      { id: 'm2', name: 'Módulo 2', mimeType: FOLDER_MT },
      { id: 'm1', name: 'Módulo 1', mimeType: FOLDER_MT },
      { id: 'pdf', name: 'apostila.pdf', mimeType: 'application/pdf', size: '1234' },
      { id: 'gdoc', name: 'Notas', mimeType: 'application/vnd.google-apps.document' },
    ],
    m1: [
      { id: 'v3', name: 'intro.mp4', mimeType: 'video/mp4', size: '300000', capabilities: { canDownload: false } },
      { id: 'sc', name: 'Extras (atalho)', mimeType: 'application/vnd.google-apps.shortcut', shortcutDetails: { targetId: 'ex', targetMimeType: FOLDER_MT } },
    ],
    m2: [{ id: 'z', name: 'arquivos.zip', mimeType: 'application/zip', size: '99' }],
    ex: [{ id: 'v4', name: 'bonus.mkv', mimeType: 'video/x-matroska', size: '10' }],
  };
  const calls = [];
  let accessOk = 'tok1';
  const fakeFetch = async (url, opts = {}) => {
    const u = new URL(url);
    calls.push({ url: u, opts });
    const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });
    if (u.href === 'https://oauth2.googleapis.com/token') {
      const p = new URLSearchParams(String(opts.body));
      if (p.get('grant_type') === 'authorization_code') return json({ access_token: 'tok1', refresh_token: 'rt1', expires_in: 3600, _p: [...p] });
      if (p.get('refresh_token') === 'revogado') return json({ error: 'invalid_grant' }, 400);
      accessOk = 'tok2';
      return json({ access_token: 'tok2', expires_in: 3600 });
    }
    if ((opts.headers || {}).Authorization !== `Bearer ${accessOk}`) return json({ error: { message: 'Invalid Credentials' } }, 401);
    if (u.pathname === '/drive/v3/about') return json({ user: { emailAddress: 'eu@exemplo.com' } });
    if (u.pathname === '/drive/v3/files') {
      const qq = u.searchParams.get('q');
      if (qq.startsWith('sharedWithMe')) return json({ files: [{ id: 'sh1', name: 'Curso compartilhado', mimeType: FOLDER_MT }] });
      // consultas em lote: "('a' in parents or 'b' in parents)"
      const ids = [...qq.matchAll(/'([^']+)' in parents/g)].map((m) => m[1]);
      return json({ files: ids.flatMap((id) => (tree[id] || []).map((x) => ({ ...x, parents: [id] }))) });
    }
    if (u.pathname.startsWith('/drive/v3/files/') && u.searchParams.get('alt') === 'media') {
      const m = /bytes=(\d+)-(\d*)/.exec((opts.headers || {}).Range || '');
      const s = m ? Number(m[1]) : 0;
      const e = m && m[2] ? Number(m[2]) : VIDEO.length - 1;
      if (u.pathname.endsWith('/v3')) return json({ error: { errors: [{ reason: 'cannotDownloadFile' }] } }, 403);
      return new Response(VIDEO.subarray(s, e + 1), {
        status: m ? 206 : 200,
        headers: { 'content-type': 'video/mp4', 'content-length': String(e - s + 1), ...(m ? { 'content-range': `bytes ${s}-${e}/${VIDEO.length}` } : {}) },
      });
    }
    return json({ error: { message: 'não simulado ' + u.href } }, 404);
  };

  const dstore = new Store(path.join(tmp, 'drive'), null);
  dstore.save = () => {};
  const drive = new DriveService({ store: dstore, dataDir: path.join(tmp, 'drive'), fetchImpl: fakeFetch });

  await ok('drive: valida credenciais', () => {
    assert.throws(() => drive.saveCredentials('abc', 'GOCSPX-123456'), /Client ID/);
    drive.saveCredentials('123-abc.apps.googleusercontent.com', 'GOCSPX-segredo123');
    assert.ok(drive.hasCredentials());
    assert.ok(!drive.connected());
  });

  await ok('drive: login OAuth no navegador com PKCE', async () => {
    drive.openBrowser = (authUrl) => {
      const a = new URL(authUrl);
      assert.strictEqual(a.searchParams.get('scope'), 'https://www.googleapis.com/auth/drive.readonly');
      assert.strictEqual(a.searchParams.get('code_challenge_method'), 'S256');
      drive._challenge = a.searchParams.get('code_challenge');
      // simula o Google redirecionando o navegador de volta ao app
      get(`${a.searchParams.get('redirect_uri')}/?state=${a.searchParams.get('state')}&code=CODE123`);
    };
    const st = await drive.connect();
    assert.ok(st.connected);
    assert.strictEqual(st.email, 'eu@exemplo.com');
    assert.strictEqual(dstore.getSecret('gRefresh'), 'rt1');
    const tokCall = calls.find((c) => c.url.href.includes('oauth2') && String(c.opts.body).includes('authorization_code'));
    const verifier = new URLSearchParams(String(tokCall.opts.body)).get('code_verifier');
    const expected = crypto.createHash('sha256').update(verifier).digest('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    assert.strictEqual(drive._challenge, expected, 'code_verifier não bate com o code_challenge');
  });

  await ok('drive: login rejeita retorno com state errado', async () => {
    const d2 = new DriveService({ store: dstore, dataDir: path.join(tmp, 'drive'), fetchImpl: fakeFetch });
    let redirect;
    d2.openBrowser = (authUrl) => { redirect = new URL(authUrl).searchParams.get('redirect_uri'); };
    const p = d2.connect({ timeoutMs: 400 });
    await new Promise((r) => setTimeout(r, 50));
    const r = await get(`${redirect}/?state=errado&code=X`);
    assert.match(r.body.toString(), /Invalid link/);
    await assert.rejects(p, /Timed out/);
  });

  await ok('drive: "Compartilhados comigo" lista só pastas', async () => {
    const r = await drive.browse('shared');
    assert.deepStrictEqual(r.map((x) => x.name), ['Curso compartilhado']);
    const root = await drive.browse('m1');
    assert.deepStrictEqual(root.map((x) => [x.kind, x.name]), [['folder', 'Extras (atalho)'], ['video', 'intro.mp4']]);
    assert.strictEqual(root[0].id, 'ex', 'atalho de pasta aponta para a pasta real');
  });

  await ok('drive: pasta vira módulo (aulas em ordem, seções, materiais)', async () => {
    drive.addFolder('ROOT', 'Meu Curso');
    const courses = drive.listCourses();
    assert.deepStrictEqual(courses.map((c) => [c.id, c.title, c.source]), [['gd:ROOT', 'Meu Curso', 'drive']]);
    const lessons = await drive.getLessons('gd:ROOT');
    assert.deepStrictEqual(lessons.map((l) => l.fileName), ['Aula 2 - Começo.mp4', 'Aula 10 - Fim.mp4', 'intro.mp4', 'bonus.mkv']);
    assert.deepStrictEqual(lessons.map((l) => l.section), ['', '', 'Módulo 1', 'Módulo 1']);
    assert.strictEqual(lessons[3].sub, 'Extras (atalho)');
    assert.strictEqual(lessons[1].duration, 61);
    assert.strictEqual(lessons[2].blocked, true);
    assert.deepStrictEqual(lessons.map((l) => l.order), [0, 1, 2, 3]);
    const mats = await drive.getMaterials('gd:ROOT');
    assert.deepStrictEqual(mats.map((m) => m.fileName), ['apostila.pdf', 'arquivos.zip'], 'Docs nativos ficam de fora');
  });

  await ok('drive: pasta com 100 subpastas é lida em paralelo, completa e em ordem', async () => {
    tree.BIG = Array.from({ length: 100 }, (_, i) => ({ id: 'f' + i, name: 'Módulo ' + (i + 1), mimeType: FOLDER_MT }));
    for (let i = 0; i < 100; i++) tree['f' + i] = [{ id: 'bv' + i, name: 'aula.mp4', mimeType: 'video/mp4', size: '1' }];
    drive.addFolder('BIG', 'Curso grande');
    const before = calls.filter((c) => c.url.pathname === '/drive/v3/files').length;
    const progress = [];
    const onEv = (e) => { if (e.type === 'drive-progress') progress.push(e); };
    drive.on('event', onEv);
    const lessons = await drive.getLessons('gd:BIG');
    drive.off('event', onEv);
    const used = calls.filter((c) => c.url.pathname === '/drive/v3/files').length - before;
    assert.strictEqual(lessons.length, 100);
    assert.deepStrictEqual(lessons.slice(0, 3).map((l) => l.section), ['Módulo 1', 'Módulo 2', 'Módulo 3']);
    assert.strictEqual(lessons[99].section, 'Módulo 100', 'ordem natural das pastas');
    assert.strictEqual(used, 101, 'uma consulta por pasta');
    assert.ok(progress.length && progress[progress.length - 1].videos === 100);
  });

  await ok('drive: pasta invólucro ("Cursos") não vira módulo único', async () => {
    tree.WRAP = [{ id: 'cur', name: 'Cursos', mimeType: FOLDER_MT }, { id: 'leia', name: 'LEIA.pdf', mimeType: 'application/pdf', size: '5' }];
    tree.cur = [{ id: 'ca', name: '01 - Python', mimeType: FOLDER_MT }, { id: 'cb', name: '02 - SQL', mimeType: FOLDER_MT }];
    tree.ca = [{ id: 'p1', name: 'a.mp4', mimeType: 'video/mp4', size: '1' }];
    tree.cb = [{ id: 's1', name: 'b.mp4', mimeType: 'video/mp4', size: '1' }];
    drive.addFolder('WRAP', 'Pacote');
    const lessons = await drive.getLessons('gd:WRAP');
    assert.deepStrictEqual(lessons.map((l) => l.section), ['01 - Python', '02 - SQL']);
  });

  await ok('drive: pacote de cursos vira categorias com módulos', async () => {
    tree.PACK = [{ id: 'k1', name: 'Cursos', mimeType: FOLDER_MT }, { id: 'k2', name: 'Trilhas', mimeType: FOLDER_MT }];
    tree.k1 = [{ id: 'k1a', name: '01 - Dash', mimeType: FOLDER_MT }, { id: 'k1b', name: '02 - Pandas', mimeType: FOLDER_MT }];
    tree.k2 = [{ id: 'k2a', name: 'Trilha IA', mimeType: FOLDER_MT }];
    tree.k1a = [{ id: 'd1', name: '1 Intro - Catálogo no Telegram @canal.mp4', mimeType: 'video/mp4', size: '1' }, { id: 'k1aa', name: 'Projeto 1', mimeType: FOLDER_MT }];
    tree.k1aa = [{ id: 'd2', name: 'p.mp4', mimeType: 'video/mp4', size: '1' }];
    tree.k1b = [{ id: 'd3', name: 'x.mp4', mimeType: 'video/mp4', size: '1' }];
    tree.k2a = [{ id: 'd4', name: 'y.mp4', mimeType: 'video/mp4', size: '1' }];
    drive.addFolder('PACK', 'Pacote 2026');
    const ls = await drive.getLessons('gd:PACK');
    assert.deepStrictEqual(ls.map((l) => [l.cat, l.section, l.sub]), [['Cursos', '01 - Dash', ''], ['Cursos', '01 - Dash', 'Projeto 1'], ['Cursos', '02 - Pandas', ''], ['Trilhas', 'Trilha IA', '']]);
  });

  await ok('drive: renova token vencido (401) e repete', async () => {
    drive._token = { access: 'velho', exp: Date.now() + 3600000 };
    const r = await drive.browse('shared');
    assert.strictEqual(r.length, 1);
    assert.strictEqual(drive._token.access, 'tok2');
  });

  await ok('drive: streaming com Range pelo servidor local', async () => {
    const dsrv = createMediaServer(tg, drive);
    const dbase = await dsrv.start();
    const r = await get(`${dbase}/v/${encodeURIComponent('gd:ROOT')}/v1`, { Range: 'bytes=1000-1999' });
    assert.strictEqual(r.status, 206);
    assert.strictEqual(r.headers['content-range'], `bytes 1000-1999/${VIDEO.length}`);
    assert.ok(r.body.equals(VIDEO.subarray(1000, 2000)));
    const b = await get(`${dbase}/v/${encodeURIComponent('gd:ROOT')}/v3`, { Range: 'bytes=0-' });
    assert.strictEqual(b.status, 403, 'download bloqueado pelo dono');
    dsrv.stop();
  });

  await ok('drive: token revogado desconecta e avisa', async () => {
    dstore.setSecret('gRefresh', 'revogado');
    drive._token = null;
    let ev = null;
    drive.once('event', (e) => { ev = e; });
    await assert.rejects(drive.browse('shared'), /expired/);
    assert.strictEqual(ev && ev.type, 'drive-disconnected');
    assert.ok(!drive.connected());
  });

  await ok('conta: API ID/Hash sobem para a conta e chegam em outro aparelho sem digitar', async () => {
    const { SyncService } = require('../core/sync');
    let doc = null;
    const realFetch = global.fetch;
    global.fetch = async (url, o = {}) => {
      const body = o.body ? JSON.parse(o.body) : null;
      if (o.method === 'PATCH') { doc = { fields: { ...(doc ? doc.fields : {}), ...body.fields } }; return { ok: true, status: 200, json: async () => ({}) }; }
      return doc ? { ok: true, status: 200, json: async () => doc } : { ok: false, status: 404, json: async () => ({}) };
    };
    const mk = () => {
      const secrets = { syncRefresh: 'r', syncUid: 'u' };
      const store = { data: { progress: {}, notes: {}, last: null, dismissed: {}, library: {}, hidden: {}, kinds: {}, sync: {} }, file: 'x',
        getSecret: (k) => secrets[k] || null, setSecret: (k, v) => { secrets[k] = String(v); }, delSecret() {}, save() {}, flush() {} };
      const s = new SyncService(store); s._idToken = 't'; s._expires = Date.now() + 1e6;
      return { s, store };
    };
    try {
      const a = mk(); a.store.setSecret('apiId', 12345); a.store.setSecret('apiHash', 'a'.repeat(32));
      await a.s.sync();
      const b = mk();
      await b.s.sync();
      assert.strictEqual(b.store.getSecret('apiId'), '12345');
      assert.strictEqual(b.store.getSecret('apiHash'), 'a'.repeat(32));
      assert.ok(!('session' in doc.fields), 'a sessão do Telegram não sobe');
    } finally { global.fetch = realFetch; }
  });

  await ok('conta: telefone do Telegram sobe, chega em outro aparelho e pode ser esquecido', async () => {
    const { SyncService } = require('../core/sync');
    let doc = null;
    const realFetch = global.fetch;
    global.fetch = async (url, o = {}) => {
      const body = o.body ? JSON.parse(o.body) : null;
      if (o.method === 'PATCH') { doc = { fields: { ...(doc ? doc.fields : {}), ...body.fields } }; return { ok: true, status: 200, json: async () => ({}) }; }
      return doc ? { ok: true, status: 200, json: async () => doc } : { ok: false, status: 404, json: async () => ({}) };
    };
    const mk = () => {
      const secrets = { syncRefresh: 'r', syncUid: 'u' };
      const store = { data: { progress: {}, notes: {}, last: null, dismissed: {}, library: {}, hidden: {}, kinds: {}, sync: {} }, file: 'x',
        getSecret: (k) => secrets[k] || null, setSecret: (k, v) => { secrets[k] = String(v); }, delSecret: (k) => { delete secrets[k]; }, save() {}, flush() {} };
      const s = new SyncService(store); s._idToken = 't'; s._expires = Date.now() + 1e6;
      return { s, store };
    };
    try {
      const a = mk(); a.store.setSecret('phone', '+5511999990000');
      await a.s.sync();
      const b = mk();
      await b.s.sync();
      assert.strictEqual(b.store.getSecret('phone'), '+5511999990000');
      assert.ok(!('session' in doc.fields), 'a sessão do Telegram não sobe');
      await b.s.forgetPhone();
      assert.strictEqual(b.store.getSecret('phone'), null);
      const c = mk(); await c.s.sync();
      assert.strictEqual(c.store.getSecret('phone'), null, 'apagado na conta');
      b.store.setSecret('phone', 'x'); b.s.signOut();
      assert.strictEqual(b.store.getSecret('phone'), null, 'sair da conta apaga o telefone local');
    } finally { global.fetch = realFetch; }
  });

  await ok('conta: trocar senha, confirmar e-mail, excluir conta e validar telefone', async () => {
    const { SyncService, normalizePhone } = require('../core/sync');
    assert.strictEqual(normalizePhone('+55 (11) 99999-0000'), '+5511999990000');
    assert.strictEqual(normalizePhone('11999990000'), '');
    const calls = [];
    const realFetch = global.fetch;
    global.fetch = async (url, o = {}) => {
      calls.push((o.method || 'GET') + ' ' + url.replace(/\?.*/, '').split('/').slice(-2).join('/'));
      if (/accounts:lookup/.test(url)) return { ok: true, status: 200, json: async () => ({ users: [{ emailVerified: true }] }) };
      if (/accounts:update/.test(url)) return { ok: true, status: 200, json: async () => ({ idToken: 'n', refreshToken: 'novo', localId: 'u', expiresIn: '3600' }) };
      return { ok: true, status: 200, json: async () => ({}) };
    };
    const secrets = { syncRefresh: 'r', syncUid: 'u', phone: '+5511999990000', tmdb: 'k' };
    const store = { data: { sync: { email: 'a@b.c' } }, file: 'x', getSecret: (k) => secrets[k] || null, setSecret: (k, v) => { secrets[k] = String(v); }, delSecret: (k) => { delete secrets[k]; }, save() {}, flush() {} };
    try {
      const s = new SyncService(store); s._idToken = 't'; s._expires = Date.now() + 1e6;
      assert.deepStrictEqual(s.summary(), { progress: true, tmdb: true, telegramKeys: false, phone: true });
      await assert.rejects(() => s.changePassword('123'));
      await s.changePassword('123456');
      assert.strictEqual(secrets.syncRefresh, 'novo');
      assert.strictEqual(await s.refreshVerified(), true);
      assert.strictEqual(s.status().verified, true);
      await s.deleteAccount();
      assert.ok(calls.some((c) => c.startsWith('DELETE ')), 'apaga o documento');
      assert.ok(calls.some((c) => /accounts:delete/.test(c)), 'apaga a conta de login');
      assert.strictEqual(s.signedIn, false);
      assert.strictEqual(secrets.phone, undefined);
    } finally { global.fetch = realFetch; }
  });

  await ok('quadrinhos: página lida de cada edição se junta pela mais recente', async () => {
    const { mergeState } = require('../core/sync');
    const m = mergeState({ comics: { c: { 1: { page: 5, at: 10 } } } }, { comics: { c: { 1: { page: 9, at: 20 }, 2: { page: 1, at: 5 } } } }, 0, 0);
    assert.strictEqual(m.comics.c[1].page, 9);
    assert.strictEqual(m.comics.c[2].page, 1);
  });

  await ok('conta: renovar o token guarda o novo refresh_token (não apaga a sessão)', async () => {
    const { SyncService } = require('../core/sync');
    const secrets = { syncRefresh: 'velho', syncUid: 'u' };
    const store = { data: { sync: { email: 'a@b.c' } }, file: 'x', getSecret: (k) => secrets[k] || null, setSecret: (k, v) => { secrets[k] = String(v); }, delSecret() {}, save() {}, flush() {} };
    const s = new SyncService(store);
    s._saveSession({ access_token: 'T', id_token: 'T', refresh_token: 'novo', user_id: 'u', expires_in: '3600' });
    assert.strictEqual(secrets.syncRefresh, 'novo');
    s._saveSession({ idToken: 'T2', refreshToken: 'login', localId: 'u', expiresIn: '3600' }, 'a@b.c');
    assert.strictEqual(secrets.syncRefresh, 'login');
  });

  srv.stop();
  console.log(`\n${passed} testes passaram`);
  fs.rmSync(tmp, { recursive: true, force: true });
})();

ok('filmes: reconhece e lê o post', () => {
  assert.ok(isMoviePost(MOVIE));
  assert.ok(!isMoviePost('Bom dia pessoal'));
  const m = parseMoviePost(MOVIE);
  assert.strictEqual(m.title, 'Missão No Mar Vermelho');
  assert.strictEqual(m.year, '2019');
  assert.strictEqual(m.audio, 'DUB');
  assert.deepStrictEqual(m.genres, ['Drama', 'Suspense']);
  assert.ok(m.plot.startsWith('Agentes'));
});
ok('filmes: liga cada vídeo ao post anterior', () => {
  const r = matchPosts([{ id: 1, text: 'a' }, { id: 3, text: 'b' }], [2, 4, 5]);
  assert.strictEqual(r.get(2).id, 1);
  assert.strictEqual(r.get(4).id, 3);
  assert.ok(!r.has(5));
});

ok('séries: lê temporada e episódio das legendas', () => {
  const a = parseEpisode('Chaotic T02 E26 Dublado');
  assert.strictEqual(episodeSection(a), 'Chaotic · Temporada 2');
  assert.strictEqual(episodeTitle(a), 'Episódio 26 · Dublado');
  const b = parseEpisode('🇧🇷 | Dublado • 2ª Temporada Episódio 08 @Canal');
  assert.strictEqual(episodeSection(b), 'Temporada 2');
  assert.strictEqual(b.episode, 8);
  assert.strictEqual(parseEpisode('Batman: A Queda do Morcego - Parte 1 (2026) 1080p'), null);
});
ok('biblioteca: canal sem marca continua como antes', () => {
  const st = new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'lib-')));
  const tg = new TelegramService({ store: st, dataDir: tmp });
  assert.strictEqual(tg._isLibrary('1'), false);
  tg.setLibrary('1', true);
  assert.strictEqual(tg._isLibrary('1'), true);
  tg.setLibrary('1', false);
  assert.strictEqual(tg._isLibrary('1'), false);
});

ok('sync: junta progresso, anotações, último e biblioteca sem perder nada', () => {
  const { mergeState } = require('../core/sync');
  const local = { progress: { a: { 1: { pos: 50, updated: 100 }, 2: { pos: 5, updated: 300 } } }, notes: { a: { 1: 'local' } }, last: { courseId: 'a', lessonId: 2, updated: 300 }, dismissed: { x: 10 }, library: { a: true } };
  const remote = { progress: { a: { 1: { pos: 90, updated: 200 }, 3: { pos: 1, updated: 50 } } }, notes: { a: { 1: 'nuvem', 2: 'só nuvem' } }, last: { courseId: 'a', lessonId: 1, updated: 200 }, dismissed: { x: 20 }, library: { b: true } };
  const m = mergeState(local, remote, 0, 10);
  assert.strictEqual(m.progress.a[1].pos, 90); // nuvem mais nova
  assert.strictEqual(m.progress.a[2].pos, 5); // só local
  assert.strictEqual(m.progress.a[3].pos, 1); // só nuvem
  assert.strictEqual(m.last.lessonId, 2);
  assert.strictEqual(m.notes.a[1], 'local'); // local mais novo
  assert.strictEqual(m.notes.a[2], 'só nuvem');
  assert.strictEqual(m.dismissed.x, 20);
  assert.deepStrictEqual(m.library, { a: true, b: true });
  assert.strictEqual(mergeState(local, remote, 99, 10).notes.a[1], 'nuvem');
});

ok('mp4: cabeçalho do primeiro mdat passa a cobrir o resto do arquivo', () => {
  const box = (type, size) => { const b = Buffer.alloc(size); b.writeUInt32BE(size, 0); b.write(type, 4, 'latin1'); return b; };
  const file = Buffer.concat([box('ftyp', 24), box('moov', 40), box('mdat', 100), box('mdat', 100)]); // 264 bytes
  const st = new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'mdat-')));
  const svc = new TelegramService({ store: st, dataDir: tmp, patchMdat: true });
  svc._msgCache.set('c:1', { t: Date.now(), m: { media: { document: { size: file.length } } } });
  svc._maybePatchMdat('c', 1, 0, file);
  assert.strictEqual(file.readUInt32BE(64), file.length - 64); // 1º mdat agora vai até o fim
  assert.strictEqual(file.readUInt32BE(164), 100); // o resto não muda
  // mdat único (já é um bloco só): não mexe
  const one = Buffer.concat([box('ftyp', 24), box('moov', 40), box('mdat', 100)]);
  svc._msgCache.set('c:2', { t: Date.now(), m: { media: { document: { size: one.length } } } });
  svc._maybePatchMdat('c', 2, 0, one);
  assert.strictEqual(one.readUInt32BE(64), 100);
  // fMP4 (mvex): não mexe
  const moov = box('moov', 48); moov.write('mvex', 20, 'latin1');
  const frag = Buffer.concat([box('ftyp', 24), moov, box('mdat', 100), box('mdat', 100)]);
  svc._msgCache.set('c:3', { t: Date.now(), m: { media: { document: { size: frag.length } } } });
  svc._maybePatchMdat('c', 3, 0, frag);
  assert.strictEqual(frag.readUInt32BE(72), 100);
});

ok('mp4: corrige o pedaço do mdat que chegou antes do pedaço 0 (moov maior que um pedaço)', () => {
  const { REQ } = require('../src/telegram');
  const box = (type, size) => { const b = Buffer.alloc(size); b.writeUInt32BE(size, 0); b.write(type, 4, 'latin1'); return b; };
  const moovSize = REQ + 4096; // maior que um pedaço
  const file = Buffer.concat([box('ftyp', 24), box('moov', moovSize), box('mdat', 5000), box('mdat', 5000)]);
  const mdatAt = 24 + moovSize;
  const st = new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'mdat2-')));
  const svc = new TelegramService({ store: st, dataDir: tmp, patchMdat: true });
  svc._msgCache.set('c:9', { t: Date.now(), m: { media: { document: { size: file.length } } } });
  const c0 = Buffer.from(file.subarray(0, REQ));
  const c1 = Buffer.from(file.subarray(REQ, REQ * 2));
  svc._maybePatchMdat('c', 9, 1, c1); // o pedaço 1 chega primeiro: ainda não dá para saber onde está o mdat
  svc._chunks.set('c:9:1', c1);
  svc._maybePatchMdat('c', 9, 0, c0); // o pedaço 0 revela a posição e corrige o que já está em cache
  assert.strictEqual(c1.readUInt32BE(mdatAt - REQ), file.length - mdatAt);
});

ok('ocultar canal: vence o mais recente e sincroniza entre aparelhos', () => {
  const { mergeState } = require('../core/sync');
  const local = { hidden: { a: { on: true, at: 100 }, b: { on: true, at: 100 } } };
  const remote = { hidden: { a: { on: false, at: 200 }, c: { on: true, at: 50 } } };
  const m = mergeState(local, remote, 0, 0);
  assert.strictEqual(m.hidden.a.on, false); // mostrar de novo, mais recente, vence
  assert.strictEqual(m.hidden.b.on, true);
  assert.strictEqual(m.hidden.c.on, true);
  const st = new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'hid-')));
  assert.strictEqual(st.setHidden('x', true), true);
  assert.strictEqual(st.data.hidden.x.on, true);
});

ok('tipos: escolha explícita define biblioteca, e sincroniza pelo mais recente', () => {
  const { mergeState } = require('../core/sync');
  const st = new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'kind-')));
  const svc = new TelegramService({ store: st, dataDir: tmp });
  assert.strictEqual(svc._isLibrary('1'), false);
  svc.setKind('1', 'anime');
  assert.strictEqual(svc._isLibrary('1'), true);
  assert.strictEqual(svc._kindOf('1', 'x'), 'anime');
  svc.setKind('1', 'none');
  assert.strictEqual(svc._isLibrary('1'), false);
  assert.throws(() => svc.setKind('1', 'qualquer'));
  // sugestão pelo conteúdo já carregado
  st.data.library['2'] = true;
  st.data.lessons['2'] = { items: [{ section: 'Chaotic · Temporada 1' }, { section: 'Chaotic · Temporada 2' }] };
  assert.strictEqual(svc._kindOf('2', 'Chaotic'), 'series');
  assert.strictEqual(svc._kindOf('2', 'Animes AniCat'), 'anime');
  const m = mergeState({ kinds: { a: { kind: 'movie', at: 1 } } }, { kinds: { a: { kind: 'series', at: 2 } } }, 0, 0);
  assert.strictEqual(m.kinds.a.kind, 'series');
});

ok('zip por trechos: índice lido só do fim do arquivo (comentário, arquivo pequeno, índice fora do trecho)', async () => {
  const JSZip = require('jszip');
  const { parseCentralDirectory, localDataStart } = require('../core/zip-index');
  const zlib = require('zlib');
  const mk = async (n, comment, store) => {
    const z = new JSZip();
    for (let i = 0; i < n; i++) z.file(`p/${i + 1}.jpg`, crypto.randomBytes(300 + i), store ? { compression: 'STORE' } : { compression: 'DEFLATE' });
    z.file('p/', null, { dir: true });
    return z.generateAsync({ type: 'uint8array', comment });
  };
  // pequeno, com comentário, trecho = arquivo inteiro
  const a = await mk(3, 'um comentário qualquer', true);
  let r = parseCentralDirectory(a, a.length);
  assert.deepStrictEqual(r.entries.filter((e) => !e.dir).map((e) => e.name), ['p/1.jpg', 'p/2.jpg', 'p/3.jpg']);
  // cada entrada aponta para os dados certos
  const e1 = r.entries.find((e) => e.name === 'p/2.jpg');
  const ds = localDataStart(a.subarray(e1.offset, e1.offset + 30 + e1.nameLen + e1.extraLen + 100));
  assert.strictEqual(e1.size, 301);
  assert.strictEqual(a.subarray(e1.offset + ds, e1.offset + ds + e1.comp).length, 301);
  // arquivo maior, trecho curto: pede mais; depois com o trecho certo lê tudo (deflate confere)
  const b = await mk(400, 'c'.repeat(100), false);
  const small = parseCentralDirectory(b.subarray(b.length - 200), b.length);
  assert.ok(small.need > 200 && !small.entries);
  r = parseCentralDirectory(b.subarray(b.length - small.need), b.length);
  assert.strictEqual(r.entries.filter((e) => !e.dir).length, 400);
  const e = r.entries.find((x) => x.name === 'p/10.jpg');
  const start = e.offset + localDataStart(b.subarray(e.offset, e.offset + 30 + e.nameLen + e.extraLen + 64));
  const raw = e.method === 8 ? zlib.inflateRawSync(Buffer.from(b.subarray(start, start + e.comp))) : b.subarray(start, start + e.comp);
  assert.strictEqual(raw.length, 309);
  // não é ZIP
  assert.throws(() => parseCentralDirectory(new Uint8Array(1000), 1000), /NOT_ZIP/);
});

ok('quadrinhos: agrupa edições pela série a partir do nome do arquivo', async () => {
  const { parseSeries, groupSeries } = await import('../mobile/src/ui/series.js');
  const d = parseSeries('Dominó - Prodígios (2019) (Completa) (#05 ed).cbr');
  assert.strictEqual(d.name, 'Dominó - Prodígios (2019)');
  assert.strictEqual(d.num, null); // "Completa": o arquivo é a série inteira
  const e = parseSeries('Dominó - Prodígios (2019) (#03 ed).cbr');
  assert.strictEqual(e.key, d.key);
  assert.strictEqual(e.num, 3);
  assert.strictEqual(parseSeries('O Que Aconteceria Se Magia (2018) (MdHQ-Renegados).cbr').name, 'O Que Aconteceria Se Magia (2018)');
  assert.strictEqual(parseSeries('Saga_Vol. 2.cbz').num, 2);
  assert.strictEqual(parseSeries('Turma da Monica nº 12.pdf').name, 'Turma da Monica');
  const g = groupSeries([
    { title: 'Batman #2.cbz' }, { title: 'Matteo Ricci Na Cidade Proibida.cbr' }, { title: 'BATMAN #1.cbz' }, { title: 'Batman #10.cbz' },
  ]);
  assert.deepStrictEqual(g.map((x) => x.items.length), [3, 1]);
  assert.deepStrictEqual(g[0].items.map((x) => x.num), [1, 2, 10]);
});

// ---- Design system: contraste dos tokens (WCAG AA) nos dois temas, e CSS sem cor solta de marca ----
ok('design: tokens com contraste AA nos dois temas', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'design', 'tokens.css'), 'utf8');
  const block = (re) => css.match(re)[1];
  const dark = block(/:root \{([\s\S]*?)\n\}/), light = block(/:root\[data-theme="light"\] \{([\s\S]*?)\n\}/);
  const get = (b, k, base = {}) => { const m = b.match(new RegExp('--' + k + ':\\s*(#[0-9A-Fa-f]{6})')); return m ? m[1] : base[k]; };
  const lum = (h) => { const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const d = {}; for (const k of ['ds-ink-1', 'ds-ink-2', 'ds-ink-3', 'ds-fg-1', 'ds-fg-2', 'ds-fg-3', 'ds-brand', 'ds-brand-hi', 'ds-brand-ink', 'ds-ok', 'ds-danger']) d[k] = get(dark, k);
  const l = {}; for (const k of Object.keys(d)) l[k] = get(light, k, d);
  for (const [name, th] of [['escuro', d], ['claro', l]]) {
    for (const bg of ['ds-ink-1', 'ds-ink-2', 'ds-ink-3']) {
      for (const fg of ['ds-fg-1', 'ds-fg-2', 'ds-fg-3', 'ds-brand', 'ds-brand-hi', 'ds-danger']) {
        assert.ok(ratio(th[fg], th[bg]) >= 4.5, `${name}: ${fg} sobre ${bg} = ${ratio(th[fg], th[bg]).toFixed(2)}`);
      }
    }
    assert.ok(ratio(th['ds-brand-ink'], th['ds-brand']) >= 4.5, `${name}: texto sobre a marca`);
  }
});

ok('aviso de versão nova vem das releases do GitHub', async () => {
  const { pickUpdate, checkUpdate, newer } = require('../src/update');
  const tag = (v) => 'https://github.com/bbrunabrito/Lectern/releases/tag/' + v;
  assert.equal(pickUpdate(tag('desktop-v1.3.10'), '1.3.1').name, '1.3.10');
  assert.equal(pickUpdate(tag('desktop-v1.3.1'), '1.3.1'), null);
  assert.equal(pickUpdate(tag('desktop-v1.3.0'), '1.3.1'), null);
  assert.equal(pickUpdate(tag('mobile-v9.0.0'), '1.3.1'), null);
  assert.equal(pickUpdate('https://evil.example/releases/tag/desktop-v9.0.0', '1.3.1'), null);
  assert.equal(pickUpdate(null, '1.3.1'), null);
  assert.ok(newer('2.0.0', '1.9.9') && !newer('1.9.9', '2.0.0'));
  let asked = null;
  const fake = async (u, o) => { asked = [u, o.redirect]; return { headers: { get: (h) => (h === 'location' ? tag('desktop-v1.3.1') : null) } }; };
  const u = await checkUpdate('1.3.0', fake);
  assert.equal(u.name, '1.3.1'); assert.equal(u.url, tag('desktop-v1.3.1'));
  assert.deepEqual(asked, ['https://github.com/bbrunabrito/Lectern/releases/latest', 'manual']);
  assert.equal(await checkUpdate('1.3.0', async () => { throw new Error('offline'); }), null);
});
