// Aviso do Mercado Pago. O corpo não é confiável: só usamos o id para
// consultar o pagamento direto na API do Mercado Pago.
import { pagamentoAvisado } from "../../lib/pedidos.js";
import { responder, corpoJson } from "../../lib/http.js";

export default async function handler(req, res) {
  const corpo = corpoJson(req);
  const tipo = corpo.type || corpo.topic || req.query?.type || req.query?.topic;
  const id = corpo.data?.id || req.query?.["data.id"] || req.query?.id;
  if (tipo === "payment" && id && /^\d+$/.test(String(id))) {
    try { await pagamentoAvisado(id); }
    catch (e) { console.error("webhook", id, e); return responder(res, 500, { ok: false }); }
  }
  responder(res, 200, { ok: true });
}
