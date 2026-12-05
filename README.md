# Quiz ao Vivo

Quiz interativo em tempo real. O apresentador projeta o QR Code e até **250 participantes** entram pelo celular, sem precisar de conta, e respondem ao vivo.

Stack: Node.js 18+ · Express · Socket.IO (WebSocket) · front-end em HTML/JS puro, sem etapa de build.

**O servidor não grava nada em disco.** Os quizzes (com as imagens, já reduzidas) e os resultados ficam salvos no navegador do apresentador; para trocar de computador, use **Backup / Importar** em /admin. Por isso o app roda em hospedagens gratuitas, cujo disco é apagado (ex.: Render Free).

## Identidade visual (cor de fundo e logo)

No editor, em **Identidade visual**, o organizador escolhe uma das 6 cores prontas (ou o padrão roxo) e pode enviar o logo da empresa. A cor e o logo aparecem na **capa**: a sala de espera do apresentador e a entrada do participante. Pergunta, revelação e classificação usam o visual padrão.

Na capa, a cor do texto é escolhida junto com o fundo, entre **preto**, **branco** ou a cor escura do tema. O editor oferece só as opções que passam de 4,5:1 sobre o fundo; se a cor escolhida ficar sem nenhuma opção, o quiz não inicia e a mensagem diz para trocar a cor. Automático = a de maior contraste.

- Logo: PNG, JPG ou WebP, até **500 KB** (o arquivo enviado). O navegador reduz para no máximo 400 px antes de salvar e regrava sem metadados (EXIF etc.). GIF e SVG não são aceitos.
- Logo transparente ganha uma faixa branca atrás, para não sumir na cor do fundo.
- O quiz fica no navegador do apresentador (limite de ~5 MB). Com logo grande, o navegador pode recusar o salvamento; a mensagem orienta a trocar por uma imagem menor.
- Quiz antigo, sem tema, usa o visual padrão.

## Rodando localmente

```bash
npm install
ADMIN_PASSWORD=minhasenha npm start
# abra http://localhost:3000/admin
```

Para testar com celulares na mesma rede Wi-Fi, acesse pelo IP da máquina (ex.: `http://192.168.0.10:3000/admin`). Assim o QR Code aponta para um endereço que o celular alcança.

## Estrutura do código (fonte da verdade)

Todo o código do servidor e do front-end fica na **raiz** do projeto: `server.js`, `session.js`, `quiz.js`, `scoring.js`, `export.js` e os arquivos `.html`, `.js` e `.css`. Não há cópias em `src/` ou `public/`. Os testes ficam em `scoring.test.js`.

## Variáveis de ambiente

| Variável | Padrão | Uso |
|---|---|---|
| `ADMIN_PASSWORD` | (obrigatória) | Senha da área administrativa. O servidor não inicia sem ela, nem com o valor `admin`. |
| `PUBLIC_URL` | (endereço acessado) | URL pública usada no QR Code, ex.: `https://quiz.suaempresa.com.br` |
| `PORT` | `3000` | Porta HTTP |
| `MAX_PARTICIPANTS` | `250` | Limite por sessão |
| `TRUST_PROXY` | `1` | Quantos proxies ficam à frente do servidor (Render e Nginx: `1`). Use `0` se o app for acessado direto. Assim o limite de tentativas usa o IP real do cliente. |

## Limites de tentativas

| Onde | Limite | Bloqueio |
|---|---|---|
| Login do administrador (`/api/login`) | 5 senhas erradas em 15 min | 15 min (resposta 429 com `Retry-After`) |
| Código de sala (`/api/sessions/:code/info` e entrada pelo socket) | 20 códigos inválidos em 10 min | 10 min. Enquanto bloqueado, nem o código certo é aceito |

Os contadores ficam na memória do servidor por IP. Um reinício zera os bloqueios.

## Publicação

O app precisa de **um único processo Node com WebSocket**. Funciona em qualquer VPS, Render, Railway, Fly.io etc.

**Render (gratuito):** New › Web Service › conectar o repositório › Build `npm install` › Start `npm start` › Instance type **Free** › variável `ADMIN_PASSWORD`. O endereço do QR Code é detectado sozinho. O serviço dorme após 15 min sem uso: abra o link 1–2 min antes do evento.

**Docker:**
```bash
docker build -t quiz-ao-vivo .
docker run -d -p 3000:3000 -e ADMIN_PASSWORD=... -e PUBLIC_URL=https://... quiz-ao-vivo
```

- Use HTTPS (a câmera do celular abre links https sem aviso).
- Atrás de Nginx, repasse os cabeçalhos de WebSocket (`Upgrade`/`Connection`).
- Rode **uma instância só**: o estado da sessão ao vivo fica em memória. Uma instância pequena (1 vCPU / 512 MB) aguenta 250 participantes com folga.

## Como usar

1. **/admin**: crie o quiz (ou carregue o quiz de exemplo) (título, descrição, capa, mensagens de abertura e encerramento, perguntas com 2 a 6 alternativas, tempo de 5 a 120 s, pontuação, imagens). Para reordenar as perguntas, arraste pelo ⠿. O editor salva sozinho.
2. **Pré-visualizar**: simula o celular do participante, passo a passo.
3. **Iniciar**: abre a tela do apresentador com QR Code, código da sala e nomes de quem entrou. Ponha em tela cheia (F) no projetor.
4. Os participantes escaneiam o QR Code, digitam o nome e esperam. Também podem acessar `/join` e digitar o código.
5. Para conduzir o quiz, use os botões da barra inferior ou os atalhos: **Espaço/→** avança, **P** pausa ou retoma, **H** oculta os controles. Pelo painel 👥 você remove participantes. Também dá para bloquear novas entradas.
6. No final, exporte para **Excel** ou **CSV**. O resultado também fica salvo no navegador, em /admin › Resultados.

## Regras de pontuação

- **Fixa**: acerto vale a pontuação máxima; erro ou ausência de resposta vale 0.
- **Por tempo**: `pontos = máx × (1 − 0,5 × tempo_gasto / tempo_limite)`. Uma resposta instantânea vale 100% e uma no último segundo vale 50%. Erro vale 0.
- **Várias respostas corretas**: tudo ou nada. Só pontua quem marcar exatamente todas as corretas.
- **Desempate no ranking**: menor tempo somado nas respostas corretas. Pontuações iguais dividem a posição.
- O tempo é medido no servidor, com tolerância de 0,6 s para a latência da rede. Quando todos os conectados respondem, a pergunta fecha sozinha.

## Configurações por quiz

Pontuação por tempo · mostrar a resposta correta · mostrar a pontuação individual no celular · classificação (durante, só no final ou nunca) · tamanho do ranking (Top 3/5/10/20/todos) · embaralhar perguntas · embaralhar alternativas.

## Testes

```bash
npm test                                        # regras de pontuação, validação, CSV
npm run loadtest -- http://localhost:3000 250 senha   # 250 participantes simulados
```

## Carga

Teste com 500 participantes simulados (5 perguntas, respostas aleatórias). O servidor precisa de `MAX_PARTICIPANTS=500`, pois o padrão é 250:

```bash
MAX_PARTICIPANTS=500 ADMIN_PASSWORD=senha npm start
npm run loadtest -- http://localhost:3000 500 senha
```

Resultado da 2.0.0 (2026-12-05, Windows 11, Node 22.23.5; servidor e clientes no mesmo computador, sem Wi-Fi real):

| Medida | Valor |
|---|---|
| Entradas | 500 de 500 em 3,5 s; p95 = 2 ms; máx = 3 ms |
| Respostas | 2.500 (500 × 5 perguntas); p95 = 2 ms; p99 = 2 ms; máx = 6 ms |
| Fim do quiz | 500/500 clientes receberam o estado "encerrado" e a própria posição |
| Exportação CSV | 500 linhas de participantes |
| Erros | 0 |

Meta provisória de 500 pessoas, até confirmar o porte real dos eventos. Ainda não foi testado com Wi-Fi do local nem com 1.000 pessoas.

## Reconexão

Se o participante recarregar a página ou perder o sinal, ele volta automaticamente com o mesmo nome e a mesma pontuação (o identificador fica salvo no navegador). Se o servidor reiniciar durante uma sessão, essa sessão se perde; os quizzes e os resultados já encerrados continuam salvos no navegador do apresentador.
