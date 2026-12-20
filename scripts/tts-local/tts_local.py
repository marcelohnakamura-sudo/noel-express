#!/usr/bin/env python3
"""
TTS LOCAL para o Noel Express: custo zero por frase (D-003, D-004).

Motores:
  simulado    tom no lugar da voz, sem dependências: testa o protocolo e o processo persistente
              (texto com "FALHA" devolve erro; com "TRAVA" fica parado, para o tempo-limite).
  chatterbox  (padrão, D-004) Chatterbox Multilingual (Resemble AI, código MIT), português
              ("pt"), CLONA a voz a partir de um áudio de referência (--referencia):
              a narração premium vira a voz dos nomes.
  kokoro      Kokoro-82M (Apache-2.0), pt-BR nativo (vozes pm_santa, pm_alex, pf_dora),
              SEM clonagem. Útil como ensaio ou plano B (com conversor de timbre).

Protocolo (usado pelo worker, apps/worker/src/tts/provedores/local.ts):
  - stdin: uma linha JSON por frase: {"texto": "...", "saida": "/caminho/arquivo.wav"}
  - stdout: uma linha JSON por frase: {"ok": true, "saida": "..."} ou {"ok": false, "erro": "..."}
O modelo e a referência são carregados UMA vez por processo. No worker de produção (D-006) o
processo fica vivo entre pedidos (TTS_LOCAL_PERSISTENTE=1).

Produção (Cloud Run, CPU): --pesos aponta para os pesos embutidos na imagem (sem baixar nada),
--threads limita os núcleos e --cache-conds guarda a referência já processada (~18 s em CPU)
para não repetir esse passo enquanto a instância viver.

Uso direto:
  python3 tts_local.py --motor chatterbox --referencia referencia-voz.wav --verificar
  echo '{"texto":"Muito bem, Ana!","saida":"/tmp/ana.wav"}' | \\
    python3 tts_local.py --motor chatterbox --referencia referencia-voz.wav
"""
import argparse
import json
import sys


def dispositivo_padrao() -> str:
    import torch

    if torch.cuda.is_available():
        return "cuda"
    if getattr(torch.backends, "mps", None) and torch.backends.mps.is_available():
        return "mps"
    return "cpu"


class Kokoro:
    TAXA = 24000

    def __init__(self, a):
        from kokoro import KPipeline  # import tardio: --help funciona sem o pacote

        self.pipe = KPipeline(lang_code=a.lang)
        self.voz = a.voz
        self.velocidade = a.velocidade

    def sintetizar(self, texto: str, saida: str) -> None:
        import numpy as np
        import soundfile as sf

        pedacos = []
        for r in self.pipe(texto, voice=self.voz, speed=self.velocidade):
            audio = getattr(r, "audio", None)
            if audio is None:
                audio = r[2]
            if hasattr(audio, "detach"):
                audio = audio.detach().cpu().numpy()
            pedacos.append(np.asarray(audio, dtype="float32"))
        if not pedacos:
            raise RuntimeError("o modelo não devolveu áudio")
        sf.write(saida, np.concatenate(pedacos), self.TAXA, subtype="PCM_16")


class Simulado:
    TAXA = 24000

    def __init__(self, a):
        self.a = a

    def sintetizar(self, texto: str, saida: str) -> None:
        import math
        import struct
        import time
        import wave

        if "FALHA" in texto:
            raise RuntimeError("falha simulada do modelo")
        if "TRAVA" in texto:
            time.sleep(3600)
        n = int(self.TAXA * max(0.4, 0.07 * len(texto)))
        with wave.open(saida, "wb") as w:
            w.setnchannels(1)
            w.setsampwidth(2)
            w.setframerate(self.TAXA)
            w.writeframes(b"".join(struct.pack("<h", int(8000 * math.sin(2 * math.pi * 180 * i / self.TAXA))) for i in range(n)))


class Chatterbox:
    def __init__(self, a):
        import hashlib
        import os

        import torch
        from chatterbox.mtl_tts import ChatterboxMultilingualTTS, Conditionals

        if not a.referencia:
            raise SystemExit("chatterbox precisa de --referencia (a voz a clonar)")
        if a.threads:
            torch.set_num_threads(a.threads)
        self.torch = torch
        dispositivo = a.dispositivo or dispositivo_padrao()
        if a.pesos:  # pesos embutidos na imagem do worker: nada é baixado em produção
            self.modelo = ChatterboxMultilingualTTS.from_local(a.pesos, dispositivo)
        else:
            self.modelo = ChatterboxMultilingualTTS.from_pretrained(device=dispositivo)
        # A referência é processada uma vez só (o modelo usa os primeiros ~10 s). Com
        # --cache-conds, o resultado fica guardado por referência + expressividade.
        arquivo = None
        if a.cache_conds:
            with open(a.referencia, "rb") as f:
                chave = hashlib.sha256(f.read() + f"|{a.exagero}".encode()).hexdigest()[:16]
            os.makedirs(a.cache_conds, exist_ok=True)
            arquivo = os.path.join(a.cache_conds, f"conds-{chave}.pt")
        if arquivo and os.path.exists(arquivo):
            self.modelo.conds = Conditionals.load(arquivo, map_location="cpu").to(dispositivo)
        else:
            self.modelo.prepare_conditionals(a.referencia, exaggeration=a.exagero)
            if arquivo:
                self.modelo.conds.save(arquivo)
        self.a = a

    def sintetizar(self, texto: str, saida: str) -> None:
        import soundfile as sf

        # Semente fixa por texto: a mesma frase sai igual se for gerada de novo.
        self.torch.manual_seed(self.a.semente + sum(texto.encode("utf-8")))
        wav = self.modelo.generate(
            texto,
            language_id="pt",
            exaggeration=self.a.exagero,
            cfg_weight=self.a.cfg,
            temperature=self.a.temperatura,
        )
        sf.write(saida, wav.squeeze(0).numpy(), self.modelo.sr, subtype="PCM_16")


MOTORES = {"kokoro": Kokoro, "chatterbox": Chatterbox, "simulado": Simulado}


def verificar(motor: str) -> dict:
    import importlib

    if motor == "simulado":
        return {"ok": True, "motor": motor, "versao": "1"}
    pacotes = {"kokoro": ["kokoro", "soundfile"], "chatterbox": ["chatterbox.mtl_tts", "soundfile", "torch"]}[motor]
    for p in pacotes:
        importlib.import_module(p)
    raiz = sys.modules[pacotes[0].split(".")[0]]
    return {"ok": True, "motor": motor, "versao": getattr(raiz, "__version__", "?")}


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--motor", choices=sorted(MOTORES), default="chatterbox")
    ap.add_argument("--referencia", help="chatterbox: WAV da voz a clonar (referencia-voz.wav do narracao:montar)")
    ap.add_argument("--exagero", type=float, default=0.5, help="chatterbox: expressividade (0,25–0,7)")
    ap.add_argument("--cfg", type=float, default=0.5, help="chatterbox: aderência ao ritmo da referência (0,3–0,6)")
    ap.add_argument("--temperatura", type=float, default=0.8)
    ap.add_argument("--semente", type=int, default=2026)
    ap.add_argument("--dispositivo", help="cuda, mps ou cpu (padrão: o melhor disponível)")
    ap.add_argument("--pesos", help="chatterbox: pasta com os pesos já baixados (produção: embutidos na imagem)")
    ap.add_argument("--threads", type=int, help="chatterbox: núcleos de CPU usados pelo torch")
    ap.add_argument("--cache-conds", help="chatterbox: pasta para guardar a referência processada")
    ap.add_argument("--voz", default="pm_santa", help="kokoro: voz")
    ap.add_argument("--velocidade", type=float, default=0.95, help="kokoro: velocidade")
    ap.add_argument("--lang", default="p", help='kokoro: "p" = português do Brasil')
    ap.add_argument("--verificar", action="store_true", help="só confere se o motor está instalado")
    a = ap.parse_args()

    try:
        info = verificar(a.motor)
    except ImportError as e:
        print(json.dumps({"ok": False, "erro": f"motor {a.motor} não instalado: {e}. Ver scripts/tts-local/README.md"}), flush=True)
        return 3
    if a.verificar:
        print(json.dumps(info), flush=True)
        return 0

    motor = MOTORES[a.motor](a)
    for linha in sys.stdin:
        linha = linha.strip()
        if not linha:
            continue
        try:
            item = json.loads(linha)
            motor.sintetizar(item["texto"], item["saida"])
            print(json.dumps({"ok": True, "saida": item["saida"]}), flush=True)
        except Exception as e:  # um nome com problema não derruba o lote
            print(json.dumps({"ok": False, "erro": str(e)[:300]}), flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
