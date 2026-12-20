# packages/pagamentos (`@noel/pagamentos`)

Interface única de Pix (`src/tipos.ts`) e implementações:

| Provedor | `PIX_PROVEDOR` | Uso |
|---|---|---|
| Mercado Pago (`src/mercadopago.ts`) | `mercadopago` | Provedor principal da v1 (D-002). HTTP puro, sem SDK |
| Simulado (`src/falso.ts`) | `falso` (padrão) | Desenvolvimento: sem conta e sem dinheiro; recusa rodar em produção |

Regras do contrato: o webhook só diz **qual** pagamento mudou. Quem decide se está pago é sempre `consultar()` na API do provedor, e a confirmação no banco é idempotente (`confirmarPagamento` em `@noel/db`).

Ligar as credenciais e o checklist de go-live: `docs/pagamento-mercado-pago.md`.

```bash
pnpm --filter @noel/pagamentos test
```
