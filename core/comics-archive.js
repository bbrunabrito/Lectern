// Converte um arquivo CBR (RAR) em CBZ (ZIP), para o leitor do renderer ler sempre ZIP.
// Roda no processo principal (Node), onde o WebAssembly do unrar não depende do CSP da janela.

const IMAGE_RE = /\.(jpe?g|png|gif|webp)$/i;

async function cbrToCbz(data) {
  const { createExtractorFromData } = require('node-unrar-js');
  const JSZip = require('jszip');
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const extractor = await createExtractorFromData({ data: ab });
  const zip = new JSZip();
  let n = 0;
  for (const f of extractor.extract().files) {
    const h = f.fileHeader;
    if (h.flags.directory || !f.extraction) continue;
    if (!IMAGE_RE.test(h.name) || /__MACOSX|(^|[\\/])\./.test(h.name)) continue;
    zip.file(h.name, f.extraction);
    n++;
  }
  if (!n) throw new Error('nenhuma página encontrada no CBR');
  return zip.generateAsync({ type: 'nodebuffer', compression: 'STORE' });
}

module.exports = { cbrToCbz };
