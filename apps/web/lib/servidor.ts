/**
 * Dependências do lado do servidor (nunca importar em componente "use client").
 * Instâncias guardadas em globalThis para sobreviver ao hot reload do `next dev`.
 */
import "server-only";
import { criarConexao, type Conexao } from "@noel/db";
import { criarProvedorPix, type ProvedorPix } from "@noel/pagamentos";

const g = globalThis as unknown as { __noelSql?: Conexao; __noelPix?: ProvedorPix };

export function db(): Conexao {
  g.__noelSql ??= criarConexao();
  return g.__noelSql;
}

export function pix(): ProvedorPix {
  g.__noelPix ??= criarProvedorPix();
  return g.__noelPix;
}

/** Preço em centavos. É decisão do dono (plano §5.3): em produção precisa estar no .env. */
export function precoCentavos(): number {
  const v = Number(process.env.PRECO_CENTAVOS);
  if (Number.isInteger(v) && v > 0) return v;
  if (process.env.NODE_ENV === "production") throw new Error("PRECO_CENTAVOS não definido");
  return 100; // R$ 1,00 — valor de TESTE para desenvolvimento, não é preço
}

export const roteiroAtual = () => process.env.ROTEIRO_VERSAO ?? "dev";

/** Validade do Pix: 30 min (o comprador está com o celular na mão). */
export const VALIDADE_PIX_MS = 30 * 60 * 1000;

/** URL do webhook: só HTTPS público (o provedor não alcança localhost). */
export function urlWebhook(): string | undefined {
  const base = process.env.URL_PUBLICA ?? "";
  return base.startsWith("https://") ? `${base.replace(/\/$/, "")}/api/webhooks/pix` : undefined;
}
