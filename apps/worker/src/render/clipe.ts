import { join } from "node:path";
import { ffmpeg, sondar } from "../ffmpeg";
import { FADE_MS } from "./plano";

/**
 * 1ª passada: corta silêncio das pontas e normaliza a loudness para o alvo do roteiro.
 * Saída: WAV 48 kHz estéreo.
 */
export async function normalizarClipe(entrada: string, alvoLufs: number, pasta: string, nome: string): Promise<{ arquivo: string; duracaoMs: number }> {
  const saida = join(pasta, `${nome}.norm.wav`);
  const corte = "silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.02";
  await ffmpeg([
    "-i", entrada,
    // aresample ANTES do loudnorm: no ffmpeg 6.1, "areverse → loudnorm → aresample" pode travar
    // para sempre (visto com áudio de 24 kHz). Reamostrar antes evita o travamento; o de depois
    // traz de volta a 48 kHz (o loudnorm dinâmico sai a 192 kHz).
    "-af", `${corte},areverse,${corte},areverse,aresample=48000,loudnorm=I=${alvoLufs}:TP=-1.5:LRA=11,aresample=48000`,
    "-ac", "2", "-c:a", "pcm_s16le", saida,
  ]);
  return { arquivo: saida, duracaoMs: (await sondar(saida)).duracaoMs };
}

/** 2ª passada: acelera (se preciso) e aplica fades nas pontas. */
export async function finalizarClipe(entrada: string, atempo: number, duracaoFinalMs: number, pasta: string, nome: string): Promise<string> {
  const saida = join(pasta, `${nome}.final.wav`);
  const fade = FADE_MS / 1000;
  const fim = Math.max(0, duracaoFinalMs / 1000 - fade);
  const filtros = [
    ...(atempo !== 1 ? [`atempo=${atempo}`] : []),
    `afade=t=in:d=${fade}`,
    `afade=t=out:st=${fim.toFixed(3)}:d=${fade}`,
  ];
  await ffmpeg(["-i", entrada, "-af", filtros.join(","), "-ar", "48000", "-ac", "2", "-c:a", "pcm_s16le", saida]);
  return saida;
}
