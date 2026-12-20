# Registro de decisões — Noel Express (nome provisório)

Decisões do dono do projeto, em ordem cronológica. Cada entrada diz o que foi decidido, quando, com qual critério e o que fica em aberto. Uma decisão só muda com uma nova entrada aqui, nunca editando a antiga.

---

## D-001 — Faseamento: Opção A, vender no Natal de 2026

- **Data:** 20/12/2026
- **Decisão:** Opção A do `docs/plano-de-trabalho.md` (§5.1): colocar o **mínimo vendável (MVS) no ar até 23/12/2026** e vender neste Natal. Não é beta fechado nem adiamento para 2027.
- **Condição:** o go-live (etapa E8) só acontece com **aprovação expressa do dono**, como o plano já prevê.
- **Consequências:**
  - A E1 começa imediatamente; o cronograma do plano passa a ser o caminho oficial.
  - Caminho crítico (fora do código): **conta de pagamento aprovada**, **assets finais** (Seedance, Veo/Flow, stock, trilha) e **narração gravada** na voz escolhida.
  - O código é preparado para que cada um desses itens, ao chegar, seja só "ligar": credenciais no `.env`, arquivos no storage e manifesto do roteiro preenchido.

## D-002 — Provedor de pagamento principal: Mercado Pago

- **Data:** 20/12/2026
- **Critério do dono:** "o melhor e o mais fácil que tiver", ou seja, **abertura de conta mais rápida + integração mais simples + Pix com webhook confiável**. O dono citou o **PagSeguro (PagBank)** como exemplo e delegou a escolha a esse critério.
- **Decisão:** **Mercado Pago** é o provedor principal da v1, conforme a sugestão técnica do plano para vender em 2026: abertura rápida (inclusive pessoa física), API de Pix e webhook maduros.
- **Regra para revisão:** se, durante a implementação, aparecer no PagBank/PagSeguro uma **vantagem objetiva e documentada** de velocidade de abertura ou de integração, a comparação é registrada abaixo. Sem fato novo, o caminho **não muda** e o cronograma **não é bloqueado**.
- **Quem faz o quê:** a abertura da conta é o item mais lento do cronograma e será feita **pessoalmente pelo dono**. O código já fica pronto (adaptador, webhook e tela de pagamento) para funcionar assim que as credenciais forem colocadas no `.env`.

### Comparação Mercado Pago × PagBank (registro da implementação)

Ver a seção "Comparação com o PagBank" em `docs/pagamento-mercado-pago.md`. Resumo: até aqui, **nenhum fato novo** que justifique trocar o caminho.

## D-003 — Banco de áudios de nomes: inicial local (pós-MVP) + API sob demanda

- **Data:** 20/12/2026
- **Ordem:** primeiro o MVP funcionando de ponta a ponta. O banco inicial de nomes vem **depois do MVP** e **não bloqueia nenhuma etapa atual**.
- **Banco inicial (pré-aquecimento):** com a solução de pé, o dono roda o Claude Code **no Mac dele** para gerar em lote os áudios dos nomes brasileiros mais comuns (meninos e meninas) com um **modelo de TTS local** (custo zero por nome), populando o cache (`tts_cache`, origem `pre_aquecido`).
- **Nomes novos (fora do banco):** gerados **sob demanda pela API**. ElevenLabs é o candidato principal, ou outra solução equivalente que vença o teste cego. O fluxo do pedido não muda: se o nome está no cache, usa o banco; se não está, chama a API, grava no cache e segue. **→ Substituído pela D-004 (nomes só com modelo local).**
- **Ponto de atenção (risco nº 1, a emenda aparecer):** a voz local e a voz da API precisam conviver no mesmo vídeo sem que a criança nem os pais percebam troca de voz. Por isso:
  1. o teste cego (§5.5) ganha um **candidato local**, nas mesmas condições, e um **teste de emenda mista** (narração da voz da API + nome gerado pela voz local);
  2. o lote do banco inicial é um **script reproduzível** (lista de nomes em texto → áudios no cache, com a chave normalizada de `packages/core`), com relatório de quantos nomes entraram e custo zero;
  3. a lista de nomes tem estrutura e fonte sugerida prontas; a geração em si é pós-MVP.
- **Como entrou no desenho:** ver "Estratégia de vozes do cache" em `docs/teste-cego-voz/README.md` e a regra "uma voz por vídeo" em `docs/ENTENDIMENTO.md`, §6.

## D-004 — Divisão da voz por função: narração premium (Magnific/ElevenLabs) e nomes só locais

- **Data:** 20/12/2026. Refina a D-003 e vale a partir de agora.

### 1. Narração da história inteira = Magnific com modelos ElevenLabs (ativo fixo, premium)
- A narração completa do Papai Noel (a caça aos presentes, cerca de 5 min) é gerada **via Magnific**, com o modelo ElevenLabs que se sair melhor no teste (Eleven v3 ou o mais recente disponível ali).
- **Justificativa econômica:** a narração é gerada **uma única vez** e reutilizada em todos os pedidos. O custo em créditos se dilui por venda e não cresce com o número de pedidos. E é nela que a expressividade mais importa: risada, pausa, emoção, voz de Papai Noel.
- **Custo:** o dono já assina o Magnific. Usar os créditos existentes, **sem assinatura nova** e **sem conta ElevenLabs separada** para a narração.
- **Quem gera:** o dono ou a equipe dele, **fora desta sessão**, na conta Magnific dele. A sessão de desenvolvimento não gera a narração nem gasta créditos. Ela entrega o roteiro segmentado, os critérios de voz, as instruções de geração e entrega (`docs/narracao-magnific.md`) e o pipeline que **recebe** os arquivos e monta o master.

### 2. Nomes das crianças = somente modelo local (custo zero)
- O banco de nomes (pós-MVP, gerado com Claude Code no Mac do dono a partir da lista dos nomes mais comuns) usa **só TTS local**.
- **Substitui a API como rota principal para nomes** (D-003, item "nomes novos").
- ~~**Ponto aberto: nomes novos, fora do banco.**~~ **Encerrado pela D-006 (20/12): opção A**, nome novo gerado no próprio worker de produção. Opções e histórico em `docs/nomes-novos.md`.

### 3. A emenda é o risco central: o modelo local clona ESTA voz
- O modelo local de nomes deve **clonar a mesma voz de Papai Noel da narração**, usando trechos da narração pronta como **áudio de referência** (clonagem local por referência). A recomendação de modelo, com justificativa e licença, está em `scripts/tts-local/README.md`.
- **Mesmo tratamento de áudio nos nomes e na narração:** a mesma cadeia de voz (filtros, EQ e ambiente) aplicada aos dois e o mesmo alvo de loudness. O "salto" de cerca de 20 dB visto no desenvolvimento vinha do stem provisório. Ele já é barrado pela conferência do master (narração a ±2 LU do alvo das frases) e agora também pela cadeia comum. O slot fica posicionado onde a trilha de fundo continua tocando e ajuda a mascarar o corte.
- **Teste cego redefinido (`docs/teste-cego-voz/README.md`):** a pergunta deixa de ser "voz local × voz da API". Passa a ser: **o nome gerado localmente, encaixado na narração real do Magnific, passa sem o ouvinte perceber o corte?** O teste mistura trechos com emenda e trechos de controle, gravados inteiros no Magnific; quem ouve não sabe qual é qual nem onde estaria o corte.

### Faseamento
- A Opção A (D-001) continua valendo, e esta decisão **não bloqueia o MVP**.
- Se a narração premium ou a clonagem local atrasarem, o desenvolvimento e os testes seguem com o master provisório (`roteiro-dev`).
- O master provisório **não é vendável**: são cenas coloridas com tons no lugar da voz. Para vender sem a narração premium, a escada de alternativas está em `docs/nomes-novos.md` (seção "Se algo atrasar") e é decisão do dono.

### Como entrou no desenho (20/12)
| Peça | Onde | Estado |
|---|---|---|
| Roteiro da narração segmentado (29 falas, pausas, janelas dos slots, falas de referência) | `assets/roteiro-v1/narracao.json` | Rascunho: o dono aprova o texto |
| Instruções e critérios de geração no Magnific | `docs/narracao-magnific.md` | Pronto; nada foi gerado |
| Lista do que gerar, montagem da narração mestre e da referência, tempos dos slots no roteiro | `narracao:montar` (`--lista`, `--gravar-roteiro`, `--simular`) | Ensaiado com tons |
| Mesmo tratamento de áudio em narração e nomes | `audio.cadeiaVoz` + `filtroVoz` (`apps/worker/src/render/voz.ts`) | Em uso no render |
| Clonagem local por referência | `scripts/tts-local/` (Chatterbox Multilingual) + provedor `local` | Protocolo ensaiado com motor simulado; modelo real só no Mac |
| Teste cego de emenda (clone × premium encaixado × tomada contínua) | `teste-emenda` + `docs/teste-cego-voz/README.md` | Ensaiado com tons; página testada no celular |
| Banco de nomes local | `cache:pre-aquecer`, `nomes:ibge`, `assets/nomes/` | Ensaiado com motor simulado e Postgres |
| Uma voz por vídeo | `audio.vozMestre` = identificador da voz premium; a voz clonada entra em `audio.vozesCompativeis` **só depois** de aprovada no teste de emenda; em produção, `TTS_PROVEDOR=local` | O worker recusa uma voz não declarada |

## D-005 — Hospedagem e contas: Vercel (site) + Supabase (contas, dados e arquivos) + Cloud Run (worker por evento)

- **Data:** 20/12/2026. Fecha a pendência "Hospedagem" (plano §5.6).

### 1. Site = Vercel
- O site Next.js (mobile-first) roda na Vercel, com deploy a partir do GitHub, domínio próprio e preview por branch.
- **Checkout e webhook do Mercado Pago rodam no site.** O webhook confirma o pagamento e cria o job na fila; o site não renderiza nada.

### 2. Contas, dados e arquivos = Supabase
- **Auth:** login do cliente por **código de 6 dígitos enviado ao e-mail (OTP)**, sem senha. É o desenho já aprovado do "meus vídeos". A tabela própria de códigos do esqueleto (`codigos_acesso`) sai: o Supabase Auth guarda e valida o código.
- **Postgres:** clientes, pedidos, pagamentos e a **fila de renderização**. A fila no Postgres continua sendo a fonte da verdade (status + idempotência).
- **Storage:** bucket **privado** para os MP4 finais e os assets (master, narração, áudios de nomes). O cliente só vê o próprio vídeo, por **link assinado e temporário** emitido pelo servidor depois de conferir o dono do pedido.
- **RLS ligado em todas as tabelas.** O Supabase expõe o schema `public` pela API; sem RLS, os dados ficariam abertos.
- **Região:** São Paulo (sa-east-1), se disponível na criação do projeto.
- **A validar na implementação** (a documentação do Supabase não pôde ser lida desta sessão; divergências ficam registradas em `docs/deploy.md`):
  - ~~o código de 6 dígitos sai do modelo de e-mail com `{{ .Token }}` no lugar do link~~ **conferido** no código do `@supabase/auth-js` 2.120.1 (20/12). **Divergência registrada:** por padrão o Supabase manda *link*, não código; o código depende de editar os modelos "Magic Link" e "Confirm signup" (`docs/deploy.md`, passo 1.4). Tamanho do código (6) e validade: conferir no painel;
  - o e-mail padrão do Supabase é só para teste: produção exige **SMTP próprio**, o que torna obrigatória a escolha do provedor de e-mail (plano §5.7);
  - validade e limite de envios do código.

### 3. Worker de render = Google Cloud Run, por evento e pago por uso
- **Mesmo container** Docker com ffmpeg do monorepo (`infra/worker.Dockerfile`). Ganha um modo HTTP para o Cloud Run, sem reescrever a lógica do render.
- **Escala a zero** (mínimo 0 instâncias): o pedido pago acorda o worker, que renderiza e desliga.
- **Gatilho principal:** o site chama o serviço do Cloud Run logo depois de confirmar o pagamento (`POST /processar`, com token secreto). Escolhido em vez do Database Webhook do Supabase porque:
  - fica no mesmo código que confirma o pagamento (uma peça a menos);
  - funciona igual no desenvolvimento local;
  - não depende de extensão do banco.
- **Rede de segurança:** o Cloud Scheduler chama `POST /varrer` a cada 2 minutos. A varredura processa qualquer job pendente ou travado e expira Pix vencidos. Pedido concluído nunca renderiza duas vezes, porque o job é pego com `FOR UPDATE SKIP LOCKED` e só os não concluídos entram.
- **Configuração** (revista pela D-006 com o modelo de nomes medido em CPU; números no plano §5.6):
  - concorrência 1 por instância;
  - ~~2 vCPU e 4 GiB~~ → **4 vCPU e 12 GiB**: o modelo real chega a 6,9 GB de RAM ao carregar, e o disco do Cloud Run também fica na memória (master, áudios e o MP4 final). Nome novo da criança em ~41 s de geração com o modelo real (contra ~75 s com 2 vCPU; 8 vCPU economizariam poucos segundos pelo dobro do preço);
  - tempo-limite de 15 min;
  - máximo de 3 instâncias (teto de custo);
  - região `southamerica-east1`.
- **Master em cache na instância quente:** o master e os stems são baixados do Storage na primeira vez e reaproveitados enquanto a instância estiver viva. Por pedido, só o áudio do nome é baixado e o MP4 final é enviado.
- **Custo por vídeo** (estimativa e premissas no plano §5.6): ~US$ 0,032 com nome do banco e ~US$ 0,040 a 0,047 com nome novo (D-006). O item dominante continua sendo a **saída de dados** do MP4 do Google para o Supabase (~US$ 0,028).

### Rejeitado
- **API do Claude como worker:** API de modelo de linguagem não é hospedagem de computação. Não executa ffmpeg, não escuta fila e não guarda arquivos.

### Itens do dono no caminho crítico (a sessão não executa nenhum deles)
| Item | Por quê |
|---|---|
| **Deixar saudável a conta de faturamento do Google Cloud** antes de o Cloud Run virar produção | Houve avisos de pagamento pendente ou inválido do Google Cloud em 12/12 e 15/12/2026. Com faturamento suspenso, o worker não sobe. **A sessão não acessa faturamento** |
| **Abrir a conta do Mercado Pago** (D-002) | Credenciais de teste e de produção |
| Criar os projetos Supabase, Vercel e Google Cloud e configurar os segredos, quando aprovar | Passo a passo em `docs/deploy.md`. Nenhuma conta é criada nem conectada pela sessão |
| Aprovar o plano pago de cada serviço, se necessário | Gasto é decisão do dono (ver custos no plano §5.6) |

## D-006 — Nomes novos fora do banco: Opção A, gerar no próprio servidor de render
- **Data:** 20/12/2026. Encerra o ponto aberto da D-004 ("nomes novos, fora do banco"). A recomendação técnica anterior era C (fila no Mac com prazo diferenciado); **o dono escolheu A**.

### A decisão
1. **Nome fora do banco (cache miss) é gerado no próprio worker de produção** (Google Cloud Run, D-005), com o **mesmo modelo local da D-004** (Chatterbox Multilingual), a **mesma voz de referência** da narração e o **mesmo `vozHash`** do pipeline do banco.
2. Depois de gerado, o áudio **entra no cache/Storage** e o pedido segue para a montagem normal. **Cada nome é gerado uma única vez** e reaproveitado para sempre (no banco de dados e no Storage, como os nomes pré-aquecidos).
3. **A promessa ao cliente continua: qualquer nome, em minutos.** Sem fila no Mac do dono e sem prazo diferenciado na vitrine.

### Como entra no desenho
- **Mesmo código para o banco e para a produção:** o provedor `TTSLocal` e o script `scripts/tts-local/tts_local.py`. No worker, o processo do modelo fica **carregado e reaproveitado** enquanto a instância estiver quente.
- **Mesmo tratamento de áudio:** o cache guarda o áudio bruto padronizado (WAV 48 kHz mono). A cadeia de voz, a EQ, o ambiente e o loudness são aplicados **na montagem**, igualmente para nomes do banco e nomes novos (`filtroVoz`).
- **Concorrência:** dois pedidos simultâneos com o mesmo nome novo geram o áudio **uma vez só**, por uma trava no Postgres (*advisory lock*) por frase. Quem chega depois espera e usa o que ficou no cache. Uma nova tentativa da fila também encontra o nome já gerado.
- **Pesos do modelo:** **embutidos na imagem** do worker (~3,2 GB; imagem ~6,5 GB). Nada é baixado do Hugging Face com cliente esperando, e a versão do modelo fica congelada (a mesma do banco de nomes). Carregar na instância leva ~40 s (medido com os pesos reais), uma vez por instância. Revisão fixada: `5bb1f6ee` (a mesma deve gerar o banco de nomes). Baixar no cold start foi descartado: tempo parecido, mais uma dependência externa e, vindo do Supabase, ~3 GB de saída paga a cada instância nova.
- **Dimensionamento medido** (plano §5.6, com os pesos reais): **4 vCPU e 12 GiB**. Nome novo da criança (3 frases) em ~41 s de geração; entrega do pedido em ~1 a 3 min. **A promessa "em minutos" se sustenta.** Ponto de atenção: vazão de ~2 pedidos com nome novo por minuto com o teto de 3 instâncias.
- **Falha de geração:** a política de emergência **não foi decidida**. Hoje o pedido volta à fila e, depois de 3 tentativas, fica em "erro" para revisão. A proposta está em `docs/PROPOSTAS.md`, para decisão do dono. *(Decidida depois, na D-007.)*

---

## D-007 — Falha na geração do nome: escada de emergência (P-001)
- **Data:** 20/12/2026. O dono **adotou a escada proposta** em `docs/PROPOSTAS.md` (P-001). Fecha o ponto de falha deixado em aberto pela D-006.

### A decisão
1. **Novas tentativas automáticas:** 3 tentativas em ~3 min (30 s, depois 2 min), como já era.
2. **Aviso imediato ao dono** quando um pedido entra em "erro", com o pedido e o motivo (sem nome de criança nem e-mail no log).
3. **Prazo de resgate manual: 2 horas** a partir da entrada em "erro". Nesse prazo, o dono ou a equipe pode renderizar de novo depois de corrigir a causa, ou gerar o nome no Mac (mesmo modelo, mesma voz), enviar ao bucket e renderizar de novo.
4. **Último recurso, passado o prazo: vídeo com a saudação genérica** (opção E, sem o nome), **sempre com aviso ao cliente** e com a escolha dele:
   - **reenvio gratuito** com o nome assim que ficar pronto; ou
   - **reembolso integral** pelo Mercado Pago.
5. **Nome longo demais para o slot passa a ser tratado como falha** (passos 2 a 4). Acaba a entrega silenciosa sem o nome.

### Leituras da sessão (o dono pode trocar)
A proposta deixava alguns pontos com sugestão. Ao adotá-la, a sessão registrou assim:
- **Prazo de 2 h:** o valor sugerido. Fica numa variável (`RESGATE_PRAZO_MIN=120`).
- **Vídeo genérico automático depois do prazo**, como diz o passo 4 da escada. Com `RESGATE_PRAZO_MIN=0`, ele nunca sai sozinho e passa a ser só manual. **Confirmado pelo dono em 20/12: automático depois de 2 h.**
- **O vídeo genérico não usa nenhum nome**, nem o da criança nem o de quem presenteia: só frases genéricas do roteiro, que estão no banco de áudios. Assim o último recurso não depende do modelo que falhou.
- **Texto do aviso ao cliente:** o rascunho da P-001 fica como provisório. A versão final depende da marca e da voz (pendentes).
- **Reembolso:** integral, feito pelo dono no painel do Mercado Pago até existir o painel do Noel Express (E7). Reembolso pela API fica para quando o dono pedir.

### Como entra no desenho
- Os avisos (ao dono e ao cliente) vão para uma **fila de avisos no banco** e saem no log do worker. O envio por e-mail liga nessa fila quando o provedor de e-mail for decidido (plano §5.7).
- Enquanto o painel (E7) não existe, o dono acompanha e age pela linha de comando do worker (`pedidos:erro`, `pedidos:resgatar`, `pedidos:generico`), descrita em `docs/PROPOSTAS.md`.
- Em "meus vídeos", o pedido entregue com a saudação genérica mostra o aviso e os dois botões (reenvio ou reembolso). A escolha fica registrada e gera aviso ao dono.

---

## Pendentes de decisão do dono

| Decisão | Prazo sugerido | Onde estão as opções | O que trava |
|---|---|---|---|
| **Voz do Papai Noel no Magnific** (escolha final; aprovada no teste cego) | **21/12, manhã** | `docs/narracao-magnific.md` (critérios e parâmetros) | Narração mestre (E3) e a referência da clonagem local |
| ~~Nomes novos fora do banco~~ | — | **Decidido na D-006 (opção A)** | — |
| ~~Comportamento quando a geração do nome falha no servidor~~ | — | **Decidido na D-007 (escada da P-001)** | — |
| Texto final do aviso de vídeo genérico (D-007) | Junto com marca e voz | `docs/PROPOSTAS.md`, P-001 | E-mail e tela do vídeo genérico |
| Clonagem local aprovada no teste cego de emenda? | Depois da narração pronta | `docs/teste-cego-voz/README.md` | Banco de nomes e nomes novos |
| Termos de uso: usar a narração gerada no Magnific/ElevenLabs como referência de clonagem local | Antes de gerar o banco | `docs/narracao-magnific.md`, seção "Termos e direitos" | Banco de nomes (risco jurídico) |
| **Preço de lançamento** | 22/12 | Plano §5.3 | Valor da cobrança Pix e texto da landing |
| **Marca e domínio** | 22/12 | Plano §5.2 | Landing, e-mails, DNS do e-mail, cadastro no Mercado Pago (nome que aparece no extrato do comprador) |
| ~~Hospedagem~~ | — | **Decidida na D-005** | — |
| **E-mail transacional** (agora também o SMTP do login por código, D-005) | 22/12 | Plano §5.7 | Login no "meus vídeos" e entrega do link (E6) em produção |
| Plano pago do Supabase (Free × Pro) e teto de gasto no GCP | Antes do go-live | Plano §5.6 | Saída de dados dos vídeos para os clientes; alerta de orçamento |
| Formato (16:9 ou 9:16) e duração | **Hoje** | Plano §5.8 | Geração das cenas no Seedance e no Veo |
| Política de reembolso | 22/12 | Plano §5.8 | Páginas legais (E8) |
