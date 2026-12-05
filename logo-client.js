// Upload de logo no navegador: checa o arquivo original (até 500 KB, PNG/JPG/WebP pela assinatura),
// reduz para no máximo 400 px e regrava pelo canvas (sem EXIF nem outros metadados).
// Depende de logo.js (window.Logo). Só usa o canvas; o servidor revalida tudo ao iniciar a sessão.
(function (root) {
  // limite do texto base64 do logo. ~210 KB de imagem; o localStorage do navegador tem ~5 MB
  // e precisa caber também os outros quizzes salvos.
  const MAX_DATAURL_CHARS = 280000;

  function loadImage(file) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Não foi possível ler a imagem.')); };
      img.src = url;
    });
  }

  // true se algum pixel for transparente (alpha < 255)
  function hasTransparency(ctx, w, h) {
    const data = ctx.getImageData(0, 0, w, h).data;
    for (let i = 3; i < data.length; i += 4) if (data[i] < 255) return true;
    return false;
  }

  // tenta codificar; devolve a data URL ou null se passar do limite
  function encodeWithin(canvas, hasAlpha) {
    const attempts = hasAlpha
      ? [['image/webp', 0.9], ['image/webp', 0.8], ['image/png', undefined]]
      : [['image/jpeg', 0.9], ['image/jpeg', 0.8], ['image/jpeg', 0.7]];
    for (const [mime, q] of attempts) {
      const url = canvas.toDataURL(mime, q);
      if (url.length <= MAX_DATAURL_CHARS && url.startsWith('data:' + mime)) return url;
      if (mime === 'image/png') break; // PNG não tem qualidade: se passou do limite, reduz o tamanho
    }
    return null;
  }

  // Prepara o logo: { dataUrl, width, height, logoBacking } ou lança Error com mensagem para o usuário.
  async function prepareLogoFile(file) {
    if (!file) return null;
    if (file.size > root.Logo.MAX_BYTES) throw new Error('Arquivo maior que 500 KB. Escolha uma imagem menor.');
    const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
    const type = root.Logo.sniffImage(head);
    if (type === 'gif' || type === 'svg') throw new Error(`Formato ${type.toUpperCase()} não aceito. Use PNG, JPG ou WebP.`);
    if (!type) throw new Error('Arquivo não é PNG, JPG ou WebP.');

    const img = await loadImage(file);
    let scale = Math.min(1, root.Logo.MAX_PX / Math.max(img.naturalWidth, img.naturalHeight));
    for (let round = 0; round < 4; round++) {
      const w = Math.max(1, Math.round(img.naturalWidth * scale));
      const h = Math.max(1, Math.round(img.naturalHeight * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w; canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, w, h);
      const hasAlpha = hasTransparency(ctx, w, h);
      if (!hasAlpha) { // JPEG não tem transparência: preenche com branco para não virar preto
        const fill = document.createElement('canvas');
        fill.width = w; fill.height = h;
        const fctx = fill.getContext('2d');
        fctx.fillStyle = '#fff'; fctx.fillRect(0, 0, w, h); fctx.drawImage(canvas, 0, 0);
        const dataUrl = encodeWithin(fill, false);
        if (dataUrl) return { dataUrl, width: w, height: h, logoBacking: false };
      } else {
        const dataUrl = encodeWithin(canvas, true);
        if (dataUrl) return { dataUrl, width: w, height: h, logoBacking: true };
      }
      scale *= 0.75; // ainda grande demais: reduz e tenta de novo
    }
    throw new Error('Logo grande demais para salvar no navegador. Use uma imagem menor ou com menos detalhes.');
  }

  root.LogoClient = { prepareLogoFile, MAX_DATAURL_CHARS };
})(typeof window !== 'undefined' ? window : globalThis);
