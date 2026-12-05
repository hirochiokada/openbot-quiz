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

  // escolhe o texto com maior contraste sobre o fundo
  function readableTextColor(bgHex) {
    let best = null;
    for (const color of TEXT_CANDIDATES) {
      const ratio = contrastRatio(bgHex, color);
      if (!best || ratio > best.ratio) best = { color, ratio };
    }
    return best;
  }

  // Aplica o tema como variáveis CSS no elemento. Sem cor de fundo, remove as variáveis
  // e a página usa o visual padrão. Devolve { color, ratio } ou null.
  function applyTheme(el, theme) {
    const bg = theme && normalizeHex(theme.background);
    if (!bg) {
      ['--stage-bg', '--stage-ink', '--overlay'].forEach(p => el.style.removeProperty(p));
      return null;
    }
    const best = readableTextColor(bg);
    el.style.setProperty('--stage-bg', bg);
    el.style.setProperty('--stage-ink', best.color);
    el.style.setProperty('--overlay', best.color === '#ffffff' ? 'rgba(255,255,255,.14)' : 'rgba(0,0,0,.08)');
    return best;
  }

  const api = { PRESETS, MIN_CONTRAST, TEXT_CANDIDATES, normalizeHex, luminance, contrastRatio, readableTextColor, applyTheme };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Theme = api;
})(typeof self !== 'undefined' ? self : this);
