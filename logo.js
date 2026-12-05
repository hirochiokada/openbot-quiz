'use strict';
// Logo da marca: identifica o formato pela assinatura do arquivo (não pela extensão),
// lê as dimensões, remove metadados (EXIF, XMP, textos) e recusa GIF e SVG.
// Trabalha só com bytes (Uint8Array), então roda no servidor e no navegador (window.Logo).
// A redução para 400 px é feita no navegador (canvas), que também regrava sem metadados.

(function (root) {
  const MAX_BYTES = 500 * 1024; // limite do arquivo enviado
  const MAX_PX = 400;           // maior lado depois da redução

  const ascii = (b, o, n) => {
    let s = '';
    for (let i = 0; i < n && o + i < b.length; i++) s += String.fromCharCode(b[o + i]);
    return s;
  };
  const u32be = (b, o) => ((b[o] << 24) >>> 0) + (b[o + 1] << 16) + (b[o + 2] << 8) + b[o + 3];
  const u32le = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
  const u24le = (b, o) => b[o] | (b[o + 1] << 8) | (b[o + 2] << 16);

  function concat(parts) {
    const total = parts.reduce((n, p) => n + p.length, 0);
    const out = new Uint8Array(total);
    let o = 0;
    for (const p of parts) { out.set(p, o); o += p.length; }
    return out;
  }

  // 'png' | 'jpeg' | 'webp' | 'gif' | 'svg' | null (desconhecido)
  function sniffImage(b) {
    if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 &&
        b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return 'png';
    if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg';
    if (b.length >= 12 && ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 4) === 'WEBP') return 'webp';
    if (ascii(b, 0, 3) === 'GIF') return 'gif';
    const head = ascii(b, 0, Math.min(b.length, 512)).toLowerCase();
    if (head.includes('<svg') || head.startsWith('<?xml')) return 'svg';
    return null;
  }

  // dimensões a partir do cabeçalho; null se não conseguir ler
  function imageSize(b, type) {
    if (type === 'png') {
      if (b.length < 24 || ascii(b, 12, 4) !== 'IHDR') return null;
      return { width: u32be(b, 16), height: u32be(b, 20) };
    }
    if (type === 'jpeg') {
      let i = 2;
      while (i + 9 < b.length) {
        if (b[i] !== 0xff) return null;
        const m = b[i + 1];
        if (m === 0xff) { i++; continue; }
        if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
          return { height: (b[i + 5] << 8) | b[i + 6], width: (b[i + 7] << 8) | b[i + 8] };
        }
        if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue; }
        i += 2 + ((b[i + 2] << 8) | b[i + 3]);
      }
      return null;
    }
    if (type === 'webp') {
      const fourcc = ascii(b, 12, 4);
      if (fourcc === 'VP8X' && b.length >= 30) {
        return { width: 1 + u24le(b, 24), height: 1 + u24le(b, 27) };
      }
      if (fourcc === 'VP8 ' && b.length >= 30 && b[23] === 0x9d && b[24] === 0x01 && b[25] === 0x2a) {
        return { width: ((b[26] | (b[27] << 8)) & 0x3fff), height: ((b[28] | (b[29] << 8)) & 0x3fff) };
      }
      if (fourcc === 'VP8L' && b.length >= 25 && b[20] === 0x2f) {
        const v = u32le(b, 21);
        return { width: (v & 0x3fff) + 1, height: ((v >>> 14) & 0x3fff) + 1 };
      }
      return null;
    }
    return null;
  }

  // copia o arquivo sem EXIF, XMP, textos e comentários; null se estiver malformado
  function stripMetadata(b, type) {
    if (type === 'png') {
      const drop = ['tEXt', 'zTXt', 'iTXt', 'eXIf'];
      const parts = [b.subarray(0, 8)];
      let i = 8;
      let sawEnd = false;
      while (i + 12 <= b.length) {
        const len = u32be(b, i);
        const end = i + 12 + len;
        if (end > b.length) return null;
        const t = ascii(b, i + 4, 4);
        if (!drop.includes(t)) parts.push(b.subarray(i, end));
        i = end;
        if (t === 'IEND') { sawEnd = true; break; }
      }
      if (!sawEnd) return null; // sem IEND: arquivo cortado
      return concat(parts);
    }
    if (type === 'jpeg') {
      const parts = [b.subarray(0, 2)];
      let i = 2;
      while (i < b.length) {
        if (b[i] !== 0xff) return null;
        const m = b[i + 1];
        if (m === 0xff) { i++; continue; }
        if (m === 0xda) { parts.push(b.subarray(i)); break; } // SOS: o resto é a imagem
        if (m === 0xd9 || m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) {
          parts.push(b.subarray(i, i + 2));
          i += 2;
          continue;
        }
        if (i + 4 > b.length) return null;
        const end = i + 2 + ((b[i + 2] << 8) | b[i + 3]);
        if (end > b.length) return null;
        const isMeta = (m >= 0xe1 && m <= 0xef) || m === 0xfe; // APP1..APP15 e COM
        if (!isMeta) parts.push(b.subarray(i, end));
        i = end;
      }
      return concat(parts);
    }
    if (type === 'webp') {
      const chunks = [];
      let i = 12;
      while (i + 8 <= b.length) {
        const fourcc = ascii(b, i, 4);
        const size = u32le(b, i + 4);
        const padded = size + (size & 1);
        const end = i + 8 + padded;
        if (end > b.length + 1) return null;
        const chunk = new Uint8Array(b.subarray(i, Math.min(end, b.length)));
        if (fourcc !== 'EXIF' && fourcc !== 'XMP ') {
          if (fourcc === 'VP8X' && chunk.length > 8) chunk[8] &= ~(0x08 | 0x04); // limpa os bits de EXIF e XMP
          chunks.push(chunk);
        }
        i = end;
      }
      const body = concat(chunks);
      const header = new Uint8Array(12);
      header.set([0x52, 0x49, 0x46, 0x46], 0); // RIFF
      const riffSize = body.length + 4;
      header[4] = riffSize & 0xff; header[5] = (riffSize >>> 8) & 0xff;
      header[6] = (riffSize >>> 16) & 0xff; header[7] = (riffSize >>> 24) & 0xff;
      header.set([0x57, 0x45, 0x42, 0x50], 8); // WEBP
      return concat([header, body]);
    }
    return null;
  }

  // Valida um logo enviado. Devolve { ok, type, width, height, bytes } ou { ok:false, error }.
  function validateLogo(b) {
    if (!b || b.length === 0) return { ok: false, error: 'Arquivo vazio.' };
    if (b.length > MAX_BYTES) return { ok: false, error: 'Arquivo maior que 500 KB. Escolha uma imagem menor.' };
    const type = sniffImage(b);
    if (type === 'gif' || type === 'svg') {
      return { ok: false, error: `Formato ${type.toUpperCase()} não aceito. Use PNG, JPG ou WebP.` };
    }
    if (!type) return { ok: false, error: 'Arquivo não é PNG, JPG ou WebP.' };
    const size = imageSize(b, type);
    if (!size || !size.width || !size.height) return { ok: false, error: 'Não foi possível ler o tamanho da imagem.' };
    if (size.width > MAX_PX || size.height > MAX_PX) {
      return { ok: false, error: `Imagem com ${size.width} x ${size.height} px. O máximo é ${MAX_PX} px; reduza antes de enviar.` };
    }
    const bytes = stripMetadata(b, type);
    if (!bytes) return { ok: false, error: 'Arquivo de imagem corrompido.' };
    return { ok: true, type, width: size.width, height: size.height, bytes };
  }

  const api = { MAX_BYTES, MAX_PX, sniffImage, imageSize, stripMetadata, validateLogo };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Logo = api;
})(typeof self !== 'undefined' ? self : this);
