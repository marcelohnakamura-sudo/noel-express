import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { buscarPedidoDoEmail } from "@noel/db";
import { emailDaSessao } from "@/lib/auth";
import { db } from "@/lib/servidor";

export const metadata = { title: "Vídeo · Noel Express (provisório)" };
export const dynamic = "force-dynamic";

export default async function Video({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const email = await emailDaSessao();
  if (!email) redirect(`/entrar?proximo=/meus-videos/${id}`);
  const p = await buscarPedidoDoEmail(db(), id, email);
  if (!p) notFound(); // de outro e-mail ou inexistente: mesma resposta

  const pronto = p.status === "pronto" && p.video_caminho;
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-5 px-5 pb-10 pt-6">
      <Link href="/meus-videos" className="min-h-11 self-start py-2 text-sm text-neutral-600 underline">
        ← Meus vídeos
      </Link>
      <h1 className="text-2xl font-bold text-noel-vermelho">Vídeo de {p.nome_crianca}</h1>
      {pronto ? (
        <>
          {/* playsInline: no iPhone o vídeo toca na página, sem abrir em tela cheia à força */}
          <video src={`/api/videos/${p.id}`} controls playsInline preload="metadata" className="aspect-video w-full rounded-2xl bg-black object-contain" />
          <a href={`/api/videos/${p.id}?baixar=1`} className="flex h-12 items-center justify-center rounded-xl bg-noel-verde font-semibold text-white">
            Baixar vídeo
          </a>
          <p className="text-sm text-neutral-600">O link do vídeo é pessoal e vale por 1 hora; volte aqui sempre que quiser assistir de novo.</p>
        </>
      ) : (
        <p className="rounded-2xl bg-amber-50 p-4 text-amber-900">
          {p.status === "erro"
            ? "Estamos ajeitando um detalhe neste vídeo. Ele chega no seu e-mail assim que ficar pronto."
            : "O Papai Noel ainda está gravando. Leva poucos minutos; atualize a página daqui a pouco."}
        </p>
      )}
    </main>
  );
}
