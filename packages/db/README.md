# packages/db (`@noel/db`)

Esquema e acesso ao **Postgres**, que é também a **fila** de renderização (`jobs_render`).

| Arquivo | Conteúdo |
|---|---|
| `migrations/*.sql` | SQL puro, aplicado em ordem e uma vez só (tabela `migracoes`) |
| `src/migrar.ts` | Aplicador de migrações (`@noel/db/migrar`; fica fora do índice para não entrar no site) |
| `src/pedidos.ts` | Criar pedido, registrar cobrança, **confirmar pagamento** (idempotente, com `for update`), conciliação, expiração |
| `src/fila.ts` | Pegar job (`FOR UPDATE SKIP LOCKED`), concluir, falhar com nova tentativa (30 s, 2 min) e erro na 3ª, reenfileirar |

```bash
pnpm infra:up
```

```bash
pnpm --filter @noel/db migrar
```

Testes contra um Postgres real (criam e apagam um schema temporário):

```bash
DATABASE_URL_TESTE=postgres://noel:noel@localhost:5432/noel pnpm --filter @noel/db test
```
