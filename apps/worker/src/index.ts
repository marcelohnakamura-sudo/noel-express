/**
 * Worker de renderização, modo LAÇO CONTÍNUO (desenvolvimento local e alternativa "sempre
 * ligado"): consome jobs_render e acorda por LISTEN/NOTIFY.
 * Em produção (D-005), o worker roda no Cloud Run em modo HTTP: src/servidor-http.ts.
 * Fluxo: docs/ENTENDIMENTO.md, §4, etapa B.
 *   pnpm --filter @noel/worker start
 */
import "./env";
import { CANAL_FILA, criarConexao, expirarPedidos, pegarProximoJob } from "@noel/db";
import { agendarGenericos, log as logBase, processarJob, workerIdPadrao } from "./processar";
import { criarStorage } from "./storage";
import { criarTTSComStorage } from "./tts";

const CONCORRENCIA = Math.max(1, Number(process.env.WORKER_CONCORRENCIA ?? 2));
const ESPERA_SEM_JOB_MS = 5000;
const workerId = workerIdPadrao();

const sql = criarConexao(undefined, { max: CONCORRENCIA + 2 });
const storage = criarStorage();
const tts = await criarTTSComStorage(storage);
let ativo = true;
const dormindo = new Set<() => void>();
const acordarTodos = () => dormindo.forEach((f) => f());
const log = (msg: string, extra: Record<string, unknown> = {}) => logBase(workerId, msg, extra);

async function laco(n: number) {
  while (ativo) {
    const job = await pegarProximoJob(sql, `${workerId}#${n}`).catch((e) => {
      log("fila:erro", { erro: String(e) });
      return null;
    });
    if (job) {
      await processarJob({ sql, storage, tts, workerId: `${workerId}#${n}` }, job);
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
// A cada minuto: expira Pix vencidos e agenda o vídeo genérico dos pedidos em erro há mais que o prazo (D-007).
const expirar = setInterval(() => {
  void expirarPedidos(sql).catch(() => {});
  void agendarGenericos({ sql, storage, tts, workerId }).catch((e) => log("resgate:erro", { erro: String(e) }));
}, 60_000);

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
tts.encerrar?.(); // depois que os renders em andamento terminaram
await sql.end();
