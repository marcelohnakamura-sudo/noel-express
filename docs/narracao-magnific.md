# Narração premium no Magnific (modelos ElevenLabs) — instruções de geração e entrega

> **D-004.** A narração inteira é gerada **uma vez** pelo dono ou pela equipe dele, na conta Magnific do dono, com os créditos que já existem. **Esta sessão de desenvolvimento não gera nada e não gasta créditos.** Ela entrega o roteiro segmentado, os critérios, as instruções e o pipeline que recebe os arquivos.
> **Decisões do dono:** a voz final (aprovada de ouvido), o texto final da narração e o modelo (v3 ou v4).

## 0. Acesso declarado

- Nesta sessão existe um conector do Magnific ativo, numa conta com plano pago. Ele expõe TTS com os modelos ElevenLabs `eleven_v3`, `eleven_v4` e `eleven_v4_turbo` e os parâmetros `stability`, `similarityBoost`, `useSpeakerBoost` e `speed`.
- **Ele não foi usado para gerar nada.** Só a lista de modelos e parâmetros e o guia de marcações foram consultados, sem custo.
- Se o dono preferir, uma sessão futura pode gerar a narração pelo conector, **com aprovação expressa e explícita do gasto de créditos**. Sem essa aprovação, a geração é feita à mão, no Magnific, seguindo este documento.

## 1. O que gerar

```bash
pnpm --filter @noel/worker narracao:montar --roteiro v1 --lista
```

O comando imprime e salva em `.render/narracao-v1-lista.md` a tabela com **o nome exato de cada arquivo e o texto para copiar e colar**:

| Grupo | Quantidade | Para quê |
|---|---|---|
| Falas da narração (`010-…` a `740-…`) | 29 | A narração mestre. Cada fala é um arquivo |
| `controle-frase-<trecho>-<nome>` | 18 (3 trechos × 6 nomes) | Teste cego: a frase do nome na voz premium, encaixada igual ao clone |
| `controle-continua-<trecho>-<nome>` | 18 | Teste cego: o trecho inteiro, numa tomada só, com o nome dentro |

Total aproximado: **4.600 caracteres**, mais os testes de voz do passo 2. Confira o custo em créditos no Magnific antes.

**Antes de gerar:**
- o dono aprova o texto em `assets/roteiro-v1/narracao.json`, que ainda é rascunho;
- a fala `720-fechamento-contagem` recebe o número de presentes **por extenso**, igual à `contagemFalada` do roteiro.

## 2. Escolha da voz (manhã de 21/12)

### Modelos

| Modelo | Quando | Cuidados |
|---|---|---|
| **`eleven_v3`** | Mais expressivo; marcações `[laughs]`, `[whispers]` | Até 5.000 caracteres (melhor ≤ 3.000) — irrelevante aqui, as falas são curtas. **Uma marcação por frase** (várias seguidas costumam ser ignoradas). `speed` ajustável (0,7–1,2) |
| **`eleven_v4`** | Mais recente; marcações encadeiam; pronúncia forçada com IPA entre barras (`/ˈtaɪs/`) | **`speed` é ignorado**: o ritmo vem da pontuação. Em idioma diferente do "nativo" da voz, usa sotaque nativo — direcionar com `[Brazilian Portuguese accent]` se precisar |
| `eleven_v4_turbo` | Versão rápida do v4 | Só se a qualidade empatar com o v4 |
| ~~`eleven_turbo_v2_5`~~ | **Não usar** | **Lê as marcações em voz alta** ("colchete laughs") |

As marcações do roteiro estão em inglês (`[laughs]`, `[warmly]`, `[excited]`, `[curious]`, `[whispers]`), porque é o vocabulário que os modelos reconhecem melhor. **Uma marcação não reconhecida é descartada em silêncio**: se uma risada não sair, troque a marcação ou baixe a `stability`.

### Teste rápido v3 × v4 (cerca de 12 gerações, poucos créditos)

1. Separe **2 vozes candidatas**. Prefira uma voz **criada no Voice Design** (sintética: "senhor de 70 anos, voz grave e calorosa, brasileiro, alegre, avô bondoso") a uma voz de dublador do catálogo (ver §6, Termos).
2. Para cada voz, em `eleven_v3` e em `eleven_v4`, gere 3 falas:
   - `010-abertura-oi` (risada e energia);
   - `310-caca3-renas` (neutra: é **referência da clonagem**);
   - `620-caca6-procure` (sussurro).
3. Ouça no celular e com fone, de preferência sem saber qual é qual, e escolha por estes critérios, nesta ordem:
   1. **Consistência:** as 3 falas soam como **a mesma pessoa, na mesma sala**? As falas são geradas separadamente; uma voz que muda de uma tomada para outra estraga a montagem **e** a clonagem.
   2. **Sotaque brasileiro natural** e boa dicção (os nomes das crianças vêm depois, com a mesma voz clonada).
   3. **"Cara de Papai Noel":** idade, calor, risada crível.
   4. Ausência de artefatos (chiado, "respiração metálica", cortes).
4. Anote em `assets/roteiro-v1/narracao.json`, campo `voz`, o modelo, o nome da voz e os parâmetros finais.

### Parâmetros (ponto de partida; ajuste de ouvido)

| Parâmetro | Sugestão | Por quê |
|---|---|---|
| `stability` | **0,55** (faixa 0,45–0,65) | Perto de 0,3 a voz varia mais na emoção; perto de 0,7–0,8 fica estável e plana. Como cada fala é uma geração separada, **um pouco acima do padrão (0,5)** reduz a diferença entre falas e facilita a clonagem. Se as marcações não "pegarem", baixe aos poucos |
| `similarityBoost` | **0,80** (faixa 0,75–0,85) | Fidelidade ao timbre da voz escolhida; alto demais pode realçar artefatos |
| `useSpeakerBoost` | **ligado** | Reforça a identidade da voz |
| `speed` (só v3) | **0,93** | Papai Noel fala sem pressa; no v4, o ritmo vem da pontuação ("..." dá pausa e peso) |

**Regra de ouro:** os **mesmos** modelo, voz e parâmetros em **todas** as falas e controles. Se precisar mudar um parâmetro no meio, regenere tudo.

## 3. Gerar

- **Uma geração por fala**, com o texto exatamente como está na lista (marcações incluídas).
- **Falas de referência** (`030`, `040`, `310`, `520`, `610`, marcadas como "referência da clonagem"): o texto delas não tem marcações. Elas precisam sair **limpas**: sem risada, sem sussurro, sem efeito. São elas que ensinam a voz ao modelo local.
- **Regenere** uma fala se ela tiver artefato, pronúncia errada ou **tom diferente das vizinhas**. Na dúvida, vale a tomada que combina com as outras, não a mais brilhante sozinha.
- **Lábios (abertura e fechamento):** as falas `010`, `020`, `710` e `720` vão nas cenas com o rosto do Papai Noel (Seedance). O vídeo deve ser **sincronizado a este áudio**, com uma ferramenta de lip-sync, em vez de gerar uma fala nova no próprio Seedance. Senão, o vídeo teria **duas vozes de Papai Noel**.
- **Controles do teste cego:** mesmos voz e parâmetros. A `controle-continua-…` é **uma tomada só**, com o nome dentro da frase.

## 4. Entregar

- **Formato:** o melhor que o Magnific oferecer para download. WAV se houver; **MP3 é aceito** (o pipeline converte). Não normalizar, não comprimir, não colocar música nem efeito. O pipeline faz o tratamento, igual para todos.
- **Nome do arquivo:** exatamente o da lista, mais a extensão (`030-chamado-duendes.wav`). Arquivos com outro nome são ignorados.
- **Onde:** `assets/roteiro-v1/narracao/`. Áudio **não vai para o git**: o `.gitignore` já ignora os formatos de áudio. Se a equipe entregar por outro caminho (Drive, pendrive), basta copiar para essa pasta ou passar `--pasta <pasta>`.

## 5. Montar (no repositório)

```bash
pnpm --filter @noel/worker narracao:montar --roteiro v1
```

- Lista as falas que **faltam** e para, se faltar alguma.
- Trata cada fala com a **mesma cadeia de voz das frases dos nomes** (corte de silêncio, `audio.cadeiaVoz` do roteiro, loudnorm no alvo de −16 LUFS).
- Monta `narracao-mestre.wav` com as pausas e as janelas dos slots, e grava `referencia-voz.wav` com as falas de referência, sem a cadeia, para a clonagem.
- Imprime os tempos de cada cena (para o editor ajustar as cenas à narração) e as janelas dos slots.

Depois de ouvir e aprovar:

```bash
pnpm --filter @noel/worker narracao:montar --roteiro v1 --gravar-roteiro
```

Esse comando grava no `roteiro.json` o início e a janela de cada slot. Preencha também `audio.vozMestre` do roteiro com um identificador da voz premium (ex.: `magnific-eleven_v3-<voz>`). Ensaio sem nenhum áudio real: `--simular` (tons no lugar da voz).

**Duração:** com as pausas de procura de 12 s, a estimativa é de cerca de 3,5 a 4 minutos. A alavanca são essas pausas (`"procura"` em `narracao.json`) e o tamanho do texto, que é decisão do dono.

## 6. Termos e direitos (conferir antes de vender; decisão do dono)

1. **Uso comercial do áudio gerado:** confirmar nos termos do Magnific (Freepik) e do provedor do modelo que o plano do dono permite uso comercial da narração num produto vendido.
2. **Clonar a narração no modelo local (D-004):** o modelo local aprende o timbre a partir da `referencia-voz.wav`.
   - Se a voz escolhida for de **dublador do catálogo** (voz de uma pessoa real), clonar o timbre pode ferir os termos da plataforma ou o direito de voz dessa pessoa.
   - Uma voz **criada no Voice Design** reduz muito esse risco, mas os termos sobre "usar a saída como referência de outro modelo" precisam ser lidos.
   - **A sessão não conseguiu conferir esses termos** e não dá parecer jurídico.
3. Registrar o resultado em `docs/DECISOES.md`, na linha de pendentes "Termos de uso".

## 7. Cadeia de voz comum e o "salto de 20 dB"

- O problema da narração cerca de 20 dB abaixo das frases dos nomes aconteceu com os **stems provisórios** do desenvolvimento (narração de tom sem normalização). Foi corrigido, e o `master:conferir` agora **reprova** narração fora de ±2 LU do alvo.
- Com a D-004, a garantia vai além: narração e nomes passam pelo **mesmo filtro**, a função `filtroVoz` (`apps/worker/src/render/voz.ts`), com a mesma cadeia (`audio.cadeiaVoz`) e o mesmo alvo de loudness.
- A cadeia padrão é **leve**: corte de graves abaixo de 70 Hz, compressão suave e um ambiente curto que "coloca as duas vozes na mesma sala". Quem mixa pode ajustá-la de ouvido. **Mudou a cadeia: rode `narracao:montar` de novo.** As frases dos nomes recebem a nova cadeia sozinhas no render (o cache guarda o áudio bruto).
- **Posição dos slots:** as janelas ficam onde a **trilha continua tocando**, nunca numa pausa musical. Um sino suave no stem de efeitos, ~150 ms antes do nome, ajuda a mascarar a emenda (notas nos slots de `narracao.json`).
