import { criarPedido, visaoPublica } from "../../lib/pedidos.js";
import { responder, corpoJson } from "../../lib/http.js";

export default async function handler(req, res) {
  if (req.method !== "POST") return responder(res, 405, { erro: "Use POST." });
  try {
    const r = await criarPedido(corpoJson(req));
    if (r.erro) return responder(res, 400, { erro: "dados", campos: r.erro });
    responder(res, 201, await visaoPublica(r.pedido));
  } catch (e) {
    console.error("criar pedido", e);
    responder(res, 502, { erro: "Não conseguimos gerar o Pix agora. Tente de novo em instantes." });
  }
}
