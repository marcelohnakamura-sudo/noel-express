# Prova de conceito — montagem do vídeo

Prova que o nome da criança, gerado por TTS, encaixa na narração e que o vídeo monta sozinho com ffmpeg.

```bash
sudo apt-get install -y ffmpeg espeak-ng      # uma vez
python3 poc/make_video.py Valentina
python3 poc/make_video.py "Kauã" --de "Vovó Lúcia"
```

Saída: `poc/out/<nome>-<modo>-<provedor>.mp4` + `.json`, com a duração de cada cena e de cada slot, o tempo de render e quantos caracteres o TTS gerou.

## Dois modos de narração (`--modo`)

| Modo | Como | Caracteres de TTS por pedido novo* | Entonação |
|---|---|---|---|
| `slot` (padrão) | Só o nome é gerado e colado entre trechos fixos | ~36 | "De lista": o nome soa solto |
| `frase` | Cada frase que contém o nome é gerada inteira | ~126 | Natural: o nome faz parte da frase |

\* Medido com "Valentina" no roteiro atual. Os trechos sem nome são gerados uma única vez e reaproveitados em todos os pedidos.

## Provedores de TTS (`NOEL_TTS`)

| `NOEL_TTS` | Precisa de | Observação |
|---|---|---|
| `espeak` (padrão) | nada | Robótico; serve só para testar a mecânica |
| `piper` | modelo em `poc/vozes/pt_BR-faber-medium.onnx` (+ `.onnx.json`), baixado de huggingface.co/rhasspy/piper-voices | Gratuito, neural, roda local |
| `elevenlabs` | `ELEVENLABS_API_KEY`, `NOEL_ELEVEN_VOZ` (id da voz) | Melhor candidato para a voz de Papai Noel |
| `openai` | `OPENAI_API_KEY` (opcional: `NOEL_OPENAI_VOZ`, `NOEL_OPENAI_MODELO`) | Aceita instruções de estilo da voz |
| `google` | `GOOGLE_TTS_API_KEY` (opcional: `NOEL_GOOGLE_VOZ`) | Vozes Neural2 pt-BR |

```bash
NOEL_TTS=piper python3 poc/make_video.py Valentina --modo frase
```

Os provedores pagos foram escritos conforme as APIs públicas, mas **ainda não foram testados com chave real**.

## Como funciona

- `roteiro.json`: as cenas, a narração de cada uma e os presentes escondidos. `{nome}` e `{de}` são os slots; `{total}` é a soma dos presentes.
- A narração é dividida em **pedaços fixos**, gerados uma vez e guardados em `poc/cache/`, e **pedaços de nome**, gerados no pedido (nomes repetidos também vão para o cache).
- As emendas são feitas amostra por amostra, sem reencodar, com fade de 15 ms nas bordas: sem estalo.
- Cada cena dura o tempo da sua narração (com um mínimo), então nomes curtos e longos ficam sincronizados.
- Se houver um clipe em `poc/assets/` (ex.: `cena1.mp4` gerado no Muse), ele é usado no lugar do placeholder, cortado em 9:16 e repetido em loop se for curto.

## Limites conhecidos (de propósito)

- **Voz robótica (espeak-ng).** Esta parte prova a mecânica, não a qualidade. Para trocar o provedor de TTS basta mudar `tts_raw()`.
- No modo `slot`, o nome é falado sozinho e a entonação fica "de lista". O modo `frase` existe para comparar.
- Os placeholders reiniciam o cronômetro em cada cena.
