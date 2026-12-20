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

## Estrutura prevista

```
src/
├── index.ts        # laço da fila (hoje: só o esqueleto)
├── fila.ts         # pegar/concluir/reagendar jobs (E1)
├── render/         # montagem do comando ffmpeg, ajuste de slots, ffprobe (E1)
├── tts/            # adaptador de TTS + cache (E2)
├── storage/        # adaptador disco/S3 (E1)
└── cli.ts          # `renderizar --nome "Maria Eduarda"` para testes locais (E1)
```

## Comandos

```bash
pnpm --filter @noel/worker dev
```

```bash
docker build -f infra/worker.Dockerfile -t noel-worker .
```
