/**
 * Adaptador de TTS + cache (docs/ENTENDIMENTO.md, §6).
 * O provedor real entra na E2, depois que o dono escolher a voz no teste cego
 * (docs/teste-cego-voz/). Até lá, o provedor "falso" gera um tom com a duração
 * aproximada da fala, para exercitar o pipeline sem conta e sem custo.
 */
import { createHash } from "node:crypto";
import { join } from "node:path";
import { semAcento } from "@noel/core";
import { ffmpeg } from "../ffmpeg";
import type { Storage } from "../storage";

export interface ProvedorTTS {
  /** Identifica provedor + voz + modelo + parâmetros. Mudou qualquer um → cache novo. */
  readonly vozHash: string;
  /** Sintetiza o texto em um arquivo de áudio local (qualquer formato que o ffmpeg leia). */
  sintetizar(texto: string, destino: string): Promise<void>;
}

/** Tom com "sílabas" (tremolo), ~65 ms por caractere, com 120 ms de silêncio nas pontas. */
export class TTSFalso implements ProvedorTTS {
  readonly vozHash = "falso-v1";
  async sintetizar(texto: string, destino: string): Promise<void> {
    const dur = Math.max(0.3, texto.length * 0.065);
    const freq = 140 + (parseInt(createHash("sha1").update(texto).digest("hex").slice(0, 2), 16) % 60);
    await ffmpeg([
      "-f", "lavfi", "-i", `sine=f=${freq}:d=${dur.toFixed(3)}:sample_rate=24000`,
      "-af", "tremolo=f=5:d=0.7,volume=0.5,adelay=120,apad=pad_dur=0.12",
      "-ac", "1", "-f", "wav", destino,
    ]);
  }
}

export function criarTTS(env = process.env): ProvedorTTS {
  const provedor = env.TTS_PROVEDOR ?? "falso";
  if (provedor === "falso") return new TTSFalso();
  throw new Error(`TTS_PROVEDOR "${provedor}" ainda não implementado (E2, após a escolha da voz)`);
}

export interface ChaveCache {
  roteiro: string;
  slotId: string;
  texto: string;
}

/** Caminho determinístico no storage: tts-cache/<voz>/<roteiro>/<slot>/<texto-legível>-<hash>.wav */
export function caminhoNoCache(vozHash: string, c: ChaveCache): string {
  const hash = createHash("sha256").update([vozHash, c.roteiro, c.slotId, c.texto].join("\u0000")).digest("hex").slice(0, 16);
  const legivel = semAcento(c.texto).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "x";
  const voz = vozHash.replace(/[^a-zA-Z0-9_.-]/g, "_");
  return `tts-cache/${voz}/${c.roteiro}/${c.slotId}/${legivel}-${hash}.wav`;
}

/**
 * Devolve o áudio bruto da frase (do cache, ou gera e grava no cache).
 * O registro na tabela tts_cache (revisado/não revisado) entra junto com o painel (E7).
 */
export async function resolverFrase(
  tts: ProvedorTTS,
  storage: Storage,
  chave: ChaveCache,
  pastaTemp: string,
): Promise<{ arquivo: string; deCache: boolean }> {
  const caminho = caminhoNoCache(tts.vozHash, chave);
  if (await storage.existe(caminho)) return { arquivo: await storage.paraLocal(caminho, pastaTemp), deCache: true };
  const bruto = join(pastaTemp, `tts-${createHash("sha1").update(caminho).digest("hex").slice(0, 10)}.wav`);
  const tmp = `${bruto}.orig.wav`;
  await tts.sintetizar(chave.texto, tmp);
  // Padroniza o que vai para o cache: WAV PCM 48 kHz mono.
  await ffmpeg(["-i", tmp, "-ar", "48000", "-ac", "1", "-c:a", "pcm_s16le", bruto]);
  await storage.salvar(bruto, caminho);
  return { arquivo: await storage.paraLocal(caminho, pastaTemp), deCache: false };
}
