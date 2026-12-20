"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { MENSAGEM_NOME, validarNomeCrianca } from "@noel/core";

type Erros = Partial<Record<"nome" | "email" | "presenteador" | "aceite" | "geral", string>>;

const campo = "h-12 w-full rounded-xl border border-neutral-300 bg-white px-4 text-base outline-none focus:border-noel-vermelho focus:ring-2 focus:ring-noel-vermelho/30";

export function FormularioPedido() {
  const router = useRouter();
  const [erros, setErros] = useState<Erros>({});
  const [enviando, setEnviando] = useState(false);

  async function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const dados = {
      nome: String(f.get("nome") ?? ""),
      email: String(f.get("email") ?? ""),
      presenteador: String(f.get("presenteador") ?? ""),
      aceite: f.get("aceite") === "on",
    };
    // Mesma validação do servidor e do worker (@noel/core): resposta imediata no celular.
    const nome = validarNomeCrianca(dados.nome);
    if (!nome.ok) return setErros({ nome: MENSAGEM_NOME[nome.motivo] });

    setEnviando(true);
    setErros({});
    try {
      const r = await fetch("/api/pedidos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(dados) });
      const corpo = await r.json();
      if (r.ok) return router.push(`/pagamento/${corpo.id}`);
      setErros(corpo.erros ?? { geral: "Algo deu errado. Tente de novo." });
    } catch {
      setErros({ geral: "Sem conexão. Confira a internet e tente de novo." });
    }
    setEnviando(false);
  }

  return (
    <form
      onSubmit={enviar}
      // Some com o erro de um campo assim que a pessoa volta a mexer nele.
      onInput={(e) => {
        const nome = (e.target as HTMLInputElement).name as keyof Erros;
        if (erros[nome]) setErros(({ [nome]: _, ...resto }) => resto);
      }}
      noValidate
      className="flex flex-col gap-5"
    >
      <label className="flex flex-col gap-1.5">
        <span className="font-semibold">Primeiro nome da criança</span>
        <input name="nome" autoComplete="off" autoCapitalize="words" maxLength={40} placeholder="Ex.: Maria Eduarda" className={campo} aria-invalid={!!erros.nome} />
        {erros.nome && <span className="text-sm text-red-700">{erros.nome}</span>}
      </label>

      <label className="flex flex-col gap-1.5">
        <span className="font-semibold">Seu e-mail</span>
        <input name="email" type="email" inputMode="email" autoComplete="email" placeholder="voce@exemplo.com" className={campo} aria-invalid={!!erros.email} />
        <span className="text-sm text-neutral-600">O vídeo chega por aqui e fica guardado em “meus vídeos”.</span>
        {erros.email && <span className="text-sm text-red-700">{erros.email}</span>}
      </label>

      <label className="flex flex-col gap-1.5">
        <span className="font-semibold">
          Quem dá o presente <span className="font-normal text-neutral-500">(opcional)</span>
        </span>
        <input name="presenteador" autoComplete="off" autoCapitalize="words" maxLength={40} placeholder="Ex.: Vovó e Vovô" className={campo} aria-invalid={!!erros.presenteador} />
        {erros.presenteador && <span className="text-sm text-red-700">{erros.presenteador}</span>}
      </label>

      <label className="flex items-start gap-3">
        <input name="aceite" type="checkbox" className="mt-1 size-5 accent-noel-vermelho" />
        <span className="text-sm text-neutral-700">
          Sou responsável pela criança e aceito os termos de uso e a política de privacidade.
        </span>
      </label>
      {erros.aceite && <span className="-mt-3 text-sm text-red-700">{erros.aceite}</span>}
      {erros.geral && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{erros.geral}</p>}

      <button type="submit" disabled={enviando} className="h-14 rounded-2xl bg-noel-vermelho text-lg font-bold text-white shadow-md active:scale-[0.99] disabled:opacity-60">
        {enviando ? "Gerando o Pix…" : "Continuar para o Pix"}
      </button>
    </form>
  );
}
