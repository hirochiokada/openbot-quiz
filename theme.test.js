'use strict';
const test = require('node:test');
const assert = require('node:assert');
const Theme = require('./theme');
const { normalizeQuiz, validateForLive } = require('./quiz');

// ---------- T4: hex e contraste
test('hex: aceita #rgb e #rrggbb em qualquer caixa e devolve minúsculo', () => {
  assert.strictEqual(Theme.normalizeHex('#3B25B8'), '#3b25b8');
  assert.strictEqual(Theme.normalizeHex('abc'), '#aabbcc');
  assert.strictEqual(Theme.normalizeHex('  #FfF  '), '#ffffff');
});

test('hex: recusa formatos inválidos', () => {
  for (const v of ['red', '', '#12345', '#GGGGGG', '#1234567', null, undefined, 123]) {
    assert.strictEqual(Theme.normalizeHex(v), null, `deveria recusar ${v}`);
  }
});

test('contraste: preto sobre branco dá 21:1', () => {
  assert.ok(Math.abs(Theme.contrastRatio('#000000', '#ffffff') - 21) < 1e-9);
});

test('cores prontas: são 6 (padrão + 5 cores) e as cores passam de 4,5:1', () => {
  assert.strictEqual(Theme.PRESETS.length, 6);
  assert.strictEqual(Theme.PRESETS.filter(p => p.hex === null).length, 1); // só o padrão roxo
  for (const p of Theme.PRESETS.filter(p => p.hex)) {
    assert.strictEqual(Theme.normalizeHex(p.hex), p.hex, `${p.name} precisa estar em minúsculo`);
    const best = Theme.readableTextColor(p.hex);
    assert.ok(best.ratio >= 4.5, `${p.name} (${p.hex}) deu ${best.ratio.toFixed(2)}:1`);
  }
});

// elemento falso: guarda as variáveis CSS que o applyTheme define
function fakeEl() {
  const vars = {};
  return {
    vars,
    style: {
      setProperty: (k, v) => { vars[k] = v; },
      removeProperty: k => { delete vars[k]; },
    },
  };
}

test('applyTheme: fundo escolhido define cor de fundo e texto automático', () => {
  const el = fakeEl();
  const best = Theme.applyTheme(el, { background: '#FFFF00' });
  assert.strictEqual(el.vars['--stage-bg'], '#FFFF00'.toLowerCase());
  assert.notStrictEqual(el.vars['--stage-ink'], '#ffffff'); // amarelo pede texto escuro
  assert.ok(best.ratio >= 4.5);
});

test('applyTheme: sem fundo remove as variáveis (visual padrão)', () => {
  const el = fakeEl();
  Theme.applyTheme(el, { background: '#0b2545' });
  Theme.applyTheme(el, { background: null });
  assert.deepStrictEqual(el.vars, {});
  assert.strictEqual(Theme.applyTheme(el, undefined), null);
});

test('texto automático: fundo claro recebe texto escuro e fundo escuro recebe texto claro', () => {
  assert.notStrictEqual(Theme.readableTextColor('#ffffff').color, '#ffffff');
  assert.strictEqual(Theme.readableTextColor('#000000').color, '#ffffff');
  assert.notStrictEqual(Theme.readableTextColor('#ffff00').color, '#ffffff'); // amarelo
});

test('texto automático: toda a grade de cores (4096) passa de 4,5:1', () => {
  let worst = Infinity;
  for (let r = 0; r <= 255; r += 17) {
    for (let g = 0; g <= 255; g += 17) {
      for (let b = 0; b <= 255; b += 17) {
        const hex = '#' + [r, g, b].map(v => v.toString(16).padStart(2, '0')).join('');
        worst = Math.min(worst, Theme.readableTextColor(hex).ratio);
      }
    }
  }
  assert.ok(worst >= 4.5, `pior caso ${worst.toFixed(2)}:1`);
});

// ---------- T3: modelo de dados do quiz
const oldQuiz = {
  title: 'Quiz antigo',
  questions: [{ text: '2+2?', timeLimit: 10, points: 1000, options: [{ text: '4', correct: true }, { text: '5' }] }],
};

test('T3: quiz sem tema usa o visual atual (fundo null, sem logo)', () => {
  const q = normalizeQuiz(oldQuiz, null);
  assert.deepStrictEqual(q.theme, { background: null, logo: null, logoBacking: false, errors: [] });
  assert.deepStrictEqual(validateForLive(q), []);
});

test('T3: cor de fundo válida é mantida e normalizada', () => {
  const q = normalizeQuiz({ ...oldQuiz, theme: { background: '#AABBCC' } }, null);
  assert.strictEqual(q.theme.background, '#aabbcc');
  assert.deepStrictEqual(validateForLive(q), []);
});

test('T3: cor de fundo inválida vira erro que impede iniciar a sessão', () => {
  const q = normalizeQuiz({ ...oldQuiz, theme: { background: 'vermelho' } }, null);
  assert.strictEqual(q.theme.background, null);
  assert.ok(validateForLive(q).some(e => e.includes('Cor de fundo inválida')));
});

test('T3: logo em formato que não é imagem aceita vira erro', () => {
  const q = normalizeQuiz({ ...oldQuiz, theme: { logo: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=' } }, null);
  assert.strictEqual(q.theme.logo, null);
  assert.ok(validateForLive(q).some(e => e.includes('Logo')));
});

test('T3: tema não é objeto (lixo do cliente) cai no padrão, sem erro', () => {
  const q = normalizeQuiz({ ...oldQuiz, theme: 'roxo' }, null);
  assert.deepStrictEqual(q.theme, { background: null, logo: null, logoBacking: false, errors: [] });
});
