# Passo a passo de implantação (D-005): Supabase + Vercel + Cloud Run

> **Quem executa: o dono**, ou alguém com ele presente. Nada aqui foi executado pela sessão de desenvolvimento: nenhuma conta foi criada ou conectada, nenhum deploy foi feito, nada foi gasto.
> Cada passo que **pode gerar cobrança** está marcado com 💳. Cada ponto que **não pôde ser conferido na documentação oficial** está marcado com 🔎 e listado na seção 7.
> Decisão de origem: `docs/DECISOES.md`, D-005. Custos: `docs/plano-de-trabalho.md`, §5.6.

## 0. Antes de começar (itens do dono)

| Item | Por quê | Bloqueia |
|---|---|---|
| **Faturamento do Google Cloud saudável** (avisos de 12/12 e 15/12/2026 no projeto do Gemini) | O Cloud Run não sobe com a conta de faturamento suspensa ou com pendência | Passo 3 |
| **Conta do Mercado Pago** com credenciais de produção | Checkout e webhook (`docs/pagamento-mercado-pago.md`) | Go-live |
| **Provedor de e-mail** (plano §5.7) | É o SMTP do login: o código de 6 dígitos sai por ele. O e-mail padrão do Supabase é só para teste 🔎 | Login em produção |
| **Plano do Supabase** (Free ou Pro) 💳 | Limite por arquivo, franquia de tráfego e pausa por inatividade 🔎. Ver seção 7 | Passo 1 |
| **Plano da Vercel** 💳 | O plano gratuito (Hobby) é para uso pessoal, não comercial 🔎 | Passo 2 |
| **Preço, marca/domínio, voz final** | Decisões pendentes do dono | Go-live |
| ~~Nomes fora do banco~~ | **Decidido na D-006 (opção A):** o nome novo é gerado no próprio Cloud Run. Ver passo 3.6 | — |
| **Comportamento quando a geração do nome falha** (`docs/PROPOSTAS.md`, P-001) | Hoje: 3 tentativas e depois "erro" para revisão, sem aviso automático | Go-live (recomendado) |

Ferramentas no Mac: `gcloud` (Google Cloud CLI), `pnpm`, Node 22 e, se for construir a imagem no Mac, Docker.

---

## 1. Supabase (Auth, Postgres, Storage)

### 1.1 Projeto 💳
1. Criar o projeto na **região São Paulo (sa-east-1)**. Anotar a senha do banco num gerenciador de senhas (nunca no chat nem no git).
2. Em *Project Settings → API*, anotar: **Project URL**, chave **anon** (pública) e chave **service_role** (secreta) 🔎 (o Supabase pode mostrar as chaves novas "publishable" e "secret"; ver seção 7).
3. Em *Connect* (ou *Database settings*), anotar as duas strings do **pooler**:
   - **porta 5432 (modo sessão)**: migrações e worker;
   - **porta 6543 (modo transação)**: site na Vercel. O código desliga os *prepared statements* sozinho quando vê a porta 6543 (`packages/db/src/index.ts`).
   - A conexão direta (`db.<projeto>.supabase.co`) é só IPv6 🔎: não use no Cloud Run nem na Vercel.
4. Ligar o **teto de gasto** (*spend cap*), se o plano tiver 💳.

### 1.2 Migrações
No Mac, na raiz do repositório:

```bash
DATABASE_URL='postgresql://postgres.<ref>:<senha>@<host-do-pooler>:5432/postgres' pnpm --filter @noel/db migrar
```

A migração `0004_supabase_rls.sql` liga o **RLS em todas as tabelas** (a `0005_resgate.sql`, da D-007, liga também na tabela nova `avisos`), tira todo acesso do papel `anon` e deixa o papel `authenticated` ler **só o próprio cliente e os próprios pedidos** (pelo e-mail do login). Conferir no *Table Editor* que todas as tabelas aparecem com "RLS enabled".

### 1.3 Storage: bucket privado
1. *Storage → New bucket*: nome **`noel`**, **Public desligado**.
2. Limite de tamanho por arquivo: ver seção 7 (no Free, provavelmente 50 MB 🔎; o MP4 final do v1 deve ficar entre 60 e 150 MB).
3. Não criar política de acesso para o bucket: só o servidor (chave service_role) lê e grava; o cliente recebe **link assinado de 1 h**.

### 1.4 Auth: login por código de 6 dígitos
1. *Authentication → Providers → Email*: ligado. **Confirm email** pode ficar ligado (o código confirma o e-mail).
2. *Authentication → Email Templates*: nos modelos **Magic Link** e **Confirm signup**, trocar `{{ .ConfirmationURL }}` por `{{ .Token }}`. Sugestão de texto:
   > Seu código para ver o vídeo do Papai Noel: **{{ .Token }}**. Ele vale por poucos minutos. Se não foi você, ignore este e-mail.
   - **Validado no código do `@supabase/auth-js` 2.120.1:** código e link mágico são o mesmo mecanismo; só vira código se o modelo usar `{{ .Token }}`.
   - O modelo **Confirm signup** entra porque o primeiro acesso de um e-mail novo cria o usuário 🔎.
3. *Authentication → Settings* (ou *Providers → Email*): conferir **tamanho do código = 6** e **validade** (sugestão: 10 a 15 min) 🔎.
4. *Authentication → SMTP Settings*: configurar o **SMTP do provedor de e-mail escolhido** (remetente do domínio próprio, com SPF/DKIM/DMARC).
5. *Authentication → URL Configuration*: **Site URL** = domínio de produção (por exemplo, `https://<dominio>`).
6. *Rate limits*: o padrão é 1 código a cada 60 s por e-mail (conferido no código da biblioteca). Conferir o limite por hora do SMTP 🔎.

### 1.5 Ensaio do RLS (opcional, 2 minutos)
No *SQL Editor*:

```sql
select tablename, rowsecurity from pg_tables where schemaname = 'public';
```

Todas devem aparecer com `true`.

### 1.6 Subir os arquivos do roteiro e o banco de nomes
No Mac, com `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` e `STORAGE_BUCKET=noel` no `.env`:

```bash
pnpm --filter @noel/worker storage:enviar roteiros/v1 tts-cache --simular
```

```bash
pnpm --filter @noel/worker storage:enviar roteiros/v1 tts-cache
```

O comando pula o que já está no bucket com o mesmo tamanho e avisa sobre arquivos acima de 50 MB. Para o banco de nomes, o registro na tabela `tts_cache` precisa estar no **banco do Supabase**: rode o `cache:pre-aquecer` com o `DATABASE_URL` do Supabase, ou rode de novo apontando para ele (o que já existe é pulado).

---

## 2. Vercel (site)

### 2.1 Projeto 💳
1. *Add New → Project* → importar o repositório do GitHub.
2. **Root Directory:** `apps/web`. Framework: Next.js. O pnpm do monorepo é detectado pelo `pnpm-lock.yaml` da raiz 🔎.
3. **Região das funções:** São Paulo (`gru1`) 🔎, perto do Supabase e do Cloud Run.
4. Branch de produção: `main` (que só recebe PR aprovado pelo dono, `docs/COLABORACAO.md`). As outras branches viram *preview*.

### 2.2 Variáveis de ambiente (Production)

| Variável | Valor | Secreta |
|---|---|---|
| `DATABASE_URL` | string do pooler, **porta 6543** | sim |
| `AUTH_PROVEDOR` | `supabase` | não |
| `NEXT_PUBLIC_SUPABASE_URL` | Project URL | não |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | chave anon | não (é pública) |
| `SUPABASE_SERVICE_ROLE_KEY` | chave service_role | **sim** |
| `STORAGE_PROVEDOR` | `supabase` | não |
| `STORAGE_BUCKET` | `noel` | não |
| `WORKER_URL` | URL do serviço do Cloud Run (passo 3.5) | não |
| `WORKER_TOKEN` | o mesmo do Cloud Run (passo 3.4) | **sim** |
| `PIX_PROVEDOR` | `mercadopago` | não |
| `PIX_MP_ACCESS_TOKEN`, `PIX_MP_SEGREDO_WEBHOOK` | credenciais de produção do Mercado Pago | **sim** |
| `PRECO_CENTAVOS` | **decisão do dono** | não |
| `ROTEIRO_VERSAO` | `v1` | não |
| `URL_PUBLICA` | `https://<dominio>` | não |
| `PAINEL_SENHA`, `SEGREDO_SESSAO` | valores longos e aleatórios (`openssl rand -hex 32`) | sim |

No *preview*, use as credenciais **de teste** do Mercado Pago e, de preferência, um segundo projeto Supabase de ensaio.

### 2.3 Domínio
*Settings → Domains*: adicionar o domínio (decisão de marca do dono) e seguir as instruções de DNS. Depois, cadastrar a URL do webhook no Mercado Pago: `https://<dominio>/api/webhooks/pix`.

### 2.4 Observações
- As rotas que confirmam pagamento declaram `maxDuration = 60`: dão tempo ao gatilho do worker, que roda em `after()` e espera o render (~25 s). Conferir o máximo permitido pelo plano 🔎. Se a chamada for cortada, nada se perde: a varredura do passo 4 pega o pedido.
- `AUTH_PROVEDOR=falso` (o login de desenvolvimento) se recusa a rodar na Vercel.

---

## 3. Google Cloud Run (worker de render)

### 3.1 Projeto e APIs 💳
Recomendado: **um projeto só do Noel Express** (separado do projeto do Gemini), na mesma conta de faturamento. Assim o alerta de orçamento e a fatura ficam isolados.

```bash
gcloud projects create noel-express-<sufixo> --name="Noel Express"
```

```bash
gcloud config set project noel-express-<sufixo>
```

Vincular a conta de faturamento no console (*Billing → Link a billing account*) e ligar as APIs:

```bash
gcloud services enable run.googleapis.com artifactregistry.googleapis.com cloudbuild.googleapis.com secretmanager.googleapis.com cloudscheduler.googleapis.com
```

### 3.2 Repositório de imagens

```bash
gcloud artifacts repositories create noel --repository-format=docker --location=southamerica-east1
```

### 3.3 Construir e enviar a imagem
**Opção 1, no Google Cloud Build** (não precisa de Docker no Mac) 💳:

```bash
gcloud builds submit --config infra/cloudbuild.worker.yaml --substitutions _IMAGEM=southamerica-east1-docker.pkg.dev/noel-express-<sufixo>/noel/worker:v1,_REVISAO=HASH .
```

O build baixa o torch (CPU) e os pesos do modelo: leva bem mais que antes (estimativa de 15 a 30 min). O arquivo de configuração já pede até 1 h.

**Opção 2, no Mac** (Apple Silicon precisa gerar para `linux/amd64`):

```bash
gcloud auth configure-docker southamerica-east1-docker.pkg.dev
```

```bash
docker build --platform linux/amd64 --build-arg CHATTERBOX_REVISAO=HASH -f infra/worker.Dockerfile -t southamerica-east1-docker.pkg.dev/noel-express-<sufixo>/noel/worker:v1 .
```

```bash
docker push southamerica-east1-docker.pkg.dev/noel-express-<sufixo>/noel/worker:v1
```

A imagem leva Node 22, ffmpeg, o código do worker, os JSON dos roteiros e, pela D-006, **Python + torch (CPU) + Chatterbox 0.1.7 + os pesos do modelo (~3,2 GB)**. Tamanho estimado: **~6,5 GB**. Mídia, `.env`, site e docs ficam de fora (`.dockerignore`).

**Versão dos pesos (importante):** o banco de nomes gerado no Mac e a imagem precisam usar a **mesma revisão** dos pesos no Hugging Face. Caso contrário, o `vozHash` é o mesmo, mas a voz pode mudar.
1. A revisão medida nesta rodada (20/12/2026) é **`5bb1f6ee58e50c3b8d408bc82a6d3740c2db6e18`**, e é o padrão da imagem. Para usar outra, copie o hash na página do modelo `ResembleAI/chatterbox` no Hugging Face (*Files and versions* → *History*).
2. No Mac, baixe os pesos nessa revisão e use-os no banco (`TTS_LOCAL_PESOS` no `.env`):
   ```bash
   scripts/tts-local/.venv/bin/python -c "from huggingface_hub import snapshot_download as s; s('ResembleAI/chatterbox', revision='HASH', local_dir='modelos/chatterbox')"
   ```
3. Construa a imagem com a mesma revisão: `--build-arg CHATTERBOX_REVISAO=HASH` (Docker) ou `--substitutions _REVISAO=HASH` (Cloud Build).
4. Se um dia trocar a revisão, troque também `TTS_LOCAL_MODELO` (por exemplo, `chatterbox-mtl-0.1.7-r2`): o cache passa a ser de uma voz nova e os nomes são gerados de novo.

### 3.4 Segredos (Secret Manager)
Gerar o token do worker (o mesmo vai para a Vercel):

```bash
openssl rand -hex 32
```

Criar os segredos (o valor é digitado no terminal; nada vai para o histórico do git):

```bash
printf '%s' 'COLE_AQUI' | gcloud secrets create worker-token --data-file=-
```

```bash
printf '%s' 'postgresql://...:5432/postgres' | gcloud secrets create database-url --data-file=-
```

```bash
printf '%s' 'COLE_AQUI' | gcloud secrets create supabase-service-role-key --data-file=-
```

Conta de serviço própria do worker, com acesso só aos segredos:

```bash
gcloud iam service-accounts create noel-worker --display-name="Noel worker"
```

```bash
for s in worker-token database-url supabase-service-role-key; do gcloud secrets add-iam-policy-binding $s --member=serviceAccount:noel-worker@noel-express-<sufixo>.iam.gserviceaccount.com --role=roles/secretmanager.secretAccessor; done
```

### 3.5 Criar o serviço 💳

```bash
gcloud run deploy noel-worker \
  --image southamerica-east1-docker.pkg.dev/noel-express-<sufixo>/noel/worker:v1 \
  --region southamerica-east1 \
  --service-account noel-worker@noel-express-<sufixo>.iam.gserviceaccount.com \
  --concurrency 1 --cpu 4 --memory 12Gi --timeout 900 \
  --min-instances 0 --max-instances 3 \
  --execution-environment gen2 \
  --allow-unauthenticated \
  --set-env-vars STORAGE_PROVEDOR=supabase,STORAGE_BUCKET=noel,ROTEIRO_VERSAO=v1,SUPABASE_URL=https://<ref>.supabase.co,TTS_LOCAL_REFERENCIA_STORAGE=roteiros/v1/audio/referencia-voz.wav,TTS_LOCAL_THREADS=4 \
  --set-secrets WORKER_TOKEN=worker-token:latest,DATABASE_URL=database-url:latest,SUPABASE_SERVICE_ROLE_KEY=supabase-service-role-key:latest
```

Por que cada opção:
- **`--concurrency 1`**: um pedido por instância (o modelo de nomes e o ffmpeg usam todas as vCPUs).
- **`--cpu 4 --memory 12Gi`** (D-006, medido com os pesos reais; plano §5.6): o modelo de nomes chega a 6,9 GB de RAM ao carregar, e o `/tmp` do Cloud Run também ocupa RAM (master, stems, MP4). Com 4 GiB a instância morre no primeiro nome novo; 8 GiB cabem sem folga. Com 4 vCPUs, o nome novo da criança sai em ~41 s; com 2, em ~75 s.
- **`TTS_LOCAL_THREADS=4`**: igual ao número de vCPUs. Sem isso, o torch pode enxergar os núcleos da máquina física e disputar CPU com ele mesmo.
- **`--timeout 900`** (15 min): o worker para de pegar jobs aos 12 min; a trava da fila é de 20 min.
- **`--min-instances 0`**: escala a zero, sem custo parado. **`--max-instances 3`** é o **teto de gasto real**: no máximo 3 renders simultâneos.
- **Não** usar `--no-cpu-throttling` (CPU sempre ligada): a cobrança passaria a ser por instância ligada.
- **`--allow-unauthenticated` + `WORKER_TOKEN`**: a porta é pública, mas `/processar` e `/varrer` exigem `Authorization: Bearer <token>` (comparação em tempo constante); `/saude` não faz nada. A alternativa (IAM do Google, sem acesso público) exigiria guardar uma chave de conta de serviço na Vercel; fica como melhoria futura.

Conferir:

```bash
curl -s https://<url-do-servico>/saude
```

```bash
curl -s -X POST -H "Authorization: Bearer $WORKER_TOKEN" https://<url-do-servico>/varrer
```

A resposta da varredura mostra `processados`, `prontos`, `erros`, `motivoParada` e `genericos` (vídeos genéricos agendados pela D-007).

### 3.6 Voz dos nomes no Cloud Run (D-006)
- **Nome do banco** (pré-aquecido no Mac e enviado no passo 1.6): sai direto do cache, sem rodar o modelo.
- **Nome novo:** gerado ali mesmo, com o Chatterbox embutido na imagem, a **mesma referência** do banco (`TTS_LOCAL_REFERENCIA_STORAGE`, baixada do bucket) e o **mesmo `vozHash`**. Depois de gerado, o áudio vai para o bucket e para a tabela `tts_cache` (`origem = sob_demanda`) e serve para sempre.
- O modelo carrega no **primeiro nome novo** de cada instância (~40 s, medido) e fica carregado enquanto ela estiver viva. Dois pedidos simultâneos com o mesmo nome novo geram o áudio uma vez só (trava no Postgres, por isso o worker usa a porta **5432** do pooler).
- **Conferir no primeiro deploy** (o log mostra `render:pronto` com os slots `cache: false`):
  - tempo do primeiro pedido com nome novo numa instância fria;
  - memória máxima da instância (*Metrics* do serviço), que deve ficar abaixo de 12 GiB (pico medido do modelo: 6,9 GB).
- **Se a geração falhar (D-007):** o pedido tenta 3 vezes (nome longo demais vai direto) e vai para "erro", com aviso ao dono (log `aviso:dono_pedido_erro` e fila `avisos`). O dono tem **2 h** para resgatar (`pnpm --filter @noel/worker pedidos:erro` e `pedidos:resgatar <id>`, com o `DATABASE_URL` de produção). Passado o prazo, a varredura entrega o **vídeo genérico** e o cliente escolhe em "meus vídeos" entre o reenvio com o nome e o reembolso (feito no painel do Mercado Pago). O prazo é `RESGATE_PRAZO_MIN` (padrão 120; `0` = genérico só manual). Detalhes em `docs/PROPOSTAS.md`, P-001, "Como ficou".
- **Enquanto não houver e-mail transacional**, os avisos ficam na fila `avisos` e no log. Para saber de um pedido em erro sem olhar o log, rode `pedidos:erro` ao menos 2× por dia (E9).
- A trava contra voz de teste continua: o worker se recusa a subir com `TTS_PROVEDOR=falso` em produção (`WORKER_PERMITIR_TTS_FALSO=1` só em ensaio). A imagem já vem com `TTS_PROVEDOR=local`.

---

## 4. Cloud Scheduler (varredura a cada 2 min) 💳 (3 jobs grátis por conta de faturamento)

```bash
gcloud scheduler jobs create http noel-varrer \
  --location southamerica-east1 \
  --schedule "*/2 * * * *" --time-zone "America/Sao_Paulo" \
  --uri https://<url-do-servico>/varrer --http-method POST \
  --headers "Authorization=Bearer <WORKER_TOKEN>" \
  --attempt-deadline 900s
```

A varredura expira Pix vencidos e processa o que ficou parado (gatilho perdido, falha, nova tentativa agendada). Com a fila vazia, cada chamada dura milissegundos. O token fica visível na configuração do job para quem administra o projeto.

---

## 5. Alerta de orçamento (Google Cloud)
*Billing → Budgets & alerts → Create budget*: escopo = o projeto do Noel Express; valor mensal (sugestão: US$ 50); alertas em **US$ 10, 25 e 50** por e-mail. O alerta **avisa, não bloqueia**: o bloqueio real é o `--max-instances 3`.

---

## 6. Ensaio antes do go-live (com o dono presente)
1. Preview na Vercel com Mercado Pago **de teste** e Supabase de ensaio.
2. Pedido com um nome do banco → pagar no ambiente de teste → conferir o log do Cloud Run (`render:pronto`) → entrar em "meus vídeos" pelo código → assistir e baixar no celular.
3. Derrubar o gatilho (tirar `WORKER_URL` do preview) e conferir que a varredura entrega em até ~2 min.
4. Conferir o custo do dia seguinte no faturamento (deve ser de centavos).
5. Go-live: **só com aprovação expressa do dono.**

---

## 7. Divergências e pontos a validar 🔎

A documentação on-line do Supabase, da Vercel e do Cloud Run não pôde ser lida pela sessão de desenvolvimento (rede bloqueada). O que foi conferido no código das bibliotecas instaladas está marcado "conferido".

| Ponto | O que o código assume | Situação |
|---|---|---|
| Código por e-mail | `signInWithOtp` envia; `verifyOtp({ email, token, type: "email" })` confere; o e-mail só traz código se o modelo usar `{{ .Token }}`; usuário criado no primeiro acesso; 1 envio a cada 60 s | **Conferido** no `@supabase/auth-js` 2.120.1. **Divergência com o desenho:** o Supabase manda *link* por padrão; o código de 6 dígitos depende de editar os modelos (passo 1.4) |
| Tamanho do código | 6 dígitos (a tela aceita de 6 a 10, caso o projeto esteja configurado diferente) | A conferir no painel |
| Modelo do primeiro acesso | E-mail novo pode receber o modelo **Confirm signup** em vez do **Magic Link** | A conferir; por isso os dois modelos levam `{{ .Token }}` |
| SMTP padrão | Só para teste, com limite baixo por hora | A conferir; produção usa o SMTP do provedor escolhido |
| Pooler | 6543 = transação (sem *prepared statements*); 5432 = sessão; conexão direta só IPv6 | A conferir no painel *Connect* |
| Chaves de API | `anon` e `service_role` (JWT). Projetos novos podem mostrar `sb_publishable_…` e `sb_secret_…` | A conferir; se só houver as novas, testar o worker com a *secret key* no lugar da service_role |
| Storage REST | `POST /object/{bucket}/{caminho}` (upload, `x-upsert`), `GET /object/authenticated/…`, `POST /object/list/{bucket}`, `POST /object/sign/…` | Testado contra servidor falso; conferir no primeiro `storage:enviar` |
| Limite por arquivo | Free provavelmente 50 MB; os stems WAV do v1 têm ~38 MB e o MP4 final deve ter de 60 a 150 MB | A conferir; se o Free não servir, Pro ou bitrate menor no master (decisão do dono) |
| Franquia de tráfego e preços do Supabase | Cada visualização consome ~1 MP4 | A conferir na página de preços |
| Vercel Hobby | Uso não comercial; `maxDuration` limitado | A conferir; venda exige plano pago, provavelmente |
| Região da Vercel | `gru1` = São Paulo | A conferir |
| `after()` na Vercel | Roda até o `maxDuration` da rota (conferido na documentação do Next 16.5 que vem com o pacote) | **Conferido** |
| Cloud Run em São Paulo | Tier 2 (preço exato não lido; estimativa = Tier 1 × 1,4) | A conferir na calculadora |
| Tempos do modelo de nomes | Medidos com pesos aleatórios **e com os pesos reais** (revisão `5bb1f6ee`), numa VM Xeon de 4 núcleos (plano §5.6). Ainda sem a referência da narração (usada a voz embutida do modelo) | **Conferido** em CPU equivalente; conferir no primeiro nome novo em produção (log `render:pronto`) |
| Subida de uma imagem de ~6,5 GB no Cloud Run | Alguns segundos a dezenas de segundos no cold start | **Não medido**; conferir no primeiro deploy |
| 8 vCPUs | ~15 a 25% mais rápido que 4 (extrapolado; a máquina de teste tem 4 núcleos) | A conferir, se o dono quiser |
| Cliente desconecta no meio do render | O gatilho espera até 55 s; se a Vercel cortar antes, o Cloud Run pode reduzir a CPU da instância até a próxima requisição | A conferir; a varredura cobre, e a trava de 20 min devolve o job à fila |
