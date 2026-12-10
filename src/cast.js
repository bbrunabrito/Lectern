const dgram = require('dgram');
const os = require('os');

// Transmissão para TVs por DLNA/UPnP (Samsung, LG, Roku...): acha as TVs na rede local (SSDP)
// e manda a elas o endereço do vídeo (AVTransport). A TV busca o arquivo direto do servidor do app,
// sem recompressão.

const SSDP_ADDR = '239.255.255.250';
const SSDP_PORT = 1900;
const RENDERER = 'urn:schemas-upnp-org:device:MediaRenderer:1';

const xmlEsc = (s) => String(s).replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c]));
const xmlUnesc = (s) => String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const tag = (xml, name) => { const m = new RegExp(`<(?:\\w+:)?${name}[^>]*>([\\s\\S]*?)</(?:\\w+:)?${name}>`, 'i').exec(xml || ''); return m ? xmlUnesc(m[1].trim()) : ''; };

// "1:02:03" <-> segundos
const toClock = (sec) => { const s = Math.max(0, Math.floor(sec || 0)); return `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };
const fromClock = (t) => { const p = String(t || '').split(':').map(Number); return p.length === 3 && p.every((x) => x >= 0) ? p[0] * 3600 + p[1] * 60 + p[2] : 0; };

function lanAddresses() {
  return Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => i.address);
}

// Lê a descrição do aparelho e tira o nome e os endereços de controle.
function parseDevice(xml, location) {
  const base = tag(xml, 'URLBase') || location;
  const service = (kind) => {
    for (const m of xml.matchAll(/<service>([\s\S]*?)<\/service>/gi)) {
      const type = tag(m[1], 'serviceType');
      if (type.includes(`:service:${kind}:`)) return { type, url: new URL(tag(m[1], 'controlURL'), base).href };
    }
    return null;
  };
  const av = service('AVTransport');
  if (!av) return null;
  return { name: tag(xml, 'friendlyName') || new URL(location).hostname, udn: tag(xml, 'UDN'), av };
}

class DlnaCast {
  constructor() {
    this.devices = new Map(); // id -> { id, name, av, localIp }
  }

  // Procura TVs por `ms` milissegundos em todas as placas de rede. Devolve [{ id, name }].
  async discover(ms = 3000) {
    const locations = new Map(); // LOCATION -> IP local da placa que recebeu a resposta
    const sockets = [];
    const query = Buffer.from(`M-SEARCH * HTTP/1.1\r\nHOST: ${SSDP_ADDR}:${SSDP_PORT}\r\nMAN: "ssdp:discover"\r\nMX: 2\r\nST: ${RENDERER}\r\n\r\n`);
    for (const ip of lanAddresses()) {
      const s = dgram.createSocket({ type: 'udp4', reuseAddr: true });
      sockets.push(s);
      s.on('error', () => {});
      s.on('message', (msg) => {
        const m = /^LOCATION:\s*(\S+)/mi.exec(msg.toString());
        if (m && !locations.has(m[1])) locations.set(m[1], ip);
      });
      s.bind(0, ip, () => {
        const shout = () => { try { s.send(query, SSDP_PORT, SSDP_ADDR); } catch {} };
        shout(); setTimeout(shout, 600); setTimeout(shout, 1500); // UDP perde pacote: repete
      });
    }
    await new Promise((r) => setTimeout(r, ms));
    for (const s of sockets) { try { s.close(); } catch {} }

    const found = new Map();
    await Promise.all([...locations].map(async ([location, localIp]) => {
      try {
        const r = await fetch(location, { signal: AbortSignal.timeout(4000) });
        const dev = parseDevice(await r.text(), location);
        if (!dev) return;
        const id = dev.udn || location;
        found.set(id, { id, name: dev.name, av: dev.av, localIp });
      } catch { /* aparelho não respondeu: fica de fora */ }
    }));
    this.devices = found;
    return [...found.values()].map((d) => ({ id: d.id, name: d.name })).sort((a, b) => a.name.localeCompare(b.name));
  }

  device(id) {
    const d = this.devices.get(id);
    if (!d) throw new Error('TV not found');
    return d;
  }

  async _soap(id, action, args = {}) {
    const d = this.device(id);
    const body = `<?xml version="1.0" encoding="utf-8"?><s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" s:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/"><s:Body><u:${action} xmlns:u="${d.av.type}"><InstanceID>0</InstanceID>${Object.entries(args).map(([k, v]) => `<${k}>${xmlEsc(v)}</${k}>`).join('')}</u:${action}></s:Body></s:Envelope>`;
    const r = await fetch(d.av.url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/xml; charset="utf-8"', SOAPACTION: `"${d.av.type}#${action}"`, Connection: 'close' },
      body,
      signal: AbortSignal.timeout(8000),
    });
    const text = await r.text();
    if (!r.ok) throw new Error(tag(text, 'errorDescription') || `TV error ${r.status} (${action})`);
    return text;
  }

  // Manda a TV tocar `url`, começando em `start` segundos.
  async load(id, url, { title = 'Video', mime = 'video/mp4', start = 0 } = {}) {
    const features = 'DLNA.ORG_OP=01;DLNA.ORG_CI=0;DLNA.ORG_FLAGS=01700000000000000000000000000000';
    const meta = `<DIDL-Lite xmlns="urn:schemas-upnp-org:metadata-1-0/DIDL-Lite/" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:upnp="urn:schemas-upnp-org:metadata-1-0/upnp/"><item id="0" parentID="-1" restricted="1"><dc:title>${xmlEsc(title)}</dc:title><upnp:class>object.item.videoItem</upnp:class><res protocolInfo="http-get:*:${xmlEsc(mime)}:${features}">${xmlEsc(url)}</res></item></DIDL-Lite>`;
    try { await this._soap(id, 'Stop'); } catch { /* nada tocando */ }
    await this._soap(id, 'SetAVTransportURI', { CurrentURI: url, CurrentURIMetaData: meta });
    await this._soap(id, 'Play', { Speed: 1 });
    if (start > 3) this._seekWhenPlaying(id, start);
    return true;
  }

  // Muitas TVs só aceitam avançar depois que o vídeo começou: espera tocar e então pula.
  async _seekWhenPlaying(id, start) {
    for (let i = 0; i < 20; i++) {
      await new Promise((r) => setTimeout(r, 750));
      try {
        if ((await this.status(id)).state === 'playing') { await this.seek(id, start); return; }
      } catch { return; }
    }
  }

  pause(id) { return this._soap(id, 'Pause').then(() => true); }
  resume(id) { return this._soap(id, 'Play', { Speed: 1 }).then(() => true); }
  stop(id) { return this._soap(id, 'Stop').then(() => true); }
  seek(id, sec) { return this._soap(id, 'Seek', { Unit: 'REL_TIME', Target: toClock(sec) }).then(() => true); }

  // { state: 'playing' | 'paused' | 'stopped' | 'loading', pos, dur } (segundos)
  async status(id) {
    const [info, posXml] = await Promise.all([this._soap(id, 'GetTransportInfo'), this._soap(id, 'GetPositionInfo')]);
    const raw = tag(info, 'CurrentTransportState');
    const state = raw === 'PLAYING' ? 'playing' : raw === 'PAUSED_PLAYBACK' ? 'paused' : raw === 'TRANSITIONING' ? 'loading' : 'stopped';
    return { state, pos: fromClock(tag(posXml, 'RelTime')), dur: fromClock(tag(posXml, 'TrackDuration')) };
  }
}

module.exports = { DlnaCast, parseDevice, toClock, fromClock };
