/**
 * Pix SIMULADO para desenvolvimento: sem conta, sem dinheiro.
 * Estado guardado num JSON local, para o site e as rotas de teste enxergarem
 * os mesmos pagamentos. Nunca usar em produção (criarProvedorPix recusa).
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import type {
  Cobranca,
  NovaCobranca,
  ProvedorPix,
  RequisicaoWebhook,
  ResultadoWebhook,
  SituacaoPagamento,
  StatusPagamento,
} from "./tipos";

interface Registro {
  pedidoId: string;
  valorCentavos: number;
  status: StatusPagamento;
}

export class ProvedorPixFalso implements ProvedorPix {
  readonly nome = "falso";

  constructor(
    private readonly arquivoEstado: string,
    private readonly segredo = "segredo-pix-falso",
  ) {}

  private ler(): Record<string, Registro> {
    try {
      return JSON.parse(readFileSync(this.arquivoEstado, "utf8"));
    } catch {
      return {};
    }
  }

  private gravar(estado: Record<string, Registro>) {
    mkdirSync(dirname(this.arquivoEstado), { recursive: true });
    writeFileSync(this.arquivoEstado, JSON.stringify(estado, null, 2));
  }

  async criarCobranca(c: NovaCobranca): Promise<Cobranca> {
    const idExterno = `falso-${createHash("sha1").update(c.pedidoId).digest("hex").slice(0, 12)}`;
    const estado = this.ler();
    estado[idExterno] ??= { pedidoId: c.pedidoId, valorCentavos: c.valorCentavos, status: "pendente" };
    this.gravar(estado);
    return {
      idExterno,
      status: estado[idExterno].status,
      copiaECola: `00020126PIXSIMULADO-${idExterno}-NAO-PAGUE-ESTE-CODIGO6304ABCD`,
      qrCodeBase64: null,
      urlInstrucoes: null,
      expiraEm: c.expiraEm,
    };
  }

  async consultar(idExterno: string): Promise<SituacaoPagamento> {
    const r = this.ler()[idExterno];
    if (!r) throw new Error(`pagamento simulado inexistente: ${idExterno}`);
    return { idExterno, status: r.status, statusOriginal: r.status, valorCentavos: r.valorCentavos, pedidoId: r.pedidoId };
  }

  /** Só para desenvolvimento/testes: "paga" a cobrança e devolve a notificação que um webhook traria. */
  simularPagamento(idExterno: string, status: StatusPagamento = "aprovado"): RequisicaoWebhook {
    const estado = this.ler();
    if (!estado[idExterno]) throw new Error(`pagamento simulado inexistente: ${idExterno}`);
    estado[idExterno].status = status;
    this.gravar(estado);
    const corpo = JSON.stringify({ id: `notif-${Date.now()}`, type: "payment", data: { id: idExterno } });
    return { headers: new Headers({ "x-pix-falso": this.segredo }), query: new URLSearchParams(), corpo };
  }

  interpretarWebhook(r: RequisicaoWebhook): ResultadoWebhook {
    if (r.headers.get("x-pix-falso") !== this.segredo) return { tipo: "invalido", motivo: "segredo do Pix simulado não confere" };
    const corpo = JSON.parse(r.corpo) as { id: string; type: string; data: { id: string } };
    if (corpo.type !== "payment") return { tipo: "ignorar", motivo: corpo.type };
    return { tipo: "pagamento", notificacao: { idNotificacao: corpo.id, idExterno: corpo.data.id } };
  }
}

/** Teste por forma, não por classe: no Next, rotas e páginas podem ter cópias diferentes do módulo. */
export function ehPixFalso(p: { nome: string }): p is ProvedorPixFalso {
  return p.nome === "falso" && typeof (p as Partial<ProvedorPixFalso>).simularPagamento === "function";
}
