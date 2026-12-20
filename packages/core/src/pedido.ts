/**
 * Ciclo de vida de um pedido (ver docs/plano-de-trabalho.md, "Modelo de dados").
 */
export const STATUS_PEDIDO = [
  "aguardando_pagamento",
  "pago",
  "na_fila",
  "renderizando",
  "pronto",
  "erro",
  "expirado",
] as const;

export type StatusPedido = (typeof STATUS_PEDIDO)[number];

/** Transições permitidas. Qualquer outra é bug e deve ser recusada. */
export const TRANSICOES: Record<StatusPedido, readonly StatusPedido[]> = {
  aguardando_pagamento: ["pago", "expirado"],
  pago: ["na_fila"],
  na_fila: ["renderizando"],
  renderizando: ["pronto", "erro", "na_fila"],
  pronto: ["na_fila"], // "renderizar de novo" pelo painel
  erro: ["na_fila"],
  // Pix pago depois do prazo ainda é dinheiro do cliente: entrega o vídeo.
  expirado: ["pago"],
};

export function podeTransicionar(de: StatusPedido, para: StatusPedido): boolean {
  return TRANSICOES[de].includes(para);
}
