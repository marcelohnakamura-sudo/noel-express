# scripts

Ferramentas de operação, rodadas por pessoas (não pelo site). A serem escritas nas etapas indicadas.

| Script | Etapa | O que faz |
|---|---|---|
| `gerar-assets-provisorios` | E1 | Gera master e stems falsos (barras de cor + tons) para desenvolver o pipeline sem os assets finais |
| `montar-master` | E1/E3 | Lê `assets/roteiro-vN/roteiro.json`, normaliza os clipes e exporta `master.mp4` (sem áudio) + stems de áudio |
| `conferir-master` | E1/E3 | Valida durações iguais, slots caindo em silêncio na narração e a contagem de presentes |
| `pre-aquecer-cache` | E2 | Gera as frases-slot dos nomes mais comuns no TTS escolhido e grava no cache (**gasta créditos do provedor: só com aprovação do dono**) |
