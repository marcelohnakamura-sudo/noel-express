# Plano de trabalho — Noel Express (nome provisório)

Data: 20/12/2026 (domingo). Natal: sexta, 25/12. Base: `docs/brief-produto.md` (fonte da verdade) e `docs/ENTENDIMENTO.md` (pipeline e riscos).

> **Atualização de 20/12/2026 — decisões do dono (`docs/DECISOES.md`):** **Opção A** (D-001): mínimo vendável no ar até **23/12/2026**, com go-live só após aprovação expressa. **Mercado Pago** (D-002) é o provedor de pagamento principal. Este plano segue a Opção A como caminho oficial.

---

## 1. Arquitetura proposta

```
 Celular do comprador
        │
        ▼
┌──────────────────────────┐        webhook        ┌───────────────────┐
│  apps/web  (Next.js)     │◄──────────────────────│  Provedor Pix     │
│  landing · formulário    │───── cria cobrança ──►│  (a decidir)      │
│  meus vídeos · /painel   │                       └───────────────────┘
│  API (route handlers)    │
└──────────┬───────────────┘
           │ SQL
           ▼
┌──────────────────────────┐   LISTEN/NOTIFY + SKIP LOCKED
│  Postgres                │◄──────────────────────────────┐
│  pedidos · jobs_render   │                               │
│  tts_cache · clientes    │                               │
└──────────────────────────┘                    ┌──────────┴──────────┐
                                                │ apps/worker (Node)  │
┌──────────────────────────┐   lê master/stems  │ normaliza nome      │
│  Storage S3-compatível   │◄──────────────────►│ TTS (cache) → ffmpeg│
│  roteiros/ · tts-cache/  │   grava MP4        │ e-mail "pronto"     │
│  pedidos/                │                    └──────────┬──────────┘
└──────────────────────────┘                               │
                                                ┌──────────▼──────────┐
                                                │ Provedor TTS (a dec)│
                                                │ E-mail (a decidir)  │
                                                └─────────────────────┘
```

### Stack sugerida (técnica — o dono pode vetar)

| Camada | Escolha | Por quê |
|---|---|---|
| Linguagem | **TypeScript** em tudo (web, worker, pacotes) | Um só idioma; tipos compartilhados entre o pedido na web e o job no worker |
| Web | **Next.js (App Router) + Tailwind CSS** | Landing, área do cliente, painel interno e API num único app; Tailwind é mobile-first por padrão (classes sem prefixo = celular) |
| Banco | **Postgres** | Pedidos, clientes, cache de TTS e a própria fila |
| Fila | **Tabela no Postgres** (`jobs_render`) com `FOR UPDATE SKIP LOCKED` + `LISTEN/NOTIFY` | Sem Redis nem serviço extra; transacional com o pedido; suficiente para milhares de pedidos por hora |
| Worker | **Node 22 + ffmpeg** em contêiner Docker | O render por pedido é só remix de áudio + cópia do vídeo (~segundos); escala subindo mais réplicas |
| Storage | **API S3-compatível** (R2, S3 ou B2) atrás de um adaptador | Código igual em qualquer provedor; no desenvolvimento local o adaptador grava numa pasta do disco, sem conta em nada |
| Acesso a dados | SQL direto com o cliente `postgres` + migrações em SQL puro | Poucas tabelas; sem camada de ORM para aprender ou depurar no prazo |
| Pix, TTS e e-mail | **Adaptadores** (interface única + implementação "falsa" para desenvolvimento) | As decisões do dono não bloqueiam o código; trocar de provedor = trocar um arquivo |
| Login do cliente | **Código de 6 dígitos por e-mail** + link mágico no e-mail do pedido | Sem senha; o e-mail do comprador já é a identidade |
| Painel interno | Rota `/painel` no mesmo app, protegida por senha (v1) | Zero infraestrutura extra |

### Modelo de dados inicial (resumo)

- `clientes` (id, email, criado_em)
- `pedidos` (id, cliente_id, nome_crianca, nome_crianca_chave, presenteador?, roteiro_versao, status, valor_centavos, pix_txid, pago_em, video_caminho, erro_motivo, criado_em, atualizado_em)
  - status: `aguardando_pagamento` → `pago` → `na_fila` → `renderizando` → `pronto` | `erro`; `expirado` se o Pix não for pago
- `jobs_render` (id, pedido_id, tentativas, proxima_tentativa_em, travado_por, travado_em, ultimo_erro)
- `tts_cache` (chave, voz_hash, roteiro_versao, slot_id, texto, pronuncia, caminho, status `gerado|revisado|rejeitado`, origem `pre_aquecido|sob_demanda`)
- `pronuncias` (nome_chave, grafia_fonetica) — correções feitas no painel
- `codigos_acesso` (email, codigo_hash, expira_em, usado_em)
- `eventos_pagamento` (provedor, id_externo **único**, payload, recebido_em) — garante idempotência do webhook

---

## 2. Estrutura de pastas do monorepo

```
noel-express/
├── apps/
│   ├── web/              # Next.js: landing, formulário, checkout Pix, meus vídeos, /painel, API e webhooks
│   └── worker/           # Consumidor da fila: TTS + cache, mixagem ffmpeg, upload, e-mail
├── packages/
│   ├── core/             # Tipos e regras compartilhadas: status do pedido, normalização do nome, mapa de slots
│   └── db/               # Migrações SQL e cliente Postgres compartilhado
├── assets/
│   └── roteiro-v1/       # Manifesto do roteiro, mapa de slots, texto da narração (binários ficam no storage, não no git)
├── scripts/              # Ferramentas de operação: montar/conferir master, pré-aquecer cache de TTS
├── infra/                # docker-compose local (Postgres), Dockerfile do worker, notas de hospedagem
└── docs/                 # Brief, entendimento, plano
```

Gerenciador: **pnpm workspaces**. Node 22 LTS.

---

## 3. Calendário: mínimo vendável × depois do Natal

### O que é o "mínimo vendável" (MVS) para 23/12

Só o que é preciso para um pai pagar e a criança receber o vídeo, com segurança:

1. Landing curta mobile-first, com vídeo de demonstração (o próprio master com um nome de exemplo) e CTA único.
2. Formulário com 3 campos + aceite de termos e privacidade.
3. Pix com QR Code e "copia e cola", confirmação automática por webhook.
4. Render automático (fila + worker) e e-mail com link.
5. "Meus vídeos": acesso pelo link mágico do e-mail, que lista todos os vídeos daquele e-mail, com assistir e baixar. O login por código de 6 dígitos entra se der tempo; senão, logo depois do Natal.
6. Painel interno mínimo: lista de pedidos com status, botão "renderizar de novo", campo de pronúncia.
7. Cache de TTS: sob demanda pela API no MVP (cada nome novo entra no cache no primeiro pedido). O banco inicial local dos nomes mais comuns é a E2b, depois do MVP (D-003).
8. Termos de uso, política de privacidade (LGPD, dado de criança) e política de reembolso publicadas.

**Fica para depois do Natal:** login por código (se não couber), prévia do nome antes de pagar, nome na tela, versão vertical, cache de ~5.000 nomes revisado, analytics de funil, cupons, testes A/B de preço, observabilidade completa, testes de carga, e tudo o que o brief já põe fora da v1 (fotos, irmãos, ligação, edições, idiomas).

### Cronograma oficial — Opção A (D-001)

**Caminho crítico** (fora do código, nesta ordem de risco): **1. conta do Mercado Pago aprovada** (o dono abre pessoalmente) → **2. voz escolhida e narração gravada** → **3. assets finais** (Seedance, Veo/Flow, stock, trilha) e master v1 montado.

| Dia | Código (esta sessão) | Fora do código (dono / criação) |
|---|---|---|
| **Dom 20/12** | E0 esqueleto ✔ · E1 pipeline local com assets provisórios · **E5 adiantada** (adaptador Mercado Pago simulado, webhook idempotente, fila, tela de pagamento) · teste cego de voz preparado | ✔ Opção A e Mercado Pago decididos · **abrir a conta no Mercado Pago** e criar a aplicação (credenciais de teste e de produção) · decidir formato 16:9 ou 9:16 · liberar as chaves de TTS para o teste cego (com aprovação de custo) |
| **Seg 21/12** | Gerar as amostras do teste cego (com as chaves) · E2 TTS real + cache · E4 web (landing + formulário) · ligar credenciais de **teste** do Mercado Pago | **Escolher a voz** no teste cego (manhã) · narração final escrita e aprovada · gerar cenas Seedance/Veo · escolher stock e trilha com licença |
| **Ter 22/12** | E6 entrega (página do vídeo, e-mail, meus vídeos) · E7 painel · E3 montar o master v1 com os assets que chegarem | Decidir preço, marca/domínio, hospedagem e e-mail · conta Mercado Pago aprovada para produção |
| **Qua 23/12** | E8 go-live (**só com aprovação expressa**) · webhook de produção apontado para a URL pública | Teste de compra real de baixo valor · aprovar o go-live · vendas ligadas até meio-dia |
| **Qui 24/12 – Sex 25/12** | E9 operação: monitorar fila e erros, reprocessar, suporte | Divulgação (decisão do dono) |

**Pontos de controle** (a sessão reporta o estado ao dono; o que fazer diante de um atraso continua sendo decisão dele):

| Quando | Pergunta | Se a resposta for "não" |
|---|---|---|
| 21/12, 12h | Voz escolhida? Conta do Mercado Pago aberta (mesmo que em análise)? | Cada hora de atraso aqui empurra narração, cache e testes de pagamento |
| 21/12, 20h | Credenciais de teste do Mercado Pago no `.env`? Narração mestre gerada? | Seguir com o pagamento simulado; o teste real fica para 22/12 |
| 22/12, 20h | Master v1 montado e conferido? Conta aprovada para produção? Preço, marca e hospedagem decididos? | Levar ao dono as opções: lançar com menos cenas, lançar 24/12 cedo ou adiar |
| 23/12, 10h | Compra real de baixo valor funcionou ponta a ponta? | Sem go-live até corrigir |

---

## 4. Etapas em ordem, com critério de pronto

### E0 — Esqueleto do repositório *(20/12)*
- Monorepo com `apps/web`, `apps/worker`, `packages/core`, `packages/db`, `assets/`, `scripts/`, `infra/`, um README em cada frente, configs base.
- **Pronto quando:** `pnpm install` e `pnpm typecheck` passam; `pnpm --filter web build` compila a página provisória; `docker compose -f infra/docker-compose.yml config` valida.

### E1 — Pipeline local com assets provisórios *(20–21/12)*
- `packages/core`: normalização e validação do nome (com testes), tipos do mapa de slots.
- Worker em modo CLI: `pnpm --filter worker renderizar --nome "Maria Eduarda"` → lê master e stems provisórios (gerados por script: barras de cor + tom), resolve as frases-slot com o TTS falso, mixa e gera o MP4.
- `master:montar` a partir do manifesto e `master:conferir` (durações, formato, slots em silêncio, loudness da narração, contagem de presentes). ✔ feito em 20/12 — vídeo de 5 min em 1080p renderizado em ~9 s por pedido.
- **Pronto quando:** o CLI gera um MP4 válido (H.264 + AAC, `faststart`) em menos de 30 s para um vídeo de 5 min; clipe longo cai no fallback; testes da normalização passam (nomes compostos, acentos, bloqueios).

### E2 — TTS real + cache *(21/12; depende da decisão de voz)*
- A escolha sai do teste cego preparado em `docs/teste-cego-voz/`, que inclui um candidato de **TTS local** e o teste de **emenda mista** (D-003).
- **Para o MVP:** só o TTS sob demanda pela API vencedora (ElevenLabs é a candidata principal). Cache miss → API → grava no cache → segue; cache hit → banco.
- **Regra de uma voz por vídeo:** o manifesto do roteiro declara a `vozMestre` (a voz da narração mestre) e as `vozesCompativeis` (vazio por padrão). O worker recusa renderizar com um TTS que não seja a voz mestre ou uma voz declarada compatível, e só busca no cache áudios dessas vozes. Assim, voz local e voz da API nunca se misturam por acidente: a mistura só existe se for aprovada no teste de emenda mista.
- Adaptador do provedor escolhido; cache em storage + tabela; correção de pronúncia.
- **Pronto quando:** 20 nomes de teste (comuns, compostos, raros, com acento) renderizados e **ouvidos e aprovados pelo dono**; segundo pedido com o mesmo nome não chama o provedor; a emenda não é perceptível no teste de escuta.

### E2b — Banco inicial de nomes, local *(PÓS-MVP; não bloqueia nenhuma etapa; D-003)*
- **Quem roda:** o dono, no Mac, via Claude Code. Custo zero por nome (modelo local).
- **Entrada:** `assets/nomes/nomes-comuns.txt` (um nome por linha), montada a partir da fonte sugerida em `assets/nomes/README.md` (`pnpm --filter @noel/worker nomes:ibge` baixa o ranking público do IBGE no Mac).
- **Execução:** `pnpm --filter @noel/worker cache:pre-aquecer --lista assets/nomes/nomes-comuns.txt --provedor local`. Valida e normaliza cada nome com `@noel/core`, gera as frases de todos os slots de nome do roteiro, grava no storage e na tabela `tts_cache` (`origem = pre_aquecido`). Pode ser interrompido e retomado: pula o que já está no cache.
- **Saída:** relatório com nomes lidos, recusados (e por quê), repetidos, já em cache, gerados e falhas, caracteres e custo (zero no local).
- **Condição para valer em produção:** a voz local precisa ser a voz mestre **ou** ter sido aprovada no teste de emenda mista. Se nenhuma das duas acontecer, o mesmo script gera o banco **pela API** (`--provedor` da voz mestre, com `--confirmo-custo`), e o relatório informa os caracteres para estimar o custo antes.
- **Pronto quando:** o relatório mostra os nomes no cache; um pedido com um nome da lista sai sem chamar a API (verificável no log do worker: `cache: true`); 20 nomes ouvidos por amostragem sem emenda perceptível.

### E3 — Assets do roteiro v1 *(21–22/12; trabalho criativo em paralelo)*
- Texto final da narração com slots marcados; geração da narração mestre no TTS escolhido; clipes Seedance/Veo/stock; trilha; master montado.
- **Pronto quando:** `conferir-master` passa; contagem de presentes confere cena a cena (checklist no manifesto); licenças registradas em `assets/LICENCAS.md`.

### E4 — Web: landing, formulário e criação do pedido *(21–22/12)*
- Landing com demo e CTA; formulário com validação do nome igual à do worker (mesmo código de `packages/core`).
- **Pronto quando:** num celular de 375 px, o formulário é preenchido em menos de 1 minuto, sem rolagem horizontal; nome inválido mostra mensagem clara; pedido gravado como `aguardando_pagamento`; Lighthouse mobile ≥ 90 em desempenho e acessibilidade na landing.

### E5 — Pagamento Pix + fila *(adiantada em 20/12; ligar credenciais em 21–22/12)*
- Adaptador Pix do **Mercado Pago** (`packages/pagamentos`), com modo simulado para desenvolver sem conta; detalhes em `docs/pagamento-mercado-pago.md`. Adaptador Pix (cobrança com QR e copia e cola, consulta, validação do webhook); tela de pagamento com atualização automática; job criado na mesma transação que marca `pago`.
- ✔ 20/12, em modo simulado: pedido → Pix → webhook → fila → vídeo pronto em ~10 s, testado no navegador em 375 px; 10 webhooks simultâneos → 1 render. Falta ligar as credenciais de teste do Mercado Pago (depende da conta).
- **Pronto quando:** em **sandbox**, pagamento → `pronto` sem intervenção humana; webhook repetido ou fora de ordem não gera dois renders; Pix não pago expira; conciliação manual pelo painel funciona.

### E6 — Entrega: página do vídeo, e-mail e "meus vídeos" *(22/12)*
- E-mail "seu vídeo está pronto" com link mágico; página com player e botão de baixar (URL assinada); lista de vídeos do e-mail.
- **Pronto quando:** do pagamento ao e-mail em menos de 3 minutos (com cache quente); o vídeo toca no Safari iOS e no Chrome Android; o download funciona no celular; link de outro cliente não abre.

### E7 — Painel interno *(22–23/12)*
- `/painel` com senha: pedidos por status, detalhe, "renderizar de novo", ouvir o áudio do nome, cadastrar pronúncia, marcar cache como revisado.
- **Pronto quando:** um pedido em `erro` pode ser corrigido e reentregue pelo celular do operador, sem acessar o servidor.

### E8 — Go-live *(23/12; só com aprovação expressa do dono)*
- Hospedagem, domínio, DNS de e-mail (SPF/DKIM/DMARC), variáveis de produção, provedor Pix em produção, páginas legais, pré-aquecimento do cache.
- **Pronto quando:** uma compra real de baixo valor, feita pelo celular, vai do pagamento ao vídeo no e-mail em menos de 5 minutos; backup do banco configurado; o dono aprovou por escrito.

### E9 — Operação de temporada *(23–25/12)*
- **Pronto quando:** nenhum pedido pago fica mais de 15 minutos sem vídeo sem aparecer no painel; erros revisados ao menos 2× por dia.

### Depois do Natal (jan–out/2027), em ordem sugerida
1. Retrospectiva com números reais (conversão, tempo de entrega, reclamações de pronúncia).
2. Login por código, prévia do nome antes de pagar, nome na tela (cartela final).
3. Cache de ~5.000 nomes revisados (continuação da E2b, mesma ferramenta e mesma regra de voz: lote local se a voz local for a mestre ou tiver sido aprovada como compatível; senão, lote pela API); ferramenta de revisão em lote no painel.
4. Observabilidade (erros, tempo de fila), testes de carga simulando 24/12, testes de ponta a ponta.
5. Versão vertical para compartilhar, analytics de funil, cupons, testes de preço.
6. Novos roteiros e itens hoje fora da v1 (irmãos, fotos, idiomas), conforme o dono priorizar.
7. Pré-venda da temporada 2027 a partir de outubro.

---

## 5. Decisões do dono (com prós e contras)

> Nada abaixo foi decidido por esta sessão. O código nasce com adaptadores para que nenhuma destas decisões bloqueie o desenvolvimento. Preços de provedores mudam: confirmar os valores atuais antes de decidir.

### 5.1 Faseamento — tentar vender em 2026? ✔ **Decidido em 20/12: Opção A** (D-001)
| Opção | Prós | Contras |
|---|---|---|
| **A. Tentar o MVS até 23/12** | Aprende com clientes reais já; receita na temporada; valida preço e conceito | Prazo apertado; caminho crítico fora do código (conta Pix, assets, narração); risco de lançar com qualidade de áudio abaixo do ideal |
| **B. Não vender em 2026; lançar com folga em 2027** | Qualidade e marca mais fortes; cache grande revisado; tempo para marketing e pré-venda | Um ano sem dado real de mercado; o concorrente segue sozinho |
| **C. Meio-termo: "beta fechado" 23–25/12** só para conhecidos | Testa o pipeline com pessoas reais e baixo risco de marca | Pouca receita; ainda exige Pix e assets prontos |

### 5.2 Marca e domínio *(até 22/12 se A ou C)*
| Opção | Prós | Contras |
|---|---|---|
| Manter "Noel Express" | Já existe; comunica rapidez | Genérico; verificar conflito no INPI e disponibilidade do domínio |
| Nome ligado ao conceito (ex.: algo com "caça aos presentes" ou "ajudante do Noel") | Diferencia do concorrente; conta a proposta no próprio nome | Precisa de verificação de marca e domínio; mais tempo |
| Domínio `.com.br` | Confiança do público brasileiro; registro rápido | Exige CPF/CNPJ do titular |

### 5.3 Preço de lançamento *(até 22/12)*
| Faixa | Prós | Contras |
|---|---|---|
| **R$ 9,90** | Compra por impulso; forte contra R$ 29,99 | Pode parecer "barato demais" para algo do Papai Noel; a taxa do Pix pesa mais em proporção |
| **R$ 14,90** | Metade do concorrente; ainda impulso | — |
| **R$ 19,90** | Margem melhor; ainda bem abaixo do concorrente | Menos agressivo; exige landing convincente |
| Preço de lançamento + preço "cheio" riscado | Urgência de temporada | Precisa ser verdadeiro (CDC: preço "de/por" real) |

### 5.4 Provedor de Pix ✔ **Decidido em 20/12: Mercado Pago** (D-002; a abertura da conta é o item mais lento e fica com o dono)
| Provedor | Prós | Contras |
|---|---|---|
| **Mercado Pago** | Conhecido do público; abertura rápida, inclusive pessoa física; API de Pix e webhook maduros | Suporte instável em disputas; possíveis retenções de saldo em conta nova |
| **Stripe** | Melhor API e documentação; painel excelente; cartão no mesmo lugar depois | Disponibilidade do Pix e exigências para a conta brasileira precisam ser confirmadas; aprovação pode pedir CNPJ |
| **Asaas** | Focado em PMEs brasileiras; Pix simples; boa API | Marca menos conhecida pelo comprador (não aparece muito para ele) |
| **Efí (ex-Gerencianet)** | Especialista em Pix; taxas tradicionalmente competitivas | API exige certificado mTLS (um pouco mais de configuração) |
| **Pagar.me** | Robusto, do grupo Stone | Onboarding mais pesado para começar rápido |

Sugestão técnica: **Mercado Pago** se a prioridade for vender em 2026 (abertura mais rápida); **Stripe** ou **Asaas** se a prioridade for 2027.

### 5.5 Voz do Papai Noel (provedor de TTS e voz) *(decidir hoje; bloqueia a narração e o cache)*
| Opção | Prós | Contras |
|---|---|---|
| **ElevenLabs** (voz da biblioteca ou desenhada) | Voz mais natural e "personagem"; bom português; retorna timestamps de palavras | Custo por caractere maior; termos de uso comercial e de voz precisam ser conferidos |
| **Azure Speech** (vozes neurais pt-BR) | Barato; SSML completo com `<phoneme>` para corrigir pronúncia; estável | Vozes "de locutor", pouco Papai Noel; voz personalizada exige aprovação demorada |
| **Google Cloud TTS** | Barato; SSML; estável | Mesmo problema de caráter da voz; menos controle de estilo |
| **OpenAI TTS** (modelos com instrução de estilo) | Aceita instrução de "como falar" (caloroso, idoso, alegre); custo baixo | Menos controle fino de pronúncia; consistência entre chamadas precisa ser testada |
| **Dublador + clone de voz** | Personagem único e marcante; diferencial real | Mais caro e lento; exige contrato de cessão de voz; não cabe até 23/12 com segurança |

Sugestão técnica: fazer um **teste cego de 30 minutos** com 2–3 provedores usando a mesma frase ("Muito bem, Maria Eduarda! Você achou o presente!") e 5 nomes difíceis, e o dono escolhe de ouvido. O critério que mais pesa é **a emenda não aparecer** (risco nº 1).

### 5.6 Hospedagem *(até 22/12)*
| Opção | Prós | Contras |
|---|---|---|
| **A. VPS única** (web + worker + Postgres em Docker Compose) + storage de objetos | Custo fixo baixo e previsível; ffmpeg nativo; tudo num lugar | Alguém precisa operar o servidor (atualizações, backup); escala vertical; ponto único de falha |
| **B. Vercel (web) + Railway/Fly.io/Render (worker) + Postgres gerenciado (Neon/Supabase)** | Deploy simples; web escala sozinha; banco com backup | Mais contas e faturas; custo variável; webhooks e fila entre serviços diferentes |
| **C. Nuvem grande** (Cloud Run + Cloud SQL, ou AWS) | Escala e confiabilidade máximas | Configuração mais longa; custo e complexidade altos para o tamanho da v1 |

Storage de vídeo: **Cloudflare R2** não cobra transferência de saída (importante: cada cliente baixa e reassiste o vídeo); alternativas: Backblaze B2, AWS S3.
Sugestão técnica: **A + R2** pelo custo e pela simplicidade, ou **B** se o dono preferir não operar servidor.

### 5.7 E-mail transacional *(até 22/12)*
| Opção | Prós | Contras |
|---|---|---|
| **Resend** | API simples; bom para Next.js; plano gratuito para começar | Empresa mais nova |
| **Amazon SES** | Muito barato em volume | Sair do sandbox pede aprovação (pode levar um dia) |
| **Postmark** | Excelente entregabilidade transacional | Pago desde o início |
| **Brevo** | Também serve para marketing depois | Painel mais pesado |

### 5.8 Decisões de produto que afetam a produção dos assets *(decidir hoje)*
| Decisão | Opções | Observação |
|---|---|---|
| Formato | 16:9 (TV/tablet) × 9:16 (celular/compartilhar) | Precisa ser definido **antes** de gerar as cenas no Seedance e no Veo. Sugestão: 16:9 1080p |
| Duração | ~4–6 min × 7–9 min (como o concorrente) | Sugestão: 4–6 min (6 cenas de ~35 s) |
| Política de reembolso | Garantia incondicional × "refazemos o vídeo" × reembolso só por defeito | Afeta CDC, confiança e custo |
| Prévia do nome antes de pagar | Sim (menos reclamação) × não (menos custo e atrito) | Sugestão: depois do Natal |
