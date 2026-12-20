import { avancarPedido, visaoPublica } from "../../lib/pedidos.js";
import { responder } from "../../lib/http.js";

const CODIGO = /^NOEL[A-Z0-9]{6,12}$/;

export default async function handler(req, res) {
  const codigo = String(req.query?.codigo || "").toUpperCase();
  if (!CODIGO.test(codigo)) return responder(res, 400, { erro: "Código inválido." });
  try {
    const p = await avancarPedido(codigo, { gerar: req.query?.gerar === "1" });
    if (!p) return responder(res, 404, { erro: "Pedido não encontrado." });
    responder(res, 200, await visaoPublica(p));
  } catch (e) {
    console.error("consultar pedido", codigo, e);
    responder(res, 502, { erro: "Falha temporária. Tentando de novo…" });
  }
}
