# Nomes novos (fora do banco) com "nomes só local" (D-004)

> **✔ Decidido em 20/12/2026 (D-006): opção A**, gerar o nome novo no próprio servidor de render (Cloud Run), com a promessa "qualquer nome, em minutos" mantida.
> As demais opções e a sugestão técnica original (C) ficam abaixo como histórico. Medição, dimensionamento e implementação: `docs/DECISOES.md` (D-006), plano §5.6 e `docs/deploy.md`.

## O problema

A D-004 define que os nomes das crianças são gerados **só por modelo local** (custo zero por nome, voz clonada da narração premium). O banco de nomes comuns cobre a maior parte dos pedidos, mas sempre chega um nome que não está nele ("Thalyta", "Kalebe", "Maria Valentina"). Sem a API, alguém precisa gerar esse nome **localmente** antes de o vídeo ser montado.

**Consequência importante para o MVP:** até o banco existir, **todo nome é nome novo**. Por isso esta decisão vale **já para o lançamento**, e não só para depois do Natal.

Hoje, um pedido segue este caminho: pagamento confirmado → job na fila → worker monta o vídeo em ~10 s. O passo "nome que não está no cache" é o único que muda.

## Opções

### A. Modelo local no próprio servidor de render (self-hosted) — ✔ DECIDIDA (D-006)
O worker de produção roda o mesmo modelo local que gera o banco (mesma voz de referência, mesmo `vozHash`). Cache miss → gera ali mesmo → grava no cache → monta.

| Prós | Contras |
|---|---|
| Automático, sem ninguém de plantão | **Depende da hospedagem** (decisão do dono em aberto): o modelo precisa de mais memória (estimativa: 8 GB de RAM ou mais) e, em CPU, de alguns segundos a dezenas de segundos por frase. **Medir antes de prometer.** |
| Mantém a promessa "qualquer nome, em minutos" | Uma GPU deixa tudo rápido, mas custa caro e cobra por hora |
| Custo por nome continua zero; o custo vira servidor | Mais uma peça para operar (instalação do modelo e dos pesos no servidor) |
| O mesmo código do banco (`TTSLocal`) atende os dois | |

### B. Fila de geração local no Mac do dono
O pedido com nome novo fica em **"aguardando voz"**. Um processo no Mac (worker em modo "só voz") pega esses pedidos, gera o nome com o modelo local, envia para o storage/cache e devolve o pedido à fila de render.

| Prós | Contras |
|---|---|
| Custo zero de verdade, sem servidor mais forte | **O Mac precisa estar ligado, online e com o processo rodando**, inclusive na madrugada de 24/12 |
| Apple Silicon roda o modelo bem mais rápido que um servidor barato em CPU | A entrega deixa de ser "em minutos" quando o Mac está desligado |
| O dono ouve e controla o que entra no banco | O Mac precisa de acesso de escrita ao banco/storage de produção (credencial fora do servidor) ou de um endpoint próprio para isso |
| Cada nome novo enriquece o banco para sempre | Operação manual em plena temporada |

### C. Híbrido: B com transparência antes de pagar
Igual a B, mas o formulário **consulta o banco antes do pagamento**:
- nome no banco → "pronto em minutos";
- nome fora do banco → "seu nome é especial: o Papai Noel vai gravá-lo pessoalmente, e o vídeo chega em até _N_ horas".

| Prós | Contras |
|---|---|
| Expectativa honesta; ninguém paga achando que recebe em 5 min | Parte dos clientes desiste diante de um prazo maior |
| Custo zero; dá tempo de ouvir o nome antes de entregar | Continua dependendo do Mac nos horários de pico |
| Pode virar diferencial ("gravado especialmente") | O prazo _N_ é promessa e precisa ser cumprido |

### D. Só nomes do banco
O formulário aceita apenas nomes que já estão no banco.

| Prós | Contras |
|---|---|
| Zero operação; entrega sempre em minutos | **Quebra a promessa central** do brief (o nome da criança) para quem tem nome menos comum; gera reclamação e reembolso |

### E. Fallback genérico ("meu ajudante")
Se o nome não estiver no banco, o vídeo sai com a frase genérica do slot.

| Prós | Contras |
|---|---|
| Já existe no código (o `fallback` de cada slot) | O cliente pagou pelo nome. Só serve como **último recurso**, com aviso claro e oferta de reembolso ou reenvio quando o nome ficar pronto |

## Sugestão técnica original (histórico; o dono escolheu A)

1. **No MVP (23/12, volume baixo): C**, com o banco **pré-aquecido no Mac antes do lançamento**, com os nomes mais comuns do ranking. O D-003 previa isso para depois do MVP; com "nomes só local", vale antecipar o que der, já que o mesmo comando (`cache:pre-aquecer`) serve. Quanto mais nomes no banco, menos pedidos esperam o Mac.
2. **Em paralelo, medir A:** quanto tempo o modelo leva por frase numa máquina do porte da hospedagem escolhida. Se ficar em poucos segundos, A vira o alvo da temporada 2027: automático e sem plantão.
3. **E** só como rede de segurança operacional: pedido parado além do prazo → aviso ao dono pelo painel → decisão caso a caso.

## O que já está pronto no código para qualquer opção

- O cache é procurado **antes** de gerar e aceita só a voz mestre ou vozes declaradas compatíveis (uma voz por vídeo, D-003).
- O provedor `local` (`apps/worker/src/tts/provedores/local.ts`) gera em lote e com voz de referência. É o mesmo nas opções A, B e C.
- `cache:pre-aquecer` gera o banco a partir de uma lista e informa o que gerou, o que recusou e o que falhou.

**Com a opção A (D-006), entrou nesta rodada:**
- imagem do worker com Python, o modelo e os pesos (`infra/worker.Dockerfile`);
- processo do modelo carregado uma vez por instância e reaproveitado;
- trava por frase no Postgres, para que dois pedidos com o mesmo nome novo gerem uma vez só;
- referência da voz baixada do Storage, com o mesmo `vozHash` do banco.

Não foram feitos (eram só de B/C): status "aguardando voz", modo "só voz" e consulta do banco no formulário.

## Se algo atrasar (escada de alternativas, decisão do dono)

| Situação | Alternativa | Vendável? |
|---|---|---|
| Tudo no prazo | Narração premium (Magnific/ElevenLabs) + nomes clonados localmente | Sim (alvo) |
| Clonagem local reprovada no teste de emenda | **Narração inteira e nomes no mesmo modelo local**: uma voz só, sem emenda entre vozes. Qualidade da narração abaixo da premium, custo zero | Sim, com qualidade menor (o dono ouve e decide) |
| Clonagem reprovada e o dono prefere a voz premium | Exceção à D-004: nomes também via Magnific/ElevenLabs, gastando créditos por nome | Sim, mas reabre a decisão de custo (só o dono) |
| Narração premium atrasada | O desenvolvimento e os testes seguem com o master provisório (`roteiro-dev`) | **Não**: barras coloridas e tons, só para teste |
