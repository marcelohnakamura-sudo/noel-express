import { CONFIG, pagamentoSimulado } from "../lib/config.js";
import { responder } from "../lib/http.js";

export default function handler(req, res) {
  responder(res, 200, { marca: CONFIG.marca, preco: CONFIG.preco, simulado: pagamentoSimulado() });
}
