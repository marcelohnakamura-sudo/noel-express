# packages/db (`@noel/db`)

Esquema e acesso ao **Postgres**, que é também a **fila** de renderização (`jobs_render`).

- `migrations/` — SQL puro, aplicado em ordem. `0001_inicial.sql` é o rascunho do esquema do plano (revisar em E4/E5).
- `src/index.ts` — cliente compartilhado (`postgres`).

Localmente, `pnpm infra:up` sobe o Postgres e aplica as migrações na primeira subida.
