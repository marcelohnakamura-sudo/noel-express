import { join } from "node:path";
import { ffmpeg, sondar } from "../ffmpeg";
import { FADE_MS } from "./plano";
import { filtroVoz } from "./voz";

/**
 * 1ª passada: corta silêncio das pontas, aplica a cadeia de voz do roteiro (a MESMA da
 * narração) e normaliza a loudness para o alvo. Saída: WAV 48 kHz estéreo.
 */
export async function normalizarClipe(
  entrada: string,
  alvoLufs: number,
  pasta: string,
  nome: string,
  cadeiaVoz?: string,
): Promise<{ arquivo: string; duracaoMs: number }> {
  const saida = join(pasta, `${nome}.norm.wav`);
  await ffmpeg(["-i", entrada, "-af", filtroVoz(alvoLufs, cadeiaVoz), "-ac", "2", "-c:a", "pcm_s16le", saida]);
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
