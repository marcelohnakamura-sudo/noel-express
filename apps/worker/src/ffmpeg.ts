import { spawn } from "node:child_process";

export class ErroFfmpeg extends Error {
  constructor(
    message: string,
    readonly stderr: string,
  ) {
    super(message);
  }
}

/** Tempo máximo de uma chamada (ms). Um ffmpeg travado não pode prender o worker para sempre. */
export const TEMPO_LIMITE_FFMPEG_MS = Number(process.env.FFMPEG_TEMPO_LIMITE_MS ?? 10 * 60_000);

/** Executa um binário (ffmpeg/ffprobe) e devolve stdout e stderr; erro inclui o fim do stderr. */
export function executar(
  binario: string,
  args: string[],
  tempoLimiteMs = TEMPO_LIMITE_FFMPEG_MS,
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const p = spawn(binario, args, { stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    let err = "";
    let estourou = false;
    const relogio = setTimeout(() => {
      estourou = true;
      p.kill("SIGKILL");
    }, tempoLimiteMs);
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (err += d));
    p.on("error", (e) => {
      clearTimeout(relogio);
      reject(e);
    });
    p.on("close", (codigo) => {
      clearTimeout(relogio);
      if (estourou) reject(new ErroFfmpeg(`${binario} passou de ${tempoLimiteMs} ms e foi interrompido`, err));
      else if (codigo === 0) resolve({ stdout: out, stderr: err });
      else reject(new ErroFfmpeg(`${binario} saiu com código ${codigo}: ${err.slice(-800)}`, err));
    });
  });
}

export async function ffmpeg(args: string[]): Promise<void> {
  await executar("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...args]);
}

export interface InfoMidia {
  duracaoMs: number;
  video?: { codec: string; largura: number; altura: number; fps: number };
  audio?: { codec: string; taxa: number; canais: number };
}

export async function sondar(arquivo: string): Promise<InfoMidia> {
  const { stdout: json } = await executar("ffprobe", [
    "-v", "error", "-print_format", "json", "-show_format", "-show_streams", arquivo,
  ]);
  const d = JSON.parse(json) as {
    format: { duration?: string };
    streams: { codec_type: string; codec_name: string; width?: number; height?: number; r_frame_rate?: string; sample_rate?: string; channels?: number }[];
  };
  const v = d.streams.find((s) => s.codec_type === "video");
  const a = d.streams.find((s) => s.codec_type === "audio");
  const [n, den] = (v?.r_frame_rate ?? "0/1").split("/").map(Number);
  return {
    duracaoMs: Math.round(Number(d.format.duration ?? 0) * 1000),
    video: v && { codec: v.codec_name, largura: v.width ?? 0, altura: v.height ?? 0, fps: den ? (n ?? 0) / den : 0 },
    audio: a && { codec: a.codec_name, taxa: Number(a.sample_rate ?? 0), canais: a.channels ?? 0 },
  };
}

/** Loudness integrada (LUFS, EBU R128) de um arquivo inteiro. */
export async function loudnessIntegradaLufs(arquivo: string): Promise<number> {
  const { stderr } = await executar("ffmpeg", ["-hide_banner", "-nostats", "-i", arquivo, "-vn", "-af", "ebur128", "-f", "null", "-"]);
  const resumo = stderr.slice(stderr.lastIndexOf("Summary:"));
  return Number(/I:\s+(-?[\d.]+) LUFS/.exec(resumo)?.[1] ?? NaN);
}

/** Trechos de silêncio [inicioMs, fimMs] de um áudio (abaixo de `limiarDb` por pelo menos `minimoMs`). */
export async function trechosDeSilencio(arquivo: string, limiarDb = -60, minimoMs = 200): Promise<[number, number][]> {
  const { stderr } = await executar("ffmpeg", [
    "-hide_banner", "-nostats", "-i", arquivo, "-vn", "-af", `silencedetect=n=${limiarDb}dB:d=${minimoMs / 1000}`, "-f", "null", "-",
  ]);
  const trechos: [number, number][] = [];
  let inicio: number | null = null;
  for (const m of stderr.matchAll(/silence_(start|end): (-?[\d.]+)/g)) {
    const t = Math.round(Number(m[2]) * 1000);
    if (m[1] === "start") inicio = t;
    else if (inicio !== null) {
      trechos.push([inicio, t]);
      inicio = null;
    }
  }
  if (inicio !== null) trechos.push([inicio, Number.POSITIVE_INFINITY]);
  return trechos;
}
