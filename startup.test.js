'use strict';
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { spawnSync, spawn } = require('child_process');

const SERVER = path.join(__dirname, 'server.js');
const baseEnv = () => {
  const env = { ...process.env };
  delete env.ADMIN_PASSWORD;
  return env;
};

test('não inicia sem ADMIN_PASSWORD', () => {
  const r = spawnSync(process.execPath, [SERVER], { env: baseEnv(), encoding: 'utf8', timeout: 10000 });
  assert.strictEqual(r.status, 1);
  assert.ok(r.stderr.includes('ADMIN_PASSWORD'));
});

test('não inicia com a senha padrão "admin"', () => {
  const r = spawnSync(process.execPath, [SERVER], { env: { ...baseEnv(), ADMIN_PASSWORD: 'admin' }, encoding: 'utf8', timeout: 10000 });
  assert.strictEqual(r.status, 1);
  assert.ok(r.stderr.includes('senha padrão'));
});

test('inicia com senha própria e responde em /healthz', async () => {
  const child = spawn(process.execPath, [SERVER], {
    env: { ...baseEnv(), ADMIN_PASSWORD: 'senha-de-teste-123', PORT: '3999' },
  });
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('servidor não subiu')), 8000);
      child.stdout.on('data', d => { if (String(d).includes('rodando')) { clearTimeout(timer); resolve(); } });
      child.on('exit', code => { clearTimeout(timer); reject(new Error('saiu com código ' + code)); });
    });
    const r = await fetch('http://localhost:3999/healthz');
    assert.strictEqual(r.status, 200);
  } finally {
    child.kill();
  }
});
