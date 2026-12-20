# packages/core (`@noel/core`)

Regras e tipos compartilhados entre web e worker. TypeScript puro, sem dependências.

| Arquivo | Conteúdo |
|---|---|
| `src/pedido.ts` | Status do pedido e transições permitidas |
| `src/slots.ts` | Tipos do mapa de slots de um roteiro |
| `src/nome.ts` | Limites e tipos da normalização do nome (implementação + testes na etapa E1) |

Regra: a validação do nome é **uma só** e roda no formulário (web) e no worker, para nunca aceitar na tela um nome que o render recusa.
