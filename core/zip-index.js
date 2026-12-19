'use strict';
// Leitura do índice (central directory) de um ZIP a partir de um trecho do FIM do arquivo.
// Não depende de nada do Node: usa só Uint8Array, então vale no desktop, no celular e nos testes.

const u16 = (b, o) => b[o] | (b[o + 1] << 8);
const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
const utf8 = (b) => new TextDecoder('utf-8').decode(b);

/**
 * tail: últimos bytes do arquivo; fileSize: tamanho total.
 * Devolve { entries } ou { need } (bytes do fim que precisam ser baixados para cobrir o índice).
 * Lança Error('ZIP64' | 'NOT_ZIP' | 'ENCRYPTED' | 'BAD_CD') quando não dá para ler por trechos.
 */
function parseCentralDirectory(tail, fileSize) {
  const base = fileSize - tail.length; // posição do início de `tail` no arquivo
  let e = -1;
  for (let i = tail.length - 22; i >= 0 && i >= tail.length - 22 - 65535; i--) {
    if (tail[i] === 0x50 && tail[i + 1] === 0x4b && tail[i + 2] === 5 && tail[i + 3] === 6) {
      if (i + 22 + u16(tail, i + 20) === tail.length) { e = i; break; } // o comentário tem de ir até o fim
      if (e < 0) e = i;
    }
  }
  if (e < 0) {
    if (base > 0) return { need: Math.min(fileSize, tail.length * 2) }; // pode estar mais atrás (comentário grande)
    throw new Error('NOT_ZIP');
  }
  const total = u16(tail, e + 10), cdSize = u32(tail, e + 12), cdOff = u32(tail, e + 16);
  if (total === 0xffff || cdSize === 0xffffffff || cdOff === 0xffffffff) throw new Error('ZIP64');
  const cdStart = base + e - cdSize; // posição real do índice (tolera bytes antes do ZIP)
  if (cdStart < 0 || cdStart > base + e) throw new Error('BAD_CD');
  if (cdStart < base) return { need: fileSize - cdStart };
  const entries = [];
  let p = cdStart - base;
  const end = e;
  while (p + 46 <= end && u32(tail, p) === 0x02014b50) {
    const flags = u16(tail, p + 8), method = u16(tail, p + 10);
    const comp = u32(tail, p + 20), size = u32(tail, p + 24);
    const nl = u16(tail, p + 28), el = u16(tail, p + 30), cl = u16(tail, p + 32);
    const off = u32(tail, p + 42);
    if (comp === 0xffffffff || size === 0xffffffff || off === 0xffffffff) throw new Error('ZIP64');
    const name = utf8(tail.subarray(p + 46, p + 46 + nl));
    entries.push({ name, method, comp, size, offset: off, nameLen: nl, extraLen: el, encrypted: !!(flags & 1), dir: name.endsWith('/') });
    p += 46 + nl + el + cl;
  }
  if (!entries.length && total) throw new Error('BAD_CD');
  if (entries.some((x) => x.encrypted)) throw new Error('ENCRYPTED');
  return { entries };
}

// Cabeçalho local (30 bytes + nome + extra): onde começam os dados da entrada, relativo ao início do cabeçalho.
function localDataStart(hdr) {
  if (hdr.length < 30 || u32(hdr, 0) !== 0x04034b50) throw new Error('BAD_LOCAL');
  return 30 + u16(hdr, 26) + u16(hdr, 28);
}

module.exports = { parseCentralDirectory, localDataStart };
