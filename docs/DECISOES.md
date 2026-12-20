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
- **Nomes novos (fora do banco):** gerados **sob demanda pela API**. ElevenLabs é o candidato principal, ou outra solução equivalente que vença o teste cego. O fluxo do pedido não muda: se o nome está no cache, usa o banco; se não está, chama a API, grava no cache e segue.
- **Ponto de atenção (risco nº 1, a emenda aparecer):** a voz local e a voz da API precisam conviver no mesmo vídeo sem que a criança nem os pais percebam troca de voz. Por isso:
  1. o teste cego (§5.5) ganha um **candidato local**, nas mesmas condições, e um **teste de emenda mista** (narração da voz da API + nome gerado pela voz local);
  2. o lote do banco inicial é um **script reproduzível** (lista de nomes em texto → áudios no cache, com a chave normalizada de `packages/core`), com relatório de quantos nomes entraram e custo zero;
  3. a lista de nomes tem estrutura e fonte sugerida prontas; a geração em si é pós-MVP.
- **Como entrou no desenho:** ver "Estratégia de vozes do cache" em `docs/teste-cego-voz/README.md` e a regra "uma voz por vídeo" em `docs/ENTENDIMENTO.md`, §6.

---

## Pendentes de decisão do dono

| Decisão | Prazo sugerido | Onde estão as opções | O que trava |
|---|---|---|---|
| **Voz do Papai Noel (provedor de TTS e voz)** | **21/12, manhã** | Plano §5.5 · teste cego pronto em `docs/teste-cego-voz/` (com candidato local, D-003) | Narração mestre, cache de nomes, E2 e E3 |
| Banco inicial: voz local compatível com a voz mestre? | Depois do teste cego | Resultado da "emenda mista" no teste cego (D-003) | Só o banco inicial pós-MVP (não bloqueia o MVP) |
| **Preço de lançamento** | 22/12 | Plano §5.3 | Valor da cobrança Pix e texto da landing |
| **Marca e domínio** | 22/12 | Plano §5.2 | Landing, e-mails, DNS do e-mail, cadastro no Mercado Pago (nome que aparece no extrato do comprador) |
| **Hospedagem** (e storage) | 22/12 | Plano §5.6 | Go-live (E8); URL pública do webhook do Mercado Pago |
| E-mail transacional | 22/12 | Plano §5.7 | Entrega do link (E6) em produção |
| Formato (16:9 ou 9:16) e duração | **Hoje** | Plano §5.8 | Geração das cenas no Seedance e no Veo |
| Política de reembolso | 22/12 | Plano §5.8 | Páginas legais (E8) |
