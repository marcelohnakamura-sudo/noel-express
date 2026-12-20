# Brief do produto — vídeo personalizado do Papai Noel (nome provisório: "Noel Express")

Data: 20/12/2026. Dono do projeto: Marcelo. Repo: `marcelohnakamura-sudo/noel-express` (privado).

## A ideia

Copiar o modelo de negócio da Elfi (elfisanta.com.br) — vídeos personalizados do Papai Noel falando com a criança, vendidos aos pais — numa versão **muito mais simples, mobile-first, mais rápida e mais barata**, com um conceito próprio: uma **caça aos presentes** dentro do vídeo.

## O concorrente (Elfi, verificado em 20/12/2026)

- Vídeo personalizado de 7–9 min, até 4K, a partir de **R$ 29,99**; entrega por e-mail em **até 2 horas**.
- O Papai Noel fala nome e idade da criança, menciona quem presenteia e mostra fotos enviadas pelos pais.
- **Fraqueza 1 — nomes:** trabalha com banco de nomes pré-gravados; se o nome não está na lista, o cliente pede inclusão "para a próxima temporada".
- **Fraqueza 2 — preço e complexidade:** formulário longo, muitas opções (vídeo individual/grupo, ligação, edições pagas a R$ 5).
- Garantia de reembolso de 180 dias; Trustpilot 4,1 (1.505 avaliações); alega 2 milhões de clientes.

## Nosso diferencial (o desenho do Marcelo)

1. **Simples e mobile-first:** landing curta → nome da criança → pagamento → painel com o vídeo. Sem foto, sem idade, sem opções em v1.
2. **Conceito "caça aos presentes":** os duendes perderam presentes pela oficina e pelas cenas de Natal; o Papai Noel pede ajuda à criança para achá-los; no fim, ele conta quantos presentes havia escondidos. A criança assiste procurando — retenção alta, motivo para reassistir.
3. **Estrutura de vídeo com custo marginal quase zero:**
   - **Abertura e fechamento:** cenas de alta qualidade do Papai Noel geradas uma única vez no **Seedance** (assets fixos, reutilizáveis em todos os pedidos).
   - **Miolo:** sequência de cenas natalinas — vídeos stock de Natal + cenas animadas geradas no **Veo via Google Flow** (também assets fixos, gerados uma vez), cada cena com presentes escondidos.
   - **Narração:** depois da cena de abertura, o vídeo segue só com a **voz do Papai Noel narrando** sobre as cenas. A narração tem um **espaço (slot) onde o primeiro nome da criança, gerado por TTS, é encaixado automaticamente** — qualquer nome funciona na hora, sem banco de nomes pré-gravados (mata a fraqueza 1 do concorrente).
4. **Automação total:** pedido pago → fila de renderização (montagem automática) → vídeo pronto no **painel de vídeos do cliente** + link por e-mail. Entrega em minutos, não 2 horas.

## Pipeline de renderização (por pedido)

1. Recebe: primeiro nome da criança (+ quem presenteia, opcional).
2. Gera o áudio do nome via TTS na voz do Papai Noel (ou seleciona de cache — nomes comuns gerados uma vez e reutilizados).
3. Monta com ffmpeg: abertura Seedance → narração completa com o nome encaixado no slot → cenas do miolo em ordem definida → fechamento Seedance com a contagem final.
4. Sobe o MP4 para storage, marca o pedido como pronto e libera no painel do cliente.

## MVP (v1) — escopo fechado

- Landing page mobile-first com vídeo de demonstração e CTA único.
- Formulário mínimo: nome da criança, e-mail de quem compra, (opcional) nome de quem presenteia.
- Pagamento Pix (provedor a decidir: Mercado Pago ou Stripe).
- Área do cliente (login por e-mail/código): "meus vídeos", assistir e baixar.
- Um único roteiro de vídeo (abertura, 5–7 cenas de caça, fechamento com contagem).
- Painel interno simples de pedidos (status: pago, renderizando, pronto, erro).
- Fora da v1: fotos da criança, irmãos/grupo, ligação do Papai Noel, edições, outros idiomas.

## Decisões tomadas (20/12/2026)

- **Preço:** R$ 4,90 no Pix.
- **Entrega:** na hora, na própria tela: baixar ou compartilhar. Sem WhatsApp no fluxo.
- **Vídeo:** 60–80 s (roteiro atual: 70 s), com o nome **escrito e falado**.
- **Pagamento:** Mercado Pago (Pix com confirmação automática).
- **Infra:** Vercel (site + funções) + Supabase (banco, vídeos, base do painel).
- **Painel:** robusto, com dados, clientes e pedidos; a experiência do cliente continua simples.

## Decisões em aberto (anteriores; ver acima o que já foi decidido) (do Marcelo, não bloqueiam o início)

- Nome/marca definitivo (provisório: Noel Express) e domínio.
- Preço de lançamento (concorrente: R$ 29,99; nossa régua: abaixo disso — sugestão a validar: R$ 14,90–19,90).
- Provedor de pagamento Pix.
- Voz do Papai Noel: provedor de TTS e voz (a narração inteira usa a mesma voz do nome encaixado).
- Stack e hospedagem (sugestão do Claude bem-vinda; requisito: barato de operar e renderização com ffmpeg).

## Realidade do calendário (registrar sem desanimar)

Hoje é 20/12/2026: faltam 5 dias para o Natal. Vender nesta temporada só se o MVP estiver de pé até ~23/12; o plano deve nascer faseado — pipeline primeiro — e a temporada forte é o Natal de 2027. O faseamento é decisão do Marcelo quando o plano estiver na mesa.

## Regras do projeto

- Nada de publicar, divulgar ou gastar sem aprovação do Marcelo.
- Commits por frente concluída, com mensagens claras; branch de trabalho da sessão, sem merge para a main sem aprovação.
- Nunca expor o nome nem o cargo do Marcelo no produto ou no repo.
