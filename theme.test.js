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
  assert.deepStrictEqual(q.theme, { background: null, textColor: null, logo: null, logoBacking: false, errors: [] });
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
  assert.deepStrictEqual(q.theme, { background: null, textColor: null, logo: null, logoBacking: false, errors: [] });
});

// ---------- 3.0.1: cor do texto na capa, fundo só na capa
test('capa: toda cor de texto oferecida passa de 4,5:1 (conferido de novo com contrastRatio)', () => {
  const samples = [...Theme.PRESETS.filter(p => p.hex).map(p => p.hex)];
  for (let r = 0; r <= 255; r += 51) for (let g = 0; g <= 255; g += 51) for (let b = 0; b <= 255; b += 51) {
    samples.push('#' + [r, g, b].map(v => v.toString(16).padStart(2, '0')).join(''));
  }
  for (const bg of samples) {
    for (const o of Theme.textOptions(bg)) {
      const real = Theme.contrastRatio(bg, o.color);
      assert.ok(real >= 4.5, `${o.color} sobre ${bg} deu ${real.toFixed(2)}:1`);
    }
  }
});

test('capa: vermelho com texto preto passa e com texto branco não é oferecido', () => {
  const red = '#e5484d';
  const colors = Theme.textOptions(red).map(o => o.color);
  assert.ok(colors.includes('#000000'), 'preto deveria passar sobre vermelho');
  assert.ok(!colors.includes('#ffffff'), 'branco não passa sobre vermelho e não deve ser oferecido');
  assert.strictEqual(Theme.readableTextColor(red).color, '#000000');
});

test('capa: lista de opções vem da melhor para a pior, e o automático é a primeira', () => {
  const opts = Theme.textOptions('#f5d76e');
  for (let i = 1; i < opts.length; i++) assert.ok(opts[i - 1].ratio >= opts[i].ratio);
  assert.strictEqual(Theme.readableTextColor('#f5d76e').color, opts[0].color);
});

test('capa: fundo sem nenhuma opção de texto é recusado (sem opção = lista vazia e automático nulo)', () => {
  // com a lista {branco} sobre branco, nenhuma opção passa
  assert.deepStrictEqual(Theme.textOptions('#ffffff', ['#ffffff']), []);
  assert.strictEqual(Theme.readableTextColor('#ffffff', ['#ffffff']), null);
  assert.strictEqual(Theme.resolveTextColor('#ffffff', '#ffffff', ['#ffffff']), null);
});

test('capa: a cor do texto escolhida vale quando passa', () => {
  const el = fakeEl();
  assert.deepStrictEqual(Theme.applyTheme(el, { background: '#0b2545', textColor: '#ffffff' }), { color: '#ffffff', ratio: Theme.contrastRatio('#0b2545', '#ffffff') });
  assert.strictEqual(el.vars['--stage-ink'], '#ffffff');
  Theme.applyTheme(el, { background: '#f5d76e', textColor: '#000000' });
  assert.strictEqual(el.vars['--stage-ink'], '#000000');
});

test('capa: cor do texto escolhida que não passa cai no automático (nunca mostra texto ilegível)', () => {
  const el = fakeEl();
  Theme.applyTheme(el, { background: '#f5d76e', textColor: '#ffffff' }); // branco sobre amarelo: 1,42:1
  assert.strictEqual(el.vars['--stage-ink'], Theme.readableTextColor('#f5d76e').color);
  assert.ok(Theme.contrastRatio('#f5d76e', el.vars['--stage-ink']) >= 4.5);
});

test('capa: o fundo colorido só vale na sala de espera (lobby)', () => {
  const t = { background: '#0b2545', textColor: null };
  assert.strictEqual(Theme.coverTheme('lobby', t), t);
  for (const phase of ['question', 'reveal', 'leaderboard', 'ended']) {
    assert.strictEqual(Theme.coverTheme(phase, t), null, `${phase} deveria usar o visual padrão`);
  }
});

test('capa: quiz aceita cor do texto que passa e a guarda normalizada', () => {
  const q = normalizeQuiz({ ...oldQuiz, theme: { background: '#E5484D', textColor: '#000000' } }, null);
  assert.strictEqual(q.theme.textColor, '#000000');
  assert.deepStrictEqual(validateForLive(q), []);
});

test('capa: cor do texto sem contraste de 4,5:1 vira erro com mensagem clara', () => {
  const q = normalizeQuiz({ ...oldQuiz, theme: { background: '#e5484d', textColor: '#ffffff' } }, null);
  assert.strictEqual(q.theme.textColor, null);
  assert.ok(validateForLive(q).some(e => e.includes('contraste de pelo menos 4,5:1')));
});

test('capa: cor do texto fora das opções (ex.: hex livre) vira erro', () => {
  const q = normalizeQuiz({ ...oldQuiz, theme: { background: '#0b2545', textColor: '#123456' } }, null);
  assert.ok(validateForLive(q).some(e => e.includes('Cor do texto inválida')));
});

test('capa: cor do texto sem fundo é ignorada, sem erro', () => {
  const q = normalizeQuiz({ ...oldQuiz, theme: { background: null, textColor: '#000000' } }, null);
  assert.strictEqual(q.theme.textColor, null);
  assert.deepStrictEqual(validateForLive(q), []);
});

// ---------- 3.0.1 (correção): pílulas translúcidas e aviso de 7:1
test('pílula: cada cor de texto oferecida passa de 4,5:1 sobre a pílula real (não só sobre o fundo)', () => {
  const samples = [...Theme.PRESETS.filter(p => p.hex).map(p => p.hex), '#d93a41', '#ff0000', '#e5662b', '#808080', '#f5d76e'];
  for (let r = 0; r <= 255; r += 51) for (let g = 0; g <= 255; g += 51) for (let b = 0; b <= 255; b += 51) {
    samples.push('#' + [r, g, b].map(v => v.toString(16).padStart(2, '0')).join(''));
  }
  for (const bg of samples) {
    for (const o of Theme.textOptions(bg)) {
      const pill = Theme.pillFor(bg, o.color);
      assert.ok(pill, `sem pílula legível para ${o.color} sobre ${bg}`);
      assert.ok(pill.ratio >= 4.5, `pílula com ${o.color} sobre ${bg} deu ${pill.ratio.toFixed(2)}:1`);
    }
  }
});

test('pílula: vermelho #d93a41 e #ff0000 com texto preto passam na pílula (antes: 4,03:1 em #d93a41)', () => {
  const d = Theme.pillFor('#d93a41', '#000000');
  assert.ok(d.ratio >= 4.5, `#d93a41: ${d.ratio.toFixed(2)}:1`);
  const r = Theme.pillFor('#ff0000', '#000000');
  assert.ok(r.ratio >= 4.5, `#ff0000: ${r.ratio.toFixed(2)}:1`);
});

test('pílula: texto escuro usa camada clara; texto claro usa camada escura', () => {
  assert.ok(Theme.pillFor('#ff0000', '#000000').css.startsWith('rgba(255, 255, 255'));
  assert.ok(Theme.pillFor('#0b2545', '#ffffff').css.startsWith('rgba(0, 0, 0'));
});

test('aviso 7:1: vermelho puro com preto avisa (5,25:1); azul-petróleo com branco não avisa (9,16:1)', () => {
  const red = Theme.coverContrast('#ff0000', '#000000');
  assert.ok(Math.abs(red.text - 5.25) < 0.01);
  assert.strictEqual(red.warn, true);
  const teal = Theme.coverContrast('#0e4f5c', '#ffffff');
  assert.ok(Math.abs(teal.text - 9.16) < 0.01);
  assert.strictEqual(teal.warn, false);
  assert.ok(Theme.COVER_TARGET === 7);
});

test('aviso 7:1: não bloqueia, só avisa (o mínimo de 4,5:1 continua sendo a regra de salvar)', () => {
  const c = Theme.coverContrast('#d93a41', '#000000');
  assert.strictEqual(c.warn, true);
  assert.ok(Theme.textOptions('#d93a41').some(o => o.color === '#000000'), 'a opção continua oferecida');
  const q = normalizeQuiz({ ...oldQuiz, theme: { background: '#d93a41', textColor: '#000000' } }, null);
  assert.deepStrictEqual(validateForLive(q), []);
});

test('pílula: o tema aplicado põe a pílula real na variável --overlay', () => {
  const el = fakeEl();
  const best = Theme.applyTheme(el, { background: '#d93a41', textColor: '#000000' });
  assert.strictEqual(best.color, '#000000');
  assert.strictEqual(el.vars['--overlay'], Theme.pillFor('#d93a41', '#000000').css);
});

test('capa: com as três cores de texto, toda cor sólida tem ao menos uma opção (por isso a recusa só vale se a lista mudar)', () => {
  // o melhor entre branco e preto nunca fica abaixo de ~4,58:1
  let worst = Infinity;
  for (let r = 0; r <= 255; r += 5) for (let g = 0; g <= 255; g += 5) for (let b = 0; b <= 255; b += 5) {
    const hex = '#' + [r, g, b].map(v => v.toString(16).padStart(2, '0')).join('');
    worst = Math.min(worst, Theme.readableTextColor(hex).ratio);
  }
  assert.ok(worst >= 4.5, `pior caso ${worst.toFixed(2)}:1`);
});
