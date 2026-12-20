import { redirect } from "next/navigation";
import { emailDaSessao } from "@/lib/auth";
import { FormularioEntrar } from "./formulario";

export const metadata = { title: "Entrar · Noel Express (provisório)" };

export default async function Entrar({ searchParams }: { searchParams: Promise<{ proximo?: string }> }) {
  const { proximo } = await searchParams;
  if (await emailDaSessao()) redirect(proximo?.startsWith("/meus-videos") ? proximo : "/meus-videos");
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-6 px-5 pb-10 pt-10">
      <header className="flex flex-col gap-2">
        <h1 className="text-2xl font-bold text-noel-vermelho">Meus vídeos</h1>
        <p className="text-base text-neutral-700">Entre com o e-mail da compra. Sem senha: mandamos um código.</p>
      </header>
      <FormularioEntrar proximo={proximo} />
    </main>
  );
}
