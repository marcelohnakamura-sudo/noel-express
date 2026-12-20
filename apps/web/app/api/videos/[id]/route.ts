import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import { NextResponse } from "next/server";
import { buscarPedidoDoEmail, videoDisponivel } from "@noel/db";
import { emailDaSessao } from "@/lib/auth";
import { db } from "@/lib/servidor";
import { arquivoLocal, linkAssinado, nomeDoArquivo, storageEmDisco } from "@/lib/videos";

/**
 * Vídeo de um pedido, só para o dono da sessão. Supabase: redireciona para um link assinado
 * de 1 h. Disco (desenvolvimento): serve o arquivo com suporte a Range (o iPhone exige).
 * ?baixar=1 pede o download com nome amigável.
 */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const email = await emailDaSessao();
  if (!email) return NextResponse.json({ erro: "faça login" }, { status: 401 });
  const { id } = await ctx.params;
  const p = await buscarPedidoDoEmail(db(), id, email);
  if (!p || !videoDisponivel(p) || !p.video_caminho) return NextResponse.json({ erro: "vídeo não encontrado" }, { status: 404 });
  const baixar = new URL(req.url).searchParams.get("baixar") === "1";
  const nome = nomeDoArquivo(p.nome_crianca);

  if (!storageEmDisco()) {
    const destino = await linkAssinado(p.video_caminho, baixar ? nome : undefined);
    return NextResponse.redirect(destino, { status: 302, headers: { "Cache-Control": "private, no-store" } });
  }

  const arquivo = arquivoLocal(p.video_caminho);
  const { size } = await stat(arquivo);
  const cabecalhos: Record<string, string> = {
    "Content-Type": "video/mp4",
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, no-store",
    ...(baixar ? { "Content-Disposition": `attachment; filename="${nome}"` } : {}),
  };
  const faixa = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("range") ?? "");
  if (faixa && (faixa[1] || faixa[2])) {
    const inicio = faixa[1] ? Number(faixa[1]) : Math.max(0, size - Number(faixa[2]));
    const fim = faixa[1] && faixa[2] ? Math.min(Number(faixa[2]), size - 1) : size - 1;
    if (inicio >= size || inicio > fim) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
    const corpo = Readable.toWeb(createReadStream(arquivo, { start: inicio, end: fim })) as ReadableStream;
    return new Response(corpo, { status: 206, headers: { ...cabecalhos, "Content-Range": `bytes ${inicio}-${fim}/${size}`, "Content-Length": String(fim - inicio + 1) } });
  }
  const corpo = Readable.toWeb(createReadStream(arquivo)) as ReadableStream;
  return new Response(corpo, { headers: { ...cabecalhos, "Content-Length": String(size) } });
}
