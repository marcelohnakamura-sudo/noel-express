/**
 * Worker de renderização: consome jobs_render (Postgres) e entrega os vídeos.
 * Fluxo: docs/ENTENDIMENTO.md, §4, etapa B.
 *   pnpm --filter @noel/worker start
 */
import "./env";
import { hostname } from "node:os";
import { CANAL_FILA, concluirJob, criarConexao, expirarPedidos, falharJob, pegarProximoJob, registrarCacheTTS, type JobRender } from "@noel/db";
import type { Roteiro } from "@noel/core";
import { renderizarPedido } from "./render/renderizar";
import { carregarRoteiro } from "./roteiro";
import { criarStorage } from "./storage";
import { criarTTS } from "./tts";

const CONCORRENCIA = Math.max(1, Number(process.env.WORKER_CONCORRENCIA ?? 2));
const ESPERA_SEM_JOB_MS = 5000;
const workerId = `${hostname()}-${process.pid}`;

const sql = criarConexao(undefined, { max: CONCORRENCIA + 2 });
const storage = criarStorage();
const tts = await criarTTS();
const roteiros = new Map<string, Promise<Roteiro>>();
let ativo = true;
const dormindo = new Set<() => void>();
const acordarTodos = () => dormindo.forEach((f) => f());

function log(msg: string, extra: Record<string, unknown> = {}) {
  // Sem nome de criança nem e-mail no log (LGPD): só ids.
  console.log(JSON.stringify({ t: new Date().toISOString(), worker: workerId, msg, ...extra }));
}

function roteiro(versao: string) {
  if (!roteiros.has(versao)) roteiros.set(versao, carregarRoteiro(versao));
  return roteiros.get(versao)!;
}

async function processar(job: JobRender) {
  log("render:inicio", { pedido: job.pedidoId, tentativa: job.tentativas });
  try {
    const r = await renderizarPedido(
      { nome: job.nomeCrianca, presenteador: job.presenteador ?? undefined, destino: `pedidos/${job.pedidoId}/video.mp4` },
      await roteiro(job.roteiroVersao),
      { storage, tts, aoGerar: async (f) => void (await registrarCacheTTS(sql, { ...f, origem: "sob_demanda" })) },
    );
    await concluirJob(sql, job, { videoCaminho: r.caminho, duracaoMs: r.duracaoMs, tempoMs: r.tempoMs });
    log("render:pronto", { pedido: job.pedidoId, tempoMs: r.tempoMs, slots: r.slots.map((s) => ({ id: s.slotId, cache: s.deCache, voz: s.vozHash, fallback: s.fallback })) });
    // E6: enviar o e-mail "seu vídeo está pronto" com o link mágico.
  } catch (e) {
    const erro = e instanceof Error ? e.message : String(e);
    const destino = await falharJob(sql, job, erro);
    log(`render:${destino}`, { pedido: job.pedidoId, erro: erro.slice(0, 300) });
  }
}

async function laco(n: number) {
  while (ativo) {
    const job = await pegarProximoJob(sql, `${workerId}#${n}`).catch((e) => {
      log("fila:erro", { erro: String(e) });
      return null;
    });
    if (job) {
      await processar(job);
      continue;
    }
    await new Promise<void>((ok) => {
      const fim = () => {
        clearTimeout(t);
        dormindo.delete(fim);
        ok();
      };
      const t = setTimeout(fim, ESPERA_SEM_JOB_MS);
      dormindo.add(fim);
    });
  }
}

await sql.listen(CANAL_FILA, acordarTodos);
const expirar = setInterval(() => void expirarPedidos(sql).catch(() => {}), 60_000);

for (const sinal of ["SIGINT", "SIGTERM"] as const) {
  process.on(sinal, () => {
    log("encerrando (termina os renders em andamento)");
    ativo = false;
    acordarTodos();
  });
}

log("worker no ar", { concorrencia: CONCORRENCIA });
await Promise.all(Array.from({ length: CONCORRENCIA }, (_, i) => laco(i)));
clearInterval(expirar);
await sql.end();
