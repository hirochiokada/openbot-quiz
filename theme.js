'use strict';
// Cores da marca do quiz: validação de hex, contraste WCAG, escolha do texto (claro ou escuro)
// e aplicação do tema como variáveis CSS. Sem dependências: roda no servidor (Node) e no
// navegador (window.Theme).

(function (root) {
  // 6 opções de cor. Padrão (hex null) = visual atual do Quiz ao Vivo (roxo).
  const PRESETS = [
    { id: 'padrao', name: 'Padrão (roxo)', hex: null },
    { id: 'azul-marinho', name: 'Azul-marinho', hex: '#0b2545' },
    { id: 'verde-floresta', name: 'Verde-floresta', hex: '#0f3d2e' },
    { id: 'grafite', name: 'Grafite', hex: '#1f2328' },
    { id: 'vinho', name: 'Vinho', hex: '#4a0e2e' },
    { id: 'azul-petroleo', name: 'Azul-petróleo', hex: '#0e4f5c' },
  ];

  const MIN_CONTRAST = 4.5; // WCAG AA, texto normal

  // Candidatos ao texto: branco, a tinta escura do sistema e preto puro.
  // Com o preto na lista, o melhor dos três fica sempre acima de 4,5:1 (mínimo ~4,58:1).
  const TEXT_CANDIDATES = ['#ffffff', '#17172b', '#000000'];

  const HEX_RE = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;

  // "#abc", "abc", "#AABBCC" → "#aabbcc"; qualquer outra coisa → null
  function normalizeHex(value) {
    if (typeof value !== 'string') return null;
    const m = HEX_RE.exec(value.trim());
    if (!m) return null;
    let h = m[1].toLowerCase();
    if (h.length === 3) h = h.split('').map(c => c + c).join('');
    return '#' + h;
  }

  const channel = c => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };

  function luminance(hex) {
    const h = normalizeHex(hex);
    if (!h) throw new Error('Cor inválida: ' + hex);
    const r = parseInt(h.slice(1, 3), 16);
    const g = parseInt(h.slice(3, 5), 16);
    const b = parseInt(h.slice(5, 7), 16);
    return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
  }

  // razão de contraste WCAG entre duas cores, de 1 a 21
  function contrastRatio(a, b) {
    const la = luminance(a);
    const lb = luminance(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  }

  // Cores de texto que passam de 4,5:1 sobre o fundo, da melhor para a pior.
  // Só essas são oferecidas no editor e aceitas pelo servidor. Lista vazia = fundo sem opção.
  function textOptions(bgHex, candidates = TEXT_CANDIDATES) {
    const bg = normalizeHex(bgHex);
    if (!bg) return [];
    return candidates
      .map(color => ({ color, ratio: contrastRatio(bg, color) }))
      .filter(o => o.ratio >= MIN_CONTRAST)
      .sort((a, b) => b.ratio - a.ratio);
  }

  // texto automático: o de maior contraste; null se nenhum passar
  function readableTextColor(bgHex, candidates = TEXT_CANDIDATES) {
    return textOptions(bgHex, candidates)[0] || null;
  }

  // texto escolhido pelo organizador vale só se passar; senão, cai no automático
  function resolveTextColor(bgHex, chosen, candidates = TEXT_CANDIDATES) {
    const opts = textOptions(bgHex, candidates);
    const pick = chosen ? normalizeHex(chosen) : null;
    return opts.find(o => o.color === pick) || opts[0] || null;
  }

  // o fundo colorido vale só na capa (sala de espera e entrada); nas outras telas, visual padrão
  function coverTheme(phase, theme) {
    return phase === 'lobby' ? theme : null;
  }

  // Aplica o tema como variáveis CSS no elemento. Sem cor de fundo (ou sem opção de texto),
  // remove as variáveis e a página usa o visual padrão. Devolve { color, ratio } ou null.
  function applyTheme(el, theme) {
    const bg = theme && normalizeHex(theme.background);
    const best = bg ? resolveTextColor(bg, theme.textColor) : null;
    if (!best) {
      ['--stage-bg', '--stage-ink', '--overlay'].forEach(p => el.style.removeProperty(p));
      return null;
    }
    el.style.setProperty('--stage-bg', bg);
    el.style.setProperty('--stage-ink', best.color);
    el.style.setProperty('--overlay', best.color === '#ffffff' ? 'rgba(255,255,255,.14)' : 'rgba(0,0,0,.08)');
    return best;
  }

  // nomes das cores de texto, para o editor
  const TEXT_LABELS = { '#000000': 'Preto', '#ffffff': 'Branco', '#17172b': 'Escuro do tema' };

  const api = { PRESETS, MIN_CONTRAST, TEXT_CANDIDATES, TEXT_LABELS, normalizeHex, luminance, contrastRatio, textOptions, readableTextColor, resolveTextColor, coverTheme, applyTheme };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Theme = api;
})(typeof self !== 'undefined' ? self : this);
