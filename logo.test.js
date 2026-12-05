'use strict';
const test = require('node:test');
const assert = require('node:assert');
const zlib = require('zlib');
const Logo = require('./logo');
const { normalizeQuiz, validateForLive } = require('./quiz');

// ---------- montadores de arquivos mínimos (sem dependências)
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (const byte of buf) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
const be32 = n => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; };
function pngChunk(type, data) {
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  return Buffer.concat([be32(data.length), td, be32(crc32(td))]);
}
function makePng(w, h, extra = []) {
  const ihdr = Buffer.concat([be32(w), be32(h), Buffer.from([8, 2, 0, 0, 0])]); // 8 bits, RGB
  const raw = zlib.deflateSync(Buffer.alloc(h * (1 + w * 3)));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr), ...extra.map(([t, d]) => pngChunk(t, d)),
    pngChunk('IDAT', raw), pngChunk('IEND', Buffer.alloc(0)),
  ]);
}
function makeJpeg(w, h, withExif) {
  const parts = [Buffer.from([0xff, 0xd8])];
  if (withExif) {
    const body = Buffer.from('Exif\0\0GPS-SECRET-DATA', 'binary');
    parts.push(Buffer.from([0xff, 0xe1, 0, body.length + 2]), body);
  }
  // SOF0: precisão 8, altura, largura, 1 componente
  parts.push(Buffer.from([0xff, 0xc0, 0, 11, 8, h >> 8, h & 0xff, w >> 8, w & 0xff, 1, 1, 0x11, 0]));
  // SOS + dados comprimidos + EOI
  parts.push(Buffer.from([0xff, 0xda, 0, 8, 1, 1, 0, 0, 0x3f, 0, 0x12, 0x34, 0xff, 0xd9]));
  return Buffer.concat(parts);
}
function makeWebp(w, h, withExif) {
  const vp8x = Buffer.alloc(10);
  vp8x[0] = 0x08 | 0x04 | 0x10; // EXIF, XMP e alfa
  vp8x.writeUIntLE(w - 1, 4, 3);
  vp8x.writeUIntLE(h - 1, 7, 3);
  const chunks = [Buffer.concat([Buffer.from('VP8X'), be32le(10), vp8x])];
  if (withExif) {
    const exif = Buffer.from('GPS-SECRET-EXIF!'); // 16 bytes, par
    chunks.push(Buffer.concat([Buffer.from('EXIF'), be32le(exif.length), exif]));
  }
  const body = Buffer.concat(chunks);
  return Buffer.concat([Buffer.from('RIFF'), be32le(body.length + 4), Buffer.from('WEBP'), body]);
}
function be32le(n) { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; }

const u8 = buf => new Uint8Array(buf);
const asText = buf => Buffer.from(buf).toString('latin1');

// ---------- formato pela assinatura
test('assinatura: PNG, JPG e WebP são reconhecidos pelos bytes', () => {
  assert.strictEqual(Logo.sniffImage(u8(makePng(10, 10))), 'png');
  assert.strictEqual(Logo.sniffImage(u8(makeJpeg(10, 10, false))), 'jpeg');
  assert.strictEqual(Logo.sniffImage(u8(makeWebp(10, 10, false))), 'webp');
});

test('assinatura: GIF e SVG são identificados para recusa', () => {
  assert.strictEqual(Logo.sniffImage(u8(Buffer.from('GIF89a\x01\x00\x01\x00', 'binary'))), 'gif');
  assert.strictEqual(Logo.sniffImage(u8(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'))), 'svg');
  assert.strictEqual(Logo.sniffImage(u8(Buffer.from('<?xml version="1.0"?><svg></svg>'))), 'svg');
});

test('assinatura: renomear o arquivo não engana (texto comum não é imagem)', () => {
  assert.strictEqual(Logo.sniffImage(u8(Buffer.from('isto é um texto qualquer'))), null);
});

// ---------- validação do logo (T5)
test('T5: arquivo de 501 KB é recusado com mensagem de 500 KB', () => {
  const big = Buffer.alloc(501 * 1024);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(big);
  const r = Logo.validateLogo(u8(big));
  assert.strictEqual(r.ok, false);
  assert.ok(r.error.includes('500 KB'));
});

test('T5: arquivo de exatamente 500 KB passa do limite de tamanho', () => {
  const r = Logo.validateLogo(u8(Buffer.alloc(500 * 1024)));
  assert.strictEqual(r.ok, false); // falha no formato, não no tamanho
  assert.ok(!r.error.includes('500 KB'));
});

test('T5: GIF e SVG são recusados', () => {
  const gif = Logo.validateLogo(u8(Buffer.from('GIF89a\x01\x00\x01\x00\x80\x00\x00', 'binary')));
  assert.strictEqual(gif.ok, false);
  assert.ok(gif.error.includes('GIF'));
  const svg = Logo.validateLogo(u8(Buffer.from('<svg width="10" height="10"></svg>')));
  assert.strictEqual(svg.ok, false);
  assert.ok(svg.error.includes('SVG'));
});

test('T5: imagem maior que 400 px é recusada (o navegador reduz antes de enviar)', () => {
  const r = Logo.validateLogo(u8(makePng(800, 600)));
  assert.strictEqual(r.ok, false);
  assert.ok(r.error.includes('400 px'));
});

test('T5: PNG de 400 px é aceito, com dimensões lidas do cabeçalho', () => {
  const r = Logo.validateLogo(u8(makePng(400, 300)));
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.type, 'png');
  assert.strictEqual(r.width, 400);
  assert.strictEqual(r.height, 300);
});

test('T5: PNG sem metadados de texto e EXIF: tEXt, zTXt, iTXt e eXIf são removidos', () => {
  const dirty = makePng(20, 20, [
    ['tEXt', Buffer.from('Author\0Fulano de Tal')],
    ['zTXt', Buffer.from('Comment\0\0' + 'segredo')],
    ['iTXt', Buffer.from('XML:com.adobe\0\0\0\0\0segredo')],
    ['eXIf', Buffer.from('GPS-SECRET')],
  ]);
  const r = Logo.validateLogo(u8(dirty));
  assert.strictEqual(r.ok, true);
  const out = asText(r.bytes);
  for (const t of ['tEXt', 'zTXt', 'iTXt', 'eXIf', 'SECRET', 'segredo']) assert.ok(!out.includes(t), `sobrou ${t}`);
  assert.ok(out.includes('IHDR') && out.includes('IDAT') && out.endsWith('IEND\xae\x42\x60\x82'));
});

test('T5: JPEG perde o segmento EXIF e mantém a imagem', () => {
  const dirty = makeJpeg(300, 200, true);
  assert.ok(asText(dirty).includes('GPS-SECRET'));
  const r = Logo.validateLogo(u8(dirty));
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.type, 'jpeg');
  assert.strictEqual(r.width, 300);
  assert.strictEqual(r.height, 200);
  const out = asText(r.bytes);
  assert.ok(!out.includes('GPS-SECRET') && !out.includes('Exif'));
  assert.ok(out.includes('\x12\x34') && out.endsWith('\xff\xd9')); // dados e EOI preservados
});

test('T5: WebP perde o chunk EXIF e limpa o bit de EXIF no VP8X', () => {
  const dirty = makeWebp(250, 120, true);
  assert.ok(asText(dirty).includes('GPS-SECRET'));
  const r = Logo.validateLogo(u8(dirty));
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.type, 'webp');
  assert.strictEqual(r.width, 250);
  assert.strictEqual(r.height, 120);
  const out = Buffer.from(r.bytes);
  assert.ok(!out.toString('latin1').includes('GPS-SECRET') && !out.toString('latin1').includes('EXIF'));
  assert.strictEqual(out[20] & (0x08 | 0x04), 0); // bits de EXIF e XMP zerados
  assert.strictEqual(out.readUInt32LE(4), out.length - 8); // tamanho do RIFF coerente
});

test('T5: arquivo truncado ou corrompido é recusado sem exceção', () => {
  const broken = makePng(50, 50).subarray(0, 40);
  const r = Logo.validateLogo(u8(broken));
  assert.strictEqual(r.ok, false);
});

test('T5: a validação do logo passa pelo quiz (servidor revalida ao iniciar)', () => {
  const pngB64 = makePng(64, 64, [['tEXt', Buffer.from('Author\0x')]]).toString('base64');
  const q = normalizeQuiz({
    title: 'Com logo',
    questions: [{ text: 'x', timeLimit: 10, points: 1, options: [{ text: 'a', correct: true }, { text: 'b' }] }],
    theme: { logo: 'data:image/png;base64,' + pngB64, logoBacking: true },
  }, null);
  assert.ok(q.theme.logo.startsWith('data:image/png;base64,'));
  assert.strictEqual(q.theme.logoBacking, true);
  assert.ok(!Buffer.from(q.theme.logo.split(',')[1], 'base64').toString('latin1').includes('tEXt'));
  assert.deepStrictEqual(validateForLive(q), []);
});
