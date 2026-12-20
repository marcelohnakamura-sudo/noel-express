# Plano de trabalho — Noel Express (nome provisório)

Data: 20/12/2026 (domingo). Natal: sexta, 25/12. Base: `docs/brief-produto.md` (fonte da verdade) e `docs/ENTENDIMENTO.md` (pipeline e riscos).

> **Atualização de 20/12/2026 — decisões do dono (`docs/DECISOES.md`):** **Opção A** (D-001): mínimo vendável no ar até **23/12/2026**, com go-live só após aprovação expressa. **Mercado Pago** (D-002) é o provedor de pagamento principal. Este plano segue a Opção A como caminho oficial. **Hospedagem decidida na D-005** (Vercel + Supabase + Cloud Run; §1 e §5.6). **Nomes novos decididos na D-006:** gerados no próprio worker (opção A), com dimensionamento medido no §5.6.

> **Processo de trabalho com colaboradores (20/12/2026):** regras de branch, frentes e segredos em `docs/COLABORACAO.md` (resumo no `CLAUDE.md`). A proteção da `main` e os convites são ações do dono, guiadas pelo checklist do guia.

---

## 1. Arquitetura (atualizada pela D-005: Vercel + Supabase + Cloud Run)

```
 Celular do comprador
        │
        ▼
┌───────────────────────────┐   webhook (Pix)    ┌──────────────────┐
│ VERCEL · apps/web (Next)  │◄───────────────────│  Mercado Pago    │
│ landing · formulário · Pix│──── cria cobrança ►│                  │
│ entrar (código) · meus    │                    └──────────────────┘
│ vídeos · /painel · API    │
└────┬──────────────┬───────┘
     │ SQL (pooler) │ ① POST /processar (token) logo após confirmar o pagamento
     │              ▼
     │   ┌───────────────────────────────┐   ② POST /varrer a cada 2 min
     │   │ CLOUD RUN · apps/worker       │◄── Cloud Scheduler (rede de segurança)
     │   │ escala a zero · concorrência 1│
     │   │ pega job (SKIP LOCKED) → TTS  │
     │   │ (cache) → ffmpeg → sobe MP4   │
     │   └───────┬───────────────┬───────┘
     ▼           │ SQL (pooler)  │ baixa master (1×/instância) e nome; sobe MP4
┌─────────────────────────────────────────────────────────────┐
│ SUPABASE (sa-east-1)                                        │
│ Auth: código de 6 dígitos por e-mail (OTP)                  │
│ Postgres: clientes · pedidos · jobs_render (fila = verdade) │
│          · tts_cache · eventos_pagamento   — RLS em tudo    │
│ Storage privado: roteiros/ · tts-cache/ · pedidos/ (MP4)    │
│ → cliente assiste por link assinado e temporário            │
└─────────────────────────────────────────────────────────────┘
```

### Stack sugerida (técnica — o dono pode vetar)

| Camada | Escolha | Por quê |
|---|---|---|
| Linguagem | **TypeScript** em tudo (web, worker, pacotes) | Um só idioma; tipos compartilhados entre o pedido na web e o job no worker |
| Web | **Next.js (App Router) + Tailwind CSS** | Landing, área do cliente, painel interno e API num único app; Tailwind é mobile-first por padrão (classes sem prefixo = celular) |
| Banco | **Postgres** | Pedidos, clientes, cache de TTS e a própria fila |
| Hospedagem (D-005) | **Vercel** (site) · **Supabase** (Auth, Postgres, Storage; sa-east-1) · **Cloud Run** (worker; southamerica-east1) | Decisão do dono em 20/12; detalhes e custos em §5.6 |
| Fila | **Tabela no Postgres** (`jobs_render`) com `FOR UPDATE SKIP LOCKED`; em produção o worker é **acordado por HTTP** (site + varredura do Cloud Scheduler); `LISTEN/NOTIFY` fica só para o modo "sempre ligado" do desenvolvimento | Sem Redis nem serviço extra; transacional com o pedido; a fila é a fonte da verdade |
| Worker | **Node 22 + ffmpeg** em contêiner Docker, com dois modos: HTTP para o Cloud Run (`servidor-http.ts`) e laço contínuo para o desenvolvimento (`index.ts`) | Mesmo código de render nos dois; escala a zero em produção |
| Storage | Adaptador com dois provedores: **disco** (desenvolvimento) e **Supabase Storage** (produção, bucket privado) | Código igual nos dois; sem conta em nada no desenvolvimento |
| Acesso a dados | SQL direto com o cliente `postgres` + migrações em SQL puro | Poucas tabelas; sem camada de ORM para aprender ou depurar no prazo |
| Pix, TTS e e-mail | **Adaptadores** (interface única + implementação "falsa" para desenvolvimento) | As decisões do dono não bloqueiam o código; trocar de provedor = trocar um arquivo |
| Login do cliente | **Supabase Auth: código de 6 dígitos por e-mail (OTP)** + link do e-mail do pedido | Sem senha; o e-mail do comprador já é a identidade; o código é guardado e validado pelo Supabase |
| Painel interno | Rota `/painel` no mesmo app, protegida por senha (v1) | Zero infraestrutura extra |

### Modelo de dados inicial (resumo)

- `clientes` (id, email, criado_em)
- `pedidos` (id, cliente_id, nome_crianca, nome_crianca_chave, presenteador?, roteiro_versao, status, valor_centavos, pix_txid, pago_em, video_caminho, erro_motivo, criado_em, atualizado_em)
  - status: `aguardando_pagamento` → `pago` → `na_fila` → `renderizando` → `pronto` | `erro`; `expirado` se o Pix não for pago
- `jobs_render` (id, pedido_id, tentativas, proxima_tentativa_em, travado_por, travado_em, ultimo_erro)
- `tts_cache` (chave, voz_hash, roteiro_versao, slot_id, texto, pronuncia, caminho, status `gerado|revisado|rejeitado`, origem `pre_aquecido|sob_demanda`)
- `pronuncias` (nome_chave, grafia_fonetica) — correções feitas no painel
- ~~`codigos_acesso`~~: removida (D-005). O código de acesso é do Supabase Auth (`auth.users`); o vínculo com os pedidos é o **e-mail**.
- **RLS ligado em todas as tabelas** (migração `0004`). O servidor acessa com a conexão do banco e sempre filtra pelo e-mail da sessão; a única leitura permitida a um cliente logado são os próprios pedidos.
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
7. Nomes **só com modelo local** (D-004), na voz clonada da narração premium. Cada nome gerado entra no cache. Nome fora do banco é **gerado no próprio worker** (D-006, opção A), uma vez só, e entra no cache. Pré-aquecer no Mac os nomes mais comuns continua útil: pedido com nome do banco sai ~1 min mais rápido e custa menos.
8. Termos de uso, política de privacidade (LGPD, dado de criança) e política de reembolso publicadas.

**Fica para depois do Natal:** login por código (se não couber), prévia do nome antes de pagar, nome na tela, versão vertical, cache de ~5.000 nomes revisado, analytics de funil, cupons, testes A/B de preço, observabilidade completa, testes de carga, e tudo o que o brief já põe fora da v1 (fotos, irmãos, ligação, edições, idiomas).

### Cronograma oficial — Opção A (D-001)

**Caminho crítico** (fora do código, nesta ordem de risco): **1. conta do Mercado Pago aprovada** (o dono abre pessoalmente) → **2. voz escolhida e narração premium gerada no Magnific** (E3a) → **3. clonagem local aprovada no teste cego de emenda** (E2) → **4. assets finais** (Seedance, Veo/Flow, stock, trilha) e master v1 montado.

| Dia | Código (esta sessão) | Fora do código (dono / criação) |
|---|---|---|
| **Dom 20/12** | E0 esqueleto ✔ · E1 pipeline local com assets provisórios · **E5 adiantada** (adaptador Mercado Pago simulado, webhook idempotente, fila, tela de pagamento) · teste cego de voz preparado | ✔ Opção A e Mercado Pago decididos · **abrir a conta no Mercado Pago** e criar a aplicação (credenciais de teste e de produção) · decidir formato 16:9 ou 9:16 · liberar as chaves de TTS para o teste cego (com aprovação de custo) |
| **Seg 21/12** | `narracao:montar` com o que chegar do Magnific · clonagem local (E2) e `teste-emenda` · E4 web (landing + formulário) · ligar credenciais de **teste** do Mercado Pago | **Escolher a voz no Magnific** (manhã, `docs/narracao-magnific.md`) · aprovar o texto da narração · **gerar a narração** por segmento · rodar a clonagem e o teste de emenda no Mac · ~~decidir o caminho dos nomes novos~~ (D-006) · gerar cenas Seedance/Veo · escolher stock e trilha com licença |
| **Ter 22/12** | E6 entrega (página do vídeo, e-mail, meus vídeos) · E7 painel · E3 montar o master v1 com os assets que chegarem | Decidir preço, marca/domínio, hospedagem e e-mail · conta Mercado Pago aprovada para produção |
| **Qua 23/12** | E8 go-live (**só com aprovação expressa**) · webhook de produção apontado para a URL pública | Teste de compra real de baixo valor · aprovar o go-live · vendas ligadas até meio-dia |
| **Qui 24/12 – Sex 25/12** | E9 operação: monitorar fila e erros, reprocessar, suporte | Divulgação (decisão do dono) |

**Pontos de controle** (a sessão reporta o estado ao dono; o que fazer diante de um atraso continua sendo decisão dele):

| Quando | Pergunta | Se a resposta for "não" |
|---|---|---|
| 21/12, 12h | Voz escolhida no Magnific? Conta do Mercado Pago aberta (mesmo que em análise)? | Cada hora de atraso aqui empurra narração, clonagem e testes de pagamento |
| 21/12, 20h | Narração premium entregue? Clonagem local rodou no Mac? Credenciais de teste do Mercado Pago no `.env`? | Seguir com o master provisório e o pagamento simulado; levar ao dono a escada de alternativas (`docs/nomes-novos.md`) |
| 22/12, 12h | Teste cego de emenda aprovado? | Alternativa da escada, decisão do dono: narração e nomes no mesmo modelo local, ou exceção de nomes via Magnific |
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
- **Pronto quando:** o CLI gera um MP4 válido (H.264 + AAC, `faststart`) em menos de 30 s para um vídeo de 5 min; clipe longo cai no fallback (desde a D-007: clipe longo vira falha e entra na escada de resgate); testes da normalização passam (nomes compostos, acentos, bloqueios).

### E2 — Nomes com clonagem local por referência + cache *(21–22/12; depende da narração premium, D-004)*
- **Modelo:** TTS local que clona a voz a partir de um **áudio de referência** extraído da própria narração premium. Recomendação e justificativa em `scripts/tts-local/README.md` (Chatterbox Multilingual como principal; Kokoro com conversor de timbre como plano B).
- **Entrada:** os segmentos de referência da narração (`narracao:montar --referencia`) e a lista de nomes. **Saída:** frases-slot no cache, com o `vozHash` da voz clonada (modelo + hash da referência).
- **Quem roda:** o dono, no Mac (custo zero), para o banco. Nomes **fora do banco** são gerados no próprio worker do Cloud Run (D-006), com o mesmo `TTSLocal`, a mesma referência e o mesmo `vozHash`.
- **Nome novo no servidor (D-006):** processo do modelo carregado uma vez por instância; trava no Postgres para gerar cada frase uma vez só; falha sem gravar nada no cache, e a fila tenta de novo. O comportamento de emergência quando a geração falha está em `docs/PROPOSTAS.md` (P-001), **para decisão do dono**.
- **Mesma versão do modelo no Mac e na imagem:** a revisão dos pesos do Hugging Face usada no banco tem que ser a mesma embutida na imagem (`docs/deploy.md`, 3.3).
- **Teste cego de emenda** (`docs/teste-cego-voz/`): trechos da narração real com o nome clonado encaixado, misturados a trechos de controle gravados inteiros no Magnific. O ouvinte não sabe onde estaria o corte.
- **Mesmo tratamento de áudio:** `audio.cadeiaVoz` do roteiro é aplicada igualmente aos segmentos da narração e às frases-slot, com o mesmo alvo de loudness.
- **Regra de uma voz por vídeo:** o manifesto do roteiro declara a `vozMestre` (a voz da narração mestre) e as `vozesCompativeis` (vazio por padrão). O worker recusa renderizar com um TTS que não seja a voz mestre ou uma voz declarada compatível, e só busca no cache áudios dessas vozes. Assim, voz local e voz da API nunca se misturam por acidente: a mistura só existe se for aprovada no teste de emenda mista.
- Cache em storage + tabela; correção de pronúncia (o local aceita respelling no texto da frase).
- **Pronto quando:** o teste cego de emenda passa (taxa de acerto dos ouvintes perto do acaso, ver critério no README do teste); 20 nomes de teste (comuns, compostos, raros, com acento) **ouvidos e aprovados pelo dono**; um segundo pedido com o mesmo nome não gera de novo.

### E2b — Banco inicial de nomes, local *(PÓS-MVP; não bloqueia nenhuma etapa; D-003)*
- **Quem roda:** o dono, no Mac, via Claude Code. Custo zero por nome (modelo local, voz clonada da narração premium; D-004).
- **Quando:** previsto para depois do MVP (D-003). Com a D-006, o banco deixa de ser obrigatório para atender qualquer nome; antecipar os nomes mais comuns só reduz tempo (~1 min por pedido) e custo de processamento. Decisão do dono.
- **Entrada:** `assets/nomes/nomes-comuns.txt` (um nome por linha), montada a partir da fonte sugerida em `assets/nomes/README.md` (`pnpm --filter @noel/worker nomes:ibge` baixa o ranking público do IBGE no Mac).
- **Execução:** `pnpm --filter @noel/worker cache:pre-aquecer --lista assets/nomes/nomes-comuns.txt --provedor local`. Valida e normaliza cada nome com `@noel/core`, gera as frases de todos os slots de nome do roteiro, grava no storage e na tabela `tts_cache` (`origem = pre_aquecido`). Pode ser interrompido e retomado: pula o que já está no cache.
- **Saída:** relatório com nomes lidos, recusados (e por quê), repetidos, já em cache, gerados e falhas, caracteres e custo (zero no local).
- **Condição para valer em produção:** a voz clonada precisa ter sido **aprovada no teste cego de emenda** e declarada em `audio.vozesCompativeis` do roteiro. O script recusa (com aviso) uma voz que não seja a mestre nem compatível. Gerar o banco por API só com nova decisão do dono (a D-004 substituiu essa rota).
- **Pronto quando:** o relatório mostra os nomes no cache; um pedido com um nome da lista sai sem chamar a API (verificável no log do worker: `cache: true`); 20 nomes ouvidos por amostragem sem emenda perceptível.

### E3a — Narração premium no Magnific/ElevenLabs *(21/12; fora da sessão; D-004)*
- **Responsável:** o dono ou a equipe dele, na conta Magnific dele (créditos existentes). A sessão não gera nem gasta créditos.
- **Entrada:** o roteiro segmentado `assets/roteiro-v1/narracao.json` (texto aprovado pelo dono) e as instruções e critérios de voz em `docs/narracao-magnific.md`.
- **Passos:** escolher a voz (comparar v3 × v4 com 3 segmentos de teste) → gerar **um arquivo por segmento**, com os nomes padronizados → gerar as **frases de controle** do teste cego → baixar tudo para `assets/roteiro-v1/narracao/` (fora do git) ou para o storage.
- **Saída:** um áudio por segmento (WAV de preferência, MP3 aceito), mais as frases de controle.
- **Pronto quando:** `pnpm --filter @noel/worker narracao:montar --roteiro v1` encontra todos os segmentos, monta `narracao-mestre.wav` com as janelas dos slots e `master:conferir` passa.
- **Atenção:** abertura e fechamento são cenas com lábios (Seedance). A fala delas também sai da voz premium, e o vídeo é sincronizado **a esse áudio**. Caso contrário, o vídeo teria duas vozes de Papai Noel.

### E3 — Assets do roteiro v1 *(21–22/12; trabalho criativo em paralelo)*
- Narração premium recebida (E3a) e montada por `narracao:montar`, que posiciona os segmentos, abre as janelas dos slots, aplica a cadeia de voz comum e grava os `inicioMs`/`duracaoMaxMs` dos slots no roteiro (`--gravar-roteiro`). Clipes Seedance/Veo/stock ajustados à duração da narração; trilha; master montado.
- **Se a E3a atrasar:** o desenvolvimento e os testes seguem com o master provisório (`roteiro-dev`). Ele **não é vendável**; as alternativas vendáveis estão na escada de `docs/nomes-novos.md`.
- **Pronto quando:** `conferir-master` passa; contagem de presentes confere cena a cena (checklist no manifesto); licenças registradas em `assets/LICENCAS.md`.

### E4 — Web: landing, formulário e criação do pedido *(21–22/12)*
- Landing com demo e CTA; formulário com validação do nome igual à do worker (mesmo código de `packages/core`).
- **Pronto quando:** num celular de 375 px, o formulário é preenchido em menos de 1 minuto, sem rolagem horizontal; nome inválido mostra mensagem clara; pedido gravado como `aguardando_pagamento`; Lighthouse mobile ≥ 90 em desempenho e acessibilidade na landing.

### E5 — Pagamento Pix + fila *(adiantada em 20/12; ligar credenciais em 21–22/12)*
- Adaptador Pix do **Mercado Pago** (`packages/pagamentos`), com modo simulado para desenvolver sem conta; detalhes em `docs/pagamento-mercado-pago.md`. Adaptador Pix (cobrança com QR e copia e cola, consulta, validação do webhook); tela de pagamento com atualização automática; job criado na mesma transação que marca `pago`.
- ✔ 20/12, em modo simulado: pedido → Pix → webhook → fila → vídeo pronto em ~10 s, testado no navegador em 375 px; 10 webhooks simultâneos → 1 render. Falta ligar as credenciais de teste do Mercado Pago (depende da conta).
- **Pronto quando:** em **sandbox**, pagamento → `pronto` sem intervenção humana; webhook repetido ou fora de ordem não gera dois renders; Pix não pago expira; conciliação manual pelo painel funciona.

### E6 — Entrega: página do vídeo, e-mail e "meus vídeos" *(22/12)*
- E-mail "seu vídeo está pronto" com link para o "meus vídeos"; os e-mails da D-007 (aviso ao dono de pedido em erro, vídeo genérico ao cliente, escolha do cliente, vídeo com o nome pronto) saem da fila `avisos` do banco; **entrar por código de 6 dígitos (Supabase Auth)**; lista de vídeos do e-mail; player e botão de baixar por **link assinado do Supabase Storage** (validade curta).
- **Pronto quando:** do pagamento ao e-mail em menos de 3 minutos (com cache quente); o vídeo toca no Safari iOS e no Chrome Android; o download funciona no celular; link de outro cliente não abre.

### E7 — Painel interno *(22–23/12)*
- `/painel` com senha: pedidos por status, detalhe, "renderizar de novo", ouvir o áudio do nome, cadastrar pronúncia, marcar cache como revisado.
- **D-007 (escada de resgate):** lista "em erro" com o tempo desde o pagamento e o prazo de resgate (2 h); ações "renderizar de novo" e "entregar vídeo genérico agora"; escolha do cliente (reenvio ou reembolso) e avisos pendentes. ✔ 20/12, já no banco e na linha de comando (`pedidos:erro`, `pedidos:resgatar`, `pedidos:generico`); falta a tela.
- **Pronto quando:** um pedido em `erro` pode ser corrigido e reentregue pelo celular do operador, sem acessar o servidor.

### E8 — Go-live *(23/12; só com aprovação expressa do dono)*
- **Código pronto e testado localmente (20/12):** worker em modo HTTP (`/processar`, `/varrer`), storage Supabase com cache do master, imagem Docker, login por código, "meus vídeos" com link assinado, gatilho do site para o worker. Falta só executar a implantação.
- Executado **pelo dono**, seguindo `docs/deploy.md`: projeto Supabase (migrações, bucket, Auth com SMTP próprio), Vercel (variáveis, domínio), Cloud Run (imagem, serviço, segredos, Scheduler, alerta de orçamento); domínio; DNS de e-mail (SPF/DKIM/DMARC); Mercado Pago em produção; páginas legais.
- **Pré-requisito do dono:** faturamento do Google Cloud saudável (D-005).
- **Pronto quando:** uma compra real de baixo valor, feita pelo celular, vai do pagamento ao vídeo no e-mail em menos de 5 minutos; backup do banco configurado; o dono aprovou por escrito.

### E9 — Operação de temporada *(23–25/12)*
- **Pronto quando:** nenhum pedido pago fica mais de 15 minutos sem vídeo sem aparecer no painel; erros revisados ao menos 2× por dia.

### Depois do Natal (jan–out/2027), em ordem sugerida
1. Retrospectiva com números reais (conversão, tempo de entrega, reclamações de pronúncia).
2. Login por código, prévia do nome antes de pagar, nome na tela (cartela final).
3. Cache de ~5.000 nomes revisados (continuação da E2b, mesma ferramenta e mesma regra de voz: só local, na voz clonada aprovada no teste de emenda; D-004); ferramenta de revisão em lote no painel.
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

### 5.5 Voz do Papai Noel (provedor de TTS e voz) — ✔ provedor decidido na D-004 (narração no Magnific/ElevenLabs; nomes em modelo local). Falta a escolha final da voz no teste do Magnific
*Tabela original mantida como histórico.*
| Opção | Prós | Contras |
|---|---|---|
| **ElevenLabs** (voz da biblioteca ou desenhada) | Voz mais natural e "personagem"; bom português; retorna timestamps de palavras | Custo por caractere maior; termos de uso comercial e de voz precisam ser conferidos |
| **Azure Speech** (vozes neurais pt-BR) | Barato; SSML completo com `<phoneme>` para corrigir pronúncia; estável | Vozes "de locutor", pouco Papai Noel; voz personalizada exige aprovação demorada |
| **Google Cloud TTS** | Barato; SSML; estável | Mesmo problema de caráter da voz; menos controle de estilo |
| **OpenAI TTS** (modelos com instrução de estilo) | Aceita instrução de "como falar" (caloroso, idoso, alegre); custo baixo | Menos controle fino de pronúncia; consistência entre chamadas precisa ser testada |
| **Dublador + clone de voz** | Personagem único e marcante; diferencial real | Mais caro e lento; exige contrato de cessão de voz; não cabe até 23/12 com segurança |

Sugestão técnica: fazer um **teste cego de 30 minutos** com 2–3 provedores usando a mesma frase ("Muito bem, Maria Eduarda! Você achou o presente!") e 5 nomes difíceis, e o dono escolhe de ouvido. O critério que mais pesa é **a emenda não aparecer** (risco nº 1).

### 5.6 Hospedagem — ✔ decidida na D-005 (Vercel + Supabase + Cloud Run)

**Dimensionamento do worker com o nome novo no servidor (D-006, medido em 20/12)**

O que foi medido: o Chatterbox Multilingual 0.1.7 em CPU (`scripts/tts-local/benchmark_cpu.py`), numa VM Intel Xeon 2,1 GHz, limitando os núcleos como o Cloud Run limita as vCPUs (`taskset`).
- **Pesos aleatórios com a mesma arquitetura** (T3 de 536 M parâmetros, S3Gen de 264 M, codificador de voz de 1,4 M) e o número de tokens de fala fixado por frase. O custo de cálculo não depende do valor dos pesos.
- **Depois, com os pesos reais** (revisão `5bb1f6ee` do Hugging Face, liberado pelo dono na sessão), com frases reais e a voz embutida do modelo (a referência da narração ainda não existe). Tabela logo abaixo. O modelo real gera um pouco de silêncio no fim das frases curtas ("Ana!" saiu com 5,3 s); o corte de silêncio da montagem (`filtroVoz`) remove isso.

| Tempo por frase (s) | 1 vCPU | 2 vCPU | 4 vCPU | 8 vCPU (extrapolado) |
|---|---|---|---|---|
| "{nome}!" (~1,2 s de fala, 30 tokens) | 34,8 | 15,6 | 12,2 | ~10,5 |
| "Muito bem, {nome}!" (~2 s, 50 tokens) | — | 20,0 | 15,2 | ~13 |
| "Um presente muito especial de {presenteador}." (~3,2 s, 80 tokens) | 56,6 | 28,9 | 18,2 | ~13 |
| Pior caso (~4,8 s, 120 tokens) | — | 38,9 | 21,6 | ~13 |
| **Nome novo da criança (3 frases)** | **~120** | **~55** | **~42** | **~35** |
| Carregar o modelo na instância (1ª vez) | ~20 (import ~5 + pesos ~14) | ~20 | ~20 | ~20 |
| Preparar a referência da voz (1ª vez) | 2,5 | 1,3 | 1,2 | ~1 |
| Pico de memória do modelo | 4,5 GB | 4,7 GB | 4,7 GB | ~4,7 GB |

**Com o modelo real (pesos e frases reais), tempo por frase:**

| Frase | 2 vCPU | 4 vCPU |
|---|---|---|
| "Ana!" | 24,8 s | 13,6 s |
| "Muito bem, Maria Eduarda!" | 29,6 s | 14,5 s |
| "Feliz Natal, Thalyta!" | 20,8 s | 12,6 s |
| "Um presente muito especial de Vovó Cida." | 26,8 s | 17,1 s |
| **Nome novo da criança (3 frases)** | **~75 s** | **~41 s** |
| Carregar o modelo (1ª vez na instância) | 17 s (disco já em cache) | **40 s** (disco frio, o caso do cold start) |
| Pico de memória | **6,9 GB** | **6,9 GB** |

Com 4 vCPUs, o real bate com a estimativa (~41 s contra ~42 s). Com 2 vCPUs, o real é bem mais lento que a estimativa (~75 s contra ~55 s), porque as frases reais saem mais longas. **O pico de memória real (6,9 GB, no carregamento) é maior que o estimado (4,7 GB).**

- **Onde vai o tempo:** a maior parte é a etapa que transforma tokens em áudio (S3Gen), que tem um custo fixo de ~8 a 9 s por frase com 4 vCPUs (ela processa os ~10 s da referência junto com a frase). A etapa autoregressiva (T3) custa ~0,08 s por token com 4 vCPUs. A marca d'água é desprezível.
- **8 vCPUs não foram medidos** (a VM de teste tem 4 núcleos). O valor sai de um ajuste pela lei de Amdahl a partir de 2 e 4: o ganho de 4 para 8 fica em ~15 a 25%.
- **Memória:** o modelo real chega a **6,9 GB** no carregamento. Somados o `/tmp` (que no Cloud Run ocupa RAM: master, stems, MP4) e o Node, o pico fica em ~7,5 GB: **8 GiB cabem no limite**, sem folga. **12 GiB** dão margem por ~US$ 0,001 a mais por vídeo.

**Recomendação: 4 vCPU e 12 GiB** (antes: 2 vCPU e 4 GiB).
- Nome novo da criança em ~41 s de geração (modelo real), contra ~75 s com 2 vCPUs.
- O dobro de vCPUs (8) economiza só ~7 s por nome e dobra o preço por segundo.
- **Tempo de entrega de um pedido com nome novo** (4 vCPU):
  - instância já quente e com o modelo carregado: ~41 s de nome + ~25 s de render ≈ **1 min 10 s**;
  - instância fria: + ~40 s para carregar o modelo + o tempo de subir a imagem (~6,5 GB; **não medido**, conferir no primeiro deploy) ≈ **2 a 3 min**.
  - Nome **e** presenteador novos: + ~18 s.
- **A promessa "qualquer nome, em minutos" se sustenta com os números medidos.** Com 2 vCPUs ela também se sustenta, mas com folga menor (~2 a 3,5 min). O ponto de atenção é o **pico**: com teto de 3 instâncias e ~1,5 min por pedido com nome novo, a vazão fica em ~2 pedidos com nome novo por minuto. Acima disso, os pedidos esperam na fila. Subir o teto aumenta a vazão e o gasto máximo (**decisão do dono**).
- **Alavancas de velocidade, se precisar** (todas mudam a voz e exigem novo teste de emenda; **não aplicadas**): referência mais curta na etapa S3Gen, menos passos de difusão (hoje 10), GPU (Cloud Run com GPU não está disponível em São Paulo, a conferir).

**Custo do worker por vídeo (estimativa, com os tempos medidos)**

| Premissa | Valor |
|---|---|
| Render (nome já no banco) | ~25 s cobrados (render medido: ~9–10 s; mais baixar o áudio do nome, subir o MP4 e falar com o banco) |
| Nome novo (4 vCPU, modelo real) | + ~41 s (3 frases); + ~40 s se for o primeiro nome novo da instância (carregar o modelo) |
| Recursos recomendados | **4 vCPU, 12 GiB**, cobrança por requisição (CPU só durante a requisição) |
| Preço Tier 1 (página oficial, lida em 20/12) | US$ 0,000024 por vCPU-s · US$ 0,0000025 por GiB-s · US$ 0,40 por milhão de requisições |
| São Paulo | **Tier 2** (página oficial). O preço exato do Tier 2 não foi lido; a estimativa usa **Tier 1 × 1,4** — conferir na calculadora do GCP |
| Preço por segundo de instância (4 vCPU + 12 GiB, Tier 2 estimado) | 4 × 0,0000336 + 12 × 0,0000035 ≈ **US$ 0,000176/s** |
| Tamanho do MP4 | ~150 MB (5 min a ~4 Mbit/s; **depende do master**) |
| Saída de dados do Google para a América do Sul (Premium) | **US$ 0,19 por GiB**, sem franquia (página oficial). O MP4 sobe do Cloud Run para o Supabase: isso é saída |

| Item por vídeo | Nome no banco | Nome novo (modelo já carregado) | Nome novo (1º da instância) |
|---|---|---|---|
| Processamento (4 vCPU + 12 GiB) | 25 s → ~0,004 | 66 s → ~0,012 | 106 s → ~0,019 |
| **Saída do MP4 (0,15 GiB × 0,19)** | **~0,028** | **~0,028** | **~0,028** |
| **Total do Cloud Run** | **~US$ 0,032** (~R$ 0,20) | **~US$ 0,040** (~R$ 0,24) | **~US$ 0,047** (~R$ 0,28) |

Comparação dos tamanhos de instância (processamento de um vídeo com nome novo, primeiro da instância, sem a saída de dados): 2 vCPU/12 GiB ≈ US$ 0,015 (~140 s, entrega mais lenta); **4 vCPU/12 GiB ≈ US$ 0,019 (~106 s)**; 8 vCPU/16 GiB ≈ US$ 0,032 (~95 s, extrapolado). 4 vCPU/8 GiB custaria ~US$ 0,017, sem margem de memória. Com US$ 1 = R$ 6.

- **Armazenamento da imagem** no Artifact Registry (~6,5 GB com os pesos): ~US$ 0,10 por GB/mês (a conferir) → **~US$ 0,65/mês**, fixo.
- **Cota gratuita do Cloud Run** (por mês, página oficial): 180.000 vCPU-s, 360.000 GiB-s e 2 milhões de requisições. Com 4 vCPUs: ~100 vCPU-s por vídeo com nome do banco e ~260 a 420 vCPU-s com nome novo. Os primeiros **~400 a 1.800 vídeos do mês** ficam dentro da cota, conforme a mistura (se a cota valer para o Tier 2; conferir). **A saída de dados não tem franquia.**
- **Cold start:** cada instância nova baixa o master e os stems uma vez. Isso é entrada no Google (gratuita) e saída no Supabase. Os pesos do modelo vêm **embutidos na imagem** (sem download): o custo é o tempo de subir uma imagem de ~6,5 GB, não medido aqui.
- **Cloud Scheduler:** 3 jobs grátis por conta de faturamento; a varredura usa 1.
- **Como baixar o custo dominante:** um master menor reduz o MP4, a saída e o download do cliente. Sugestão: ~4 Mbit/s em 1080p; testar a qualidade no celular.
- **Saída de dados do Supabase** (o cliente assistindo e baixando o vídeo; o master no cold start): cada visualização consome ~1 MP4 da franquia do plano. **Os números do Supabase (franquia do Free e do Pro, preço do excedente) não puderam ser lidos desta sessão: conferir na página de preços antes do go-live.** Com volume, a franquia do plano Free acaba rápido; o plano é gasto e **decisão do dono**.
- **Controles de custo:**
  - teto de **3 instâncias** no Cloud Run (no pico, pedidos esperam na fila em vez de multiplicar instâncias);
  - **alerta de orçamento (budget alert)** no GCP, por exemplo em US$ 10, 25 e 50 por mês;
  - teto de gasto ligado no Supabase.

*Tabela de opções original (histórico):*
| Opção | Prós | Contras |
|---|---|---|
| **A. VPS única** (web + worker + Postgres em Docker Compose) + storage de objetos | Custo fixo baixo e previsível; ffmpeg nativo; tudo num lugar | Alguém precisa operar o servidor (atualizações, backup); escala vertical; ponto único de falha |
| **B. Vercel (web) + Railway/Fly.io/Render (worker) + Postgres gerenciado (Neon/Supabase)** | Deploy simples; web escala sozinha; banco com backup | Mais contas e faturas; custo variável; webhooks e fila entre serviços diferentes |
| **C. Nuvem grande** (Cloud Run + Cloud SQL, ou AWS) | Escala e confiabilidade máximas | Configuração mais longa; custo e complexidade altos para o tamanho da v1 |

Storage de vídeo: **Cloudflare R2** não cobra transferência de saída (importante: cada cliente baixa e reassiste o vídeo); alternativas: Backblaze B2, AWS S3.
Sugestão técnica: **A + R2** pelo custo e pela simplicidade, ou **B** se o dono preferir não operar servidor.

### 5.7 E-mail transacional *(até 22/12)*
> **Com a D-005, o provedor escolhido aqui também serve de SMTP do Supabase Auth** (o código de login vai por ele). O e-mail padrão do Supabase é só para teste (validar na documentação). Sem essa escolha, não há login em produção.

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
