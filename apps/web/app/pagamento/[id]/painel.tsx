"use client";

import { useEffect, useState } from "react";
import type { StatusPedido } from "@noel/core";

interface Props {
  pedidoId: string;
  statusInicial: StatusPedido;
  nomeCrianca: string;
  valor: string;
  copiaECola: string;
  qrCodeBase64: string | null;
  expiraEm: string | null;
  simulado: boolean;
}

const INTERVALO_MS = 3000;
const FINAIS: StatusPedido[] = ["pronto", "erro"];

function restante(expiraEm: string | null, agora: number): string | null {
  if (!expiraEm) return null;
  const ms = new Date(expiraEm).getTime() - agora;
  if (ms <= 0) return "0:00";
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export function PainelPagamento(p: Props) {
  const [status, setStatus] = useState<StatusPedido>(p.statusInicial);
  const [copiado, setCopiado] = useState(false);
  const [agora, setAgora] = useState(() => Date.now());
  const [simulando, setSimulando] = useState(false);

  // Consulta o status (e, no servidor, concilia com o provedor se o webhook atrasar).
  useEffect(() => {
    if (FINAIS.includes(status)) return;
    const t = setInterval(async () => {
      try {
        const r = await fetch(`/api/pedidos/${p.pedidoId}/status`, { cache: "no-store" });
        if (r.ok) setStatus((await r.json()).status);
      } catch {
        /* sem rede: tenta de novo no próximo ciclo */
      }
    }, INTERVALO_MS);
    return () => clearInterval(t);
  }, [p.pedidoId, status]);

  useEffect(() => {
    const t = setInterval(() => setAgora(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  async function copiar() {
    try {
      await navigator.clipboard.writeText(p.copiaECola);
    } catch {
      const area = document.getElementById("copia-e-cola") as HTMLTextAreaElement | null;
      area?.select();
      document.execCommand("copy");
    }
    setCopiado(true);
    setTimeout(() => setCopiado(false), 2500);
  }

  async function simular() {
    setSimulando(true);
    await fetch(`/api/dev/pix-falso/${p.pedidoId}/pagar`, { method: "POST" });
    setSimulando(false);
  }

  if (status !== "aguardando_pagamento" && status !== "expirado") {
    const pronto = status === "pronto";
    const erro = status === "erro";
    return (
      <section className="flex flex-col items-center gap-4 pt-10 text-center" aria-live="polite">
        <div className="text-6xl" aria-hidden>{pronto ? "🎁" : erro ? "🛠️" : "🎅"}</div>
        <h1 className="text-2xl font-bold text-noel-verde">
          {pronto ? "O vídeo está pronto!" : erro ? "Estamos ajeitando um detalhe" : "Pagamento confirmado!"}
        </h1>
        <p className="text-base text-neutral-700">
          {pronto
            ? `O vídeo de ${p.nomeCrianca} já está em “meus vídeos” e o link foi para o seu e-mail.`
            : erro
              ? "Seu pagamento está confirmado. Nossa equipe já foi avisada e o vídeo chega no seu e-mail."
              : `O Papai Noel está gravando o vídeo de ${p.nomeCrianca}. Leva poucos minutos e o link chega no seu e-mail.`}
        </p>
        {pronto && (
          <a href={`/meus-videos/${p.pedidoId}`} className="mt-2 flex h-12 w-full items-center justify-center rounded-xl bg-noel-verde font-semibold text-white">
            Assistir agora
          </a>
        )}
        {!pronto && !erro && <div className="mt-2 size-10 animate-spin rounded-full border-4 border-noel-verde/20 border-t-noel-verde" aria-label="Preparando" />}
      </section>
    );
  }

  const tempo = restante(p.expiraEm, agora);
  const expirou = status === "expirado" || tempo === "0:00";

  return (
    <section className="flex flex-col gap-5">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold text-noel-vermelho">Pague com Pix</h1>
        <p className="text-base text-neutral-700">
          Vídeo de <strong>{p.nomeCrianca}</strong> · <strong>{p.valor}</strong>
        </p>
      </header>

      {expirou ? (
        <p className="rounded-xl bg-amber-50 p-4 text-amber-900">
          Este código Pix expirou. Se você já pagou, fique tranquilo: o vídeo será gerado. Se não, <a className="underline" href="/pedido">faça um novo pedido</a>.
        </p>
      ) : (
        <>
          <ol className="flex flex-col gap-1 text-sm text-neutral-700">
            <li>1. Toque em <strong>Copiar código Pix</strong>.</li>
            <li>2. Abra o app do seu banco → Pix → <strong>Pix Copia e Cola</strong>.</li>
            <li>3. Cole, pague e volte aqui: a tela muda sozinha.</li>
          </ol>

          <button onClick={copiar} className="h-14 rounded-2xl bg-noel-vermelho text-lg font-bold text-white shadow-md active:scale-[0.99]">
            {copiado ? "Código copiado ✓" : "Copiar código Pix"}
          </button>

          <textarea id="copia-e-cola" readOnly value={p.copiaECola} rows={3} className="w-full resize-none rounded-xl border border-neutral-300 bg-white p-3 font-mono text-xs text-neutral-700" aria-label="Código Pix copia e cola" />

          <details className="rounded-xl border border-neutral-200 bg-white p-4">
            <summary className="cursor-pointer font-semibold">Pagar pelo QR Code (outro aparelho)</summary>
            <div className="mt-4 flex justify-center">
              {p.qrCodeBase64 ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={`data:image/png;base64,${p.qrCodeBase64}`} alt="QR Code do Pix" className="size-56" />
              ) : (
                <div className="flex size-56 items-center justify-center rounded-lg border-2 border-dashed border-neutral-300 p-4 text-center text-sm text-neutral-500">
                  QR Code simulado (o Mercado Pago envia a imagem real)
                </div>
              )}
            </div>
          </details>

          <p className="text-center text-sm text-neutral-600" aria-live="polite">
            Aguardando o pagamento{tempo ? ` · expira em ${tempo}` : ""}
          </p>
        </>
      )}

      {p.simulado && !expirou && (
        <button onClick={simular} disabled={simulando} className="h-12 rounded-xl border-2 border-dashed border-neutral-400 text-sm text-neutral-600">
          {simulando ? "Simulando…" : "Simular pagamento (só desenvolvimento)"}
        </button>
      )}
    </section>
  );
}
