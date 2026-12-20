/**
 * Worker em modo HTTP para o Google Cloud Run (D-005): escala a zero, acorda por evento.
 *
 *   POST /processar  chamado pelo site logo depois de confirmar um pagamento
 *   POST /varrer     chamado pelo Cloud Scheduler a cada 2 min: expira Pix vencidos, agenda o
 *                    vídeo genérico dos pedidos em erro há mais que o prazo de resgate (D-007) e
 *                    processa o que ficou parado (gatilho perdido, falha, retentativa agendada)
 *   GET  /saude      verificação simples (sem token)
 *
 * As duas rotas exigem "Authorization: Bearer <WORKER_TOKEN>". Configuração recomendada do
 * serviço: concorrência 1, 4 vCPU, 12 GiB (D-006), tempo-limite 15 min, mínimo 0 e máximo 3 instâncias
 * (docs/deploy.md). A resposta só sai depois do trabalho: o Cloud Run só garante CPU durante a
 * requisição.
 *   pnpm --filter @noel/worker servidor   (local: PORT=8080)
 */
import "./env";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { timingSafeEqual } from "node:crypto";
import { criarConexao, expirarPedidos } from "@noel/db";
import { agendarGenericos, drenarFila, log as logBase, workerIdPadrao, type Contexto } from "./processar";
import { criarStorage } from "./storage";
import { criarTTSComStorage } from "./tts";

const TOKEN = process.env.WORKER_TOKEN ?? "";
if (TOKEN.length < 32) throw new Error("WORKER_TOKEN ausente ou curto demais (mínimo 32 caracteres; gere com: openssl rand -hex 32)");
// Voz falsa (tom) não pode chegar a cliente: na imagem de produção, exige liberação explícita
// (só para ensaio). Nomes fora do banco são gerados aqui mesmo com o modelo local (D-006).
if (process.env.NODE_ENV === "production" && (process.env.TTS_PROVEDOR ?? "falso") === "falso" && process.env.WORKER_PERMITIR_TTS_FALSO !== "1")
  throw new Error("TTS_PROVEDOR=falso em produção: defina o provedor real ou WORKER_PERMITIR_TTS_FALSO=1 (só ensaio)");
const PORTA = Number(process.env.PORT ?? 8080);
// Prazo de uma requisição: abaixo do tempo-limite do Cloud Run (15 min) com folga.
const PRAZO_MS = Number(process.env.WORKER_PRAZO_MS ?? 12 * 60_000);
const MAX_JOBS = Number(process.env.WORKER_MAX_JOBS_POR_CHAMADA ?? 20);

const workerId = workerIdPadrao();
const storage = criarStorage();
// D-006: com TTS_PROVEDOR=local, nome novo é gerado aqui (modelo carregado uma vez por instância).
const ctx: Contexto = { sql: criarConexao(undefined, { max: 4 }), storage, tts: await criarTTSComStorage(storage), workerId };
const log = (msg: string, extra: Record<string, unknown> = {}) => logBase(workerId, msg, extra);

function autorizado(req: IncomingMessage): boolean {
  const recebido = Buffer.from((req.headers.authorization ?? "").replace(/^Bearer\s+/i, ""));
  const esperado = Buffer.from(TOKEN);
  return recebido.length === esperado.length && timingSafeEqual(recebido, esperado);
}

function responder(res: ServerResponse, status: number, corpo: unknown) {
  res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(corpo));
}

// Uma drenagem por vez nesta instância (no Cloud Run a concorrência já é 1; localmente evita
// trabalho duplicado). Uma chamada que chega durante outra pega carona no resultado.
let emAndamento: ReturnType<typeof drenarFila> | null = null;
function drenar() {
  emAndamento ??= drenarFila(ctx, { maxJobs: MAX_JOBS, prazoMs: PRAZO_MS }).finally(() => (emAndamento = null));
  return emAndamento;
}

const servidor = createServer(async (req, res) => {
  const rota = `${req.method} ${(req.url ?? "").split("?")[0]}`;
  try {
    if (rota === "GET /saude") return responder(res, 200, { ok: true });
    if (rota !== "POST /processar" && rota !== "POST /varrer") return responder(res, 404, { erro: "rota desconhecida" });
    if (!autorizado(req)) return responder(res, 401, { erro: "não autorizado" });
    req.resume(); // corpo ignorado: o gatilho só diz "há trabalho"; a fila diz qual
    const varrer = rota === "POST /varrer";
    const expirados = varrer ? await expirarPedidos(ctx.sql) : 0;
    const genericos = varrer ? await agendarGenericos(ctx) : 0;
    const r = await drenar();
    log(varrer ? "varredura" : "gatilho", { ...r, expirados, genericos });
    return responder(res, 200, { ...r, expirados, genericos });
  } catch (e) {
    log("erro", { rota, erro: String(e).slice(0, 300) });
    return responder(res, 500, { erro: "falha interna" });
  }
});

servidor.listen(PORTA, () => log("worker http no ar", { porta: PORTA }));
process.on("SIGTERM", () => {
  // O Cloud Run manda SIGTERM ao desligar a instância; a requisição em andamento termina antes.
  servidor.close(() => {
    ctx.tts.encerrar?.();
    void ctx.sql.end().finally(() => process.exit(0));
  });
});
