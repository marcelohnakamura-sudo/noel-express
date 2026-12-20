# Teste cego de voz do Papai Noel (redefinido pela D-004)

**Pergunta do teste:** o nome gerado **localmente** (voz clonada), encaixado na **narração real** do Magnific/ElevenLabs, passa sem o ouvinte perceber o corte?

**Decisão do dono:** a voz premium (escolhida no Magnific, `docs/narracao-magnific.md`, §2) e a aprovação final do resultado deste teste.

**Estado:** ferramentas prontas e ensaiadas com tons no lugar da voz. **Falta o áudio real:** a narração premium (gerada pelo dono ou pela equipe, fora da sessão) e o modelo local instalado no Mac.

## As três etapas

| Etapa | O que decide | Quem | Como |
|---|---|---|---|
| 1. Voz premium | Qual voz e modelo (v3 × v4) do ElevenLabs no Magnific | Dono, de ouvido | `docs/narracao-magnific.md`, §2 |
| 2. Pronúncia dos nomes clonados | Se o clone local fala bem os nomes difíceis | Dono | `teste-voz` com o candidato local + `ficha-de-avaliacao.md` |
| 3. **Emenda (o teste cego)** | Se o nome clonado, encaixado, passa despercebido | 5 ou mais ouvintes que **não sabem** do teste | `teste-emenda` + apuração |

## Etapa 3 em detalhe: o teste cego de emenda

### O que o ouvinte escuta

Cada amostra é um **trecho curto da narração real** (fala antes → nome → fala depois), em um de três tipos, sem saber qual:

| Tipo | Como é feito | Serve para |
|---|---|---|
| **clone** | Nome gerado pelo **modelo local** (voz clonada), encaixado **exatamente como no vídeo** (mesma cadeia de voz, loudness, janela, fades) | O que está sendo testado |
| **premium** | Nome gerado **no Magnific**, na mesma voz premium, encaixado do mesmo jeito | Isola a voz: se o clone e o premium empatam, a voz clonada não denuncia nada |
| **contínua** | O trecho inteiro **numa tomada só** no Magnific, sem montagem | Mede o "ruído de fundo": quanto o ouvinte acha corte onde não há |

Cada combinação trecho × nome aparece em **um** tipo só, e os tipos se distribuem igualmente entre os trechos (chamado, meio, despedida). Com 3 trechos e 6 nomes, são **18 amostras**, cerca de 3 minutos de escuta. Se a trilha final já estiver no storage, ela entra por baixo, no mesmo nível do vídeo.

### Passo a passo

1. **Magnific** (dono ou equipe): gerar as falas da narração **e os controles** (`controle-frase-…` e `controle-continua-…`) seguindo `docs/narracao-magnific.md`. A lista sai de:
   ```bash
   pnpm --filter @noel/worker narracao:montar --roteiro v1 --lista
   ```
2. **Montar a narração**, o que também gera a referência da clonagem:
   ```bash
   pnpm --filter @noel/worker narracao:montar --roteiro v1
   ```
3. **Mac:** instalar o modelo local (`scripts/tts-local/README.md`) e apontar `TTS_LOCAL_REFERENCIA` para a `referencia-voz.wav` gerada no passo 2.
4. **Gerar as amostras** (custo zero):
   ```bash
   pnpm --filter @noel/worker teste-emenda --roteiro v1
   ```
5. **Ouvintes:** enviar a pasta `.render/teste-emenda/<data>/` (sem a subpasta `gabarito-so-abrir-depois`). Cada ouvinte:
   - abre `index.html` no celular, **com fone**;
   - responde "ouviu algum corte, colagem ou troca de voz?" em cada amostra;
   - toca em "Baixar minhas respostas".

   **Não contar** ao ouvinte que existe uma voz clonada nem onde fica o nome. Pedir só um apelido, sem dado pessoal.
6. **Apurar:** juntar os `respostas-*.json` na pasta do teste e rodar:
   ```bash
   pnpm --filter @noel/worker teste-emenda --apurar .render/teste-emenda/<data>
   ```
7. **Se passar e o dono aprovar:** declarar o `vozHash` do clone (o comando imprime) em `audio.vozesCompativeis` do `roteiro.json`. Sem isso, o worker se recusa a usar a voz clonada (uma voz por vídeo).

Ensaio completo sem nenhum áudio real, com tons: `narracao:montar --simular` e depois `teste-emenda --simular --tts falso`.

### Critérios sugeridos (o dono pode ajustar)

| Critério | Valor | Se falhar, o problema é… |
|---|---|---|
| Ouvintes | **5 ou mais** | Amostra pequena demais para concluir |
| Clone × premium encaixado | clone percebido **no máximo 10 pontos** acima do premium | **A voz clonada** (sotaque, timbre, ritmo): ajustar referência e parâmetros (`scripts/tts-local/README.md`) ou ir para o plano B |
| Teto do clone | clone percebido em **no máximo 30%** das respostas | Emenda perceptível demais para vender |
| Premium encaixado × contínua | premium percebido **no máximo 10 pontos** acima da contínua | **A montagem** (pausas, janelas, fades, trilha), não a voz: ajustar a cadeia ou as pausas e montar de novo |

São números de bom senso para uma decisão rápida, não estatística rigorosa: com 5 a 8 ouvintes, uma diferença de poucos pontos é ruído. **Ouça também as amostras em que o clone foi percebido**: o motivo costuma ficar óbvio.

### Se não passar

Escada de alternativas em `docs/nomes-novos.md` (decisão do dono):
1. narração e nomes no mesmo modelo local (uma voz só, sem emenda entre vozes);
2. exceção à D-004 para gerar os nomes também no Magnific (reabre o custo).

## Etapa 2: pronúncia dos nomes clonados

```bash
pnpm --filter @noel/worker teste-voz --provedores local --confirmo-custo
```

O candidato local tem custo zero; a flag só confirma a execução. O comando gera "Muito bem, {nome}! Você achou o presente!" com os 15 nomes de `frases.json`, na voz clonada (com `TTS_LOCAL_REFERENCIA` definido). Preencha a seção de pronúncia da `ficha-de-avaliacao.md`.

Até 2 nomes errados **não eliminam**: o painel terá correção de pronúncia por grafia. Mais que isso indica sotaque ou referência ruins.

## Histórico: o teste cego entre provedores (antes da D-004)

A primeira versão comparava ElevenLabs, Azure e OpenAI por API, mais um candidato local. Com a D-004 (narração premium no Magnific e nomes só locais), **essa comparação deixou de ser o caminho**. O comando `teste-voz` continua no repositório, útil para a etapa 2 e para comparar duas configurações do modelo local entre si. Os adaptadores de API ficam só como referência.
