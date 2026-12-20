/**
 * Gatilho do worker no Cloud Run (D-005). Chamado quando confirmarPagamento devolve "confirmado".
 * Sem WORKER_URL (desenvolvimento), não faz nada: o worker local acorda por LISTEN/NOTIFY.
 *
 * Roda em after(): a resposta ao webhook/tela sai na hora e a chamada continua em segundo plano
 * (na Vercel, a função fica viva até terminar ou até o maxDuration da rota). O worker só
 * responde depois de renderizar (~25 s), porque o Cloud Run só garante CPU durante a requisição.
 * Se a chamada cair ou estourar o tempo, nada se perde: o job está na fila e a varredura do
 * Cloud Scheduler (a cada 2 min) o pega.
 */
import "server-only";
import { after } from "next/server";

const ESPERA_MS = Number(process.env.WORKER_GATILHO_ESPERA_MS ?? 55_000);

export function acordarWorker(motivo: string): void {
  const url = process.env.WORKER_URL;
  const token = process.env.WORKER_TOKEN;
  if (!url) return;
  if (!token) {
    console.error("WORKER_URL definido sem WORKER_TOKEN: gatilho ignorado (a varredura cobre)");
    return;
  }
  after(async () => {
    try {
      const r = await fetch(`${url.replace(/\/$/, "")}/processar`, {
        method: "POST",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: JSON.stringify({ motivo }),
        signal: AbortSignal.timeout(ESPERA_MS),
      });
      if (!r.ok) console.error("gatilho do worker respondeu", r.status);
    } catch (e) {
      console.warn("gatilho do worker sem resposta (a varredura cobre)", String(e).slice(0, 200));
    }
  });
}
