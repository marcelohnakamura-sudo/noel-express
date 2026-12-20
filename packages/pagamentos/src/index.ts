import { ProvedorPixFalso } from "./falso";
import { ProvedorMercadoPago } from "./mercadopago";
import type { ProvedorPix } from "./tipos";

export * from "./tipos";
export { ProvedorMercadoPago, validarAssinaturaMP, mapearStatusMP, formatarDataMP } from "./mercadopago";
export { ProvedorPixFalso, ehPixFalso } from "./falso";

/**
 * PIX_PROVEDOR=falso        → simulado (padrão no desenvolvimento)
 * PIX_PROVEDOR=mercadopago  → PIX_MP_ACCESS_TOKEN + PIX_MP_SEGREDO_WEBHOOK
 *                             (credenciais de TESTE no desenvolvimento; de produção só no go-live)
 */
export function criarProvedorPix(env: Record<string, string | undefined> = process.env): ProvedorPix {
  const provedor = env.PIX_PROVEDOR ?? "falso";
  if (provedor === "mercadopago") {
    return new ProvedorMercadoPago({
      accessToken: env.PIX_MP_ACCESS_TOKEN ?? "",
      segredoWebhook: env.PIX_MP_SEGREDO_WEBHOOK ?? "",
    });
  }
  if (provedor === "falso") {
    if (env.NODE_ENV === "production") {
      throw new Error("Pix simulado não pode rodar em produção");
    }
    // Caminho relativo ao diretório do processo (o site). Só desenvolvimento.
    return new ProvedorPixFalso(env.PIX_FALSO_ARQUIVO ?? ".render/pix-falso.json");
  }
  throw new Error(`PIX_PROVEDOR desconhecido: ${provedor}`);
}
