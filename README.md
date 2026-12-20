# Noel Express (nome provisório)

Vídeo personalizado do Papai Noel para crianças — simples, mobile-first, rápido e barato.
Conceito: uma caça aos presentes escondidos nas cenas de Natal, com o nome da criança encaixado na narração.

- Produto (fonte da verdade): `docs/brief-produto.md`
- Entendimento, pipeline de renderização e riscos: `docs/ENTENDIMENTO.md`
- Arquitetura, etapas e decisões em aberto: `docs/plano-de-trabalho.md`
- Decisões do dono: `docs/DECISOES.md`
- Pagamento (Mercado Pago): `docs/pagamento-mercado-pago.md`
- Implantação (Supabase + Vercel + Cloud Run, executada pelo dono): `docs/deploy.md`
- Como colaborar: `docs/COLABORACAO.md`
- Teste cego de voz: `docs/teste-cego-voz/`
- Regras de trabalho: `CLAUDE.md`

## Estrutura

```
apps/web        Next.js mobile-first: landing, pedido, Pix, meus vídeos, painel interno, API
apps/worker     Fila de renderização: TTS (com cache) + ffmpeg
packages/core   Tipos e regras compartilhadas (status, nome, slots)
packages/db     Migrações SQL e cliente Postgres (banco e fila)
packages/pagamentos  Pix: Mercado Pago e simulado
assets/         Manifesto e textos dos roteiros (binários ficam no storage)
scripts/        Ferramentas de operação (master, cache de TTS)
infra/          Postgres local e imagem do worker
docs/           Brief, entendimento e plano
```

## Rodando localmente

Requisitos: Node 22, pnpm 10, Docker (para o Postgres) e ffmpeg (para o worker fora do Docker).

```bash
pnpm install
```

```bash
cp .env.example .env
```

```bash
pnpm infra:up
```

```bash
pnpm --filter @noel/db migrar
```

```bash
pnpm --filter @noel/worker assets:provisorios && pnpm --filter @noel/worker master:montar
```

```bash
pnpm dev:web
```

```bash
pnpm dev:worker
```

Abra `http://localhost:3000/pedido`, faça um pedido e use "Simular pagamento" na tela do Pix.

```bash
pnpm typecheck && pnpm test
```

Depois que o vídeo fica pronto, `http://localhost:3000/meus-videos` pede o e-mail da compra e um código: no desenvolvimento (`AUTH_PROVEDOR=falso`) o código aparece no terminal do `dev:web`.

O worker tem dois modos: `pnpm dev:worker` (laço contínuo, acorda pelo banco) e `pnpm --filter @noel/worker servidor` (modo HTTP do Cloud Run: `POST /processar` e `POST /varrer` com `WORKER_TOKEN`).

Pix, TTS, e-mail, login e storage rodam em modo simulado (`falso`/`disco`) no desenvolvimento. Em produção (D-005): Supabase (login, banco, storage), Vercel (site) e Cloud Run (worker), conforme `docs/deploy.md`.

Projeto privado. Nada é publicado ou divulgado sem aprovação do dono.
