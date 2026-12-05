'use strict';
// Tema na sessão real: cor e logo chegam à rota de entrada, à imagem do logo e ao estado do participante.
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const zlib = require('zlib');
const { spawn } = require('child_process');
const { io } = require('socket.io-client');

const PORT = 3997;
const BASE = `http://localhost:${PORT}`;
const PASS = 'senha-tema-123';

function crc32(buf) {
  let c = 0xffffffff;
  for (const byte of buf) {
    c ^= byte;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  return (c ^ 0xffffffff) >>> 0;
}
const be32 = n => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; };
function pngChunk(type, data) {
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  return Buffer.concat([be32(data.length), td, be32(crc32(td))]);
}
function makePngDataUrl(w, h) {
  const ihdr = Buffer.concat([be32(w), be32(h), Buffer.from([8, 2, 0, 0, 0])]);
  const raw = zlib.deflateSync(Buffer.alloc(h * (1 + w * 3)));
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr), pngChunk('tEXt', Buffer.from('Author\0Fulano')),
    pngChunk('IDAT', raw), pngChunk('IEND', Buffer.alloc(0)),
  ]);
  return 'data:image/png;base64,' + png.toString('base64');
}

const quizBase = {
  title: 'Quiz com marca',
  questions: [{ text: '2+2?', timeLimit: 10, points: 1000, options: [{ id: 'a', text: '4', correct: true }, { id: 'b', text: '5' }] }],
};

let child;
async function startServer() {
  child = spawn(process.execPath, [path.join(__dirname, 'server.js')], {
    env: { ...process.env, ADMIN_PASSWORD: PASS, PORT: String(PORT), TRUST_PROXY: '0' },
  });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('servidor não subiu')), 8000);
    child.stdout.on('data', d => { if (String(d).includes('rodando')) { clearTimeout(timer); resolve(); } });
    child.on('exit', code => { clearTimeout(timer); reject(new Error('saiu com código ' + code)); });
  });
}

async function adminToken() {
  const r = await fetch(BASE + '/api/login', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: PASS }),
  });
  return (await r.json()).token;
}
async function createSession(token, quiz) {
  return fetch(BASE + '/api/sessions', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
    body: JSON.stringify({ quiz }),
  });
}

test('tema: cor e logo chegam à entrada, a imagem é servida e o logo não tem metadados', async t => {
  await startServer();
  t.after(() => child.kill());
  const token = await adminToken();
  const quiz = { ...quizBase, theme: { background: '#0B2545', logo: makePngDataUrl(120, 80), logoBacking: true } };
  const r = await createSession(token, quiz);
  assert.strictEqual(r.status, 200);
  const { code } = await r.json();

  const info = await (await fetch(`${BASE}/api/sessions/${code}/info`)).json();
  assert.strictEqual(info.theme.background, '#0b2545');
  assert.strictEqual(info.theme.logoBacking, true);
  assert.match(info.theme.logo, new RegExp(`^/img/${code}/`));

  const img = await fetch(BASE + info.theme.logo);
  assert.strictEqual(img.status, 200);
  assert.strictEqual(img.headers.get('content-type'), 'image/png');
  const bytes = Buffer.from(await img.arrayBuffer());
  assert.ok(!bytes.toString('latin1').includes('tEXt'), 'metadados de texto não foram removidos');
});

test('tema: quiz sem tema usa o visual padrão (cor e logo nulos)', async t => {
  await startServer();
  t.after(() => child.kill());
  const token = await adminToken();
  const { code } = await (await createSession(token, quizBase)).json();
  const info = await (await fetch(`${BASE}/api/sessions/${code}/info`)).json();
  assert.deepStrictEqual(info.theme, { background: null, textColor: null, logo: null, logoBacking: false });
});

test('tema: cor inválida impede iniciar a sessão com mensagem', async t => {
  await startServer();
  t.after(() => child.kill());
  const token = await adminToken();
  const r = await createSession(token, { ...quizBase, theme: { background: 'vinho' } });
  assert.strictEqual(r.status, 400);
  const body = await r.json();
  assert.ok(body.errors.some(e => e.includes('Cor de fundo inválida')));
});

test('tema: o participante recebe cor e logo no estado da sala (socket)', async t => {
  await startServer();
  t.after(() => child.kill());
  const token = await adminToken();
  const quiz = { ...quizBase, theme: { background: '#0f3d2e', logo: makePngDataUrl(60, 60), logoBacking: false } };
  const { code } = await (await createSession(token, quiz)).json();

  const sock = io(BASE, { transports: ['websocket'], forceNew: true });
  t.after(() => sock.close());
  await new Promise(r => sock.on('connect', r));
  const state = new Promise(r => sock.on('state', r));
  const ack = await new Promise(r => sock.emit('join', { code, name: 'Ana Tema' }, r));
  assert.strictEqual(ack.ok, true);
  const s = await state;
  assert.strictEqual(s.quiz.theme.background, '#0f3d2e');
  assert.match(s.quiz.theme.logo, /^\/img\//);
  assert.strictEqual(s.quiz.theme.logoBacking, false);
});

test('capa: a cor do texto escolhida chega à entrada (info)', async t => {
  await startServer();
  t.after(() => child.kill());
  const token = await adminToken();
  const quiz = { ...quizBase, theme: { background: '#e5484d', textColor: '#000000' } };
  const r = await createSession(token, quiz);
  assert.strictEqual(r.status, 200);
  const { code } = await r.json();
  const info = await (await fetch(`${BASE}/api/sessions/${code}/info`)).json();
  assert.strictEqual(info.theme.background, '#e5484d');
  assert.strictEqual(info.theme.textColor, '#000000');
});

test('capa: cor do texto sem contraste impede iniciar a sessão, com mensagem', async t => {
  await startServer();
  t.after(() => child.kill());
  const token = await adminToken();
  const r = await createSession(token, { ...quizBase, theme: { background: '#e5484d', textColor: '#ffffff' } });
  assert.strictEqual(r.status, 400);
  const body = await r.json();
  assert.ok(body.errors.some(e => e.includes('contraste de pelo menos 4,5:1')));
});
