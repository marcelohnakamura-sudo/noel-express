import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { buscarPedidoDoEmail, videoDisponivel } from "@noel/db";
import { emailDaSessao } from "@/lib/auth";
import { db } from "@/lib/servidor";
import { acaoEscolha } from "./acoes";

export const metadata = { title: "Vídeo · Noel Express (provisório)" };
export const dynamic = "force-dynamic";

export default async function Video({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const email = await emailDaSessao();
  if (!email) redirect(`/entrar?proximo=/meus-videos/${id}`);
  const p = await buscarPedidoDoEmail(db(), id, email);
  if (!p) notFound(); // de outro e-mail ou inexistente: mesma resposta

  const pronto = videoDisponivel(p);
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-5 px-5 pb-10 pt-6">
      <Link href="/meus-videos" className="min-h-11 self-start py-2 text-sm text-neutral-600 underline">
        ← Meus vídeos
      </Link>
      <h1 className="text-2xl font-bold text-noel-vermelho">Vídeo de {p.nome_crianca}</h1>
      {pronto ? (
        <>
          {/* D-007: o aviso do vídeo genérico vem antes do player, para não passar despercebido */}
          {p.entrega === "generica" && <AvisoGenerico id={p.id} nome={p.nome_crianca} escolha={p.escolha_cliente} refazendo={p.status !== "pronto"} />}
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

/**
 * D-007: vídeo entregue com a saudação genérica (o nome não pôde ser gravado a tempo).
 * Texto PROVISÓRIO (rascunho da P-001): a versão final depende da marca e da voz.
 */
function AvisoGenerico({ id, nome, escolha, refazendo }: { id: string; nome: string; escolha: "reenvio" | "reembolso" | null; refazendo: boolean }) {
  if (refazendo && escolha !== "reembolso")
    return (
      <p className="rounded-2xl bg-noel-verde/10 p-4 text-noel-verde">
        O Papai Noel está gravando agora a versão com o nome de {nome}. Ela aparece aqui assim que ficar pronta e avisamos no seu e-mail.
      </p>
    );
  if (escolha === "reenvio")
    return (
      <p className="rounded-2xl bg-noel-verde/10 p-4 text-noel-verde">
        Combinado! Assim que o nome de {nome} ficar perfeito, a versão com o nome aparece aqui e avisamos no seu e-mail, sem custo.
      </p>
    );
  if (escolha === "reembolso")
    return (
      <p className="rounded-2xl bg-noel-verde/10 p-4 text-noel-verde">
        Combinado! Vamos devolver o valor integral para a conta que pagou o Pix e avisamos no seu e-mail. O vídeo continua aqui para você.
      </p>
    );
  return (
    <section className="flex flex-col gap-3 rounded-2xl bg-amber-50 p-4 text-amber-900">
      <p>
        O Papai Noel está caprichando na pronúncia do nome de {nome}. Enquanto isso, mandamos o vídeo com uma saudação especial. Podemos enviar a versão com o nome, sem custo, assim que ficar pronta, ou devolver o valor. Como você prefere?
      </p>
      <form action={acaoEscolha} className="flex flex-col gap-2">
        <input type="hidden" name="id" value={id} />
        <button name="escolha" value="reenvio" className="flex min-h-12 items-center justify-center rounded-xl bg-noel-verde px-4 py-2 text-center font-semibold text-white">
          Quero a versão com o nome
        </button>
        <button name="escolha" value="reembolso" className="flex min-h-12 items-center justify-center rounded-xl border border-amber-900/30 bg-white px-4 font-semibold text-amber-900">
          Prefiro o reembolso
        </button>
      </form>
    </section>
  );
}
