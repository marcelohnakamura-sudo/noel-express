#!/usr/bin/env python3
"""Prova de conceito: monta o vídeo personalizado do Papai Noel.

Uso:
    python3 poc/make_video.py Valentina
    python3 poc/make_video.py "Ana Clara" --de "Vovó Lúcia"

A narração é feita de pedaços fixos (gravados uma vez e guardados em cache) e
de pedaços com o nome da criança, gerados por TTS no pedido. Cada cena dura o
tempo da sua narração, com um mínimo, então nomes curtos e longos ficam
sincronizados da mesma forma.

O TTS fica isolado em `tts_raw()`: trocar o espeak-ng pelo provedor escolhido
(ElevenLabs, Google etc.) é mudar só essa função.
"""

import argparse
import base64
import hashlib
import json
import os
import re
import urllib.error
import urllib.request
import subprocess
import sys
import tempfile
import time
import unicodedata
import wave
from pathlib import Path

RAIZ = Path(__file__).resolve().parent
ROTEIRO = RAIZ / "roteiro.json"
ASSETS = RAIZ / "assets"
CACHE = RAIZ / "cache"
SAIDA = RAIZ / "out"
FONTE = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"

TAXA = 48000            # Hz, mono, 16 bits: formato único de todos os pedaços
GAP_SLOT = 0.06         # s de respiro entre um pedaço fixo e o nome
GAP_LINHA = 0.35        # s entre frases inteiras
ENTRADA = 0.6           # s de cena antes da voz começar
SAIDA_CENA = 1.0        # s de cena depois da voz terminar

# Provedor de TTS: NOEL_TTS=espeak (padrão) | piper | elevenlabs | openai | google.
# Cada um lê sua configuração de variáveis de ambiente (ver poc/README.md).
PROVEDOR = os.environ.get("NOEL_TTS", "espeak")
CONFIG_TTS = {
    "espeak": {"voz": "pt-br", "velocidade": "135", "tom": "25"},
    "piper": {"modelo": os.environ.get("NOEL_PIPER_MODELO",
                                       str(RAIZ / "vozes" / "pt_BR-faber-medium.onnx")),
              "length_scale": os.environ.get("NOEL_PIPER_RITMO", "1.15")},
    "elevenlabs": {"voz": os.environ.get("NOEL_ELEVEN_VOZ", ""),
                   "modelo": os.environ.get("NOEL_ELEVEN_MODELO", "eleven_multilingual_v2")},
    "openai": {"voz": os.environ.get("NOEL_OPENAI_VOZ", "onyx"),
               "modelo": os.environ.get("NOEL_OPENAI_MODELO", "gpt-4o-mini-tts"),
               "instrucoes": "Fale como um Papai Noel brasileiro: voz grave, calorosa, "
                             "bonachona, devagar, encantando uma criança pequena."},
    "google": {"voz": os.environ.get("NOEL_GOOGLE_VOZ", "pt-BR-Neural2-B"),
               "velocidade": 0.9, "tom": -4.0},
}
if PROVEDOR not in CONFIG_TTS:
    sys.exit(f"NOEL_TTS desconhecido: {PROVEDOR}. Opções: {', '.join(CONFIG_TTS)}")
VOZ = {"provedor": PROVEDOR, **CONFIG_TTS[PROVEDOR]}

NOME_VALIDO = re.compile(r"^[^\W\d_]+(?:[ '\-][^\W\d_]+)*$")


# ---------------------------------------------------------------- utilidades

def ffmpeg(*args):
    cmd = ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", *map(str, args)]
    subprocess.run(cmd, check=True)


def slug(texto):
    sem_acento = unicodedata.normalize("NFKD", texto).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", sem_acento.lower()).strip("-") or "sem-nome"


def validar_nome(nome, campo):
    nome = " ".join(nome.split())
    if not (1 <= len(nome) <= 30) or not NOME_VALIDO.match(nome):
        sys.exit(f"{campo} inválido: use só letras, espaço, hífen ou apóstrofo (até 30).")
    return nome


def duracao_wav(caminho):
    with wave.open(str(caminho)) as w:
        return w.getnframes() / w.getframerate()


# ---------------------------------------------------------------------- TTS

def _chave(variavel):
    # Sem a variável, manda um marcador: se a chave estiver salva como segredo
    # de rede do ambiente, o proxy a injeta no lugar.
    return os.environ.get(variavel, "via-proxy")


def _post(url, corpo, cabecalhos):
    req = urllib.request.Request(url, data=json.dumps(corpo).encode(), method="POST",
                                 headers={"Content-Type": "application/json", **cabecalhos})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return r.read()
    except urllib.error.HTTPError as e:
        sys.exit(f"TTS {PROVEDOR} recusou ({e.code}): {e.read()[:300].decode(errors='replace')}")


def _pcm_para_wav(pcm, taxa, destino):
    with wave.open(str(destino), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(taxa)
        w.writeframes(pcm)


def tts_raw(texto, destino):
    """Gera o áudio bruto de um texto. Único ponto que depende do provedor."""
    c = CONFIG_TTS[PROVEDOR]
    if PROVEDOR == "espeak":
        subprocess.run(["espeak-ng", "-v", c["voz"], "-s", c["velocidade"], "-p", c["tom"],
                        "-w", str(destino), texto], check=True)
    elif PROVEDOR == "piper":
        if not Path(c["modelo"]).is_file():
            sys.exit(f"Modelo Piper não encontrado: {c['modelo']} (ver poc/README.md)")
        subprocess.run(["piper", "-m", c["modelo"], "--length-scale", c["length_scale"],
                        "-f", str(destino)], input=texto.encode(), check=True,
                       stderr=subprocess.DEVNULL)
    elif PROVEDOR == "elevenlabs":
        if not c["voz"]:
            sys.exit("Defina NOEL_ELEVEN_VOZ com o id da voz do Papai Noel.")
        pcm = _post(f"https://api.elevenlabs.io/v1/text-to-speech/{c['voz']}"
                    "?output_format=pcm_24000",
                    {"text": texto, "model_id": c["modelo"]},
                    {"xi-api-key": _chave("ELEVENLABS_API_KEY")})
        _pcm_para_wav(pcm, 24000, destino)
    elif PROVEDOR == "openai":
        wav = _post("https://api.openai.com/v1/audio/speech",
                    {"model": c["modelo"], "voice": c["voz"], "input": texto,
                     "instructions": c["instrucoes"], "response_format": "wav"},
                    {"Authorization": f"Bearer {_chave('OPENAI_API_KEY')}"})
        Path(destino).write_bytes(wav)
    elif PROVEDOR == "google":
        resp = _post("https://texttospeech.googleapis.com/v1/text:synthesize",
                     {"input": {"text": texto},
                      "voice": {"languageCode": "pt-BR", "name": c["voz"]},
                      "audioConfig": {"audioEncoding": "LINEAR16",
                                      "speakingRate": c["velocidade"], "pitch": c["tom"]}},
                     {"X-Goog-Api-Key": _chave("GOOGLE_TTS_API_KEY")})
        Path(destino).write_bytes(base64.b64decode(json.loads(resp)["audioContent"]))


def tts(texto):
    """Devolve (wav limpo, veio_do_cache). Corta o silêncio das pontas,
    suaviza as bordas (evita estalo na emenda) e padroniza o formato."""
    chave = hashlib.sha1(json.dumps([VOZ, texto], ensure_ascii=False).encode()).hexdigest()[:16]
    final = CACHE / f"{chave}.wav"
    if final.exists():
        return final, True
    CACHE.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        bruto = Path(tmp) / "bruto.wav"
        tts_raw(texto, bruto)
        limpa = ("silenceremove=start_periods=1:start_threshold=-50dB,areverse,"
                 "silenceremove=start_periods=1:start_threshold=-50dB,"
                 "afade=t=in:d=0.015,areverse,afade=t=in:d=0.015")
        ffmpeg("-i", bruto, "-af", limpa, "-ar", TAXA, "-ac", 1, "-c:a", "pcm_s16le", final)
    return final, False


def juntar_wavs(partes, destino):
    """partes: lista de Path (áudio) ou float (silêncio em segundos).
    Concatena as amostras direto, sem reencodar: a emenda é exata."""
    with wave.open(str(destino), "wb") as out:
        out.setnchannels(1)
        out.setsampwidth(2)
        out.setframerate(TAXA)
        for p in partes:
            if isinstance(p, (int, float)):
                out.writeframes(b"\x00\x00" * int(p * TAXA))
            else:
                with wave.open(str(p)) as w:
                    out.writeframes(w.readframes(w.getnframes()))


# ------------------------------------------------------------------ narração

def pedacos(frase, valores):
    """Divide 'Oi, {nome}! Tudo bem?' em pedaços fixos e de slot.
    {total} é constante do roteiro, então vira texto fixo (vai para o cache)."""
    frase = frase.replace("{total}", str(valores["total"]))
    saida = []
    for i, trecho in enumerate(re.split(r"\{(nome|de)\}", frase)):
        trecho = trecho.strip()
        if not trecho:
            continue
        if i % 2:   # posições ímpares do split são os slots
            saida.append(("slot", trecho, valores[trecho]))
        else:
            saida.append(("fixo", trecho, trecho))
    return saida


def pedacos_frase(frase, valores):
    """Modo frase: cada sentença com slot é gerada inteira, já com o nome dentro
    (entonação natural); as sentenças sem slot continuam fixas, no cache."""
    frase = frase.replace("{total}", str(valores["total"]))
    saida = []
    for sentenca in re.findall(r"[^.!?]+[.!?]*", frase):
        sentenca = sentenca.strip()
        if not sentenca:
            continue
        slots = re.findall(r"\{(nome|de)\}", sentenca)
        if slots:
            texto = re.sub(r"\{(nome|de)\}", lambda m: valores[m.group(1)], sentenca)
            saida.append(("slot", "+".join(slots), texto))
        else:
            saida.append(("fixo", sentenca, sentenca))
    return saida


def narrar_cena(cena, valores, pasta, modo):
    frases = list(cena["narracao"])
    if valores.get("de") and cena.get("linha_de"):
        frases.append(cena["linha_de"])

    dividir = pedacos if modo == "slot" else pedacos_frase
    partes, registro = [], []
    for n, frase in enumerate(frases):
        if n:
            partes.append(GAP_LINHA)
        anterior = None
        for tipo, rotulo, texto in dividir(frase, valores):
            if modo == "frase" and anterior is not None:
                partes.append(GAP_SLOT * 2)   # pausa natural entre sentenças
            elif anterior is not None and (tipo == "slot" or anterior == "slot"):
                partes.append(GAP_SLOT)
            wav, cache = tts(texto)
            partes.append(wav)
            registro.append({"tipo": tipo, "slot": rotulo if tipo == "slot" else None,
                             "texto": texto, "duracao": round(duracao_wav(wav), 2),
                             "cache": cache})
            anterior = tipo

    destino = pasta / f"{cena['id']}.wav"
    juntar_wavs(partes, destino)
    return destino, registro


# --------------------------------------------------------------------- vídeo

def render_cena(cena, narracao, dur, fmt, pasta):
    L, A, fps = fmt["largura"], fmt["altura"], fmt["fps"]
    asset = ASSETS / cena.get("asset", "")
    destino = pasta / f"{cena['id']}.mp4"

    if cena.get("asset") and asset.is_file():
        entrada = ["-stream_loop", "-1", "-i", asset]
        vf = (f"scale={L}:{A}:force_original_aspect_ratio=increase,"
              f"crop={L}:{A},fps={fps},setsar=1")
        origem = "asset"
    else:
        rotulo = pasta / f"{cena['id']}.txt"
        rotulo.write_text(cena["rotulo"], encoding="utf-8")
        entrada = ["-f", "lavfi", "-i", f"color=c={cena['cor']}:s={L}x{A}:r={fps}"]
        filtros = [
            f"drawtext=fontfile={FONTE}:textfile={rotulo}:fontcolor=white:fontsize=40:"
            f"x=(w-tw)/2:y=h*0.18",
            f"drawtext=fontfile={FONTE}:text='%{{pts\\:hms}}':fontcolor=white@0.6:"
            f"fontsize=28:x=(w-tw)/2:y=h*0.88",
        ]
        # um quadrado vermelho de laço dourado por presente escondido
        for i in range(cena["presentes"]):
            x = 140 + (i % 3) * 170
            y = int(A * 0.45) + (i // 3) * 170
            filtros.append(f"drawbox=x={x}:y={y}:w=110:h=110:color=0xd01818:t=fill")
            filtros.append(f"drawbox=x={x + 47}:y={y}:w=16:h=110:color=0xf2c230:t=fill")
            filtros.append(f"drawbox=x={x}:y={y + 47}:w=110:h=16:color=0xf2c230:t=fill")
        vf = ",".join(filtros)
        origem = "placeholder"

    atraso = int(ENTRADA * 1000)
    ffmpeg(*entrada, "-i", narracao,
           "-filter_complex", f"[0:v]{vf}[v];[1:a]adelay={atraso},apad[a]",
           "-map", "[v]", "-map", "[a]", "-t", f"{dur:.3f}",
           "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-pix_fmt", "yuv420p",
           "-c:a", "aac", "-b:a", "128k", "-ar", TAXA, "-ac", 2,
           destino)
    return destino, origem


# ---------------------------------------------------------------- principal

def main():
    ap = argparse.ArgumentParser(description="Monta o vídeo personalizado do Papai Noel.")
    ap.add_argument("nome", help="primeiro nome da criança")
    ap.add_argument("--de", help="quem presenteia (opcional)")
    ap.add_argument("--modo", choices=["slot", "frase"], default="slot",
                    help="slot: só o nome é gerado no pedido; "
                         "frase: as frases com o nome são geradas inteiras")
    args = ap.parse_args()

    nome = validar_nome(args.nome, "Nome")
    de = validar_nome(args.de, "Quem presenteia") if args.de else None

    roteiro = json.loads(ROTEIRO.read_text(encoding="utf-8"))
    cenas, fmt = roteiro["cenas"], roteiro["formato"]
    valores = {"nome": nome, "de": de, "total": sum(c["presentes"] for c in cenas)}

    inicio = time.perf_counter()
    SAIDA.mkdir(exist_ok=True)
    final = SAIDA / f"{slug(nome)}-{args.modo}-{PROVEDOR}.mp4"
    relatorio = {"nome": nome, "de": de, "modo": args.modo, "provedor": PROVEDOR,
                 "total_presentes": valores["total"], "cenas": []}

    with tempfile.TemporaryDirectory() as tmp:
        pasta = Path(tmp)
        clipes = []
        for cena in cenas:
            wav, registro = narrar_cena(cena, valores, pasta, args.modo)
            voz = duracao_wav(wav)
            dur = max(cena["duracao_min"], ENTRADA + voz + SAIDA_CENA)
            clipe, origem = render_cena(cena, wav, dur, fmt, pasta)
            clipes.append(clipe)
            relatorio["cenas"].append({"id": cena["id"], "origem": origem,
                                       "voz": round(voz, 2), "cena": round(dur, 2),
                                       "pedacos": registro})

        lista = pasta / "lista.txt"
        lista.write_text("".join(f"file '{c}'\n" for c in clipes))
        ffmpeg("-f", "concat", "-safe", 0, "-i", lista, "-c", "copy",
               "-movflags", "+faststart", final)

    relatorio["duracao_total"] = round(sum(c["cena"] for c in relatorio["cenas"]), 2)
    relatorio["segundos_de_render"] = round(time.perf_counter() - inicio, 2)
    todos = [p for c in relatorio["cenas"] for p in c["pedacos"]]
    # o que o TTS cobraria neste pedido: só o que não veio do cache
    relatorio["caracteres_gerados"] = sum(len(p["texto"]) for p in todos if not p["cache"])
    relatorio["caracteres_por_pedido"] = sum(len(p["texto"]) for p in todos if p["tipo"] == "slot")
    final.with_suffix(".json").write_text(
        json.dumps(relatorio, ensure_ascii=False, indent=2), encoding="utf-8")

    print(f"\n{final.relative_to(RAIZ.parent)}")
    print(f"{'cena':<12}{'origem':<13}{'voz':>6}{'cena':>7}  slots")
    for c in relatorio["cenas"]:
        slots = ", ".join(f"{p['texto']} {p['duracao']}s{' (cache)' if p['cache'] else ''}"
                          for p in c["pedacos"] if p["tipo"] == "slot")
        print(f"{c['id']:<12}{c['origem']:<13}{c['voz']:>5}s{c['cena']:>6}s  {slots}")
    print(f"total {relatorio['duracao_total']}s · render {relatorio['segundos_de_render']}s · "
          f"TTS agora {relatorio['caracteres_gerados']} car. · "
          f"custo recorrente {relatorio['caracteres_por_pedido']} car./pedido novo")


if __name__ == "__main__":
    main()
