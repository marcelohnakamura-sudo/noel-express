import type { Metadata } from "next";
import { FormularioPedido } from "./formulario";

export const metadata: Metadata = { title: "Fazer o pedido — Noel Express" };

// Versão funcional para a E5 (pagamento). Texto e visual finais: etapa E4.
export default function PaginaPedido() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-6 px-5 py-8">
      <header className="flex flex-col gap-2">
        <h1 className="text-2xl font-bold text-noel-vermelho">Vídeo do Papai Noel</h1>
        <p className="text-base text-neutral-700">O Papai Noel chama a criança pelo nome e pede ajuda para achar os presentes perdidos.</p>
      </header>
      <FormularioPedido />
    </main>
  );
}
