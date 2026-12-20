/**
 * Adaptador Pix do Mercado Pago (API de Pagamentos, HTTP puro, sem SDK).
 *
 * ATENÇÃO: escrito sem acesso à documentação oficial nesta sessão (rede
 * bloqueada). Os nomes de campos e o formato da assinatura seguem a API
 * pública conhecida, mas DEVEM ser conferidos na documentação e testados com
 * as credenciais de teste antes do go-live — checklist em
 * docs/pagamento-mercado-pago.md.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import {
  ErroProvedorPix,
  type Cobranca,
  type NovaCobranca,
  type ProvedorPix,
  type RequisicaoWebhook,
  type ResultadoWebhook,
  type SituacaoPagamento,
  type StatusPagamento,
} from "./tipos";

export interface ConfigMercadoPago {
  /** Access token (de teste ou de produção) da aplicação no painel do Mercado Pago. */
  accessToken: string;
  /** "Assinatura secreta" dos webhooks, gerada no painel ao configurar as notificações. */
  segredoWebhook: string;
  baseUrl?: string;
  fetch?: typeof fetch;
  /** Tempo máximo por chamada à API. */
  timeoutMs?: number;
}

/** Status do Mercado Pago → nosso status. */
export function mapearStatusMP(status: string): StatusPagamento {
  switch (status) {
    case "approved":
      return "aprovado";
    case "pending":
    case "in_process":
    case "authorized":
      return "pendente";
    case "rejected":
      return "recusado";
    case "cancelled": // Pix não pago até date_of_expiration
      return "cancelado";
    case "refunded":
    case "charged_back":
      return "estornado";
    default:
      return "desconhecido";
  }
}

/** Data no formato aceito pelo MP: 2026-12-23T12:00:00.000-03:00 (horário de Brasília). */
export function formatarDataMP(d: Date): string {
  const brasilia = new Date(d.getTime() - 3 * 60 * 60 * 1000);
  return brasilia.toISOString().replace("Z", "-03:00");
}

interface PagamentoMP {
  id: number | string;
  status: string;
  transaction_amount: number;
  external_reference?: string | null;
  date_of_expiration?: string | null;
  point_of_interaction?: {
    transaction_data?: { qr_code?: string; qr_code_base64?: string; ticket_url?: string };
  };
}

export class ProvedorMercadoPago implements ProvedorPix {
  readonly nome = "mercadopago";
  private readonly baseUrl: string;
  private readonly fetch: typeof fetch;

  constructor(private readonly cfg: ConfigMercadoPago) {
    if (!cfg.accessToken) throw new Error("Mercado Pago: access token ausente (PIX_MP_ACCESS_TOKEN)");
    this.baseUrl = cfg.baseUrl ?? "https://api.mercadopago.com";
    this.fetch = cfg.fetch ?? fetch;
  }

  private async chamar<T>(metodo: string, caminho: string, corpo?: unknown, extras: Record<string, string> = {}): Promise<T> {
    const resp = await this.fetch(`${this.baseUrl}${caminho}`, {
      method: metodo,
      headers: {
        Authorization: `Bearer ${this.cfg.accessToken}`,
        "Content-Type": "application/json",
        ...extras,
      },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
      signal: AbortSignal.timeout(this.cfg.timeoutMs ?? 15000),
    });
    const texto = await resp.text();
    let dados: unknown = null;
    try {
      dados = texto ? JSON.parse(texto) : null;
    } catch {
      dados = texto;
    }
    if (!resp.ok) throw new ErroProvedorPix(`Mercado Pago ${metodo} ${caminho} → HTTP ${resp.status}`, resp.status, dados);
    return dados as T;
  }

  async criarCobranca(c: NovaCobranca): Promise<Cobranca> {
    const corpo = {
      transaction_amount: Number((c.valorCentavos / 100).toFixed(2)),
      description: c.descricao,
      payment_method_id: "pix",
      payer: { email: c.emailPagador },
      external_reference: c.pedidoId,
      date_of_expiration: formatarDataMP(c.expiraEm),
      ...(c.urlNotificacao ? { notification_url: c.urlNotificacao } : {}),
    };
    // Mesmo pedido → mesma chave: um clique duplo não gera duas cobranças.
    const p = await this.chamar<PagamentoMP>("POST", "/v1/payments", corpo, { "X-Idempotency-Key": `pedido-${c.pedidoId}` });
    const td = p.point_of_interaction?.transaction_data;
    if (!td?.qr_code) throw new ErroProvedorPix("Mercado Pago não devolveu o código Pix (qr_code)", undefined, p);
    return {
      idExterno: String(p.id),
      status: mapearStatusMP(p.status),
      copiaECola: td.qr_code,
      qrCodeBase64: td.qr_code_base64 ?? null,
      urlInstrucoes: td.ticket_url ?? null,
      expiraEm: p.date_of_expiration ? new Date(p.date_of_expiration) : c.expiraEm,
    };
  }

  async consultar(idExterno: string): Promise<SituacaoPagamento> {
    if (!/^\d+$/.test(idExterno)) throw new ErroProvedorPix(`id de pagamento inválido: ${idExterno}`);
    const p = await this.chamar<PagamentoMP>("GET", `/v1/payments/${idExterno}`);
    return {
      idExterno: String(p.id),
      status: mapearStatusMP(p.status),
      statusOriginal: p.status,
      valorCentavos: Math.round(p.transaction_amount * 100),
      pedidoId: p.external_reference ?? null,
    };
  }

  interpretarWebhook(r: RequisicaoWebhook): ResultadoWebhook {
    let corpo: { type?: string; action?: string; id?: string | number; data?: { id?: string | number } } = {};
    try {
      corpo = r.corpo ? JSON.parse(r.corpo) : {};
    } catch {
      return { tipo: "invalido", motivo: "corpo não é JSON" };
    }
    const tipo = r.query.get("type") ?? corpo.type ?? r.query.get("topic");
    const dataId = r.query.get("data.id") ?? (corpo.data?.id != null ? String(corpo.data.id) : null);
    if (!dataId) return { tipo: "ignorar", motivo: "sem data.id" };

    const valida = validarAssinaturaMP({
      xSignature: r.headers.get("x-signature"),
      xRequestId: r.headers.get("x-request-id"),
      dataId,
      segredo: this.cfg.segredoWebhook,
    });
    if (!valida.ok) return { tipo: "invalido", motivo: valida.motivo };
    if (tipo !== "payment") return { tipo: "ignorar", motivo: `tipo ${tipo ?? "ausente"}` };

    const idNotificacao = r.headers.get("x-request-id") ?? (corpo.id != null ? String(corpo.id) : `${dataId}-${valida.ts}`);
    return { tipo: "pagamento", notificacao: { idNotificacao, idExterno: dataId } };
  }
}

/**
 * Validação da assinatura do webhook do Mercado Pago.
 * Header x-signature: "ts=<ts>,v1=<hmac>"; manifesto: "id:<data.id>;request-id:<x-request-id>;ts:<ts>;"
 * HMAC-SHA256 (hex) com a assinatura secreta. data.id alfanumérico vai em minúsculas.
 * Partes ausentes saem do manifesto.
 */
export function validarAssinaturaMP(a: {
  xSignature: string | null;
  xRequestId: string | null;
  dataId: string;
  segredo: string;
}): { ok: true; ts: string } | { ok: false; motivo: string } {
  if (!a.segredo) return { ok: false, motivo: "segredo do webhook não configurado (PIX_MP_SEGREDO_WEBHOOK)" };
  if (!a.xSignature) return { ok: false, motivo: "sem x-signature" };
  const partes = Object.fromEntries(
    a.xSignature.split(",").map((p) => {
      const [k, ...v] = p.trim().split("=");
      return [k, v.join("=")];
    }),
  );
  const ts = partes.ts;
  const v1 = partes.v1;
  if (!ts || !v1) return { ok: false, motivo: "x-signature sem ts ou v1" };
  const id = /^[a-z0-9]+$/i.test(a.dataId) ? a.dataId.toLowerCase() : a.dataId;
  let manifesto = `id:${id};`;
  if (a.xRequestId) manifesto += `request-id:${a.xRequestId};`;
  manifesto += `ts:${ts};`;
  const esperado = createHmac("sha256", a.segredo).update(manifesto).digest();
  const recebido = Buffer.from(v1, "hex");
  if (recebido.length !== esperado.length || !timingSafeEqual(recebido, esperado)) return { ok: false, motivo: "assinatura não confere" };
  return { ok: true, ts };
}
