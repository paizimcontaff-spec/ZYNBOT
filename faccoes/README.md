# Facções RP — ecossistema white-label para gestão de facções

Bot multi-servidor (Node + TypeScript + discord.js v14) + dashboard web (Next.js App Router)
compartilhando o mesmo banco via Prisma. Tickets, recrutamento, farm, bate-ponto e encomendas —
todos os textos, cores, emojis, botões e nomes de canal vêm do banco, por `guildId`.

```
faccoes/
├── bot/     → processo do Discord (comandos, painéis, módulos)
├── web/     → landing + dashboard (OAuth2 do Discord, editor visual, publicação)
└── prisma/  → schema compartilhado (SQLite hoje, PostgreSQL quando quiser)
```

## 1. Instalar

```bash
cd faccoes
bun install
cp .env.example .env
bun run db:generate
bun run db:push
```

## 2. Variáveis de ambiente (`.env` na raiz de `faccoes/`)

| Variável | O que é |
| --- | --- |
| `DATABASE_URL` | `file:./dev.db` (SQLite) ou uma URL `postgresql://…` |
| `DISCORD_TOKEN` | Token do bot (Discord Developer Portal → Bot) |
| `DISCORD_CLIENT_ID` | Application ID |
| `DISCORD_DEV_GUILD_ID` | Opcional: registra comandos na hora em um servidor de teste |
| `NEXTAUTH_URL` | `http://localhost:3000` |
| `AUTH_SECRET` | `openssl rand -base64 32` |
| `DISCORD_CLIENT_SECRET` | OAuth2 Client Secret |
| `NEXT_PUBLIC_DISCORD_CLIENT_ID` | Mesmo valor de `DISCORD_CLIENT_ID` |
| `DISCORD_BOT_PERMISSIONS` | `8` = Administrador (use o mínimo necessário em produção) |
| `DISCORD_BOT_TOKEN` | Mesmo token do bot — o site usa para publicar painéis e listar canais/cargos |

No Discord Developer Portal:

- **OAuth2 → Redirects**: `http://localhost:3000/api/auth/callback/discord`
- **Bot → Privileged Gateway Intents**: nenhuma é obrigatória (o bot só usa `Guilds`).
- Convide o bot: link "Adicionar ao Discord" na landing já monta a URL com `scope=bot applications.commands`.

## 3. Rodar bot e site juntos

```bash
cd faccoes
bun run dev          # concurrently: bot (tsx watch) + site (next dev :3000)
```

Ou separado:

```bash
bun run dev:bot
bun run dev:web
```

Registrar comandos manualmente (o bot já faz no boot): `bun run deploy:commands`.

- Site: <http://localhost:3000>
- Bot: comandos `/configurar`, `/ranking`, `/painel`

## 4. Como a personalização funciona

`Panel.config` guarda um JSON por painel (`TICKETS`, `SET`, `FARM`, `PONTO`, `ENCOMENDAS`):

```json
{
  "embed": { "title": "…", "description": "…", "colorHex": "#5865F2",
             "bannerUrl": "", "thumbnailUrl": "", "footerText": "{faccao_nome} • {guild_name}" },
  "button": { "label": "Abrir Ticket", "emoji": "🎫", "style": "Primary" },
  "messages": { "welcome": "…", "claimed": "…" },
  "channelPattern": "ticket-{username}-{protocolo}",
  "categories": [{ "label": "Suporte", "emoji": "🛠️", "value": "suporte" }],
  "products": [{ "name": "Mochila", "emoji": "🎒", "priceCents": 150000 }],
  "partnerDiscount": 20
}
```

Placeholders aceitos em qualquer texto: `{user}` `{user_mention}` `{user_id}` `{username}`
`{guild_name}` `{faccao_nome}` `{faccao_tag}` `{categoria}` `{protocolo}` `{data}` `{hora}`
`{rp_nome}` `{rp_id}` `{recrutador}`.

Construção defensiva: cor HEX inválida cai para `#5865F2`, emoji inválido é descartado, URL
que não é `http(s)` é ignorada — um template mal preenchido nunca derruba o painel.

**Onde editar**: `/configurar` no Discord (efêmero, só admin/gerência) ou `/dashboard/[guildId]`
no site, com prévia ao vivo. Ambos gravam na mesma tabela: o bot lê no próximo clique.

## 5. Publicar painel

- **No Discord**: `/configurar` → escolher painel → **Publicar no Canal** (ou `/painel tipo:X` no canal).
- **No site**: escolher o canal e clicar **Publicar Painel no Canal**.

A publicação usa a API REST do Discord com `DISCORD_BOT_TOKEN`, então funciona mesmo com o bot offline.
A mensagem anterior é apagada antes para não duplicar painéis.

## 6. Migrar para PostgreSQL

1. `prisma/schema.prisma`: `provider = "sqlite"` → `"postgresql"`.
2. `DATABASE_URL="postgresql://user:pass@host:5432/faccoes?schema=public"`.
3. `bun run db:push` (ou `bun run --cwd prisma migrate dev`).

O modelo não usa tipos específicos de SQLite (JSON é `String`), então a migração é direta.

## 7. Componentes V2

`Guild.useComponentsV2` (alternável em `/configurar` → Components V2) troca o painel de
embed clássico para um `ContainerBuilder` com accent color, textos e botão — usando a flag
`IsComponentsV2` do discord.js 14.19+.

## Avisos

- Com `ARTEX_SANDBOX`/Docker ausentes nada disso é afetado: este projeto é Node puro.
- `data/transcripts/` (transcrições HTML) e `prisma/dev.db` são gerados em runtime e ignorados pelo git.
- O `DISCORD_BOT_PERMISSIONS=8` dá administrador ao bot; em servidores reais prefira permissões
  específicas (Gerenciar Canais, Gerenciar Cargos, Gerenciar Mensagens, Enviar Mensagens, Ver Canais).

## Bot por cliente (white-label real)

Cada servidor pode rodar com a **aplicação de bot do próprio cliente**:

1. O cliente entra no site com o Discord → o dashboard lista apenas servidores
   onde ele é admin, já indicando em quais o bot está (`detectBotsForGuilds`).
2. No servidor, aba **Bot**, ele informa o **Client ID** e o **token** da aplicação dele.
   O site valida em `GET /applications/@me`, confere se o token pertence àquele Client ID
   e grava o token **criptografado** (AES-256-GCM, `web/lib/secrets.ts`).
   A API nunca devolve o token — só os 4 últimos caracteres.
3. A partir daí o site usa esse token para listar canais/cargos e publicar painéis
   (`resolveGuildToken`), e o dashboard mostra "Bot próprio instalado".
4. Com `BOT_MULTI_INSTANCE="true"`, o processo do bot lê `BotCredential` e sobe
   **uma sessão por aplicação de cliente** (`bot/src/lib/clientBots.ts`) —
   todos os módulos continuam funcionando, pois usam `interaction.client`.

Chave de criptografia: `BOT_CREDENTIALS_KEY` (ou `AUTH_SECRET` como fallback).
Trocar essa chave invalida os tokens já salvos (é preciso cadastrá-los de novo).

Endpoints novos: `GET|PUT|DELETE /api/guilds/[guildId]/bot`.
