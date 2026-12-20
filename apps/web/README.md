# apps/web

App **Next.js (App Router) + Tailwind**, **mobile-first**: estilos sem prefixo valem para o celular; `sm:`/`md:`/`lg:` só adaptam para telas maiores.

## O que vive aqui (etapas do `docs/plano-de-trabalho.md`)

| Rota | Etapa | Conteúdo |
|---|---|---|
| `/` | E4 | Landing curta: vídeo de demonstração + CTA único |
| `/pedido` | E4 | Formulário: nome da criança, e-mail, quem presenteia (opcional), aceite de termos |
| `/pagamento/[id]` | E5 | QR Code Pix + copia e cola, atualiza sozinha quando o pagamento é confirmado |
| `/meus-videos` | E6 | Lista de vídeos do e-mail (link mágico; login por código em seguida): assistir e baixar |
| `/painel` | E7 | Painel interno (senha): pedidos por status, renderizar de novo, pronúncia, revisão do cache |
| `/api/webhooks/pix` | E5 | Webhook do provedor Pix: idempotente, marca `pago` e cria o job na mesma transação |

Hoje só existe a página provisória do esqueleto, sem telas finais.

## Comandos

```bash
pnpm --filter @noel/web dev
```

```bash
pnpm --filter @noel/web build
```

Variáveis: ver `.env.example` na raiz. Pix, TTS, e-mail e storage passam por adaptadores; com `*_PROVEDOR=falso` (ou `disco`) tudo roda localmente, sem conta e sem custo.
