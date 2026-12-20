/**
 * Processamento da fila, comum aos dois modos do worker:
 *   - index.ts: laço contínuo (desenvolvimento local; acorda por LISTEN/NOTIFY);
 *   - servidor-http.ts: Cloud Run (D-005), acordado por HTTP pelo site e pela varredura.
 * A fila no Postgres é a fonte da verdade: o job é pego com FOR UPDATE SKIP LOCKED e só
 * jobs não concluídos entram. Pedido pronto nunca renderiza duas vezes.
 */
import { hostname } from "node:os";
import { concluirJob, falharJob, pegarProximoJob, registrarCacheTTS, travaPostgres, type Conexao, type JobRender } from "@noel/db";
import type { Roteiro } from "@noel/core";
import { renderizarPedido } from "./render/renderizar";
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
  log(ctx.workerId, "render:inicio", { pedido: job.pedidoId, tentativa: job.tentativas });
  try {
    const r = await renderizarPedido(
      { nome: job.nomeCrianca, presenteador: job.presenteador ?? undefined, destino: `pedidos/${job.pedidoId}/video.mp4` },
      await roteiro(job.roteiroVersao),
      {
        storage: ctx.storage,
        tts: ctx.tts,
        trava: travaPostgres(ctx.sql),
        aoGerar: async (f) => void (await registrarCacheTTS(ctx.sql, { ...f, origem: "sob_demanda" })),
      },
    );
    await concluirJob(ctx.sql, job, { videoCaminho: r.caminho, duracaoMs: r.duracaoMs, tempoMs: r.tempoMs });
    log(ctx.workerId, "render:pronto", {
      pedido: job.pedidoId, tempoMs: r.tempoMs,
      slots: r.slots.map((s) => ({ id: s.slotId, cache: s.deCache, voz: s.vozHash, fallback: s.fallback })),
    });
    // E6: enviar o e-mail "seu vídeo está pronto" com o link do "meus vídeos".
    return "pronto";
  } catch (e) {
    const erro = e instanceof Error ? e.message : String(e);
    const destino = await falharJob(ctx.sql, job, erro);
    log(ctx.workerId, `render:${destino}`, { pedido: job.pedidoId, erro: erro.slice(0, 300) });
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
