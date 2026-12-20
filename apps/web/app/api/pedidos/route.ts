import { NextResponse } from "next/server";
import { MENSAGEM_NOME, validarNomeCrianca, validarPresenteador } from "@noel/core";
import { criarPedido, registrarCobranca } from "@noel/db";
import { db, pix, precoCentavos, roteiroAtual, urlWebhook, VALIDADE_PIX_MS } from "@/lib/servidor";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Cria o pedido e a cobrança Pix. Resposta: { id } → /pagamento/<id>. */
export async function POST(req: Request) {
  const corpo = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const erros: Record<string, string> = {};

  const nome = validarNomeCrianca(String(corpo.nome ?? ""));
  if (!nome.ok) erros.nome = MENSAGEM_NOME[nome.motivo];
  const email = String(corpo.email ?? "").trim().toLowerCase();
  if (!EMAIL.test(email) || email.length > 200) erros.email = "Confira o e-mail: é por ele que o vídeo chega.";
  let presenteador: string | null = null;
  const presTexto = String(corpo.presenteador ?? "").trim();
  if (presTexto) {
    const p = validarPresenteador(presTexto);
    if (p.ok) presenteador = p.nome.exibicao;
    else erros.presenteador = p.motivo === "palavras" || p.motivo === "longo" ? "Use até 3 palavras (ex.: “Vovó e Vovô”)." : "Use só letras.";
  }
  if (corpo.aceite !== true) erros.aceite = "É preciso aceitar os termos para continuar.";
  if (!nome.ok || Object.keys(erros).length) return NextResponse.json({ erros }, { status: 422 });

  const sql = db();
  const valorCentavos = precoCentavos();
  const id = await criarPedido(sql, {
    email, nomeCrianca: nome.nome.exibicao, nomeCriancaChave: nome.nome.chave, presenteador, valorCentavos, roteiroVersao: roteiroAtual(),
  });
  try {
    const provedor = pix();
    const cobranca = await provedor.criarCobranca({
      pedidoId: id, valorCentavos, emailPagador: email,
      descricao: "Vídeo personalizado do Papai Noel",
      expiraEm: new Date(Date.now() + VALIDADE_PIX_MS),
      urlNotificacao: urlWebhook(),
    });
    await registrarCobranca(sql, id, provedor.nome, cobranca);
  } catch (e) {
    console.error("falha ao criar cobrança Pix", { pedido: id, erro: String(e) });
    return NextResponse.json({ erros: { geral: "Não conseguimos gerar o Pix agora. Tente de novo em instantes." } }, { status: 502 });
  }
  return NextResponse.json({ id }, { status: 201 });
}
