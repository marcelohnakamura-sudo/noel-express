# apps/worker

Consumidor da fila de renderização. Node 22 + **ffmpeg**. Roda em contêiner (`infra/worker.Dockerfile`).

## Fluxo por pedido

Detalhado em `docs/ENTENDIMENTO.md`, §4 (etapa B):

1. Pega um job em `jobs_render` (`FOR UPDATE SKIP LOCKED`; acordado por `LISTEN/NOTIFY`).
2. Normaliza o nome (`@noel/core`).
3. Resolve cada frase-slot no cache de TTS; se faltar, gera no provedor e grava no cache.
4. Ajusta cada clipe à sua janela (corte de silêncio, `loudnorm`, `atempo` até 1,15×, fallback).
5. Mixa narração mestre + trilha + clipes e junta com o **vídeo do master sem recodificar** (`-c:v copy`, `+faststart`).
6. Confere com `ffprobe`, sobe o MP4, marca `pronto` e envia o e-mail.
7. Falhou: nova tentativa com espera crescente (até 3); depois `erro`, visível no painel.

## Estrutura

```
src/
├── index.ts               # laço da fila
├── env.ts                 # carrega o .env da raiz, se existir
├── ffmpeg.ts              # executar ffmpeg/ffprobe, sondar mídia, loudness, trechos de silêncio
├── roteiro.ts             # lê e valida assets/roteiro-<versão>/roteiro.json
├── render/
│   ├── plano.ts           # funções puras: encaixe no slot (atempo/fallback) e comando de mix (testadas)
│   ├── clipe.ts           # corte de silêncio + loudnorm, depois atempo + fades
│   └── renderizar.ts      # render de um pedido, ponta a ponta, com conferência da saída
├── tts/
│   ├── index.ts           # interface de TTS, provedor "falso" e cache determinístico no storage
│   ├── provedores/        # ElevenLabs, Azure e OpenAI (candidatos do teste cego; o vencedor vira produção na E2)
│   └── teste-cego.ts      # plano do teste cego de voz (funções puras, testadas)
├── storage/index.ts       # adaptador de storage (hoje: "disco"; S3 no go-live)
└── cli/                   # ferramentas de linha de comando (abaixo)
```

## Ferramentas (E1)

Pipeline completo com assets provisórios, sem conta e sem custo:

```bash
pnpm --filter @noel/worker assets:provisorios
```

```bash
pnpm --filter @noel/worker master:montar
```

```bash
pnpm --filter @noel/worker master:conferir
```

```bash
pnpm --filter @noel/worker renderizar --nome "Maria Eduarda" --presenteador "Vovó e Vovô"
```

Teste cego de voz (docs/teste-cego-voz/): `pnpm --filter @noel/worker teste-voz` mostra o plano sem custo; a geração exige chaves e `--confirmo-custo`.

`--roteiro <versão>` escolhe o manifesto (padrão `dev`, o roteiro provisório em `assets/roteiro-dev`). O vídeo sai em `.render/storage/pedidos/…`.

A conferência do master reprova se: as durações não batem, o formato está errado, a soma de presentes escondidos for diferente da contagem falada, alguma janela de slot não estiver em silêncio na narração (tolerância de 30 ms nas bordas), ou a narração estiver a mais de 2 LU do alvo de loudness das frases-slot (senão o nome soaria em outro volume).

### Medições no contêiner de desenvolvimento (vídeo de 5 min, 1080p)

| Passo | Tempo |
|---|---|
| Gerar assets provisórios | ~31 s (uma vez) |
| Montar o master | ~40 s (uma vez por versão de roteiro) |
| Render de um pedido, sem cache de TTS | ~9 s |
| Render de um pedido, com cache | ~8 s |

O que mais pesa no render é copiar e reempacotar o MP4 de 1080p e mixar 5 min de áudio; a imagem não é recodificada.

## Testes

```bash
pnpm --filter @noel/worker test
```
