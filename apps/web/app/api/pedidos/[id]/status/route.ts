// Dá tempo ao gatilho do worker (after) de esperar o render; ver lib/worker.ts.
export const maxDuration = 60;

import { NextResponse } from "next/server";
import { buscarPedido } from "@noel/db";
import { conciliar } from "@/lib/pagamento";
import { db } from "@/lib/servidor";

/** Status do pedido para a tela de pagamento. Não devolve dados pessoais. */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  let p = await buscarPedido(db(), id);
  if (!p) return NextResponse.json({ erro: "pedido não encontrado" }, { status: 404 });
  if (p.status === "aguardando_pagamento") {
    await conciliar(p);
    p = (await buscarPedido(db(), id))!;
  }
  return NextResponse.json({ status: p.status }, { headers: { "Cache-Control": "no-store" } });
}
