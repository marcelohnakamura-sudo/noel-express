// Dá tempo ao gatilho do worker (after) de esperar o render; ver lib/worker.ts.
export const maxDuration = 60;

import { NextResponse } from "next/server";
import { processarNotificacao } from "@/lib/pagamento";
import { pix } from "@/lib/servidor";

/**
 * Webhook do provedor Pix.
 * - assinatura inválida → 401 (e nada acontece);
 * - notificação válida → consulta o provedor e confirma de forma idempotente → 200;
 * - erro nosso (banco/provedor fora) → 500, para o provedor reenviar depois.
 */
export async function POST(req: Request) {
  const corpo = await req.text();
  const url = new URL(req.url);
  const r = pix().interpretarWebhook({ headers: req.headers, query: url.searchParams, corpo });
  if (r.tipo === "invalido") {
    console.warn("webhook Pix recusado", { motivo: r.motivo });
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  if (r.tipo === "ignorar") return NextResponse.json({ ok: true, ignorado: r.motivo });
  try {
    const resultado = await processarNotificacao(r.notificacao, safeJson(corpo));
    return NextResponse.json({ ok: true, resultado });
  } catch (e) {
    console.error("webhook Pix falhou", { pagamento: r.notificacao.idExterno, erro: String(e) });
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}

function safeJson(texto: string): unknown {
  try {
    return JSON.parse(texto);
  } catch {
    return { bruto: texto.slice(0, 2000) };
  }
}
