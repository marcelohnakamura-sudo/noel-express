import Link from "next/link";
import { redirect } from "next/navigation";
import { listarPedidosDoEmail, videoDisponivel, type PedidoDoCliente } from "@noel/db";
import { emailDaSessao } from "@/lib/auth";
import { db } from "@/lib/servidor";
import { acaoSair } from "../entrar/acoes";

export const metadata = { title: "Meus vídeos · Noel Express (provisório)" };
export const dynamic = "force-dynamic";

const ROTULO: Partial<Record<PedidoDoCliente["status"], string>> = {
  na_fila: "Preparando…",
  pago: "Preparando…",
  renderizando: "Preparando…",
  pronto: "Pronto",
  erro: "Em revisão",
};

export default async function MeusVideos() {
  const email = await emailDaSessao();
  if (!email) redirect("/entrar?proximo=/meus-videos");
  const pedidos = await listarPedidosDoEmail(db(), email);

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-6 px-5 pb-10 pt-8">
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-noel-vermelho">Meus vídeos</h1>
          <p className="truncate text-sm text-neutral-600">{email}</p>
        </div>
        <form action={acaoSair}>
          <button className="min-h-11 shrink-0 text-sm text-neutral-600 underline">Sair</button>
        </form>
      </header>

      {pedidos.length === 0 ? (
        <section className="flex flex-col gap-3 rounded-2xl bg-white p-5 text-center shadow-sm">
          <p className="text-base text-neutral-700">Nenhum vídeo neste e-mail ainda.</p>
          <Link href="/pedido" className="flex h-12 items-center justify-center rounded-xl bg-noel-vermelho font-semibold text-white">
            Fazer um vídeo
          </Link>
        </section>
      ) : (
        <ul className="flex flex-col gap-3">
          {pedidos.map((p) => (
            <li key={p.id}>
              <Link href={`/meus-videos/${p.id}`} className="flex min-h-16 items-center justify-between gap-3 rounded-2xl bg-white p-4 shadow-sm active:bg-neutral-50">
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-lg font-semibold">Vídeo de {p.nome_crianca}</span>
                  <span className="text-sm text-neutral-600">{p.criado_em.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}</span>
                </span>
                <span className={`shrink-0 rounded-full px-3 py-1 text-sm font-medium ${videoDisponivel(p) ? "bg-noel-verde/10 text-noel-verde" : "bg-amber-50 text-amber-900"}`}>
                  {p.entrega === "generica" && p.video_caminho && !p.escolha_cliente ? "Pronto · veja o aviso" : p.entrega === "generica" && p.video_caminho ? "Pronto" : (ROTULO[p.status] ?? p.status)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
