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
- **Ponto aberto: nomes novos, fora do banco.** Proposta da sessão, com prós e contras, em `docs/nomes-novos.md`. **A decisão final é do dono.**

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

---

## Pendentes de decisão do dono

| Decisão | Prazo sugerido | Onde estão as opções | O que trava |
|---|---|---|---|
| **Voz do Papai Noel no Magnific** (escolha final; aprovada no teste cego) | **21/12, manhã** | `docs/narracao-magnific.md` (critérios e parâmetros) | Narração mestre (E3) e a referência da clonagem local |
| **Nomes novos fora do banco** (D-004, ponto aberto) | **21/12** | `docs/nomes-novos.md` | Como o MVP atende qualquer nome sem API |
| Clonagem local aprovada no teste cego de emenda? | Depois da narração pronta | `docs/teste-cego-voz/README.md` | Banco de nomes e nomes novos |
| Termos de uso: usar a narração gerada no Magnific/ElevenLabs como referência de clonagem local | Antes de gerar o banco | `docs/narracao-magnific.md`, seção "Termos e direitos" | Banco de nomes (risco jurídico) |
| **Preço de lançamento** | 22/12 | Plano §5.3 | Valor da cobrança Pix e texto da landing |
| **Marca e domínio** | 22/12 | Plano §5.2 | Landing, e-mails, DNS do e-mail, cadastro no Mercado Pago (nome que aparece no extrato do comprador) |
| **Hospedagem** (e storage) | 22/12 | Plano §5.6 | Go-live (E8); URL pública do webhook do Mercado Pago |
| E-mail transacional | 22/12 | Plano §5.7 | Entrega do link (E6) em produção |
| Formato (16:9 ou 9:16) e duração | **Hoje** | Plano §5.8 | Geração das cenas no Seedance e no Veo |
| Política de reembolso | 22/12 | Plano §5.8 | Páginas legais (E8) |
