#!/usr/bin/env python3
"""
Benchmark do Chatterbox Multilingual em CPU (D-006): quanto tempo leva gerar UMA frase de
nome no worker do Cloud Run, por número de vCPUs.

Dois modos:
  --pesos aleatorios  (padrão) monta a MESMA arquitetura do modelo com pesos aleatórios e força
                      o número de tokens de fala de cada frase. O custo de cálculo de uma rede
                      não depende do valor dos pesos: mede o tempo sem baixar nada do
                      Hugging Face. Não serve para ouvir (sai ruído).
  --pesos reais       usa o modelo de verdade (baixa do Hugging Face na primeira vez ou lê de
                      --pasta-pesos) e a referência de voz real; o comprimento sai do próprio modelo.

Rode uma vez por configuração, limitando os núcleos (como o Cloud Run limita as vCPUs):
  taskset -c 0-1 python3 benchmark_cpu.py --threads 2
  taskset -c 0-3 python3 benchmark_cpu.py --threads 4

Tokens de fala do modelo: 25 por segundo de áudio. Frases do roteiro v1 (aprox.):
  "{nome}!" ~1,2 s (30 tokens) · "Muito bem, {nome}!" ~2 s (50) · "Feliz Natal, {nome}!" ~1,8 s (45)
  "Um presente muito especial de {presenteador}." ~3,2 s (80) · pior caso ~4,8 s (120)
Saída: uma linha JSON com os tempos (média de --repeticoes por tamanho).
"""
import argparse
import json
import os
import resource
import sys
import time


def rss_mb() -> float:
    return resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--threads", type=int, default=os.cpu_count())
    ap.add_argument("--pesos", choices=["aleatorios", "reais"], default="aleatorios")
    ap.add_argument("--pasta-pesos", help="pesos reais já baixados (from_local)")
    ap.add_argument("--referencia", help="WAV de referência (pesos reais); sem ele, ruído sintético")
    ap.add_argument("--tokens", default="30,50,80,120", help="tokens de fala por frase (só pesos aleatórios)")
    ap.add_argument("--repeticoes", type=int, default=2)
    ap.add_argument("--salvar-pesos", help="grava os pesos aleatórios nesta pasta (para medir o carregamento)")
    a = ap.parse_args()

    import numpy as np
    import torch

    torch.set_num_threads(a.threads)
    torch.manual_seed(0)
    r = {"threads": a.threads, "torch": torch.__version__, "pesos": a.pesos, "cpus_visiveis": len(os.sched_getaffinity(0))}

    t0 = time.perf_counter()
    from chatterbox.mtl_tts import ChatterboxMultilingualTTS, Conditionals, S3GEN_SR
    from chatterbox.models.t3 import T3
    from chatterbox.models.t3.modules.t3_config import T3Config
    from chatterbox.models.s3gen import S3Gen
    from chatterbox.models.voice_encoder import VoiceEncoder
    from chatterbox.models.s3tokenizer import drop_invalid_tokens

    if a.pesos == "reais":
        modelo = (ChatterboxMultilingualTTS.from_local(a.pasta_pesos, "cpu") if a.pasta_pesos
                  else ChatterboxMultilingualTTS.from_pretrained("cpu"))
    else:
        t3 = T3(T3Config.multilingual()).eval()
        s3gen = S3Gen().eval()
        ve = VoiceEncoder().eval()
        if a.salvar_pesos:
            from safetensors.torch import save_file
            os.makedirs(a.salvar_pesos, exist_ok=True)
            save_file({k: v.contiguous() for k, v in t3.state_dict().items()}, f"{a.salvar_pesos}/t3_mtl23ls_v2.safetensors")
            torch.save(s3gen.state_dict(), f"{a.salvar_pesos}/s3gen.pt")
            torch.save(ve.state_dict(), f"{a.salvar_pesos}/ve.pt")
        modelo = ChatterboxMultilingualTTS(t3, s3gen, ve, tokenizer=None, device="cpu")
    r["carregar_s"] = round(time.perf_counter() - t0, 2)
    r["parametros_milhoes"] = {n: round(sum(p.numel() for p in m.parameters()) / 1e6, 1)
                               for n, m in [("t3", modelo.t3), ("s3gen", modelo.s3gen), ("ve", modelo.ve)]}

    # Referência: a real ou 12 s de ruído (o custo de preparar não depende do conteúdo).
    ref = a.referencia
    if not ref and a.pesos == "reais" and modelo.conds is not None:
        ref = None  # sem referência: usa a voz embutida do modelo (conds.pt)
    elif not ref:
        import soundfile as sf
        ref = "/tmp/noel-bench-ref.wav"
        sf.write(ref, (np.random.randn(12 * 24000) * 0.05).astype("float32"), 24000)
    t0 = time.perf_counter()
    if ref:
        modelo.prepare_conditionals(ref, exaggeration=0.5)
    r["preparar_referencia_s"] = round(time.perf_counter() - t0, 2)

    medidas = {}
    if a.pesos == "reais":
        frases = ["Ana!", "Muito bem, Maria Eduarda!", "Feliz Natal, Thalyta!", "Um presente muito especial de Vovó Cida."]
        modelo.generate("Oi!", language_id="pt")  # aquecimento
        for f in frases:
            ts = []
            for _ in range(a.repeticoes):
                t0 = time.perf_counter()
                wav = modelo.generate(f, language_id="pt", exaggeration=0.5, cfg_weight=0.5)
                ts.append(time.perf_counter() - t0)
            medidas[f] = {"s": round(sum(ts) / len(ts), 2), "audio_s": round(wav.shape[-1] / modelo.sr, 2)}
    else:
        # Remove só a DECISÃO de parar (o analisador de alinhamento continua rodando, com seu custo)
        # e o fim de fala: cada frase tem exatamente N tokens.
        from chatterbox.models.t3.inference import alignment_stream_analyzer as asa
        original = asa.AlignmentStreamAnalyzer.step

        def passo(self, logits, next_token=None):
            original(self, logits.clone(), next_token=next_token)
            logits = logits.clone()
            logits[..., self.eos_idx] = -float("inf")
            return logits

        asa.AlignmentStreamAnalyzer.step = passo
        hp = modelo.t3.hp
        import torch.nn.functional as F

        def gerar(n_tokens: int, n_texto: int = 28):
            texto = torch.randint(1, hp.text_tokens_dict_size - 10, (1, n_texto))
            texto = torch.cat([texto, texto], dim=0)
            texto = F.pad(F.pad(texto, (1, 0), value=hp.start_text_token), (0, 1), value=hp.stop_text_token)
            t0 = time.perf_counter()
            with torch.inference_mode():
                fala = modelo.t3.inference(t3_cond=modelo.conds.t3, text_tokens=texto, max_new_tokens=n_tokens,
                                           temperature=0.8, cfg_weight=0.5, repetition_penalty=2.0, min_p=0.05, top_p=1.0)
                fala = drop_invalid_tokens(fala[0])
                fala = fala.clamp(0, 6560)  # tokens válidos do S3
                t1 = time.perf_counter()
                wav, _ = modelo.s3gen.inference(speech_tokens=fala, ref_dict=modelo.conds.gen)
                t2 = time.perf_counter()
                wav = wav.squeeze(0).numpy()
                modelo.watermarker.apply_watermark(wav, sample_rate=modelo.sr)
                t3_ = time.perf_counter()
            return {"t3": t1 - t0, "s3gen": t2 - t1, "marca": t3_ - t2, "tokens": int(fala.numel()), "audio_s": len(wav) / S3GEN_SR}

        gerar(20)  # aquecimento
        for n in [int(x) for x in a.tokens.split(",")]:
            rs = [gerar(n) for _ in range(a.repeticoes)]
            medidas[n] = {k: round(sum(x[k] for x in rs) / len(rs), 3) for k in ["t3", "s3gen", "marca", "audio_s"]}
            medidas[n]["total_s"] = round(medidas[n]["t3"] + medidas[n]["s3gen"] + medidas[n]["marca"], 2)
            medidas[n]["tokens"] = rs[0]["tokens"]
    r["frases"] = medidas
    r["pico_memoria_mb"] = round(rss_mb())
    print(json.dumps(r, ensure_ascii=False), flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
