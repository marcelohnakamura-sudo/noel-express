"use client";

import { useActionState } from "react";
import { acaoEntrar, type EstadoEntrar } from "./acoes";

const campo = "h-12 w-full rounded-xl border border-neutral-300 bg-white px-4 text-base outline-none focus:border-noel-vermelho focus:ring-2 focus:ring-noel-vermelho/30";
const botao = "h-12 w-full rounded-xl bg-noel-vermelho text-base font-semibold text-white active:scale-[0.99] disabled:opacity-60";

export function FormularioEntrar({ proximo }: { proximo?: string }) {
  const [estado, acao, enviando] = useActionState<EstadoEntrar, FormData>(acaoEntrar, { etapa: "email", email: "" });

  return (
    <form action={acao} className="flex flex-col gap-5" noValidate>
      {proximo && <input type="hidden" name="proximo" value={proximo} />}
      {estado.etapa === "email" ? (
        <>
          <label className="flex flex-col gap-1.5">
            <span className="font-semibold">E-mail usado na compra</span>
            <input name="email" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" required defaultValue={estado.email} placeholder="voce@exemplo.com" className={campo} aria-invalid={!!estado.erro} />
          </label>
          {estado.erro && <p className="text-sm text-red-700" role="alert">{estado.erro}</p>}
          <button name="intencao" value="enviar" className={botao} disabled={enviando}>
            {enviando ? "Enviando…" : "Receber código por e-mail"}
          </button>
        </>
      ) : (
        <>
          <input type="hidden" name="email" value={estado.email} />
          <p className="text-base text-neutral-700">
            Mandamos um código de 6 números para <strong className="[overflow-wrap:anywhere]">{estado.email}</strong>. Confira também a caixa de spam.
          </p>
          <label className="flex flex-col gap-1.5">
            <span className="font-semibold">Código</span>
            <input
              name="codigo"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]*"
              maxLength={10}
              required
              autoFocus
              placeholder="000000"
              className={`${campo} text-center font-mono text-2xl tracking-[0.4em]`}
              aria-invalid={!!estado.erro}
            />
          </label>
          {estado.erro && <p className="text-sm text-red-700" role="alert">{estado.erro}</p>}
          {estado.aviso && !estado.erro && <p className="text-sm text-noel-verde" role="status">{estado.aviso}</p>}
          <button name="intencao" value="verificar" className={botao} disabled={enviando}>
            {enviando ? "Conferindo…" : "Entrar"}
          </button>
          <div className="flex justify-between gap-3 text-sm">
            <button name="intencao" value="reenviar" className="min-h-11 text-noel-verde underline" disabled={enviando} formNoValidate>
              Reenviar código
            </button>
            <button name="intencao" value="trocar_email" className="min-h-11 text-neutral-600 underline" disabled={enviando} formNoValidate>
              Trocar e-mail
            </button>
          </div>
        </>
      )}
    </form>
  );
}
