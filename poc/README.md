# Prova de conceito — montagem do vídeo

Prova que o nome da criança, gerado por TTS, encaixa na narração e que o vídeo monta sozinho com ffmpeg.

```bash
sudo apt-get install -y ffmpeg espeak-ng      # uma vez
python3 poc/make_video.py Valentina
python3 poc/make_video.py "Kauã" --de "Vovó Lúcia"
```

Saída: `poc/out/<nome>.mp4` + `<nome>.json`, com a duração de cada cena, de cada slot e o tempo de render.

## Como funciona

- `roteiro.json`: as cenas, a narração de cada uma e os presentes escondidos. `{nome}` e `{de}` são os slots; `{total}` é a soma dos presentes.
- A narração é dividida em **pedaços fixos**, gerados uma vez e guardados em `poc/cache/`, e **pedaços de nome**, gerados no pedido (nomes repetidos também vão para o cache).
- As emendas são feitas amostra por amostra, sem reencodar, com fade de 15 ms nas bordas: sem estalo.
- Cada cena dura o tempo da sua narração (com um mínimo), então nomes curtos e longos ficam sincronizados.
- Se houver um clipe em `poc/assets/` (ex.: `cena1.mp4` gerado no Muse), ele é usado no lugar do placeholder, cortado em 9:16 e repetido em loop se for curto.

## Limites conhecidos (de propósito)

- **Voz robótica (espeak-ng).** Esta parte prova a mecânica, não a qualidade. Para trocar o provedor de TTS basta mudar `tts_raw()`.
- **O nome é falado sozinho**, então a entonação fica "de lista". Com o TTS definitivo, vale testar gerar a frase inteira com o nome dentro.
- Os placeholders reiniciam o cronômetro em cada cena.
