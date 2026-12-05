# Mestre da Digitação

Jogo de treino de digitação em português brasileiro — versão pública e
independente (frontend estático + API Node/Express + SQLite local, com
caminho documentado para Postgres em produção).

## O que tem aqui

- **8 modos**: Clássico, Contra o Tempo (60 s), Palavras que Caem (3 vidas),
  Desafio Diário (um texto por dia, prêmio de 30–60 XP, uma vez por dia),
  Aventura RPG (3 monstros em sequência, com loja do herói e poções),
  Treino de Teclas (letras que você mais erra, até 6), Números e Pontuação
  (códigos, valores, datas) e Partida Rápida (30 s, botão “Começar agora”).
- **8 temas**: Noite Laranja, Oceano, Floresta, Ametista, Claro e os
  AMOLED de preto puro (Laranja, Azul e Verde).
- **Teclado de celular de verdade**: campo de entrada real, com
  `autocomplete`/`autocorrect`/`autocapitalize`/`spellcheck` desligados.
  Só entra **uma letra por vez** — sugestão da barra do teclado,
  autocompletar e texto colado são recusados com o aviso
  “Entrada recusada” e não contam como acerto.
- **Modo Hardcore** em todos os modos: bloqueia apagar, a tela balança
  durante a partida (mais forte a cada erro) e só desativa após
  3 frases perfeitas seguidas.
- **Sons de digitação** (Clássico, Mecânico, Suave, Bolhas, Digital) com
  prévia, volume (Baixo/Normal/Alto, com ganho alto + compressor),
  vibração e tamanho da fonte.
- **Contas**: cadastro/login com senha em hash (scrypt), sessão por cookie
  seguro. O progresso de convidado pode ser transferido para a conta nova.
- **Progresso por conta**: nível/XP, sequência de dias, recordes por modo,
  gráfico de evolução, perfil de erros e as 11 conquistas
  (Primeira Partida, 30 PPM, 50 PPM, Sem Nenhum Erro, Semana Completa,
  Madrugador, Aquecendo, Veterano, Desafio Cumprido, Herói da Aventura,
  Caçador de Monstros).
- **Ranking on-line**: só jogadores reais, ordenados por melhor PPM e
  depois por XP, com presença on-line (atividade nos últimos 3 minutos).
  Começa vazio — nenhum jogador é inventado.
- **PPM explicado**: na tela de resultado, o PPM é explicado em linguagem
  simples e comparado com a média de 38 PPM de quem digita no celular.
- **Compartilhar resultado** (Web Share API, com cópia para a área de
  transferência como alternativa) e **pausa** nos modos com tempo.

## Como rodar localmente

Pré-requisito: Node.js 22.5 ou superior.

```bash
npm install
npm run build
npm start
```

Abra <http://localhost:3000>. O banco SQLite é criado automaticamente
em `./data/mestre.db`. Para outra porta ou outro caminho do banco:

```bash
cp .env.example .env   # edite PORT, DATABASE_PATH e SESSION_SECRET
npm start
```

Desenvolvimento (recompila e inicia): `npm run dev`.

## API

| Rota | Método | Descrição |
| --- | --- | --- |
| `/api/register` | POST | Cria conta (`username`, `password`) |
| `/api/login` | POST | Entra e cria a sessão (cookie) |
| `/api/logout` | POST | Encerra a sessão |
| `/api/me` | GET | Usuário da sessão |
| `/api/progress` | GET | Progresso, recordes, histórico, conquistas e configurações |
| `/api/saveResult` | POST | Registra o resultado de uma partida |
| `/api/claim` | POST | Transfere o progresso de convidado para a conta |
| `/api/daily` | GET | Estado do Desafio Diário de hoje |
| `/api/ranking` | GET | Ranking (jogadores reais, sem login) |
| `/api/heartbeat` | POST | Marca presença on-line (últimos 3 min) |
| `/api/hero` | GET | Ouro, poções, arma, armadura e loja |
| `/api/hero/buy` | POST | Compra arma, armadura ou poção |
| `/api/hero/potion` | POST | Usa uma poção (+30 de vida) |
| `/api/settings` | GET/POST | Tema, som, volume, vibração, fonte |
| `/api/hardcore` | POST | Liga/desliga o Hardcore (desligar exige 3 frases perfeitas) |
| `/api/hardcore/phrase` | POST | Informa se a frase foi perfeita (conta a sequência) |

## Como publicar (produção)

Qualquer serviço Node (estilo Render/Railway) serve:

1. Suba este repositório para o serviço.
2. Comando de build: `npm install && npm run build`
3. Comando de início: `npm start`
4. Defina as variáveis de ambiente:
   - `DATABASE_URL`: URL do Postgres (ex.:
     `postgres://usuario:senha@host:5432/banco`). Com ela definida, o
     servidor usa Postgres em vez do SQLite local — o schema é o mesmo
     e é criado automaticamente na primeira inicialização.
   - `SESSION_SECRET`: um segredo longo e aleatório.
   - `PORT`: a porta do serviço (o padrão é 3000).
5. Nenhum outro serviço é necessário: o frontend é servido pelo próprio
   servidor Express.

> O arquivo `.env` e os bancos `*.db` nunca entram no versionamento
> (veja o `.gitignore`).

## Estrutura

```
src/
  server.ts   # Express + rotas da API + regras de XP/nível/conquistas
  db.ts       # SQLite (node:sqlite) / Postgres (pg) + schema
public/
  index.html  # SPA: Início, jogo, resultado, progresso, ranking, configurações
  styles.css  # Temas (variáveis CSS por data-theme)
  app.js      # Motor do jogo, modos, RPG, sons (WebAudio), ranking
  phrases.js  # Banco de frases (159), palavras, números e desafio diário
```

## Licença

MIT.
