// Dá tempo ao gatilho do worker (after) de esperar o render; ver lib/worker.ts.
export const maxDuration = 60;

import { NextResponse } from "next/server";
import { buscarPedido } from "@noel/db";
import { ehPixFalso } from "@noel/pagamentos";
import { db, pix } from "@/lib/servidor";

/**
 * SÓ DESENVOLVIMENTO: simula o pagamento do Pix de um pedido e entrega a
 * notificação pelo MESMO caminho do webhook real (assinatura → consulta → confirmação).
 */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const provedor = pix();
  if (!ehPixFalso(provedor) || process.env.NODE_ENV === "production") {
    return NextResponse.json({ erro: "indisponível" }, { status: 404 });
  }
  const { id } = await ctx.params;
  const p = await buscarPedido(db(), id);
  if (!p?.pix_txid) return NextResponse.json({ erro: "pedido sem cobrança" }, { status: 404 });
  const notificacao = provedor.simularPagamento(p.pix_txid);
  const resp = await fetch(new URL("/api/webhooks/pix", req.url), { method: "POST", headers: notificacao.headers, body: notificacao.corpo });
  return NextResponse.json(await resp.json(), { status: resp.status });
}
