# scripts

Ferramentas de operação, rodadas por pessoas (não pelo site). As ferramentas de vídeo ficam no worker, que já tem ffmpeg e o código do render (`apps/worker/src/cli/`); aqui ficam as que não dependem dele.

| Script | Etapa | O que faz |
|---|---|---|
| `pnpm --filter @noel/worker assets:provisorios` ✔ | E1 | Gera master e stems falsos (barras de cor + tons) para desenvolver o pipeline sem os assets finais |
| `pnpm --filter @noel/worker master:montar` ✔ | E1/E3 | Lê `assets/roteiro-vN/roteiro.json`, normaliza os clipes e exporta `master.mp4` (sem áudio) + stems de áudio |
| `pnpm --filter @noel/worker master:conferir` ✔ | E1/E3 | Valida durações, formato, slots em silêncio na narração, loudness da narração e a contagem de presentes |
| `pre-aquecer-cache` (a escrever) | E2 | Gera as frases-slot dos nomes mais comuns no TTS escolhido e grava no cache (**gasta créditos do provedor: só com aprovação do dono**) |
