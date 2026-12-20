# Propostas para decisão do dono

> Este arquivo traz propostas da sessão de desenvolvimento que **ainda não são decisões**. Quando o dono decidir, a decisão vai para `docs/DECISOES.md` e a proposta é marcada aqui como decidida.

## P-001 — O que fazer quando a geração do nome falha no servidor (D-006)

**Contexto.** Pela D-006, um nome fora do banco é gerado no próprio worker (Chatterbox em CPU, no Cloud Run). A promessa é "qualquer nome, em minutos". Esta proposta trata do caso raro em que a geração **falha** para um nome.

Falhas possíveis:
- o modelo não sobe (falta de memória, pesos corrompidos na imagem);
- o processo trava e passa do tempo-limite;
- o modelo produz áudio que não cabe no slot (nome muito longo);
- erro de Storage ou de banco ao gravar o áudio.

### Como o sistema se comporta HOJE (código desta rodada)

| Situação | O que acontece | O que o cliente vê |
|---|---|---|
| Falha ao gerar (erro, processo caiu, tempo-limite de 5 min por frase) | O render do pedido falha **sem gravar nada no cache**. O job volta à fila com espera crescente: **30 s, depois 2 min**. Na 3ª falha, o pedido fica com status **"erro"** e o motivo é registrado (`erro_motivo`). O processo do modelo é derrubado e sobe de novo na próxima frase | Tela "Estamos ajeitando um detalhe". Seu pagamento está confirmado e o vídeo chega no seu e-mail. Em "meus vídeos": "Em revisão" |
| Pedido em "erro" | Fica parado até alguém agir. A ação "renderizar de novo" já existe no banco (`reenfileirar`); a tela do painel (`/painel`, etapa E7) **ainda não foi feita** | Continua "Em revisão" |
| Nome gerado, mas **longo demais para o slot** (nem com 15% de aceleração) | **Já existe uma regra automática no código:** o slot usa a frase genérica do roteiro (`fallback`, por exemplo "Muito bem, meu ajudante!") e o vídeo sai sem o nome naquele ponto | O vídeo chega no prazo, **sem o nome** naquele trecho e **sem aviso** |

Dois pontos precisam da atenção do dono:
1. Hoje o pedido em "erro" **não avisa ninguém**: não há e-mail para o dono nem para o cliente (o e-mail transacional ainda depende da decisão do provedor, plano §5.7).
2. O fallback por nome longo **já é uma política em vigor** e foi herdada do esqueleto. Ela entrega o vídeo sem o nome sem avisar o cliente. Vale o dono confirmar ou trocar.

### Proposta (para decisão)

**Escada de emergência**, do menos ao mais drástico:

1. **Novas tentativas automáticas (já existe).** Três tentativas em ~3 min. Cobre falhas passageiras: instância reciclada, Storage fora por instantes.
2. **Aviso imediato ao dono** quando um pedido entra em "erro": e-mail ou notificação com nome, pedido e motivo. Depende do provedor de e-mail. Até lá, o painel mostra a lista de pedidos em erro.
3. **Prazo de resgate manual: até 2 horas** (sugestão; o número é do dono). O dono ou alguém da equipe pode:
   - "Renderizar de novo" pelo painel (E7), depois de corrigir a causa;
   - gerar o nome **no Mac** com o mesmo modelo (`cache:pre-aquecer` com uma lista de um nome só), enviar ao bucket (`storage:enviar`) e renderizar de novo. O cache é o mesmo, então o vídeo sai com a mesma voz.
4. **Último recurso: fallback genérico (opção E).** Passado o prazo de resgate, o vídeo é entregue com a frase genérica ("meu ajudante"), **sempre com aviso claro** ao cliente e com a escolha dele:
   - **reenvio gratuito** com o nome assim que ficar pronto; ou
   - **reembolso integral** pelo Mercado Pago.

   Texto sugerido para o e-mail (marca e tom são do dono): "O Papai Noel está caprichando na pronúncia do nome de {nome}. Enquanto isso, mandamos o vídeo com uma saudação especial. Assim que o nome ficar perfeito, enviamos a versão com o nome, sem custo. Se preferir, devolvemos o valor."
5. **Nome longo demais para o slot:** a proposta é **tratar como falha** (passos 2 a 4), e não entregar em silêncio sem o nome. A alternativa mais barata é manter a regra de hoje, mas avisar o cliente com o mesmo e-mail do passo 4.

**O que a sessão implementaria depois da decisão** (nada disso foi feito):
- aviso ao dono quando um pedido entra em "erro";
- lista "em erro" no painel com o tempo desde o pagamento;
- ação "entregar com saudação genérica" (manual, ou automática depois do prazo, conforme a decisão);
- e-mail ao cliente com a escolha "reenvio ou reembolso";
- reembolso pela API do Mercado Pago, se o dono quiser o reembolso pelo painel.

**Decisões do dono nesta proposta:**
- a escada acima, ou outra;
- o **prazo de resgate** (sugestão: 2 h);
- se o fallback genérico é **automático** depois do prazo ou sempre **manual**;
- o que fazer com o **nome longo demais**;
- o texto do aviso ao cliente.
