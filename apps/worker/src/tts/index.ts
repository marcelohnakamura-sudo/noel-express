/**
 * Adaptador de TTS + cache (docs/ENTENDIMENTO.md, §6).
 * O provedor real entra na E2, depois que o dono escolher a voz no teste cego
 * (docs/teste-cego-voz/). Até lá, o provedor "falso" gera um tom com a duração
 * aproximada da fala, para exercitar o pipeline sem conta e sem custo.
 */
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { semAcento } from "@noel/core";
import { ffmpeg } from "../ffmpeg";
import type { Storage } from "../storage";

export interface ItemLote {
  texto: string;
  destino: string;
}

export interface ProvedorTTS {
  /** Identifica provedor + voz + modelo + parâmetros. Mudou qualquer um → cache novo. */
  readonly vozHash: string;
  /** Sintetiza o texto em um arquivo de áudio local (qualquer formato que o ffmpeg leia). */
  sintetizar(texto: string, destino: string): Promise<void>;
  /** Opcional: muitas frases de uma vez (o TTS local carrega o modelo uma vez só). */
  sintetizarLote?(itens: ItemLote[], aoConcluir?: (i: number, ok: boolean) => void): Promise<{ ok: boolean; erro?: string }[]>;
  descricao?(): string;
  /** Opcional: libera recursos (o TTS local persistente encerra o processo do modelo). */
  encerrar?(): void;
}

/** Trava por chave entre instâncias (no worker: travaPostgres de @noel/db). */
export type TravaFrase = <T>(chave: string, fn: () => Promise<T>) => Promise<T>;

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

export const PROVEDORES_TTS = ["falso", "local", "elevenlabs", "azure", "openai"] as const;
export type NomeProvedorTTS = (typeof PROVEDORES_TTS)[number];

/**
 * Como criarTTS, mas a voz de referência da clonagem pode vir do Storage (D-006: no Cloud Run
 * não há o arquivo local). TTS_LOCAL_REFERENCIA_STORAGE = caminho no bucket (ex.:
 * roteiros/v1/audio/referencia-voz.wav). O vozHash usa o conteúdo do arquivo: o mesmo arquivo
 * do banco de nomes dá o mesmo vozHash, então nomes do banco e nomes novos são a mesma voz.
 */
export async function criarTTSComStorage(storage: Storage, env: Record<string, string | undefined> = process.env): Promise<ProvedorTTS> {
  const ref = env.TTS_LOCAL_REFERENCIA_STORAGE;
  if ((env.TTS_PROVEDOR ?? "falso") === "local" && ref) {
    const local = await storage.paraLocal(ref, env.CACHE_PASTA ?? join(tmpdir(), "noel-cache"));
    env = { ...env, TTS_LOCAL_REFERENCIA: local };
  }
  return criarTTS(env as NodeJS.ProcessEnv);
}

/** TTS_PROVEDOR escolhe a voz de produção (a vencedora do teste cego). */
export async function criarTTS(env = process.env, provedor = env.TTS_PROVEDOR ?? "falso"): Promise<ProvedorTTS> {
  switch (provedor) {
    case "falso":
      return new TTSFalso();
    case "local":
      return new (await import("./provedores/local")).TTSLocal(env);
    case "elevenlabs":
      return new (await import("./provedores/elevenlabs")).TTSElevenLabs(env);
    case "azure":
      return new (await import("./provedores/azure")).TTSAzure(env);
    case "openai":
      return new (await import("./provedores/openai")).TTSOpenAI(env);
    default:
      throw new Error(`TTS_PROVEDOR desconhecido: ${provedor} (opções: ${PROVEDORES_TTS.join(", ")})`);
  }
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

export interface FraseResolvida {
  arquivo: string;
  deCache: boolean;
  /** Voz que gravou o áudio usado (pode ser uma voz compatível do banco inicial). */
  vozHash: string;
  /** Caminho no storage (chave do cache). */
  caminho: string;
}

/**
 * Devolve o áudio da frase: procura no cache em cada voz permitida pelo roteiro
 * (voz mestre primeiro, depois as compatíveis aprovadas); se não achar (cache miss, D-006),
 * gera com o TTS principal e grava no cache. O registro na tabela tts_cache é feito
 * por quem chama (o worker sabe o pedido e tem o banco).
 *
 * Nome novo gera UMA vez só: chamadas simultâneas no mesmo processo compartilham a mesma
 * geração e, entre instâncias, a `trava` (advisory lock no Postgres) serializa; quem chega
 * depois confere o cache de novo e usa o que ficou pronto.
 */
export async function resolverFrase(
  tts: ProvedorTTS,
  storage: Storage,
  chave: ChaveCache,
  pastaTemp: string,
  vozesPermitidas: string[] = [tts.vozHash],
  opcoes: { trava?: TravaFrase } = {},
): Promise<FraseResolvida> {
  for (const voz of vozesPermitidas) {
    const caminho = caminhoNoCache(voz, chave);
    if (await storage.existe(caminho)) return { arquivo: await storage.paraLocal(caminho, pastaTemp), deCache: true, vozHash: voz, caminho };
  }
  const caminho = caminhoNoCache(tts.vozHash, chave);
  // Por provedor (= por instância do worker): chamadas simultâneas compartilham a geração.
  const emAndamento = geracoesEmAndamento.get(tts) ?? new Map<string, Promise<boolean>>();
  geracoesEmAndamento.set(tts, emAndamento);
  let geracao = emAndamento.get(caminho);
  if (!geracao) {
    const bruto = join(pastaTemp, `tts-${createHash("sha1").update(caminho).digest("hex").slice(0, 10)}.wav`);
    const gerar = async () => {
      if (await storage.existe(caminho)) return true; // outra instância gerou enquanto esperávamos a trava
      await gerarNoCache(tts, storage, chave.texto, caminho, bruto);
      return false;
    };
    geracao = (opcoes.trava ? opcoes.trava(`tts:${caminho}`, gerar) : gerar()).finally(() => emAndamento.delete(caminho));
    emAndamento.set(caminho, geracao);
  }
  const deCache = await geracao;
  return { arquivo: await storage.paraLocal(caminho, pastaTemp), deCache, vozHash: tts.vozHash, caminho };
}

const geracoesEmAndamento = new WeakMap<ProvedorTTS, Map<string, Promise<boolean>>>();

/** Sintetiza, padroniza (WAV PCM 48 kHz mono) e grava no storage. */
export async function gerarNoCache(tts: ProvedorTTS, storage: Storage, texto: string, caminho: string, localWav: string): Promise<void> {
  const tmp = `${localWav}.orig`;
  await tts.sintetizar(texto, tmp);
  await padronizarParaCache(tmp, localWav);
  await storage.salvar(localWav, caminho);
}

export async function padronizarParaCache(entrada: string, saidaWav: string): Promise<void> {
  await ffmpeg(["-i", entrada, "-ar", "48000", "-ac", "1", "-c:a", "pcm_s16le", saidaWav]);
}
