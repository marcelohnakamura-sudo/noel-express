# Pagamento Pix — Mercado Pago (D-002)

Estado em 20/12/2026: **integração pronta em modo simulado**. Quando a conta existir, é só preencher as credenciais no `.env` e seguir o checklist abaixo. Nada aqui abre conta, publica ou gasta.

## Como funciona

```
/pedido ──POST /api/pedidos──► cria pedido + cobrança Pix (POST /v1/payments, X-Idempotency-Key = pedido)
   │
   ▼
/pagamento/<id>  ── mostra "copia e cola" + QR, consulta o status a cada 3 s
   │                        │
   │                        └─► GET /api/pedidos/<id>/status ─► se ainda pendente, CONCILIA:
   │                              consulta o Mercado Pago (no máx. 1×/15 s por pedido)
   ▼
Mercado Pago ──POST /api/webhooks/pix──► 1. valida a assinatura (x-signature, HMAC-SHA256)
                                         2. registra a notificação (repetida → ignora)
                                         3. CONSULTA o pagamento na API (nunca confia no corpo)
                                         4. aprovado + valor certo + referência certa →
                                            numa transação: pedido "na_fila" + job de render + NOTIFY
                                         5. responde 200; erro nosso → 500 (o Mercado Pago reenvia)
```

Garantias testadas (`packages/db/src/db.test.ts`, `packages/pagamentos/src/mercadopago.test.ts` e teste ponta a ponta no navegador em 375 px):

- 10 confirmações simultâneas do mesmo pagamento → **1** confirmação e **1** job;
- notificação repetida → `ja_processado`, sem novo render;
- pagamento de outra cobrança, de outro provedor ou com valor diferente → não confirma (valor divergente fica registrado para o painel);
- Pix pago **depois** de expirar → ainda gera o vídeo (o dinheiro é do cliente);
- webhook com assinatura falsa → 401, nada acontece;
- se o webhook se perder, a tela de pagamento concilia sozinha consultando a API.

## Ligar as credenciais (quando a conta existir)

1. **Dono:** abrir a conta no Mercado Pago e, no painel de desenvolvedores, criar uma **aplicação** para "pagamentos online / Checkout Transparente (API)".
2. Copiar o **Access Token de teste** para o `.env` (nunca para o git, nunca no chat):
   ```
   PIX_PROVEDOR=mercadopago
   PIX_MP_ACCESS_TOKEN=TEST-...
   PIX_MP_SEGREDO_WEBHOOK=...
   ```
3. Configurar o **webhook** da aplicação para o evento de **pagamentos**, apontando para `https://<domínio>/api/webhooks/pix`, e copiar a **assinatura secreta** gerada para `PIX_MP_SEGREDO_WEBHOOK`. Isso exige URL pública HTTPS, ou seja, depende da hospedagem (decisão pendente). Até lá, a **conciliação ativa** da tela de pagamento confirma os pagamentos mesmo sem webhook.
4. `URL_PUBLICA=https://<domínio>`: com isso, cada cobrança já leva a `notification_url` certa.
5. Rodar o checklist abaixo com as credenciais de **teste**; só no go-live (E8, com aprovação expressa) trocar pelo Access Token de **produção**.

## Checklist antes do go-live

A documentação oficial do Mercado Pago não pôde ser consultada desta sessão (o site está bloqueado pela rede do ambiente de desenvolvimento). O adaptador segue a API pública conhecida, mas **cada item abaixo precisa ser conferido na documentação e no teste real**:

- [ ] `POST /v1/payments` com `payment_method_id: "pix"`, `transaction_amount` em reais, `payer.email`, `external_reference`, `notification_url` e `date_of_expiration` (formato `2026-12-23T12:00:00.000-03:00`; conferir os limites mínimo e máximo de validade; usamos 30 min).
- [ ] Header `X-Idempotency-Key` aceito (usamos `pedido-<id>`).
- [ ] Resposta traz `point_of_interaction.transaction_data.qr_code` (copia e cola), `qr_code_base64` (PNG) e `ticket_url`.
- [ ] Status: `pending` → `approved`; Pix vencido vira `cancelled`; estorno vira `refunded`.
- [ ] Webhook: `?data.id=…&type=payment`, headers `x-signature` (`ts=…,v1=…`) e `x-request-id`; manifesto `id:<data.id>;request-id:<x-request-id>;ts:<ts>;` com HMAC-SHA256 e a assinatura secreta. Se o formato for outro, o ajuste fica concentrado em `validarAssinaturaMP` (`packages/pagamentos/src/mercadopago.ts`).
- [ ] Conferir se o `ts` da assinatura deve ser recusado quando antigo (proteção extra contra reenvio; hoje a deduplicação já impede efeito duplo).
- [ ] Como aprovar um Pix no ambiente de **teste** (usuários de teste / simulação do painel). Se o sandbox não permitir aprovar Pix, o teste final é a **compra real de baixo valor** já prevista no E8.
- [ ] Nome que aparece para o comprador no app do banco (depende da marca, decisão pendente).
- [ ] Prazo de liberação do dinheiro e taxa do Pix na conta aberta (informação para o preço).

## Comparação com o PagBank (PagSeguro)

Regra da D-002: registrar se aparecer vantagem **objetiva e documentada** de velocidade de abertura ou de integração; sem fato novo, o caminho não muda.

| Critério do dono | Mercado Pago | PagBank | Fato novo? |
|---|---|---|---|
| Abertura de conta rápida (inclusive pessoa física) | Sim, pelo app | Sim, pelo app | Não: empate pelo que se sabe; nenhuma das duas documentações pôde ser consultada daqui |
| Integração simples | API REST de pagamentos; **já implementada e testada** neste repositório | API REST de pedidos (com QR Code Pix); teria de ser escrita do zero | Não: a favor do Mercado Pago, que já está pronto |
| Pix com webhook confiável | Webhook assinado (HMAC) + consulta à API + conciliação ativa | Notificações com verificação de autenticidade (conferir o mecanismo na documentação) | Não |

**Conclusão em 20/12:** nenhum fato novo. **Mercado Pago segue como caminho**. Se a aprovação da conta do Mercado Pago travar, o desenho com adaptador permite escrever um `ProvedorPagBank` com a mesma interface (`packages/pagamentos/src/tipos.ts`) sem mexer no site, no banco nem no worker. A estimativa é de meio dia, incluindo os testes.
