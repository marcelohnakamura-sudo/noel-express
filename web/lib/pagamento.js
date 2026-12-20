// Pix via Mercado Pago, ou simulado quando não há MERCADOPAGO_ACCESS_TOKEN.
import { CONFIG, pagamentoSimulado } from "./config.js";

const MP = "https://api.mercadopago.com/v1/payments";
const simulados = new Map();   // id → criado (ms)

function mapearStatus(s) {
  if (s === "approved") return "aprovado";
  if (["rejected", "cancelled"].includes(s)) return "cancelado";
  if (["refunded", "charged_back"].includes(s)) return "estornado";
  return "pendente";
}

export async function criarPix({ codigo, valor, email, descricao }) {
  if (pagamentoSimulado()) {
    const id = "sim-" + codigo;
    simulados.set(id, Date.now());
    return { id, copiaECola: `PIX-SIMULADO-${codigo}-aprova-em-${CONFIG.simuladoAprovaEmS}s`,
      qrBase64: null, simulado: true };
  }
  const expira = new Date(Date.now() + 30 * 60 * 1000).toISOString().replace("Z", "-00:00");
  const corpo = {
    transaction_amount: Number(valor.toFixed(2)),
    description: descricao,
    payment_method_id: "pix",
    external_reference: codigo,
    date_of_expiration: expira,
    payer: { email },
  };
  if (CONFIG.urlPublica) corpo.notification_url = `${CONFIG.urlPublica}/api/webhooks/mercadopago`;
  const r = await fetch(MP, {
    method: "POST",
    headers: { Authorization: `Bearer ${CONFIG.mercadoPago.token}`,
      "Content-Type": "application/json", "X-Idempotency-Key": codigo },
    body: JSON.stringify(corpo),
  });
  const p = await r.json();
  if (!r.ok) throw new Error(`Mercado Pago ${r.status}: ${JSON.stringify(p).slice(0, 300)}`);
  const t = p.point_of_interaction?.transaction_data || {};
  return { id: String(p.id), copiaECola: t.qr_code, qrBase64: t.qr_code_base64 || null };
}

/** Consulta direto no Mercado Pago (nunca confiar no corpo do webhook). */
export async function consultarPix(id) {
  if (String(id).startsWith("sim-")) {
    const criado = simulados.get(id) ?? Date.now() - CONFIG.simuladoAprovaEmS * 1000;
    const pronto = Date.now() - criado >= CONFIG.simuladoAprovaEmS * 1000;
    return { status: pronto ? "aprovado" : "pendente", codigo: id.slice(4) };
  }
  const r = await fetch(`${MP}/${encodeURIComponent(id)}`, {
    headers: { Authorization: `Bearer ${CONFIG.mercadoPago.token}` } });
  const p = await r.json();
  if (!r.ok) throw new Error(`Mercado Pago ${r.status}`);
  return { status: mapearStatus(p.status), codigo: p.external_reference,
    valor: p.transaction_amount };
}
