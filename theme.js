'use strict';
// Cores da marca do quiz: validação de hex, contraste WCAG e escolha do texto (claro ou escuro).
// Arquivo sem dependências: roda no servidor (Node) e no navegador (window.Theme).

(function (root) {
  // 6 cores prontas. O "roxo" é a cor atual do visual padrão (background null = visual atual).
  const PRESETS = [
    { id: 'roxo', name: 'Roxo', hex: '#3b25b8' },
    { id: 'azul', name: 'Azul', hex: '#1d4ed8' },
    { id: 'verde', name: 'Verde', hex: '#047857' },
    { id: 'laranja', name: 'Laranja', hex: '#c2410c' },
    { id: 'vermelho', name: 'Vermelho', hex: '#b91c1c' },
    { id: 'grafite', name: 'Grafite', hex: '#1f2937' },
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
    const hi = Math.max(la, lb);
    const lo = Math.min(la, lb);
    return (hi + 0.05) / (lo + 0.05);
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

  const api = { PRESETS, MIN_CONTRAST, TEXT_CANDIDATES, normalizeHex, luminance, contrastRatio, readableTextColor };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Theme = api;
})(typeof self !== 'undefined' ? self : this);
