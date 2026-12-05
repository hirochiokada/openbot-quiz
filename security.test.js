'use strict';
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { spawn } = require('child_process');
const { io } = require('socket.io-client');
const { AttemptLimiter } = require('./limiter');

// ---------- limitador isolado
test('limitador: bloqueia após N falhas e libera depois do tempo', () => {
  const l = new AttemptLimiter({ max: 3, windowMs: 1000, blockMs: 5000 });
  l.fail('a', 0); l.fail('a', 10);
  assert.strictEqual(l.retryAfter('a', 20), 0);
  l.fail('a', 30);
  assert.strictEqual(l.retryAfter('a', 40), 5);
  assert.strictEqual(l.retryAfter('a', 5031), 0);
});

test('limitador: falhas fora da janela não somam; acerto zera', () => {
  const l = new AttemptLimiter({ max: 2, windowMs: 1000, blockMs: 5000 });
  l.fail('a', 0);
  l.fail('a', 5000); // a janela anterior expirou
  assert.strictEqual(l.retryAfter('a', 5001), 0);
  l.fail('a', 5002);
  assert.ok(l.retryAfter('a', 5003) > 0);
  l.reset('a');
  assert.strictEqual(l.retryAfter('a', 5004), 0);
});

test('limitador: chaves independentes', () => {
  const l = new AttemptLimiter({ max: 1, windowMs: 1000, blockMs: 1000 });
  l.fail('a', 0);
  assert.ok(l.retryAfter('a', 1) > 0);
  assert.strictEqual(l.retryAfter('b', 1), 0);
});

// ---------- servidor real
const PORT = 3998;
const BASE = `http://localhost:${PORT}`;
const PASS = 'senha-de-teste-123';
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

const login = password => fetch(BASE + '/api/login', {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password }),
});

test('servidor: exportação exige cabeçalho; token na URL não funciona', async t => {
  await startServer();
  t.after(() => child.kill());
  const token = (await (await login(PASS)).json()).token;
  const quiz = { title: 'Teste', questions: [{ text: '2+2?', timeLimit: 10, points: 1000, options: [{ id: 'a', text: '4', correct: true }, { id: 'b', text: '5' }] }] };
  const { code } = await (await fetch(BASE + '/api/sessions', {
    method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token }, body: JSON.stringify({ quiz }),
  })).json();

  const viaQuery = await fetch(`${BASE}/api/export/${code}.csv?t=${token}`);
  assert.strictEqual(viaQuery.status, 401);
  const viaHeader = await fetch(`${BASE}/api/export/${code}.csv`, { headers: { authorization: 'Bearer ' + token } });
  assert.strictEqual(viaHeader.status, 200);
  assert.ok((await viaHeader.text()).includes('Posição;Nome'));

  // login: 5 senhas erradas bloqueiam até a senha certa
  for (let i = 0; i < 5; i++) {
    const r = await login('errada');
    assert.strictEqual(r.status, 401);
  }
  const blocked = await login(PASS);
  assert.strictEqual(blocked.status, 429);
  assert.ok(blocked.headers.get('retry-after') > 0);

  // código de sala: 20 códigos inválidos bloqueiam também o código correto
  for (let i = 0; i < 20; i++) {
    const r = await fetch(BASE + '/api/sessions/ZZZZZZ/info');
    assert.strictEqual(r.status, 404);
  }
  assert.strictEqual((await fetch(BASE + '/api/sessions/ZZZZZZ/info')).status, 429);
  assert.strictEqual((await fetch(`${BASE}/api/sessions/${code}/info`)).status, 429);

  // entrada pelo socket também é bloqueada
  const sock = io(BASE, { transports: ['websocket'], forceNew: true });
  t.after(() => sock.close());
  await new Promise(r => sock.on('connect', r));
  const ack = await new Promise(r => sock.emit('join', { code, name: 'Ana' }, r));
  assert.strictEqual(ack.blocked, true);
  assert.ok(ack.error.includes('Muitas tentativas'));
});
