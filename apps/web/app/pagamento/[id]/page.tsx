import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { buscarPedido } from "@noel/db";
import { ehPixFalso } from "@noel/pagamentos";
import { db, pix } from "@/lib/servidor";
import { PainelPagamento } from "./painel";

export const metadata: Metadata = { title: "Pagamento Pix — Noel Express", robots: { index: false } };

export default async function PaginaPagamento({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const p = await buscarPedido(db(), id);
  if (!p || !p.pix_copia_e_cola) notFound();

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-6 px-5 py-8">
      <PainelPagamento
        pedidoId={p.id}
        statusInicial={p.status}
        nomeCrianca={p.nome_crianca}
        valor={(p.valor_centavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
        copiaECola={p.pix_copia_e_cola}
        qrCodeBase64={p.pix_qr_base64}
        expiraEm={p.pix_expira_em?.toISOString() ?? null}
        simulado={ehPixFalso(pix()) && process.env.NODE_ENV !== "production"}
      />
    </main>
  );
}
