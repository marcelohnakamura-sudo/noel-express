/**
 * Processamento da fila, comum aos dois modos do worker:
 *   - index.ts: laço contínuo (desenvolvimento local; acorda por LISTEN/NOTIFY);
 *   - servidor-http.ts: Cloud Run (D-005), acordado por HTTP pelo site e pela varredura.
 * A fila no Postgres é a fonte da verdade: o job é pego com FOR UPDATE SKIP LOCKED e só
 * jobs não concluídos entram. Pedido pronto nunca renderiza duas vezes.
 */
import { hostname } from "node:os";
import {
  agendarGenericosVencidos, concluirJob, falharJob, MAX_TENTATIVAS, pegarProximoJob, registrarCacheTTS, RESGATE_PRAZO_MIN_PADRAO,
  travaPostgres, type Conexao, type JobRender,
} from "@noel/db";
import type { Roteiro } from "@noel/core";
import { ErroNomeNaoCabe, renderizarPedido } from "./render/renderizar";
import { carregarRoteiro } from "./roteiro";
import type { Storage } from "./storage";
import type { ProvedorTTS } from "./tts";

export interface Contexto {
  sql: Conexao;
  storage: Storage;
  tts: ProvedorTTS;
  workerId: string;
}

export const workerIdPadrao = () => `${hostname()}-${process.pid}`;

export function log(workerId: string, msg: string, extra: Record<string, unknown> = {}) {
  // Sem nome de criança nem e-mail no log (LGPD): só ids.
  console.log(JSON.stringify({ t: new Date().toISOString(), worker: workerId, msg, ...extra }));
}

const roteiros = new Map<string, Promise<Roteiro>>();
function roteiro(versao: string) {
  if (!roteiros.has(versao)) roteiros.set(versao, carregarRoteiro(versao).catch((e) => (roteiros.delete(versao), Promise.reject(e))));
  return roteiros.get(versao)!;
}

export async function processarJob(ctx: Contexto, job: JobRender): Promise<"pronto" | "reagendado" | "erro"> {
  log(ctx.workerId, "render:inicio", { pedido: job.pedidoId, tentativa: job.tentativas, generico: job.generico || undefined });
  try {
    const r = await renderizarPedido(
      { nome: job.nomeCrianca, presenteador: job.presenteador ?? undefined, destino: `pedidos/${job.pedidoId}/video.mp4`, generico: job.generico },
      await roteiro(job.roteiroVersao),
      {
        storage: ctx.storage,
        tts: ctx.tts,
        trava: travaPostgres(ctx.sql),
        aoGerar: async (f) => void (await registrarCacheTTS(ctx.sql, { ...f, origem: "sob_demanda" })),
      },
    );
    await concluirJob(ctx.sql, job, { videoCaminho: r.caminho, duracaoMs: r.duracaoMs, tempoMs: r.tempoMs });
    // D-007: o vídeo genérico gera aviso ao cliente (fila de avisos; e-mail quando houver provedor).
    if (job.generico) log(ctx.workerId, "aviso:cliente_video_generico", { pedido: job.pedidoId });
    log(ctx.workerId, "render:pronto", {
      pedido: job.pedidoId, tempoMs: r.tempoMs, generico: job.generico || undefined,
      slots: r.slots.map((s) => ({ id: s.slotId, cache: s.deCache, voz: s.vozHash, fallback: s.fallback })),
    });
    // E6: enviar o e-mail "seu vídeo está pronto" com o link do "meus vídeos".
    return "pronto";
  } catch (e) {
    const erro = e instanceof Error ? e.message : String(e);
    // D-007: nome longo demais não melhora com nova tentativa; vai direto para o resgate.
    const definitivo = e instanceof ErroNomeNaoCabe;
    const destino = await falharJob(ctx.sql, job, erro, MAX_TENTATIVAS, { definitivo });
    log(ctx.workerId, `render:${destino}`, { pedido: job.pedidoId, erro: erro.slice(0, 300), definitivo: definitivo || undefined });
    // D-007, passo 2: aviso ao dono (fila de avisos; sai no log até haver provedor de e-mail).
    if (destino === "erro") log(ctx.workerId, "aviso:dono_pedido_erro", { pedido: job.pedidoId, generico: job.generico || undefined });
    return destino;
  }
}

/**
 * Processa jobs disponíveis até a fila esvaziar, até `maxJobs` ou até o prazo acabar
 * (a requisição do Cloud Run tem tempo-limite). O que sobrar fica para o próximo gatilho
 * ou para a varredura.
 */
export async function drenarFila(ctx: Contexto, opcoes: { maxJobs: number; prazoMs: number }) {
  const inicio = Date.now();
  const r = { processados: 0, prontos: 0, reagendados: 0, erros: 0, motivoParada: "fila_vazia" as string };
  while (true) {
    if (r.processados >= opcoes.maxJobs) {
      r.motivoParada = "max_jobs";
      break;
    }
    if (Date.now() - inicio > opcoes.prazoMs) {
      r.motivoParada = "prazo";
      break;
    }
    const job = await pegarProximoJob(ctx.sql, ctx.workerId);
    if (!job) break;
    const destino = await processarJob(ctx, job);
    r.processados++;
    if (destino === "pronto") r.prontos++;
    else if (destino === "reagendado") r.reagendados++;
    else r.erros++;
  }
  return { ...r, tempoMs: Date.now() - inicio };
}

/** Prazo de resgate manual (D-007): RESGATE_PRAZO_MIN, padrão 120; 0 = vídeo genérico só manual. */
export function prazoResgateMin(env = process.env): number {
  const v = Number(env.RESGATE_PRAZO_MIN ?? RESGATE_PRAZO_MIN_PADRAO);
  return Number.isFinite(v) && v >= 0 ? v : RESGATE_PRAZO_MIN_PADRAO;
}

/** D-007, passo 4: põe na fila o vídeo genérico dos pedidos em erro há mais que o prazo. */
export async function agendarGenericos(ctx: Contexto, prazoMin = prazoResgateMin()): Promise<number> {
  const ids = await agendarGenericosVencidos(ctx.sql, prazoMin);
  for (const id of ids) log(ctx.workerId, "resgate:generico_agendado", { pedido: id, prazoMin });
  return ids.length;
}
