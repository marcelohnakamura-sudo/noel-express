# roteiro-dev — roteiro PROVISÓRIO de desenvolvimento

Manifesto completo, com durações e slots reais, para desenvolver e testar o pipeline **sem os assets finais**. Os clipes e stems são gerados por `pnpm --filter @noel/worker assets:provisorios` (fundos coloridos com caixas no lugar dos presentes, tom no lugar da voz) e nunca vão para produção. O script se recusa a rodar em roteiros que não estejam com `"status": "provisorio"`.

- 5 min, 1920×1080, 30 fps: abertura 20 s, chamado 20 s, 6 cenas de caça × 40 s, fechamento 20 s.
- 14 presentes escondidos = contagem falada.
- 4 slots: `chamado-nome` (21,0 s), `elogio-meio` (150,0 s), `presenteador` (225,0 s), `despedida-nome` (295,0 s, centralizado).

O roteiro v1 de verdade (`assets/roteiro-v1`) segue o mesmo formato; quando os assets finais chegarem, basta preencher os `null` e rodar `master:montar` e `master:conferir` com `--roteiro v1`.
