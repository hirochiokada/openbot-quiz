'use strict';
// Limite de tentativas falhas por chave (ex.: IP), em memória.
// Após `max` falhas dentro de `windowMs`, bloqueia a chave por `blockMs`.
// Tentativas certas não contam; `reset` limpa a chave depois de um acerto.

class AttemptLimiter {
  constructor({ max, windowMs, blockMs }) {
    this.max = max;
    this.windowMs = windowMs;
    this.blockMs = blockMs;
    this.entries = new Map(); // chave -> { count, first, blockedUntil }
  }

  // segundos restantes de bloqueio; 0 = liberado
  retryAfter(key, now = Date.now()) {
    const e = this.entries.get(key);
    if (!e || !e.blockedUntil) return 0;
    if (now >= e.blockedUntil) { this.entries.delete(key); return 0; }
    return Math.ceil((e.blockedUntil - now) / 1000);
  }

  fail(key, now = Date.now()) {
    let e = this.entries.get(key);
    if (!e || now - e.first > this.windowMs) e = { count: 0, first: now, blockedUntil: 0 };
    e.count++;
    if (e.count >= this.max) e.blockedUntil = now + this.blockMs;
    this.entries.set(key, e);
  }

  reset(key) { this.entries.delete(key); }

  prune(now = Date.now()) {
    for (const [key, e] of this.entries) {
      const expired = e.blockedUntil ? now >= e.blockedUntil : now - e.first > this.windowMs;
      if (expired) this.entries.delete(key);
    }
  }
}

module.exports = { AttemptLimiter };
