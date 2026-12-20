// Ciclo do pedido: aguardando_pagamento → pago → gerando → pronto (ou erro / cancelado).
import fs from "node:fs/promises";
import path from "node:path";
import { CONFIG } from "./config.js";
import { store } from "./store.js";
import { criarPix, consultarPix } from "./pagamento.js";
import { renderizarVideo } from "./render.js";
import { validarPedido, novoCodigo } from "./validar.js";
import { textoCurto } from "./http.js";

const GERANDO_TRAVADO_MS = 120_000;   // render que passou disso morreu: pode tentar de novo
const MAX_TENTATIVAS = 2;

export async function criarPedido(corpo) {
  const v = validarPedido(corpo);
  if (!v.ok) return { erro: v.erros };
  const codigo = novoCodigo();
  const pix = await criarPix({ codigo, valor: CONFIG.preco, email: v.dados.email,
    descricao: `Vídeo do Papai Noel para ${v.dados.nome}` });
  const pedido = await store().criarPedido({
    codigo, ...v.dados, valor: CONFIG.preco, status: "aguardando_pagamento",
    mp_payment_id: pix.id, pix_copia_e_cola: pix.copiaECola, pix_qr_base64: pix.qrBase64,
    sessao: textoCurto(corpo.sessao, 40), origem: textoCurto(corpo.origem, 120), tentativas: 0,
  });
  await evento("pix_gerado", pedido);
  return { pedido };
}

function evento(nome, p, dados = null) {
  return store().registrarEvento({ evento: nome, codigo: p.codigo, sessao: p.sessao || null,
    origem: p.origem || null, dados }).catch(() => {});
}

async function confirmarPagamento(p) {
  const s = await consultarPix(p.mp_payment_id);
  if (s.status === "aprovado") {
    const novo = await store().atualizarPedido(p.codigo,
      { status: "pago", pago_em: new Date().toISOString() }, { status: "aguardando_pagamento" });
    if (novo) await evento("pagamento_aprovado", novo, { valor: novo.valor });
    return novo || (await store().buscarPedido({ codigo: p.codigo }));
  }
  if (s.status === "cancelado" || s.status === "estornado") {
    return (await store().atualizarPedido(p.codigo, { status: s.status === "cancelado" ? "cancelado" : "estornado" },
      { status: "aguardando_pagamento" })) || p;
  }
  return p;
}

function podeGerar(p) {
  if (p.status === "pago") return true;
  if (p.status === "erro") return (p.tentativas || 0) < MAX_TENTATIVAS;
  if (p.status === "gerando") return Date.now() - Date.parse(p.atualizado_em) > GERANDO_TRAVADO_MS;
  return false;
}

async function gerarVideo(p) {
  // trava: só quem consegue mudar o status (com o mesmo atualizado_em) gera o vídeo
  const travado = await store().atualizarPedido(p.codigo,
    { status: "gerando", tentativas: (p.tentativas || 0) + 1, erro: null },
    { status: p.status, atualizado_em: p.atualizado_em });
  if (!travado) return store().buscarPedido({ codigo: p.codigo });

  const arquivo = path.join(CONFIG.tmp, `${p.codigo}.mp4`);
  try {
    await fs.mkdir(CONFIG.tmp, { recursive: true });
    const r = await renderizarVideo({ nome: p.nome, de: p.de }, arquivo);
    const videoPath = await store().salvarVideo(`${p.codigo}.mp4`, arquivo);
    const pronto = await store().atualizarPedido(p.codigo, { status: "pronto", video_path: videoPath,
      pronto_em: new Date().toISOString(), render_segundos: r.segundos });
    await evento("video_pronto", pronto, { render_segundos: r.segundos });
    return pronto;
  } catch (e) {
    console.error("render falhou", p.codigo, e);
    const comErro = await store().atualizarPedido(p.codigo, { status: "erro", erro: String(e.message).slice(0, 500) });
    await evento("video_erro", comErro, { erro: String(e.message).slice(0, 200) });
    return comErro;
  } finally {
    await fs.rm(arquivo, { force: true });
  }
}

/** Faz o pedido andar e devolve o estado atual. Só gera o vídeo com
 *  `gerar: true`: a consulta de status fica sempre rápida, e o navegador pede
 *  o vídeo quando já está mostrando "pagamento confirmado". */
export async function avancarPedido(codigo, { gerar = false } = {}) {
  let p = await store().buscarPedido({ codigo });
  if (!p) return null;
  if (p.status === "aguardando_pagamento") p = await confirmarPagamento(p);
  else if (gerar && podeGerar(p)) p = await gerarVideo(p);
  return p;
}

/** Pagamento avisado pelo webhook: confirma no Mercado Pago e marca como pago. */
export async function pagamentoAvisado(mpPaymentId) {
  const p = await store().buscarPedido({ mp_payment_id: String(mpPaymentId) });
  if (!p || p.status !== "aguardando_pagamento") return p;
  return confirmarPagamento(p);
}

/** O que o navegador do cliente pode ver do pedido. */
export async function visaoPublica(p) {
  const v = { codigo: p.codigo, status: p.status, nome: p.nome, de: p.de, valor: Number(p.valor) };
  // esgotou as tentativas: o cliente precisa saber (o pedido aparece com erro no painel)
  if (p.status === "erro" && (p.tentativas || 0) >= MAX_TENTATIVAS) v.status = "falhou";
  if (p.status === "aguardando_pagamento")
    v.pix = { copiaECola: p.pix_copia_e_cola, qrBase64: p.pix_qr_base64 };
  if (p.status === "pronto" && p.video_path) {
    const nomeArquivo = `Papai Noel para ${p.nome}.mp4`;
    v.video = await store().linksVideo(p.video_path, nomeArquivo);
    v.video.nomeArquivo = nomeArquivo;
  }
  return v;
}
