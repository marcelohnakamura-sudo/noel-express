/**
 * Interface única de Pix. O site e o worker só conhecem isto; trocar de
 * provedor = escrever outra implementação (docs/DECISOES.md, D-002).
 */
export interface NovaCobranca {
  /** Id do nosso pedido; volta do provedor como referência e serve de chave de idempotência. */
  pedidoId: string;
  valorCentavos: number;
  descricao: string;
  emailPagador: string;
  expiraEm: Date;
  /** URL pública HTTPS do webhook. Omitida no desenvolvimento local. */
  urlNotificacao?: string;
}

export type StatusPagamento = "pendente" | "aprovado" | "recusado" | "cancelado" | "estornado" | "desconhecido";

export interface Cobranca {
  idExterno: string;
  status: StatusPagamento;
  /** Código "copia e cola" (BR Code). */
  copiaECola: string;
  /** PNG do QR Code em base64, se o provedor devolver. */
  qrCodeBase64: string | null;
  /** Página do provedor com as instruções de pagamento, se houver. */
  urlInstrucoes: string | null;
  expiraEm: Date;
}

export interface SituacaoPagamento {
  idExterno: string;
  status: StatusPagamento;
  /** Status como o provedor escreveu, para o log e o painel. */
  statusOriginal: string;
  valorCentavos: number;
  /** Nosso pedidoId, se o provedor devolveu (external_reference). */
  pedidoId: string | null;
}

export interface RequisicaoWebhook {
  headers: Headers;
  query: URLSearchParams;
  corpo: string;
}

export interface NotificacaoPagamento {
  /** Id único desta notificação (para log e deduplicação). */
  idNotificacao: string;
  /** Id do pagamento no provedor: o webhook NUNCA é confiado sozinho; sempre consultamos o provedor. */
  idExterno: string;
}

export type ResultadoWebhook =
  | { tipo: "pagamento"; notificacao: NotificacaoPagamento }
  | { tipo: "ignorar"; motivo: string }
  | { tipo: "invalido"; motivo: string };

export interface ProvedorPix {
  readonly nome: string;
  criarCobranca(c: NovaCobranca): Promise<Cobranca>;
  consultar(idExterno: string): Promise<SituacaoPagamento>;
  interpretarWebhook(r: RequisicaoWebhook): ResultadoWebhook;
}

export class ErroProvedorPix extends Error {
  constructor(
    message: string,
    readonly status?: number,
    readonly detalhe?: unknown,
  ) {
    super(message);
  }
}
