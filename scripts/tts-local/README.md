# TTS local (D-003)

Gera fala **no próprio computador**, com custo zero por nome. Serve para o **candidato local do teste cego** e para o **banco inicial de nomes** (E2b, pós-MVP), rodado pelo dono no Mac via Claude Code.

## Motor padrão: Kokoro-82M

| Item | Valor |
|---|---|
| Licença dos pesos | Apache-2.0: permite uso comercial (conferir a versão baixada antes de vender) |
| Português do Brasil | `lang_code="p"`; vozes `pm_santa` e `pm_alex` (masculinas) e `pf_dora` (feminina) |
| Hardware | CPU basta (82 milhões de parâmetros); Apple Silicon é rápido |
| Dependência extra | `espeak-ng` (fonética do português) |

O modelo (~330 MB) é baixado do Hugging Face na primeira execução. Neste ambiente de desenvolvimento o Hugging Face está bloqueado, por isso **o modelo não foi rodado aqui**: o primeiro uso real é no Mac.

## Instalação no Mac (uma vez)

```bash
brew install espeak-ng
```

```bash
python3 -m venv scripts/tts-local/.venv && scripts/tts-local/.venv/bin/pip install -r scripts/tts-local/requirements.txt
```

```bash
scripts/tts-local/.venv/bin/python scripts/tts-local/tts_local.py --verificar
```

No `.env` da raiz:

```
TTS_LOCAL_PYTHON=scripts/tts-local/.venv/bin/python
TTS_LOCAL_VOZ=pm_santa
TTS_LOCAL_VELOCIDADE=0.95
```

## Alternativas avaliadas (não adotadas como padrão)

| Motor | Por que não é o padrão |
|---|---|
| Piper (vozes pt-BR) | Leve e livre, mas as vozes pt-BR disponíveis soam mais "locutor" que personagem. Pode entrar como 2º candidato local se o Kokoro decepcionar (exige trocar o motor neste script) |
| XTTS-v2 (Coqui) | Licença dos pesos **não comercial** (Coqui Public Model License): não serve para vender |
| F5-TTS | Pesos públicos com licença **não comercial** (CC-BY-NC): não serve sem outra licença |
| `say` do macOS | Vozes da Apple; o uso comercial do áudio gerado é incerto: não recomendado |

Clonar no modelo local a voz da API (para que o banco local soe igual à voz mestre) depende dos termos de uso do provedor da API e da licença do modelo local. Fica como pesquisa pós-Natal, não como caminho do MVP.

## Protocolo

O worker conversa com `tts_local.py` por JSON linha a linha (ver o cabeçalho do script). O modelo é carregado uma vez por lote.
