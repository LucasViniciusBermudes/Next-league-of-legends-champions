# LoL Champions

Galeria de campeões de League of Legends com busca de invocador, feita em [Next.js](https://nextjs.org) (App Router) + [Supabase](https://supabase.com), usando a [Data Dragon](https://developer.riotgames.com/docs/lol#data-dragon) e a [Riot Games API](https://developer.riotgames.com/) como fonte de dados.

## O que o app faz

- **Grade com todos os campeões**, com busca por nome e filtro por classe (Assassino, Mago, etc — multi-seleção) e por dificuldade.
- **Rotação gratuita da semana**, no topo da home, com aviso de quando foi atualizada por último.
- **Página de detalhe de cada campeão**: lore completa, atributos de playstyle, habilidades (com vídeo de preview ao clicar), carrossel de skins com chromas.
- **Dica prática e rotas** por campeão — conteúdo próprio (não vem da Riot), editável em [`scripts/tips.md`](./scripts/tips.md).
- **Busca de invocador** por Riot ID (`Nome#TAG`): ícone, nível, maior maestria e últimas 3 partidas. Dá pra "fixar" um invocador no cabeçalho — enquanto fixado, novas buscas abrem como consulta pontual num modal, sem substituir o fixo.

## Stack

- Next.js 16 (App Router, Turbopack) + React 19 + TypeScript
- Tailwind CSS 4
- Supabase (Postgres + client JS, com `service_role` no servidor)
- Riot Games API + Data Dragon + Community Dragon (sem lib própria, só `fetch`)

## Rodando localmente

```bash
npm install
npm run dev
```

Abre [http://localhost:3000](http://localhost:3000).

### Variáveis de ambiente (`.env.local`)

| Variável                    | Obrigatória         | Descrição                                                                                                                                                                             |
| --------------------------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SUPABASE_URL`              | sim                 | URL do projeto Supabase                                                                                                                                                               |
| `SUPABASE_SERVICE_ROLE_KEY` | sim                 | Chave `service_role` — usada só no servidor, nunca exposta ao navegador. Ignora RLS.                                                                                                  |
| `RIOT_API_KEY`              | sim                 | Chave da [Riot Developer Portal](https://developer.riotgames.com/). Chave de desenvolvimento expira em 24h; para produção sem manutenção manual, vale pedir uma **Personal API Key**. |
| `RIOT_PLATFORM`             | não (default `br1`) | Plataforma da Riot (`br1`, `na1`, `euw1`, etc).                                                                                                                                       |
| `CRON_SECRET`               | não                 | Protege a rota `/api/sync` contra chamadas externas. Em produção na Vercel, ela mesma injeta esse header ao disparar o cron — só precisa criar a variável, sem código extra.          |

> **Nenhuma dessas variáveis chega ao navegador de quem visita o site.** Todas são lidas só em Server Components (`page.tsx`) e nas rotas de API (`app/api/*`), que rodam no servidor da Vercel — nunca em componentes `'use client'`. O projeto também não usa nenhuma variável com o prefixo `NEXT_PUBLIC_` (essas sim ficariam embutidas no JS enviado ao navegador). Por isso: quem visita o site em produção não precisa de nenhum `.env` próprio — as variáveis configuradas uma vez no dashboard da Vercel bastam pra todo mundo.

## De onde vêm os dados (e quando cada API é chamada)

O app é desenhado pra **nunca depender da Riot API em tempo real pra navegação comum** — só a busca de invocador é ao vivo. Todo o resto é populado no Supabase de antemão e a home/página de campeão só leem o banco.

| Dado                                                            | Fonte                                                                     | Quando é buscado                                                                    | Precisa de key?            |
| --------------------------------------------------------------- | ------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | -------------------------- |
| Lista de campeões, classes, habilidades                         | Data Dragon                                                               | Uma vez, via `scripts/seed.ts` (rodar manualmente a cada patch novo de campeão)     | Não                        |
| Dica prática + rotas                                            | `scripts/tips.md` (conteúdo próprio)                                      | Uma vez por edição, via `scripts/seed-tips.ts`                                      | Não                        |
| Rotação gratuita da semana + versão da Data Dragon              | Riot API (`champion-rotations`) + Data Dragon                             | Periodicamente, via `GET /api/sync` (cron diário na Vercel)                         | Sim, só no momento do sync |
| Lore, título, habilidades, skins, playstyle (página do campeão) | Data Dragon + Community Dragon                                            | A cada visita à página do campeão, com `revalidate: 86400` (cache de 1 dia do Next) | Não                        |
| Perfil, maestria e partidas do invocador                        | Riot API (`account-v1`, `summoner-v4`, `champion-mastery-v4`, `match-v5`) | Ao vivo, a cada busca (`GET /api/summoner`)                                         | Sim, sempre                |

### Rotas da API interna (`app/api/`)

- **`GET /api/summoner?riotId=Nome%23TAG`** — busca um invocador ao vivo na Riot: Riot ID → PUUID (`account-v1`) → perfil (`summoner-v4`) + maior maestria (`champion-mastery-v4`) + últimas 3 partidas (`match-v5`), tudo em paralelo. Traduz os `championId` numéricos da Riot pro nome/riot_id via Data Dragon. O resultado é cacheado no `localStorage` do navegador (não no servidor).
- **`GET /api/sync`** — sincroniza a rotação gratuita e a versão da Data Dragon pro Supabase. Compara com o que já está salvo e só grava se houver diferença de verdade (evita escrita à toa em toda execução do cron). Agendada em [`vercel.json`](./vercel.json) pra rodar 1x por dia.

## Banco de dados (Supabase / Postgres)

Todas as tabelas ficam no schema `public`, com RLS habilitado (só o `service_role`, usado no servidor, lê/escreve).

| Tabela             | Preenchida por         | Papel                                                                                                                                                                                                                |
| ------------------ | ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `champions`        | `scripts/seed.ts`      | Um registro por campeão: `slug`, `name`, `title`, `lore`, `difficulty` (1–3), `riot_id`.                                                                                                                             |
| `champion_classes` | `scripts/seed.ts`      | Classes do campeão (`assassino`, `guerreiro`, `mago`, `atirador`, `suporte`, `tanque`), FK pra `champions`.                                                                                                          |
| `abilities`        | `scripts/seed.ts`      | Habilidades (P/Q/W/E/R) com nome, descrição, recarga e custo. _(Hoje não é lida pelo front — as páginas buscam habilidades ao vivo na Data Dragon. Fica gravada pra uso futuro.)_                                    |
| `tips`             | `scripts/seed-tips.ts` | Dica prática por campeão (coluna `tip`). Tem colunas legadas (`title`, `content`, `type`, `difficulty`, `upvotes`) de uma versão anterior/mais ambiciosa do projeto — não usadas hoje, mantidas por compatibilidade. |
| `champion_roles`   | `scripts/seed-tips.ts` | Rotas do campeão em ordem (`position` 0 = principal). `role` só aceita: `top`, `jungle`, `mid`, `bot`, `suporte` (check constraint).                                                                                 |
| `rotations`        | `GET /api/sync`        | Uma única linha (`id = 1`) com a lista de `riot_id` da rotação gratuita atual e `fetched_at`.                                                                                                                        |
| `app_state`        | `GET /api/sync`        | Chave/valor genérico; hoje só guarda `ddragon_version` (cache da versão mais recente).                                                                                                                               |

### Scripts de seed

```bash
# Popula champions, champion_classes e abilities do zero (não é idempotente —
# roda de novo só se as tabelas estiverem vazias, ou limpe antes)
npx tsx --env-file=.env.local scripts/seed.ts

# Popula/atualiza tips e champion_roles a partir de scripts/tips.md
# (idempotente — pode rodar de novo sempre que editar o .md)
npx tsx --env-file=.env.local scripts/seed-tips.ts
```

Pré-requisito do `seed-tips.ts` (rodar uma vez no SQL Editor do Supabase, se as colunas ainda não existirem):

```sql
alter table tips add column if not exists tip text;
alter table champion_roles add column if not exists position smallint not null default 0;
```

## Deploy

O projeto está configurado pra Vercel:

1. Suba o repositório pro GitHub (`git push`).
2. Na Vercel, **Add New → Project** e selecione o repositório — ela detecta Next.js automaticamente, sem configuração extra de build.
3. Antes de deployar, configure as variáveis de ambiente da tabela acima em **Settings → Environment Variables**.
4. Deploy. `vercel.json` já agenda `GET /api/sync` pra rodar 1x por dia (09:00 UTC) — confirme em **Settings → Cron Jobs** que apareceu depois do primeiro deploy.
5. Rode `/api/sync` manualmente uma vez logo após o primeiro deploy (ex: `https://seu-projeto.vercel.app/api/sync`) — a rotação gratuita começa vazia até a primeira sincronização.

A partir daí, todo `git push` na branch principal redeploya automaticamente.

## Estrutura de pastas

```
app/
  page.tsx              # home — lê tudo do Supabase, nunca fala com a Riot
  layout.tsx            # layout raiz (fontes, Header fixo)
  ChampionGrid.tsx       # grade + busca/filtros de todos os campeões
  ChampionModal.tsx      # modal de detalhe rápido (grade e rotação)
  RotationRow.tsx        # tira da rotação gratuita
  Header.tsx             # busca de invocador + invocador fixo
  SummonerModal.tsx       # modal de perfil do invocador
  summoner.ts            # tipos + helpers compartilhados (cache, URLs de imagem)
  api/
    summoner/route.ts    # busca ao vivo na Riot
    sync/route.ts        # sincroniza rotação + versão pro Supabase
  champion/[slug]/
    page.tsx             # página de detalhe do campeão
    AbilitiesList.tsx
    SkinCarousel.tsx
    splash-position.ts   # ajuste fino de enquadramento do splash
scripts/
  seed.ts                # popula champions/classes/abilities
  seed-tips.ts            # popula tips/roles a partir de tips.md
  tips.md                 # conteúdo editável das dicas
```
