# TTS local (D-003, D-004)

Gera fala **no próprio computador**, com custo zero por nome. Pela D-004, os **nomes das crianças saem só daqui**, na **voz clonada da narração premium** (Magnific/ElevenLabs). A referência é um trecho da própria narração, gerado pelo `narracao:montar` (`referencia-voz.wav`).

## Recomendação: Chatterbox Multilingual (motor padrão)

| Critério | Chatterbox Multilingual |
|---|---|
| Clonagem por referência | **Sim, zero-shot:** basta um áudio curto da voz, sem treino. O modelo usa os **primeiros ~10 s** da referência (conferido no código do pacote) |
| Português | Sim (`language_id="pt"`, um dos 23 idiomas) |
| Licença | Pacote `chatterbox-tts` **MIT** (conferido no PyPI, versão 0.1.7). Os pesos ficam em `ResembleAI/chatterbox` no Hugging Face: **conferir no model card** que também são MIT antes de vender (o Hugging Face está bloqueado neste ambiente) |
| Controles | `exaggeration` (expressividade), `cfg_weight` (aderência ao ritmo da referência), `temperature` |
| Hardware | Roda em CUDA, **Apple Silicon (MPS)** ou CPU. No Mac é o caminho natural; em CPU de servidor é mais lento (medir: decide a opção A de `docs/nomes-novos.md`) |
| Marca d'água | Aplica marca d'água inaudível (Perth) no áudio gerado. Não muda o som, mas fica registrado |

**Por que ele:** é o único da lista que junta **clonagem por referência, português e licença comercial**. A clonagem é o que a D-004 pede: o nome precisa soar como a mesma pessoa da narração.

**Risco conhecido:** o "pt" do modelo pode puxar para o sotaque de Portugal. A referência brasileira ajuda, mas **só o teste cego de emenda decide**. Ajustes, nesta ordem:
1. referência mais limpa e neutra (falas sem risada no começo do arquivo);
2. `TTS_LOCAL_CFG` mais baixo (0,3), que segue menos o ritmo da referência e pode soar mais natural;
3. `TTS_LOCAL_EXAGERO` entre 0,4 e 0,6.

### Plano B: Kokoro + conversor de timbre
Kokoro-82M (Apache-2.0) fala **pt-BR nativo** (`pm_santa`), mas não clona. Se o Chatterbox reprovar por sotaque, a alternativa é gerar o nome no Kokoro e passar por um **conversor de timbre** com licença comercial, para aproximar da voz da narração. O candidato é o conversor do OpenVoice v2, de licença MIT (conferir antes de usar). Exige um passo a mais neste script e não está implementado. O Kokoro sozinho continua disponível (`TTS_LOCAL_MOTOR=kokoro`) para ensaios.

### Descartados

| Motor | Motivo |
|---|---|
| XTTS-v2 (Coqui) | Pesos com licença **não comercial** (Coqui Public Model License) |
| F5-TTS | Pesos públicos **não comerciais** (CC-BY-NC) |
| Fish-Speech / OpenAudio | Pesos **não comerciais** |
| Piper | Sem clonagem; vozes pt-BR com cara de "locutor" |
| `say` do macOS | Uso comercial do áudio incerto |

As licenças mudam: **confira a versão que for baixada** antes de vender. A sessão não dá parecer jurídico. Os termos de uso da **referência** (narração gerada no Magnific) estão em `docs/narracao-magnific.md`, §6.

## Instalação no Mac (uma vez)

```bash
python3 -m venv scripts/tts-local/.venv && scripts/tts-local/.venv/bin/pip install -r scripts/tts-local/requirements.txt
```

Para o Kokoro (opcional), instale também a dependência de fonética:

```bash
brew install espeak-ng
```

Conferir a instalação, sem gerar nada:

```bash
scripts/tts-local/.venv/bin/python scripts/tts-local/tts_local.py --motor chatterbox --referencia .render/storage/roteiros/v1/audio/referencia-voz.wav --verificar
```

Na primeira execução real, o modelo é baixado do Hugging Face (alguns GB) e fica em cache no Mac.

No `.env` da raiz:

```
TTS_PROVEDOR=local
TTS_LOCAL_PYTHON=scripts/tts-local/.venv/bin/python
TTS_LOCAL_MOTOR=chatterbox
TTS_LOCAL_REFERENCIA=.render/storage/roteiros/v1/audio/referencia-voz.wav
# opcionais (mudam a voz, por isso entram no vozHash e no cache):
# TTS_LOCAL_EXAGERO=0.5
# TTS_LOCAL_CFG=0.5
# TTS_LOCAL_TEMPERATURA=0.8
# TTS_LOCAL_SEMENTE=2026
# TTS_LOCAL_DISPOSITIVO=mps
```

## Uma voz por vídeo

O `vozHash` do provedor local inclui o **modelo**, os **parâmetros** e o **hash do arquivo de referência**. Se a narração for regenerada, a referência muda, a voz clonada muda e o cache dos nomes fica separado, sem misturar vozes. A voz clonada só entra num vídeo depois de **aprovada no teste cego de emenda** e declarada em `audio.vozesCompativeis` do roteiro.

## Protocolo

O worker conversa com `tts_local.py` por JSON linha a linha (ver o cabeçalho do script). O modelo e a referência são carregados uma vez por lote. A semente é fixa por texto, então a mesma frase sai igual se for gerada de novo.

## No servidor (D-006): nome novo gerado no worker do Cloud Run

- O mesmo `tts_local.py` roda dentro da imagem do worker (`infra/worker.Dockerfile`): torch **CPU** (sem as bibliotecas de GPU do PyPI), `chatterbox-tts==0.1.7` e os **pesos embutidos** em `/opt/modelos/chatterbox` (`--pesos`; nada é baixado em produção).
- O worker mantém o processo vivo (`TTS_LOCAL_PERSISTENTE=1`): o modelo carrega no primeiro nome novo da instância (~40 s com os pesos reais e o disco frio) e as frases seguintes não pagam esse custo.
- `--threads` = número de vCPUs; `--cache-conds` guarda a referência já processada.
- `setuptools<81` é obrigatório: a marca d'água (`resemble-perth`) ainda importa `pkg_resources`. Sem ele, o Chatterbox não carrega ("'NoneType' object is not callable").

### Medir em CPU (`benchmark_cpu.py`)

```bash
taskset -c 0-3 scripts/tts-local/.venv/bin/python scripts/tts-local/benchmark_cpu.py --threads 4
```

Por padrão usa **pesos aleatórios** com a mesma arquitetura (o custo de cálculo não depende dos pesos; não precisa baixar nada) e fixa o tamanho de cada frase em tokens de fala (25 por segundo de áudio). Com `--pesos reais --referencia referencia-voz.wav` mede o modelo de verdade com frases reais.

Resultado de 20/12/2026 (VM Intel Xeon 2,1 GHz; plano §5.6):

| Frase | 1 vCPU | 2 vCPU | 4 vCPU |
|---|---|---|---|
| ~1,2 s de fala (30 tokens) | 34,8 s | 15,6 s | 12,2 s |
| ~2 s (50 tokens) | — | 20,0 s | 15,2 s |
| ~3,2 s (80 tokens) | 56,6 s | 28,9 s | 18,2 s |
| ~4,8 s (120 tokens) | — | 38,9 s | 21,6 s |

Pico de memória: ~4,7 GB com pesos aleatórios.

**Com os pesos reais** (revisão `5bb1f6ee`, `--pesos reais --pasta-pesos ...`, voz embutida do modelo):

| Frase | 2 vCPU | 4 vCPU |
|---|---|---|
| "Ana!" | 24,8 s | 13,6 s |
| "Muito bem, Maria Eduarda!" | 29,6 s | 14,5 s |
| "Feliz Natal, Thalyta!" | 20,8 s | 12,6 s |
| "Um presente muito especial de Vovó Cida." | 26,8 s | 17,1 s |

Carregar o modelo: ~40 s com o disco frio. Pico de memória: **6,9 GB**. O Mac com Apple Silicon (MPS) deve ser bem mais rápido; não foi medido.
