# apps/web

App **Next.js (App Router) + Tailwind**, **mobile-first**: estilos sem prefixo valem para o celular; `sm:`/`md:`/`lg:` só adaptam para telas maiores.

## O que vive aqui (etapas do `docs/plano-de-trabalho.md`)

| Rota | Etapa | Conteúdo |
|---|---|---|
| `/` | E4 | Landing curta: vídeo de demonstração + CTA único |
| `/pedido` | E4 | Formulário: nome da criança, e-mail, quem presenteia (opcional), aceite de termos. ✔ Versão funcional (E5); o visual final vem na E4 |
| `/pagamento/[id]` | E5 ✔ | Copia e cola + QR Code, contagem da validade, atualiza sozinha (e concilia com o provedor se o webhook atrasar) |
| `/meus-videos` | E6 | Lista de vídeos do e-mail (link mágico; login por código em seguida): assistir e baixar |
| `/painel` | E7 | Painel interno (senha): pedidos por status, renderizar de novo, pronúncia, revisão do cache |
| `/api/pedidos` | E5 ✔ | Cria pedido + cobrança Pix (mesma validação de nome do worker) |
| `/api/pedidos/[id]/status` | E5 ✔ | Status para a tela de pagamento, sem dados pessoais |
| `/api/webhooks/pix` | E5 ✔ | Webhook: assinatura → consulta ao provedor → confirmação idempotente + job na mesma transação |
| `/api/dev/pix-falso/[id]/pagar` | E5 ✔ | **Só desenvolvimento**: simula o pagamento passando pelo mesmo caminho do webhook |

A `/` ainda é a página provisória do esqueleto.

## Comandos

```bash
pnpm --filter @noel/web dev
```

```bash
pnpm --filter @noel/web build
```

Variáveis: ver `.env.example` na raiz. Pix, TTS, e-mail e storage passam por adaptadores; com `*_PROVEDOR=falso` (ou `disco`) tudo roda localmente, sem conta e sem custo.
