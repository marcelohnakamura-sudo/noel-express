#!/usr/bin/env python3
"""
TTS LOCAL para o Noel Express (D-003): custo zero por frase.

Motor padrão: Kokoro-82M (licença Apache-2.0), português do Brasil (lang "p").
Vozes pt-BR do Kokoro: pm_santa, pm_alex (masculinas), pf_dora (feminina).

Protocolo (usado pelo worker, apps/worker/src/tts/provedores/local.ts):
  - stdin: uma linha JSON por frase: {"texto": "...", "saida": "/caminho/arquivo.wav"}
  - stdout: uma linha JSON por frase: {"ok": true, "saida": "..."} ou {"ok": false, "erro": "..."}
O modelo é carregado UMA vez por processo: um lote de milhares de nomes não recarrega nada.

Uso direto:
  python3 tts_local.py --verificar
  echo '{"texto":"Muito bem, Ana!","saida":"/tmp/ana.wav"}' | python3 tts_local.py --voz pm_santa
"""
import argparse
import json
import sys

TAXA = 24000


def carregar(lang: str):
    from kokoro import KPipeline  # import tardio: --help funciona sem o pacote

    return KPipeline(lang_code=lang)


def sintetizar(pipe, texto: str, voz: str, velocidade: float, saida: str) -> None:
    import numpy as np
    import soundfile as sf

    pedacos = []
    for r in pipe(texto, voice=voz, speed=velocidade):
        audio = getattr(r, "audio", None)
        if audio is None:
            audio = r[2]
        if hasattr(audio, "detach"):
            audio = audio.detach().cpu().numpy()
        pedacos.append(np.asarray(audio, dtype="float32"))
    if not pedacos:
        raise RuntimeError("o modelo não devolveu áudio")
    sf.write(saida, np.concatenate(pedacos), TAXA, subtype="PCM_16")


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--voz", default="pm_santa")
    ap.add_argument("--velocidade", type=float, default=0.95)
    ap.add_argument("--lang", default="p", help='"p" = português do Brasil no Kokoro')
    ap.add_argument("--verificar", action="store_true", help="só confere se o motor está instalado")
    a = ap.parse_args()

    try:
        import kokoro  # noqa: F401
        import soundfile  # noqa: F401
    except ImportError as e:
        print(json.dumps({"ok": False, "erro": f"motor local não instalado: {e}. Ver scripts/tts-local/README.md"}), flush=True)
        return 3
    if a.verificar:
        print(json.dumps({"ok": True, "motor": "kokoro", "versao": getattr(sys.modules["kokoro"], "__version__", "?")}), flush=True)
        return 0

    pipe = carregar(a.lang)
    for linha in sys.stdin:
        linha = linha.strip()
        if not linha:
            continue
        try:
            item = json.loads(linha)
            sintetizar(pipe, item["texto"], a.voz, a.velocidade, item["saida"])
            print(json.dumps({"ok": True, "saida": item["saida"]}), flush=True)
        except Exception as e:  # um nome com problema não derruba o lote
            print(json.dumps({"ok": False, "erro": str(e)[:300]}), flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
