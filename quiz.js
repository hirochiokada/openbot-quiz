'use strict';
// Normalização e validação dos quizzes vindos do editor.
const { nanoid } = require('nanoid');
const Theme = require('./theme');
const Logo = require('./logo');

const RANKING_MODES = ['during', 'end', 'never'];
const RANKING_SIZES = [3, 5, 10, 20, 0]; // 0 = todos

const str = (v, max) => String(v == null ? '' : v).trim().slice(0, max);
const clampInt = (v, min, max, def) => {
  const n = parseInt(v, 10);
  if (Number.isNaN(n)) return def;
  return Math.min(max, Math.max(min, n));
};
const MAX_IMG = 3 * 1024 * 1024; // ~3 MB por imagem embutida
const imgUrl = v => {
  if (typeof v !== 'string') return null;
  if (/^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(v) && v.length <= MAX_IMG) return v;
  if (/^\/img\/[A-Z0-9]+\/[\w-]+$/.test(v)) return v;
  return null;
};

// Tema da marca. Sem campos (quiz antigo) → fundo null = visual atual, sem logo.
// Erros ficam em theme.errors e impedem iniciar a sessão (ver validateForLive).
const LOGO_RE = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/;
function normalizeTheme(t) {
  const out = { background: null, textColor: null, logo: null, logoBacking: false, errors: [] };
  if (!t || typeof t !== 'object') return out;
  if (t.background != null && t.background !== '') {
    const hex = Theme.normalizeHex(t.background);
    if (hex) out.background = hex;
    else out.errors.push('Cor de fundo inválida. Use um código como #3b25b8.');
  }
  // a cor do texto da capa vale só com fundo; tem de passar de 4,5:1 sobre ele
  if (out.background) {
    if (!Theme.textOptions(out.background).length) {
      out.background = null;
      out.errors.push('Nenhuma cor de texto (preto, branco ou escuro do tema) passa de 4,5:1 sobre essa cor de fundo. Escolha outra cor.');
    } else if (t.textColor != null && t.textColor !== '') {
      const txt = Theme.normalizeHex(t.textColor);
      if (!txt || !Theme.TEXT_CANDIDATES.includes(txt)) out.errors.push('Cor do texto inválida. Escolha entre as opções oferecidas.');
      else if (!Theme.textOptions(out.background).some(o => o.color === txt)) out.errors.push('A cor do texto escolhida não tem contraste de pelo menos 4,5:1 sobre o fundo. Escolha outra opção.');
      else out.textColor = txt;
    }
  }
  if (t.logo) {
    const m = typeof t.logo === 'string' ? LOGO_RE.exec(t.logo) : null;
    if (!m) {
      out.errors.push('Logo em formato inválido. Use PNG, JPG ou WebP.');
    } else {
      const r = Logo.validateLogo(new Uint8Array(Buffer.from(m[2], 'base64')));
      if (r.ok) {
        out.logo = `data:image/${r.type};base64,${Buffer.from(r.bytes).toString('base64')}`;
        out.logoBacking = t.logoBacking === true;
      } else {
        out.errors.push('Logo: ' + r.error);
      }
    }
  }
  return out;
}

function normalizeQuiz(input, existing) {
  const now = new Date().toISOString();
  const s = input.settings || {};
  const quiz = {
    id: existing ? existing.id : nanoid(10),
    title: str(input.title, 120),
    description: str(input.description, 1000),
    coverImage: imgUrl(input.coverImage),
    openingMessage: str(input.openingMessage, 500),
    closingMessage: str(input.closingMessage, 500),
    theme: normalizeTheme(input.theme),
    settings: {
      speedScoring: !!s.speedScoring,
      showCorrectAnswer: s.showCorrectAnswer !== false,
      rankingMode: RANKING_MODES.includes(s.rankingMode) ? s.rankingMode : 'during',
      rankingSize: RANKING_SIZES.includes(Number(s.rankingSize)) ? Number(s.rankingSize) : 5,
      showPersonalScore: s.showPersonalScore !== false,
      shuffleQuestions: !!s.shuffleQuestions,
      shuffleOptions: !!s.shuffleOptions,
    },
    questions: (Array.isArray(input.questions) ? input.questions : []).slice(0, 200).map(q => ({
      id: typeof q.id === 'string' && q.id ? q.id.slice(0, 20) : nanoid(8),
      text: str(q.text, 500),
      image: imgUrl(q.image),
      timeLimit: clampInt(q.timeLimit, 5, 120, 20),
      points: clampInt(q.points, 0, 100000, 1000),
      multiple: !!q.multiple,
      showRanking: q.showRanking !== false,
      options: (Array.isArray(q.options) ? q.options : []).slice(0, 6).map(o => ({
        id: typeof o.id === 'string' && o.id ? o.id.slice(0, 20) : nanoid(6),
        text: str(o.text, 200),
        correct: !!o.correct,
      })),
    })),
    createdAt: existing ? existing.createdAt : now,
    updatedAt: now,
  };
  return quiz;
}

// Erros que impedem iniciar uma sessão (o rascunho pode ser salvo incompleto).
function validateForLive(quiz) {
  const errors = [];
  if (!quiz.title) errors.push('O quiz precisa de um título.');
  if (!quiz.questions.length) errors.push('Cadastre pelo menos uma pergunta.');
  if (quiz.theme && quiz.theme.errors) errors.push(...quiz.theme.errors);
  quiz.questions.forEach((q, i) => {
    const n = `Pergunta ${i + 1}`;
    if (!q.text && !q.image) errors.push(`${n}: informe o texto ou uma imagem.`);
    if (q.options.length < 2) errors.push(`${n}: são necessárias pelo menos 2 alternativas.`);
    if (q.options.some(o => !o.text)) errors.push(`${n}: há alternativas sem texto.`);
    const c = q.options.filter(o => o.correct).length;
    if (c === 0) errors.push(`${n}: marque a alternativa correta.`);
    if (!q.multiple && c > 1) errors.push(`${n}: marcada como resposta única, mas tem ${c} corretas.`);
  });
  return errors;
}

function duplicateQuiz(quiz) {
  const copy = JSON.parse(JSON.stringify(quiz));
  copy.title = (quiz.title + ' (cópia)').slice(0, 120);
  return normalizeQuiz(copy, null);
}

module.exports = { normalizeQuiz, validateForLive, duplicateQuiz, normalizeTheme, RANKING_SIZES };
