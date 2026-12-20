/**
 * Processamento de notificações de pagamento, comum ao webhook, à conciliação
 * ativa (tela de pagamento consultando) e à simulação de desenvolvimento.
 * Nunca confia no corpo do webhook: sempre consulta o provedor.
 */
import "server-only";
import { anotarResultadoEvento, confirmarPagamento, registrarEvento, reservarConsulta, type Pedido } from "@noel/db";
import type { NotificacaoPagamento } from "@noel/pagamentos";
import { db, pix } from "./servidor";
import { acordarWorker } from "./worker";

export async function processarNotificacao(n: NotificacaoPagamento, payload: unknown): Promise<string> {
  const provedor = pix();
  const nova = await registrarEvento(db(), provedor.nome, n.idNotificacao, n.idExterno, payload);
  if (!nova) return "notificacao_repetida";
  const resultado = await confirmarSeAprovado(n.idExterno);
  await anotarResultadoEvento(db(), provedor.nome, n.idNotificacao, resultado);
  return resultado;
}

async function confirmarSeAprovado(idExterno: string): Promise<string> {
  const provedor = pix();
  const s = await provedor.consultar(idExterno);
  if (s.status !== "aprovado") return `status_${s.status}`;
  if (!s.pedidoId) return "sem_referencia";
  const r = await confirmarPagamento(db(), { pedidoId: s.pedidoId, provedor: provedor.nome, idExterno: s.idExterno, valorCentavos: s.valorCentavos });
  if (r === "confirmado") acordarWorker(`pagamento ${s.pedidoId}`);
  return r;
}

/**
 * Conciliação ativa: se o webhook atrasar ou se perder, a própria tela de
 * pagamento (que consulta o status a cada poucos segundos) pergunta ao provedor.
 * No máximo uma consulta a cada 15 s por pedido.
 */
export async function conciliar(p: Pedido): Promise<void> {
  if (p.status !== "aguardando_pagamento" || !p.pix_txid || p.pix_provedor !== pix().nome) return;
  if (!(await reservarConsulta(db(), p.id))) return;
  try {
    await confirmarSeAprovado(p.pix_txid);
  } catch (e) {
    console.error("conciliação falhou", { pedido: p.id, erro: String(e) });
  }
}
