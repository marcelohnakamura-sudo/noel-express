// Eventos do funil enviados pelo navegador (os de pagamento e vídeo são gravados no servidor).
import { store } from "../lib/store.js";
import { responder, corpoJson, textoCurto } from "../lib/http.js";

const PERMITIDOS = new Set(["visita", "jogo_completo", "formulario_iniciado", "pix_copiado",
  "video_assistido", "video_baixado", "video_compartilhado", "link_copiado"]);

export default async function handler(req, res) {
  if (req.method !== "POST") return responder(res, 405, { erro: "Use POST." });
  const e = corpoJson(req);
  if (!PERMITIDOS.has(e.evento)) return responder(res, 400, { erro: "Evento desconhecido." });
  const codigo = /^NOEL[A-Z0-9]{6,12}$/.test(e.codigo || "") ? e.codigo : null;
  await store().registrarEvento({ evento: e.evento, sessao: textoCurto(e.sessao, 40),
    codigo, origem: textoCurto(e.origem, 120), dados: null }).catch(() => {});
  responder(res, 202, { ok: true });
}
