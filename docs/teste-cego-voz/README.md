# Teste cego de voz do Papai Noel (plano §5.5)

**Objetivo:** o dono escolher, **de ouvido e sem saber qual é qual**, o provedor e a voz de TTS do Papai Noel. A escolha destrava a narração mestre, o cache de nomes (E2) e a montagem do master v1 (E3).
**Prazo sugerido:** manhã de 21/12 (ponto de controle das 12h no plano).
**Estado:** tudo pronto. **A geração das amostras aguarda as chaves e a aprovação de custo do dono.** Nada foi gerado em provedor real.

## O que é comparado

| Candidato | O que testa | Configuração padrão (ajustável no `.env`) |
|---|---|---|
| **ElevenLabs** | Voz mais "personagem" | Modelo `eleven_multilingual_v2`; a **voz** é escolhida pelo dono na biblioteca de vozes (buscar algo como "old man", "warm", "grandfather", "Santa") → `TTS_ELEVENLABS_VOZ_ID` |
| **Azure Speech** | Barato e com controle fino de pronúncia (SSML) | `pt-BR-AntonioNeural`, fala 8% mais lenta e 8% mais grave (`TTS_AZURE_VOZ`, `TTS_AZURE_RATE`, `TTS_AZURE_PITCH`) |
| **OpenAI TTS** | Voz guiada por instrução de estilo ("senhor idoso, caloroso, alegre") | `gpt-4o-mini-tts`, voz `onyx` (`TTS_OPENAI_MODELO`, `TTS_OPENAI_VOZ`) |

Os três adaptadores (`apps/worker/src/tts/provedores/`) já seguem a interface do worker: **o vencedor vira o TTS de produção sem retrabalho**.

## O que cada voz grava (`frases.json`)

19 amostras por voz, **970 caracteres por voz** (cerca de 2.900 nos três provedores):

1. **Trecho de narração**: para julgar o personagem (calor, idade, alegria).
2. **Frase padrão com 15 nomes difíceis**: *"Muito bem, {nome}! Você achou o presente!"* com Maria Eduarda, Kauê, Thalyta, Ýago, Heitor, Ícaro, João Pedro, Enzo Gabriel, Maitê, Davi Lucca, Ayla, Gael, Benício, Anthony e Isis (compostos, acentos, grafias com y/th/h, nomes curtos e um nome inglês comum no Brasil).
3. **3 emendas**: um trecho de narração e a frase "Muito bem, {nome}!" são gerados **separadamente** e colados pelo **mesmo processo do vídeo real** (corte de silêncio, loudnorm, pausa de 0,25 s). Isso testa o risco nº 1: dá para perceber que o nome foi colado?

Todas as amostras saem com o **mesmo volume** (−16 LUFS), para que a voz mais alta não ganhe por isso.

## Custo

Menos de mil caracteres por voz: centavos de dólar, ou zero dentro do crédito ou plano gratuito inicial de cada provedor. **Confirmar o preço atual no painel de cada um antes de rodar.** Nenhuma chamada é feita sem a flag `--confirmo-custo`.

## Passo a passo

1. **Dono:** criar (ou usar) as contas nos provedores que quiser testar e colocar as chaves no `.env` da raiz. Nunca colar chaves no chat nem no git:
   ```
   TTS_ELEVENLABS_API_KEY=...
   TTS_ELEVENLABS_VOZ_ID=...
   TTS_AZURE_KEY=...
   TTS_AZURE_REGIAO=brazilsouth
   TTS_OPENAI_API_KEY=...
   ```
2. Conferir o plano, sem custo:
   ```bash
   pnpm --filter @noel/worker teste-voz
   ```
3. Com a aprovação do custo, gerar (os provedores podem ser só os que tiverem chave):
   ```bash
   pnpm --filter @noel/worker teste-voz --provedores elevenlabs,azure,openai --confirmo-custo
   ```
4. Abrir `.render/teste-cego-voz/<data>/index.html` **no celular ou com fone**, ouvir as vozes A, B e C item por item e preencher a `ficha-de-avaliacao.md`.
5. Só depois abrir `gabarito-so-abrir-depois/gabarito.json` e registrar a escolha em `docs/DECISOES.md`.

Para comparar duas vozes do mesmo provedor (ex.: duas vozes da ElevenLabs), rode o passo 3 duas vezes, trocando `TTS_ELEVENLABS_VOZ_ID`.

Ensaio sem custo do próprio script (tom no lugar da voz): `pnpm --filter @noel/worker teste-voz --provedores falso --confirmo-custo`.

## Como decidir

- **Eliminatório:** emenda perceptível nas 3 amostras de emenda, ou mais de 2 nomes pronunciados errado sem correção fácil.
- **Peso maior:** emenda e pronúncia (são o produto). Depois, "cara de Papai Noel". Custo só desempata.
- Pronúncia errada de 1 ou 2 nomes **não elimina**: o painel terá correção de pronúncia, e o Azure aceita fonética via SSML.
